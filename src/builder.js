// Turns a format + your clips + a few words into a finished, fully editable project.
import { FORMATS, CATEGORIES, formatById } from './formats.js';
import { newProject, newClip, newOverlay, newAudioClip, CURVES, curveMean } from './model.js';
import { TEXT_PRESETS } from './text.js';
import { bestStart } from './analyze.js';
import { clamp } from './util.js';

const KEYWORDS = {
  wedding: ['wedding', 'weds', 'marriage', 'married', 'shaadi', 'shadi', 'lagna', 'lagan', 'vivah', 'haldi', 'mehendi', 'mehndi', 'sangeet', 'engagement', 'roka', 'sagai', 'reception', 'bride', 'groom', 'dulhan', 'varmala', 'pheras', 'save the date', 'pre-wedding', 'prewedding', 'anniversary', 'couple', 'લગ્ન', 'शादी', 'विवाह'],
  sports: ['sport', 'sports', 'match', 'tournament', 'cricket', 'football', 'kabaddi', 'kho kho', 'race', 'athletic', 'athletics', 'marathon', 'cycling', 'championship', 'league', 'trophy', 'medal', 'relay', 'badminton', 'volleyball', 'basketball', 'hockey', 'tennis', 'swimming', 'games day', 'khel', 'રમત', 'खेल'],
  session: ['session', 'workshop', 'seminar', 'webinar', 'class', 'course', 'training', 'talk', 'lecture', 'masterclass', 'bootcamp', 'orientation', 'meetup', 'conference', 'mentoring', 'coaching', 'assembly', 'recipe of success', 'guest speaker', 'q&a', 'promotion', 'promo', 'register', 'admission'],
  trip: ['trip', 'travel', 'tour', 'vacation', 'holiday', 'trek', 'trekking', 'road trip', 'journey', 'visit', 'explore', 'beach', 'mountain', 'mountains', 'hills', 'himachal', 'manali', 'goa', 'ladakh', 'kerala', 'jibhi', 'kasol', 'udaipur', 'jaipur', 'rajasthan', 'getaway', 'camping', 'backpacking', 'yatra', 'pravas', 'પ્રવાસ', 'यात्रा'],
  event: ['event', 'fest', 'festival', 'annual day', 'function', 'celebration', 'party', 'birthday', 'launch', 'concert', 'competition', 'exhibition', 'cultural', 'convocation', 'graduation', 'farewell', 'ceremony', 'treasure hunt', 'hackathon', 'utsav', 'mela', 'show'],
};
  KEYWORDS.festival = ['navratri', 'navaratri', 'garba', 'dandiya', 'raas', 'uttarayan', 'uttarayana', 'kite', 'kites', 'patang', 'makar sankranti', 'sankranti', 'diwali', 'deepavali', 'dipawali', 'diya', 'rangoli', 'holi', 'dhuleti', 'holika', 'ganesh', 'ganpati', 'chaturthi', 'janmashtami', 'raksha bandhan', 'rakhi', 'eid', 'christmas', 'durga puja', 'dussehra', 'dasara', 'onam', 'pongal', 'lohri', 'baisakhi', 'નવરાત્રી', 'નવરાત્રિ', 'ગરબા', 'ઉત્તરાયણ', 'પતંગ', 'દિવાળી', 'હોળી', 'ધુળેટી', 'नवरात्रि', 'गरबा', 'दिवाली', 'दीपावली', 'होली', 'उत्तरायण', 'मकर संक्रांति', 'पतंग'];
