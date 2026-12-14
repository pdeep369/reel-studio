"""Home: mic in the subject box, recent reels as covers, small tool buttons."""
from harness import open_app, Check, sync_playwright, media
c = Check('home2')

FAKE_OK = """window.webkitSpeechRecognition = class { start() { setTimeout(() => { this.onstart && this.onstart();
  const alt = [{ transcript: 'Diwali party at the society', confidence: 0.9 }]; alt.isFinal = true;
  this.onresult && this.onresult({ resultIndex: 0, results: [alt] }); this.onend && this.onend(); }, 60); }
  stop() { this.onend && this.onend(); } abort() { this.onend && this.onend(); } }; window.SpeechRecognition = undefined;"""
FAKE_DENIED = """window.webkitSpeechRecognition = class { start() { setTimeout(() => { this.onerror && this.onerror({ error: 'not-allowed' }); this.onend && this.onend(); }, 40); }
  stop() {} abort() {} }; window.SpeechRecognition = undefined;"""
NONE = "delete window.webkitSpeechRecognition; delete window.SpeechRecognition; window.webkitSpeechRecognition = undefined; window.SpeechRecognition = undefined;"

with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True, init_script=FAKE_OK)
    page.wait_for_selector('#screen-home')
    mic = page.locator('.hero-input').get_by_role('button', name='Speak the subject')
    c.ok(mic.count() == 1 and mic.is_visible(), 'mic button in the subject box')
    box = mic.bounding_box()
    c.ok(box and box['height'] >= 44 and box['width'] >= 44, 'mic is a big enough target %r' % box)
    mic.click()
    page.wait_for_function("document.querySelector('#subject').value === 'Diwali party at the society'", timeout=5000)
    c.ok(True, 'spoken words fill the subject')
    page.wait_for_timeout(200)
    c.ok(page.eval_on_selector('.cat-chip[aria-pressed="true"]', 'e => e.textContent.trim()') == 'Festival', 'Festival picked from the spoken subject')
    c.ok(page.locator('.hero-input').get_by_role('button', name='Speak the subject').count() == 1, 'mic back to idle after listening')
    # small buttons at the bottom
    names = page.eval_on_selector_all('.mini-tools button', 'els => els.map(e => e.textContent.trim())')
    c.ok(names == ['Free edit', 'Open project file', 'MOV → MP4', 'Brand kit'], 'four small buttons ' + repr(names))
    hs = page.eval_on_selector_all('.mini-tools button', 'els => els.map(e => e.getBoundingClientRect().height)')
    c.ok(all(hh >= 44 for hh in hs), 'small buttons are at least 44 px tall %r' % hs)
    y_tools = page.eval_on_selector('.mini-tools', 'e => e.getBoundingClientRect().top')
    y_reels = page.eval_on_selector('.covers, .projects', 'e => e.getBoundingClientRect().top')
    c.ok(y_tools > y_reels, 'tools sit below the reels, at the bottom')
    # a reel made here shows as a cover picture
    page.locator('.mini-tools').get_by_role('button', name='Free edit').click()
    page.wait_for_selector('#screen-editor')
    with page.expect_file_chooser() as fc:
        page.get_by_role('button', name='Add clips').first.click()
    fc.value.set_files([media('photo.jpg')])
    page.wait_for_function('window.__rs.app.store.project.clips.length === 1', timeout=20000)
    page.wait_for_timeout(1500)
    page.get_by_role('button', name='Back').first.click()
    page.wait_for_selector('#screen-home')
    page.wait_for_selector('.covers .cover', timeout=5000)
    src = page.eval_on_selector('.covers .cover img', 'e => e.getAttribute("src") || ""')
    c.ok(src.startswith('data:image/'), 'cover picture shown')
    w = page.eval_on_selector('.covers .cover img', 'e => e.naturalWidth')
    c.ok(w >= 160, 'cover picture is sharp enough (%d px wide)' % w)
    c.ok(page.locator('[aria-label^="More for"]').count() >= 1, 'reel menu still reachable')
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()

    b, page, errors = open_app(p, viewport=(390, 844), mobile=True, init_script=FAKE_DENIED)
    page.wait_for_selector('#screen-home')
    page.locator('.hero-input').get_by_role('button', name='Speak the subject').click()
    page.wait_for_selector('.toast', timeout=4000)
    c.ok('microphone' in page.inner_text('.toasts').lower(), 'denied mic explains itself: ' + page.inner_text('.toasts')[:80])
    c.ok(page.locator('.hero-input').get_by_role('button', name='Speak the subject').count() == 1, 'mic resets after a refusal')
    b.close()

    b, page, errors = open_app(p, viewport=(390, 844), mobile=True, init_script=NONE)
    page.wait_for_selector('#screen-home')
    c.ok(page.locator('.hero-input button:visible').count() == 0, 'no mic where the browser has no voice typing')
    page.fill('#subject', 'Holi with friends')
    c.ok(page.input_value('#subject') == 'Holi with friends', 'typing still works')
    b.close()
c.done()
