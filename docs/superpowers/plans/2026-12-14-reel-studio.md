# Reel Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser reel editor that turns phone videos into Instagram/YouTube reels from ready formats or free editing, exporting MP4 on laptop, Android and iPhone without needing Claude.

**Architecture:** Vanilla ES modules bundled by esbuild into one self-contained `dist/index.html` (plus optional `sw.js` + manifest for home-screen install). One compositor (`render.js`) draws every frame for both preview (HTML video elements + WebGL grading) and export (Mediabunny/WebCodecs decode → canvas → H.264/AAC MP4, MediaRecorder fallback). Audio is always pre-mixed offline into one AudioBuffer (`audio.mixdown`) that preview plays and export encodes, so what you hear is what you get.

**Tech Stack:** JavaScript (ES2022), esbuild 0.25.10, mediabunny 1.66.5 + @mediabunny/aac-encoder 1.66.5, WebGL1, Web Audio, IndexedDB; tests with `node --test` and Python Playwright (Chromium 158) + ffmpeg/ffprobe.

**Spec:** `docs/design.md` (v2, approved 14 Dec 2026)

## Global Constraints

- Runs with no network calls except Google Fonts CSS/fonts and, only in standalone mode with a user key, api.anthropic.com / api.openai.com / generativelanguage.googleapis.com.
- Must work in a Claude artifact sandbox: no alert/confirm/prompt, no `<a download>` there (use the `downloads` capability), no window.open, everything degrades when `window.claude` is missing.
- Single `dist/index.html` ≤ 6 MB; AAC polyfill embedded as inert text and only evaluated when native AAC encoding is missing.
- Export target: MP4, H.264 + AAC, 1080×1920 (9:16) default, 30 fps; presets 9:16, 4:5 (1080×1350), 1:1 (1080×1080), 16:9 (1920×1080); 720p option; 60 fps option.
- Instagram safe zone guide: top 220 px, bottom 320 px, right 120 px (lower 60%) on a 1080×1920 frame.
- Text on the reel supports English, Hindi (Devanagari) and Gujarati fonts.
- Every caught failure goes to `toast(msg, {type:'error'|'warn'})` with what happened + what to do; uncaught errors are caught globally and shown the same way.
- Auto-save to IndexedDB ≤ 1 s after any edit; Save button forces it; project file is `.reelproj` (store-only zip: `project.json` + `media/<id>` + `brand.json`).
- UI: dark editor theme, 44 px touch targets, 16 px inputs, works from 360 px wide phones to desktop.

## Review Focus

- An iPhone HEVC `.mov` on a Chrome laptop that can't decode HEVC: import must warn with the fix (use converter on iPhone/Safari or set camera to Most Compatible), never hang. Test in Task 4.
- Very long source clips (10+ min) or many clips: scan, audio decode and export must only touch the used ranges and keep memory bounded. Test in Task 6 (range decode) and Task 11 (scan samples capped).
- Reload or closed tab mid-edit: the project re-opens exactly as last edited, media included. Test in Task 3/16.
- Export cancelled or failing half-way (e.g. decoder error): user gets a warning, UI returns to normal, no stuck progress. Test in Task 8.
- Fewer clips than a format expects (even 1 clip or only photos): build still makes a full-length reel by reusing moments. Test in Task 11.

---

## File structure

