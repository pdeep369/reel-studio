// Home: "What's your reel about?", live mini-reel, category chips, other ways to start, My projects.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { btn, iconBtn, toast, showError, sheet, confirmBox, askText, empty } from './widgets.js';
import { store, go, registerScreen, createProject, openProject, duplicateProject, renameProject, deleteProject, exportProjectFile, importProjectFile } from './app.js';
import { fitCanvas, drawMini, playLoop } from './mini.js';
import * as storage from '../storage.js';
import { CATEGORIES } from '../formats.js';
import { detectCategory } from '../builder.js';
import { newProject, newClip, newOverlay } from '../model.js';
import { TEXT_PRESETS } from '../text.js';
import { pickFiles, env, platformEvents } from '../platform.js';
import { listenOnce, voiceSupported } from './voice.js';
import { debounce, fmtTime } from '../util.js';

const LOOK = {
  trip: { g: [['#0E5E6F', '#F6A623'], ['#13315C', '#1FB5A8'], ['#F6A623', '#C2410C']], preset: 'title', sticker: 'pin', emoji: '🏔️', cta: 'Save this for your next trip' },
  event: { g: [['#3B1D5A', '#E0314B'], ['#1E1C24', '#F6A623'], ['#E0314B', '#F6A623']], preset: 'title', sticker: 'confetti', emoji: '🎉', cta: 'See you next year' },
  wedding: { g: [['#5A1F2E', '#E8A87C'], ['#2B1B17', '#D4A24C'], ['#D4A24C', '#7A1F3D']], preset: 'script', sticker: 'hearts', emoji: '💍', cta: 'Save the date' },
  sports: { g: [['#0B3D2E', '#1FB5A8'], ['#101828', '#F6A623'], ['#1FB5A8', '#0B3D2E']], preset: 'title', sticker: 'confetti', emoji: '🏆', cta: 'Champions!' },
  session: { g: [['#1E1C24', '#1FB5A8'], ['#16324F', '#F6A623'], ['#F6A623', '#1E1C24']], preset: 'clean', sticker: 'arrow', emoji: '🎤', cta: 'Register now' },
  festival: { g: [['#7A1F3D', '#F6A623'], ['#3B1D5A', '#E0314B'], ['#F6A623', '#E0314B']], preset: 'title', sticker: 'sparkle', emoji: '🪔', cta: 'Happy festival!' },
  other: { g: [['#2A2830', '#F6A623'], ['#1FB5A8', '#2A2830'], ['#E0314B', '#F6A623']], preset: 'clean', sticker: 'sparkle', emoji: '✨', cta: 'Follow for more' },
};
const presetProps = id => ({ ...(TEXT_PRESETS.find(p => p.id === id)?.props || {}) });
const catName = id => CATEGORIES.find(c => c.id === id)?.name || 'Other';

/** A tiny three-card reel made from the words typed on Home, drawn by the real compositor. */
export function heroProject(subject, cat, brand) {
  const L = LOOK[cat] || LOOK.other;
  const p = newProject({ aspect: '9:16' });
  const D = 1.7, tr = [null, { type: 'zoomin', dur: 0.35, ease: 'inOut' }, { type: 'slideL', dur: 0.35, ease: 'inOut' }];
  p.clips = L.g.map((g, i) => newClip(null, { kind: 'card', dur: D, color: g[0], color2: g[1], tr: tr[i] || undefined }));
  const t2 = D - 0.35, t3 = 2 * D - 0.7, end = 3 * D - 0.7;
  const title = (subject || '').trim() || 'Your reel title';
  const tp = presetProps(L.preset);
  p.overlays.push(newOverlay('text', { ...tp, text: title, start: 0.05, end: t2 + 0.2, y: 0.42, w: 0.86, size: L.preset === 'script' ? 104 : L.preset === 'title' ? 132 : 92, anim: { in: 'pop', out: 'fade', inDur: 0.4 } }));
  p.overlays.push(newOverlay('emoji', { char: L.emoji, start: 0.35, end: t2 + 0.2, y: 0.6, w: 0.2, anim: { in: 'pop', out: 'fade', loop: 'float' } }));
  p.overlays.push(newOverlay('text', { ...presetProps('pill'), boxColor: '#F6A623', color: '#1F1500', text: catName(cat), start: t2 + 0.1, end: t3 + 0.2, y: 0.5, size: 64, w: 0.7, anim: { in: 'slideUp', out: 'fade' } }));
  p.overlays.push(newOverlay('sticker', { kind: L.sticker, text: L.sticker === 'pin' ? title.split(/\s+/)[0] : '', start: t2 + 0.1, end: t3 + 0.2, x: 0.5, y: 0.32, w: 0.34, anim: { in: 'pop', out: 'fade' } }));
  const cta = brand && brand.handle ? brand.handle : L.cta;
  p.overlays.push(newOverlay('text', { ...presetProps('clean'), text: cta, start: t3 + 0.1, end, y: 0.46, size: 76, w: 0.8, anim: { in: 'blur', out: 'none', inDur: 0.5 } }));
  p.overlays.push(newOverlay('sticker', { kind: 'follow', text: brand && brand.handle ? '+ Follow' : '', start: t3 + 0.35, end, x: 0.5, y: 0.6, w: 0.42, anim: { in: 'pop', out: 'none' } }));
  return { project: p, len: end };
}

