# Mahdieh — a birthday night in the stars

A romantic birthday website made for Mahdieh. It has a deep night-sky look with twinkling stars and a purple-blue gradient, and uses a soft pink (#ff6b9d), purple (#c084fc) and blue (#60a5fa) palette. The text is in Persian (RTL) with English accents.

## Pages

| Path | What it is |
| --- | --- |
| `/` | Home: the couple photo in a glowing frame, the large name «مهدیه», «تولدت مبارک / Happy Birthday», a love letter, and links to the three surprises |
| `/snow` | Winter Magic: falling snow, an aurora, moonlit mountains, and glowing particles that gather into «مهدیه». Tap to scatter them |
| `/hearts` | A Heart Made of Words: LOVE, TRUST, FOREVER and Persian words (عشق، اعتماد، همیشه…) fly together into a beating heart, ending with the name. Tap to move to the next step |
| `/rose` | The couple artwork draws itself in, a rose blooms, petals fall, and "I Had No Words, So I Gave You A Rose." appears letter by letter |

## Tech

- Plain HTML, CSS and vanilla JavaScript with no framework and no build step
- Canvas 2D for every animation (star field, snow, word heart, petals)
- Google Fonts: **Playfair Display** (English) and **Vazirmatn** (Persian)
- Netlify Image CDN (`/.netlify/images?...&fm=webp`) serves sized WebP versions of the photos
- Hosted on Netlify, which publishes the `public/` folder

## Run locally

```bash
netlify dev
```

Then open the URL it prints. Image CDN URLs only work through `netlify dev` or on the deployed site. If you open the HTML files straight from disk, the images will not load.

## Project layout

```
public/
  index.html        home page
  snow.html         winter scene
  hearts.html       heart of words
  rose.html         rose & couple scene
  assets/style.css  shared colours, fonts, sky background, buttons, top bar
  assets/stars.js   shared twinkling star field with shooting stars
  img/couple.jpg    the couple photo
  img/rose-couple.png  glowing line-art couple with a rose (black background, blended with "screen")
netlify.toml        publish settings
```

## Private notebooks

The home page links to three separate notebooks:
- `/memories`: dated memories with a title, text, multiple photos, editing and deletion.
- `/daily-notes`: independent timestamped entries, editing, deletion and automatic draft recovery.
- `/shared-wishes`: editable wishes, separate pending/completed lists, progress counts and a small celebration.

All notebook data stays in the current browser's IndexedDB database, including photo blobs.
There is no application-imposed entry count limit; available browser/device storage still applies.
These pages do not send private content to the existing Supabase project. Clearing site data can
erase their contents; they are not synchronized between browsers, devices, or users. Secure
cross-device sharing would require authentication, per-couple access policies, and server-side
storage before enabling it.

The existing four pages and media are unchanged except for the new home links and corrections
to the capitalization of asset paths and the Netlify publish folder.

For a smoke test, serve the public directory with clean URL support, then run
`NB_URL=http://localhost:8888 node tests/notebooks.smoke.cjs` with Playwright and Chromium installed.

## Eight extra surprises (eleven total)

The original three surprises and three notebooks remain in place. The home page adds
a separate section at `#hidden-worlds` with seven cards plus the eighth house experience.

| Route | Interactive feature |
|---|---|
| /golden-letter | Gold envelope, opening and typed letter |
| /mahdieh-sky | Four individually interactive stars |
| /golden-heart | Gold glass heart splits to reveal a letter |
| /memory-album | Ten supplied photographs, animated pages, full-size view and private IndexedDB replacements |
| /birthday-candle | Extinguishable candle, particles and wish |
| /mystery-gift | Animated gift box with three sequential gifts |
| /butterfly-garden | Four interactive drifting butterflies |
| /heart-home | SVG house, embracing figures, progressive drawing and code panel |

The optional music panel uses one HTMLAudioElement, no autoplay, track selection,
volume and progress. Existing /audio/music.mp3 is preserved. The two audio files
provided for this update are /audio/ta-betoonam.m4a and /audio/giso-parsihan.m4a;
Giso Parsihan replaces the earlier requested Lalai because that was the supplied track.
The ten supplied photographs are public site assets. Optional local replacements remain on the current browser and are not synchronized; removing them restores the original photograph.

Build: no compilation is needed. Netlify publishes public/. Use the feature branch
for a Deploy Preview, test all experiences and both uploaded tracks, then merge
into main and publish the production deploy. Run the new browser smoke test with
Playwright/Chromium installed against a Netlify dev server or Deploy Preview:
`NB_URL=http://localhost:8888 node tests/surprises.smoke.cjs`.

## The complete birthday journey (19 surprises total)

The original 3 surprises, the earlier 8 experiences (including the glowing house),
and all 3 notebooks are unchanged in structure. A further 8 independently routed
experiences appear in the new journey section. The final surprise is only listed
after the seven-lock gate is completed.

| New route | Feature |
|---|---|
| /time-machine | Live local clock and past/present/future portals |
| /mood-letters | Four individually animated letters with typing and closing |
| /seven-secrets | Seven real completion locks and persistent progress |
| /final-surprise | Guarded, animated final door and message, replay |
| /moon-wishes | Four moon wishes and four individually tappable stars |
| /living-memories | Three perspective frames, private photo uploads, zoom and navigation |
| /mahdieh-constellation | Animated SVG spelling MAHDIEH, four clickable message stars |
| /special-moment | Separate local countdown, configured for 1405/08/04 |

### Gate rules
The seven required experiences are the earlier seven worlds, not random clicks:
- Golden Letter: open and reveal the letter.
- Mahdieh Sky: discover all four star messages.
- Golden Heart: open and reveal the message.
- Memories Album: visit all ten pages (existing completion flags are preserved).
- Birthday Candle: extinguish and reveal the wish.
- Mystery Gift: reveal all three gifts.
- Butterfly Garden: discover all four messages.

Progress is saved in localStorage on the current browser. Clearing site data or
using a different device resets discoveries. Progress performed before the
progress tracker was installed is not inferred. The final page verifies all
seven flags even on direct navigation; the countdown cannot bypass them.
This is a client-side experience lock, not server-side authentication.

### Independent special moment
1405/08/04 corresponds to 2026-10-26. Since the visitor selected only a date,
the independent countdown uses the start of that day (00:00 visitor-local time).
It is editable or clearable in that page; the original birthday countdown and
its source code are unchanged. Expired targets show the closing message and
a gated navigation link.

### Files and verification
New code: assets/birthday-progress.js, assets/journey.css, assets/journey.js and
the eight route HTML files above. The prior eight page scripts attach real
completion events; index.html only adds the additional journey section,
stylesheet and progress script. The optional music panel uses the original
pink/purple/blue palette. Both previously supplied tracks are physically included
in public/audio/ with the existing background track; Lalai was not supplied
and no external audio links are used. Gallery images remain browser-local.

No build step: Netlify publishes public/. Run local state tests:
```sh
node tests/surprises.state.cjs
node tests/music.state.cjs
node tests/journey.state.cjs
```
For browser checks with Playwright/Chromium installed, run:
`NB_URL=http://localhost:8888 node tests/journey.smoke.cjs` (Netlify dev).
Run the previous notebooks and surprise smoke tests as well.
State, syntax, media decoding and route integrity have been checked locally;
full browser/device end-to-end testing should run before production publication.