```
build.mjs                    bundle → dist/index.html (+ sw.js, manifest, icons)
src/main.js                  entry: boot platform, storage, UI
src/util.js                  clamp/lerp/ease/uid/time fmt/debounce/escape/emitter
src/model.js                 project schema, factories, timeline math, edit ops
src/keyframes.js             keyframe interpolation + edit helpers
src/history.js               undo/redo snapshots
src/zip.js                   crc32 + store-only zip read/write
src/storage.js               IndexedDB (projects, media, kv)
src/projectfile.js           .reelproj save/open
src/platform.js              env detection, save/share/copy, Claude capabilities
src/media.js                 import, probe, registry, thumbnails, errors
src/gif.js                   GIF decoder
src/frames.js                preview video pool + export frame sources
src/looks.js                 grade defaults, 16 filters, auto-enhance
src/gl.js                    WebGL grader/effects shader
src/text.js                  fonts, text presets, layout, draw, animations
src/stickers.js              emoji, built-in animated stickers, frames, layouts
src/fx.js                    transitions, motion/post effects
src/removal.js               regions: blur/pixelate/patch/fill/plate, inpaint, tracking
src/render.js                compositor used by preview and export
src/dsp.js                   FFT, WSOLA, pitch, denoise, beats, RMS (pure)
src/audio.js                 decode cache, peaks, mixdown, WAV encode
src/synth.js                 built-in beats + sound effects
src/player.js                preview playback controller
src/exporter.js              WebCodecs/Mediabunny export + MediaRecorder fallback + cover
src/converter.js             MOV/any → MP4
src/analyze.js               clip scan (brightness/sharpness/motion)
src/formats.js               categories + format library data
src/builder.js               category detection, suggestions, build project from format
src/ai.js                    Claude sample / API keys / copy-paste; ideas, captions, translate, TTS
src/issues.js                pre-export checks
src/help.js                  manual content (in-app)
src/ui/dom.js, ui/icons.js   h() builder, SVG icons
src/ui/widgets.js            slider, number+nudge, toggle, segmented, color, select, sheet, toast
src/ui/app.js                store, edit(), router, global errors
src/ui/home.js               home + projects
src/ui/formats.js            format picker + setup sheet + build progress
src/ui/editor.js             editor shell, preview interactions, top bar
src/ui/timeline.js           timeline rows, trim/move/reorder/zoom
src/ui/panels.js             toolbar + all property panels
src/ui/export.js             export dialog + result
src/ui/tools.js              converter, brand kit, settings, help screens
src/styles.css
static/sw.js, static/manifest.webmanifest, static/icon.svg
tests/unit/*.test.mjs        node --test
tests/media/make_media.sh    ffmpeg test clips
tests/e2e/*.py               Playwright scenarios (served from dist/)
```

---

### Task 1: Scaffold, build and test harness

**Files:** Create `build.mjs`, `package.json` scripts, `src/main.js` (stub), `src/styles.css` (tokens), `static/*`, `tests/media/make_media.sh`, `tests/e2e/harness.py`, `tests/e2e/test_smoke.py`.

**Interfaces:** Produces `npm run build` → `dist/index.html`, `dist/sw.js`, `dist/manifest.webmanifest`, `dist/icon-192.png`, `dist/icon-512.png`; `npm test` → node unit tests; `python3 tests/e2e/<file>.py` uses `harness.open_app(page_args) -> (browser, page, console_errors)` serving `dist/` on `http://localhost:8790`. Test media in `tests/media/out/`: `clip_a.mp4` (6 s, 1080×1920 H.264 + 440 Hz AAC, moving gradient), `clip_b.mp4` (5 s, 1920×1080), `clip_c.mov` (4 s H.264/AAC in MOV), `clip_vp9.webm` (3 s), `photo.jpg`, `logo.png` (alpha), `anim.gif` (3 frames), `song.mp3` (20 s 120 BPM click+tone), `voice.wav` (3 s).

- [ ] Step 1: Write `test_smoke.py`: page loads, `document.title == "Reel Studio"`, `#app` has children, zero console errors.
- [ ] Step 2: Run it → FAIL (no dist).
- [ ] Step 3: Implement build (esbuild bundle `src/main.js` iife, minify, inline CSS + JS; read `@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.min.js` into `<script type="text/plain" id="aac-src">`); main.js renders a placeholder.
- [ ] Step 4: Run smoke → PASS; `bash tests/media/make_media.sh` creates all files (ffprobe lists streams).
- [ ] Step 5: Commit.

### Task 2: Model, keyframes, history (pure)

**Files:** `src/util.js`, `src/model.js`, `src/keyframes.js`, `src/history.js`; tests `tests/unit/model.test.mjs`, `keyframes.test.mjs`, `history.test.mjs`.