const PRIORITY = ['wedding', 'sports', 'session', 'trip', 'festival', 'event'];
export function detectCategory(subject) {
  const s = ' ' + String(subject || '').toLowerCase() + ' ';
  let best = 'other', bv = 0;
  for (const cat of PRIORITY) {
    let v = 0;
    for (const k of KEYWORDS[cat]) if (s.includes(k.length <= 4 ? ' ' + k : k)) v += k.includes(' ') ? 2 : 1;
    if (v > bv) { bv = v; best = cat; }
  }
  return best;
}
export function suggestFormats(cat) {
  const c = CATEGORIES.find(x => x.id === cat) || CATEGORIES[CATEGORIES.length - 1];
  return c.formats.map(formatById).filter(Boolean);
}
export function fillText(tpl, fields = {}) {
  let blank = false;
  const out = String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => { const v = String(fields[k] ?? '').trim(); if (!v) blank = true; return v; });
  return blank ? '' : out;
}
const STOP = new Set(['the', 'and', 'with', 'for', 'our', 'my', 'your', 'from', 'this', 'that', 'day', 'days', 'reel', 'video', 'at', 'in', 'on', 'of', 'a', 'an', 'to']);
export function defaultMeta(fmt, subject = '', fields = {}) {
  const caption = fillText(fmt.caption, fields) || subject || fmt.name;
  const words = String(subject).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3 && !STOP.has(w.toLowerCase()));
  const tags = [...new Set([...words.map(w => w.replace(/^\w/, c => c.toUpperCase())), ...fmt.tags, 'reels', 'instagood', 'explorepage'])].slice(0, 10);
  return { caption, hashtags: tags.map(t => '#' + t.replace(/\s+/g, '')) };
}

const cyc = (v, i) => (Array.isArray(v) ? (v.length ? v[i % v.length] : undefined) : v);
function labelsFor(seg, fields) {
  if (seg.labelsFrom && String(fields[seg.labelsFrom] || '').trim()) return String(fields[seg.labelsFrom]).split(',').map(s => s.trim()).filter(Boolean);
  return seg.labels || null;
}
/** Expands the recipe into beat-counted instances that add up to the requested length. */
export function planLength(fmt, { length = 'auto', bpm, brand = false } = {}) {
  bpm = bpm || fmt.music.bpm; const pb = 60 / bpm;
  const target = length === 'auto' ? fmt.len : Number(length) || fmt.len;
  const segs = fmt.segs, reps = segs.filter(s => s.repeat), fixed = segs.filter(s => !s.repeat);
  const fixedBeats = fixed.reduce((a, s) => a + s.beats, 0);
  const minBeats = fixedBeats + reps.reduce((a, s) => a + s.beats, 0);
  const T = reps.length ? Math.max(minBeats, Math.round(target / pb)) : Math.max(segs.length, Math.round(target / pb));
  const inst = [];
  if (reps.length) {
    const avail = T - fixedBeats, wsum = reps.reduce((a, s) => a + (s.repeat || 1), 0);
    const counts = reps.map(s => Math.max(1, Math.floor((avail * (s.repeat || 1) / wsum) / s.beats)));
    let used = counts.reduce((a, c, j) => a + c * reps[j].beats, 0);
    let guard = 100;
    while (guard-- > 0) { const j = reps.findIndex(s => used + s.beats <= avail); if (j < 0) break; counts[j]++; used += reps[j].beats; }
    let rem = avail - used;
    for (const s of segs) {
      if (s.repeat) { const j = reps.indexOf(s); for (let k = 0; k < counts[j]; k++) inst.push({ seg: s, beats: s.beats, rep: k }); }
      else inst.push({ seg: s, beats: s.beats, rep: 0 });
    }
    if (rem > 0) { const tgt = [...inst].reverse().find(x => !x.seg.card) || inst[inst.length - 1]; tgt.beats += rem; }
  } else {
    const f = T / fixedBeats;
    for (const s of segs) inst.push({ seg: s, beats: Math.max(1, Math.round(s.beats * f)), rep: 0 });
    const diff = T - inst.reduce((a, x) => a + x.beats, 0);
    const last = inst[inst.length - 1]; last.beats = Math.max(1, last.beats + diff);
  }
  const mainBeats = inst.reduce((a, x) => a + x.beats, 0);
  const endBeats = brand ? Math.ceil(2.5 / pb) : 0;
  return { bpm, pb, inst, mainBeats, endBeats, main: mainBeats * pb, total: (mainBeats + endBeats) * pb };
}

