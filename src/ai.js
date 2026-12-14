// Optional AI: Claude (inside Claude), your own API key (Anthropic / OpenAI / Gemini), or copy-paste with any free AI chat.
import { caps } from './platform.js';

export const DEFAULT_MODELS = { anthropic: 'claude-haiku-5-5', openai: 'gpt-5.4-mini', gemini: 'gemini-flash-latest', openaiStt: 'whisper-1', openaiTts: 'gpt-4o-mini-tts' };
export const PROVIDERS = [
  { id: 'auto', name: 'Automatic' }, { id: 'claude', name: 'Claude (when opened inside Claude)' },
  { id: 'anthropic', name: 'Claude API key' }, { id: 'openai', name: 'OpenAI API key' }, { id: 'gemini', name: 'Gemini API key' }, { id: 'paste', name: 'Copy & paste with any AI chat (free)' },
];
let settings = { provider: 'auto', keys: { anthropic: '', openai: '', gemini: '' }, models: { ...DEFAULT_MODELS } };
export const getAiSettings = () => settings;
export function setAiSettings(s) { settings = { provider: s?.provider || 'auto', keys: { anthropic: '', openai: '', gemini: '', ...(s?.keys || {}) }, models: { ...DEFAULT_MODELS, ...(s?.models || {}) } }; }

const fail = (code, msg, fix, extra = {}) => Object.assign(new Error(msg), { code, msg, fix, ...extra });

export function routeFor(s, c) {
  const k = s.keys || {};
  if (s.provider === 'claude') return c.sample ? 'claude' : 'paste';
  if (['anthropic', 'openai', 'gemini'].includes(s.provider)) return k[s.provider] ? s.provider : 'paste';
  if (s.provider === 'paste') return 'paste';
  if (c.sample) return 'claude';
  for (const p of ['anthropic', 'openai', 'gemini']) if (k[p]) return p;
  return 'paste';
}
export const activeRoute = () => routeFor(settings, caps);
export const canTranscribe = () => !!(settings.keys.openai || settings.keys.gemini);
export const canSpeak = () => !!settings.keys.openai;

