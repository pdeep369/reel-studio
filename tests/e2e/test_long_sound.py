from harness import open_app, Check, sync_playwright, media
c = Check('long_sound')
with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(900, 900))
    page.wait_for_function("window.__rs && window.__rs.mods.audio", timeout=8000)
    page.evaluate("""() => { const i = document.createElement('input'); i.type = 'file'; i.id = 't_in';
      document.body.append(i); i.onchange = async () => { window.__t = await window.__rs.mods.media.importFiles(i.files); }; }""")
    page.set_input_files('#t_in', [media('long_tone.mp4')])
    page.wait_for_function("window.__t", timeout=30000)
    r = page.evaluate("""async () => { const { audio } = window.__rs.mods; const it = window.__t.items[0];
      audio.recentDecodes.length = 0;
      const pk = await audio.peaks(it, 140);
      const avg = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += pk[i]; return s / (b - a); };
      return { maxSpan: Math.max(...audio.recentDecodes.filter(d => d.id === it.id).map(d => d.end - d.start)), first: avg(2, 66), second: avg(74, 138) }; }""")
    c.ok(r['maxSpan'] <= 30.01, 'a long video is decoded 30 s at a time for the waveform (largest piece %.1f s)' % r['maxSpan'])
    c.ok(r['first'] < 0.02 and r['second'] > 0.3, 'waveform is silent then loud in the right places (%.3f, %.3f)' % (r['first'], r['second']))
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
