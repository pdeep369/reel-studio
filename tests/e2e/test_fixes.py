"""Fixes from the December feature check: each block reproduced a problem before its fix."""
from harness import open_app, Check, sync_playwright, media
c = Check('fixes')

def tool(page, name):
    page.locator('#toolbar').get_by_role('button', name=name, exact=True).click()
    page.wait_for_timeout(200)

def pick(page, opener, files):
    with page.expect_file_chooser() as fc:
        opener()
    fc.value.set_files(files)

REGION = """([x0, y0, x1, y1]) => { const cv = document.querySelector('#pv'); const d = cv.getContext('2d').getImageData(Math.round(cv.width * x0), Math.round(cv.height * y0), Math.round(cv.width * (x1 - x0)), Math.round(cv.height * (y1 - y0))).data; return Array.from(d); }"""

def diff(a, b):
    return sum(abs(x - y) for x, y in zip(a, b)) / max(1, len(a))

with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True)
    page.wait_for_selector('#screen-home')
    # 1. empty subject: no kind of reel is pre-chosen
    c.ok(page.locator('.cat-chip[aria-pressed="true"]').count() == 0, 'no category chip chosen before typing')
    page.fill('#subject', 'Goa trip'); page.wait_for_timeout(200)
    c.ok(page.eval_on_selector('.cat-chip[aria-pressed="true"]', 'e => e.textContent.trim()') == 'Trip', 'typing picks Trip')
    page.fill('#subject', ''); page.wait_for_timeout(200)
    c.ok(page.locator('.cat-chip[aria-pressed="true"]').count() == 0, 'clearing the subject clears the chip')

    # 2. Auto length in the setup sheet follows the clips you add
    page.fill('#subject', 'Riya weds Arjun'); page.get_by_role('button', name='Show formats').click(); page.wait_for_selector('#screen-formats')
    page.locator('.fmt-card', has_text='Journey teaser').get_by_role('button', name='Use this format').click(); page.wait_for_selector('#setup-sheet')
    auto = page.locator('#setup-sheet [role=radio]', has_text='Auto')
    c.ok('30 s' in auto.inner_text(), 'Auto shows the format length before clips: ' + auto.inner_text())
    pick(page, lambda: page.locator('#setup-sheet').get_by_role('button', name='Add clips').click(), [media('clip_a.mp4'), media('photo.jpg')])
    page.wait_for_function("document.querySelectorAll('#setup-sheet .pick-thumb').length === 2", timeout=30000)
    page.wait_for_timeout(200)
    label = auto.inner_text()
    secs = int(''.join(ch for ch in label if ch.isdigit()) or 0)
    c.ok(0 < secs < 30, 'Auto shortens for 2 clips: ' + label)
    page.locator('#setup-sheet').get_by_role('button', name='Make my reel').click()
    page.wait_for_selector('#screen-editor', timeout=120000)
    dur = page.evaluate('window.__rs.mods.model.duration(window.__rs.app.store.project)')
    c.ok(abs(dur - secs) <= 1.5, 'reel length matches the Auto label (%.1f vs %d)' % (dur, secs))
    photo_uses = page.evaluate("() => { const p = window.__rs.app.store.project; const ids = p.clips.map(c => c.media).filter(Boolean); const im = ids.filter(id => window.__rs.mods.media.getItem(id)?.type === 'image'); return im.length; }")
    c.ok(photo_uses == 1, 'the photo is used once (%d)' % photo_uses)

    # 3. toasts don't pile up and stay clear of the editor tools
    page.evaluate("() => { for (const t of document.querySelectorAll('.toast')) t.remove(); }")
    page.get_by_role('button', name='Back').first.click(); page.wait_for_selector('#screen-home')
    page.get_by_role('button', name='Free edit').click(); page.wait_for_selector('#screen-editor')
    page.evaluate('document.activeElement && document.activeElement.blur()')
    for _ in range(4):
        page.keyboard.press('s'); page.wait_for_timeout(60)
    n = page.locator('.toast').count()
    c.ok(n <= 2, 'at most 2 toasts at once (%d)' % n)
    tb = page.locator('#toolbar').bounding_box(); tw = page.locator('.toasts').bounding_box()
    c.ok(tw['y'] + tw['height'] <= tb['y'] + 1, 'toasts sit above the tool bar (%.0f <= %.0f)' % (tw['y'] + tw['height'], tb['y']))
    page.evaluate("() => { for (const t of document.querySelectorAll('.toast')) t.remove(); }")

    # 4. a new text is visible in the paused preview right where it was added
    pick(page, lambda: page.get_by_role('button', name='Add clips').first.click(), [media('photo.jpg')])
    page.wait_for_function('window.__rs.app.store.project.clips.length === 1', timeout=20000)
    page.evaluate('window.__rs.editor.seek(1)'); page.wait_for_timeout(500)
    before = page.evaluate(REGION, [0.3, 0.38, 0.7, 0.46])
    page.keyboard.press('Escape')
    tool(page, 'Text'); page.wait_for_timeout(600)
    after = page.evaluate(REGION, [0.3, 0.38, 0.7, 0.46])
    c.ok(diff(before, after) > 6, 'new text shows in the paused preview (pixel change %.1f)' % diff(before, after))
    page.keyboard.press('Escape'); page.keyboard.press('Escape')

    # 5. fade fields fit side by side on a phone
    pick(page, lambda: tool(page, 'Add clips'), [media('clip_a.mp4')])
    page.wait_for_function('window.__rs.app.store.project.clips.length === 2', timeout=20000)
    page.locator('.tl-clip').nth(1).click(); tool(page, 'Volume')
    r = page.evaluate("""() => { const vw = innerWidth; const f = ['#f-fadein', '#f-fadeout'].map(s => document.querySelector(s).closest('.numfield'));
      const rects = f.map(e => e.getBoundingClientRect()); const kids = f.map(e => [...e.querySelectorAll('button, input')].map(k => k.getBoundingClientRect()).filter(q => q.width > 0));
      const inside = kids.every((ks, i) => ks.every(k => k.left >= rects[i].left - 1 && k.right <= rects[i].right + 1));
      const apart = rects[0].right <= rects[1].left + 1 || rects[1].top >= rects[0].bottom - 1;
      return { inside, apart, onscreen: kids.flat().every(k => k.right <= vw + 1 && k.left >= -1) }; }""")
    c.ok(r['inside'] and r['apart'] and r['onscreen'], 'fade in / fade out controls do not overlap or run off screen ' + repr(r))
    page.keyboard.press('Escape'); page.keyboard.press('Escape')

    # 6. export progress names the destination properly
    page.get_by_role('button', name='Export', exact=True).click(); page.wait_for_timeout(300)
    if page.get_by_role('button', name='Export anyway').count():
        page.get_by_role('button', name='Export anyway').click()
    page.get_by_role('button', name='Export video').click()
    page.wait_for_selector('.export-title', timeout=10000)
    c.ok('Instagram Reel' in page.inner_text('.export-title'), 'progress title says Instagram Reel: ' + page.inner_text('.export-title'))
    page.get_by_role('button', name='Cancel').click(); page.wait_for_timeout(300)
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()

    # 7. the brand watermark is not drawn over the brand end card (renderer)
    b, page, errors = open_app(p, viewport=(800, 900))
    page.wait_for_function("window.__rs && window.__rs.mods.render", timeout=8000)
    r = page.evaluate("""async () => { const { media, model, render } = window.__rs.mods;
      const cv0 = document.createElement('canvas'); cv0.width = 200; cv0.height = 200; const x = cv0.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 200, 200);
      const blob = await new Promise(r => cv0.toBlob(r, 'image/png')); media.restoreItem({ id: 'wm', type: 'image', w: 200, h: 200, name: 'wm.png' }, blob); await media.imageBitmap('wm');
      const cv = document.createElement('canvas'), R = render.createRenderer(cv), src = render.simpleSource();
      src.brand = { logo: 'wm', watermark: { on: true, corner: 'tr', opacity: 1, size: 0.16 } };
      const mk = end => { const p = model.newProject({}); p.clips.push(model.newClip(null, { kind: 'card', dur: 2, color: '#102030', label: end ? 'End card' : 'Card', endCard: end })); return p; };
      const corner = () => { const d = cv.getContext('2d').getImageData(Math.round(cv.width * 0.80), Math.round(cv.height * 0.14), 6, 6).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4) / 3; };
      R.render(mk(false), 1, src, { scale: 0.25 }); const normal = corner();
      R.render(mk(true), 1, src, { scale: 0.25 }); const end = corner();
      return { normal, end }; }""")
    c.ok(r['normal'] > 200, 'watermark drawn on ordinary clips (%.0f)' % r['normal'])
    c.ok(r['end'] < 80, 'no watermark on the end card (%.0f)' % r['end'])
    c.ok(not errors, 'renderer: no console errors ' + repr(errors[:3]))
    b.close()
c.done()
