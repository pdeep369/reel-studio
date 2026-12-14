# Reel Studio — design (v2, approved 14 Dec 2026)

v1 plus the owner's second round of changes and their answers to my questions. They chose to have everything built in one go.

## What it's for

The owner and their team make reels, mostly for Instagram and sometimes for YouTube Shorts: trips, major events, weddings, sports days and session promotions. It has to be universal, not tied to one genre.

What the app has to do:

- Let them pick a ready-made format, add videos, and get a finished reel built for them.
- Let them then change anything, or start from a blank reel.
- Work on a laptop, an iPhone or an Android phone, **without a Claude subscription**.
- Treat AI (Claude or another model) as optional extras.

## Decisions (from the owner)

- **Music:** music, songs and sound cuts come from his own downloaded files. He can add several, merge them, cut them and change their lengths.
- **Saving:** a Save button plus auto-save. To continue on another device he saves a **project file** and opens it there. There's no Google Drive sync.
- **Object removal:** must cover all four cases he picked: small things, people passing behind, faces or number plates, and big objects in the main shot.
- **Colour:** white balance, exposure, shades, sharpness, and "more such features" from the big apps.
- **Transitions:** smooth transitions. He sets the duration and speed of every clip himself, and can type exact timings.
- **Volume:** he can raise or lower it at a given moment.
- **Errors:** a warning message whenever anything fails.
- **iPhone videos:** a converter from MOV to MP4 that keeps the sound.
- **Hosting:** "whatever suits best for all". **My call:**
  - One self-contained web app (a single `index.html` with an optional offline helper file).
  - Published as a Claude artifact for the owner right away.
  - Shipped as a zip that works on any free static host. I recommend GitHub Pages; Netlify drag-and-drop is the no-setup route. I can publish to GitHub Pages myself if he connects GitHub.
  - It can be installed to a phone's home screen when hosted.

## Goals

1. **Auto-make:** pick a subject, see 6 formats plus Free edit, add clips and 2–4 text fields, and get a finished reel cut to the beat in about a minute. Everything stays editable.
2. **Full editor:** the everyday tools of CapCut, InShot, VN and Instagram Edits, kept simple.
3. **Export:** an MP4 (H.264 + AAC, 1080×1920, 30 or 60 fps) saved or shared to the device, plus a cover JPG.
4. **Reliable:**
   - Auto-save plus the project file, so nothing is lost.
   - Clear warnings for every failure.
   - A check before every export.
5. **Runs anywhere:** no subscription needed. AI is optional, through three routes: Claude when the app is opened inside Claude, the user's own API key (Claude, OpenAI or Gemini), or a ready-made prompt copied into any free AI chat and the answer pasted back.
6. **Manual:** a Claude Doc (exportable to PDF or Word) plus an in-app help page with the same content for teammates.

## Not possible in a browser (told to the owner)

- Removing large objects or people from the main shot the way CapCut's AI does. The app gives workarounds instead: a clean patch from another moment on a steady shot, a patch from another spot, crop or zoom, cover with a sticker, or cut the moment.
- Video stabilisation.
- Recording from the mic or camera inside the app. Voice notes are imported as files.
- Live trending lists and trending songs.

## Constraints

- **Runs in two places:**
  - **Standalone website:** downloads, Web Share and AI calls with an API key all work.
  - **Claude artifact:** a sandbox with no outside calls. Downloads go through the Claude save prompt, and AI goes through Claude's in-page assistant.
- **Devices:** Chrome or Edge on a laptop, Chrome on Android, Safari on iPhone. iPhones have tight memory limits.
- **Video formats:** iPhone HEVC .MOV plays and decodes in Safari, and in Chrome only when the hardware supports it. If a file can't be decoded, the app says so with a fix.
- **Instagram:**
  - 1080×1920, MP4 with H.264 + AAC, 30 fps.
  - Reels longer than 3 minutes aren't recommended to new audiences.
  - Safe zone: roughly the top 220 px, the bottom 320 px and the right-hand button column should stay clear.
- **YouTube Shorts:** vertical or square video, up to 3 minutes.

## Feature set (everything ships in v1)

### Start and formats

- **Home:**
  - A "What's your reel about?" box.
  - Category chips: Trip, Event, Wedding, Sports day, Session promo and Other. The chip is picked automatically from the words you type.
  - Free edit, MOV → MP4 converter, Brand kit, AI settings, Help, and Open project file.
  - My projects, with rename, duplicate, delete and save-as-file.
- **6 format cards plus a Free edit card:**
  - Each card shows a name, why it works, its length, how many clips it needs, its music style and a preview strip.
  - With AI, the cards are ranked for the subject and the text and hashtags are pre-filled.
- **Setup sheet:**
  - clips (several at once)
  - 2–4 text fields
  - music: built-in beat, files from the device (several), sound from a video, or the clips' own sound
  - length: auto, 15, 30 or 60 seconds
  - brand kit on or off
  - **Make my reel**
- **Clip scan:** looks at brightness, sharpness and motion so the cuts land on good moments. Photos get a slow zoom.
- **Try another format:** rebuilds with the same clips and text.
- **Format library:** about 30 formats across trips, events, weddings, sports, session promos and general use (the full list is in v1 of this design).

### Editor

