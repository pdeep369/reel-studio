from harness import open_app, Check, sync_playwright
c = Check('render')
SETUP = """async () => {
  const {media, model, render} = window.__rs.mods;
  const mk = (draw, w = 540, h = 960) => new Promise(res => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); cv.toBlob(res, 'image/png'); });
  const solid = col => (x, w, h) => { x.fillStyle = col; x.fillRect(0, 0, w, h); };
  const checker = (x, w, h) => { for (let y = 0; y < h; y += 20) for (let i = 0; i < w; i += 20) { x.fillStyle = ((i + y) / 20) % 2 ? '#fff' : '#000'; x.fillRect(i, y, 20, 20); } };
  for (const [id, fn] of [['red', solid('#c03030')], ['blue', solid('#3030c0')], ['grey', solid('#808080')], ['chk', checker]]) {
    media.restoreItem({ id, type: 'image', w: 540, h: 960, name: id + '.png' }, await mk(fn));
    await media.imageBitmap(id);
  }
  window.__R = { cv: document.createElement('canvas') };
  window.__R.r = render.createRenderer(window.__R.cv);
  window.__R.src = render.simpleSource();
  window.__R.stat = (x0, y0, x1, y1) => { const ctx = window.__R.cv.getContext('2d'); const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data; let r = 0, g = 0, b = 0, n = d.length / 4, v = 0; const L = []; for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; L.push((d[i] + d[i + 1] + d[i + 2]) / 3); } const m = L.reduce((a, c) => a + c, 0) / n; for (const l of L) v += (l - m) ** 2; return { r: r / n, g: g / n, b: b / n, l: m, sd: Math.sqrt(v / n) }; };
  window.__R.mk = (clipOpts, mid = 'red') => { const p = model.newProject({}); p.clips.push(model.newClip(media.getItem(mid), Object.assign({ dur: 2 }, clipOpts))); return p; };
  return true;
}"""
with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(800, 900))
    page.wait_for_function("window.__rs && window.__rs.mods.render", timeout=8000)
    page.evaluate(SETUP)
    r = page.evaluate("""() => { const R = window.__R;
      R.r.render(R.mk({}), 0.5, R.src, { scale: 0.25 }); const base = R.stat(100, 200, 170, 280);
      R.r.render(R.mk({ grade: { exposure: 50 } }), 0.5, R.src, { scale: 0.25 }); const exp = R.stat(100, 200, 170, 280);
      R.r.render(R.mk({ grade: { vignette: 90 } }, 'grey'), 0.5, R.src, { scale: 0.25 }); const corner = R.stat(0, 0, 20, 20), centre = R.stat(125, 230, 145, 250);
      return { size: [R.cv.width, R.cv.height], base: base.l, exp: exp.l, corner: corner.l, centre: centre.l }; }""")
    c.ok(r['size'] == [270, 480], 'canvas sized to project x scale ' + repr(r['size']))
    c.ok(r['exp'] > r['base'] + 15, 'exposure +50 brightens %.1f -> %.1f' % (r['base'], r['exp']))
    c.ok(r['corner'] < r['centre'] - 20, 'vignette darkens corners %.1f vs %.1f' % (r['corner'], r['centre']))
    r = page.evaluate("""() => { const R = window.__R, {model, media} = window.__rs.mods;
      const p = model.newProject({}); p.clips.push(model.newClip(media.getItem('red'), { dur: 2, tr: { type: 'fade', dur: 1, ease: 'linear' } }), model.newClip(media.getItem('blue'), { dur: 2 }));
      R.r.render(p, 1.5, R.src, { scale: 0.25 }); return R.stat(120, 220, 150, 260); }""")
    c.ok(r['r'] > 70 and r['b'] > 70, 'crossfade midpoint mixes red and blue ' + repr({k: round(v) for k, v in r.items()}))
    r = page.evaluate("""() => { const R = window.__R, {model} = window.__rs.mods;
      const p = R.mk({}, 'grey'); p.overlays.push(model.newOverlay('text', { start: 0, end: 2, text: 'HELLO', color: '#ffff00', anim: { in: 'none', out: 'none' } }));
      const out = R.r.render(p, 1, R.src, { scale: 0.25 }); const bx = out.boxes[0];
      const s = R.stat(Math.round(bx.cx - bx.w / 2), Math.round(bx.cy - bx.h / 2), Math.round(bx.cx + bx.w / 2), Math.round(bx.cy + bx.h / 2));
      return { box: bx, s }; }""")
    c.ok(r['box']['w'] > 10 and r['s']['r'] > 135 and r['s']['b'] < 120, 'text draws yellow pixels inside its box ' + repr(r['s']))
    r = page.evaluate("""() => { const R = window.__R;
      R.r.render(R.mk({}, 'chk'), 0.5, R.src, { scale: 0.5 }); const inA = R.stat(200, 400, 260, 460), outA = R.stat(20, 20, 80, 80);
      R.r.render(R.mk({ regions: [{ id: 'r1', mode: 'blur', shape: 'rect', x: 0.5, y: 0.45, w: 0.4, h: 0.2, amount: 0.8, feather: 0.1 }] }, 'chk'), 0.5, R.src, { scale: 0.5 });
      const inB = R.stat(200, 400, 260, 460), outB = R.stat(20, 20, 80, 80); return { inA: inA.sd, inB: inB.sd, outA: outA.sd, outB: outB.sd }; }""")
    c.ok(r['inB'] < r['inA'] * 0.6 and abs(r['outB'] - r['outA']) < 1, 'blur region only changes pixels inside it ' + repr(r))
    r = page.evaluate("""() => { const R = window.__R, {model, render} = window.__rs.mods; const bad = [];
      for (const tr of render.TRANSITIONS) { try { const p = model.newProject({}); p.clips.push(model.newClip(window.__rs.mods.media.getItem('red'), { dur: 2, tr: { type: tr.id, dur: 1, ease: 'inOut' } }), model.newClip(window.__rs.mods.media.getItem('chk'), { dur: 2 })); R.r.render(p, 1.3, R.src, { scale: 0.25 }); } catch (e) { bad.push(tr.id + ':' + e.message); } }
      for (const fx of render.EFFECTS) { try { R.r.render(R.mk({ fx: [{ type: fx.id, amt: 0.8 }] }, 'chk'), 0.7, R.src, { scale: 0.25 }); } catch (e) { bad.push(fx.id + ':' + e.message); } }
      for (const s of render.STICKERS) { try { const p = R.mk({}, 'grey'); p.overlays.push(model.newOverlay('sticker', { kind: s.id, start: 0, end: 2, text: 'Manali' })); R.r.render(p, 0.8, R.src, { scale: 0.25 }); } catch (e) { bad.push('st ' + s.id + ':' + e.message); } }
      for (const f of render.FRAMES) { try { const p = R.mk({}, 'grey'); p.overlays.push(model.newOverlay('frame', { kind: f.id, start: 0, end: 2, text: 'Sports Day' })); R.r.render(p, 0.8, R.src, { scale: 0.25 }); } catch (e) { bad.push('fr ' + f.id + ':' + e.message); } }
      for (const a of render.TEXT_ANIMS) { try { const p = R.mk({}, 'grey'); p.overlays.push(model.newOverlay('text', { start: 0, end: 2, text: 'Hi there friends', anim: { in: a.id, out: a.id, loop: null } })); R.r.render(p, 0.1, R.src, { scale: 0.25 }); } catch (e) { bad.push('an ' + a.id + ':' + e.message); } }
      for (const pr of render.TEXT_PRESETS) { try { const p = R.mk({}, 'grey'); p.overlays.push(Object.assign(model.newOverlay('text', { start: 0, end: 2, text: 'Preset' }), pr.props)); R.r.render(p, 1, R.src, { scale: 0.25 }); } catch (e) { bad.push('pr ' + pr.id + ':' + e.message); } }
      for (const f of render.FILTERS) { try { R.r.render(R.mk({ filter: f.id, amt: 1 }, 'chk'), 0.5, R.src, { scale: 0.25 }); } catch (e) { bad.push('fi ' + f.id + ':' + e.message); } }
      const p = R.mk({}, 'grey'); p.captions.lines = [{ id: 'l1', text: 'Best day ever with friends', start: 0, end: 2 }];
      for (const st of render.CAPTION_STYLES) { try { p.captions.style = st.id; R.r.render(p, 1, R.src, { scale: 0.25 }); } catch (e) { bad.push('cap ' + st.id + ':' + e.message); } }
      return { bad, counts: [render.TRANSITIONS.length, render.EFFECTS.length, render.STICKERS.length, render.FRAMES.length, render.TEXT_ANIMS.length, render.TEXT_PRESETS.length, render.CAPTION_STYLES.length] }; }""")
    c.ok(not r['bad'], 'every transition/effect/sticker/frame/animation/preset/filter/caption style renders ' + repr(r['bad'][:6]))
    n = r['counts']
    c.ok(n[0] >= 19 and n[1] >= 14 and n[2] >= 12 and n[3] >= 10 and n[4] >= 12 and n[5] >= 10 and n[6] >= 5, 'catalogue sizes ' + repr(n))
    r = page.evaluate("""() => { const R = window.__R; const p = R.mk({ chroma: { color: '#c03030', sim: 0.3, smooth: 0.1 } });
      R.r.render(p, 0.5, R.src, { scale: 0.25 }); return R.stat(100, 200, 170, 280); }""")
    c.ok(r['r'] < 60, 'chroma key removes the keyed colour ' + repr(round(r['r'])))
    r = page.evaluate("""() => { const R = window.__R, {model} = window.__rs.mods; const p = R.mk({}, 'grey');
      p.overlays.push(model.newOverlay('image', { media: 'red', start: 0, end: 2, x: 0.5, y: 0.5, w: 0.5, h: 0.28, anim: { in: 'none', out: 'none' }, mask: { shape: 'circle', feather: 0 } }));
      R.r.render(p, 1, R.src, { scale: 0.5 }); const W = 540, H = 960, bw = 270, bh = 0.28 * H;
      return { corner: R.stat(Math.round(W / 2 - bw / 2) + 2, Math.round(H / 2 - bh / 2) + 2, Math.round(W / 2 - bw / 2) + 10, Math.round(H / 2 - bh / 2) + 10), centre: R.stat(265, 475, 275, 485) }; }""")
    c.ok(abs(r['corner']['r'] - 128) < 12 and r['centre']['r'] > 170, 'circle mask hides overlay corners ' + repr((round(r['corner']['r']), round(r['centre']['r']))))
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
