import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import frontend_serving


class FrontendServingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / '.vite').mkdir()
        manifest = {
            'index.html': {'file':'static/landing-a1.js','css':['static/shared-a1.css'],'isEntry':True},
            'admin.html': {'file':'static/admin-b2.js','css':['static/shared-a1.css'],'isEntry':True,'imports':['chunk.js']},
            'chunk.js': {'file':'static/chunk-c3.js'},
        }
        (self.root / '.vite' / 'manifest.json').write_text(json.dumps(manifest), encoding='utf-8')
        for name in ['static/landing-a1.js','static/admin-b2.js','static/shared-a1.css','static/chunk-c3.js']:
            path=self.root/name; path.parent.mkdir(parents=True,exist_ok=True); path.write_text('safe',encoding='utf-8')
        (self.root/'index.html').write_text('<div id="root"></div>',encoding='utf-8')
        (self.root/'admin.html').write_text('<div id="root"></div>',encoding='utf-8')
        self.patch = patch.object(frontend_serving, 'DIST_DIR', self.root); self.patch.start()

    def tearDown(self):
        self.patch.stop(); self.temp.cleanup()

    def test_page_switch_defaults_to_react_and_allowlist_is_explicit(self):
        self.assertTrue(frontend_serving.enabled('admin', {}))
        self.assertFalse(frontend_serving.enabled('admin', {'MYFOREVER_REACT_PAGES': ''}))
        self.assertTrue(frontend_serving.enabled('admin', {'MYFOREVER_REACT_PAGES':'landing, admin'}))
        self.assertEqual(frontend_serving.page_path('admin').read_text(), '<div id="root"></div>')

    def test_manifest_limits_files_and_public_closure(self):
        self.assertEqual(frontend_serving.asset_path('/static/landing-a1.js').read_text(), 'safe')
        self.assertIsNone(frontend_serving.asset_path('/static/not-in-manifest.js'))
        self.assertIsNone(frontend_serving.asset_path('/static/%2e%2e/admin.html'))
        self.assertTrue(frontend_serving.is_public_asset('/static/landing-a1.js'))
        self.assertFalse(frontend_serving.is_public_asset('/static/admin-b2.js'))
        self.assertFalse(frontend_serving.is_public_asset('/static/chunk-c3.js'))
        self.assertTrue(frontend_serving.is_public_asset('/static/shared-a1.css'))

    def test_missing_manifest_does_not_allow_static_files(self):
        (self.root/'.vite'/'manifest.json').unlink()
        self.assertEqual(frontend_serving.static_files(), (set(), set()))
        self.assertIsNone(frontend_serving.asset_path('/static/landing-a1.js'))
        self.assertIsNone(frontend_serving.page_path('landing'))

    def test_http_route_auth_and_legacy_default(self):
        import base64
        import threading
        from http.server import ThreadingHTTPServer
        from urllib.error import HTTPError
        from urllib.request import Request, urlopen
        import server
        (self.root / 'index.html').write_text('<html>react-landing</html>', encoding='utf-8')
        (self.root / 'admin.html').write_text('<html>react-admin</html>', encoding='utf-8')
        http = ThreadingHTTPServer(('127.0.0.1', 0), server.FileHandler)
        http.password = 'test-password'
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        base = f'http://127.0.0.1:{http.server_port}'
        token = 'Basic ' + base64.b64encode(b'admin:test-password').decode()
        try:
            with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES':'landing,admin'}):
                self.assertIn(b'react-landing', urlopen(base + '/', timeout=3).read())
                self.assertEqual(urlopen(base + '/static/landing-a1.js', timeout=3).status, 200)
                with self.assertRaises(HTTPError) as private_asset_denied:
                    urlopen(base + '/static/admin-b2.js', timeout=3)
                self.assertEqual(private_asset_denied.exception.code, 401)
                private_asset = Request(base + '/static/admin-b2.js', headers={'Authorization': token})
                self.assertEqual(urlopen(private_asset, timeout=3).status, 200)
                # Traversal needs auth first (no existence oracle), then is still refused.
                with self.assertRaises(HTTPError) as traversal:
                    urlopen(base + '/static/%2e%2e/admin.html', timeout=3)
                self.assertEqual(traversal.exception.code, 401)
                traversal.exception.close()
                with self.assertRaises(HTTPError) as traversal_authed:
                    urlopen(Request(base + '/static/%2e%2e/admin.html', headers={'Authorization': token}), timeout=3)
                self.assertEqual(traversal_authed.exception.code, 404)
                traversal_authed.exception.close()
                with self.assertRaises(HTTPError) as denied:
                    urlopen(base + '/admin', timeout=3)
                self.assertEqual(denied.exception.code, 401)
                request = Request(base + '/admin', headers={'Authorization': token})
                self.assertIn(b'react-admin', urlopen(request, timeout=3).read())
                # Host and Dev use the React admin entry when their staged page flag is enabled.
                with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES':'landing,admin,host,dev'}):
                    for path in ('/host','/host/new','/host/existing','/deployed/a1','/dev'):
                        response = urlopen(Request(base + path, headers={'Authorization': token}), timeout=3)
                        self.assertIn(b'react-admin', response.read(), path)
            with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES':''}):
                self.assertIn(b'Your files', urlopen(base + '/', timeout=3).read())
        finally:
            http.shutdown(); http.server_close(); thread.join(timeout=2)

    def test_unsupported_extensions_are_never_served(self):
        manifest = json.loads((self.root/'.vite'/'manifest.json').read_text())
        manifest['index.html']['assets'] = ['static/page.html', 'static/icon.svg']
        (self.root/'.vite'/'manifest.json').write_text(json.dumps(manifest), encoding='utf-8')
        for name in ('page.html', 'icon.svg'):
            (self.root/'static'/name).write_text('<script>alert(1)</script>', encoding='utf-8')
            self.assertIsNone(frontend_serving.asset_path('/static/' + name))
        self.assertEqual(frontend_serving.asset_content_type(Path('a.js')), 'text/javascript; charset=utf-8')

    def _serve(self):
        import threading
        from http.server import ThreadingHTTPServer
        import server
        http = ThreadingHTTPServer(('127.0.0.1', 0), server.FileHandler)
        http.password = 'test-password'
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (http.shutdown(), http.server_close(), thread.join(timeout=2)))
        return f'http://127.0.0.1:{http.server_port}'

    def _status(self, url, auth=False, cookie=None):
        import base64
        from urllib.error import HTTPError
        from urllib.request import Request, urlopen
        headers = {'Authorization': 'Basic ' + base64.b64encode(b'admin:test-password').decode()} if auth else {}
        if cookie:
            headers['Cookie'] = cookie
        try:
            with urlopen(Request(url, headers=headers), timeout=3) as response:
                return response.status, response.headers, response.read()
        except HTTPError as error:
            return error.code, error.headers, error.read()

    def test_static_route_is_closed_when_react_pages_are_disabled(self):
        base = self._serve()
        with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES': ''}):
            self.assertEqual(self._status(base + '/static/landing-a1.js')[0], 401)
            self.assertEqual(self._status(base + '/static/landing-a1.js', auth=True)[0], 404)
        with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES': 'admin'}):
            # Landing assets are public only while the React landing page is enabled.
            self.assertEqual(self._status(base + '/static/landing-a1.js')[0], 401)
            self.assertEqual(self._status(base + '/static/landing-a1.js', auth=True)[0], 200)
            # Unknown names need auth first, so they do not reveal which admin files exist.
            self.assertEqual(self._status(base + '/static/nope.js')[0], 401)

    def test_react_pages_keep_security_headers_and_assets_are_cacheable(self):
        base = self._serve()
        with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES': 'landing,admin'}):
            status, headers, _ = self._status(base + '/static/landing-a1.js')
            self.assertEqual(status, 200)
            self.assertEqual(headers.get_all('Cache-Control'), ['private, max-age=31536000, immutable'])
            self.assertEqual(headers.get_all('X-Content-Type-Options'), ['nosniff'])
            self.assertEqual(headers.get('Content-Security-Policy'), "default-src 'none'")
            self.assertEqual(headers.get('Content-Type'), 'text/javascript; charset=utf-8')
            status, headers, _ = self._status(base + '/')
            self.assertEqual(headers.get_all('Cache-Control'), ['no-store'])
            self.assertIn("connect-src 'self';", headers.get('Content-Security-Policy'))
            for path in ('/home', '/admin', '/admin/login', '/agentic', '/?view=agentic'):
                self.assertEqual(self._status(base + path)[0], 401, path)
                status, headers, body = self._status(base + path, auth=True)
                self.assertEqual(status, 200, path)
                self.assertIn(b'<div id="root"></div>', body)
                self.assertIn("connect-src 'self' ws: wss:", headers.get('Content-Security-Policy'))
                self.assertEqual(headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin')

    def test_missing_build_falls_back_to_legacy_pages(self):
        (self.root/'.vite'/'manifest.json').unlink()
        base = self._serve()
        with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES': 'landing,admin'}):
            status, _, body = self._status(base + '/')
            self.assertEqual(status, 200)
            self.assertIn(b'Your files', body)
            status, _, body = self._status(base + '/admin', auth=True)
            self.assertEqual(status, 200)
            self.assertNotIn(b'<div id="root"></div>', body)
            # /home has no classic page: it falls back to the classic workspace.
            status, _, body = self._status(base + '/home', auth=True)
            self.assertEqual(status, 200)
            self.assertNotIn(b'<div id="root"></div>', body)

    def test_capabilities_report_which_pages_react_serves(self):
        base = self._serve()
        env = {k: v for k, v in __import__('os').environ.items() if k not in ('MYFOREVER_REACT_PAGES', 'MYFOREVER_FRONTEND')}
        with patch.dict('os.environ', env, clear=True):
            caps = json.loads(self._status(base + '/api/capabilities', auth=True)[2])
            self.assertEqual((caps['reactAdmin'], caps['reactHost'], caps['reactDev']), (True, True, True))
            legacy = json.loads(self._status(base + '/api/capabilities', auth=True, cookie='myforever_ui=legacy')[2])
            self.assertEqual((legacy['reactAdmin'], legacy['reactHost'], legacy['reactDev']), (False, False, False))
        with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES': 'landing,admin'}):
            staged = json.loads(self._status(base + '/api/capabilities', auth=True)[2])
            self.assertEqual((staged['reactAdmin'], staged['reactHost'], staged['reactDev']), (True, False, False))

    def test_react_is_default_and_legacy_is_a_server_switch(self):
        self.assertEqual(frontend_serving.enabled_pages({}), set(frontend_serving.ALL_PAGES))
        self.assertEqual(frontend_serving.enabled_pages({'MYFOREVER_FRONTEND': 'legacy'}), set())
        self.assertEqual(frontend_serving.enabled_pages({'MYFOREVER_FRONTEND': 'Legacy '}), set())
        self.assertEqual(frontend_serving.enabled_pages({'MYFOREVER_REACT_PAGES': 'dev'}), {'dev'})
        self.assertEqual(frontend_serving.enabled_pages({'MYFOREVER_FRONTEND': 'legacy'}, 'react'), set(frontend_serving.ALL_PAGES))
        self.assertEqual(frontend_serving.enabled_pages({}, 'legacy'), set())

    def test_cookie_preference_parsing_and_redirect_targets(self):
        self.assertEqual(frontend_serving.preference_from_cookie('a=1; myforever_ui=legacy'), 'legacy')
        self.assertEqual(frontend_serving.preference_from_cookie('myforever_ui=react'), 'react')
        self.assertIsNone(frontend_serving.preference_from_cookie('myforever_ui=evil'))
        self.assertIsNone(frontend_serving.preference_from_cookie('"broken'))
        self.assertIsNone(frontend_serving.preference_from_cookie(None))
        self.assertEqual(frontend_serving.safe_switch_target('/deployed/a1'), '/deployed/a1')
        self.assertEqual(frontend_serving.safe_switch_target('/dev'), '/dev')
        self.assertEqual(frontend_serving.safe_switch_target('/home'), '/home')
        for bad in ('//evil.example', 'https://evil.example', '/admin/../x', '/api/list', '', None):
            self.assertEqual(frontend_serving.safe_switch_target(bad), '/admin', bad)

    def test_ui_switch_route_sets_cookie_and_selects_interface(self):
        import base64
        from urllib.request import HTTPRedirectHandler, Request, build_opener
        base = self._serve()
        token = 'Basic ' + base64.b64encode(b'admin:test-password').decode()

        class NoRedirect(HTTPRedirectHandler):
            def redirect_request(self, *args, **kwargs):
                return None
        opener = build_opener(NoRedirect)
        env = {k: v for k, v in __import__('os').environ.items() if k not in ('MYFOREVER_REACT_PAGES', 'MYFOREVER_FRONTEND')}
        with patch.dict('os.environ', env, clear=True):
            self.assertEqual(self._status(base + '/ui?mode=legacy')[0], 401)
            from urllib.error import HTTPError
            with self.assertRaises(HTTPError) as switched:
                opener.open(Request(base + '/ui?mode=legacy&next=/host/new', headers={'Authorization': token}), timeout=3)
            self.assertEqual(switched.exception.code, 303)
            self.assertEqual(switched.exception.headers.get('Location'), '/host/new')
            cookie = switched.exception.headers.get('Set-Cookie')
            self.assertIn('myforever_ui=legacy', cookie)
            self.assertIn('HttpOnly', cookie)
            switched.exception.close()
            with self.assertRaises(HTTPError) as offsite:
                opener.open(Request(base + '/ui?mode=react&next=//evil.example', headers={'Authorization': token}), timeout=3)
            self.assertEqual(offsite.exception.headers.get('Location'), '/admin')
            offsite.exception.close()
            self.assertEqual(self._status(base + '/ui?mode=nope', auth=True)[0], 400)
            # Default (no cookie, no env): React everywhere.
            self.assertIn(b'<div id="root"></div>', self._status(base + '/admin', auth=True)[2])
            # Cookie selects legacy for this browser only.
            legacy = Request(base + '/admin', headers={'Authorization': token, 'Cookie': 'myforever_ui=legacy'})
            with build_opener().open(legacy, timeout=3) as response:
                self.assertNotIn(b'<div id="root"></div>', response.read())
        with patch.dict('os.environ', {'MYFOREVER_FRONTEND': 'legacy'}):
            self.assertNotIn(b'<div id="root"></div>', self._status(base + '/admin', auth=True)[2])


class BuiltClientTests(unittest.TestCase):
    """Checks the local client/dist when it has been built; it is no longer committed."""

    def test_built_manifest_files_exist_and_public_closure_excludes_admin(self):
        dist = frontend_serving.DIST_DIR
        manifest = frontend_serving._manifest(dist)
        if manifest is None:
            self.skipTest('client/dist is not built; run bash scripts/build_client.sh')
        all_files, public_files = frontend_serving.static_files(dist)
        self.assertTrue(all_files)
        for name in all_files:
            self.assertTrue((dist / 'static' / name).is_file(), name)
        admin_entry = manifest['admin.html']['file'].removeprefix('static/')
        self.assertNotIn(admin_entry, public_files)
        self.assertIn(manifest['index.html']['file'].removeprefix('static/'), public_files)


if __name__ == '__main__':
    unittest.main()
