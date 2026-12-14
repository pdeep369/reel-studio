import json, os, subprocess, tempfile
from harness import open_app, Check, sync_playwright, media
c = Check('ui_export')
OUT = tempfile.mkdtemp()

def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height:format=duration', '-of', 'json', path], capture_output=True, text=True)
    return json.loads(r.stdout or '{}')

def pick(page, opener, files):
    with page.expect_file_chooser() as fc:
        opener()
    fc.value.set_files(files)

with sync_playwright() as p:
    b, page, errors = open_app(p, viewport=(1280, 800))
    page.wait_for_selector('#screen-home')
    page.get_by_role('button', name='Free edit').click()
    page.wait_for_selector('#screen-editor')
    pick(page, lambda: page.get_by_role('button', name='Add clips').first.click(), [media('clip_a.mp4'), media('photo.jpg')])
    page.wait_for_function('window.__rs.app.store.project.clips.length === 2', timeout=20000)
    page.locator('#toolbar').get_by_role('button', name='Text', exact=True).click()
    page.fill('#t-text', 'Export day')
    page.keyboard.press('Escape'); page.keyboard.press('Escape')
    page.locator('#toolbar').get_by_role('button', name='Audio', exact=True).click()
    pick(page, lambda: page.locator('#panel').get_by_role('button', name='Add music from this device').click(), [media('song.mp3')])
    page.wait_for_function('window.__rs.app.store.project.audio.length === 1', timeout=15000)
    page.keyboard.press('Escape')
    # export through the UI
    page.get_by_role('button', name='Export', exact=True).click()
    page.wait_for_selector('#export-sheet')
    if page.get_by_role('button', name='Export anyway').count():
        page.get_by_role('button', name='Export anyway').click()
    page.locator('#export-sheet').get_by_role('radio', name='Instagram Reel').click()
    page.locator('#export-sheet').get_by_role('button', name='Export video').click()
    page.wait_for_selector('#export-progress', timeout=10000)
    c.ok(True, 'progress shown')
    page.wait_for_selector('#export-result video', timeout=120000)
    c.ok(page.get_by_role('button', name='Save video').count() == 1, 'result shows the video and Save video')
    with page.expect_download() as dl:
        page.get_by_role('button', name='Save video').click()
    path = os.path.join(OUT, dl.value.suggested_filename); dl.value.save_as(path)
    pr = probe(path); st = {s['codec_type']: s for s in pr.get('streams', [])}
    c.ok(path.endswith('.mp4') and st.get('video', {}).get('codec_name') == 'h264' and st.get('audio', {}).get('codec_name') == 'aac', 'H.264 + AAC MP4 ' + repr({k: v.get('codec_name') for k, v in st.items()}))
    c.ok(st.get('video', {}).get('width') == 1080 and st.get('video', {}).get('height') == 1920, '1080 x 1920')
    with page.expect_download() as dl2:
        page.get_by_role('button', name='Save cover').click()
    c.ok(dl2.value.suggested_filename.endswith('.jpg'), 'cover JPG saved')
    page.get_by_role('button', name='Copy caption').click()
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    # project file
    want = page.evaluate("""() => { const p = window.__rs.app.store.project; return { clips: p.clips.length, text: p.overlays.filter(o => o.type === 'text').map(o => o.text), audio: p.audio.length } }""")
    page.get_by_role('button', name='More', exact=True).click()
    with page.expect_download() as dl3:
        page.get_by_role('button', name='Save project file').click()
    proj = os.path.join(OUT, dl3.value.suggested_filename); dl3.value.save_as(proj)
    c.ok(proj.endswith('.reelproj') and os.path.getsize(proj) > 100000, 'project file saved with media (%d bytes)' % os.path.getsize(proj))
    c.ok(not errors, 'no console errors ' + repr(errors[:3]))
    b.close()
    # a fresh browser profile opens it
    b, page, errors = open_app(p, viewport=(390, 844), mobile=True)
    page.wait_for_selector('#screen-home')
    pick(page, lambda: page.get_by_role('button', name='Open project file').click(), [proj])
    page.wait_for_selector('#screen-editor', timeout=30000)
    got = page.evaluate("""() => { const p = window.__rs.app.store.project, M = window.__rs.mods.media; return { clips: p.clips.length, text: p.overlays.filter(o => o.type === 'text').map(o => o.text), audio: p.audio.length,
      media: p.clips.concat(p.audio).every(x => !x.media || (M.getItem(x.media) && M.getItem(x.media).blob.size > 0)) } }""")
    c.ok(got['clips'] == want['clips'] and got['text'] == want['text'] and got['audio'] == want['audio'], 'same clips, text and audio ' + repr(got))
    c.ok(got['media'], 'every clip and song is present')
    page.evaluate('window.__rs.editor.seek(1)'); page.wait_for_timeout(1200)
    c.ok(page.evaluate("() => { const r = window.__rs.editor.player.lastResult; return r && !r.missingMedia; }"), 'preview finds all media')
    # reload mid-edit restores the project
    page.locator('.tl-ov').first.click()
    page.locator('#toolbar').get_by_role('button', name='Edit', exact=True).click()
    page.fill('#t-text', 'Edited after opening')
    page.wait_for_function("document.querySelector('.saved') && document.querySelector('.saved').textContent === 'Saved'", timeout=5000)
    page.reload(); page.wait_for_selector('#screen-editor', timeout=15000)
    c.ok(page.evaluate("() => window.__rs.app.store.project.overlays.some(o => o.text === 'Edited after opening')"), 'reload restores the latest edit')
    c.ok(not errors, 'fresh profile: no console errors ' + repr(errors[:3]))
    b.close()
c.done()
