# New Look and Format Upgrades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the owner's chosen upgrades: home mic, covers and small buttons; a six-button editor dock with labelled rows, big play and an Export label; cleaner spacing with first-run tips; formats previewed with your own clips; My formats; festival formats. Then publish to GitHub.

**Architecture:** Vanilla ES modules bundled by esbuild into one HTML file. The new pure logic gets its own modules with Node unit tests: `src/myformats.js` and the festival entries in `src/formats.js`. The UI changes stay in the existing screen modules, plus small new helpers `src/ui/voice.js` and `src/ui/tips.js`, verified with Playwright e2e tests.

**Tech Stack:** JS (ES2022), esbuild, mediabunny, node:test, Python Playwright (Chromium).

**Spec:** `docs/superpowers/specs/2026-12-14-look-and-formats-design.md`

## Global Constraints
- **Colours:** keep today's palette (dark backgrounds, marigold `--mari` for primary actions, teal for selection). No new colour roles.
- **Touch targets:** every tappable control is at least `var(--tap)` (44 px) on touch screens.
- **Build:** no new npm dependencies, and the build stays a single `dist/index.html` plus the PWA files. It must run on GitHub Pages under `/reel-studio/` and inside the Claude artifact sandbox.
- **Copy:** sentence case and plain verbs, with the action keeping the same name through the flow.
- **Motion:** `prefers-reduced-motion` turns off non-essential motion (tips animation, mic pulse).
- **Tests:** all existing tests stay green, and Help text matches the UI.

## Review Focus
1. Speech recognition missing or denied: the mic is hidden or explains itself, and typing still works.
2. Own-clip preview with a video the browser can't decode (HEVC on desktop): that card falls back to the coloured demo, and the others still show.
3. My format with fewer clips than slots, an empty text, or its song deleted: it still builds; a missing song shows as an Issue, never a crash.
4. Dock on a 360 px wide phone: all six buttons fit without scrolling and the labels aren't cut.
5. Tips with storage blocked: they show at most once per visit, Escape closes them, and they never trap the editor.

---

### Task 1: Festival formats

**Files:** Modify `src/formats.js` and `src/builder.js` (KEYWORDS), plus `tests/unit/builder.test.mjs` (category list). Test: `tests/unit/festival.test.mjs`.

**Interfaces:** Produces `CATEGORIES` with `{ id: 'festival', name: 'Festival' }` between wedding and sports. Also produces formats `fe_garba`, `fe_uttarayan`, `fe_diwali`, `fe_holi` and `fe_wishes`, with `ev_recap.cats` including `'festival'`. Format `overlays` entries may carry `char` for emoji.

- [ ] Write `festival.test.mjs`:
  - `detectCategory` maps 'Navratri garba night', 'Uttarayan 2027', 'Diwali party', 'Holi with friends', 'નવરાત્રી', 'दिवाली' to 'festival'. 'Riya weds Arjun' stays 'wedding'.
  - `suggestFormats('festival','')` returns 6 unique formats, including the four named ones.
  - Each festival format builds at 15 and 30 s with 3 clips and puts its title text on screen.
  - Uttarayan shows a 🪁 emoji overlay.
- [ ] Run it: expect FAIL ('festival' unknown).
- [ ] Add the formats and keywords. Extend the builder's `fmt.overlays` handling to pass `char`. Update the category-order assertion in `builder.test.mjs`.
- [ ] Run `npm test`: all pass.
- [ ] Commit.

### Task 2: My formats core

**Files:** Create `src/myformats.js` and `tests/unit/myformats.test.mjs`. Modify `src/storage.js` (gcMedia keeps template media).

**Interfaces:** Produces:
- `templateFromProject(project, { brand }) -> Template`, where `{ v: 1, aspect, w, h, fps, bg, look, meta: { useBrand, caption, hashtags }, slots: Slot[], overlays, audio, captionsStyle, dur }`. A Slot is a clip without media/in/out, with `kind` 'video'|'image'|'card' and `len`.
- `templateTexts(tpl) -> [{ id, text }]`, the editable text overlays.
- `templateMedia(tpl) -> string[]`.
- `projectFromTemplate(tpl, items, { texts = {}, name }) -> project`. It fills slots in order, reuses items when there are fewer, keeps each slot's length, and ignores extra items.
- `slotCount(tpl) -> number`.

- [ ] Write tests:
  - The template drops clip media but keeps cards, text overlays, music (with media id) and the look. Voice notes and video overlays are dropped.
  - `projectFromTemplate` with 2 items for 4 media slots → 4 clips alternating items, same total duration (±0.01), texts replaced by id, new ids.
  - Video slots get a window inside the item's duration (`out <= duration`), and a reused video gets a later window when it has room.
  - With 6 items for 4 slots → 4 clips.
  - `templateMedia` lists the song id.
- [ ] Run: FAIL (module missing).
- [ ] Implement. `gcMedia` also keeps `templateMedia` of every saved format.
- [ ] Run `npm test`: pass.
- [ ] Commit.

### Task 3: Home: mic, covers, small buttons

**Files:** Create `src/ui/voice.js`. Modify `src/ui/home.js`, `src/ui/editor.js` (thumb 180 px) and `src/styles.css`. Test: `tests/e2e/test_home2.py`.

**Interfaces:** Produces `voiceInput({ lang }) -> { supported: bool, start(onText, onState) -> Promise, stop() }`. It uses `caps.dictation` when present, else `SpeechRecognition`/`webkitSpeechRecognition`.

