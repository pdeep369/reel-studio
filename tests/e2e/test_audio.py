from harness import open_app, Check, sync_playwright, media
c = Check('audio')
with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(1000, 800))
    page.wait_for_function("window.__rs && window.__rs.mods.audio", timeout=8000)
    page.evaluate("""() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 't_in';
      document.body.append(i); i.onchange = async () => { window.__t = await window.__rs.mods.media.importFiles(i.files); }; }""")
    page.set_input_files('#t_in', [media('clip_a.mp4'), media('song.mp3'), media('voice.wav')])
    page.wait_for_function("window.__t", timeout=30000)
    r = page.evaluate("""async () => {
      const {model, audio, media} = window.__rs.mods; const items = window.__t.items, A = items[0], S = items[1], V = items[2];
      const seg = await audio.decodeRange(A, 2, 3);
      const p = model.newProject({});
      p.clips.push(model.newClip(A, { in: 0, out: 6, speed: 2, keepPitch: true }));
      p.clips.push(model.newClip(A, { in: 0, out: 2 }));
      const song = model.newAudioClip(S, { start: 0, in: 0, out: 5, volKf: [{ t: 0, v: 1 }, { t: 4.6, v: 0 }] });
      p.audio.push(song);
      p.audio.push(model.newAudioClip(V, { start: 1, kind: 'voice', pitch: 3, denoise: true }));
      const dur = model.duration(p);
      const t0 = performance.now(); const buf = await audio.mixdown(p, { sampleRate: 48000 }); const ms = performance.now() - t0;
      const ch = buf.getChannelData(0), rms = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += ch[i] * ch[i]; return Math.sqrt(s / (b - a)); };
      const peaks = await audio.peaks(S, 200);
      const wav = audio.encodeWav(buf, { mono: true, rate: 16000 });
      const head = new TextDecoder().decode(new Uint8Array(await wav.slice(0, 4).arrayBuffer()));
      return { segDur: seg.duration, len: buf.length, want: Math.ceil(dur * 48000), first: rms(0, 48000), last: rms(buf.length - 24000, buf.length), ms, peaksN: peaks.length, peakMax: Math.max(...peaks), head, wavSize: wav.size };
    }""")
    c.ok(abs(r['segDur'] - 1) < 0.05, 'decodeRange returns only the 1 s window (%.3f)' % r['segDur'])
    c.ok(abs(r['len'] - r['want']) <= 1, 'mixdown length equals reel duration (%d vs %d)' % (r['len'], r['want']))
    c.ok(r['last'] < r['first'], 'volume keyframe makes the end quieter (%.3f -> %.3f)' % (r['first'], r['last']))
    c.ok(r['ms'] < 8000, 'mixdown under 8 s (%d ms)' % r['ms'])
    c.ok(r['peaksN'] == 200 and r['peakMax'] > 0.2, 'waveform peaks')
    c.ok(r['head'] == 'RIFF' and r['wavSize'] > 1000, 'WAV encodes')
    r = page.evaluate("""async () => { const {synth} = window.__rs.mods; const out = {};
      for (const s of synth.BEAT_STYLES) { const b = await synth.makeBeat(s.id, s.bpm, 8); const d = b.getChannelData(0); let m = 0; for (let i = 0; i < d.length; i += 7) m = Math.max(m, Math.abs(d[i])); out[s.id] = [b.duration, m]; }
      for (const s of synth.SFX) { const b = await synth.makeSfx(s.id); const d = b.getChannelData(0); let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); out['sfx_' + s.id] = [b.duration, m]; }
      return out; }""")
    bad = [k for k, (d, m) in r.items() if m < 0.05 or (not k.startswith('sfx_') and abs(d - 8) > 0.05) or m > 1.0001]
    c.ok(len([k for k in r if not k.startswith('sfx_')]) == 6, 'six beat styles')
    c.ok(len([k for k in r if k.startswith('sfx_')]) >= 8, 'eight or more sound effects')
    c.ok(not bad, 'every beat is 8 s, audible and not clipping; every sfx audible ' + repr(bad))
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