**Interfaces (produces):**
- `ASPECTS = {'9:16':[1080,1920],'4:5':[1080,1350],'1:1':[1080,1080],'16:9':[1920,1080]}`
- `newProject({name, aspect='9:16'}) → Project` with `{v:1,id,name,created,updated,aspect,w,h,fps:30,bg:{type:'blur',color:'#000000'},clips:[],overlays:[],audio:[],captions:{lines:[],style:'clean',y:0.7,font:'Poppins',size:64,color:'#ffffff',hi:'#ffd400'},look:{grade:{},filter:null,amt:1},ducking:{on:true,level:0.3},meta:{}}`
- `newClip(media, opts) → Clip` fields: `id, media, kind:'video'|'image'|'card', in, out, dur, speed:1, curve:null, smooth:false, keepPitch:true, volume:1, mute:false, volKf:[], fadeIn:0, fadeOut:0, fit:'fill', tf:{x:0,y:0,s:1,r:0,fh:false,fv:false}, kf:{}, ken:null, grade:{}, filter:null, amt:1, fx:[], regions:[], chroma:null, mask:null, blend:'normal', reverse:false, color:'#000', label:'', tr:{type:'none',dur:0.4,ease:'inOut'}`
- `newOverlay(type, opts) → Overlay` common: `id,type,start,end,x:0.5,y:0.5,w:0.6,r:0,o:1,z,kf:{},anim:{in:'fade',out:'fade',loop:null,inDur:0.35,outDur:0.3}` (+ type fields)
- `newAudioClip(media, opts) → AudioClip`: `id,media,kind:'music'|'voice'|'sfx'|'beat',lane,start,in,out,volume:1,volKf:[],fadeIn:0,fadeOut:0,loop:false,pitch:0,denoise:false,duck:true`
- `clipLen(clip) → number`; `curveMean(curve) → number`; `sourceTime(clip, local) → number`; `speedAt(clip, local) → number`
- `layout(project) → [{clip, i, start, end, len, trIn, trOut}]`; `duration(project) → number`
- `activeMain(project, t) → [{clip, local, role:'solo'|'a'|'b', p, tr}]`
- `findItem(project, id) → {kind:'clip'|'overlay'|'audio', item, list, index}|null`
- ops: `splitAt(project, id, t) → newId|null`, `removeItem(project,id)`, `duplicateItem(project,id) → newId`, `moveClip(project, from, to)`, `setClipLen(project, id, len)`
- `CURVES = {montage, hero, bullet, flashIn, flashOut}` (arrays of `{x,y}`, x∈[0,1], y = speed)
- keyframes: `kfValue(list, t, def) → number`, `kfSet(list, t, v) → list`, `kfRemove(list, t, tol=0.05) → list`
- history: `createHistory(limit=100) → {push(snapshot, key), undo(current), redo(current), canUndo(), canRedo(), clear()}` where snapshots are JSON strings and same `key` within 800 ms coalesces.

- [ ] Step 1: Tests: `clipLen` = (out−in)/speed for video, `dur` for image; curve `[{x:0,y:1},{x:1,y:1}]` mean 1; `layout` of 3 clips 4 s each with 0.5 s transitions → starts `[0,3.5,7]`, duration 11; transition clamped to half the shorter clip; `sourceTime` with speed 2 at local 1 → in+2; with hero curve sourceTime(end) == out (±1e-6) and monotonic; `activeMain` at 3.75 → roles a/b with p=0.5; `splitAt` makes two clips whose lens sum to original; `kfValue` linear midpoint; history undo/redo round trip and coalescing.
- [ ] Step 2: Run `node --test tests/unit` → FAIL.
- [ ] Step 3: Implement. Curve integration: piecewise-linear speed y(x) over normalized timeline position; `L = (out-in)/(speed*mean)`; `sourceTime = in + speed*L*∫₀^{local/L} y`.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit.

### Task 3: Zip, storage, project file

**Files:** `src/zip.js`, `src/storage.js`, `src/projectfile.js`; tests `tests/unit/zip.test.mjs`, e2e `tests/e2e/test_storage.py`.

**Interfaces:** `crc32(u8, crc?) → uint32`; `makeZip([{name, data: Blob|Uint8Array|string}]) → Promise<Blob>`; `readZip(blob) → Promise<Map<string,Blob>>`; storage `openDB() → Promise`, `putProject(p)`, `getProject(id)`, `listProjects() → [{id,name,updated,thumb,dur}]`, `deleteProject(id)`, `putMedia(meta, blob)`, `getMedia(id) → {meta, blob}`, `getKV(key)`, `setKV(key,val)`, `estimate() → {usage, quota}`; `saveProjectFile(project, {brand}) → Promise<Blob>`; `openProjectFile(file) → Promise<{project, media:[{meta, blob}], brand}>`.