/** Transition into the next instance, clamped so cuts stay on the beat (null = straight cut). */
function transitionsFor(plan, useBrand) {
  const { inst, pb } = plan;
  return inst.map((x, i) => {
    if (i === inst.length - 1 && !useBrand) return null;
    const t = cyc(x.seg.tr, x.rep);
    if (!t || t.type === 'none') return null;
    const nextBeats = i < inst.length - 1 ? inst[i + 1].beats : plan.endBeats;
    return { type: t.type, dur: Math.min(t.dur ?? 0.3, 0.45 * Math.min(x.beats * pb, nextBeats * pb)), ease: 'inOut' };
  });
}
const takesMedia = x => (x.seg.card ? 0 : x.seg.split ? 2 : 1);
/** Typical on-screen length of one cut, transitions included. */
function cutSpan(plan, useBrand) {
  const trs = transitionsFor(plan, useBrand);
  let sum = 0, n = 0;
  plan.inst.forEach((x, i) => { if (takesMedia(x)) { sum += x.beats * plan.pb + (trs[i]?.dur || 0); n++; } });
  return n ? sum / n : plan.pb;
}
/** How many different moments one item can give: a photo once, a video once per cut-length piece. */
function capacityOf(it, span) {
  return it.type === 'video' ? Math.max(1, Math.floor((it.duration || 0) / Math.max(0.3, span))) : 1;
}
/** planLength, except that on Auto the reel gets shorter (not below 40% of the format length) when
 * the clips can't fill it without showing the same photo or moment twice. */
export function planFor(fmt, { length = 'auto', bpm, brand = false, items = null } = {}) {
  if (typeof fmt === 'string') fmt = formatById(fmt);
  let plan = planLength(fmt, { length, bpm, brand });
  const media = (items || []).filter(it => it && ['video', 'image', 'gif'].includes(it.type));
  if (length !== 'auto' || !media.length) return plan;
  const fits = pl => pl.inst.reduce((a, x) => a + takesMedia(x), 0) <= media.reduce((a, it) => a + capacityOf(it, cutSpan(pl, brand)), 0);
  let need = plan.inst.reduce((a, x) => a + takesMedia(x), 0);
  for (let L = fmt.len - plan.pb; !fits(plan) && L >= Math.max(plan.pb, fmt.len * 0.4) - 1e-9; L -= plan.pb) {
    const next = planLength(fmt, { length: L, bpm, brand });
    const n = next.inst.reduce((a, x) => a + takesMedia(x), 0);
    if (n < need) { plan = next; need = n; }
  }
  return plan;
}

function textOverlay(spec, text, start, end, brand) {
  const preset = TEXT_PRESETS.find(p => p.id === spec.p) || TEXT_PRESETS[0];
  const props = { ...preset.props };
  const anim = { in: spec.anim || (preset.props.anim?.in) || 'pop', out: spec.out || 'fade', loop: null, inDur: 0.35, outDur: 0.3 };
  delete props.anim;
  if (spec.anim === 'typewriter' || spec.anim === 'words') anim.inDur = Math.min(1.6, Math.max(0.6, (end - start) * 0.45));
  if (spec.anim === 'blur') anim.inDur = Math.min(1.2, (end - start) * 0.4);
  const o = newOverlay('text', { ...props, text, start, end, x: 0.5, y: spec.y ?? 0.5, w: spec.w ?? 0.86, anim });
  if (spec.size) o.size = spec.size;
  if (spec.color) o.color = spec.color;
  if (spec.font) o.font = spec.font;
  if (brand) {
    if (brand.fontHead && ['title', 'outline'].includes(spec.p)) o.font = brand.fontHead;
    if (brand.colors?.[0] && ['highlight', 'pill'].includes(spec.p)) o.boxColor = brand.colors[0];
    if (brand.colors?.[0] && spec.p === 'pill') o.color = '#ffffff';
  }
  if (spec.zoom) { const d = end - start; o.kf = { s: [{ t: 0, v: 0.35, e: 'in' }, { t: d, v: 2.6 }], o: [{ t: 0, v: 1 }, { t: d * 0.7, v: 1 }, { t: d, v: 0 }] }; }
  return o;
}

