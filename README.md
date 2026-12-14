# Reel Studio

Make Instagram Reels and YouTube Shorts from your own videos, photos and music, right in the browser on a laptop, iPhone or Android phone. There is no account and nothing to install, and your videos never leave your device.

**Open the app: https://pdeep369.github.io/reel-studio/**

## What it does

- Type what the reel is about (a trip, an event, a wedding, a sports day, a session promo) and pick one of six ready formats. Add your clips and it cuts the reel to the beat for you. Free edit starts from a blank timeline.
- A full editor: split, trim, exact timings, speed and speed curves, 20 transitions, colour grading and filters, effects, text in English, Hindi and Gujarati, captions, emoji, stickers, GIFs, frames, layouts, keyframes, green screen and masks.
- Music from your own files: merge several songs, change the volume at any moment, fade, duck under speech, detect beats and cut to them. Built-in beats are included and safe to post.
- Object removal: blur or pixelate faces and number plates, patch or fill small things, use a clean plate for people walking behind, and have the box follow a moving object.
- A brand kit (logo, colours, @handle, end card, watermark), auto-save, and project files to continue on another device.
- Export to MP4 (H.264 + AAC) at 1080p or 720p for Reels, Shorts, posts and YouTube, plus a cover picture and caption.
- An iPhone MOV to MP4 converter that keeps the sound.
- Optional AI helpers: inside Claude, with your own Claude, OpenAI or Gemini key, or by copy and paste with any free AI chat.

## On a phone

Open the link, then add it to the Home Screen. On iPhone (Safari) tap Share, then Add to Home Screen. On Android (Chrome) tap the three dots, then Install app. It then opens like an app and works offline.

The full manual is under **Help** in the app.

## For developers

```bash
npm install
npm run build      # writes the site to dist/
npm test           # unit tests (Node 20+)
npm run test:e2e   # browser tests: needs Python, Playwright (Chromium) and ffmpeg; run tests/media/make_media.sh first
```

The site is plain static files (`dist/`). The `gh-pages` branch holds the built files that GitHub Pages serves; to update the website, build and replace the files on that branch.

## Privacy

Everything runs in your browser. Videos, photos and projects are stored only in that browser on that device. AI keys, if you add any, are kept in that browser and sent only to the company the key belongs to.
