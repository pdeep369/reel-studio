"""Editor: six big buttons, sub-rows, Done, labelled timeline rows, big play, Export label, first-run tips."""
from harness import open_app, Check, sync_playwright, media, tool
c = Check('dock')
ROOT = ['Add', 'Edit', 'Audio', 'Text', 'Stickers', 'Effects']

def names(page):
    return page.eval_on_selector_all('#toolbar button', 'els => els.map(e => e.textContent.trim())')

def pick(page, opener, files):
    with page.expect_file_chooser() as fc:
        opener()
    fc.value.set_files(files)

with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(360, 780), mobile=True)
    page.wait_for_selector('#screen-home')
    page.locator('.mini-tools').get_by_role('button', name='Free edit').click()
    page.wait_for_selector('#screen-editor')
    c.ok(names(page) == ROOT, 'six big buttons ' + repr(names(page)))
    r = page.evaluate("""() => { const t = document.querySelector('#toolbar'); const bs = [...t.querySelectorAll('button')].map(b => b.getBoundingClientRect());
      return { overflow: t.scrollWidth > t.clientWidth + 1, rows: new Set(bs.map(b => Math.round(b.top))).size, minH: Math.min(...bs.map(b => b.height)), minW: Math.min(...bs.map(b => b.width)),
               cut: [...t.querySelectorAll('button span:not(.ic)')].some(s => s.scrollWidth > s.clientWidth + 1) }; }""")
    c.ok(not r['overflow'] and r['rows'] == 1, 'all six fit in one row at 360 px %r' % r)
    c.ok(r['minH'] >= 44 and r['minW'] >= 44, 'each button is a big target %r' % r)
    c.ok(not r['cut'], 'no label is cut off')
    # Add > Add clips
    tool(page, 'Add')
    c.ok(names(page) == ['Back', 'Add clips', 'Picture in picture'], 'Add opens its row ' + repr(names(page)))
    pick(page, lambda: tool(page, 'Add clips'), [media('clip_a.mp4'), media('photo.jpg')])
    page.wait_for_function('window.__rs.app.store.project.clips.length === 2', timeout=20000)
    page.wait_for_timeout(300)
    c.ok(names(page) == ROOT, 'back to the six buttons after adding ' + repr(names(page)))
    # Edit selects the clip under the playhead
    page.evaluate('window.__rs.editor.seek(0.5)')
    tool(page, 'Edit')
    sel = page.evaluate('window.__rs.app.store.sel')
    first = page.evaluate('window.__rs.app.store.project.clips[0].id')
    c.ok(sel and sel['kind'] == 'clip' and sel['id'] == first, 'Edit picks the clip under the playhead')
    nm = names(page)
    c.ok(nm[0] == 'Done' and 'Speed' in nm and 'Split' in nm, 'clip tools with Done first ' + repr(nm[:5]))
    tool(page, 'Done')
    c.ok(page.evaluate('window.__rs.app.store.sel') is None and names(page) == ROOT, 'Done clears the selection')
    # Text > Add text
    tool(page, 'Text')
    c.ok(names(page) == ['Back', 'Add text', 'Captions'], 'Text row ' + repr(names(page)))
    tool(page, 'Add text')
    c.ok(page.evaluate("window.__rs.app.store.project.overlays.some(o => o.type === 'text')"), 'Add text adds a text')
    page.keyboard.press('Escape'); page.keyboard.press('Escape'); page.wait_for_timeout(150)
    # Effects > Format
    tool(page, 'Effects')
    c.ok(names(page) == ['Back', 'Add effect', 'Filters', 'Format'], 'Effects row ' + repr(names(page)))
    tool(page, 'Format')
    c.ok(page.inner_text('#panel .panel-head h2').strip() == 'Format', 'Format panel opens')
    page.keyboard.press('Escape'); page.wait_for_timeout(100)
    c.ok(names(page) == ROOT, 'Escape returns to the six buttons')
    tool(page, 'Effects'); tool(page, 'Back')
    c.ok(names(page) == ROOT, 'Back returns to the six buttons')
    # labelled rows
    labels = page.eval_on_selector_all('.tl-lab', 'els => els.map(e => e.textContent.trim())')
    c.ok(labels[:2] == ['Video', 'Text'], 'timeline rows are labelled ' + repr(labels))
    # big play in the middle, Export written out
    pb = page.locator('#play').bounding_box(); tr = page.locator('.transport').bounding_box()
    mid = pb['x'] + pb['width'] / 2
    c.ok(pb['width'] >= 48 and pb['height'] >= 48, 'big play button %r' % pb)
    c.ok(tr['x'] + tr['width'] / 3 <= mid <= tr['x'] + 2 * tr['width'] / 3, 'play sits in the middle')
    ex = page.locator('#export-btn')
    c.ok(ex.is_visible() and ex.inner_text().strip() == 'Export', 'Export is written on the button')
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()

    # music row label
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True)
    page.get_by_role('button', name='Free edit').click(); page.wait_for_selector('#screen-editor')
    pick(page, lambda: page.get_by_role('button', name='Add clips').first.click(), [media('photo.jpg')])
    page.wait_for_function('window.__rs.app.store.project.clips.length === 1', timeout=20000)
    tool(page, 'Audio')
    pick(page, lambda: page.locator('#panel').get_by_role('button', name='Add music from this device').click(), [media('song.mp3')])
    page.wait_for_function('window.__rs.app.store.project.audio.length === 1', timeout=20000)
    page.wait_for_timeout(300)
    labels = page.eval_on_selector_all('.tl-lab', 'els => els.map(e => e.textContent.trim())')
    c.ok('Music' in labels, 'music row labelled ' + repr(labels))
    b.close()

    # first-run tips
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True, tips=True)
    page.get_by_role('button', name='Free edit').click(); page.wait_for_selector('#screen-editor')
    page.wait_for_selector('.coach', timeout=4000)
    c.ok('1 of 3' in page.inner_text('.coach'), 'tips start at step 1')
    page.locator('.coach').get_by_role('button', name='Next').click()
    c.ok('2 of 3' in page.inner_text('.coach'), 'step 2')
    page.locator('.coach').get_by_role('button', name='Next').click()
    c.ok('3 of 3' in page.inner_text('.coach') and page.locator('.coach').get_by_role('button', name='Got it').count() == 1, 'step 3 ends with Got it')
    page.locator('.coach').get_by_role('button', name='Got it').click()
    c.ok(page.locator('.coach').count() == 0, 'tips close')
    page.get_by_role('button', name='Back').first.click(); page.wait_for_selector('#screen-home')
    page.get_by_role('button', name='Free edit').click(); page.wait_for_selector('#screen-editor'); page.wait_for_timeout(800)
    c.ok(page.locator('.coach').count() == 0, 'tips show only the first time')
    page.get_by_role('button', name='More', exact=True).click()
    page.get_by_role('button', name='Show tips').click()
    page.wait_for_selector('.coach', timeout=3000)
    page.keyboard.press('Escape'); page.wait_for_timeout(200)
    c.ok(page.locator('.coach').count() == 0, 'Escape closes the tips')
    c.ok(not errors, 'tips: no console errors ' + repr(errors[:3]))
    b.close()

    # storage blocked: tips still close and do not trap the editor
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True, tips=True, init_script="Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });")
    page.get_by_role('button', name='Free edit').click(); page.wait_for_selector('#screen-editor')
    page.wait_for_selector('.coach', timeout=4000)
    page.locator('.coach').get_by_role('button', name='Skip').click()
    c.ok(page.locator('.coach').count() == 0, 'Skip closes the tips even with storage blocked')
    page.get_by_role('button', name='Back').first.click(); page.wait_for_selector('#screen-home')
    page.get_by_role('button', name='Free edit').click(); page.wait_for_selector('#screen-editor'); page.wait_for_timeout(800)
    c.ok(page.locator('.coach').count() == 0, 'shown once per visit when storage is blocked')
    b.close()
c.done()
