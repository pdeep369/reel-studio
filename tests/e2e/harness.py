"""Shared Playwright harness: serves dist/ on localhost:8790 and opens the app."""
import http.server, socketserver, threading, os, sys, json, time, functools, re
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIST = os.path.join(ROOT, 'dist')
MEDIA = os.path.join(ROOT, 'tests', 'media', 'out')
PORT = 8790
_server = None

class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

def serve():
    global _server
    if _server:
        return
    handler = functools.partial(_Quiet, directory=DIST)
    socketserver.TCPServer.allow_reuse_address = True
    _server = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), handler)
    threading.Thread(target=_server.serve_forever, daemon=True).start()

def open_app(p, viewport=(390, 844), path='/', storage_state=None, mobile=False, init_script=None, tips=False):
    """Returns (browser, page, errors). errors collects console errors + page errors."""
    serve()
    browser = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    ctx = browser.new_context(viewport={'width': viewport[0], 'height': viewport[1]},
                              accept_downloads=True, has_touch=mobile, is_mobile=mobile)
    page = ctx.new_page()
    if not tips:
        page.add_init_script("try { localStorage.setItem('rs.tips.editor', '1'); } catch (e) {}")
    if init_script:
        page.add_init_script(init_script)
    errors = []
    def _con(m):
        if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_' not in m.text:
            errors.append('console: ' + m.text)
    page.on('console', _con)
    page.route(re.compile(r'https?://(fonts\.googleapis|fonts\.gstatic)\.com/.*'), lambda r: r.abort())
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.goto(f'http://localhost:{PORT}{path}')
    return browser, page, errors

def media(name):
    return os.path.join(MEDIA, name)

class Check:
    """Tiny assertion collector so one run reports every failing expectation."""
    def __init__(self, name):
        self.name, self.fails, self.passes = name, [], 0
    def ok(self, cond, label):
        if cond:
            self.passes += 1
            print('  PASS', label)
        else:
            self.fails.append(label)
            print('  FAIL', label)
    def done(self):
        print(f'{self.name}: {self.passes} passed, {len(self.fails)} failed')
        sys.exit(1 if self.fails else 0)

# Editor tools: the six big buttons open short rows; selections show Done first.
GROUPS = {'Add clips': 'Add', 'Picture in picture': 'Add', 'Add text': 'Text', 'Captions': 'Text', 'Add effect': 'Effects', 'Filters': 'Effects', 'Format': 'Effects'}

def tool(page, name):
    tb = page.locator('#toolbar')
    if tb.get_by_role('button', name=name, exact=True).count() == 0:
        if name in GROUPS:
            for leave in ('Done', 'Back'):
                if tb.get_by_role('button', name=leave, exact=True).count():
                    tb.get_by_role('button', name=leave, exact=True).click(); page.wait_for_timeout(80)
            tb.get_by_role('button', name=GROUPS[name], exact=True).click(); page.wait_for_timeout(120)
    tb.get_by_role('button', name=name, exact=True).click()
    page.wait_for_timeout(200)
