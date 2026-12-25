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