- [ ] Step 1: Tests: `crc32("123456789") === 0xCBF43926`; zip round trip of text + 1 MB binary preserves bytes; `readZip` of a file made by `zip -0` CLI works; e2e: put project + media, reload page, list shows it and media blob size matches.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement (store method 0, data descriptors off, UTF-8 names flag; reader parses central directory and slices the Blob lazily). Quota errors throw `{code:'quota'}`.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit.

### Task 4: Platform, media import, GIF

**Files:** `src/platform.js`, `src/media.js`, `src/gif.js`; tests `tests/unit/gif.test.mjs`, e2e `tests/e2e/test_media.py`.

**Interfaces:** `env {inClaude, isIOS, isAndroid, isMobile, standalone}`; `initPlatform() → Promise<{downloads, sample, dictation}>`; `saveBlob(blob, name) → Promise<'saved'|'shared'|'downloaded'>`; `shareBlob(blob, name) → Promise<boolean>`; `copyText(s) → Promise<boolean>`. Media: `MediaItem {id,name,type:'video'|'image'|'audio'|'gif',mime,size,duration,w,h,hasAudio,codec,canDecode,url,blob}`; `importFiles(files, {onProgress}) → Promise<{items, errors:[{name,msg,fix}]}>`; `getItem(id)`; `restoreItem(meta, blob)`; `filmstrip(item, {h, n}) → Promise<string>`; `frameAt(item, t, w) → Promise<HTMLCanvasElement>`; `gif.decodeGif(u8) → {w,h,frames:[{rgba:Uint8ClampedArray,delay}],dur}`.

- [ ] Step 1: Tests: decode `anim.gif` → 3 frames, delays from file, frame 2 pixel colour matches; e2e import all test media → types/durations/dims right (portrait clip_a w=1080 h=1920), `clip_c.mov` imports, a renamed garbage `.mp4` produces an error entry with a fix text (not a crash).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement; probe via Mediabunny `Input` (codec, `canDecode()`, duration, display size) with `<video>` fallback; HEVC not decodable → error `{msg:"This iPhone video uses HEVC, which this browser can't decode", fix:"Open Reel Studio in Safari or on the iPhone and use MOV→MP4, or set Camera → Formats → Most Compatible"}`.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit.

### Task 5: Looks, GL grader, text, stickers, effects, removal, compositor

**Files:** `src/looks.js`, `src/gl.js`, `src/text.js`, `src/stickers.js`, `src/fx.js`, `src/removal.js`, `src/render.js`; tests `tests/unit/removal.test.mjs`, `tests/unit/looks.test.mjs`, e2e `tests/e2e/test_render.py`.

**Interfaces:** `GRADE_KEYS` (exposure, brightness, contrast, highlights, shadows, whites, blacks, temp, tint, sat, vib, sharp, clarity, fade, vignette, grain; each −100..100) + `hsl` (8×[h,s,l]); `FILTERS` (16 `{id,name,grade}`); `mixGrade(base, filter, amt) → grade`; `autoEnhance(rgba,w,h) → grade`; `createGrader() → {apply(src, sw, sh, grade, gfx, chroma, t) → canvas|null}`; `FONTS` (≥14 incl. 'Noto Sans Gujarati', 'Noto Sans Devanagari', 'Baloo Bhai 2', 'Hind'), `TEXT_PRESETS` (≥10), `TEXT_ANIMS` (≥12), `drawText(ctx, ov, t, W, H) → box`, `registerFont(name, blob) → Promise` (user fonts, stored in kv); `STICKERS`, `FRAMES` (polaroid, film, floral, gold, neon, scoreboard, ticket, passport, brand, rounded), `EMOJI`, `LAYOUTS`, `drawSticker(ctx, ov, t, W, H, brand) → box`, `drawFrame(ctx, ov, t, W, H, brand)`; `TRANSITIONS` (none, fade, black, white, flash, zoomin, zoomout, slideL/R/U/D, push, whip, spin, blur, glitch, circle, wipe), `drawTransition(ctx, type, p, drawA, drawB, W, H)`; `EFFECTS` (shake, pulse, rgb, glitch, vhs, fisheye, mirror, bw, leak, blur, flash, strobe, blackout, bounce); `regionAt(reg, srcT)`, `inpaint(rgba,w,h,mask) → rgba`, `matchTemplate(...)`, `applyRegions(ctx, src, regions, srcT, w, h)`; `createRenderer(canvas) → {render(project, t, src, opts) → {boxes}}` where `src = {video(key,item,srcT) → drawable|null, image(id), gif(id,t)}`.

