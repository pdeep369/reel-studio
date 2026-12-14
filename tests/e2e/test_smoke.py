from harness import open_app, Check, sync_playwright
c = Check('smoke')
with sync_playwright() as p:
    b, page, errors = open_app(p)
    page.wait_for_timeout(800)
    c.ok(page.title() == 'Reel Studio', 'title is Reel Studio')
    c.ok(page.evaluate("document.querySelector('#app') && document.querySelector('#app').children.length > 0"), '#app has content')
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
c.done()
