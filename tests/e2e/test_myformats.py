"""My formats: save a reel's style from the editor, reuse it with new clips and words, survive reloads and clean-up."""
from harness import open_app, Check, sync_playwright, media
c = Check('myformats')

def pick(page, opener, files):
    with page.expect_file_chooser() as fc:
        opener()
    fc.value.set_files(files)

P = "() => { const p = window.__rs.app.store.project; return { clips: p.clips.length, media: p.clips.filter(c => c.kind !== 'card').length, texts: p.overlays.filter(o => o.type === 'text').map(o => o.text), dur: window.__rs.mods.model.duration(p), audio: p.audio.map(a => a.media) }; }"

with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True)
    page.fill('#subject', 'Recipe of Success session'); page.get_by_role('button', name='Show formats').click(); page.wait_for_selector('#screen-formats')
    c.ok(page.locator('.my-formats').count() == 0, 'no My formats row before saving one')
    page.locator('.fmt-card').first.get_by_role('button', name='Use this format').click(); page.wait_for_selector('#setup-sheet')
    pick(page, lambda: page.locator('#setup-sheet').get_by_role('button', name='Add clips').click(), [media('clip_a.mp4'), media('clip_b.mp4'), media('photo.jpg')])
    page.wait_for_function("document.querySelectorAll('#setup-sheet .pick-thumb').length === 3", timeout=30000)
    page.locator('#setup-sheet').get_by_role('radio', name='Built-in beat').click()
    page.locator('#setup-sheet').get_by_role('button', name='Make my reel').click(); page.wait_for_selector('#screen-editor', timeout=120000)
    page.wait_for_timeout(800)
    orig = page.evaluate(P)
    c.ok(len(orig['audio']) == 1 and orig['audio'][0], 'the saved reel has music')
    # save as my format
    page.get_by_role('button', name='More', exact=True).click()
    page.get_by_role('button', name='Save as my format').click()
    page.wait_for_selector('.sheet input')
    page.fill('.sheet input', 'Session promo style'); page.keyboard.press('Enter')
    page.wait_for_selector('.toast >> text=Saved to My formats', timeout=5000)
    c.ok(True, 'saved to My formats')
    # it shows at the top of the formats screen, and survives a reload
    page.get_by_role('button', name='Back').first.click(); page.wait_for_selector('#screen-home')
    page.reload(); page.wait_for_selector('#screen-home')
    page.get_by_role('button', name='Show formats').click(); page.wait_for_selector('#screen-formats')
    page.wait_for_selector('.my-formats .mf-card', timeout=5000)
    c.ok('Session promo style' in page.inner_text('.my-formats'), 'My formats row shows the saved style after a reload')
    # delete the original reel: the style keeps its music
    page.get_by_role('button', name='Back').first.click(); page.wait_for_selector('#screen-home')
    page.locator('[aria-label^="More for"]').first.click(); page.get_by_role('button', name='Delete').click()
    page.locator('.scrim:not(.closing) .sheet').get_by_role('button', name='Delete').click(); page.wait_for_timeout(800)
    kept = page.evaluate("async () => { const { getKV, hasMedia } = window.__rs.mods.storage; const list = await getKV('myFormats'); const ids = window.__rs.mods.myformats.templateMedia(list[0].tpl); const r = []; for (const id of ids) r.push(await hasMedia(id)); return { n: ids.length, all: r.every(Boolean) }; }")
    c.ok(kept['n'] >= 1 and kept['all'], 'the style keeps its music after the original reel is deleted %r' % kept)
    # use it with new clips and words
    page.get_by_role('button', name='Show formats').click(); page.wait_for_selector('#screen-formats')
    page.locator('.my-formats .mf-card').first.get_by_role('button', name='Use').click()
    page.wait_for_selector('#my-setup')
    c.ok(str(orig['media']) in page.inner_text('#my-setup'), 'setup says how many clips the style takes')
    pick(page, lambda: page.locator('#my-setup').get_by_role('button', name='Add clips').click(), [media('clip_b.mp4'), media('photo.jpg')])
    page.wait_for_function("document.querySelectorAll('#my-setup .pick-thumb').length === 2", timeout=30000)
    first = page.locator('#my-setup input[type=text]').first
    old = first.input_value()
    first.fill('Session 4')
    page.locator('#my-setup').get_by_role('button', name='Make my reel').click()
    page.wait_for_selector('#screen-editor', timeout=60000); page.wait_for_timeout(600)
    got = page.evaluate(P)
    c.ok(got['media'] == orig['media'] and got['clips'] == orig['clips'], 'same places filled with the new clips %r vs %r' % ((got['clips'], got['media']), (orig['clips'], orig['media'])))
    c.ok('Session 4' in got['texts'] and old not in got['texts'], 'the changed words are used')
    c.ok(abs(got['dur'] - orig['dur']) < 0.05, 'same length as the saved reel (%.2f vs %.2f)' % (got['dur'], orig['dur']))
    c.ok(got['audio'] == orig['audio'], 'same music')
    c.ok(page.evaluate("window.__rs.mods.issues.checkProject(window.__rs.app.store.project, { items: window.__rs.app.store.items }).filter(i => i.code === 'missing').length") == 0, 'nothing missing')
    # delete the style
    page.get_by_role('button', name='Back').first.click(); page.wait_for_selector('#screen-home')
    page.get_by_role('button', name='Show formats').click(); page.wait_for_selector('#screen-formats')
    page.locator('.my-formats .mf-card').first.get_by_role('button', name='More for Session promo style').click()
    page.get_by_role('button', name='Delete').click(); page.locator('.scrim:not(.closing) .sheet').get_by_role('button', name='Delete').click()
    page.wait_for_timeout(500)
    c.ok(page.locator('.my-formats').count() == 0, 'deleting removes the style')
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
