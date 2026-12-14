// Screens: MOV → MP4 converter, Brand kit, Settings (AI + storage + install), Help.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { btn, iconBtn, toast, showError, confirmBox, field, input, toggle, segmented, select, colorField, slider } from './widgets.js';
import { store, back, registerScreen, saveBrand, importMedia } from './app.js';
import { fitCanvas, drawMini } from './mini.js';
import * as storage from '../storage.js';
import * as media from '../media.js';
import { convertToMp4 } from '../converter.js';
import { env, pickFiles, saveBlob, shareBlob, canShareFiles, platformEvents } from '../platform.js';
import { PROVIDERS, DEFAULT_MODELS, getAiSettings, setAiSettings, activeRoute, askAI } from '../ai.js';
import { FONTS, customFonts, TEXT_PRESETS } from '../text.js';
import { newProject, newClip, newOverlay } from '../model.js';
import { HELP } from '../help.js';
import { fmtBytes, clone } from '../util.js';

/** Standard page: Back button + title, scrolling body. */
export function page(name, title, ...body) {
  return h('main', { class: 'screen page', id: 'screen-' + name },
    h('header', { class: 'pagebar' }, btn('Back', { icon: 'back', kind: 'ghost', onClick: back }), h('h1', { text: title })),
    h('div', { class: 'page-body' }, ...body));
}
const section = (title, ...kids) => h('section', { class: 'card-sec' }, h('h2', { text: title }), ...kids);

// ---------------- MOV → MP4 ----------------
registerScreen('converter', () => {
  let mode = 'compatible', jobs = [], running = null;
  const list = h('div', { class: 'jobs' });
  const go1 = btn('Convert', { kind: 'primary', icon: 'convert', onClick: () => run() });
  const pick = async () => {
    const files = await pickFiles({ accept: 'video/*,.mov,.MOV,.mp4,.m4v,.webm,.mkv', multiple: true });
    for (const f of files) jobs.push({ file: f, state: 'ready', p: 0, out: null, err: null });
    paint();
  };
  function row(j) {
    const bar = h('div', { class: 'bar-fill', style: { width: Math.round(j.p * 100) + '%' } });
    const status = j.state === 'done' ? (j.out.copied ? 'Done, picture copied without quality loss' : 'Done') : j.state === 'working' ? `Converting… ${Math.round(j.p * 100)}%` : j.state === 'error' ? j.err : `${fmtBytes(j.file.size)}, ready`;
    const acts = j.state === 'done' ? [
      btn('Save', { icon: 'save', small: true, kind: 'primary', onClick: () => saveOut(j) }),
      !env.inClaude && canShareFiles(new File([j.out.blob], j.out.name, { type: 'video/mp4' })) ? btn('Share', { icon: 'share', small: true, onClick: () => shareBlob(j.out.blob, j.out.name).catch(showError) }) : null,
    ] : j.state === 'ready' || j.state === 'error' ? [iconBtn('close', `Remove ${j.file.name}`, () => { jobs = jobs.filter(x => x !== j); paint(); })] : [];
    return h('div', { class: 'job ' + j.state },
      h('div', { class: 'job-top' }, icon('video', 20), h('strong', { text: j.file.name }), ...acts),
      j.state === 'working' ? h('div', { class: 'progress' }, bar) : null,
      h('p', { class: j.state === 'error' ? 'err' : 'mute', text: status }),
      j.out && j.out.warning ? h('p', { class: 'mute small', text: j.out.warning }) : null);
  }
  function paint() {
    if (!jobs.length) mount(list, h('div', { class: 'empty' }, h('p', { text: 'No videos chosen yet.' }), btn('Choose videos', { icon: 'plus', kind: 'primary', onClick: pick })));
    else mount(list, ...jobs.map(row), running ? null : h('div', { class: 'row' }, btn('Add more videos', { icon: 'plus', onClick: pick }), go1));
    go1.disabled = !!running || !jobs.some(j => j.state === 'ready');
  }
  async function saveOut(j) {
    try { const how = await saveBlob(j.out.blob, j.out.name); toast(how === 'shared' ? 'MP4 shared' : 'MP4 saved', { type: 'ok' }); }
    catch (e) { showError(e); }
  }
  async function run() {
    const ctrl = new AbortController(); running = ctrl; paint();
    for (const j of jobs.filter(x => x.state === 'ready')) {
      if (ctrl.signal.aborted) break;
      j.state = 'working'; j.p = 0; paint();
      try {
        j.out = await convertToMp4(j.file, { mode, signal: ctrl.signal, onProgress: p => { j.p = p; const bar = list.querySelector('.job.working .bar-fill'); if (bar) bar.style.width = Math.round(p * 100) + '%'; const t = list.querySelector('.job.working p'); if (t) t.textContent = `Converting… ${Math.round(p * 100)}%`; } });
        j.state = 'done';
      } catch (e) {
        if (e.code === 'cancelled') { j.state = 'ready'; break; }
        j.state = 'error'; j.err = (e.msg || e.message) + (e.fix ? '. ' + e.fix : '');
        toast(e.msg || e.message || 'Conversion failed', { type: 'error', fix: e.fix || 'Try the other mode' });
      }
      paint();
    }
    running = null; paint();
    const done = jobs.filter(j => j.state === 'done').length;
    if (done) toast(`${done} video${done > 1 ? 's' : ''} converted`, { type: 'ok', fix: 'Tap Save next to each one' });
  }
  paint();
  const el = page('converter', 'MOV → MP4',
    h('p', { class: 'lede', text: 'Turn iPhone .MOV videos (and WebM or MKV) into MP4 files that play everywhere. The sound is always kept.' }),
    section('How to convert', segmented([{ id: 'compatible', name: 'Compatible' }, { id: 'fast', name: 'Fast' }], mode, v => { mode = v; }, { label: 'Conversion mode' }),
      h('p', { class: 'mute small', text: 'Compatible makes H.264 + AAC for every phone, PC and Instagram (copies the picture if it already is H.264). Fast keeps the original picture and only re-wraps it, so HEVC stays HEVC.' })),
    section('Videos', list));
  return { el, leave: async () => { if (running) { if (!(await confirmBox('Stop converting?', { ok: 'Stop', danger: true }))) return false; running.abort(); } } };
});

