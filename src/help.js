// The in-app manual. Same content as the Claude Doc manual.
// Body items: 'paragraph' | {list:[...]} | {steps:[...]} | {tip:'...'} | {table:[[a,b],...], head:[a,b]}
export const SHORTCUTS = [
  ['Space', 'Play or pause'], ['← / →', 'Back or forward one frame'], ['Shift + ← / →', 'Back or forward one second'], ['Home / End', 'Go to the start or the end'],
  ['S', 'Split the selected item at the playhead'], ['Delete or Backspace', 'Delete the selected item'], ['Ctrl/⌘ + D', 'Duplicate the selected item'],
  ['Ctrl/⌘ + Z', 'Undo'], ['Ctrl/⌘ + Shift + Z or Ctrl + Y', 'Redo'], ['Ctrl/⌘ + C / V', 'Copy or paste style and effects'],
  ['K', 'Add a keyframe to the selected item'], ['+ / −', 'Zoom the timeline in or out'], ['Ctrl/⌘ + S', 'Save now'], ['Ctrl/⌘ + E', 'Export'], ['Esc', 'Deselect, or close a panel'],
];

export const HELP = [
  { id: 'start', title: 'Start here', body: [
    'Reel Studio makes Instagram Reels and YouTube Shorts from your own videos, photos and music. It runs in the browser on a laptop, an iPhone or an Android phone. There is nothing to install and no account.',
    'Your videos stay on your device. Nothing is uploaded anywhere, unless you turn on an AI helper with your own key (see AI helpers).',
    { list: ['Best browsers: Chrome or Edge on a laptop, Chrome on Android, Safari on iPhone.', 'Your work saves itself in this browser as you edit. To continue on another device, use Save project file.', 'Every problem shows a message that says what happened and what to do.', 'The mic in the subject box uses your browser\'s voice typing. The browser may send your voice to its maker (Google in Chrome, Apple in Safari) to turn it into words.'] },
  ] },
  { id: 'format', title: 'Make a reel from a ready format', body: [
    { steps: [
      'On Home, type what your reel is about, or tap the mic and say it. For example "Annual sports day 2026" or "Manali trip with college friends".',
      'The category (Trip, Event, Wedding, Festival, Sports day, Session promo or Other) is picked from your words. Tap another chip to change it.',
      'Tap Show formats. You get six format cards for that category, plus Free edit, and your own saved styles under My formats. Each card shows its length, how many clips it needs, the music style and why it works.',
      'To see each format made with your own videos and photos, tap Preview with my clips and pick them. The cards and their previews then use your clips, and the format you choose starts with them already added.',
      'Pick a card. In the setup sheet, add your clips (you can select several at once), fill in the 2 to 4 text boxes, and choose the music, the length (Auto, 15, 30 or 60 seconds) and whether to use your brand kit.',
      'Tap Make my reel. Reel Studio looks through your clips for bright, sharp, moving moments, cuts them to the beat and adds the text, transitions and effects.',
      'Check the reel in the editor and change anything you like. Then tap Export.',
    ] },
    { tip: 'Not sure about the format? In the editor, tap ⋯, then Try another format. Each choice shows a preview made with your clips. It rebuilds the reel with the same clips and text; Undo brings the old one back.' },
    'You can add fewer clips than a format asks for. On Auto, the reel gets shorter so no photo or moment repeats; the setup sheet shows the length. Pick 15, 30 or 60 seconds to fill that length instead, and different moments of your videos are reused. Photos get a slow zoom so they don\'t look static.',
    { list: ['Festival formats: Garba night (Navratri), Kites up! (Uttarayan), Diwali glow, Holi colour burst, Festival wishes and Highlights recap.'] },
  ] },
  { id: 'myformats', title: 'My formats: reuse your style', body: [
    'Made a reel you like, for example a session promo? Save its style and make the next one in one tap.',
    { steps: ['Open the reel, tap ⋯, then Save as my format, and give it a name.', 'Next time, tap Show formats. Your style is at the top under My formats. Tap Use.', 'Add the new clips (they fill the places in order) and change the words. Leave a box empty to remove that text.', 'Tap Make my reel.'] },
    'The music, look, filters, transitions, text styles, stickers and timing stay as saved. Extra clips beyond the places in the style are left out. ⋯ on a style renames or deletes it.',
  ] },
  { id: 'free', title: 'Free edit (start from a blank reel)', body: [
    'Tap Free edit at the bottom of Home, or the Free edit card next to the formats. You get an empty 9:16 reel. Tap Add clips to bring in videos and photos, then use the buttons under the timeline.',
    'Free edit has exactly the same tools as a reel made from a format. A format reel is just a project that was filled in for you.',
  ] },
  { id: 'editor', title: 'Editor basics', body: [
    { list: [
      'Preview: tap something on the reel to select it. Drag to move it, pinch (or use the corner handles) to resize and rotate.',
      'Timeline: each row is labelled on the left. Video is your main clips; below it are rows for text, stickers, pictures, frames and effects, then captions and the music rows with waveforms.',
      'Drag the edges of an item to trim it. Hold an item and drag to move it, or to reorder main clips.',
      'Pinch the timeline (or use the zoom buttons on a laptop) to see more detail.',
      'Items snap to the playhead, to beats and to the edges of other items.',
      'Six big buttons sit under the timeline: Add (clips or picture in picture), Edit (the clip under the playhead), Audio, Text (text or captions), Stickers, and Effects (effects, Filters for the whole reel, and Format). Back returns to the six buttons.',
      'When you select a clip, text, sticker or song, its own tools replace the six buttons. Done, or a tap on an empty part of the timeline, brings them back.',
      'The big button in the middle plays and pauses. Undo and Redo are on its right. The top bar shows "Saved" when your last change is stored.',
      'The first time you open the editor, three quick tips show where things are. See them again from ⋯ › Show tips.',
    ] },
    { tip: 'Turn on the safe-zone guide (the frame icon on the preview) to see where Instagram and YouTube buttons and captions cover the video.' },
  ] },
  { id: 'timing', title: 'Exact timing, duration and speed', body: [
    'Every selected item has a Timing panel with Start, End, Length and Speed fields. Type a value such as 1:02.5 or 3.2, or use the nudge buttons: ±0.1 second and ±1 frame.',
    'For main clips, Length changes how long the clip plays. Speed changes how fast it plays; the length updates to match. Transitions have their own Length field (0.1 to 2 seconds).',
    'To set where a clip starts inside the original video, use In and Out in the same panel, or drag the clip\'s edges on the timeline.',
  ] },
  { id: 'clips', title: 'Clips: split, speed, reverse and more', body: [
    { list: [
      'Split cuts the clip at the playhead. Delete, Duplicate and Replace (swap the video, keeping all edits) are next to it.',
      'Freeze adds a still frame of the current moment for as long as you like.',
      'Reverse plays the clip backwards, picture and sound. It works on up to 30 seconds at a time; split longer clips first.',
      'Speed goes from 0.1× to 10×. Curves give speed ramps: Montage, Hero, Bullet, Flash in and Flash out, or draw your own.',
      'Smooth slow motion blends frames so slow clips look less jumpy.',
      'Keep voice pitch keeps voices sounding normal when you change the speed. Clips with a speed curve are silent; put music under them.',
      'Volume, Mute, Fade in and Fade out are in the Volume panel of each clip.',
    ] },
  ] },
  { id: 'transitions', title: 'Transitions', body: [
    'Tap the small square between two clips on the timeline, or select a clip and tap Transition, to set the change into the next clip.',
    { list: ['None, Crossfade, Dip to black, Dip to white, Flash', 'Zoom in, Zoom out, Slide (left, right, up, down), Push, Push up', 'Whip pan with motion blur, Spin, Blur, Glitch, Circle reveal, Wipe, Shutter'] },
    'Set each transition\'s length from 0.1 to 2 seconds and its easing (how it speeds up and slows down). Apply to all copies it to every cut.',
  ] },
  { id: 'colour', title: 'Colour and filters', body: [
    'Select a clip and tap Colour to change that clip, or tap Effects › Filters with nothing selected to change the whole reel. Clip settings are added on top of the whole-reel look.',
    { list: [
      'Light: Exposure, Brightness, Contrast, Highlights, Shadows, Whites, Blacks.',
      'Colour: Temperature (white balance warm or cool), Tint, Saturation, Vibrance, and HSL for 8 colour bands (change the hue, saturation and lightness of just the reds, the greens, and so on).',
      'Detail: Sharpness, Clarity, Fade, Vignette, Grain.',
      'Auto fixes light and white balance in one tap.',
      '16 filters with a Strength slider: Vivid, Warm, Cool, Golden hour, Cinematic, Film, B&W, Noir, Vintage, Pastel, Moody, Fresh green, Wedding glow, Sports punch, Night pop, Teal & orange.',
    ] },
    { tip: 'Double-tap a slider\'s number to reset it.' },
  ] },
  { id: 'effects', title: 'Effects', body: [
    'Select a clip and tap Effects, or tap Effects › Add effect with nothing selected. Effects can sit on a clip or on their own row above the clips, so they cover several clips: Shake, Zoom pulse, RGB split, Glitch, VHS, Fisheye, Mirror, Black & white, Light leak, Blur, Flash, Strobe, Blackout and Bounce.',
  ] },
  { id: 'keyframes', title: 'Keyframes (movement over time)', body: [
    'Keyframes make a clip, text or sticker move, grow, turn or fade, and make audio louder or softer at a moment.',
    { steps: ['Select the item and move the playhead to where the change should start.', 'Tap the ◆ Keyframe button. A diamond appears on the item.', 'Move the playhead to where the change should end, then move, resize, rotate or fade the item. A second diamond is added for you.', 'Play it back. Tap a diamond to jump to it; delete it from the Keyframe panel.'] },
  ] },
  { id: 'cutout', title: 'Green screen, masks and blending', body: [
    { list: ['Green screen (chroma key) removes a colour, usually green or blue. Pick the colour, then adjust Similarity and Smoothness.', 'Masks show only part of a clip or picture-in-picture: Circle, Rectangle, Heart, Star or Linear, with Feather (soft edge) and Invert.', 'Blend modes for overlays: Normal, Screen, Multiply, Overlay, Lighten.'] },
  ] },
  { id: 'text', title: 'Text', body: [
    'Tap Text, then Add text. Type in the box, then choose a style preset, font, size, colour, outline, shadow, background box and alignment.',
    { list: ['Fonts for English, Hindi and Gujarati are built in. To use your own font, tap Import font and pick a .ttf or .otf file.', '14 animations in and out (Fade, Pop, Zoom, Slide, Typewriter, Word by word, Bounce, Soft focus, Rise, Wipe, Spin) and loops (Pulse, Float, Shake, Wiggle, Flicker).', 'Drag the text on the preview to move it; pinch or use the handles to resize and rotate.'] },
    { tip: 'Keep important text out of the bottom fifth and the right edge of the reel; Instagram puts the caption and buttons there. The safe-zone guide shows the area.' },
  ] },
  { id: 'captions', title: 'Captions (subtitles)', body: [
    { steps: ['Tap Text, then Captions, and type or paste your lines, one line per caption.', 'Time them: tap Tap to time, play the reel and tap the big button as each line starts. Or tap Spread evenly.', 'Choose a style: Clean, Bold outline, Box, Word highlight (each word lights up as it is spoken), Pop words or Classic yellow.', 'Edit any line\'s words and times in the list. Batch edit changes the font, size and colours of all lines.'] },
    'With an OpenAI or Gemini key in Settings, Auto captions writes the captions from the speech in your clips, and Translate turns them into Hindi, Gujarati or English.',
    'In Chrome inside Claude, the Dictate button turns your speech into caption lines.',
  ] },
  { id: 'stickers', title: 'Stickers, emoji, GIFs, frames and layouts', body: [
    { list: [
      'Emoji: about 95 to choose from.',
      'Animated stickers: sparkles, floating hearts, confetti, bouncing arrow, circle it, scribble underline, location pin, date stamp, Follow and Subscribe buttons, starburst, LIVE badge, speech bubble, music notes, tick, label tag, progress bar.',
      'Your own GIFs and PNG images (logos, cut-outs).',
      'Frames: Polaroid, Film strip, Floral corners, Gold border, Neon glow, Scoreboard, Event ticket, Passport stamp, Brand frame, Rounded corners, Camera REC and Cinema bars, or your own PNG frame.',
      'Layouts: Top / bottom split, Side by side, Picture in picture, 1 + 2 grid and 2 × 2 grid. Pick a layout, then choose the clip for each box.',
    ] },
  ] },
  { id: 'removal', title: 'Remove an object from a video', body: [
    'Select a clip, tap Remove, then Add a region, and drag the box over the thing to hide. Pick how to remove it:',
    { table: [['Blur', 'Faces and number plates.'], ['Pixelate', 'Faces and number plates, the "censored" look.'], ['Patch from another spot', 'Small things on a textured background, like a wrapper on grass. Drag the second box to a clean area that looks the same.'], ['Smart fill', 'Small things on a plain background, like a mark on a wall or a wire in the sky.'], ['Clean plate from another moment', 'People walking behind you on a steady shot. Pick a moment when the area is empty, and that view is used.']], head: ['Method', 'Best for'] },
    'Tap Follow object to make the box follow a moving thing. Check the result by playing it; move the box at any moment to correct it (that adds a keyframe).',
    { tip: 'A browser can\'t erase big objects or people in the middle of the shot the way paid AI tools do. Instead: use Clean plate on a steady shot, crop or zoom them out (Transform), cover them with a sticker, or cut that moment.' },
  ] },
  { id: 'audio', title: 'Music, sound and volume', body: [
    { list: [
      'Add audio: tap Audio, then Add music from this device and pick songs, sound cuts or voice notes you\'ve downloaded (MP3, M4A, WAV and more). Add as many as you want; each sits on its own row.',
      'Sound from a video: Extract sound takes the audio of any video file.',
      'Merge and cut: split, trim, move and loop audio like clips. Overlap two songs and use Fade in and Fade out for a smooth crossfade.',
      'Volume at a moment: select the song, tap Volume, move the playhead and tap Add volume keyframe, then set its level. Add another keyframe later and the sound glides between them. Use this to lower the music while someone speaks.',
      'Ducking: when on, music dips automatically under the clips\' own sound.',
      'Beats: Detect beats marks the beats on the song, and Cut to beat moves your cuts onto them.',
      'Built-in beats: six original styles (Pop, Cinematic, Lo-fi, Dhol, Piano, Sports) with no copyright problems, plus sound effects: whoosh, swoosh, pop, riser, impact, click, shutter and ding.',
      'Clean up: Noise reduction for voices, and Pitch to raise or lower a voice.',
    ] },
    { tip: 'Instagram may mute songs you don\'t have the rights to. For business accounts, the built-in beats are always safe.' },
  ] },
  { id: 'brand', title: 'Brand kit', body: [
    'Open Brand kit from Home. Add your name, @handle, contact, call to action, logo, three colours and two fonts, then tap Save brand kit.',
    { list: ['Watermark: shows your logo on every reel in the corner you choose, at the opacity you choose.', 'End card: when Brand kit is on in the setup sheet, reels end with a card showing your logo, name, @handle and call to action.', 'Brand frame and the Follow sticker use your colours.', 'Your brand kit is saved in this browser and inside every project file, so it travels to other devices.'] },
  ] },
  { id: 'saving', title: 'Saving and using another device', body: [
    'Every change is saved in this browser within a second. The top bar shows Saved when it is done; tap Save to save at once.',
    { steps: ['To move a reel to another phone or laptop, open the reel\'s menu (⋯ on its cover under Recent reels, or the menu in the editor) and tap Save project file.', 'Send the file to yourself (WhatsApp, email, Drive, a USB cable).', 'On the other device, open Reel Studio and tap Open project file on Home. The reel opens with all its clips, music and edits.'] },
    'Project files end in .reelproj (inside Claude they are saved as .reelproj.zip). They contain your media, so they can be large. Don\'t unzip them; open them with Open project file.',
    { tip: 'Browsers can clear saved data when a phone runs low on space. Save a project file of reels you care about. Settings has Keep my reels safe, which asks the browser not to clear them.' },
  ] },
  { id: 'export', title: 'Export and share', body: [
    { steps: ['Tap Export. Reel Studio first checks the reel and lists any issues (see below). Fix them or tap Export anyway.', 'Choose a preset: Instagram Reel (9:16), YouTube Short (9:16), Instagram post (4:5), Square (1:1) or YouTube (16:9); 1080p or 720p; 30 or 60 fps.', 'Wait for the progress bar. You can cancel at any time.', 'Save or Share the MP4. On a phone, Share goes straight to Instagram, WhatsApp or Photos. Save cover saves a JPG of the frame you pick. Copy caption copies the caption and hashtags.'] },
    'Fast export makes an MP4 (H.264 video with AAC sound) without playing the reel. On browsers that can\'t do that, Reel Studio records the reel while it plays once in real time. Keep the tab open until it finishes.',
    { list: ['Issues it checks: text in the unsafe zone, missing or unsupported media, a reel too long (over 3 minutes) or too short, silent gaps, low-resolution clips, music shorter than the video, fonts that didn\'t load, and low storage.'] },
  ] },
  { id: 'converter', title: 'MOV → MP4 converter', body: [
    'iPhones record .MOV files, often in HEVC. Some laptops and apps can\'t open them. Open MOV → MP4 on Home, choose one or more videos, and tap Convert. The sound is always kept.',
    { table: [['Compatible', 'Makes H.264 + AAC, which plays everywhere. It copies the video when it is already H.264, otherwise it re-encodes it.'], ['Fast', 'Keeps the original picture and only changes the container to MP4. Very quick, no quality loss. HEVC stays HEVC: fine for phones and Instagram, but old Windows PCs may not play it.']], head: ['Mode', 'What it does'] },
    { tip: 'Chrome on a laptop often can\'t decode iPhone HEVC video. Convert on the iPhone in Safari (Compatible works there), use Fast, or set the iPhone camera to Most Compatible: Settings → Camera → Formats.' },
  ] },
  { id: 'ai', title: 'AI helpers (optional)', body: [
    'Everything works without AI. With AI, Reel Studio can rank the formats for your subject and write the text and hashtags, write caption lines, make captions from speech, and translate captions.',
    { table: [['Inside Claude', 'Uses Claude automatically when you open Reel Studio as a Claude artifact.'], ['Your own API key', 'Add a Claude, OpenAI or Gemini key in Settings. The key is kept only in this browser and is sent only to that company.'], ['Copy and paste (free)', 'Reel Studio gives you a ready prompt. Paste it into any free AI chat, copy the whole answer and paste it back.']], head: ['Way', 'How it works'] },
    'Auto captions from speech need an OpenAI or Gemini key.',
  ] },
  { id: 'problems', title: 'Warnings and how to fix them', body: [
    { table: [
      ['"…is HEVC and this browser can\'t decode it"', 'Convert it with MOV → MP4 on the iPhone in Safari, use Fast mode, or set the iPhone camera to Most Compatible.'],
      ['"Storage is full"', 'Save project files of finished reels, then delete them from My projects.'],
      ['"…media files are missing from this reel"', 'Open the reel\'s project file on this device, or select the red clips and tap Replace.'],
      ['"Fast export isn\'t available"', 'Export records the reel in real time instead. Keep the tab in front until it finishes.'],
      ['"Text is in the unsafe zone"', 'Move the text up and away from the right edge, or turn on the safe-zone guide.'],
      ['"Music is shorter than the reel"', 'Turn on Loop for the song, add another song, or make the reel shorter.'],
      ['"Saving files is not available in this view"', 'Open Reel Studio from its website link, or ask the person who shared it.'],
      ['"Couldn\'t read the AI answer"', 'Paste the whole answer from the AI chat, including the part in { }.'],
    ], head: ['Message', 'What to do'] },
  ] },
  { id: 'shortcuts', title: 'Keyboard shortcuts (laptop)', body: [{ table: SHORTCUTS, head: ['Keys', 'Action'] }] },
  { id: 'limits', title: 'What a browser can\'t do', body: [
    { list: ['Remove big objects or people from the middle of the shot with AI (use the workarounds under Remove an object).', 'Stabilise shaky video.', 'Record video or a voice-over from the microphone or camera inside the app. Record on your phone first, then add the file. (The mic on Home only types the subject.)', 'Show live trending lists or trending songs. The formats are based on trends current in late 2026.'] },
  ] },
  { id: 'team', title: 'Sharing Reel Studio with your team', body: [
    'Reel Studio is one web page, so it can be put on any free website host. Teammates then open the link on their phone or laptop; no Claude subscription is needed.',
    { list: ['GitHub Pages: upload the files from the zip to a repository and turn on Pages.', 'Netlify: drag the unzipped folder onto app.netlify.com/drop.', 'On a phone, open the link and add it to the Home Screen (Safari: Share → Add to Home Screen; Chrome: ⋮ → Install app). It then opens like an app and works offline.'] },
  ] },
];

/** Plain text of a section (for search and for the doc version). */
export function helpText(sec) {
  const out = [sec.title];
  for (const b of sec.body) {
    if (typeof b === 'string') out.push(b);
    else if (b.list) out.push(...b.list);
    else if (b.steps) out.push(...b.steps);
    else if (b.tip) out.push(b.tip);
    else if (b.table) out.push(...b.table.map(r => r.join(' ')));
  }
  return out.join('\n');
}