- [ ] Write the e2e test with a fake `webkitSpeechRecognition` injected by `init_script`:
  - The mic button exists in `.hero-input`.
  - Clicking it fills `#subject` with the fake result ('Diwali party at the society') and picks the Festival chip.
  - Without the fake, the mic button is hidden.
  - The projects area shows `.cover` cards with an `img` once a reel was edited (create via Free edit + clip, go back).
  - The four small buttons exist (`.mini-tools` button names: Free edit, Open project file, MOV → MP4, Brand kit), each at least 44 px tall.
- [ ] Run: FAIL.
- [ ] Implement: voice.js, the mic button (`aria-label` "Speak the subject" / "Stop listening"), covers row (`.covers`), `.mini-tools`, and the thumb width of 180.
- [ ] Run test_home2 and test_ui_home: pass.
- [ ] Commit.

### Task 4: Editor dock, labelled rows, big play, Export label, tips

**Files:**
- Modify `src/ui/panels.js` (toolsFor root dock and groups), `src/ui/editor.js` (dock state, Done button, transport, More → "Show tips"), `src/ui/timeline.js` (row labels) and `src/styles.css`.
- Create `src/ui/tips.js`.
- Modify `tests/e2e/harness.py`: `open_app(..., tips=False)` marks tips seen, and a shared `tool(page, name)` helper knows the groups.
- Update callers in test_ui_editor, test_ui_export, test_ui_formats and test_fixes.
- Test: `tests/e2e/test_dock.py`.

**Interfaces:**
- `toolsFor(cx)` with no selection returns `ed.dockGroup` null → six `.tool.big` buttons (Add, Edit, Audio, Text, Stickers, Effects).
- The 'add' group gives Back, Add clips and Picture in picture. The 'text' group gives Back, Add text and Captions. The 'effects' group gives Back, Add effect, Filters and Format.
- A selection gives Done (deselects) followed by today's tools.
- `showTips(force)` comes from tips.js.

- [ ] Write test_dock.py:
  - At 360×780, the root dock shows exactly those 6 names in one row: no horizontal overflow, each button at least 44 px.
  - Edit selects the clip under the playhead (`store.sel.kind === 'clip'`).
  - Text › Add text adds a text. Effects › Format opens the Format panel. Done clears the selection.
  - The timeline rows show labels Video / Text / Music.
  - `#play` is at least 48 px and sits in the middle third of the transport.
  - The Export button text 'Export' is visible at 360 px.
  - Tips (`tips=True`) show 3 steps with Next/Got it, Escape closes them, and reopening the editor shows none. With localStorage throwing, they still close.
- [ ] Run: FAIL.
- [ ] Implement, then update the old tests to the new helper (names: 'Add text', 'Add effect', 'Filters').
- [ ] Run all e2e editor tests: pass.
- [ ] Commit.

### Task 5: Formats previewed with your own clips

**Files:** Modify `src/ui/formats.js`, `src/ui/mini.js` (stills source) and `src/styles.css`. Test: `tests/e2e/test_own_clips.py`.

**Interfaces:**
- `stillsSource(brand, stills)` in mini.js: `video(id, it, t)` returns the nearest grabbed frame for `it.id`.
- `paintStrip(cv, f, fields, items)`.
- `openPreview(f, fields, onUse, items)` plays with `createPlayer` when items exist.
- `store.ui.ownClips` holds the picked items for the formats screen and the setup sheet.

- [ ] Write the test:
  - On the formats screen, "Preview with my clips" picks clip_a, clip_b and photo. Cards repaint from real frames: the strip's pixel signature differs from the demo, and the label reads "Made with your 3 clips".
  - Preview opens with a playing `video`-backed player (time advances).
  - Use this format → setup sheet already has 3 thumbs.
  - The broken.mp4 clip doesn't break the cards.
  - Try another format in the editor shows strips.
- [ ] Run: FAIL.
- [ ] Implement.
- [ ] Run: pass.
- [ ] Commit.

### Task 6: My formats in the app

**Files:** Modify `src/ui/editor.js` (More → "Save as my format"), `src/ui/formats.js` (My formats row, setup sheet, make) and `src/ui/app.js` (load/save list helpers). Test: `tests/e2e/test_myformats.py`.

**Interfaces:**
- From Task 2, it consumes `templateFromProject`, `projectFromTemplate`, `templateTexts` and `slotCount`.
- It produces `listMyFormats()`, `saveMyFormat({ name, project })`, `deleteMyFormat(id)` and `renameMyFormat(id, name)` in app.js.

- [ ] Write the test:
  - Build a reel from a format, then More › Save as my format, named 'Session promo style'.
  - Back on the formats screen, a `.my-formats` card with that name appears.
  - Use it, add 2 clips and change the first text to 'Session 4'. Make my reel → editor; the clip count equals the slot count, the 'Session 4' text exists, and the duration matches the original (±0.05).
  - Delete from the card menu removes it.
  - After a reload, the saved format is still listed.
- [ ] Run: FAIL.
- [ ] Implement.
- [ ] Run: pass.
- [ ] Commit.

### Task 7: Help, check, publish

- [ ] Update `src/help.js` for the dock, tips, mic, own-clip previews, My formats and festival formats.
- [ ] Rebuild.
- [ ] Run `npm test` and every `tests/e2e/test_*.py`: all pass.
- [ ] Run the walkthrough at phone and laptop size and look at the screenshots: fix anything cramped.
- [ ] Merge to main, rebuild gh-pages, push both. Load the live link and check the new build marker.
