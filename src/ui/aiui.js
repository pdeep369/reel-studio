// Runs an AI request on the active route; with no AI connected, walks the user through copy & paste.
import { h } from './dom.js';
import { btn, sheet, toast, textarea } from './widgets.js';
import { askAI, extractJson } from '../ai.js';
import { copyText } from '../platform.js';

/** Resolves with the answer (text, or parsed JSON when json:true), or null if the user closes the paste sheet. */
export async function runAI(prompt, { json = false, maxTokens, signal, what = 'the AI' } = {}) {
  try { return await askAI(prompt, { json, maxTokens, signal }); }
  catch (e) { if (e.code !== 'paste') throw e; return pasteFlow(e.prompt, { json, what }); }
}

function pasteFlow(prompt, { json, what }) {
  return new Promise(resolve => {
    let s, done = false;
    const finish = v => { if (done) return; done = true; resolve(v); s && s.close(); };
    const promptBox = textarea(prompt, { id: 'ai-prompt', rows: 5 });
    promptBox.readOnly = true;
    const answer = textarea('', { id: 'ai-answer', rows: 6, ph: 'Paste the whole answer here' });
    const use = () => {
      const t = answer.value.trim();
      if (!t) { toast('Paste the AI\'s answer first', { type: 'warn', fix: 'Copy the prompt, ask any AI chat, then paste its reply in the second box' }); return; }
      try { finish(json ? extractJson(t) : t); }
      catch (e) { toast(e.msg || 'Couldn\'t read that answer', { type: 'error', fix: e.fix || 'Paste the complete answer' }); }
    };
    s = sheet('Use any AI chat', h('div', { class: 'dialog' },
      h('p', { class: 'mute', text: `No AI is connected here, so ${what} runs through any free AI chat (ChatGPT, Gemini, Claude or Copilot). It takes three steps.` }),
      h('ol', { class: 'steps' },
        h('li', {}, h('span', { text: 'Copy this prompt.' }), promptBox, btn('Copy prompt', { icon: 'copy', small: true, onClick: async () => { const ok = await copyText(prompt); toast(ok ? 'Prompt copied' : 'Couldn\'t copy', { type: ok ? 'ok' : 'warn', fix: ok ? 'Paste it into any AI chat' : 'Select the text in the box and copy it by hand' }); } })),
        h('li', { text: 'Paste it into an AI chat and send it.' }),
        h('li', {}, h('span', { text: 'Copy the AI\'s whole answer and paste it here.' }), answer)),
      h('div', { class: 'row end' }, btn('Cancel', { kind: 'ghost', onClick: () => finish(null) }), btn('Use this answer', { kind: 'primary', icon: 'check', onClick: use })),
      h('p', { class: 'mute small', text: 'To skip these steps, add an API key in Settings, or open Reel Studio inside Claude.' })), { id: 'ai-paste', onClose: () => finish(null) });
  });
}
