// Export: a check first, then preset / quality / frame rate, progress with cancel, and the result with save, share, cover and caption.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { btn, toast, showError, sheet, segmented, field, textarea, numField } from './widgets.js';
import { store, edit, fileBase } from './app.js';
import { setExportHandler } from './editor.js';
import { exportReel, exportCover, pickEngine } from '../exporter.js';
import { checkProject } from '../issues.js';
import * as M from '../model.js';
import * as media from '../media.js';
import { saveBlob, shareBlob, canShareFiles, copyText, env } from '../platform.js';
import { clone, fmtBytes, fmtTime } from '../util.js';

const PRESETS = [
  { id: 'ig', name: 'Instagram Reel', aspect: '9:16' }, { id: 'yt', name: 'YouTube Short', aspect: '9:16' },
  { id: 'post', name: 'Instagram post', aspect: '4:5' }, { id: 'sq', name: 'Square', aspect: '1:1' }, { id: 'wide', name: 'YouTube 16:9', aspect: '16:9' },
];
function sizeFor(aspect, q) {
  const [w, hh] = M.ASPECTS[aspect] || M.ASPECTS['9:16'];
  if (q === 1080) return [w, hh];
  const k = 720 / Math.min(w, hh);
  return [Math.round(w * k / 2) * 2, Math.round(hh * k / 2) * 2];
}
/** The project laid out for another frame shape (clips fill the new frame, items keep their relative places). */
function shaped(project, aspect) {
  if (aspect === project.aspect) return project;
  const p = clone(project), [w, hh] = M.ASPECTS[aspect];
  p.aspect = aspect; p.w = w; p.h = hh;
  return p;
}
let last = { preset: null, q: 1080, fps: 30, engine: 'auto' };

