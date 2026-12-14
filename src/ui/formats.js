// Format picker (6 cards + Free edit), live preview, setup sheet, "Make my reel" and "Try another format".
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { btn, iconBtn, sheet, toast, showError, segmented, select, toggle, field, input, progressBox } from './widgets.js';
import { store, back, go, registerScreen, importMedia, setProject, saveNow, createProject, edit, undo, restoreMedia, listMyFormats, deleteMyFormat, renameMyFormat } from './app.js';
import { projectFromTemplate, templateTexts, templateMedia, slotCount } from '../myformats.js';
import { askText, confirmBox } from './widgets.js';
import { fitCanvas, drawMini, drawInto, playLoop, stillsSource } from './mini.js';
import { createPlayer } from '../player.js';
import { pickFiles as pickMedia } from '../platform.js';
import { runAI } from './aiui.js';
import * as storage from '../storage.js';
import * as media from '../media.js';
import { CATEGORIES } from '../formats.js';
import { detectCategory, suggestFormats, buildFromFormat, planFor } from '../builder.js';
import { ideasPrompt, parseIdeas } from '../ai.js';
import { scanVideo } from '../analyze.js';
import { makeBeat, BEAT_STYLES } from '../synth.js';
import { bufferToItem, decodeFile, decodeRange } from '../audio.js';
import { detectBeats } from '../dsp.js';
import { layout, duration, newAudioClip, activeMain, sourceTime } from '../model.js';
import { pickFiles } from '../platform.js';
import { fmtTime, parseTime } from '../util.js';

const PAL = [['#2E4A62', '#C98B3A'], ['#3D2C4F', '#D9775B'], ['#1F4D4A', '#E3B23C'], ['#4A2E2E', '#E0A15E'], ['#24364F', '#5FB3B3'], ['#3A3A2A', '#C9B37E']];
const SUBJECT_KEYS = ['title', 'event', 'topic'];
const scanCache = new Map(), beatCache = new Map(), ideasCache = new Map();
const styleName = id => BEAT_STYLES.find(s => s.id === id)?.name || 'Beat';
const catName = id => CATEGORIES.find(c => c.id === id)?.name || 'Other';
const filled = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => String(v || '').trim()));

/** Text for each field: AI answer first, then the subject for title-like fields. */
function prefill(f, subject, ai) {
  const out = {};
  f.fields.forEach((x, i) => { if (ai && ai[x.key]) out[x.key] = ai[x.key]; else if (subject && i === 0 && SUBJECT_KEYS.includes(x.key)) out[x.key] = subject; });
  return out;
}
/** The format built with no media: gradient cards stand in for clips so the cut rhythm, text and stickers show. */
export function demoFor(f, fields = {}) {
  const ph = Object.fromEntries(f.fields.map(x => [x.key, x.ph]));
  const p = buildFromFormat(f, { items: [], fields: { ...ph, ...filled(fields) }, music: { type: 'original' } });
  p.clips.forEach((c, i) => { if (c.kind === 'card' && (c.color === '#111114' || c.label === 'Split screen')) { const g = PAL[i % PAL.length]; c.color = g[0]; c.color2 = g[1]; } });
  return p;
}
function paintStrip(cv, f, fields) {
  const n = 5, gap = 4, w = cv.clientWidth || 300;
  const sw = (w - gap * (n - 1)) / n, sh = sw * 16 / 9;
  fitCanvas(cv, w, sh);
  const d = cv.width / w, ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  const p = demoFor(f, fields), L = layout(p);
  for (let k = 0; k < n; k++) {
    const seg = L[Math.min(L.length - 1, Math.round(k * (L.length - 1) / (n - 1)))];
    const t = seg.start + Math.min(0.95, (seg.end - seg.start) * 0.6);
    const x = k * (sw + gap) * d;
    ctx.save(); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, 0, sw * d, sh * d, 6 * d) : ctx.rect(x, 0, sw * d, sh * d); ctx.clip();
    drawInto(p, t, ctx, x, 0, sw * d, sh * d);
    ctx.restore();
  }
  delete cv.dataset.own;
}

