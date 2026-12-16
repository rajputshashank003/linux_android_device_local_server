import base64
import json
import threading
import time
import unittest
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import jobs
from server import FileHandler


def wait_for(job_id, timeout=5):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        job = jobs.get(job_id)
        if job and job['state'] == 'done':
            return job
        time.sleep(0.02)
    raise AssertionError('job did not finish')


class JobModuleTests(unittest.TestCase):
    def test_result_and_status_are_kept_until_fetched(self):
        job_id = jobs.start(lambda: (200, {'answer': 'hi'}))
        self.assertEqual(wait_for(job_id), {'state': 'done', 'status': 200, 'result': {'answer': 'hi'}})

    def test_running_unknown_and_failed_jobs(self):
        release = threading.Event()
        job_id = jobs.start(lambda: (release.wait(5), (200, {}))[1])
        self.assertEqual(jobs.get(job_id)['state'], 'running')
        release.set()
        wait_for(job_id)
        self.assertIsNone(jobs.get('missing'))
        self.assertIsNone(jobs.get(None))
        failed = wait_for(jobs.start(lambda: 1 / 0))
        self.assertEqual(failed['status'], 500)
        self.assertNotIn('ZeroDivision', json.dumps(failed))

    def test_finished_jobs_expire(self):
        job_id = jobs.start(lambda: (200, {}))
        wait_for(job_id)
        with patch.object(jobs, 'RESULT_TTL', -1):
            self.assertIsNone(jobs.get(job_id))

    def test_too_many_running_jobs_are_refused(self):
        release = threading.Event()
        with patch.object(jobs, 'MAX_JOBS', 1):
            first = jobs.start(lambda: (release.wait(5), (200, {}))[1])
            self.assertIsNone(jobs.start(lambda: (200, {})))
            release.set()
            wait_for(first)


class JobEndpointTests(unittest.TestCase):
    def setUp(self):
        self.http = ThreadingHTTPServer(('127.0.0.1', 0), FileHandler)
        self.http.password = 'unit-test-password'
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.base = f'http://127.0.0.1:{self.http.server_port}'
        self.headers = {'Authorization': 'Basic ' + base64.b64encode(b'admin:unit-test-password').decode(),
                        'Content-Type': 'application/json', 'Origin': self.base}

    def tearDown(self):
        self.http.shutdown()
        self.http.server_close()

    def call(self, path, body=None):
        request = Request(self.base + path, data=None if body is None else json.dumps(body).encode(),
                          method='GET' if body is None else 'POST', headers=self.headers)
        try:
            with urlopen(request, timeout=5) as response:
                return response.status, json.loads(response.read())
        except HTTPError as exc:
            return exc.code, json.loads(exc.read())

    def test_async_local_chat_returns_a_job_and_the_same_reply(self):
        release = threading.Event()

        def slow_chat(*args, **kwargs):
            release.wait(5)
            return {'answer': 'done slowly', 'sources': []}

        with patch('local_ai.chat', side_effect=slow_chat):
            status, body = self.call('/api/local-ai/chat', {'question': 'hi', 'async': True})
            self.assertEqual(status, 202)
            status, job = self.call('/api/jobs/' + body['jobId'])
            self.assertEqual((status, job['state']), (200, 'running'))
            release.set()
            done = wait_for(body['jobId'])
        self.assertEqual(done['status'], 200)
        self.assertEqual(done['result']['answer'], 'done slowly')

    def test_async_jobs_keep_clipboard_mentions(self):
        # Release check: @clipboard mentions (context_mentions) must survive the background-job path (jobs.py).
        seen = {}

        def chat(*args, **kwargs):
            seen['mentions'] = kwargs.get('mentions')
            return {'answer': 'with context', 'sources': []}

        with patch('local_ai.chat', side_effect=chat):
            status, body = self.call('/api/local-ai/chat', {
                'question': 'which links did I copy?', 'async': True,
                'mentions': [{'source': 'clipboard', 'scope': 'all'}],
            })
            done = wait_for(body['jobId'])
        self.assertEqual((status, done['status']), (202, 200))
        self.assertEqual([mention['source'] for mention in seen['mentions']], ['clipboard'])

    def test_async_errors_keep_their_status(self):
        with patch('local_ai.chat', side_effect=ValueError('Enter a message.')):
            status, body = self.call('/api/local-ai/chat', {'question': '', 'async': True})
            done = wait_for(body['jobId'])
        self.assertEqual((status, done['status'], done['result']), (202, 400, {'error': 'Enter a message.'}))

    def test_requests_without_async_are_unchanged(self):
        with patch('local_ai.chat', return_value={'answer': 'direct', 'sources': []}):
            status, body = self.call('/api/local-ai/chat', {'question': 'hi'})
        self.assertEqual((status, body['answer']), (200, 'direct'))

    def test_async_is_ignored_on_other_routes_and_unknown_jobs_are_404(self):
        status, _body = self.call('/api/jobs/unknown')
        self.assertEqual(status, 404)
        status, body = self.call('/api/rag/index', {'async': True, 'paths': []})
        self.assertNotEqual(status, 202)

    def test_jobs_require_authentication(self):
        request = Request(self.base + '/api/jobs/x')
        with self.assertRaises(HTTPError) as caught:
            urlopen(request, timeout=5)
        self.assertEqual(caught.exception.code, 401)


if __name__ == '__main__':
    unittest.main()
