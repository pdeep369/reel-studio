// Entry point: exposes modules for tests, then boots the UI.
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
import * as builder from './builder.js';
import * as analyze from './analyze.js';
import * as ai from './ai.js';
import * as issues from './issues.js';
import * as app from './ui/app.js';
import './ui/home.js';
import './ui/formats.js';
import './ui/editor.js';
import './ui/tools.js';
import './ui/export.js';

window.__rs = { mods: { model, storage, projectfile, media, platform, render, looks, removal, audio, synth, dsp, player, frames, exporter, converter, builder, analyze, ai, issues }, app };
app.boot().catch(app.fatal);
