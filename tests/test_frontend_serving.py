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

    def test_page_switch_is_explicit_and_empty_by_default(self):
        self.assertFalse(frontend_serving.enabled('admin', {}))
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

    def _status(self, url, auth=False):
        import base64
        from urllib.error import HTTPError
        from urllib.request import Request, urlopen
        headers = {'Authorization': 'Basic ' + base64.b64encode(b'admin:test-password').decode()} if auth else {}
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
            for path in ('/admin', '/admin/login', '/agentic', '/?view=agentic'):
                self.assertEqual(self._status(base + path)[0], 401, path)
                status, headers, body = self._status(base + path, auth=True)
                self.assertEqual(status, 200, path)
                self.assertIn(b'<div id="root"></div>', body)
                self.assertIn("connect-src 'self' ws: wss:", headers.get('Content-Security-Policy'))
                self.assertEqual(headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin')

    def test_missing_build_returns_clear_error(self):
        (self.root/'.vite'/'manifest.json').unlink()
        base = self._serve()
        with patch.dict('os.environ', {'MYFOREVER_REACT_PAGES': 'landing,admin'}):
            status, _, body = self._status(base + '/')
            self.assertEqual((status, body), (500, b'React frontend build is missing'))
            self.assertEqual(self._status(base + '/admin', auth=True)[0], 500)


class CommittedBuildTests(unittest.TestCase):
    """Checks the real committed client/dist, not a fixture."""

    def test_committed_manifest_files_exist_and_public_closure_excludes_admin(self):
        dist = frontend_serving.DIST_DIR
        manifest = frontend_serving._manifest(dist)
        self.assertIsNotNone(manifest, 'a committed frontend build manifest is required')
        all_files, public_files = frontend_serving.static_files(dist)
        self.assertTrue(all_files)
        for name in all_files:
            self.assertTrue((dist / 'static' / name).is_file(), name)
        admin_entry = manifest['admin.html']['file'].removeprefix('static/')
        self.assertNotIn(admin_entry, public_files)
        self.assertIn(manifest['index.html']['file'].removeprefix('static/'), public_files)


if __name__ == '__main__':
    unittest.main()