// ---------------- your own clips in every format ----------------
const stillCache = new Map();
async function stillAt(it, t) {
  const key = `${it.id}@${Math.max(0, t).toFixed(1)}`;
  if (stillCache.has(key)) return stillCache.get(key);
  let cv = null;
  try { cv = await media.frameAt(it, Math.max(0, t), 200); } catch { cv = null; }
  stillCache.set(key, cv);
  return cv;
}
/** Your clips that can be shown here: photos, and videos whose frames can be read. */
async function usableClips(items) {
  const out = [];
  for (const it of items) {
    if (it.type === 'video') { if (await stillAt(it, Math.min(0.5, (it.duration || 0) / 2))) out.push(it); }
    else if (it.type === 'image') { try { if (await media.imageBitmap(it.id)) out.push(it); } catch { /* unreadable photo */ } }
    else if (it.type === 'gif') out.push(it);
  }
  return out;
}
function ownProject(f, fields, items) {
  const ph = Object.fromEntries(f.fields.map(x => [x.key, x.ph]));
  return buildFromFormat(f, { items, fields: { ...ph, ...filled(fields) }, music: { type: 'original' }, length: 'auto' });
}
/** Five moments of the format made with your clips, from still frames (no video playback needed). */
async function paintOwnStrip(cv, f, fields, items, isCurrent = () => true) {
  const n = 5, gap = 4, w = cv.clientWidth || 300;
  const sw = (w - gap * (n - 1)) / n, sh = sw * 16 / 9;
  const p = ownProject(f, fields, items), L = layout(p);
  const times = Array.from({ length: n }, (_, k) => { const seg = L[Math.min(L.length - 1, Math.round(k * (L.length - 1) / (n - 1)))]; return seg.start + Math.min(0.95, (seg.end - seg.start) * 0.6); });
  const stills = new Map();
  const want = async (it, st) => { if (!it || it.type !== 'video') return; const fr = await stillAt(it, st); if (fr) { if (!stills.has(it.id)) stills.set(it.id, []); stills.get(it.id).push({ t: st, cv: fr }); } };
  for (const t of times) {
    for (const a of activeMain(p, t)) if (a.clip.kind === 'video') await want(media.getItem(a.clip.media), sourceTime(a.clip, a.local));
    for (const o of p.overlays) if (o.type === 'video' && t >= o.start && t < o.end) await want(media.getItem(o.media), (o.in || 0) + (t - o.start) * (o.speed || 1));
    if (!isCurrent()) return;
  }
  if (!isCurrent() || !cv.isConnected) return;
  fitCanvas(cv, w, sh);
  const d = cv.width / w, ctx = cv.getContext('2d'), src = stillsSource(null, stills);
  ctx.clearRect(0, 0, cv.width, cv.height);
  times.forEach((t, k) => {
    const x = k * (sw + gap) * d;
    ctx.save(); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, 0, sw * d, sh * d, 6 * d) : ctx.rect(x, 0, sw * d, sh * d); ctx.clip();
    drawInto(p, t, ctx, x, 0, sw * d, sh * d, null, src);
    ctx.restore();
  });
  cv.dataset.own = '1';
}
/** The real reel made with your clips, played with their own sound. */
function openOwnPreview(f, fields, onUse, items) {
  const p = ownProject(f, fields, items), len = duration(p);
  const cv = h('canvas', { role: 'img', 'aria-label': `${f.name} made with your clips` });
  const time = h('span', { class: 'pv-time', text: '0:00.0' });
  const phone = h('div', { class: 'phone' }, cv);
  let player = null;
  const s = sheet(f.name, h('div', { class: 'preview-sheet' }, h('div', { class: 'preview-phone' }, phone, time),
    h('div', { class: 'preview-info' }, h('p', { text: f.why }), facts(f), h('p', { class: 'mute small', text: 'Made with your clips and their own sound. Tap the picture to pause. The music is added when you make the reel.' }),
      btn('Use this format', { kind: 'primary', icon: 'check', onClick: () => { s.close(); onUse(); } }))), { onClose: () => { if (player) player.destroy(); player = null; } });
  cv.addEventListener('click', () => player && player.toggle());
  requestAnimationFrame(() => {
    const w = phone.clientWidth - 10 || 220, dpr = Math.min(2, window.devicePixelRatio || 1);
    fitCanvas(cv, w, w * 16 / 9);
    player = createPlayer({ canvas: cv, getProject: () => p, getBrand: () => store.brand, scale: Math.min(1, (w * dpr) / p.w),
      onTime: () => { if (player) time.textContent = `${fmtTime(player.time, 1)} / ${fmtTime(len, 0)}`; },
      onState: ({ playing }) => { if (!playing && player && player.time >= len - 0.05) { player.seek(0); player.play(); } },
      onError: () => {} });
    player.seek(0); player.play();
  });
}
const facts = f => h('ul', { class: 'facts' },
  h('li', {}, icon('time', 16), `${f.len} s`), h('li', {}, icon('film', 16), `${f.clips[0]}–${f.clips[1]} clips`), h('li', {}, icon('music', 16), styleName(f.music.style)));

function openPreview(f, fields, onUse) {
  const cv = h('canvas', { role: 'img', 'aria-label': `${f.name} preview` });
  const phone = h('div', { class: 'phone' }, cv);
  const p = demoFor(f, fields), len = duration(p);
  let stop = () => {};
  const s = sheet(f.name, h('div', { class: 'preview-sheet' }, h('div', { class: 'preview-phone' }, phone),
    h('div', { class: 'preview-info' }, h('p', { text: f.why }), facts(f), h('p', { class: 'mute small', text: 'Coloured cards stand in for your clips.' }),
      btn('Use this format', { kind: 'primary', icon: 'check', onClick: () => { s.close(); onUse(); } }))), { onClose: () => stop() });
  requestAnimationFrame(() => { const w = phone.clientWidth - 10 || 220; fitCanvas(cv, w, w * 16 / 9); stop = playLoop(cv, len, t => drawMini(p, t, cv), { still: 1 }); });
}

