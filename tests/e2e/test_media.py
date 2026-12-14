from harness import open_app, Check, sync_playwright, media
c = Check('media')
files = ['clip_a.mp4', 'clip_b.mp4', 'clip_c.mov', 'clip_vp9.webm', 'photo.jpg', 'logo.png', 'anim.gif', 'song.mp3', 'voice.wav', 'broken.mp4', 'clip_hevc.mov']
with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(1280, 800))
    page.wait_for_function("window.__rs && window.__rs.mods.media", timeout=8000)
    page.evaluate("""() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 't_in';
      document.body.append(i); i.onchange = async () => { window.__t = await window.__rs.mods.media.importFiles(i.files); }; }""")
    page.set_input_files('#t_in', [media(f) for f in files])
    page.wait_for_function("window.__t", timeout=30000)
    r = page.evaluate("""() => { const {items, errors} = window.__t;
      return {items: items.map(x => ({name:x.name, type:x.type, d:x.duration, w:x.w, h:x.h, a:x.hasAudio, url: !!x.url})), errors}; }""")
    it = {x['name']: x for x in r['items']}
    er = {x['name']: x for x in r['errors']}
    a = it.get('clip_a.mp4', {})
    c.ok(a.get('type') == 'video' and abs(a.get('d', 0) - 6) < 0.1 and a.get('w') == 1080 and a.get('h') == 1920 and a.get('a'), 'clip_a portrait video with audio ' + repr(a))
    c.ok(it.get('clip_b.mp4', {}).get('w') == 1920, 'clip_b landscape')
    c.ok(it.get('clip_c.mov', {}).get('type') == 'video' and abs(it['clip_c.mov']['d'] - 4) < 0.1, 'mov imports')
    c.ok(it.get('clip_vp9.webm', {}).get('type') == 'video', 'webm imports')
    c.ok(it.get('photo.jpg', {}).get('type') == 'image' and it['photo.jpg']['w'] == 1600, 'photo image 1600 wide')
    c.ok(it.get('logo.png', {}).get('type') == 'image', 'png image')
    c.ok(it.get('anim.gif', {}).get('type') == 'gif' and abs(it['anim.gif']['d'] - 0.9) < 0.01, 'gif with duration')
    c.ok(it.get('song.mp3', {}).get('type') == 'audio' and abs(it['song.mp3']['d'] - 20) < 0.3, 'mp3 audio 20 s')
    c.ok(it.get('voice.wav', {}).get('type') == 'audio' and abs(it['voice.wav']['d'] - 3) < 0.1, 'wav audio 3 s')
    c.ok('broken.mp4' in er and er['broken.mp4']['fix'], 'broken file reported with a fix ' + repr(er.get('broken.mp4')))
    hv = er.get('clip_hevc.mov')
    c.ok(hv and 'HEVC' in hv['msg'] and 'Most Compatible' in hv['fix'], 'HEVC on Chromium warns with the iPhone fix ' + repr(hv))
    strip = page.evaluate("async () => { const it = window.__t.items.find(x => x.name === 'clip_a.mp4'); return (await window.__rs.mods.media.filmstrip(it, {h: 40, n: 6})).slice(0, 23); }")
    c.ok(strip.startswith('data:image/jpeg'), 'filmstrip renders')
    fr = page.evaluate("async () => { const it = window.__t.items.find(x => x.name === 'clip_b.mp4'); const cv = await window.__rs.mods.media.frameAt(it, 1, 320); return [cv.width, cv.height]; }")
    c.ok(fr == [320, 180], 'frameAt returns scaled frame ' + repr(fr))
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