- **Preview:**
  - 9:16, 4:5, 1:1 or 16:9 canvas; background blur, colour or brand colour.
  - Instagram and YouTube safe-zone guides.
  - Tap to select; drag, pinch or handles to move, scale and rotate.
- **Timeline:**
  - Main clips row with thumbnails.
  - Overlay rows: text, stickers, GIFs, frames, picture-in-picture, effects.
  - Audio rows: several songs, sound cuts and voice notes, each with a waveform and beat marks.
  - Drag to trim, hold and drag to reorder, pinch or slider to zoom.
  - Snap to the playhead, beats and edges.
- **Exact timing:**
  - Every item has fields for start, end, length and speed, with ±0.1 s and ±1 frame nudges.
  - A transition-length field.
- **Clips:**
  - split, delete, duplicate, replace, reorder, freeze frame, reverse
  - speed from 0.1× to 10×, with curve presets (montage, hero, bullet, flash in, flash out) or a custom curve
  - smooth slow motion that blends frames
  - "keep voice pitch" on or off
- **Transitions:**
  - none, crossfade, dip to black, dip to white, flash, zoom in, zoom out, slide (4 directions), push, whip pan with motion blur, spin, blur, glitch, circle reveal and wipe
  - each one's duration can be set, from 0.1 to 2 s, with easing
- **Colour, per clip or the whole reel:**
  - exposure, brightness, contrast, highlights, shadows, whites, blacks
  - temperature, tint, saturation, vibrance
  - HSL for 8 colour bands
  - sharpness, clarity, fade, vignette, grain
  - one-tap auto-enhance
  - 16 filter presets with a strength slider
- **Effects:** shake, zoom pulse, RGB split, glitch, VHS, fisheye, mirror, black & white, light leak, blur, flash, strobe, blackout and bounce.
- **Keyframes:** position, scale, rotation and opacity for clips, overlays and text, plus volume for audio.
- **Green screen:** chroma key with similarity and smoothness controls.
- **Masks:** circle, rectangle, heart, star and linear, with feather and invert. Blend modes: normal, screen, multiply, overlay and lighten.
- **Text:**
  - fonts for English, Hindi and Gujarati, plus importing your own fonts
  - style presets, colour, outline, shadow, background box and alignment
  - 12 in, out and loop animations
- **Captions:**
  - Type or paste lines, then time them by tapping along or spread them evenly.
  - Batch edit.
  - Styles include word-by-word highlight.
  - With an AI key (OpenAI or Gemini): auto-captions from speech, and translation.
- **Stickers and decorations:**
  - emoji
  - your own GIFs and PNGs
  - animated built-in stickers
  - frames (polaroid, film strip, floral corners, gold border, neon, scoreboard, ticket, passport stamp, brand frame), or your own PNG frame
  - layouts: split screens, picture-in-picture and grids
- **Object removal** (per clip, as regions that can follow the object):
  - Blur and Pixelate, for faces and number plates.
  - Patch from another spot, for small things on textured backgrounds.
  - Smart fill, for small things on plain backgrounds.
  - Clean plate from another moment, for people passing behind on a steady shot.
  - Follow object: automatic tracking that keeps the region on a moving object.
- **Audio:**
  - Add as many files as you like (songs, cuts, voice notes, sound from a video).
  - Split, trim, move, crossfade and loop.
  - Volume keyframes, to raise or lower the sound at any moment, plus fade in and out.
  - Ducking: music dips under the clips' sound.
  - Beat detection with cut-to-beat.
  - Built-in original beats (6 styles) and synthesised sound effects (whoosh, pop, riser, impact, click, shutter, ding).
  - Noise reduction and voice pitch.
- **Brand kit:** logo, 3 colours, fonts, @handle, contact, call to action, watermark (on or off, corner, opacity) and end-card style.
- **Editing basics:** undo and redo, copy and paste of styles and effects, and keyboard shortcuts on a laptop.

### Saving and errors

- **Saving:**
  - Auto-save to the browser after every change, plus a Save button with a "Saved ✓" indicator.
  - **Save project file** (`.reelproj`: a zip of the project and its media) and **Open project file** on any device.
- **Errors and checks:**
  - Every failure shows a warning toast saying what happened and what to do.
  - An **Issues** panel runs before export and on demand. It flags:
    - text in the unsafe zone
    - unsupported or missing media
    - a reel that's too long or too short
    - silent gaps
    - low-resolution clips
    - music shorter than the video
    - fonts that didn't load
    - low storage

### Export and converter

- **Export presets:** Instagram Reel, YouTube Short, Instagram post 4:5, Square, YouTube 16:9.
- **Settings:** 720p or 1080p, 30 or 60 fps.
- **How it exports:** fast export where the browser can encode video (WebCodecs, via Mediabunny); otherwise it records while the reel plays once (MediaRecorder).
- **After export:** progress bar and cancel, then save or share the MP4, save the cover JPG, and copy the caption and hashtags.
- **MOV → MP4 converter:** several files at once. A quick copy when the video is already H.264, otherwise a re-encode, keeping the audio either way.

## Approaches (unchanged)

- **A. Browser app (chosen).** Laptop, iPhone and Android, nothing to install.
- **B. Native Android app.** No iPhone support.
- **C. Cloud editing through connectors.** Uploads every video and costs credits.

## Left to the builder

- Look and feel
- Format timings
- Beat sound design
- Scan scoring
- Tracking and smart-fill algorithms
- File layout
- Fallbacks for each browser