// ---------------- music helpers ----------------
async function storeMedia(item) {
  if (!store.ui.storageOk) return;
  try { await storage.putMedia(media.metaOf(item), item.blob); }
  catch (e) { toast(e.code === 'quota' ? 'Storage is full, so the music can\'t be kept' : 'Couldn\'t store the music for auto-save', { type: 'warn', fix: 'Save a project file before closing' }); }
}
/** Tempo and first beat of a song (from `start` seconds). */
async function songBeat(item, start = 0) {
  const key = `${item.id}:${start || 0}`;
  if (beatCache.has(key)) return beatCache.get(key);
  let buf, base = 0;
  const from = Math.min(Math.max(0, start || 0), Math.max(0, (item.duration || 0) - 2));
  try {
    if (item.type === 'video') { buf = await decodeRange(item, from, Math.min(item.duration || from + 45, from + 45)); base = from; }
    else buf = await decodeFile(item);
  } catch { buf = null; }
  if (!buf) throw Object.assign(new Error(`Couldn't read the sound in "${item.name}"`), { fix: 'Use an MP3, M4A or WAV file, or a video that has sound' });
  const sr = buf.sampleRate, s0 = from, a = Math.max(0, Math.floor((s0 - base) * sr)), b = Math.min(buf.length, a + sr * 45);
  const mono = new Float32Array(b - a);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = a; i < b; i++) mono[i - a] += d[i] / buf.numberOfChannels; }
  let r = { bpm: 120, offset: 0 };
  try { r = detectBeats(mono, sr); } catch { /* keep defaults */ }
  let bpm = r.bpm && isFinite(r.bpm) ? r.bpm : 120;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  const out = { bpm, offset: s0 + Math.max(0, r.offset || 0) };
  beatCache.set(key, out);
  return out;
}
function appendSongs(p, songs) {
  const total = duration(p), first = p.audio[0]; if (!first) return;
  const xf = 1;
  first.loop = false; delete first.len; first.out = Math.min(first.srcDur || first.out, first.in + total);
  let end = first.start + (first.out - first.in), lane = 0;
  if (end >= total - 0.5) return;
  first.fadeOut = xf;
  for (const s of songs) {
    if (end >= total - 0.5) break;
    const start = Math.max(0, end - xf);
    lane = 1 - lane;
    const a = newAudioClip(s, { start, in: 0, out: Math.min(s.duration || 0, total - start), kind: 'music', volume: 0.9, fadeIn: xf, fadeOut: xf, duck: true, lane });
    p.audio.push(a); end = start + (a.out - a.in);
  }
  const last = p.audio[p.audio.length - 1]; last.fadeOut = Math.min(1.5, total / 4);
}

// ---------------- making the reel ----------------
/** cfg: {items, fields, length, music:{type:'beat'|'file'|'video'|'original', style, styleChosen, songs, video, start}, useBrand, subject, cat, ideas} */
async function makeReel(f, cfg, ui) {
  const scans = new Map();
  const vids = cfg.items.filter(i => i.type === 'video');
  for (let k = 0; k < vids.length; k++) {
    ui.step(`Finding the best moments: clip ${k + 1} of ${vids.length}`, 0.05 + 0.55 * k / vids.length);
    const it = vids[k];
    if (!scanCache.has(it.id)) { try { scanCache.set(it.id, await scanVideo(it, { maxSamples: 40, grab: media.grabFrames })); } catch { scanCache.set(it.id, null); } }
    if (scanCache.get(it.id)) scans.set(it.id, scanCache.get(it.id));
    ui.check();
  }
  const brand = cfg.useBrand ? store.brand : null;
  let music = { type: 'original' };
  const m = cfg.music;
  if (m.type === 'beat') {
    const style = m.style || f.music.style;
    const bpm = style === f.music.style ? f.music.bpm : (BEAT_STYLES.find(s => s.id === style)?.bpm || f.music.bpm);
    const plan = planFor(f, { length: cfg.length, bpm, brand: !!brand, items: cfg.items });
    ui.step(`Making a ${styleName(style).toLowerCase()} beat`, 0.65);
    const buf = await makeBeat(style, bpm, plan.total + 0.6);
    ui.check();
    const item = bufferToItem(buf, `${styleName(style)} beat`);
    await storeMedia(item);
    music = { type: 'beat', item, bpm, offset: 0, style };
  } else if (m.type === 'file' || m.type === 'video') {
    const item = m.type === 'file' ? m.songs[0] : m.video;
    if (!item) throw Object.assign(new Error(m.type === 'file' ? 'Choose a song first' : 'Choose a video for the sound first'), { fix: 'Or pick Built-in beat' });
    ui.step('Finding the beat of your music', 0.65);
    const b = await songBeat(item, m.start || 0);
    ui.check();
    music = { type: m.type, item, bpm: b.bpm, offset: b.offset };
  }
  ui.step('Cutting to the beat', 0.85);
  const p = buildFromFormat(f, { items: cfg.items, scans, fields: cfg.fields, length: cfg.length, music, brand, subject: cfg.subject, category: cfg.cat, aspect: '9:16' });
  if (m.type === 'file' && m.songs.length > 1) appendSongs(p, m.songs.slice(1));
  p.meta.sources = cfg.items.map(i => i.id);
  p.meta.setup = { length: cfg.length, useBrand: !!cfg.useBrand, music: { type: m.type, style: m.styleChosen ? m.style : null, songs: (m.songs || []).map(s => s.id), video: m.video ? m.video.id : null, start: m.start || 0 } };
  if (cfg.ideas) { if (cfg.ideas.caption) p.meta.caption = cfg.ideas.caption; if (cfg.ideas.hashtags?.length) p.meta.hashtags = cfg.ideas.hashtags; p.meta.aiFields = cfg.ideas.fields || {}; }
  return p;
}
function progressUI(title) {
  let cancelled = false;
  const box = progressBox(title, { onCancel: () => { cancelled = true; } });
  return { step: (t, p) => box.set(p, t), check: () => { if (cancelled) throw Object.assign(new Error('Cancelled'), { code: 'cancelled' }); }, close: () => box.close(), get cancelled() { return cancelled; } };
}