function timeAgo(ts) {
  const d = Date.now() - ts, m = Math.round(d / 60000);
  if (m < 1) return 'Edited just now';
  if (m < 60) return `Edited ${m} min ago`;
  const day = new Date(ts), now = new Date();
  const hm = day.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (day.toDateString() === now.toDateString()) return `Edited today at ${hm}`;
  return `Edited ${day.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

async function openFileFlow() {
  const [f] = await pickFiles({ accept: env.isIOS ? '' : '.reelproj,.zip,application/zip', multiple: false });
  if (!f) return;
  const t = toast(`Opening "${f.name}"…`, { ms: 60000 });
  try {
    const p = await importProjectFile(f);
    t.remove();
    if (await openProject(p.id)) go('editor', { id: p.id });
  } catch (e) { t.remove(); showError({ msg: e.msg || e.message || 'Couldn\'t open that file', fix: e.fix || 'Pick a file saved with "Save project file" (.reelproj or .reelproj.zip)' }); }
}

function projectMenu(pr, refresh) {
  let s;
  const act = (label, ic, fn, kind = '') => btn(label, { icon: ic, kind: 'list ' + kind, onClick: async () => { s.close(); try { await fn(); } catch (e) { showError(e); } } });
  s = sheet(pr.name, h('div', { class: 'menu' },
    act('Open', 'edit', async () => { if (await openProject(pr.id)) go('editor', { id: pr.id }); }),
    act('Rename', 'text', async () => { const n = await askText('Rename reel', pr.name); if (n && n.trim()) { await renameProject(pr.id, n.trim()); refresh(); } }),
    act('Duplicate', 'duplicate', async () => { const c = await duplicateProject(pr.id); if (c) { toast(`Made "${c.name}"`, { type: 'ok' }); refresh(); } }),
    act('Save project file', 'save', async () => {
      const p = await storage.getProject(pr.id); if (!p) return;
      const how = await exportProjectFile(p);
      toast(how === 'shared' ? 'Project file shared' : 'Project file saved', { type: 'ok', fix: 'Open it on any device with Open project file' });
    }),
    act('Delete', 'trash', async () => {
      if (await confirmBox(`Delete "${pr.name}"?`, { ok: 'Delete', danger: true, detail: 'It is removed from this browser. Project files you saved are not affected.' })) { await deleteProject(pr.id); toast('Reel deleted', { type: 'ok' }); refresh(); }
    }, 'danger')));
}

async function renderProjects(list) {
  let items = [];
  try { items = await storage.listProjects(); } catch { empty(list, 'My projects can\'t be shown because this browser is blocking storage.'); return; }
  const refresh = () => renderProjects(list);
  list.classList.toggle('covers', items.length > 0);
  if (!items.length) { empty(list, 'Reels you make are saved here as you edit, in this browser.'); return; }
  mount(list, ...items.map(pr => h('div', { class: 'cover' },
    h('button', { type: 'button', class: 'cover-open', 'aria-label': `Open ${pr.name || 'Untitled reel'}`, onClick: async () => { if (await openProject(pr.id)) go('editor', { id: pr.id }); } },
      pr.thumb ? h('img', { class: 'cover-img', src: pr.thumb, alt: '' }) : h('span', { class: 'cover-img blank', text: (pr.name || 'R').trim().slice(0, 1).toUpperCase() }),
      h('strong', { text: pr.name || 'Untitled reel' }), h('span', { class: 'mute', text: pr.dur ? `${fmtTime(pr.dur, 0)} · ${timeAgo(pr.updated).replace(/^Edited /, '')}` : timeAgo(pr.updated) })),
    iconBtn('more', `More for ${pr.name}`, () => projectMenu(pr, refresh)))));
}

registerScreen('home', async () => {
  const guess = v => (String(v || '').trim() ? detectCategory(v) : null);
  let cat = store.ui.cat || guess(store.ui.subject), manual = !!store.ui.cat;
  const cv = h('canvas', { class: 'hero-canvas', 'aria-label': 'Live preview of your reel\'s opening', role: 'img' });
  let demo = heroProject(store.ui.subject, cat || 'other', store.brand);
  const redraw = debounce(() => { demo = heroProject(store.ui.subject, cat || 'other', store.brand); }, 120);
  const saveSubject = debounce(v => { storage.setKV('subject', v).catch(() => {}); }, 400);
  const chipsEl = h('div', { class: 'chips cats', role: 'group', 'aria-label': 'What kind of reel' });
  const paintChips = () => { for (const b of chipsEl.children) b.setAttribute('aria-pressed', String(b.dataset.id === cat)); };
  for (const c of CATEGORIES) chipsEl.appendChild(h('button', { type: 'button', class: 'cat-chip', 'data-id': c.id, 'aria-pressed': 'false', text: c.name, onClick: () => { cat = c.id; manual = true; store.ui.cat = cat; paintChips(); redraw(); } }));
  paintChips();
  const subject = h('input', { id: 'subject', type: 'text', value: store.ui.subject, placeholder: 'e.g. Manali trip with college friends', autocomplete: 'off', enterkeyhint: 'go', 'aria-labelledby': 'home-title' });
  subject.addEventListener('input', () => {
    store.ui.subject = subject.value; saveSubject(subject.value);
    if (!subject.value.trim()) { manual = false; store.ui.cat = null; }
    if (!manual) { cat = guess(subject.value); paintChips(); }
    redraw();
  });
  const showFormats = () => { store.ui.subject = subject.value.trim(); store.ui.cat = cat; go('formats'); };
  let listening = null;
  const mic = h('button', { type: 'button', class: 'mic', 'aria-label': 'Speak the subject', 'aria-pressed': 'false', title: 'Speak instead of typing', onClick: () => {
    if (listening) { listening.stop(); return; }
    const setState = st => { const on = st === 'listening'; mic.setAttribute('aria-pressed', String(on)); mic.setAttribute('aria-label', on ? 'Stop listening' : 'Speak the subject'); };
    listening = listenOnce({ onState: setState });
    listening.done.then(text => {
      if (text) { subject.value = text; subject.dispatchEvent(new Event('input', { bubbles: true })); }
      else toast('Didn\'t catch that', { type: 'warn', fix: 'Tap the mic and speak, or type instead', ms: 3000 });
    }).catch(e => showError(e)).finally(() => { listening = null; setState('idle'); });
  } }, icon('mic', 22));
  const paintMic = () => { mic.hidden = !voiceSupported(); };
  paintMic();
  const offCaps = platformEvents.on ? platformEvents.on('caps', paintMic) : () => {};
  subject.addEventListener('keydown', e => { if (e.key === 'Enter') showFormats(); });
  const tool = (ic, label, sub, fn) => h('button', { type: 'button', class: 'mini-tool', title: sub, onClick: () => Promise.resolve(fn()).catch(showError) }, icon(ic, 20), h('span', { text: label }));
  const list = h('div', { class: 'proj-list' });
  const el = h('main', { class: 'screen home', id: 'screen-home' },
    h('header', { class: 'topbar' },
      h('div', { class: 'wordmark' }, h('span', { class: 'mark', 'aria-hidden': 'true' }), 'Reel Studio'),
      iconBtn('help', 'Help', () => go('help')), iconBtn('settings', 'Settings', () => go('options'))),
    h('section', { class: 'hero' },
      h('h1', { id: 'home-title', text: 'What\'s your reel about?' }),
      h('p', { class: 'lede', text: 'Type a few words, pick one of six ready formats, add your clips. The reel is cut to the beat for you, and you can change anything after.' }),
      h('div', { class: 'hero-input' }, subject, mic),
      chipsEl,
      h('div', { class: 'hero-cta' }, btn('Show formats', { kind: 'primary big', icon: 'film', onClick: showFormats })),
      h('figure', { class: 'hero-reel' }, h('div', { class: 'phone' }, cv), h('figcaption', { text: 'Preview changes as you type' }))),
    h('section', { class: 'projects' },
      h('h2', { text: 'Recent reels' }),
      list,
      h('p', { class: 'note', text: 'Reels are saved in this browser as you edit. To continue on another phone or laptop, use Save project file from a reel\'s menu.' })),
    h('section', { class: 'starts' },
      h('h2', { text: 'More ways to start' }),
      h('div', { class: 'mini-tools' },
        tool('plus', 'Free edit', 'A blank timeline with every tool', async () => { const p = await createProject({ name: subject.value.trim() || 'Untitled reel' }); go('editor', { id: p.id }); }),
        tool('folder', 'Open project file', 'Continue a reel from another device', openFileFlow),
        tool('convert', 'MOV → MP4', 'iPhone videos to MP4, sound kept', () => go('converter')),
        tool('brand', 'Brand kit', 'Logo, colours, @handle, end card', () => go('brand')))));
  renderProjects(list);
  let stop = () => {};
  return {
    el,
    shown() {
      const r = cv.parentElement.getBoundingClientRect();
      fitCanvas(cv, r.width || 160, (r.width || 160) * 16 / 9);
      stop = playLoop(cv, demo.len, t => drawMini(demo.project, t, cv, store.brand), { still: 0.9 });
    },
    leave() { stop(); offCaps && offCaps(); if (listening) listening.stop(); },
  };
});
