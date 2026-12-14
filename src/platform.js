// Where are we running, and how do we save/share/copy here?
import { emitter } from './util.js';

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
export const env = {
  inClaude: typeof window !== 'undefined' && !!(window.claude && typeof window.claude.use === 'function'),
  isIOS: /iPad|iPhone|iPod/.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  isAndroid: /Android/i.test(ua),
  isSafari: /^((?!chrome|android|crios|fxios).)*safari/i.test(ua),
  standalone: typeof matchMedia !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true),
};
env.isMobile = env.isIOS || env.isAndroid || /Mobi/i.test(ua);
export const caps = { downloads: null, sample: null, dictation: null, ready: false };
export const platformEvents = emitter();

const fail = (code, msg, fix) => Object.assign(new Error(msg), { code, fix });

/** Starts looking up Claude capabilities without blocking boot. */
export function initPlatform() {
  if (!env.inClaude) { caps.ready = true; return Promise.resolve(caps); }
  const get = name => Promise.resolve().then(() => window.claude.use(name)).catch(() => null);
  return Promise.all(['downloads', 'sample', 'dictation'].map(async n => { caps[n] = await get(n); platformEvents.emit('caps', caps); }))
    .then(() => { caps.ready = true; platformEvents.emit('caps', caps); return caps; });
}

export function canSaveFiles() { return !env.inClaude || !!caps.downloads; }
export function canShareFiles(file) {
  try { return !env.inClaude && !!navigator.canShare && navigator.canShare({ files: [file] }); } catch { return false; }
}

/** Saves a generated file. Returns 'saved' | 'shared' | 'downloaded'. Throws {code,msg,fix}. */
export async function saveBlob(blob, filename, { preferShare = env.isMobile } = {}) {
  if (env.inClaude) {
    if (!caps.downloads) throw fail('no_save', 'Saving files is not available in this view', 'Open Reel Studio from its website link, or ask the owner to share it with you');
    try { await caps.downloads.save({ filename, data: blob }); return 'saved'; }
    catch (e) {
      const c = e && e.code;
      if (c === 'declined') throw fail('declined', 'Save was cancelled', 'Tap Save again when you are ready');
      if (c === 'host_unavailable') throw fail('host', 'This app window cannot save files', 'Open the artifact in a browser or on a computer to save it');
      if (c === 'too_large') throw fail('too_large', 'The file is too large to save here', 'Export at 720p or make the reel shorter');
      if (c === 'rate_limited') throw fail('busy', 'A save prompt is already open', 'Finish or close it, then try again');
      throw fail('save', 'Could not save the file', e?.message || 'Try again');
    }
  }
  const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
  if (preferShare && canShareFiles(file)) {
    try { await navigator.share({ files: [file], title: filename }); return 'shared'; }
    catch (e) { if (e && e.name === 'AbortError') throw fail('declined', 'Sharing was cancelled', 'Tap Save again, then choose "Save Video" or "Save to Files"'); }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}
/** Opens the share sheet (Android/iPhone) so the file can go straight to Instagram, WhatsApp, Photos… */
export async function shareBlob(blob, filename, text = '') {
  const file = new File([blob], filename, { type: blob.type });
  if (!canShareFiles(file)) throw fail('no_share', 'Sharing is not available on this device', 'Use Save instead, then upload from your gallery');
  try { await navigator.share({ files: [file], title: filename, text }); return true; }
  catch (e) { if (e && e.name === 'AbortError') return false; throw fail('share', 'Could not open sharing', e?.message || 'Use Save instead'); }
}
export async function copyText(s) {
  try { await navigator.clipboard.writeText(s); return true; } catch { /* fall through */ }
  try {
    const t = document.createElement('textarea'); t.value = s; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}
/** Opens a file picker and resolves with the chosen files (empty array if cancelled). */
export function pickFiles({ accept = '', multiple = true } = {}) {
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.style.cssText = 'position:fixed;left:-9999px';
    let done = false; const finish = f => { if (!done) { done = true; res(f); i.remove(); } };
    i.onchange = () => finish([...(i.files || [])]);
    i.addEventListener('cancel', () => finish([]));
    document.body.appendChild(i); i.click();
  });
}
export function registerServiceWorker() {
  if (env.inClaude || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol) || location.hostname === 'localhost') return;
  const link = document.createElement('link'); link.rel = 'manifest'; link.href = 'manifest.webmanifest'; document.head.appendChild(link);
  const icon = document.createElement('link'); icon.rel = 'apple-touch-icon'; icon.href = 'icon-192.png'; document.head.appendChild(icon);
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