// ---------------- setup sheet ----------------
function brandReady() { const b = store.brand; return !!(b && (b.name || b.handle || b.logo)); }
function openSetup(f, ctx) {
  const st = {
    items: [...(ctx.items || [])], fields: prefill(f, ctx.subject, ctx.ideas?.fields?.[f.id]),
    music: { type: 'beat', style: f.music.style, styleChosen: false, songs: [], video: null, start: 0 },
    length: 'auto', useBrand: brandReady() && store.brand.endCard !== false,
  };
  const thumbs = h('div', { class: 'pick-grid' });
  const count = h('p', { class: 'mute small' });
  const lenSeg = segmented([{ id: 'auto', name: `Auto (${f.len} s)` }, { id: '15', name: '15 s' }, { id: '30', name: '30 s' }, { id: '60', name: '60 s' }], st.length, v => { st.length = v; }, { label: 'Length' });
  const paintClips = () => {
    const fit = st.items.length ? Math.round(planFor(f, { length: 'auto', items: st.items }).main) : f.len;
    lenSeg.firstChild.textContent = `Auto (${fit} s)`;
    count.textContent = !st.items.length ? `Add ${f.clips[0]}–${f.clips[1]} videos or photos. They're used in the order you add them.`
      : `${st.items.length} added. This format works best with ${f.clips[0]}–${f.clips[1]}.` + (fit < f.len ? ` Auto makes it about ${fit} s so nothing repeats; pick a length to fill more.` : '');
    mount(thumbs, ...st.items.map((it, i) => {
      const box = h('div', { class: 'pick-thumb', title: it.name }, h('span', { class: 'pick-n', text: String(i + 1) }), it.type === 'video' ? h('span', { class: 'pick-dur', text: fmtTime(it.duration || 0, 0) }) : null,
        h('button', { type: 'button', class: 'pick-x', 'aria-label': `Remove ${it.name}`, onClick: () => { st.items.splice(i, 1); paintClips(); } }, icon('close', 14)));
      media.frameAt(it, Math.min(1, (it.duration || 0) / 2), 140).then(cv => { cv.className = 'pick-img'; box.prepend(cv); }).catch(() => {});
      return box;
    }));
  };
  const addClips = async () => {
    const files = await pickFiles({ accept: 'video/*,image/*,.mov,.MOV,.heic', multiple: true });
    if (!files.length) return;
    const t = toast(`Adding ${files.length} file${files.length > 1 ? 's' : ''}…`, { ms: 60000 });
    try {
      const got = await importMedia(files);
      const vis = got.filter(it => ['video', 'image', 'gif'].includes(it.type)), aud = got.filter(it => it.type === 'audio');
      st.items.push(...vis);
      if (aud.length) { st.music.songs.push(...aud); setMusic('file'); toast(`${aud.length} song${aud.length > 1 ? 's' : ''} added to Music`, { type: 'ok' }); }
    } finally { t.remove(); }
    paintClips();
  };
  const fieldsBox = h('div', {}, f.fields.map(x => field(x.label, input(st.fields[x.key] || '', { id: 'field-' + x.key, ph: x.ph, maxlength: 120, onInput: v => { st.fields[x.key] = v; } }))));
  const musicDetail = h('div', { class: 'music-detail' });
  let musicSeg;
  const setMusic = type => { st.music.type = type; if (musicSeg) for (const b of musicSeg.children) b.setAttribute('aria-checked', String(b.textContent === MUSIC_NAMES[type])); paintMusic(); };
  const MUSIC_NAMES = { beat: 'Built-in beat', file: 'My music', video: 'Sound from a video', original: 'Clips\' own sound' };
  const paintMusic = () => {
    const m = st.music;
    if (m.type === 'beat') mount(musicDetail, field('Style', select(BEAT_STYLES.map(s => ({ id: s.id, name: `${s.name} (${s.mood.toLowerCase()})` })), m.style, v => { m.style = v; m.styleChosen = true; }, { label: 'Beat style' })),
      h('p', { class: 'mute small', text: 'Original music made by Reel Studio, safe to post anywhere.' }));
    else if (m.type === 'file') mount(musicDetail,
      m.songs.length ? h('ul', { class: 'song-list' }, m.songs.map((s, i) => h('li', {}, icon('music', 18), h('span', { text: s.name }), h('span', { class: 'mute', text: fmtTime(s.duration || 0, 0) }), iconBtn('close', `Remove ${s.name}`, () => { m.songs.splice(i, 1); paintMusic(); })))) : null,
      btn(m.songs.length ? 'Add another song' : 'Choose songs', { icon: 'music', onClick: async () => {
        const files = await pickFiles({ accept: 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac', multiple: true });
        if (!files.length) return;
        const got = (await importMedia(files)).filter(it => it.type === 'audio' || (it.type === 'video' && it.hasAudio));
        m.songs.push(...got); paintMusic();
      } }),
      m.songs.length ? field('Start the first song at', input(m.start ? fmtTime(m.start, 1) : '', { ph: '0:00 (the start)', onChange: v => { const t = parseTime(v); m.start = isFinite(t) && t > 0 ? t : 0; } }), 'Skip a long intro, for example 0:45 to start at the chorus.') : null,
      m.songs.length > 1 ? h('p', { class: 'mute small', text: 'Songs play one after another with a short crossfade.' }) : null);
    else if (m.type === 'video') mount(musicDetail,
      m.video ? h('p', {}, icon('video', 18), ' ', m.video.name) : null,
      btn(m.video ? 'Choose another video' : 'Choose a video', { icon: 'video', onClick: async () => {
        const files = await pickFiles({ accept: 'video/*,.mov,.MOV', multiple: false });
        if (!files.length) return;
        const [it] = await importMedia(files);
        if (it && it.type === 'video' && it.hasAudio === false) { toast('That video has no sound', { type: 'warn', fix: 'Pick another video, or a song' }); return; }
        if (it) { m.video = it; paintMusic(); }
      } }));
    else mount(musicDetail, h('p', { class: 'mute small', text: 'Each clip keeps its own sound. Good for speeches and sessions.' }));
  };
  musicSeg = segmented(Object.entries(MUSIC_NAMES).map(([id, name]) => ({ id, name })), st.music.type, v => setMusic(v), { label: 'Music' });
  musicSeg.classList.add('grid2');
  if (f.keepSound) setMusic('original'); else paintMusic();
  const brandRow = brandReady() ? toggle('Use my brand kit (end card and watermark)', st.useBrand, v => { st.useBrand = v; })
    : h('p', { class: 'mute small' }, 'Set up your brand kit to add an end card and watermark. ', h('a', { href: '#brand', onClick: e => { e.preventDefault(); s.close(); go('brand'); } }, 'Open Brand kit'));
  const make = async () => {
    if (!st.items.length) { toast('Add at least one video or photo', { type: 'warn', fix: 'Tap Add clips' }); return; }
    const ui = progressUI('Making your reel');
    try {
      const p = await makeReel(f, { ...st, subject: ctx.subject, cat: ctx.cat, ideas: ctx.ideas }, ui);
      ui.step('Saving', 0.97);
      setProject(p);
      await saveNow();
      ui.close(); s.close();
      go('editor', { id: p.id });
      toast('Your reel is ready', { type: 'ok', fix: 'Play it, change anything, then tap Export' });
    } catch (e) { ui.close(); if (e.code !== 'cancelled') showError(e, 'Couldn\'t make the reel'); }
  };
  paintClips();
  const s = sheet(f.name, h('div', { class: 'setup' },
    h('section', {}, h('h3', { text: 'Clips' }), count, thumbs, btn('Add clips', { icon: 'plus', onClick: () => addClips().catch(showError) })),
    f.fields.length ? h('section', {}, h('h3', { text: 'Text on the reel' }), fieldsBox) : null,
    h('section', {}, h('h3', { text: 'Music' }), musicSeg, musicDetail),
    h('section', {}, h('h3', { text: 'Length' }), lenSeg),
    h('section', {}, h('h3', { text: 'Brand kit' }), brandRow),
    h('div', { class: 'sticky-actions' }, btn('Make my reel', { kind: 'primary big', icon: 'wand', onClick: () => make().catch(showError) }))), { id: 'setup-sheet', wide: true });
}

// ---------------- my formats ----------------
function clipPicker(st, onChange) {
  const thumbs = h('div', { class: 'pick-grid' });
  const paint = () => {
    mount(thumbs, ...st.items.map((it, i) => {
      const box = h('div', { class: 'pick-thumb', title: it.name }, h('span', { class: 'pick-n', text: String(i + 1) }), it.type === 'video' ? h('span', { class: 'pick-dur', text: fmtTime(it.duration || 0, 0) }) : null,
        h('button', { type: 'button', class: 'pick-x', 'aria-label': `Remove ${it.name}`, onClick: () => { st.items.splice(i, 1); paint(); onChange(); } }, icon('close', 14)));
      media.frameAt(it, Math.min(1, (it.duration || 0) / 2), 140).then(cv => { cv.className = 'pick-img'; box.prepend(cv); }).catch(() => {});
      return box;
    }));
  };
  const add = async () => {
    const files = await pickMedia({ accept: 'video/*,image/*,.mov,.MOV,.heic', multiple: true });
    if (!files.length) return;
    const t = toast(`Adding ${files.length} file${files.length > 1 ? 's' : ''}…`, { ms: 60000 });
    try { st.items.push(...(await importMedia(files)).filter(it => ['video', 'image', 'gif'].includes(it.type))); } finally { t.remove(); }
    paint(); onChange();
  };
  paint();
  return { thumbs, add };
}
/** One tap: add new clips, change the words, and the reel is made in the saved style. */
function openMySetup(mf) {
  const tpl = mf.tpl, n = slotCount(tpl), texts = templateTexts(tpl);
  const st = { items: [...(store.ui.ownClips || [])], texts: Object.fromEntries(texts.map(t => [t.id, t.text])) };
  const count = h('p', { class: 'mute small' });
  const paintCount = () => { count.textContent = `This style takes ${n} clip${n === 1 ? '' : 's'}, used in the order you add them.` + (st.items.length > n ? ` The first ${n} are used.` : st.items.length && st.items.length < n ? ' Some will be used twice.' : ''); };
  const picker = clipPicker(st, paintCount);
  paintCount();
  const make = async () => {
    if (!st.items.length) { toast('Add at least one video or photo', { type: 'warn', fix: 'Tap Add clips' }); return; }
    const missing = await restoreMedia(templateMedia(tpl));
    if (missing.length) toast('The music or logo of this style is missing on this device', { type: 'warn', fix: 'Add music again in the editor' });
    const p = projectFromTemplate(tpl, st.items, { texts: st.texts, name: (store.ui.subject || '').trim() || mf.name });
    setProject(p);
    await saveNow();
    s.close();
    go('editor', { id: p.id });
    toast('Your reel is ready', { type: 'ok', fix: 'Play it, change anything, then tap Export' });
  };
  const s = sheet(mf.name, h('div', { class: 'setup' },
    h('section', {}, h('h3', { text: 'Clips' }), count, picker.thumbs, btn('Add clips', { icon: 'plus', onClick: () => picker.add().catch(showError) })),
    texts.length ? h('section', {}, h('h3', { text: 'Words on the reel' }), h('p', { class: 'mute small', text: 'Change them for this reel. Leave one empty to remove it.' }),
      ...texts.map((t, i) => field(`Text ${i + 1}`, input(t.text, { maxlength: 160, onInput: v => { st.texts[t.id] = v; } })))) : null,
    h('p', { class: 'mute small', text: 'Music, look, text styles and timing stay as saved.' }),
    h('div', { class: 'sticky-actions' }, btn('Make my reel', { kind: 'primary big', icon: 'wand', onClick: () => make().catch(e => showError(e, 'Couldn\'t make the reel')) }))), { id: 'my-setup', wide: true });
}
function myMenu(mf, refresh) {
  let s;
  const act = (label, ic, fn, kind = '') => btn(label, { icon: ic, kind: 'list ' + kind, onClick: async () => { s.close(); try { await fn(); } catch (e) { showError(e); } } });
  s = sheet(mf.name, h('div', { class: 'menu' },
    act('Rename', 'text', async () => { const n = await askText('Rename format', mf.name); if (n && n.trim()) { await renameMyFormat(mf.id, n.trim()); refresh(); } }),
    act('Delete', 'trash', async () => { if (await confirmBox(`Delete "${mf.name}"?`, { ok: 'Delete', danger: true, detail: 'Reels you already made with it stay as they are.' })) { await deleteMyFormat(mf.id); toast('Format deleted', { type: 'ok' }); refresh(); } }, 'danger')));
}
async function paintMine(row) {
  let list = [];
  try { list = await listMyFormats(); } catch { list = []; }
  row.classList.toggle('my-formats', list.length > 0);
  if (!list.length) { mount(row); return; }
  const refresh = () => paintMine(row);
  mount(row, h('h2', { text: 'My formats' }), h('div', { class: 'mf-row' }, list.map(mf => {
    const n = slotCount(mf.tpl);
    return h('article', { class: 'mf-card' },
      mf.cover ? h('img', { class: 'mf-cover', src: mf.cover, alt: '' }) : h('span', { class: 'mf-cover blank', text: (mf.name || 'M').slice(0, 1).toUpperCase() }),
      h('strong', { text: mf.name }), h('span', { class: 'mute', text: `${n} clip${n === 1 ? '' : 's'} · ${fmtTime(mf.tpl.dur || 0, 0)}` }),
      h('div', { class: 'mf-acts' }, btn('Use', { kind: 'primary', small: true, onClick: () => openMySetup(mf) }), iconBtn('more', `More for ${mf.name}`, () => myMenu(mf, refresh))));
  })));
}

// ---------------- screen ----------------
registerScreen('formats', () => {
  const subject = (store.ui.subject || '').trim();
  let cat = store.ui.cat || detectCategory(subject);
  const ideasKey = () => `${subject}|${cat}`;
  const grid = h('div', { class: 'fmt-grid' });
  const title = h('h1', {});
  const chips = h('div', { class: 'chips cats', role: 'group', 'aria-label': 'What kind of reel' }, CATEGORIES.map(c => h('button', { type: 'button', class: 'cat-chip', 'data-id': c.id, 'aria-pressed': String(c.id === cat), text: c.name, onClick: () => { cat = c.id; store.ui.cat = cat; for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.id === cat)); paint(); } })));
  let painting = 0;
  const myRow = h('section', { class: 'my-formats-wrap' });
  paintMine(myRow);
  const ownBar = h('div', { class: 'own-bar' });
  const pickOwn = async () => {
    const files = await pickMedia({ accept: 'video/*,image/*,.mov,.MOV,.heic', multiple: true });
    if (!files.length) return;
    const t = toast(`Adding ${files.length} file${files.length > 1 ? 's' : ''}…`, { ms: 60000 });
    let got = [], ok = [];
    try { got = (await importMedia(files)).filter(it => ['video', 'image', 'gif'].includes(it.type)); ok = await usableClips(got); } finally { t.remove(); }
    const bad = files.length - ok.length;
    if (bad > 0) toast(`${bad} file${bad > 1 ? 's' : ''} couldn't be read and ${bad > 1 ? 'were' : 'was'} left out`, { type: 'warn', fix: 'iPhone videos may need MOV → MP4 first on a laptop' });
    if (!ok.length) return;
    store.ui.ownClips = ok; paintOwnBar(); paint();
  };
  function paintOwnBar() {
    const n = (store.ui.ownClips || []).length;
    if (!n) mount(ownBar, btn('Preview with my clips', { icon: 'plus', onClick: () => pickOwn().catch(showError) }), h('span', { class: 'mute small', text: 'See each format made with your own videos and photos.' }));
    else mount(ownBar, h('span', { class: 'own-count', text: `Made with your ${n} clip${n > 1 ? 's' : ''}` }),
      h('span', { class: 'own-acts' }, btn('Change clips', { small: true, onClick: () => pickOwn().catch(showError) }), iconBtn('close', 'Clear my clips', () => { store.ui.ownClips = []; paintOwnBar(); paint(); })));
  }
  paintOwnBar();
  function paint() {
    const own = store.ui.ownClips || [];
    const ideas = ideasCache.get(ideasKey()) || null;
    title.textContent = subject ? `Formats for “${subject}”` : `${catName(cat)} formats`;
    let list = suggestFormats(cat);
    if (ideas) list = ideas.order.map(id => list.find(f => f.id === id)).filter(Boolean).concat(list.filter(f => !ideas.order.includes(f.id)));
    const cards = list.map(f => {
      const cv = h('canvas', { class: 'fmt-strip' });
      const fields = prefill(f, subject, ideas?.fields?.[f.id]);
      const use = () => openSetup(f, { subject, cat, ideas, items: own });
      const preview = () => (own.length ? openOwnPreview(f, fields, use, own) : openPreview(f, fields, use));
      return { f, cv, fields, el: h('article', { class: 'fmt-card' },
        h('button', { type: 'button', class: 'strip-btn', 'aria-label': `Play a preview of ${f.name}`, onClick: preview }, cv, h('span', { class: 'strip-play' }, icon('play', 18))),
        h('div', { class: 'fmt-info' },
          h('h3', { text: f.name }),
          h('p', { class: 'why', text: f.why }),
          ideas?.hooks?.[f.id] ? h('p', { class: 'hook' }, icon('magic', 16), h('span', { text: ideas.hooks[f.id] })) : null,
          facts(f),
          h('div', { class: 'row' }, btn('Use this format', { kind: 'primary', onClick: use }), btn('Preview', { kind: 'ghost', icon: 'play', small: true, onClick: preview })))) };
    });
    const free = h('article', { class: 'fmt-free' }, icon('plus', 28), h('h3', { text: 'Free edit' }), h('p', { class: 'why', text: 'A blank timeline with every tool. Add clips, music and text your own way.' }),
      btn('Start blank', { onClick: async () => { const p = await createProject({ name: subject || 'Untitled reel' }); go('editor', { id: p.id }); } }));
    mount(grid, ...cards.map(c => c.el), free);
    const seq = ++painting;
    const current = () => seq === painting;
    const paintCard = async c => { if (own.length) { try { await paintOwnStrip(c.cv, c.f, c.fields, own, current); } catch { paintStrip(c.cv, c.f, c.fields); } } else paintStrip(c.cv, c.f, c.fields); };
    (async () => { for (const c of cards) { await new Promise(r => setTimeout(r, 0)); if (!current() || !c.cv.isConnected) return; try { await paintCard(c); } catch { /* preview only */ } } })();
    document.fonts && document.fonts.ready.then(async () => { if (!own.length) for (const c of cards) if (current() && c.cv.isConnected) { try { paintStrip(c.cv, c.f, c.fields); } catch { /* ignore */ } } });
  }
  const rank = async () => {
    const fmts = suggestFormats(cat);
    try {
      const ans = await runAI(ideasPrompt(subject || catName(cat), catName(cat), fmts), { json: true, what: 'ranking the formats' });
      if (!ans) return;
      ideasCache.set(ideasKey(), parseIdeas(ans, fmts));
      paint();
      toast('Formats ranked and text filled in', { type: 'ok', fix: 'Check the text in the setup before making the reel' });
    } catch (e) { showError(e, 'AI ranking failed'); }
  };
  paint();
  const el = h('main', { class: 'screen page', id: 'screen-formats' },
    h('header', { class: 'pagebar' }, btn('Back', { icon: 'back', kind: 'ghost', onClick: back }), title),
    h('div', { class: 'page-body wide' },
      h('div', { class: 'fmt-top' }, chips, btn('Rank with AI', { icon: 'magic', onClick: () => rank().catch(showError) })),
      myRow,
      ownBar,
      grid));
  let onResize = null;
  return { el, shown() { let w = grid.clientWidth; onResize = () => { if (Math.abs(grid.clientWidth - w) > 40) { w = grid.clientWidth; paint(); } }; window.addEventListener('resize', onResize); }, leave() { window.removeEventListener('resize', onResize); painting++; } };
});