// ---------------- Brand kit ----------------
function endCardDemo(b) {
  const p = newProject({ aspect: '9:16' });
  const c1 = b.colors[0] || '#F6A623', c2 = b.colors[1] || '#1E1C24';
  p.clips = [newClip(null, { kind: 'card', dur: 3, color: c2, color2: b.endStyle === 'solid' ? null : c1 })];
  const T = (txt, preset, y, size, font, extra = {}) => newOverlay('text', { ...(TEXT_PRESETS.find(x => x.id === preset)?.props || {}), text: txt, y, size, font: font || (TEXT_PRESETS.find(x => x.id === preset)?.props.font), start: 0, end: 3, anim: { in: 'none', out: 'none' }, ...extra });
  if (b.logo) p.overlays.push(newOverlay('image', { media: b.logo, start: 0, end: 3, x: 0.5, y: 0.36, w: 0.34, anim: { in: 'none', out: 'none' } }));
  p.overlays.push(T(b.name || 'Your name', 'title', 0.5, 92, b.fontHead));
  p.overlays.push(T(b.handle || '@yourhandle', 'clean', 0.58, 52, b.fontBody));
  if (b.cta) p.overlays.push(T(b.cta, 'pill', 0.67, 50, null, { boxColor: c1 }));
  p.meta.useBrand = true;
  return p;
}
registerScreen('brand', async () => {
  let b = clone(store.brand), dirty = false;
  const cv = h('canvas', { class: 'brand-canvas', role: 'img', 'aria-label': 'End card preview' });
  let raf = 0;
  const paintPreview = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (!cv.isConnected) return; const w = cv.clientWidth || 160; fitCanvas(cv, w, w * 16 / 9); drawMini(endCardDemo(b), 1.2, cv, b); }); };
  const change = fn => { fn(); dirty = true; paintPreview(); };
  const fontOpts = [{ group: 'English', items: FONTS.filter(f => f.tag === 'English').map(f => ({ id: f.name, name: f.name })) }, { group: 'Hindi', items: FONTS.filter(f => f.tag === 'Hindi').map(f => ({ id: f.name, name: f.name })) }, { group: 'Gujarati', items: FONTS.filter(f => f.tag === 'Gujarati').map(f => ({ id: f.name, name: f.name })) }, ...(customFonts.length ? [{ group: 'My fonts', items: customFonts.map(f => ({ id: f.name, name: f.name })) }] : [])];
  const logoBox = h('div', { class: 'logo-box' });
  const paintLogo = () => {
    const it = b.logo ? media.getItem(b.logo) : null;
    mount(logoBox, it ? h('img', { src: it.url, alt: 'Your logo' }) : h('span', { class: 'mute', text: 'No logo yet' }),
      btn(it ? 'Change logo' : 'Choose logo', { icon: 'image', onClick: async () => {
        const files = await pickFiles({ accept: 'image/png,image/jpeg,image/webp,image/svg+xml', multiple: false });
        if (!files.length) return;
        const [item] = await importMedia(files);
        if (!item) return;
        if (item.type !== 'image') { toast('The logo must be a picture', { type: 'warn', fix: 'Pick a PNG (best with a transparent background) or JPG' }); return; }
        await media.imageBitmap(item.id).catch(() => null);
        change(() => { b.logo = item.id; }); paintLogo();
      } }),
      it ? btn('Remove', { kind: 'ghost', onClick: () => { change(() => { b.logo = null; }); paintLogo(); } }) : null);
  };
  if (b.logo) await media.imageBitmap(b.logo).catch(() => null);
  paintLogo();
  const save = async () => {
    try { await saveBrand(b); dirty = false; toast('Brand kit saved', { type: 'ok', fix: 'New reels and the end card will use it' }); }
    catch (e) { showError(e, 'Couldn\'t save the brand kit'); }
  };
  const txt = (label, key, ph, id) => field(label, input(b[key], { id, ph, onInput: v => change(() => { b[key] = v; }) }));
  const el = page('brand', 'Brand kit',
    h('p', { class: 'lede', text: 'Your look for every reel: the end card, the watermark, the brand frame and the Follow sticker.' }),
    h('div', { class: 'brand-grid' },
      h('div', { class: 'brand-form' },
        section('Name and contact',
          txt('Name or organisation', 'name', 'Enercomp Solutions', 'brand-name'),
          txt('@handle', 'handle', '@yourhandle', 'brand-handle'),
          txt('Call to action', 'cta', 'Follow for more', 'brand-cta'),
          txt('Contact (phone, website or email)', 'contact', 'www.example.com', 'brand-contact')),
        section('Logo', logoBox, h('p', { class: 'mute small', text: 'A PNG with a transparent background looks best.' })),
        section('Colours', h('div', { class: 'row wrap' },
          colorField('Main', b.colors[0], v => change(() => { b.colors[0] = v; })),
          colorField('Dark', b.colors[1], v => change(() => { b.colors[1] = v; })),
          colorField('Light', b.colors[2], v => change(() => { b.colors[2] = v; })))),
        section('Fonts',
          field('Headings', select(fontOpts, b.fontHead, v => change(() => { b.fontHead = v; }), { label: 'Heading font' })),
          field('Text', select(fontOpts, b.fontBody, v => change(() => { b.fontBody = v; }), { label: 'Text font' }))),
        section('Watermark',
          toggle('Show my logo on every reel', b.watermark.on, v => change(() => { b.watermark.on = v; })),
          field('Corner', segmented([{ id: 'tl', name: 'Top left' }, { id: 'tr', name: 'Top right' }, { id: 'bl', name: 'Bottom left' }, { id: 'br', name: 'Bottom right' }], b.watermark.corner, v => change(() => { b.watermark.corner = v; }), { label: 'Watermark corner' })),
          slider('Opacity', Math.round((b.watermark.opacity ?? 0.85) * 100), { min: 10, max: 100, def: 85, fmt: v => v + '%', onInput: v => change(() => { b.watermark.opacity = v / 100; }) }),
          slider('Size', Math.round((b.watermark.size ?? 0.16) * 100), { min: 6, max: 30, def: 16, fmt: v => v + '%', onInput: v => change(() => { b.watermark.size = v / 100; }) })),
        section('End card',
          toggle('Add an end card to new reels', b.endCard !== false, v => change(() => { b.endCard = v; })),
          field('Background', segmented([{ id: 'gradient', name: 'Gradient' }, { id: 'solid', name: 'Solid' }], b.endStyle || 'gradient', v => change(() => { b.endStyle = v; }), { label: 'End card background' })))),
      h('aside', { class: 'brand-preview' }, h('div', { class: 'phone' }, cv), h('p', { class: 'mute small', text: 'End card preview' }))),
    h('div', { class: 'sticky-actions' }, btn('Save brand kit', { kind: 'primary', icon: 'check', onClick: save })));
  return {
    el, shown: paintPreview,
    leave: async () => { if (dirty && await confirmBox('Save your brand kit changes?', { ok: 'Save', cancel: 'Discard' })) await save(); },
  };
});