export function openExport(ed) {
  const project = store.project;
  if (!project) return;
  ed && ed.pause && ed.pause();
  if (!project.clips.length && !project.overlays.length) { toast('Your reel is empty', { type: 'warn', fix: 'Add videos or photos first' }); return; }
  let ctrl = null, url = null, lock = null, result = null;
  const opts = { preset: last.preset || (PRESETS.find(x => x.aspect === project.aspect) || PRESETS[0]).id, q: last.q, fps: last.fps, engine: last.engine };
  const body = h('div', { class: 'export' });
  const s = sheet('Export', body, { id: 'export-sheet', wide: true, onClose: () => { if (ctrl) ctrl.abort(); if (url) URL.revokeObjectURL(url); releaseLock(); } });
  const releaseLock = () => { try { lock && lock.release(); } catch { /* ignore */ } lock = null; };
  const issues = checkProject(project, { items: media.registry }).filter(i => i.level !== 'info');
  if (issues.length) showIssues(); else showOptions();

  function showIssues() {
    mount(body, h('div', { class: 'dialog', id: 'export-issues' },
      h('p', { text: `Check ${issues.length === 1 ? 'this' : 'these'} before exporting:` }),
      h('ul', { class: 'issue-list' }, issues.map(i => h('li', { class: 'issue ' + i.level }, icon('warn', 18), h('div', {}, h('strong', { text: i.msg }), h('span', { class: 'mute', text: i.fix }))))),
      h('div', { class: 'row end' }, btn('Fix them', { kind: 'ghost', onClick: () => { s.close(); document.getElementById('issues-btn')?.click(); } }), btn('Export anyway', { kind: 'primary', onClick: showOptions }))));
  }
  function showOptions() {
    const info = h('p', { class: 'mute small' });
    const paintInfo = () => { const pr = PRESETS.find(x => x.id === opts.preset), [w, hh] = sizeFor(pr.aspect, opts.q); info.textContent = `MP4 (H.264 video, AAC sound), ${w} × ${hh}, ${opts.fps} fps, ${fmtTime(M.duration(project), 1)} long.${pr.aspect !== project.aspect ? ` The reel is ${project.aspect}; it will be fitted to ${pr.aspect}.` : ''}`; };
    paintInfo();
    mount(body, h('div', { class: 'dialog' },
      field('Where it\'s going', segmented(PRESETS.map(x => ({ id: x.id, name: x.name })), opts.preset, v => { opts.preset = v; paintInfo(); }, { label: 'Preset' })),
      h('div', { class: 'grid2' },
        field('Quality', segmented([{ id: '1080', name: '1080p' }, { id: '720', name: '720p (smaller, faster)' }], String(opts.q), v => { opts.q = +v; paintInfo(); }, { label: 'Quality' })),
        field('Frame rate', segmented([{ id: '30', name: '30 fps' }, { id: '60', name: '60 fps' }], String(opts.fps), v => { opts.fps = +v; paintInfo(); }, { label: 'Frame rate' }))),
      h('details', { class: 'more' }, h('summary', { text: 'If export fails' }),
        field('How to make the video', segmented([{ id: 'auto', name: 'Automatic' }, { id: 'recorder', name: 'Record while playing' }], opts.engine, v => { opts.engine = v; }, { label: 'Export method' })),
        h('p', { class: 'hint', text: 'Record while playing works on more browsers but takes as long as the reel, and the tab must stay open in front.' })),
      info,
      h('div', { class: 'row end' }, btn('Export video', { kind: 'primary big', icon: 'export', onClick: () => run().catch(showError) }))));
  }
  async function run() {
    last = { ...opts };
    const pr = PRESETS.find(x => x.id === opts.preset), [w, hh] = sizeFor(pr.aspect, opts.q), proj = shaped(project, pr.aspect);
    const bar = h('div', { class: 'bar-fill' }), pct = h('span', { class: 'pct', text: '0%' }), stage = h('p', { class: 'mute', text: 'Getting ready…' });
    ctrl = new AbortController();
    const engine = opts.engine === 'auto' ? await pickEngine({ width: w, height: hh, fps: opts.fps }) : opts.engine;
    mount(body, h('div', { class: 'dialog', id: 'export-progress' },
      h('p', { class: 'export-title', text: `Making your ${pr.name.toLowerCase()} (${w} × ${hh})` }),
      h('div', { class: 'progress big' }, bar), h('div', { class: 'row between' }, stage, pct),
      engine === 'recorder' ? h('p', { class: 'tip' }, icon('info', 18), h('span', { text: 'This browser records the reel while it plays. Keep this tab open and in front until it finishes.' })) : h('p', { class: 'hint', text: 'You can keep editing other reels later; leave this open until it finishes.' }),
      h('div', { class: 'row end' }, btn('Cancel', { kind: 'ghost', onClick: () => ctrl && ctrl.abort() }))));
    try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; }
    const t0 = performance.now();
    try {
      result = await exportReel(proj, { width: w, height: hh, fps: opts.fps, engine, signal: ctrl.signal, brand: proj.meta?.useBrand !== false ? store.brand : null,
        onProgress: p => { const v = Math.round(Math.max(0, Math.min(1, p)) * 100); bar.style.width = v + '%'; pct.textContent = v + '%'; stage.textContent = p < 0.08 ? 'Preparing the sound…' : p < 0.99 ? 'Making the video…' : 'Finishing…'; } });
      ctrl = null; releaseLock();
      result.seconds = (performance.now() - t0) / 1000;
      result.name = `${fileBase(project.name)}${pr.aspect !== '9:16' ? ' ' + pr.aspect.replace(':', 'x') : ''}.${result.ext}`;
      result.proj = proj;
      showResult();
    } catch (e) {
      ctrl = null; releaseLock();
      if (e.code === 'cancelled') { toast('Export cancelled', { fix: 'Nothing was saved. Export again when ready' }); showOptions(); return; }
      mount(body, h('div', { class: 'dialog', id: 'export-error' },
        h('p', { class: 'err', text: e.msg || e.message || 'Export failed' }), h('p', { class: 'mute', text: e.fix || 'Try 720p, or choose Record while playing under "If export fails"' }),
        h('div', { class: 'row end' }, btn('Back to options', { kind: 'ghost', onClick: showOptions }), btn('Try again', { kind: 'primary', onClick: () => run().catch(showError) }))));
      showError(e, 'Export failed');
    }
  }
  function showResult() {
    const r = result;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(r.blob);
    const file = new File([r.blob], r.name, { type: r.mime });
    const canShare = !env.inClaude && canShareFiles(file);
    const m = project.meta || {};
    const capText = m.captionText ?? [m.caption || project.name, (m.hashtags || []).join(' ')].filter(Boolean).join('\n\n');
    const cap = textarea(capText, { id: 'export-caption', rows: 4, onChange: v => edit(p => { p.meta = { ...p.meta, captionText: v }; }, { tl: false }) });
    let coverT = Math.min(Math.max(0.5, store.project ? 0.5 : 0), M.duration(r.proj));
    const save = async () => {
      try { const how = await saveBlob(r.blob, r.name); toast(how === 'shared' ? 'Video shared' : how === 'saved' ? 'Video saved' : 'Video downloaded', { type: 'ok', fix: env.isIOS && how === 'downloaded' ? 'Find it in Files → Downloads, then Save to Photos' : 'Upload it from your gallery or files' }); }
      catch (e) { showError(e, 'Couldn\'t save the video'); }
    };
    mount(body, h('div', { class: 'export-result', id: 'export-result' },
      h('div', { class: 'result-video' }, h('video', { src: url, controls: true, playsinline: true, preload: 'metadata', 'aria-label': 'Your exported reel' })),
      h('div', { class: 'result-side' },
        h('p', { class: 'export-title', text: 'Your reel is ready' }),
        h('p', { class: 'mute small', text: `${r.name}, ${fmtBytes(r.blob.size)}, made in ${Math.round(r.seconds)} s.` }),
        ...(r.warnings || []).map(w => h('p', { class: 'tip' }, icon('info', 18), h('span', { text: w }))),
        h('div', { class: 'row wrap' }, btn('Save video', { kind: 'primary', icon: 'save', onClick: save }), canShare ? btn('Share', { icon: 'share', onClick: () => shareBlob(r.blob, r.name, cap.value).catch(showError) }) : null),
        h('h3', { class: 'panel-h', text: 'Cover picture' }),
        h('div', { class: 'row tight' }, numField('Frame at', coverT, { time: true, min: 0, max: M.duration(r.proj), step: 0.1, nudges: [[-0.5, '−0.5s'], [0.5, '+0.5s']], onChange: v => { coverT = v; } }),
          btn('Save cover', { icon: 'image', onClick: async () => {
            try { const jpg = await exportCover(r.proj, coverT, Math.min(1080, r.proj.w), r.proj.meta?.useBrand !== false ? store.brand : null); await saveBlob(jpg, r.name.replace(/\.[^.]+$/, '') + '-cover.jpg', { preferShare: false }); toast('Cover saved', { type: 'ok', fix: 'Pick it as the cover when you post' }); }
            catch (e) { showError(e, 'Couldn\'t save the cover'); }
          } })),
        h('h3', { class: 'panel-h', text: 'Caption and hashtags' }), cap,
        h('div', { class: 'row wrap' }, btn('Copy caption', { icon: 'copy', onClick: async () => { const ok = await copyText(cap.value); toast(ok ? 'Caption copied' : 'Couldn\'t copy', { type: ok ? 'ok' : 'warn', fix: ok ? 'Paste it when you post' : 'Select the text and copy it by hand' }); } })),
        h('div', { class: 'row end' }, btn('Export again', { kind: 'ghost', onClick: showOptions }), btn('Done', { onClick: () => s.close() })))));
  }
}
setExportHandler(openExport);
