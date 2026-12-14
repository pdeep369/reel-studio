# New look and format upgrades: design

Short design. The owner picked these items from the proposal of 14 Dec 2026 (see the mockup sent then) and asked for them to go live on GitHub.

## Intent
Make Reel Studio feel as quick and polished as the big reel apps on a phone, without changing its colours. Add three format features the owner chose: previews made with your own clips, saving your own format, and festival formats.

## In scope (as chosen)
1. **Home:** a mic in the subject box (voice typing), recent reels shown as cover pictures, and the other tools (Free edit, Open project file, MOV → MP4, Brand kit) as small buttons at the bottom. The "Show formats" step stays.
2. **Editor:** six big buttons at the bottom (Add, Edit, Audio, Text, Stickers, Effects) instead of one long row of small icons. Labelled timeline rows, a big play button, and "Export" written on the button.
3. **Look:** today's dark and marigold colours, cleaner spacing, bigger touch targets, and three quick tips the first time someone opens the editor.
4. **Your clips in every format:** on the formats screen you can add your clips first. Each format card and its preview then show that format made with your clips, and choosing one carries the clips into the setup sheet.
5. **My formats:** save any reel's style as your own format. Next time, add new clips and change the words, and the reel is made in one tap.
6. **Festival formats:** Navratri garba, Uttarayan, Diwali and Holi.

## Not in scope (not chosen)
- Formats shown inline on Home as a swipeable row.
- Recording a voice-over with the mic.

## Approaches considered
- **Editor dock.** (a) Six root buttons, each opening a panel or a short second row of tools (CapCut pattern). (b) Six buttons plus a "More" seventh. (c) Keep one scrolling row with bigger icons. We use (a), because it matches the request exactly and keeps every existing tool reachable within two taps. When something is selected, its own tools replace the dock, led by a Done button.
- **My formats.** (a) A template made from the whole reel: clip slots, texts, music, look and timings. (b) Only remember the base format and its settings. We use (a), because it also works for Free-edit reels and gives "the same style" literally. The structure keeps its length: clips fill the slots in order, and extra clips beyond the slots are left out with a note.
- **Own-clip previews.** Strips use still frames grabbed from your clips, through a stills source for the shared renderer. The Preview sheet plays the real reel with the editor's player, using the clips' own sound.

## Decisions (builder's calls)
- **Root dock:**
  - Add → Add clips, Picture in picture.
  - Edit → selects the clip under the playhead and shows its tools.
  - Audio → the Audio panel.
  - Text → Add text, Captions.
  - Stickers → the Stickers panel.
  - Effects → Add effect, Filters (whole reel), Format.
- **Tips:** three steps (timeline, dock, Export). They are stored as seen in localStorage (key `rs.tips.editor`) and can be shown again from the editor's More menu. The test harness marks them seen unless a test asks for them.
- **Mic:** uses Claude's dictation inside Claude. On the website it uses the browser's speech recognition (Chrome, Edge, Safari). The button is hidden where neither exists. Language follows the phone: Gujarati and Hindi phones get gu-IN and hi-IN; everyone else gets en-IN.
- **Covers:** the project thumbnail grows from 96 px to 180 px wide. Reels without one show their first letter on a gradient, as now.
- **Festival category:** sits between Wedding and Sports day. It has six formats: the four chosen, plus Festival wishes and the event Highlights recap. Keywords cover English, Gujarati and Hindi.
- **Storage:** My formats live in KV `myFormats`. Media they use (songs, logos) is kept by the media clean-up.