// ---------------- Settings ----------------
const ROUTE_NAME = { claude: 'Claude (inside Claude)', anthropic: 'your Claude API key', openai: 'your OpenAI API key', gemini: 'your Gemini API key', paste: 'copy and paste with any AI chat' };
registerScreen('settings', async () => {
  const s = clone(getAiSettings());
  const routeLine = h('p', { class: 'route' });
  const paintRoute = () => { routeLine.textContent = 'AI requests go to: ' + ROUTE_NAME[activeRoute()] + '.'; };
  paintRoute();
  const offCaps = platformEvents.on('caps', paintRoute);
  const keyField = (label, k, ph) => {
    const i = input(s.keys[k], { type: 'password', ph, id: 'key-' + k, onInput: v => { s.keys[k] = v.trim(); } });
    const show = iconBtn('eye', `Show ${label}`, () => { i.type = i.type === 'password' ? 'text' : 'password'; });
    return field(label, h('div', { class: 'row tight' }, i, show));
  };
  const model = (label, k) => field(label, input(s.models[k], { ph: DEFAULT_MODELS[k], onInput: v => { s.models[k] = v.trim() || DEFAULT_MODELS[k]; } }));
  const saveAi = async () => {
    setAiSettings(s); paintRoute();
    try { await storage.setKV('ai', getAiSettings()); toast('AI settings saved', { type: 'ok' }); } catch (e) { showError(e, 'Couldn\'t save AI settings'); }
  };
  const testAi = async () => {
    setAiSettings(s); paintRoute();
    if (activeRoute() === 'paste') { toast('No AI is connected, so copy and paste will be used', { type: 'warn', fix: 'Add an API key above, or open Reel Studio inside Claude' }); return; }
    const t = toast('Asking the AI…', { ms: 30000 });
    try { const a = await askAI('Reply with exactly: Reel Studio is connected.', { maxTokens: 30 }); t.remove(); toast('AI answered: ' + String(a).trim().slice(0, 80), { type: 'ok' }); }
    catch (e) { t.remove(); showError(e, 'The AI test failed'); }
  };
  const usage = h('p', { class: 'mute' });
  const paintUsage = async () => { const e = await storage.estimate(); usage.textContent = e.quota ? `Using ${fmtBytes(e.usage)} of about ${fmtBytes(e.quota)} available to this browser.` : 'This browser doesn\'t report how much space is left.'; };
  paintUsage();
  const install = env.inClaude ? 'To install Reel Studio on a phone, open its website link (not the Claude view), then add it to the Home Screen.'
    : env.isIOS ? 'In Safari, tap Share, then Add to Home Screen. Reel Studio then opens like an app.'
    : env.isAndroid ? 'In Chrome, tap ⋮, then Install app (or Add to Home screen).'
    : 'In Chrome or Edge, use the install icon in the address bar, or ⋮ → Install Reel Studio.';
  const el = page('settings', 'Settings',
    section('AI helpers (optional)',
      h('p', { class: 'mute', text: 'Everything works without AI. With it, Reel Studio ranks formats for your subject, writes text and hashtags, makes captions from speech and translates them.' }),
      routeLine,
      field('Use', select(PROVIDERS, s.provider, v => { s.provider = v; }, { label: 'AI provider', id: 'ai-provider' })),
      keyField('Claude API key', 'anthropic', 'sk-ant-…'), keyField('OpenAI API key', 'openai', 'sk-…'), keyField('Gemini API key', 'gemini', 'AIza…'),
      h('details', { class: 'more' }, h('summary', { text: 'Model names' }),
        model('Claude model', 'anthropic'), model('OpenAI model', 'openai'), model('Gemini model', 'gemini'), model('OpenAI speech-to-text model', 'openaiStt'), model('OpenAI voice model', 'openaiTts')),
      h('p', { class: 'mute small', text: 'Keys are kept only in this browser on this device and are sent only to that company. Don\'t save keys on a shared computer.' }),
      h('div', { class: 'row' }, btn('Save AI settings', { kind: 'primary', icon: 'check', onClick: saveAi }), btn('Test', { icon: 'magic', onClick: testAi }))),
    section('Storage', usage,
      h('div', { class: 'row wrap' },
        btn('Keep my reels safe', { icon: 'save', onClick: async () => { const ok = await storage.persist(); toast(ok ? 'The browser will keep your reels' : 'The browser didn\'t agree to keep them', { type: ok ? 'ok' : 'warn', fix: ok ? '' : 'Save project files of reels you care about' }); } }),
        btn('Delete all reels', { icon: 'trash', kind: 'danger', onClick: async () => {
          if (!(await confirmBox('Delete every reel in this browser?', { ok: 'Delete all', danger: true, detail: 'Your brand kit and settings stay. Project files you saved are not affected.' }))) return;
          for (const p of await storage.listProjects()) await storage.deleteProject(p.id);
          if (store.project) store.project = null;
          toast('All reels deleted', { type: 'ok' }); paintUsage();
        } }))),
    section('Install on your phone or computer', h('p', { class: 'mute', text: install }),
      store.ui.installPrompt ? btn('Install Reel Studio', { icon: 'install', kind: 'primary', onClick: async () => { const ev = store.ui.installPrompt; store.ui.installPrompt = null; try { ev.prompt(); const r = await ev.userChoice; toast(r && r.outcome === 'accepted' ? 'Reel Studio installed' : 'Install cancelled', { type: r && r.outcome === 'accepted' ? 'ok' : 'info' }); } catch { toast('Install isn\'t available here', { type: 'warn', fix: install }); } } }) : null),
    section('About', h('p', { class: 'mute', text: 'Reel Studio 1.0, December 2026. Runs entirely in your browser: your videos stay on this device unless you use an AI key.' })));
  return { el, leave: () => { offCaps(); } };
});