- [ ] Step 1: Tests: inpaint fills a masked hole in a flat colour image with that colour (±2); matchTemplate finds a moved square within 1 px; `mixGrade(neutral, filter, 0)` neutral; smooth slow-mo blends the previous rendered frame (history canvas per clip, weight 0.5); e2e: render a red image clip with exposure +50 → mean brighter than 0; vignette → corner darker than centre; crossfade at p=0.5 between red and blue clips → purple-ish centre; text overlay draws non-background pixels inside its box; blur region changes pixels only inside region.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement (single fragment shader; filters are grade presets; frames/stickers drawn with Canvas 2D paths; inpaint = push-pull pyramid; tracking = SAD template match on 2× downscaled grey within radius).
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit.

### Task 6: DSP, audio, synth

**Files:** `src/dsp.js`, `src/audio.js`, `src/synth.js`; tests `tests/unit/dsp.test.mjs`, e2e `tests/e2e/test_audio.py`.

**Interfaces:** `fft(re, im)`; `wsola(channels, rate) → channels` (output length ≈ len/rate); `resample(ch, factor)`; `pitchShift(channels, semis)`; `denoise(channels, sr, amount)`; `detectBeats(mono, sr) → {bpm, beats, offset}`; `rmsEnvelope(mono, sr, hop) → Float32Array`; audio `audioCtx()`, `decodeRange(item, start, end) → Promise<AudioBuffer>` (cached, range-only), `decodeFile(item) → Promise<AudioBuffer>`, `peaks(item, n) → Promise<Float32Array>`, `mixdown(project, {sampleRate:48000, onProgress, signal}) → Promise<AudioBuffer>`, `encodeWav(buffer, {mono, rate}) → Blob`; synth `BEAT_STYLES` (pop, cinematic, lofi, dhol, piano, sports with default bpm), `makeBeat(style, bpm, seconds) → Promise<AudioBuffer>`, `SFX` (whoosh, pop, riser, impact, click, shutter, ding, swoosh), `makeSfx(kind) → Promise<AudioBuffer>`.

- [ ] Step 1: Tests: wsola rate 2 on a 1 s 440 Hz sine → length 0.5 s ±2 %, zero-crossing frequency 440 ± 10; detectBeats on click track at 120 BPM → bpm 120 ± 1 and beats spaced 0.5 ± 0.02 s; denoise lowers RMS of white noise ≥ 50 % while keeping a sine within 3 dB; pitchShift +12 doubles frequency ±3 %; e2e: mixdown of a project with clip_a (speed 2, keep pitch) + song.mp3 with volume keyframe 1→0 → buffer length = duration × 48000 ± 1 frame, RMS of last second < first second; `decodeRange` of a 1 s window returns ~1 s; makeBeat('dhol',100,8) non-silent, 8 s.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement (OfflineAudioContext graph per clip with GainNode automation sampled at 50 Hz; ducking = sidechain RMS of clip bus > −35 dBFS → music × level with 0.15 s ramps; master DynamicsCompressor as limiter).
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit.

### Task 7: Preview player

**Files:** `src/frames.js` (preview pool), `src/player.js`; e2e `tests/e2e/test_player.py`.

**Interfaces:** `createPreviewSource() → {video(key,item,srcT,state) → HTMLVideoElement|null, image(id), gif(id,t), sync(plan, t, playing), releaseAll()}`; `createPlayer({canvas, getProject, onTime, onState}) → {play(), pause(), toggle(), seek(t), time, playing, renderNow(), audioDirty(), destroy()}`. Clock = AudioContext time when mix ready, else performance.now. Video elements muted; resync when drift > 0.12 s.

- [ ] Step 1: e2e: project with 2 clips; play 2 s → `time` in [1.7, 2.4], canvas pixels change; `seek(5.5)` paused → frame shows clip 2 colour; editing volume marks audio dirty and remix finishes < 3 s.
- [ ] Step 2: Run → FAIL. Step 3: Implement. Step 4: Run → PASS. Step 5: Commit.

### Task 8: Exporter

