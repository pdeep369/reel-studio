from harness import open_app, Check, sync_playwright, media
import base64, json, subprocess, tempfile, os
c = Check('export')
def probe(data, ext):
    f = tempfile.NamedTemporaryFile(suffix='.' + ext, delete=False); f.write(data); f.close()
    out = subprocess.run(['ffprobe', '-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,nb_read_frames,r_frame_rate:format=duration', '-of', 'json', f.name], capture_output=True, text=True)
    os.unlink(f.name)
    return json.loads(out.stdout or '{}')
SETUP = """async () => {
  const {model, media} = window.__rs.mods; const [A, P, S] = window.__t.items;
  const pr = model.newProject({ name: 'Export test' });
  pr.clips.push(model.newClip(A, { in: 1, out: 4, tr: { type: 'fade', dur: 0.5 } }), model.newClip(P, { dur: 3.5, ken: { from: { s: 1, x: 0, y: 0 }, to: { s: 1.15, x: 0, y: 0 } } }));
  pr.overlays.push(model.newOverlay('text', { start: 0.2, end: 5.5, text: 'Sports Day 2026', y: 0.3 }));
  pr.audio.push(model.newAudioClip(S, { start: 0, in: 0, out: 8 }));
  window.__pr = pr; return model.duration(pr);
}"""
with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(900, 900))
    page.wait_for_function("window.__rs && window.__rs.mods.exporter", timeout=8000)
    page.evaluate("""() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 't_in';
      document.body.append(i); i.onchange = async () => { window.__t = await window.__rs.mods.media.importFiles(i.files); }; }""")
    page.set_input_files('#t_in', [media('clip_a.mp4'), media('photo.jpg'), media('song.mp3')])
    page.wait_for_function("window.__t", timeout=30000)
    dur = page.evaluate(SETUP)
    c.ok(abs(dur - 6) < 1e-6, 'test reel is 6 s long')
    eng = page.evaluate("() => window.__rs.mods.exporter.pickEngine({ width: 1080, height: 1920, fps: 30 })")
    c.ok(eng == 'webcodecs', 'fast export engine available in Chromium (%s)' % eng)
    r = page.evaluate("""async () => { const {exporter} = window.__rs.mods; const prog = [];
      const t0 = performance.now();
      const out = await exporter.exportReel(window.__pr, { width: 1080, height: 1920, fps: 30, engine: 'webcodecs', onProgress: p => prog.push(p) });
      const buf = new Uint8Array(await out.blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return { b64: btoa(s), ext: out.ext, engine: out.engine, warnings: out.warnings, ms: performance.now() - t0, mono: prog.every((v, i) => i === 0 || v >= prog[i - 1]), last: prog[prog.length - 1] }; }""")
    info = probe(base64.b64decode(r['b64']), r['ext'])
    v = [s for s in info.get('streams', []) if s['codec_type'] == 'video']
    a = [s for s in info.get('streams', []) if s['codec_type'] == 'audio']
    d = float(info.get('format', {}).get('duration', 0))
    c.ok(r['ext'] == 'mp4' and v and v[0]['codec_name'] == 'h264' and v[0]['width'] == 1080 and v[0]['height'] == 1920, 'H.264 1080x1920 MP4 ' + repr(v[:1]))
    c.ok(a and a[0]['codec_name'] == 'aac', 'AAC audio ' + repr([x['codec_name'] for x in a]))
    c.ok(abs(d - 6) <= 0.1, 'duration 6 s (%.3f)' % d)
    c.ok(v and int(v[0].get('nb_read_frames', 0)) >= 178, 'at least 178 frames (%s)' % (v[0].get('nb_read_frames') if v else None))
    c.ok(r['mono'] and r['last'] == 1, 'progress rises to 100%')
    print('  info: export took %.1f s, warnings=%r' % (r['ms'] / 1000, r['warnings']))
    r = page.evaluate("""async () => { const {exporter} = window.__rs.mods; const ac = new AbortController();
      try { await exporter.exportReel(window.__pr, { width: 720, height: 1280, fps: 30, signal: ac.signal, onProgress: p => { if (p > 0.3) ac.abort(); } }); return 'finished'; }
      catch (e) { return e.code + '|' + (e.msg || e.message); } }""")
    c.ok(r.startswith('cancelled|'), 'cancel stops the export with code cancelled (' + r + ')')
    r = page.evaluate("""async () => { const {exporter} = window.__rs.mods; const out = await exporter.exportReel(window.__pr, { width: 720, height: 1280, fps: 30 }); return out.blob.size; }""")
    c.ok(r > 50000, 'export works again after a cancel (%d bytes)' % r)
    r = page.evaluate("""async () => { const {exporter} = window.__rs.mods; const pr = JSON.parse(JSON.stringify(window.__pr)); pr.clips[0].out = 2.5; pr.clips[1].dur = 1.5; pr.overlays[0].end = 2;
      const out = await exporter.exportReel(pr, { width: 540, height: 960, fps: 30, engine: 'recorder' });
      const buf = new Uint8Array(await out.blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return { b64: btoa(s), ext: out.ext, engine: out.engine }; }""")
    info = probe(base64.b64decode(r['b64']), r['ext'])
    vs = [s for s in info.get('streams', []) if s['codec_type'] == 'video']
    c.ok(r['engine'] == 'recorder' and vs and float(info['format'].get('duration', 0) or 0) > 2, 'real-time recorder export makes a playable %s (%s)' % (r['ext'], info.get('format', {}).get('duration')))
    r = page.evaluate("""async () => { const b = await window.__rs.mods.exporter.exportCover(window.__pr, 2, 540); return [b.type, b.size]; }""")
    c.ok(r[0] == 'image/jpeg' and r[1] > 5000, 'cover image JPEG ' + repr(r))
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