export function extractJson(text) {
  const s = String(text || '').replace(/```(?:json)?/gi, '');
  const starts = [s.indexOf('{'), s.indexOf('[')].filter(i => i >= 0).sort((a, b) => a - b);
  for (const st of starts) {
    const open = s[st], close = open === '{' ? '}' : ']';
    for (let end = s.lastIndexOf(close); end > st; end = s.lastIndexOf(close, end - 1)) {
      try { return JSON.parse(s.slice(st, end + 1)); } catch { /* try shorter */ }
    }
  }
  throw fail('parse', "Couldn't read the AI answer", 'Paste the whole answer, including the { … } part');
}

const SYS = 'You are a short-video creative director for Instagram Reels and YouTube Shorts. Be concise, punchy and natural. Never use hate, profanity or claims you cannot know.';
export function ideasPrompt(subject, cat, formats) {
  const list = formats.map(f => `- ${f.id}: "${f.name}" — ${f.why} Text fields: ${f.fields.map(x => `${x.key} (${x.label}, e.g. "${x.ph}")`).join(', ') || 'none'}`).join('\n');
  return `Reel subject: "${subject}"\nCategory: ${cat}\n\nReel formats available:\n${list}\n\nTasks:\n1. Rank all ${formats.length} formats from best to worst fit for this subject.\n2. For every format, fill each text field with short on-screen text (max 6 words each; comma lists stay lists). Use the same language and script as the subject (English, Hindi or Gujarati).\n3. Write one Instagram caption (max 150 characters, 1–2 emoji, a question or call to action).\n4. Give 8–12 hashtags mixing broad and niche tags, including place or event words from the subject.\n5. For each format, one short line on why it suits this subject.\n\nAnswer ONLY with JSON in exactly this shape:\n{"order":["format_id", ...],"fields":{"format_id":{"field_key":"text"}},"caption":"...","hashtags":["#tag", ...],"hooks":{"format_id":"why"}}`;
}
export function parseIdeas(text, formats) {
  const j = typeof text === 'string' ? extractJson(text) : text;
  const ids = formats.map(f => f.id);
  const order = [...new Set((j.order || []).filter(id => ids.includes(id))), ...ids].filter((v, i, a) => a.indexOf(v) === i).slice(0, Math.max(6, ids.length));
  const fields = {};
  for (const f of formats) {
    const src = j.fields?.[f.id]; if (!src || typeof src !== 'object') continue;
    const keep = {}; for (const x of f.fields) if (typeof src[x.key] === 'string' && src[x.key].trim()) keep[x.key] = src[x.key].trim().slice(0, 120);
    if (Object.keys(keep).length) fields[f.id] = keep;
  }
  const hashtags = (Array.isArray(j.hashtags) ? j.hashtags : []).map(h => String(h).trim()).filter(Boolean).map(h => (h.startsWith('#') ? h : '#' + h).replace(/\s+/g, '')).slice(0, 15);
  const hooks = {}; for (const id of ids) if (typeof j.hooks?.[id] === 'string') hooks[id] = j.hooks[id].slice(0, 140);
  return { order: order.slice(0, 6), fields, caption: typeof j.caption === 'string' ? j.caption.slice(0, 300) : '', hashtags, hooks };
}

async function call(url, init, signal) {
  let r;
  try { r = await fetch(url, { ...init, signal }); }
  catch (e) { if (signal?.aborted) throw fail('cancelled', 'Cancelled', ''); throw fail('network', "Couldn't reach the AI service", "Check your internet. Inside the Claude app, use the Claude option or Copy & paste instead of an API key."); }
  if (r.ok) return r;
  let detail = ''; try { detail = (await r.json())?.error?.message || ''; } catch { /* ignore */ }
  if (r.status === 401 || r.status === 403) throw fail('auth', 'The AI key was not accepted', 'Check the key in Settings → AI (copy it again from your account page)');
  if (r.status === 429) throw fail('quota', 'The AI service says you are over your limit', 'Wait a minute, or check your plan or free-tier limits');
  if (r.status === 404 || /model/i.test(detail)) throw fail('model', 'The AI model name was not found: ' + detail, 'Change the model name in Settings → AI');
  throw fail('api', `AI service error ${r.status}${detail ? ': ' + detail : ''}`, 'Try again, or use Copy & paste');
}
/** Sends a prompt on the active route. Throws {code:'paste', prompt} when the user must copy-paste. */
export async function askAI(prompt, { json = false, system = SYS, signal, maxTokens = 1800 } = {}) {
  const route = activeRoute(), s = settings;
  let text = '';
  if (route === 'paste') throw fail('paste', 'Copy this prompt into any AI chat', 'Paste the answer back here', { prompt: `${system}\n\n${prompt}` });
  if (route === 'claude') {
    try { const r = await caps.sample([{ role: 'user', content: `${system}\n\n${prompt}` }], { modelTier: 'quick', signal }); text = r.text; }
    catch (e) { if (e?.code === 'not_granted') throw fail('auth', 'Claude access was not allowed', 'Allow it when asked, or use Copy & paste'); if (e?.code === 'rate_limited') throw fail('quota', 'Claude is busy right now', 'Wait a minute and try again'); throw fail('api', 'Claude could not answer: ' + (e?.message || e), 'Try again, or use Copy & paste'); }
  } else if (route === 'anthropic') {
    const r = await call('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': s.keys.anthropic, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: s.models.anthropic, max_tokens: maxTokens, system, messages: [{ role: 'user', content: prompt }] }) }, signal);
    text = ((await r.json()).content || []).map(c => c.text || '').join('');
  } else if (route === 'openai') {
    const r = await call('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.keys.openai }, body: JSON.stringify({ model: s.models.openai, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }) }, signal);
    text = (await r.json()).choices?.[0]?.message?.content || '';
  } else if (route === 'gemini') {
    const r = await call(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.models.gemini)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': s.keys.gemini }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] }) }, signal);
    text = ((await r.json()).candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  }
  return json ? extractJson(text) : text;
}

export async function translateLines(lines, lang, opts = {}) {
  const j = await askAI(`Translate these short video caption lines into ${lang}. Keep each line short and natural for a reel. Use the native script. Return ONLY a JSON array of ${lines.length} strings in the same order.\n\n${JSON.stringify(lines)}`, { ...opts, json: true });
  if (!Array.isArray(j) || j.length !== lines.length) throw fail('parse', 'The translation came back with a different number of lines', 'Try again');
  return j.map(String);
}
export function segmentsFromText(text, dur, offset = 0) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const chunks = []; let cur = [];
  for (const w of words) { cur.push(w); if (cur.length >= 5 || /[.!?।]$/.test(w)) { chunks.push(cur.join(' ')); cur = []; } }
  if (cur.length) chunks.push(cur.join(' '));
  const total = chunks.reduce((a, c) => a + c.length, 0);
  let t = offset;
  return chunks.map((c, i) => { const d = dur * c.length / total; const seg = { start: t, end: i === chunks.length - 1 ? offset + dur : t + d, text: c }; t += d; return seg; });
}
const toB64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
/** Auto-captions from speech (needs an OpenAI or Gemini key). wav: 16 kHz mono WAV blob. */
export async function transcribe(wav, { lang = '', duration = 0, signal } = {}) {
  const s = settings;
  if (s.keys.openai && s.provider !== 'gemini') {
    const fd = new FormData(); fd.append('file', wav, 'audio.wav'); fd.append('model', s.models.openaiStt);
    fd.append('response_format', s.models.openaiStt === 'whisper-1' ? 'verbose_json' : 'json');
    if (s.models.openaiStt === 'whisper-1') { fd.append('timestamp_granularities[]', 'segment'); fd.append('timestamp_granularities[]', 'word'); }
    if (lang) fd.append('language', lang);
    const j = await (await call('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + s.keys.openai }, body: fd }, signal)).json();
    if (Array.isArray(j.segments) && j.segments.length) {
      const words = Array.isArray(j.words) ? j.words : [];
      return j.segments.flatMap(sg => {
        const ws = words.filter(w => w.start >= sg.start - 0.01 && w.end <= sg.end + 0.01);
        if (ws.length > 6) { const out = []; for (let i = 0; i < ws.length; i += 5) { const g = ws.slice(i, i + 5); out.push({ start: g[0].start, end: g[g.length - 1].end, text: g.map(w => w.word).join(' ').trim(), words: g.map(w => ({ w: w.word.trim(), s: w.start, e: w.end })) }); } return out; }
        return [{ start: sg.start, end: sg.end, text: String(sg.text).trim(), words: ws.length ? ws.map(w => ({ w: w.word.trim(), s: w.start, e: w.end })) : undefined }];
      });
    }
    return segmentsFromText(j.text || '', duration);
  }
  if (s.keys.gemini) {
    const body = { contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'audio/wav', data: await toB64(wav) } }, { text: `Transcribe the speech in this audio${lang ? ' (language: ' + lang + ')' : ''}. Write Hindi in Devanagari and Gujarati in Gujarati script. Return ONLY a JSON array of caption segments of 2 to 6 words: [{"start":seconds,"end":seconds,"text":"..."}]. Times are seconds from the start of the audio.` }] }] };
    const r = await call(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.models.gemini)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': s.keys.gemini }, body: JSON.stringify(body) }, signal);
    const text = ((await r.json()).candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    const arr = extractJson(text);
    return (Array.isArray(arr) ? arr : []).map(x => ({ start: Number(x.start) || 0, end: Number(x.end) || 0, text: String(x.text || '').trim() })).filter(x => x.text && x.end > x.start);
  }
  throw fail('no_stt', 'Auto-captions need an OpenAI or Gemini key', 'Add a key in Settings → AI — or type your lines and use Tap to time');
}
/** AI voice-over (OpenAI key). Returns an MP3 blob. */
export async function speak(text, { voice = 'alloy', signal } = {}) {
  if (!settings.keys.openai) throw fail('no_tts', 'AI voice needs an OpenAI key', 'Add one in Settings → AI, or import a voice note recorded on your phone');
  const r = await call('https://api.openai.com/v1/audio/speech', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + settings.keys.openai }, body: JSON.stringify({ model: settings.models.openaiTts, voice, input: text.slice(0, 4000), response_format: 'mp3' }) }, signal);
  return new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' });
}
