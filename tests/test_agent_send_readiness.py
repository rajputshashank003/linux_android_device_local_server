import re
import shutil
import subprocess
import unittest
from pathlib import Path


UI = Path(__file__).resolve().parents[1] / 'ui.html'


def function_source(source, name):
    match = re.search(rf'function {re.escape(name)}\s*\(', source)
    if not match:
        raise AssertionError(f'{name} was not found in ui.html')
    start = source.find('{', match.end())
    depth = 0
    quote = None
    escaped = False
    for index in range(start, len(source)):
        char = source[index]
        if quote:
            if escaped:
                escaped = False
            elif char == '\\':
                escaped = True
            elif char == quote:
                quote = None
            continue
        if char in ('"', "'", '`'):
            quote = char
        elif char == '{':
            depth += 1
        elif char == '}':
            depth -= 1
            if depth == 0:
                return source[match.start():index + 1]
    raise AssertionError(f'{name} has unbalanced braces')


class AgentSendReadinessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = UI.read_text(encoding='utf-8')

    def test_send_button_is_available_for_typed_unready_model_and_spinner_tracks_requests(self):
        node = shutil.which('node')
        if not node:
            self.skipTest('Node.js is unavailable for the UI state behavior test')
        function = function_source(self.source, 'updateAgenticSendState')
        script = f'''{function}
const elements={{
  '#agenticSend':{{disabled:false,title:'',attrs:{{}},setAttribute(k,v){{this.attrs[k]=v}}}},
  '#agenticInput':{{value:'hello'}},
  '#agenticSendSpinner':{{classList:{{toggle(k,v){{this.hidden=v}}}}}},
  '#agenticSendLabel':{{textContent:''}}
}};
globalThis.$=(selector)=>elements[selector];
globalThis.agenticSending=false;
updateAgenticSendState();
if(elements['#agenticSend'].disabled)throw Error('Send should stay available when text is present and the selected model needs loading');
if(elements['#agenticSendSpinner'].classList.hidden!==true)throw Error('Spinner must be hidden before a request starts');
if(elements['#agenticSendLabel'].textContent!=='Send')throw Error('Idle label must be Send');
elements['#agenticInput'].value='  ';
updateAgenticSendState();
if(!elements['#agenticSend'].disabled)throw Error('Empty input must disable Send');
elements['#agenticInput'].value='hello';globalThis.agenticSending=true;
updateAgenticSendState();
if(!elements['#agenticSend'].disabled||elements['#agenticSend'].attrs['aria-busy']!=='true')throw Error('An active request must disable Send and expose busy state');
if(elements['#agenticSendSpinner'].classList.hidden!==false||elements['#agenticSendLabel'].textContent!=='Sending…')throw Error('Spinner and Sending label must appear only while a request is active');
'''
        result = subprocess.run([node, '-e', script], capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_unloaded_model_preflight_uses_actionable_toast_and_does_not_send(self):
        send = function_source(self.source, 'sendAgentic')
        missing_model = send.index("!localAiStatus?.inferenceReady||localAiStatus.activeModel!==model")
        request = send.index("api('/api/agentic/ask'")
        self.assertLess(missing_model, request)
        self.assertIn('showAgentToast(', send[missing_model:request])
        self.assertIn('if(!loadButton.disabled)loadButton.click()', send[missing_model:request])
        self.assertIn("'Load model':'Install model'", send[missing_model:request])
        self.assertIn('if(!loadButton.disabled)loadButton.click()', send[missing_model:request])
        self.assertIn('There isn’t enough free storage', send[missing_model:request])
        self.assertIn("return}", send[missing_model:request])

    def test_toast_is_accessible_x_style_responsive_and_dismissible(self):
        self.assertIn('id="agentToast"', self.source)
        self.assertLess(self.source.index('id="agentToastClose"'), self.source.index("$('#agentToastClose').onclick=dismissAgentToast"), 'Toast controls must exist before the inline script binds handlers')
        self.assertIn('aria-live="polite"', self.source)
        self.assertIn('id="agentToastAction"', self.source)
        self.assertIn('aria-label="Dismiss notification"', self.source)
        self.assertIn('.agent-toast.is-visible', self.source)
        self.assertIn('@media(max-width:520px){.agent-toast', self.source)
        self.assertIn('@media(prefers-reduced-motion:reduce){.agent-toast', self.source)
        self.assertIn("button.onclick=typeof action==='function'?", function_source(self.source, 'showAgentToast'))

    def test_input_updates_send_enabled_state_and_busy_state_controls_spinner(self):
        self.assertIn("$('#agenticInput').addEventListener('input',e=>{$('#agenticCharCount').textContent=", self.source)
        self.assertIn('updateAgenticSendState()', self.source)
        self.assertIn("$('#agenticSendSpinner').classList.toggle('hidden',!sending)", self.source)


if __name__ == '__main__':
    unittest.main()
