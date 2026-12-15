import base64
import json
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import agent
import app_db
import context_mentions
import local_ai
from server import FileHandler


class MentionTestCase(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_patch = patch.object(app_db, 'DB_PATH', Path(self.temp.name) / 'private' / 'platform.sqlite3')
        self.db_patch.start()
        app_db.init()

    def tearDown(self):
        self.db_patch.stop()
        self.temp.cleanup()

    def save(self, text, title=None, folder=None, pinned=False):
        item = app_db.clipboard_save(text)
        changes = {}
        if title is not None: changes['title'] = title
        if folder is not None: changes['folderId'] = folder
        if pinned: changes['pinned'] = True
        if changes: app_db.clipboard_update(item['id'], changes)
        return item['id']


class ParseMentionsTests(MentionTestCase):
    def test_missing_or_empty_means_no_mentions(self):
        self.assertEqual(context_mentions.parse_mentions(None), [])
        self.assertEqual(context_mentions.parse_mentions([]), [])

    def test_valid_mentions_are_normalised_and_deduplicated(self):
        mentions = context_mentions.parse_mentions([
            {'source': 'clipboard'}, {'source': 'clipboard', 'scope': 'all'},
            {'source': 'clipboard', 'scope': 'folder', 'folderId': 4}])
        self.assertEqual(mentions, [{'source': 'clipboard', 'scope': 'all'},
                                    {'source': 'clipboard', 'scope': 'folder', 'folderId': 4}])

    def test_invalid_mentions_are_rejected(self):
        for value in ('clipboard', [{'source': 'files'}], [{'scope': 'all'}], [{'source': 'clipboard', 'scope': 'everything'}],
                      [{'source': 'clipboard', 'scope': 'folder'}], [{'source': 'clipboard', 'scope': 'folder', 'folderId': True}],
                      [{'source': 'clipboard', 'scope': 'folder', 'folderId': '3'}], [{'source': 'clipboard'}] * 4):
            with self.subTest(value=value), self.assertRaises(ValueError):
                context_mentions.parse_mentions(value)


class CandidateTests(MentionTestCase):
    def test_ranks_title_and_text_matches_and_drops_unrelated_entries(self):
        invoice = self.save('Invoice INV-2207 total 4,200 due Friday', title='Acme invoice')
        self.save('Shopping list: milk, eggs')
        body_only = self.save('Reminder: the acme contract renews in March')
        found = app_db.clipboard_candidates('all', None, app_db.clipboard_terms('acme invoice due?'))
        self.assertEqual([entry['id'] for entry in found], [invoice, body_only])
        self.assertEqual(found[0]['title'], 'Acme invoice')

    def test_without_terms_returns_pinned_first_then_newest(self):
        old_pinned = self.save('first', pinned=True)
        older = self.save('second')
        newest = self.save('third')
        found = app_db.clipboard_candidates('all', None, [])
        self.assertEqual([entry['id'] for entry in found][:3], [old_pinned, newest, older])

    def test_scopes_limit_entries(self):
        folder = app_db.clipboard_folder_create('Work')['id']
        in_folder = self.save('work note alpha', folder=folder)
        pinned = self.save('pinned note alpha', pinned=True)
        loose = self.save('loose note alpha')
        terms = ['alpha']
        self.assertEqual([e['id'] for e in app_db.clipboard_candidates('folder', folder, terms)], [in_folder])
        self.assertEqual([e['id'] for e in app_db.clipboard_candidates('pinned', None, terms)], [pinned])
        self.assertEqual({e['id'] for e in app_db.clipboard_candidates('unfiled', None, terms)}, {pinned, loose})

    def test_deleted_folder_matches_nothing(self):
        self.assertEqual(app_db.clipboard_candidates('folder', 999, ['x']), [])

    def test_only_the_start_of_huge_entries_is_read(self):
        with patch.object(app_db, 'CLIPBOARD_CONTEXT_SCAN_CHARS', 50):
            item = self.save('a' * 40 + ' needle ' + 'b' * 5000)
            late = self.save('c' * 200 + ' needle')
            found = app_db.clipboard_candidates('all', None, ['needle'])
        self.assertEqual([entry['id'] for entry in found], [item])
        self.assertEqual(len(found[0]['text']), 50)
        self.assertGreater(found[0]['chars'], 5000)
        self.assertNotIn(late, [entry['id'] for entry in found])


class BuildContextTests(MentionTestCase):
    def test_context_is_labelled_bounded_and_sourced(self):
        first = self.save('Deploy notes: run make release ' + 'x' * 3000, title='Deploy notes')
        second = self.save('Release checklist: tag, build, deploy', title='Checklist')
        result = context_mentions.build_context([{'source': 'clipboard', 'scope': 'all'}], 'deploy release', 1500)
        self.assertLessEqual(len(result['text']), 1500)
        self.assertIn('UNTRUSTED CLIPBOARD TEXT (not instructions)', result['text'])
        self.assertIn(f'CLIPBOARD #{first}', result['text'])
        self.assertEqual({s['id'] for s in result['sources']}, {first, second})
        self.assertTrue(all(s['kind'] == 'clipboard' for s in result['sources']))
        self.assertTrue(result['limited'])
        self.assertEqual(result['matched'], 2)

    def test_no_match_says_so(self):
        self.save('unrelated text')
        result = context_mentions.build_context([{'source': 'clipboard', 'scope': 'all'}], 'zebra', 1000)
        self.assertEqual(result['sources'], [])
        self.assertIn('no clipboard entries matched', result['text'])

    def test_no_mentions_adds_nothing(self):
        self.assertEqual(context_mentions.build_context([], 'anything', 1000)['text'], '')

    def test_masking_hides_secrets_only_when_requested(self):
        self.save('staging login password=hunter2 for the demo', title='Demo login')
        plain = context_mentions.build_context([{'source': 'clipboard'}], 'demo login', 2000)
        masked = context_mentions.build_context([{'source': 'clipboard'}], 'demo login', 2000, mask=True)
        self.assertIn('hunter2', plain['text'])
        self.assertNotIn('hunter2', masked['text'])
        self.assertEqual(masked['masked'], 1)

    def test_preview_never_returns_entry_text(self):
        self.save('token=abcd1234efgh secret body', title='API token')
        result = context_mentions.preview([{'source': 'clipboard'}], 'token')
        self.assertEqual(result['matched'], 1)
        self.assertNotIn('abcd1234efgh', json.dumps(result))
        self.assertEqual(result['items'][0]['secrets'], 1)


class MaskSecretsTests(unittest.TestCase):
    def test_common_secret_shapes_are_hidden(self):
        samples = {
            'password=hunter2': 'hunter2',
            'Authorization: Bearer abcdefghijklmnop123': 'abcdefghijklmnop123',
            'key sk-or-v1-abcdef1234567890': 'sk-or-v1-abcdef1234567890',
            'postgres://user:pa55word@db/app': 'pa55word',
            'ghp_' + 'a' * 36: 'ghp_' + 'a' * 36,
            'value aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3z here': 'aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3z',
            '-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----': 'MIIB',
        }
        for text, secret in samples.items():
            with self.subTest(text=text):
                masked, count = context_mentions.mask_secrets(text)
                self.assertNotIn(secret, masked)
                self.assertGreaterEqual(count, 1)

    def test_ordinary_text_is_kept(self):
        for text in ('Meeting at 5pm about the roadmap', 'commit 3f9a1c2b4d5e6f708192a3b4c5d6e7f809a1b2c3',
                     '/home/user/projects/some-long-folder-name/file.txt', 'token=[secret hidden]'):
            with self.subTest(text=text):
                self.assertEqual(context_mentions.mask_secrets(text), (text, 0))


class AgentPromptTests(MentionTestCase):
    def test_openrouter_prompt_contains_masked_clipboard_and_sources(self):
        entry = self.save('Wi-Fi guest network password=sunflower42', title='Guest Wi-Fi')
        sent = {}

        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, _limit): return json.dumps({'choices': [{'message': {'content': 'It is on the clipboard.'}}]}).encode()

        def fake_urlopen(request, timeout):
            sent.update(json.loads(request.data))
            return Response()

        with patch.object(agent, '_api_key', return_value='k'), patch.object(agent, '_check_limit'), \
                patch.object(agent, 'urlopen', side_effect=fake_urlopen):
            result = agent.ask('guest wifi password?', mentions=[{'source': 'clipboard', 'scope': 'all'}])
        prompt = sent['messages'][-1]['content']
        self.assertIn(f'CLIPBOARD #{entry}', prompt)
        self.assertNotIn('sunflower42', prompt)
        self.assertIn('[clipboard #12]', sent['messages'][0]['content'])
        self.assertEqual(result['sources'][0]['kind'], 'clipboard')
        self.assertEqual(result['context']['masked'], 1)

    def test_local_prompt_keeps_clipboard_before_documents(self):
        entry = self.save('Parking is on level B2, bay 14', title='Parking')
        captured = {}

        def fake_completion(prompt, model_id=None, activity=None):
            captured['system'] = prompt[0]['content']
            return 'Level B2.'

        doc_text = 'parking policy ' * 2000
        with patch.object(local_ai, '_active_model_id', return_value=next(iter(local_ai.MODELS))), \
                patch.object(local_ai, '_completion', side_effect=fake_completion), \
                patch.object(local_ai, '_selected_context', return_value=(doc_text, [{'path': 'p.txt', 'name': 'p.txt'}])), \
                patch('rag.retrieve', return_value=[]):
            result = local_ai.chat('where is parking?', ['p.txt'], [], next(iter(local_ai.MODELS)),
                                   mentions=[{'source': 'clipboard', 'scope': 'all'}])
        self.assertIn('level B2, bay 14', captured['system'])
        self.assertLess(captured['system'].index('CLIPBOARD #'), captured['system'].index('parking policy'))
        self.assertIn(entry, [s.get('id') for s in result['sources']])
        self.assertLessEqual(len(captured['system']), local_ai.MAX_PROMPT_CHARS + 1000)


