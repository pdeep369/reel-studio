// Entry point.
import * as model from './model.js';
import * as storage from './storage.js';
import * as projectfile from './projectfile.js';
import * as media from './media.js';
import * as platform from './platform.js';
import * as render from './render.js';
import * as looks from './looks.js';
import * as removal from './removal.js';
import * as audio from './audio.js';
import * as synth from './synth.js';
import * as dsp from './dsp.js';
import * as player from './player.js';
import * as frames from './frames.js';
import * as exporter from './exporter.js';
import * as converter from './converter.js';

window.__rs = { mods: { model, storage, projectfile, media, platform, render, looks, removal, audio, synth, dsp, player, frames, exporter, converter } };
const app = document.getElementById('app');
app.innerHTML = '<main class="home"><h1>Reel Studio</h1></main>';