/** items: MediaItems (videos/photos/gifs) in the user's order. scans: Map(id → scan). music: {type, item?, bpm?, offset?}. */
export function buildFromFormat(fmt, { items = [], scans = new Map(), fields = {}, length = 'auto', music = { type: 'original' }, brand = null, subject = '', category = '', aspect = '9:16' } = {}) {
  if (typeof fmt === 'string') fmt = formatById(fmt);
  const useBrand = !!brand;
  const media = items.filter(it => it && ['video', 'image', 'gif'].includes(it.type));
  const plan = planFor(fmt, { length, bpm: music.bpm, brand: useBrand, items: media });
  const { pb, inst } = plan;
  const p = newProject({ name: fillText('{title}', fields) || fillText('{names}', fields) || fillText('{place}', fields) || subject || fmt.name, aspect });
  const meta = defaultMeta(fmt, subject, fields);
  p.meta = { formatId: fmt.id, category, subject, fields: { ...fields }, caption: meta.caption, hashtags: meta.hashtags, bpm: plan.bpm, useBrand, musicSpec: { style: music.style || fmt.music.style, bpm: plan.bpm, seconds: plan.total }, built: Date.now() };
  p.look = { grade: {}, filter: fmt.look?.filter || null, amt: fmt.look?.amt ?? 1 };
  const hasMusic = music.type !== 'original' && !!music.item;
  const clipVol = fmt.keepSound || !hasMusic ? 1 : 0;
  const trs = transitionsFor(plan, useBrand);
  // Items in your order first; after that only items that still have an unused moment; only when
  // everything is used up (a length you chose that is longer than your clips) do things repeat.
  const MIN_REUSE_SPEED = 0.6;
  let mi = 0; const used = new Map(), uses = new Map();
  /** Largest stretch of a video that no cut has used yet. */
  const gapOf = it => {
    const dur = it.duration || 0, u = (used.get(it.id) || []).slice().sort((a, b) => a[0] - b[0]);
    let g = [0, 0], prev = 0;
    for (const [a, b] of u) { if (a - prev > g[1] - g[0]) g = [prev, a]; prev = Math.max(prev, b); }
    if (dur - prev > g[1] - g[0]) g = [prev, dur];
    return g;
  };
  const take = need => {
    if (!media.length) return null;
    const fresh = c => !uses.get(c.id) || (c.type === 'video' && gapOf(c)[1] - gapOf(c)[0] >= need * MIN_REUSE_SPEED);
    let it = null;
    for (let k = 0; k < media.length && !it; k++) { const c = media[(mi + k) % media.length]; if (fresh(c)) { it = c; mi = mi + k + 1; } }
    if (!it) { // everything is used: repeat a video (another moment where possible) rather than a photo
      const room = c => gapOf(c)[1] - gapOf(c)[0], vids = media.filter(m => m.type === 'video');
      it = vids.length ? vids.reduce((a, c) => (room(c) > room(a) + 1e-6 || (Math.abs(room(c) - room(a)) <= 1e-6 && (uses.get(c.id) || 0) < (uses.get(a.id) || 0)) ? c : a)) : media[mi++ % media.length];
    }
    uses.set(it.id, (uses.get(it.id) || 0) + 1);
    return it;
  };
  const windowFor = (it, span) => {
    const dur = it.duration || 0, u = used.get(it.id) || [];
    const sc = scans.get ? scans.get(it.id) : null;
    let s;
    if (sc) s = bestStart(sc, span, Math.min(0.15, Math.max(0, dur - span)), Math.max(span, dur - 0.05), u);
    else { const g = gapOf(it); s = g[0] > 0 ? g[0] : Math.min(0.15, Math.max(0, g[1] - span)); if (!isFinite(s)) s = 0; }
    s = clamp(s, 0, Math.max(0, dur - span));
    u.push([s, s + span]); used.set(it.id, u);
    return s;
  };
  const mkClip = (it, len, x, i, labelText) => {
    const seg = x.seg, raw = Array.isArray(seg.fx) && Array.isArray(seg.fx[0]) ? cyc(seg.fx, x.rep) : seg.fx, fx = (raw || []).map(type => ({ type, amt: 0.7 }));
    const common = { fx, filter: seg.filter || null, label: labelText || '', tr: trs[i] || { type: 'none', dur: 0.4, ease: 'inOut' }, volume: clipVol };
    if (!it) return newClip(null, { kind: 'card', dur: len, color: '#111114', ...common });
    if (it.type === 'video') {
      const curve = seg.curve ? CURVES[seg.curve] : null, cm = curveMean(curve);
      let speed = seg.speed || 1;
      const dur = Math.max(0.05, it.duration || 0);
      if (!(used.get(it.id) || []).length) { if (len * speed * cm > dur - 0.05) speed = Math.max(0.25, (dur - 0.05) / (len * cm)); }
      else { const g = gapOf(it), room = g[1] - g[0]; if (len * speed * cm > room) speed = Math.max(MIN_REUSE_SPEED * speed, room / (len * cm)); }
      const span = Math.min(dur, len * speed * cm);
      const s = windowFor(it, span);
      return newClip(it, { in: s, out: s + span, speed, curve, smooth: !!seg.smooth || speed < 0.8, ...common });
    }
    const z = (i % 2 === 0);
    return newClip(it, { dur: len, ken: { from: { s: z ? 1 : 1.14, x: 0, y: 0 }, to: { s: z ? 1.14 : 1, x: (i % 3 - 1) * 0.02, y: 0 } }, ...common });
  };
  // Chapter titles: with more cuts than titles, each title covers a run of cuts and is shown once.
  const reps = new Map(); for (const x of inst) reps.set(x.seg, (reps.get(x.seg) || 0) + 1);
  const labelAt = (x, n) => { const c = reps.get(x.seg) || 1; return c > n ? Math.floor(x.rep * n / c) : x.rep % n; };
  let lastLabel = null;
  let t = 0;
  inst.forEach((x, i) => {
    const seg = x.seg, segLen = x.beats * pb, len = segLen + (trs[i]?.dur || 0);
    const labels = labelsFor(seg, fields), li = labels ? labelAt(x, labels.length) : -1, labelText = labels ? labels[li] : '';
    if (seg.card) {
      p.clips.push(newClip(null, { kind: 'card', dur: len, color: useBrand && brand.colors?.[1] ? brand.colors[1] : seg.card.color, color2: seg.card.color2 || null, tr: trs[i] || undefined, label: 'Details card' }));
    } else if (seg.split) {
      p.clips.push(newClip(null, { kind: 'card', dur: len, color: '#000000', tr: trs[i] || undefined, label: 'Split screen' }));
      for (const [k, y] of [[0, 0.25], [1, 0.75]]) {
        const it = take(segLen); if (!it) continue;
        const type = it.type === 'video' ? 'video' : it.type === 'gif' ? 'gif' : 'image';
        const o = newOverlay(type, { media: it.id, start: t, end: t + segLen, x: 0.5, y, w: 1, h: 0.5, anim: { in: 'none', out: 'none' }, volume: 0, mute: true, srcDur: it.duration || 0 });
        if (type === 'video') o.in = windowFor(it, Math.min(it.duration || segLen, segLen));
        p.overlays.push(o);
      }
    } else {
      const need = len * (seg.speed || 1) * curveMean(seg.curve ? CURVES[seg.curve] : null);
      p.clips.push(mkClip(take(need), len, x, i, labelText));
    }
    for (const spec of seg.text || []) {
      const text = fillText(spec.t, fields); if (!text) continue;
      const st = t + (spec.d || 0) * pb, en = Math.min(t + segLen, st + (spec.len ? spec.len * pb : segLen));
      if (en - st > 0.2) p.overlays.push(textOverlay(spec, text, st, en, brand));
    }
    if (labelText && seg.label) {
      if (lastLabel && lastLabel.seg === seg && lastLabel.li === li) lastLabel.ov.end = t + segLen;
      else { const ov = textOverlay({ ...seg.label, anim: 'pop' }, labelText, t, t + segLen, brand); p.overlays.push(ov); lastLabel = { seg, li, ov }; }
    }
    for (const s of seg.stickers || []) p.overlays.push(newOverlay('sticker', { kind: s.kind, start: t + (s.d || 0) * pb, end: t + segLen, x: s.x, y: s.y, w: s.w, anim: { in: 'fade', out: 'fade' } }));
    t += segLen;
  });
  const mainEndT = t;
  if (fmt.frame) p.overlays.push(newOverlay('frame', { kind: fmt.frame.kind, text: fillText(fmt.frame.text || '', fields), start: 0, end: mainEndT, anim: { in: 'none', out: 'none' }, z: 900 }));
  for (const g of fmt.overlays || []) {
    const text = g.text ? fillText(g.text, fields) : '';
    if (g.text && !text) continue;
    const extra = g.char ? { char: g.char } : { kind: g.kind, text };
    p.overlays.push(newOverlay(g.type, { ...extra, x: g.x, y: g.y, w: g.w, start: (g.from || 0) * pb, end: g.to === 'end' ? mainEndT : g.to * pb, anim: { in: 'fade', out: 'fade', loop: g.loop || null }, z: 950 }));
  }
  if (useBrand) {
    const endLen = plan.endBeats * pb, c1 = brand.colors?.[0] || '#ff5a36', c2 = brand.colors?.[1] || '#111114';
    p.clips.push(newClip(null, { kind: 'card', dur: endLen, color: c2, color2: brand.endStyle === 'solid' ? null : c1, label: 'End card', endCard: true }));
    const s0 = mainEndT, s1 = mainEndT + endLen;
    if (brand.logo) p.overlays.push(newOverlay('image', { media: brand.logo, start: s0, end: s1, x: 0.5, y: 0.36, w: 0.34, anim: { in: 'pop', out: 'none' } }));
    if (brand.name) p.overlays.push(textOverlay({ p: 'title', y: 0.5, size: 92, font: brand.fontHead }, brand.name, s0, s1, brand));
    if (brand.handle) p.overlays.push(textOverlay({ p: 'clean', y: 0.58, size: 52, font: brand.fontBody }, brand.handle, s0 + 0.15, s1, brand));
    if (brand.cta) p.overlays.push(textOverlay({ p: 'pill', y: 0.67, size: 50 }, brand.cta, s0 + 0.3, s1, brand));
  }
  if (hasMusic) {
    const it = music.item, total = plan.total, off = music.offset || 0, avail = (it.duration || 0) - off;
    const a = newAudioClip(it, { start: 0, in: off, kind: music.type === 'beat' ? 'beat' : 'music', volume: 0.9, fadeOut: Math.min(1.5, total / 4), duck: true });
    if (avail >= total) { a.out = off + total; } else { a.out = it.duration; a.loop = true; a.len = total; }
    p.audio.push(a);
  }
  p.overlays.forEach((o, k) => { if (o.type === 'text' || o.type === 'sticker') o.z = 100 + k; });
  return p;
}
export { FORMATS, CATEGORIES, formatById };
