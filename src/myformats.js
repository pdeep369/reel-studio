// "My formats": a finished reel saved as a reusable style. New clips fill its places in order, its words can be
// changed, and its music, look, transitions, text styles and timing stay the same. Pure: no DOM, no storage.
import { uid, clone } from './util.js';
import { newProject, clipLen, curveMean, duration } from './model.js';

const FOOTAGE = ['media', 'in', 'out', 'srcDur', 'regions', 'reverseMedia', 'reverse'];
const MIN_SPEED = 0.1;

/** The reel's style without its footage. Picture-in-picture videos, layout boxes and voice notes are left out. */
export function templateFromProject(project, { brand = null } = {}) {
  const p = clone(project);
  const slots = p.clips.map(c => {
    const s = { ...c, len: clipLen(c) };
    delete s.id;
    if (c.kind !== 'card') for (const k of FOOTAGE) delete s[k];
    return s;
  });
  const overlays = p.overlays.filter(o => o.type !== 'video' && !(o.media && o.h != null));
  const audio = p.audio.filter(a => a.kind !== 'voice');
  const { lines, ...captions } = p.captions || {};
  const m = p.meta || {};
  const meta = { formatId: m.formatId || null, useBrand: m.useBrand !== false && !!(brand || m.useBrand), caption: m.caption || '', hashtags: m.hashtags || [], bpm: m.bpm || null };
  return { v: 1, aspect: p.aspect, w: p.w, h: p.h, fps: p.fps, bg: p.bg, look: p.look, ducking: p.ducking, meta, slots, overlays, audio, captions, dur: duration(project) };
}

/** Places that take a clip or photo (cards such as the end card keep their own look). */
export const slotCount = tpl => tpl.slots.filter(s => s.kind !== 'card').length;

/** Words you can change before making the reel. */
export const templateTexts = tpl => tpl.overlays.filter(o => o.type === 'text' && String(o.text || '').trim()).map(o => ({ id: o.id, text: o.text }));

/** Stored media the style still uses (songs, logos, GIFs), so storage clean-up keeps them. */
export function templateMedia(tpl) {
  const ids = new Set();
  for (const o of tpl?.overlays || []) if (o.media) ids.add(o.media);
  for (const a of tpl?.audio || []) if (a.media) ids.add(a.media);
  return [...ids];
}

/** A new reel in the saved style. items fill the places in order (repeating when there are fewer; extra ones are
 * left out). texts: { overlayId: newWords }, where empty words remove that text. */
export function projectFromTemplate(tpl, items = [], { texts = {}, name = '' } = {}) {
  const media = (items || []).filter(it => it && ['video', 'image', 'gif'].includes(it.type));
  const p = newProject({ name: name || 'My reel', aspect: tpl.aspect });
  p.w = tpl.w || p.w; p.h = tpl.h || p.h; p.fps = tpl.fps || p.fps;
  p.bg = clone(tpl.bg || p.bg); p.look = clone(tpl.look || p.look); p.ducking = clone(tpl.ducking || p.ducking);
  p.captions = { ...p.captions, ...clone(tpl.captions || {}), lines: [] };
  p.meta = { ...clone(tpl.meta || {}), sources: media.map(it => it.id) };
  let mi = 0;
  const next = () => (media.length ? media[mi++ % media.length] : null);
  const usedTo = new Map();
  for (const s of tpl.slots) {
    const { len, ...rest } = clone(s);
    const c = { ...rest, id: uid('c') };
    if (s.kind === 'card') { p.clips.push({ ...c, media: null, dur: len }); continue; }
    const it = next();
    if (!it) { p.clips.push({ ...c, kind: 'card', media: null, in: 0, out: 0, srcDur: 0, dur: len, color: '#1E1C24', color2: null }); continue; }
    c.media = it.id;
    if (it.type === 'video') {
      const dur = Math.max(0.05, it.duration || 0), cm = curveMean(c.curve);
      let speed = c.speed || 1;
      if (len * speed * cm > dur - 0.05) speed = Math.max(MIN_SPEED, (dur - 0.05) / (len * cm));
      const span = len * speed * cm;
      const prev = usedTo.get(it.id);
      let start = prev == null ? Math.min(0.15, Math.max(0, dur - span)) : prev;
      if (start + span > dur + 1e-9) start = Math.max(0, Math.min(0.15, dur - span));
      Object.assign(c, { kind: 'video', speed, smooth: !!c.smooth || speed < 0.8, in: start, out: start + span, srcDur: it.duration || 0, dur: 0 });
      usedTo.set(it.id, start + span);
    } else {
      Object.assign(c, { kind: 'image', in: 0, out: 0, srcDur: 0, dur: len });
      if (!c.ken && s.kind === 'video') c.ken = { from: { s: 1, x: 0, y: 0 }, to: { s: 1.12, x: 0, y: 0 } };
    }
    p.clips.push(c);
  }
  for (const o of tpl.overlays) {
    const n = { ...clone(o), id: uid('o') };
    if (o.type === 'text' && Object.prototype.hasOwnProperty.call(texts, o.id)) {
      const v = String(texts[o.id] ?? '');
      if (!v.trim()) continue;
      n.text = v;
    }
    p.overlays.push(n);
  }
  p.audio = (tpl.audio || []).map(a => ({ ...clone(a), id: uid('a') }));
  return p;
}
