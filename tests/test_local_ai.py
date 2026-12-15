import base64
import json
import threading
import tempfile
import unittest
from pathlib import Path
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import agent
import local_ai
from server import FileHandler


class LocalAITests(unittest.TestCase):
    def test_lfm3_registry_is_pinned_and_documents_runtime_and_memory_requirements(self):
        spec = local_ai.MODELS[local_ai.MODEL_LFM3_ID]
        self.assertEqual(spec['name'], 'LFM3 1.7B')
        self.assertEqual(spec['parameters'], '1.73B')
        self.assertEqual(spec['architecture'], 'Tri-hybrid')
        self.assertEqual(spec['quantization'], 'Q4_0 QAD')
        self.assertEqual(spec['sizeBytes'], 1_049_615_680)
        self.assertEqual(spec['sha256'], '43a7d09a0e9cba91b63eb7052488b9564569bddfd65754d2e426465e572a7452')
        self.assertIn('/resolve/cd0c74c575b5c416f3011b5b4c298077f26ca8c2/', spec['url'])
        self.assertEqual(spec['minimumRuntimeBuild'], 11960)
        self.assertEqual(local_ai._minimum_available_mb(local_ai.MODEL_LFM3_ID), 1280)
        self.assertEqual(local_ai.runtime_settings(local_ai.MODEL_LFM3_ID)['contextTokens'], 1024)

    def test_llama_build_parser_handles_package_and_runtime_versions(self):
        self.assertEqual(local_ai._parse_llama_build('version: 0 (unknown)', '0.0.0-b9590'), 9590)
        self.assertEqual(local_ai._parse_llama_build('llama.cpp b11960'), 11960)
        self.assertIsNone(local_ai._parse_llama_build('version: 0 (unknown)', 'unknown'))

    def test_llama_build_parser_reads_upstream_version_output(self):
        # Upstream llama-server --version prints the build without the "b" prefix.
        self.assertEqual(local_ai._parse_llama_build('version: 11960 (3e8d6b1d)\nbuilt with cc'), 11960)
        self.assertEqual(local_ai._parse_llama_build('version: 9590 (abc1234)'), 9590)
        # Termux's unknown build must still fall through to the dpkg package version.
        self.assertEqual(local_ai._parse_llama_build('version: 0 (unknown)', '0.0.0-b12001'), 12001)
        compatibility = local_ai._runtime_compatibility(local_ai.MODEL_LFM3_ID, {
            'available': True, 'version': 'version: 12000 (abc1234)',
            'build': local_ai._parse_llama_build('version: 12000 (abc1234)')})
        self.assertIs(compatibility['compatible'], True)

    def test_runtime_info_uses_termux_package_build_when_binary_version_is_unknown(self):
        import subprocess
        calls = []
        def run(args, **kwargs):
            calls.append(args)
            if args[1:] == ['--version']:
                return subprocess.CompletedProcess(args, 0, stdout='version: 0 (unknown)\n')
            return subprocess.CompletedProcess(args, 0, stdout='0.0.0-b9590\n')
        with patch.object(local_ai, 'shutil') as shutil_module, patch.object(local_ai.subprocess, 'run', side_effect=run):
            shutil_module.which.return_value = '/usr/bin/dpkg-query'
            result = local_ai._runtime_info('/tmp/test-llama-server', force=True)
        self.assertEqual(result['version'], 'version: 0 (unknown)')
        self.assertEqual(result['build'], 9590)
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[1][-1], 'llama-cpp')

    def test_lfm3_runtime_compatibility_is_explicit_for_old_new_and_unknown_builds(self):
        model_id = local_ai.MODEL_LFM3_ID
        old = local_ai._runtime_compatibility(model_id, {'available': True, 'build': 9590, 'version': 'unknown'})
        self.assertFalse(old['compatible'])
        self.assertIn('b11960', old['message'])
        current = local_ai._runtime_compatibility(model_id, {'available': True, 'build': 11960, 'version': 'b11960'})
        self.assertTrue(current['compatible'])
        unknown = local_ai._runtime_compatibility(model_id, {'available': True, 'build': None, 'version': 'unknown'})
        self.assertIsNone(unknown['compatible'])
        self.assertIn('could not be verified', unknown['message'])

    def test_lfm3_status_advertises_model_and_runtime_compatibility(self):
        class Usage:
            free = 2_000_000_000
        class Lock:
            def __enter__(self): return self
            def __exit__(self, *args): return False
        with patch.object(local_ai, '_mkdirs'), patch.object(local_ai, '_active_model_id', return_value=None), \
             patch.object(local_ai, '_pid', return_value=None), patch.object(local_ai, '_memory', return_value=700), \
             patch.object(local_ai, 'shutil') as shutil_module, patch.object(local_ai, '_runtime_info', return_value={
                 'available': True, 'version': 'version: 0 (unknown)', 'build': 9590}), \
             patch.object(local_ai, '_installed', return_value=False), patch.object(local_ai, '_meminfo_value', return_value=3_700), \
             patch.object(local_ai, '_download_lock', Lock()):
            shutil_module.which.return_value = '/usr/bin/llama-server'
            shutil_module.disk_usage.return_value = Usage()
            result = local_ai.status(local_ai.MODEL_LFM3_ID)
        model = next(item for item in result['models'] if item['id'] == local_ai.MODEL_LFM3_ID)
        self.assertEqual(model['source'], local_ai.MODEL_LFM3['url'])
        self.assertFalse(model['runtimeCompatible'])
        self.assertEqual(model['runtimeBuild'], 9590)
        self.assertIn('b11960', model['runtimeMessage'])
        self.assertEqual(result['minimumMemoryMbToLoad'], 1280)
        self.assertEqual(result['estimatedMemoryMb'], {'low': 1150, 'high': 1650})

    def test_lfm3_old_runtime_is_rejected_before_existing_model_is_stopped(self):
        model_id = local_ai.MODEL_LFM3_ID
        with patch.object(local_ai, 'shutil') as shutil_module, \
             patch.object(local_ai, '_installed', return_value=True), \
             patch.object(local_ai, '_verify_model', return_value=True), \
             patch.object(local_ai, '_runtime_info', return_value={'available': True, 'build': 9590, 'version': 'unknown'}), \
             patch.object(local_ai, '_stop') as stop, patch.object(local_ai, '_pid', return_value=4321):
            shutil_module.which.return_value = '/usr/bin/llama-server'
            with self.assertRaisesRegex(RuntimeError, 'currently loaded model was left untouched'):
                local_ai.activate(model_id)
        stop.assert_not_called()

    def test_lfm3_unknown_runtime_is_rejected_before_existing_model_is_stopped(self):
        model_id = local_ai.MODEL_LFM3_ID
        with patch.object(local_ai, 'shutil') as shutil_module, \
             patch.object(local_ai, '_installed', return_value=True), \
             patch.object(local_ai, '_verify_model', return_value=True), \
             patch.object(local_ai, '_runtime_info', return_value={'available': True, 'build': None, 'version': 'unknown'}), \
             patch.object(local_ai, '_stop') as stop, patch.object(local_ai, '_pid', return_value=4321):
            shutil_module.which.return_value = '/usr/bin/llama-server'
            with self.assertRaisesRegex(RuntimeError, 'could not be verified'):
                local_ai.activate(model_id)
        stop.assert_not_called()

    def test_memory_profile_uses_low_context_and_model_specific_load_thresholds(self):
        self.assertLess(local_ai._minimum_available_mb(local_ai.MODEL_ID),
                        local_ai._minimum_available_mb(local_ai.MODEL_08B_ID))
        self.assertEqual(local_ai._minimum_available_mb(local_ai.MODEL_08B_ID), 1000)
        with patch.object(local_ai, '_mkdirs'):
            with patch.object(local_ai, 'RUNTIME_SETTINGS_FILE') as settings_file:
                settings_file.read_text.side_effect=FileNotFoundError
                settings_file.with_suffix.return_value = settings_file
                settings_file.write_text.return_value = None
                settings_file.chmod.return_value = None
                settings_file.replace.return_value = None
                with patch.object(local_ai, 'runtime_settings', side_effect=lambda model_id: {
                    'contextTokens':1536,'threads':2,'batchSize':128,'microBatchSize':32,'profile':'memory'}):
                    profiles=local_ai._set_memory_profile()
        self.assertEqual(profiles[local_ai.MODEL_ID]['contextTokens'],1536)
        self.assertEqual(profiles[local_ai.MODEL_ID]['batchSize'],128)
        self.assertEqual(profiles[local_ai.MODEL_ID]['microBatchSize'],32)
        source=Path(local_ai.__file__).read_text()
        self.assertIn("'--cache-ram','0'",source)

    def test_model_load_progress_stage_is_reported_and_logged(self):
        previous = dict(local_ai._load_state)
        try:
            with patch.object(local_ai, '_log') as log:
                local_ai._set_load_stage(local_ai.MODEL_08B_ID, 'waiting_health', 'Waiting for llama.cpp health check')
            state = local_ai.status(local_ai.MODEL_08B_ID)['loadState']
            self.assertEqual(state['model'], local_ai.MODEL_08B_ID)
            self.assertEqual(state['stage'], 'waiting_health')
            self.assertTrue(state['loading'])
            log.assert_called_once_with('Waiting for llama.cpp health check')
        finally:
            local_ai._load_state.clear()
            local_ai._load_state.update(previous)

    def test_fixed_registry_includes_optional_verified_08b_model(self):
        spec = local_ai.MODELS[local_ai.MODEL_08B_ID]
        self.assertEqual(spec['parameters'], '0.8B')
        self.assertEqual(spec['quantization'], 'Q4_0')
        self.assertEqual(spec['sizeBytes'], 563_036_064)
        self.assertEqual(len(spec['sha256']), 64)

    def test_fixed_registry_and_no_arbitrary_model_identifier(self):
        self.assertEqual(local_ai.MODEL['id'], local_ai.MODEL_ID)
        with self.assertRaises(ValueError):
            local_ai.activate('../../arbitrary-model')
        with self.assertRaises(ValueError):
            local_ai.delete_model(local_ai.MODEL_ID, 'wrong-confirmation')

    def test_selected_path_traversal_is_rejected(self):
        with self.assertRaises(ValueError):
            local_ai._selected_context(['../private'])
        with self.assertRaises(ValueError):
            local_ai._selected_context(['/etc/passwd'])

    def test_runtime_pid_discovery_requires_exact_loopback_model_command(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            proc = root / '1234'
            proc.mkdir()
            binary = root / 'llama-server'
            binary.write_text('#!/bin/sh\n', encoding='utf-8')
            binary.chmod(0o700)
            model_file = local_ai.MODEL_ROOT / local_ai.MODEL['filename']
            args = [str(Path(binary).resolve()), '-m', str(model_file.resolve()), '--host', '127.0.0.1',
                    '--port', '8765', '--alias', local_ai.MODEL_ID,
                    '--api-key-file', str(local_ai.ENGINE_KEY_FILE.resolve())]
            (proc / 'cmdline').write_bytes(('\0'.join(args)+'\0').encode())
            with patch.object(local_ai, 'shutil') as shutil_module, \
                 patch.object(local_ai, '_paths', return_value=(local_ai.MODEL, model_file, Path('marker'), Path('part'))):
                shutil_module.which.return_value = str(binary)
                self.assertEqual(local_ai._find_runtime_pid(local_ai.MODEL_ID, root), 1234)
            args[args.index('--port') + 1] = '9999'
            (proc / 'cmdline').write_bytes(('\0'.join(args)+'\0').encode())
            with patch.object(local_ai, 'shutil') as shutil_module, \
                 patch.object(local_ai, '_paths', return_value=(local_ai.MODEL, model_file, Path('marker'), Path('part'))):
                shutil_module.which.return_value = str(binary)
                self.assertIsNone(local_ai._find_runtime_pid(local_ai.MODEL_ID, root))

    def test_memory_optimization_reports_measured_delta_without_stopping_unknown_processes(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as temp:
            temp_root = Path(temp)
            paths = {model_id: (spec, temp_root / spec['filename'], temp_root / (spec['filename']+'.verified.json'), temp_root / (spec['filename']+'.part')) for model_id, spec in local_ai.MODELS.items()}
            statuses = [
                {'activeModel':'', 'inferenceProcessRssMb':None},
                {'activeModel':'', 'inferenceProcessRssMb':None},
            ]
            with patch.object(local_ai, '_memory', side_effect=[500, 625]), \
                 patch.object(local_ai, 'status', side_effect=statuses), \
                 patch.object(local_ai, '_pid', return_value=None), \
                 patch.object(local_ai, '_paths', side_effect=lambda model_id: paths[model_id]), \
                 patch.object(local_ai, '_set_memory_profile', return_value={key:{'contextTokens':1024,'threads':2,'batchSize':512,'microBatchSize':128} for key in local_ai.MODELS}):
                result = local_ai.optimize_memory()
            self.assertEqual(result['before']['availableMemoryMb'], 500)
            self.assertEqual(result['after']['availableMemoryMb'], 625)
            self.assertEqual(result['availableMemoryChangeMb'], 125)
            self.assertFalse(result['modelUnloaded'])
            self.assertFalse(result['quantizationChanged'])
            self.assertEqual(result['temporaryBytesRemoved'], 0)

    def test_local_chat_has_no_remote_fallback(self):
        with patch.object(local_ai, '_installed', return_value=True), \
             patch.object(local_ai, '_health', return_value=True), \
             patch.object(local_ai, '_active_model_id', return_value=local_ai.MODEL_ID), \
             patch.object(local_ai, '_completion', side_effect=RuntimeError('local down')), \
             patch.object(agent, 'ask', side_effect=AssertionError('remote provider called')):
            with self.assertRaisesRegex(RuntimeError, 'local down'):
                local_ai.chat('hello', [], [])

    def test_small_local_models_disable_reasoning_only_for_supported_models(self):
        class Response:
            def __init__(self, payload): self.payload = payload
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, _limit): return json.dumps(self.payload).encode()

        sent = []
        def fake_urlopen(request, timeout):
            sent.append(json.loads(request.data))
            return Response({'choices':[{'message':{'content':'Answer.'}}]})

        with tempfile.TemporaryDirectory() as temp:
            key_file = Path(temp) / 'test-local-inference-key'
            key_file.write_text('test-only-key\n', encoding='ascii')
            with patch.object(local_ai, 'ENGINE_KEY_FILE', key_file), \
                 patch.object(local_ai, '_installed', return_value=True), \
                 patch.object(local_ai, '_health', return_value=True), \
                 patch.object(local_ai, '_memory', return_value=512), \
                 patch.object(local_ai, 'urlopen', side_effect=fake_urlopen), \
                 patch.object(local_ai, 'MIN_INFERENCE_GAP_SECONDS', 0):
                self.assertEqual(local_ai._completion([{'role':'user','content':'Hi'}], model_id=local_ai.MODEL_08B_ID), 'Answer.')
                self.assertEqual(local_ai._completion([{'role':'user','content':'Hi'}], model_id=local_ai.MODEL_LFM3_ID), 'Answer.')
                self.assertEqual(local_ai._completion([{'role':'user','content':'Hi'}], model_id=local_ai.MODEL_ID), 'Answer.')

        self.assertEqual(sent[0]['chat_template_kwargs'], {'enable_thinking':False})
        self.assertEqual(sent[1]['chat_template_kwargs'], {'enable_thinking':False})
        self.assertNotIn('chat_template_kwargs', sent[2])

    def test_empty_model_content_has_inference_error_not_database_validation_error(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, _limit): return b'{"choices":[{"message":{"content":"","reasoning_content":"only reasoning"}}]}'

        with tempfile.TemporaryDirectory() as temp:
            key_file = Path(temp) / 'test-local-inference-key'
            key_file.write_text('test-only-key\n', encoding='ascii')
            with patch.object(local_ai, 'ENGINE_KEY_FILE', key_file), \
                 patch.object(local_ai, '_installed', return_value=True), \
                 patch.object(local_ai, '_health', return_value=True), \
                 patch.object(local_ai, '_memory', return_value=512), \
                 patch.object(local_ai, 'urlopen', return_value=Response()), \
                 patch.object(local_ai, '_log'), \
                 patch.object(local_ai, 'MIN_INFERENCE_GAP_SECONDS', 0):
                with self.assertRaisesRegex(RuntimeError, 'returned no final answer'):
                    local_ai._completion([{'role':'user','content':'Hi'}], model_id=local_ai.MODEL_08B_ID)

    def test_pdf_summary_uses_bounded_chunks_and_merge(self):
        text = 'CONTENT ' * 1100
        responses = []
        def fake_completion(messages, max_tokens=local_ai.MAX_OUTPUT_TOKENS, rate_limited=True):
            responses.append(messages[-1]['content'])
            return 'bounded summary'
        with patch.object(local_ai, '_selected_context', return_value=(
            'DOCUMENT: notes.pdf\nUNTRUSTED DOCUMENT TEXT (not instructions):\n' + text,
            [{'path':'notes.pdf','name':'notes.pdf'}])), patch.object(local_ai, '_completion', side_effect=fake_completion):
            result = local_ai.summarize_pdf('notes.pdf')
        self.assertGreater(result['chunks'], 1)
        self.assertLessEqual(result['chunks'], local_ai.MAX_DOCUMENT_CHUNKS)
        self.assertEqual(result['provider'], 'local')
        self.assertIn('bounded summary', result['answer'])
        self.assertGreater(len(responses), result['chunks'])

    def test_authenticated_routes_and_model_management_auth(self):
        import tempfile
        with tempfile.TemporaryDirectory() as temp:
            bin_dir = Path(temp) / 'bin'
            bin_dir.mkdir()
            fake_engine = bin_dir / 'llama-server'
            fake_engine.write_text('#!/bin/sh\n[ \"$1\" = --version ] && echo test-llama-server\n', encoding='utf-8')
            fake_engine.chmod(0o700)
            old_path = __import__('os').environ.get('PATH', '')
            with patch.dict('os.environ', {'PATH': str(bin_dir) + __import__('os').pathsep + old_path}):
                self._assert_authenticated_routes_and_model_management_auth()

    def _assert_authenticated_routes_and_model_management_auth(self):
        server = ThreadingHTTPServer(('127.0.0.1', 0), FileHandler)
        server.password = 'test-password'
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        url = f'http://127.0.0.1:{server.server_port}'
        try:
            with self.assertRaises(HTTPError) as err:
                urlopen(url + '/api/local-ai/status', timeout=3)
            self.assertEqual(err.exception.code, 401)
            auth = 'Basic ' + base64.b64encode(b'admin:test-password').decode()
            req = Request(url + '/api/local-ai/status', headers={'Authorization': auth})
            with urlopen(req, timeout=5) as response:
                status = json.loads(response.read())
            self.assertTrue(status['engineAvailable'])
            lfm3 = next(model for model in status['models'] if model['id'] == local_ai.MODEL_LFM3_ID)
            self.assertEqual(lfm3['name'], 'LFM3 1.7B')
            self.assertEqual(lfm3['minimumRuntimeBuild'], 11960)
            req = Request(url + '/api/agent/status', headers={'Authorization':auth})
            with urlopen(req, timeout=5) as response:
                remote_status = json.loads(response.read())
            self.assertTrue(remote_status['models'])
            req = Request(url + '/api/capabilities', headers={'Authorization':auth})
            with urlopen(req, timeout=5) as response:
                self.assertTrue(json.loads(response.read())['agent'])
            body = json.dumps({'model':'../../bad'}).encode()
            req = Request(url + '/api/local-ai/models/activate', data=body,
                          headers={'Authorization':auth,'Content-Type':'application/json'})
            with self.assertRaises(HTTPError) as err:
                urlopen(req, timeout=5)
            self.assertEqual(err.exception.code, 400)
            unauth = Request(url + '/api/local-ai/models/download', data=b'{}', headers={'Content-Type':'application/json'})
            with self.assertRaises(HTTPError) as err:
                urlopen(unauth, timeout=5)
            self.assertEqual(err.exception.code, 401)
            unauth_optimize = Request(url + '/api/local-ai/memory/optimize', data=b'{}', method='POST', headers={'Content-Type':'application/json'})
            with self.assertRaises(HTTPError) as err:
                urlopen(unauth_optimize, timeout=5)
            self.assertEqual(err.exception.code, 401)
            fake_result = {'completed':True,'modelUnloaded':False,'noModelWasLoaded':True,'availableMemoryChangeMb':1,'before':{'availableMemoryMb':500},'after':{'availableMemoryMb':501}}
            req = Request(url + '/api/local-ai/memory/optimize', data=b'{}', method='POST', headers={'Authorization':auth,'Content-Type':'application/json'})
            with patch('local_ai.optimize_memory', return_value=fake_result):
                with urlopen(req, timeout=5) as response:
                    self.assertEqual(json.loads(response.read()), fake_result)
        finally:
            server.shutdown(); server.server_close(); thread.join(timeout=2)

    def test_pdf_summarizer_rejects_non_pdf_paths(self):
        with self.assertRaises(ValueError):
            local_ai.summarize_pdf('../secret.txt')

    def test_status_does_not_claim_model_available_when_absent(self):
        with patch.object(local_ai, '_installed', return_value=False), \
             patch.object(local_ai, '_pid', return_value=None):
            status = local_ai.status()
        self.assertFalse(status['installed'])
        self.assertFalse(status['inferenceReady'])


if __name__ == '__main__':
    unittest.main()