**Files:** `src/frames.js` (export sources), `src/exporter.js`; e2e `tests/e2e/test_export.py`.

**Interfaces:** `pickEngine({width,height,fps}) → Promise<'webcodecs'|'recorder'>`; `exportReel(project, {width,height,fps,engine,signal,onProgress}) → Promise<{blob, ext:'mp4'|'webm', mime, engine, warnings}>`; `exportCover(project, t, w) → Promise<Blob>`; errors thrown as `{code:'cancelled'|'decode'|'encode'|'memory', msg, fix}`.

- [ ] Step 1: e2e: 6 s project (clip_a + photo + text + song) → webcodecs export → ffprobe: h264 1080×1920, aac, duration 6 ± 0.1, ≥ 178 frames; cancel at 30 % → `code:'cancelled'` and UI-free state; `engine:'recorder'` export → non-empty playable file.
- [ ] Step 2: Run → FAIL. Step 3: Implement (Mediabunny Output + Mp4OutputFormat fastStart 'in-memory', CanvasSource avc bitrate 10 Mbps@1080p30, AudioBufferSource aac 192 kbps; register AAC polyfill when `canEncodeAudio('aac')` false; per-layer `CanvasSink.canvasesAtTimestamps`). Step 4: PASS. Step 5: Commit.

### Task 9: Converter

**Files:** `src/converter.js`; e2e `tests/e2e/test_converter.py`.

**Interfaces:** `convertToMp4(file, {mode:'compatible'|'fast', signal, onProgress}) → Promise<{blob, name, copied:boolean}>`; `reverseRange(item, start, end, {onProgress, signal}) → Promise<Blob>` (decodes the range at ≤1080p into JPEG frames in memory, re-encodes them backwards with reversed audio — used by the Reverse clip tool, max 30 s).

- [ ] Step 1: e2e: clip_c.mov fast → copied, ffprobe h264+aac same duration; clip_vp9.webm compatible → h264 + aac; reverseRange(clip_a, 1, 3) → 2 s MP4 whose first frame matches source frame at 3 s.
- [ ] Step 2: FAIL. Step 3: Implement with `Conversion.init`. Step 4: PASS. Step 5: Commit.

### Task 10: Scan, formats, builder

**Files:** `src/analyze.js`, `src/formats.js`, `src/builder.js`; tests `tests/unit/builder.test.mjs`.

**Interfaces:** `scanVideo(item, {maxSamples:40}) → Promise<{t:Float32Array, score:Float32Array}>`; `bestStart(scan, len, from, to) → number`; `CATEGORIES` (trip, event, wedding, sports, session, other); `FORMATS` (≥30, each `{id,name,cats,why,len,clips:[min,max],music:{style,bpm},look:{filter,amt},frame,font,textPreset,fields:[{key,label,ph}],seq:[segments],repeat:[from,to],end:'brand'|null,caption,tags}`); `detectCategory(subject) → id`; `suggestFormats(cat, subject) → Format[6]`; `fillText(tpl, fields) → string`; `buildFromFormat(fmt, {items, scans, fields, music, length, brand, subject}) → Project`.

- [ ] Step 1: Tests: detectCategory("Annual sports day 2026")='sports', "Riya weds Arjun"='wedding', "Manali trip"='trip', "Workshop on drones"='session', "college fest"='event'; every category returns 6 unique formats; build with 1 photo + length 15 → duration 15 ± 0.5 and ≥ 4 clips (reuse); build with 8 videos, auto → duration within format len ± 2 beats; blank field → that text overlay omitted; brand on → last overlay is end card; all clip cuts land on beat grid (±0.02 s).
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS. Step 5: Commit.

### Task 11: AI and issues

**Files:** `src/ai.js`, `src/issues.js`; tests `tests/unit/ai.test.mjs`, `tests/unit/issues.test.mjs`.

**Interfaces:** `aiModes() → {claude:boolean, key:string|null, paste:true}`; `askAI(prompt, {json}) → Promise<any>` (throws `{code:'no_ai'|'auth'|'network'|'quota'|'parse', msg, fix}`); `ideasPrompt(subject, cat, formats) → string`; `parseIdeas(text, formats) → {order:[id], fields:{[id]:{}}, caption, hashtags}`; `extractJson(text) → any`; `transcribe(wavBlob, lang) → Promise<[{start,end,text}]>` (OpenAI whisper-1 verbose_json or Gemini); `translateLines(lines, lang) → Promise<string[]>`; `speak(text, voice) → Promise<Blob>` (OpenAI); `checkProject(project, {items}) → [{level:'error'|'warn'|'info', code, msg, fix, id}]`.

