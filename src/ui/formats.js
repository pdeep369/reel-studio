// Format picker (grows in Task 13).
import { h } from './dom.js';
import { btn } from './widgets.js';
import { store, back, registerScreen } from './app.js';
import { suggestFormats } from '../builder.js';

registerScreen('formats', () => {
  const list = suggestFormats(store.ui.cat || 'other');
  return h('main', { class: 'screen page', id: 'screen-formats' },
    h('header', { class: 'pagebar' }, btn('Back', { icon: 'back', kind: 'ghost', onClick: back }), h('h1', { text: 'Pick a format' })),
    h('div', { class: 'page-body' }, h('ul', {}, list.map(f => h('li', { text: f.name })))));
});
