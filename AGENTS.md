# AGENTS.md

## What this is
A static, Persian-first (RTL) romantic birthday site for "Mahdieh". It has four pages and no backend, database or build step. Netlify publishes `public/` as is (see `netlify.toml`).

## Architecture
- `public/index.html`: the home page (hero, love letter, cards for the three surprises). Its styles live in its own `<style>` block. A small IntersectionObserver adds `.in` to `.reveal` elements.
- `public/snow.html`, `public/hearts.html`, `public/rose.html`: self-contained full-screen experiences. Each one has an inline `<style>` block and an inline IIFE script that draws on a `<canvas>`.
- `public/assets/style.css`: the shared design tokens (`--pink`, `--purple`, `--blue`, fonts, easing), the `.sky` and `.aurora` backgrounds, `.grad-text`, `.en` (an LTR Playfair italic span inside RTL text), `.btn`, and the `.topbar`/`.pill`/`.hint` used on the experience pages.
- `public/assets/stars.js`: the twinkling star field. It draws into `<canvas id="stars">` and is used by the home and rose pages.

## Conventions
- `dir="rtl"` and `lang="fa"` sit on `<html>`. Wrap English phrases in `.en` so they render LTR in Playfair Display.
- `--font-display` is `'Playfair Display', 'Vazirmatn'`. Playfair has no Persian glyphs, so Persian letters fall back to Vazirmatn automatically.
- Link with pretty URLs (`/snow`, `/hearts`, `/rose`). Netlify serves the matching `.html` file.
- Load images through the Netlify Image CDN (`/.netlify/images?url=/img/<file>&w=<n>&fm=webp`), not the raw files.
- Canvas code scales by `devicePixelRatio`, capped at 2, and lowers particle counts on small screens. Keep it that way so phones stay smooth.
- Respect `prefers-reduced-motion`. Each page has a reduced or static path.

## Non-obvious decisions
- `img/rose-couple.png` is AI-generated line art on pure black. It is shown with `mix-blend-mode: screen` so the black drops out. **Do not add `z-index` or `isolation` to `.stage` in `rose.html`.** Doing so creates a stacking context, and the black square shows again. On the home page the rose card uses `isolation: isolate` on purpose, so the art blends with the card's own preview background.
- The artwork's "drawing in" effect on the rose page animates `mask-position` over a gradient mask that is 220% tall. The rose halo (`.bloom`) and the sparkle origin are placed at about (50.3%, 36.5%) of the artwork. Update both if the image changes.
- The snow and heart pages build sprites ahead of time (glow dots and word images) so they avoid `shadowBlur` on every frame.
- The heart page's scene timeline is the `SCENES` array. Words, colours and captions are all edited there.
