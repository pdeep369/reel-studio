// Voice typing for short fields: Claude's dictation inside Claude, the browser's speech recognition elsewhere.
import { caps } from '../platform.js';

const Rec = () => (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) || null;
/** Gujarati and Hindi phones get their language; everyone else Indian English. */
export function voiceLang() {
  const l = String((typeof navigator !== 'undefined' && navigator.language) || 'en-IN').toLowerCase();
  return l.startsWith('gu') ? 'gu-IN' : l.startsWith('hi') ? 'hi-IN' : 'en-IN';
}
export const voiceSupported = () => !!(caps.dictation || Rec());

const fail = (msg, fix, code) => Object.assign(new Error(msg), { msg, fix, code });
const MESSAGES = {
  'not-allowed': () => fail('The microphone isn\'t allowed here', 'Allow the microphone for this site in your browser settings, or type instead', 'not_granted'),
  'service-not-allowed': () => fail('The microphone isn\'t allowed here', 'Allow the microphone for this site in your browser settings, or type instead', 'not_granted'),
  'audio-capture': () => fail('No microphone was found', 'Plug in or turn on a microphone, or type instead', 'no_mic'),
  network: () => fail('Voice typing needs an internet connection', 'Type the words instead', 'network'),
};

/** Listens once. Returns { done: Promise<string>, stop() }; must be called straight from a tap. */
export function listenOnce({ lang = voiceLang(), onState = () => {} } = {}) {
  const d = caps.dictation;
  if (d) {
    let text = '', subs = [];
    const done = new Promise((resolve, reject) => {
      const end = () => { subs.forEach(u => { try { u(); } catch { /* ignore */ } }); subs = []; };
      subs.push(d.onFinal(({ text: t }) => { text = (text + ' ' + String(t || '')).trim(); d.stop().catch(() => {}); }));
      subs.push(d.onState(({ state }) => { onState(state === 'idle' ? 'idle' : 'listening'); if (state === 'idle') { end(); resolve(text); } }));
      d.start().catch(e => { end(); onState('idle'); if (e && ['stopped', 'dismissed'].includes(e.code)) resolve(''); else reject(e && e.code === 'not_granted' ? MESSAGES['not-allowed']() : fail('Voice typing isn\'t available right now', 'Type the words instead', 'unavailable')); });
    });
    return { done, stop: () => d.stop().catch(() => {}) };
  }
  const R = Rec();
  if (!R) return { done: Promise.reject(fail('This browser has no voice typing', 'Type the words instead', 'unsupported')), stop() {} };
  const r = new R();
  r.lang = lang; r.interimResults = false; r.continuous = false; r.maxAlternatives = 1;
  let text = '', err = null;
  const done = new Promise((resolve, reject) => {
    r.onstart = () => onState('listening');
    r.onresult = e => { for (let i = e.resultIndex || 0; i < e.results.length; i++) if (e.results[i].isFinal !== false) text = (text + ' ' + (e.results[i][0]?.transcript || '')).trim(); };
    r.onerror = e => { err = e && e.error; };
    r.onend = () => { onState('idle'); if (err && err !== 'no-speech' && err !== 'aborted') reject((MESSAGES[err] || (() => fail('Voice typing stopped', 'Try again, or type instead', err)))()); else resolve(text); };
    try { onState('listening'); r.start(); } catch (e) { onState('idle'); reject(fail('Voice typing couldn\'t start', 'Try again, or type instead', 'start')); }
  });
  return { done, stop: () => { try { r.stop(); } catch { /* already stopped */ } } };
}
