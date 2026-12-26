import { desc, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { notebookEntries as entries } from "../../db/schema.js";

const headers = { "Cache-Control": "private, no-store" };
const maxAttachment = 4 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const fields = {
  id: entries.id,
  body: entries.body,
  link: entries.link,
  attachmentName: entries.attachmentName,
  createdAt: entries.createdAt,
};

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers });
}

export default async function notebook(request: Request, context: { user?: unknown }) {
  if (!context.user) return reply({ error: "login" }, 401);

  const url = new URL(request.url);
  try {
    if (request.method === "GET") {
      const id = url.searchParams.get("attachment");
      if (id === null) {
        return reply(await db.select(fields).from(entries).orderBy(desc(entries.createdAt), desc(entries.id)).limit(50));
      }
      if (!uuid.test(id)) return reply({ error: "invalid" }, 400);
      const [entry] = await db.select({
        name: entries.attachmentName,
        bytes: entries.attachment,
      }).from(entries).where(eq(entries.id, id));
      if (!entry?.bytes || !entry.name) return reply({ error: "missing" }, 404);
      const filename = encodeURIComponent(entry.name).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16));
      return new Response(new Uint8Array(entry.bytes), {
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
          "Content-Disposition": "attachment; filename*=UTF-8''" + filename,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (request.method !== "POST") return reply({ error: "method" }, 405);
    if (request.headers.get("Origin") !== url.origin) return reply({ error: "origin" }, 403);
    if (Number(request.headers.get("Content-Length")) > maxAttachment + 65536) {
      return reply({ error: "size" }, 413);
    }

    const form = await request.formData().catch(() => null);
    if (!form) return reply({ error: "invalid" }, 400);
    const id = form.get("id");
    const body = form.get("body");
    const link = form.get("link");
    const file = form.get("attachment");
    if (typeof id !== "string" || !uuid.test(id) ||
        typeof body !== "string" || !body.trim() || body.length > 4000 ||
        typeof link !== "string" || link.length > 2000) {
      return reply({ error: "invalid" }, 400);
    }
    const target = URL.parse(link);
    if (link && (!target || !["http:", "https:"].includes(target.protocol))) {
      return reply({ error: "link" }, 400);
    }
    const attachment = file instanceof File && file.name ? file : null;
    if (attachment && attachment.size > maxAttachment) return reply({ error: "size" }, 413);

    await db.insert(entries).values({
      id,
      body: body.trim(),
      link: target?.href ?? null,
      attachmentName: attachment?.name.toWellFormed().slice(0, 255).toWellFormed() ?? null,
      attachment: attachment ? Buffer.from(await attachment.arrayBuffer()) : null,
    }).onConflictDoNothing({ target: entries.id });
    return reply({ id }, 201);
  } catch {
    return reply({ error: "storage" }, 503);
  }
}

export const config = { path: "/api/notebook" };
