from harness import open_app, Check, sync_playwright, media
import time
c = Check('player')
with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(900, 900))
    page.wait_for_function("window.__rs && window.__rs.mods.player", timeout=8000)
    page.evaluate("""() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 't_in';
      document.body.append(i); i.onchange = async () => { window.__t = await window.__rs.mods.media.importFiles(i.files); }; }""")
    page.set_input_files('#t_in', [media('clip_a.mp4'), media('song.mp3')])
    page.wait_for_function("window.__t", timeout=30000)
    page.evaluate("""async () => {
      const {model, media, player: P} = window.__rs.mods;
      const red = await new Promise(res => { const cv = document.createElement('canvas'); cv.width = 540; cv.height = 960; const x = cv.getContext('2d'); x.fillStyle = '#d02020'; x.fillRect(0, 0, 540, 960); cv.toBlob(res, 'image/png'); });
      media.restoreItem({ id: 'red', type: 'image', w: 540, h: 960, name: 'red.png' }, red); await media.imageBitmap('red');
      const [A, S] = window.__t.items;
      const pr = model.newProject({}); pr.clips.push(model.newClip(A, { in: 0, out: 3 }), model.newClip(media.getItem('red'), { dur: 3 }));
      pr.audio.push(model.newAudioClip(S, { start: 0, in: 0, out: 6 }));
      window.__pr = pr;
      const cv = document.createElement('canvas'); cv.id = 'pv'; cv.style.width = '270px'; document.body.append(cv);
      window.__mixes = 0;
      window.__pl = P.createPlayer({ canvas: cv, getProject: () => window.__pr, scale: 0.25, onMix: () => { window.__mixes++; } });
      await window.__pl.ready();
    }""")
    page.wait_for_function("window.__mixes >= 1", timeout=10000)
    stat = """() => { const cv = document.getElementById('pv'); const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return [r / n, g / n, b / n]; }"""
    page.evaluate("() => window.__pl.seek(0.2)")
    page.wait_for_timeout(600)
    s0 = page.evaluate(stat)
    page.evaluate("() => { const cv = document.getElementById('pv'); window.__f0 = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data.slice(); }")
    page.evaluate("() => window.__pl.play()")
    t0 = time.time(); page.wait_for_timeout(2000)
    tt = page.evaluate("() => window.__pl.time"); playing = page.evaluate("() => window.__pl.playing")
    s1 = page.evaluate(stat)
    c.ok(playing and 1.7 <= tt <= 2.45, 'plays in real time (t=%.2f after 2 s)' % tt)
    diff = page.evaluate("() => { const cv = document.getElementById('pv'); const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += Math.abs(d[i] - window.__f0[i]) + Math.abs(d[i + 1] - window.__f0[i + 1]); return s / (d.length / 4); }")
    c.ok(diff > 4, 'video frames change while playing (mean pixel diff %.1f)' % diff)
    page.evaluate("() => window.__pl.pause()")
    page.evaluate("() => window.__pl.seek(4.5)")
    page.wait_for_timeout(500)
    s2 = page.evaluate(stat)
    c.ok(s2[0] > 150 and s2[1] < 80, 'seek to 4.5 s shows the second (red) clip ' + repr([round(x) for x in s2]))
    page.evaluate("() => window.__pl.seek(1.0)"); page.wait_for_timeout(700)
    s3 = page.evaluate(stat)
    c.ok(abs(s3[0] - s2[0]) > 30, 'seeking back while paused shows the video frame ' + repr([round(x) for x in s3]))
    m0 = page.evaluate("window.__mixes"); t1 = time.time()
    page.evaluate("() => { window.__pr.audio[0].volume = 0.2; window.__pl.audioDirty(); }")
    page.wait_for_function(f"window.__mixes > {m0}", timeout=6000)
    c.ok(time.time() - t1 < 3, 'audio remix after an edit finishes in under 3 s (%.2f s)' % (time.time() - t1))
    page.evaluate("() => window.__pl.seek(5.9)"); page.evaluate("() => window.__pl.play()"); page.wait_for_timeout(700)
    c.ok(not page.evaluate("window.__pl.playing") and page.evaluate("window.__pl.time") >= 5.9, 'stops at the end of the reel')
    page.evaluate("() => window.__pl.destroy()")
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