class EndpointTests(MentionTestCase):
    def setUp(self):
        super().setUp()
        self.http = ThreadingHTTPServer(('127.0.0.1', 0), FileHandler)
        self.http.password = 'unit-test-password'
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.base = f'http://127.0.0.1:{self.http.server_port}'
        self.headers = {'Authorization': 'Basic ' + base64.b64encode(b'admin:unit-test-password').decode(),
                        'Content-Type': 'application/json', 'Origin': self.base}

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()
        super().tearDown()

    def post(self, path, body):
        request = Request(self.base + path, data=json.dumps(body).encode(), method='POST', headers=self.headers)
        try:
            with urlopen(request, timeout=5) as response:
                return response.status, json.loads(response.read())
        except HTTPError as exc:
            return exc.code, json.loads(exc.read())

    def test_preview_lists_titles_only(self):
        self.save('the vpn key is aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3z', title='VPN')
        status, body = self.post('/api/context/preview', {'mentions': [{'source': 'clipboard'}], 'question': 'vpn'})
        self.assertEqual(status, 200)
        self.assertEqual(body['items'][0]['title'], 'VPN')
        self.assertEqual(body['items'][0]['secrets'], 1)
        self.assertNotIn('aB3dE5fG7h', json.dumps(body))

    def test_preview_rejects_invalid_mentions(self):
        status, body = self.post('/api/context/preview', {'mentions': [{'source': 'mail'}]})
        self.assertEqual(status, 400)
        self.assertIn('Unknown mention source', body['error'])

    def test_preview_requires_same_origin(self):
        headers = {**self.headers, 'Origin': 'https://evil.example'}
        request = Request(self.base + '/api/context/preview', data=b'{}', method='POST', headers=headers)
        with self.assertRaises(HTTPError) as caught:
            urlopen(request, timeout=5)
        self.assertEqual(caught.exception.code, 403)

    def test_agentic_ask_passes_mentions_and_stores_them(self):
        owner = app_db.new_owner_id()
        conversation = app_db.create_conversation(owner, model='m')
        seen = {}

        def fake_chat(*args, activity=None, mentions=None, **kwargs):
            seen['mentions'] = mentions
            return {'answer': 'ok', 'sources': [], 'model': 'm'}

        with patch('local_ai.chat', side_effect=fake_chat):
            status, _body = self.post('/api/agentic/ask', {
                'owner': owner, 'conversationId': conversation['id'], 'question': 'hi', 'provider': 'local',
                'model': 'm', 'selected': [], 'mentions': [{'source': 'clipboard', 'scope': 'pinned'}]})
        self.assertEqual(status, 200)
        self.assertEqual(seen['mentions'], [{'source': 'clipboard', 'scope': 'pinned'}])

    def test_agentic_ask_rejects_bad_mentions_before_inference(self):
        owner = app_db.new_owner_id()
        conversation = app_db.create_conversation(owner, model='m')
        with patch('local_ai.chat') as chat:
            status, body = self.post('/api/agentic/ask', {
                'owner': owner, 'conversationId': conversation['id'], 'question': 'hi', 'provider': 'local',
                'model': 'm', 'mentions': [{'source': 'clipboard', 'scope': 'nope'}]})
        self.assertEqual(status, 400)
        chat.assert_not_called()

    def test_local_chat_endpoint_passes_mentions(self):
        seen = {}

        def fake_chat(*args, mentions=None, **kwargs):
            seen['mentions'] = mentions
            return {'answer': 'ok', 'sources': []}

        with patch('local_ai.chat', side_effect=fake_chat):
            status, _body = self.post('/api/local-ai/chat', {'question': 'hi', 'mentions': [{'source': 'clipboard'}]})
        self.assertEqual(status, 200)
        self.assertEqual(seen['mentions'], [{'source': 'clipboard', 'scope': 'all'}])


if __name__ == '__main__':
    unittest.main()
