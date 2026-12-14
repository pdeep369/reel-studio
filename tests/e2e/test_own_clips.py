"""Formats previewed with your own clips: strips, the preview sheet, the setup sheet and Try another format."""
from harness import open_app, Check, sync_playwright, media
c = Check('own_clips')

SIG = """() => { const cv = document.querySelector('.fmt-card canvas'); const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; const out = []; for (let i = 0; i < d.length; i += 4 * 97) out.push(d[i], d[i + 1], d[i + 2]); return out; }"""

def pick(page, opener, files):
    with page.expect_file_chooser() as fc:
        opener()
    fc.value.set_files(files)

with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True)
    page.fill('#subject', 'Goa trip with friends')
    page.get_by_role('button', name='Show formats').click()
    page.wait_for_selector('#screen-formats'); page.wait_for_timeout(1500)
    demo = page.evaluate(SIG)
    pick(page, lambda: page.get_by_role('button', name='Preview with my clips').click(), [media('clip_a.mp4'), media('clip_b.mp4'), media('photo.jpg')])
    page.wait_for_selector('.own-bar >> text=Made with your 3 clips', timeout=30000)
    page.wait_for_function("[...document.querySelectorAll('.fmt-card canvas')].every(cv => cv.dataset.own === '1')", timeout=60000)
    own = page.evaluate(SIG)
    d = sum(abs(a - b2) for a, b2 in zip(demo, own)) / max(1, len(own))
    c.ok(d > 8, 'strips repainted from your clips (difference %.1f)' % d)
    # preview plays the real reel
    page.locator('.fmt-card').first.get_by_role('button', name='Preview', exact=True).click()
    page.wait_for_selector('.preview-sheet .pv-time', timeout=10000)
    t0 = page.inner_text('.preview-sheet .pv-time'); page.wait_for_timeout(1600); t1 = page.inner_text('.preview-sheet .pv-time')
    c.ok(t0 != t1, 'preview plays your clips (%s -> %s)' % (t0, t1))
    c.ok('your clips' in page.inner_text('.preview-sheet').lower(), 'preview says it uses your clips')
    page.keyboard.press('Escape'); page.wait_for_timeout(300)
    # chosen format starts with the clips already added
    page.locator('.fmt-card').first.get_by_role('button', name='Use this format').click()
    page.wait_for_selector('#setup-sheet')
    c.ok(page.locator('#setup-sheet .pick-thumb').count() == 3, 'setup sheet already has your 3 clips')
    page.locator('#setup-sheet').get_by_role('radio', name="Clips' own sound").click()
    page.locator('#setup-sheet').get_by_role('button', name='Make my reel').click()
    page.wait_for_selector('#screen-editor', timeout=120000)
    # Try another format shows strips made with the reel's clips
    page.get_by_role('button', name='More', exact=True).click()
    page.get_by_role('button', name='Try another format').click()
    page.wait_for_selector('#another-sheet .fmt-row canvas')
    page.wait_for_function("[...document.querySelectorAll('#another-sheet .fmt-row canvas')].some(cv => cv.dataset.own === '1')", timeout=60000)
    c.ok(True, 'Try another format shows strips with your clips')
    page.keyboard.press('Escape')
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()

    # a file that can't be read does not break the cards
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True)
    page.fill('#subject', 'Holi with friends'); page.get_by_role('button', name='Show formats').click(); page.wait_for_selector('#screen-formats')
    pick(page, lambda: page.get_by_role('button', name='Preview with my clips').click(), [media('clip_a.mp4'), media('broken.mp4')])
    page.wait_for_selector('.own-bar >> text=Made with your 1 clip', timeout=30000)
    page.wait_for_function("[...document.querySelectorAll('.fmt-card canvas')].every(cv => cv.dataset.own === '1')", timeout=60000)
    c.ok(page.locator('.fmt-card').count() == 6, 'all six cards still show')
    page.get_by_role('button', name='Clear my clips').click()
    page.wait_for_function("[...document.querySelectorAll('.fmt-card canvas')].every(cv => cv.dataset.own !== '1')", timeout=20000)
    c.ok(page.get_by_role('button', name='Preview with my clips').count() == 1, 'clearing goes back to the coloured previews')
    pe = [e for e in errors if e.startswith('pageerror')]
    c.ok(not pe, 'no page errors ' + repr(pe[:3]))
    b.close()
c.done()
