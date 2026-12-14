// Bundles src/ into one self-contained dist/index.html (+ PWA helpers).
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const out = 'dist';
fs.mkdirSync(out, { recursive: true });
const dev = process.argv.includes('--dev');

const js = await esbuild.build({
  entryPoints: ['src/main.js'], bundle: true, format: 'iife', write: false,
  minify: !dev, sourcemap: false, target: ['es2020', 'safari15', 'chrome100'],
  legalComments: 'none', charset: 'utf8',
});
let code = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync('src/styles.css', 'utf8');
const aac = fs.readFileSync('node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.min.js', 'utf8');
if (/<\/script/i.test(aac)) throw new Error('AAC bundle contains </script');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Reel Studio</title>
<meta name="claude:search" content="Reel Studio is a reel and short-video editor that runs in the browser. You type what your reel is about, pick one of six ready formats or start blank, add your phone videos, photos and music, and it builds an Instagram Reel or YouTube Short you can fine-tune on a dark CapCut-style timeline with text, stickers, colour, transitions and audio. It also converts iPhone MOV files to MP4.">
<meta name="theme-color" content="#121214">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<style>${css}</style>
</head>
<body>
<div id="app"><div class="boot"><div class="boot-mark"></div><p>Loading Reel Studio…</p></div></div>
<script type="text/plain" id="aac-src">${aac}</script>
<script>${code}</script>
</body>
</html>`;
fs.writeFileSync(path.join(out, 'index.html'), html);
for (const f of ['sw.js', 'manifest.webmanifest']) fs.copyFileSync(path.join('static', f), path.join(out, f));
for (const f of fs.readdirSync('static').filter(f => f.endsWith('.png'))) fs.copyFileSync(path.join('static', f), path.join(out, f));
const kb = (fs.statSync(path.join(out, 'index.html')).size / 1024).toFixed(0);
console.log(`dist/index.html ${kb} KB`);
