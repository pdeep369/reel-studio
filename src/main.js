// Entry point.
import * as model from './model.js';
import * as storage from './storage.js';
import * as projectfile from './projectfile.js';

window.__rs = { mods: { model, storage, projectfile } };
const app = document.getElementById('app');
app.innerHTML = '<main class="home"><h1>Reel Studio</h1></main>';
