from harness import open_app, Check, sync_playwright, media
import base64, json, subprocess, tempfile, os
c = Check('converter')
def probe(b64, ext='mp4'):
    f = tempfile.NamedTemporaryFile(suffix='.' + ext, delete=False); f.write(base64.b64decode(b64)); f.close()
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name:format=duration,format_name', '-of', 'json', f.name], capture_output=True, text=True)
    os.unlink(f.name); return json.loads(out.stdout or '{}')
TO64 = "async b => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }"
with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(900, 900))
    page.wait_for_function("window.__rs && window.__rs.mods.converter", timeout=8000)
    page.evaluate("""() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 't_in';
      document.body.append(i); i.onchange = () => { window.__files = [...i.files]; }; }""")
    page.set_input_files('#t_in', [media('clip_c.mov'), media('clip_vp9.webm'), media('clip_ramp.mp4'), media('clip_hevc.mov')])
    page.wait_for_function("window.__files", timeout=10000)
    r = page.evaluate("async () => { const {converter} = window.__rs.mods; const prog = []; const out = await converter.convertToMp4(window.__files[0], { mode: 'fast', onProgress: p => prog.push(p) }); const to64 = " + TO64 + "; return { name: out.name, copied: out.copied, b64: await to64(out.blob), last: prog[prog.length - 1] }; }")
    info = probe(r['b64'])
    codecs = sorted(s['codec_name'] for s in info.get('streams', []))
    c.ok(r['name'] == 'clip_c.mp4' and r['copied'], 'MOV fast conversion copies streams into clip_c.mp4')
    c.ok(codecs == ['aac', 'h264'] and 'mp4' in info['format']['format_name'], 'MP4 keeps H.264 video and AAC audio ' + repr(codecs))
    c.ok(abs(float(info['format']['duration']) - 4) < 0.1, 'same duration (%.2f)' % float(info['format']['duration']))
    r = page.evaluate("async () => { const {converter} = window.__rs.mods; const out = await converter.convertToMp4(window.__files[1], { mode: 'compatible' }); const to64 = " + TO64 + "; return { copied: out.copied, b64: await to64(out.blob) }; }")
    codecs = sorted(s['codec_name'] for s in probe(r['b64']).get('streams', []))
    c.ok(codecs == ['aac', 'h264'] and not r['copied'], 'WebM VP9/Opus re-encoded to H.264/AAC ' + repr(codecs))
    r = page.evaluate("async () => { const {converter} = window.__rs.mods; const out = await converter.convertToMp4(window.__files[3], { mode: 'fast' }); const to64 = " + TO64 + "; return { copied: out.copied, b64: await to64(out.blob), warn: out.warning || '' }; }")
    codecs = sorted(s['codec_name'] for s in probe(r['b64']).get('streams', []))
    c.ok(codecs == ['aac', 'hevc'] and r['copied'], 'HEVC MOV fast mode re-wraps to MP4 without decoding ' + repr(codecs))
    r = page.evaluate("""async () => { const {converter} = window.__rs.mods; try { await converter.convertToMp4(window.__files[3], { mode: 'compatible' }); return 'ok'; } catch (e) { return (e.msg || e.message) + '|' + e.fix; } }""")
    c.ok('HEVC' in r and '|' in r, 'HEVC compatible mode without a decoder explains why ' + r[:120])
    r = page.evaluate("""async () => { const {converter, media} = window.__rs.mods; const {items} = await media.importFiles([window.__files[2]]); const A = items[0];
      const blob = await converter.reverseRange(A, 1, 3, {});
      const R = media.restoreItem({ id: 'rev', name: 'rev.mp4', type: 'video', w: 1080, h: 1920, duration: 2, decodeOk: true }, blob);
      const lum = c => { const x = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < x.length; i += 4) s += x[i]; return s / (x.length / 4); };
      const first = lum(await media.frameAt(R, 0.0, 60)), last = lum(await media.frameAt(R, 1.95, 60)), src3 = lum(await media.frameAt(A, 2.97, 60)), src1 = lum(await media.frameAt(A, 1.0, 60));
      const to64 = """ + TO64 + """;
      return { first, last, src3, src1, b64: await to64(blob) }; }""")
    info = probe(r['b64'])
    c.ok(abs(float(info['format']['duration']) - 2) < 0.15, 'reversed clip is 2 s (%.2f)' % float(info['format']['duration']))
    c.ok(abs(r['first'] - r['src3']) < 12 and abs(r['last'] - r['src1']) < 14 and r['first'] > r['last'] + 80, 'reversed clip starts at the 3 s frame and ends at the 1 s frame ' + repr({k: round(v) for k, v in r.items() if k != 'b64'}))
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
