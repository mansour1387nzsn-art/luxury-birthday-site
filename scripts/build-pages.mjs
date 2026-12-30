import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const srcDir = path.join(rootDir, 'public');
const outDir = path.join(rootDir, '_site');

const rawBase = process.env.PAGES_BASE ?? '/luxury-birthday-site';
const base = rawBase === '/' ? '' : ('/' + rawBase.replace(/^\/+|\/+$/g, ''));
const origin = (process.env.PAGES_ORIGIN ?? 'https://mansour1387nzsn-art.github.io').replace(/\/+$/, '');

// Clean and copy public/ -> _site/ without modifying public/
fs.rmSync(outDir, { recursive: true, force: true });
fs.cpSync(srcDir, outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, '.nojekyll'), '');

function walk(dir, rel = '') {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryRel = rel ? `${rel}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walk(full, entryRel));
    else results.push({ rel: entryRel, full });
  }
  return results;
}

const files = walk(outDir);
const pageSlugs = new Set(
  files
    .filter((f) => f.rel.endsWith('.html') && f.rel !== 'index.html' && !f.rel.includes('/'))
    .map((f) => f.rel.replace(/\.html$/, ''))
);

function rewriteNetlifyImageUrl(rawUrl, absolute = false) {
  const qIndex = rawUrl.indexOf('?');
  const params = new URLSearchParams(qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '');
  const target = params.get('url');
  if (!target) return rawUrl;
  const normalized = target.startsWith('/') ? target : '/' + target;
  return (absolute ? origin : '') + base + normalized;
}

function prefixLocalPath(val) {
  if (!val.startsWith('/') || val.startsWith('//')) return val;
  if (base && (val === base || val.startsWith(base + '/'))) return val;
  if (val === '/' || val.startsWith('/#') || val.startsWith('/?')) return base + val;
  if (/^\/(assets|audio|img)(\/|$)/.test(val)) return base + val;
  const slug = val.slice(1).split(/[?#]/)[0];
  if (pageSlugs.has(slug)) return base + val;
  return val;
}

for (const file of files) {
  if (file.rel.endsWith('.html')) {
    let html = fs.readFileSync(file.full, 'utf8');

    // og:image -> absolute GitHub Pages URL (no Netlify Image CDN)
    html = html.replace(
      /(<meta[^>]+property=["']og:image["'][^>]+content=["'])(\/\.netlify\/images\?[^"']+)(["'])/gi,
      (_, pre, url, post) => `${pre}${rewriteNetlifyImageUrl(url, true)}${post}`
    );

    // Strip srcset/imagesrcset attributes that point to Netlify Image CDN
    html = html.replace(/\s+(?:image)?srcset=["'][^"']*\/\.netlify\/images\?[^"']*["']/gi, '');
    html = html.replace(/\s+(?:image)?sizes=["'][^"']*["']/gi, '');

    // Rewrite remaining /.netlify/images?url=... attributes (href/src)
    html = html.replace(
      /\b(href|src)=(["'])(\/\.netlify\/images\?[^"']+)\2/gi,
      (_, attr, quote, url) => `${attr}=${quote}${rewriteNetlifyImageUrl(url, false)}${quote}`
    );

    // Prefix root-absolute href/src attributes with base path
    html = html.replace(
      /\b(href|src)=(["'])(\/[^"']*)\2/gi,
      (_, attr, quote, val) => `${attr}=${quote}${prefixLocalPath(val)}${quote}`
    );

    fs.writeFileSync(file.full, html, 'utf8');
  } else if (file.rel.endsWith('.js')) {
    let js = fs.readFileSync(file.full, 'utf8');

    // Prefix quoted runtime paths for assets, audio, img, and page routes
    js = js.replace(/(['"])(\/(?:assets|audio|img)\/[^'"\s\\]*)\1/g, (match, quote, val) => {
      return `${quote}${prefixLocalPath(val)}${quote}`;
    });

    js = js.replace(/(['"])(\/[a-z0-9-]+)\1/gi, (match, quote, val) => {
      const slug = val.slice(1);
      if (pageSlugs.has(slug)) return `${quote}${base}${val}${quote}`;
      return match;
    });

    fs.writeFileSync(file.full, js, 'utf8');
  } else if (file.rel.endsWith('.css')) {
    let css = fs.readFileSync(file.full, 'utf8');
    css = css.replace(/url\((['"]?)(\/(?:assets|audio|img)\/[^)'"]+)\1\)/gi, (_, quote, val) => {
      return `url(${quote}${prefixLocalPath(val)}${quote})`;
    });
    fs.writeFileSync(file.full, css, 'utf8');
  }
}

console.log(`Built GitHub Pages site in _site/ with base="${base}" (${files.length} files copied).`);