- [ ] Step 1: Tests: extractJson from fenced ```json block and from text with prose around; parseIdeas ignores unknown ids and fills to 6; checks: text box y > 0.83 → `unsafe_text`, duration > 180 → `too_long`, < 3 → `too_short`, clip media missing → `missing_media` error, empty project → `empty`, music shorter than reel → `music_short`.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS. Step 5: Commit.

### Task 12: UI shell, home, brand, settings, help, converter screen

**Files:** `src/ui/dom.js`, `src/ui/icons.js`, `src/ui/widgets.js`, `src/ui/app.js`, `src/ui/home.js`, `src/ui/tools.js`, `src/help.js`, `src/styles.css`, `src/main.js`; e2e `tests/e2e/test_ui_home.py`.

**Interfaces:** `store {project, items, sel, ui}`; `edit(mutator, {key, audio:boolean, render:boolean})`; `toast(msg, {type, action:{label,fn}, ms})`; `go(name, params)`; screens `home|formats|editor|converter|brand|settings|help`.

- [ ] Step 1: e2e: home shows subject box, 6 category chips, Free edit, Open project file, MOV→MP4, Brand kit, Help; Free edit opens editor with empty project; brand kit saved values survive reload; thrown error in a handler shows an error toast; screenshots at 390×844 and 1280×800.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS. Step 5: Commit.

### Task 13: Format flow UI

**Files:** `src/ui/formats.js`; e2e `tests/e2e/test_ui_formats.py`.

- [ ] Step 1: e2e: type "Annual sports day" → sports chip active → 6 cards + Free edit; choose card → setup sheet; add clip_a, clip_b, photo; fill fields; Built-in beat; Make my reel → editor shows ≥ 3 clips, 1 music clip, title overlay with typed text; "Try another format" rebuilds with same media.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS. Step 5: Commit.

### Task 14: Editor, timeline, panels

**Files:** `src/ui/editor.js`, `src/ui/timeline.js`, `src/ui/panels.js`; e2e `tests/e2e/test_ui_editor.py`.

**Interfaces:** debug hook `window.__rs = {store, player, edit}` for tests only.

- [ ] Step 1: e2e (through UI clicks): add media; split at playhead; set exact length via number field; speed 2× and hero curve; transition crossfade 0.6 s; colour exposure +30 and filter; add text, change font to Noto Sans Gujarati and animation; add emoji, GIF and frame; add removal blur region and run Follow; add caption lines + spread evenly; add two songs, volume keyframe at playhead, fade out; undo ×3 / redo ×1 changes model accordingly; keyboard: Space toggles play, S splits, Delete removes; Issues badge shows unsafe-text warning when text dragged to bottom.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS. Step 5: Commit.

### Task 15: Export UI, project file UI, PWA

**Files:** `src/ui/export.js`, edits in `src/ui/editor.js`, `src/ui/home.js`, `static/sw.js`; e2e `tests/e2e/test_ui_export.py`.

- [ ] Step 1: e2e: Export → preset Instagram Reel → progress → result shows video and Save; downloaded file probes as h264/aac 1080×1920; Save project file → open it on a fresh profile → same clip count, overlay text, audio clips and media playable; reload mid-edit restores project.
- [ ] Step 2: FAIL. Step 3: Implement. Step 4: PASS. Step 5: Commit.

### Task 16: Ship

**Files:** `dist/*`, Claude artifact, `reel-studio-site.zip`, manual Claude Doc.

- [ ] Step 1: Full `npm test` + all e2e green; visual check of home, formats, editor, export at 390×844 and 1280×800.
- [ ] Step 2: Publish `dist/index.html` as artifact; declare capabilities `{downloads:true, sample:{}, dictation:{}}`; zip `dist/` for hosting.
- [ ] Step 3: Write the manual as a Claude Doc (quick start, formats, editor tools, audio, colour, removal, saving/project files, converter, export & posting checklist, AI options, hosting it free, troubleshooting).
- [ ] Step 4: Commit and hand over.
