// Pre-export checks. Each issue: {level: 'error'|'warn'|'info', code, msg, fix, id?, t?}
import { duration, layout, audioLen } from './model.js';
import { fmtTime } from './util.js';

const SAFE = { top: 220 / 1920, bottom: 320 / 1920, right: 120 / 1080 };
export function checkProject(project, { items = new Map(), storage = null, fontOk = null } = {}) {
  const out = [], get = id => (items.get ? items.get(id) : items[id]);
  const d = duration(project);
  if (!project.clips.length && !project.overlays.length) { out.push({ level: 'error', code: 'empty', msg: 'Your reel is empty', fix: 'Add videos or photos with "Add media"' }); return out; }
  if (d < 3) out.push({ level: 'warn', code: 'too_short', msg: `The reel is only ${d.toFixed(1)} s long`, fix: 'Instagram needs at least 3 seconds — make a clip longer' });
  if (d > 180) out.push({ level: 'warn', code: 'too_long', msg: `The reel is ${fmtTime(d, 0)} long`, fix: 'Instagram does not show reels over 3:00 to new people, and YouTube Shorts stop at 3:00 — trim it' });
  const named = new Set();
  const missing = (id, what) => { if (id && !get(id) && !named.has(id)) { named.add(id); out.push({ level: 'error', code: 'missing_media', msg: `A ${what} file is missing from this device`, fix: 'Replace it, re-import the file, or open the project file that contains it' }); } };
  for (const c of project.clips) if (c.kind !== 'card') missing(c.media, c.kind === 'video' ? 'video' : 'photo');
  for (const o of project.overlays) if (o.media) missing(o.media, o.type);
  for (const a of project.audio) missing(a.media, 'sound');
  if (project.aspect === '9:16') {
    for (const o of project.overlays) {
      if (o.type !== 'text' && !(o.type === 'sticker' && o.text)) continue;
      const lines = Math.max(1, String(o.text || '').split('\n').length), hh = ((o.size || 72) * 1.25 * lines) / 1920 / 2;
      const longest = Math.max(...String(o.text || '').split('\n').map(l => l.length)), estW = Math.min(o.w || 0.86, (longest * (o.size || 72) * 0.56) / 1080);
      const top = o.y - hh, bot = o.y + hh, right = o.x + estW / 2;
      const label = String(o.text || '').slice(0, 30);
      if (bot > 1 - SAFE.bottom) out.push({ level: 'warn', code: 'unsafe_text', id: o.id, t: o.start, msg: `"${label}" sits where Instagram shows the caption and buttons`, fix: 'Drag it up into the safe area (turn on Safe zones to see it)' });
      else if (top < SAFE.top) out.push({ level: 'warn', code: 'unsafe_text', id: o.id, t: o.start, msg: `"${label}" is under the top bar of Instagram`, fix: 'Move it down a little' });
      else if (right > 1 - SAFE.right && o.y > 0.4) out.push({ level: 'warn', code: 'unsafe_text', id: o.id, t: o.start, msg: `"${label}" may be hidden behind the like and share buttons`, fix: 'Move it left or make it narrower' });
    }
  }
  for (const o of project.overlays) if (o.x < -0.05 || o.x > 1.05 || o.y < -0.05 || o.y > 1.05) out.push({ level: 'warn', code: 'offscreen', id: o.id, t: o.start, msg: 'An item is outside the frame and will not be seen', fix: 'Drag it back onto the picture or delete it' });
  for (const o of project.overlays) if (o.type === 'text' && (o.size || 72) < 30) out.push({ level: 'info', code: 'text_small', id: o.id, t: o.start, msg: `"${String(o.text).slice(0, 24)}" is very small on a phone`, fix: 'Make the text size 40 or bigger' });
  const music = project.audio.filter(a => a.kind === 'music' || a.kind === 'beat');
  if (music.length) {
    const end = Math.max(...music.map(a => a.start + audioLen(a)));
    if (end < d - 0.5) out.push({ level: 'warn', code: 'music_short', t: end, msg: `Music stops at ${fmtTime(end, 0)} but the reel lasts ${fmtTime(d, 0)}`, fix: 'Turn on Loop for the song, or add another song after it' });
  }
  const lowSeen = new Set();
  for (const c of project.clips) { const it = get(c.media); if (it && it.type === 'video' && Math.min(it.w || 9999, it.h || 9999) < 720 && !lowSeen.has(it.id)) { lowSeen.add(it.id); out.push({ level: 'warn', code: 'low_res', id: c.id, msg: `"${it.name}" is low resolution (${it.w}×${it.h})`, fix: 'It may look soft on Instagram — use the original phone video if you have it' }); } }
  for (const c of project.clips) if (c.curve && c.kind === 'video' && !c.mute && c.volume > 0) { out.push({ level: 'info', code: 'ramp_audio', id: c.id, msg: 'Clips with a speed curve play without their own sound', fix: 'Music covers it — or use a fixed speed to keep the sound' }); break; }
  for (const c of project.clips) { const it = get(c.media); if (it && it.type === 'video' && it.decodeOk === false) { out.push({ level: 'info', code: 'slow_decode', id: c.id, msg: `"${it.name}" will export slowly on this browser`, fix: 'Convert it with MOV → MP4 for faster exports' }); break; } }
  if (fontOk) for (const f of new Set(project.overlays.filter(o => o.type === 'text').map(o => o.font))) if (!fontOk(f)) out.push({ level: 'warn', code: 'font', msg: `The font "${f}" has not loaded`, fix: 'Connect to the internet once so fonts download, or pick another font' });
  if (storage && storage.quota && storage.usage / storage.quota > 0.9) out.push({ level: 'warn', code: 'storage', msg: 'Browser storage on this device is almost full', fix: 'Save project files of finished reels and delete them from My projects' });
  const L = layout(project), heard = [];
  for (const it of L) if (it.clip.kind === 'video' && !it.clip.mute && it.clip.volume > 0 && !it.clip.curve && get(it.clip.media)?.hasAudio) heard.push([it.start, it.end]);
  for (const a of project.audio) heard.push([a.start, a.start + audioLen(a)]);
  if (heard.length) {
    heard.sort((x, y) => x[0] - y[0]); let cur = 0;
    for (const [s, e] of heard) { if (s - cur > 1.5) { out.push({ level: 'info', code: 'silent_gap', t: cur, msg: `Silent part from ${fmtTime(cur, 1)} to ${fmtTime(s, 1)}`, fix: 'Add music or a sound effect there if you want sound' }); break; } cur = Math.max(cur, e); }
    if (d - cur > 1.5) out.push({ level: 'info', code: 'silent_gap', t: cur, msg: `Silent ending from ${fmtTime(cur, 1)}`, fix: 'Extend the music or loop it' });
  }
  return out;
}
