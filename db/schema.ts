import { customType, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const notebookEntries = pgTable("notebook_entries", {
  id: uuid().primaryKey(),
  body: text().notNull(),
  link: text(),
  attachmentName: text("attachment_name"),
  attachment: bytea("attachment"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