// ---------------- try another format ----------------
export function openTryAnother() {
  const p = store.project;
  if (!p || !p.meta?.formatId) { toast('This reel wasn\'t made from a format', { type: 'warn', fix: 'Start from Home → Show formats to use one' }); return; }
  let cat = p.meta.category || 'other';
  const rows = h('div', { class: 'fmt-rows' });
  const chips = h('div', { class: 'chips' }, CATEGORIES.map(c => h('button', { type: 'button', class: 'chip', 'data-id': c.id, 'aria-pressed': String(c.id === cat), text: c.name, onClick: () => { cat = c.id; for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.id === cat)); paintRows(); } })));
  let s;
  let seq = 0;
  const srcItems = (p.meta.sources || [...new Set(p.clips.map(c => c.media).filter(Boolean))]).map(id => media.getItem(id)).filter(Boolean);
  const paintRows = () => {
    const mine = ++seq, made = [];
    mount(rows, ...suggestFormats(cat).filter(f => f.id !== p.meta.formatId).map(f => {
      const cv = h('canvas', { class: 'row-strip', 'aria-hidden': 'true' });
      made.push({ f, cv });
      return h('button', { type: 'button', class: 'fmt-row', onClick: () => { s.close(); rebuild(f).catch(e => showError(e, 'Couldn\'t rebuild the reel')); } },
        h('span', { class: 'fmt-row-text' }, h('strong', { text: f.name }), h('span', { class: 'mute', text: f.why })), cv, facts(f));
    }));
    (async () => {
      const items = await usableClips(srcItems);
      for (const { f, cv } of made) { if (mine !== seq) return; if (!items.length) { paintStrip(cv, f, p.meta.fields || {}); continue; } try { await paintOwnStrip(cv, f, p.meta.fields || {}, items, () => mine === seq); } catch { /* preview only */ } }
    })();
  };
  paintRows();
  s = sheet('Try another format', h('div', { class: 'dialog' }, h('p', { class: 'mute', text: 'Your clips, text and music choice stay the same. Edits made after the reel was built are replaced; Undo brings them back.' }), chips, rows), { id: 'another-sheet' });
}
async function rebuild(f) {
  const p = store.project, m = p.meta, setup = m.setup || { length: 'auto', useBrand: !!m.useBrand, music: { type: 'original' } };
  const ids = m.sources || [...new Set(p.clips.map(c => c.media).filter(Boolean))];
  const musicIds = [...(setup.music.songs || []), setup.music.video].filter(Boolean);
  const missing = await restoreMedia([...ids, ...musicIds]);
  const items = ids.map(id => media.getItem(id)).filter(Boolean);
  if (!items.length) throw Object.assign(new Error('The clips of this reel are missing'), { fix: 'Open the reel\'s project file on this device' });
  if (missing.length) toast(`${missing.length} file${missing.length > 1 ? 's are' : ' is'} missing and will be skipped`, { type: 'warn' });
  const fields = {};
  for (const x of f.fields) fields[x.key] = m.fields?.[x.key] || m.aiFields?.[f.id]?.[x.key] || prefill(f, m.subject, null)[x.key] || '';
  const music = { type: setup.music.type || 'original', style: setup.music.style || f.music.style, styleChosen: !!setup.music.style, songs: (setup.music.songs || []).map(id => media.getItem(id)).filter(Boolean), video: setup.music.video ? media.getItem(setup.music.video) : null, start: setup.music.start || 0 };
  if (music.type === 'file' && !music.songs.length) music.type = 'beat';
  if (music.type === 'video' && !music.video) music.type = 'beat';
  const ui = progressUI(`Rebuilding as “${f.name}”`);
  let np;
  try { np = await makeReel(f, { items, fields, length: setup.length || 'auto', music, useBrand: setup.useBrand && brandReady(), subject: m.subject || '', cat: f.cats?.[0] || m.category, ideas: m.aiFields ? { fields: m.aiFields, caption: m.caption, hashtags: m.hashtags } : null }, ui); }
  catch (e) { ui.close(); if (e.code === 'cancelled') return; throw e; }
  ui.close();
  np.meta.category = m.category || np.meta.category;
  const keep = { id: p.id, created: p.created, name: p.name };
  edit(proj => { for (const k of Object.keys(proj)) delete proj[k]; Object.assign(proj, np, keep); }, { audio: true, render: true });
  store.sel = null;
  await saveNow();
  toast(`Rebuilt as “${f.name}”`, { type: 'ok', action: { label: 'Undo', fn: () => undo() } });
}
