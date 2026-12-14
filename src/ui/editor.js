// Editor screen (grows in Task 14).
import { h } from './dom.js';
import { btn } from './widgets.js';
import { store, back, registerScreen, openProject, flushSave, bus } from './app.js';
import { openTryAnother } from './formats.js';

registerScreen('editor', async params => {
  if (params.id && (!store.project || store.project.id !== params.id)) await openProject(params.id);
  if (!store.project) return null;
  const p = store.project;
  const saved = h('span', { class: 'saved', text: 'Saved' });
  const off = bus.on('saved', ok => { saved.textContent = ok ? 'Saved' : 'Saving…'; });
  const el = h('main', { class: 'screen editor', id: 'screen-editor' },
    h('header', { class: 'edbar' }, btn('Back', { icon: 'back', kind: 'ghost', onClick: back }), h('h1', { class: 'ed-name', text: p.name }), saved, p.meta?.formatId ? btn('Try another format', { small: true, onClick: openTryAnother }) : null),
    h('div', { class: 'ed-empty' }, h('p', { text: 'Add videos and photos to start.' })));
  return { el, leave: async () => { off(); await flushSave(); } };
});