// ---------------- Help ----------------
function renderBody(items) {
  return items.map(b => {
    if (typeof b === 'string') return h('p', { text: b });
    if (b.list) return h('ul', {}, b.list.map(x => h('li', { text: x })));
    if (b.steps) return h('ol', {}, b.steps.map(x => h('li', { text: x })));
    if (b.tip) return h('p', { class: 'tip' }, icon('info', 18), h('span', { text: b.tip }));
    if (b.table) return h('div', { class: 'table-wrap' }, h('table', {}, b.head ? h('thead', {}, h('tr', {}, b.head.map(x => h('th', { text: x })))) : null, h('tbody', {}, b.table.map(r => h('tr', {}, r.map(x => h('td', { text: x })))))));
    return null;
  });
}
registerScreen('help', () => {
  const secs = HELP.map(s => h('section', { class: 'help-sec', id: 'help-' + s.id, 'data-text': JSON.stringify(s).toLowerCase() }, h('h2', { text: s.title }), ...renderBody(s.body)));
  const toc = h('nav', { class: 'toc', 'aria-label': 'Manual sections' }, HELP.map(s => h('a', { href: '#help', 'data-id': s.id, text: s.title, onClick: e => { e.preventDefault(); document.getElementById('help-' + s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } })));
  const none = h('p', { class: 'mute', hidden: true, text: 'Nothing in the manual matches that. Try another word.' });
  const search = input('', { ph: 'Search the manual', id: 'help-search', onInput: v => {
    const q = v.trim().toLowerCase(); let n = 0;
    for (const el of secs) { const hit = !q || el.dataset.text.includes(q); el.hidden = !hit; if (hit) n++; }
    none.hidden = n > 0;
  } });
  const el = page('help', 'Help and manual', h('div', { class: 'help' }, h('div', { class: 'help-side' }, search, toc), h('div', { class: 'help-main' }, none, ...secs)));
  return { el };
});
