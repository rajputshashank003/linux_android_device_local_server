import Modal from '../../../components/Modal/Modal';
import { useTerminalPageContext } from '../context';
import { FONT_SIZE_MAX, FONT_SIZE_MIN, type CursorStyle, type ExtraKeysMode, type RendererMode } from '../helpers';
import {
	CURSOR_STYLES,
	EXTRA_KEYS_MODES,
	FONT_FAMILIES,
	RENDERER_MODES,
	SCROLLBACK_OPTIONS,
	TERMINAL_THEMES,
	type TerminalThemeId,
} from '../themes';

const EXTRA_KEYS_LABELS: Record<ExtraKeysMode, string> = { auto: 'Touch devices', on: 'Always', off: 'Never' };
const CURSOR_LABELS: Record<CursorStyle, string> = { block: 'Block', bar: 'Bar', underline: 'Underline' };
const RENDERER_LABELS: Record<RendererMode, string> = { auto: 'Automatic (GPU when available)', compatible: 'Compatibility (no GPU)' };

/** Terminal preferences (shared by both panes); every change applies immediately and is saved. */
export default function SettingsDialog(): React.JSX.Element {
	const { settingsApi, setSettingsOpen, sessions } = useTerminalPageContext();
	const persistent = sessions.service?.persistentSessions;
	const { settings, update, reset } = settingsApi;
	const close = () => setSettingsOpen(false);
	return (
		<Modal
			title='Terminal settings'
			onClose={close}
			width={520}
			bodyClassName='term-settings'
			footer={
				<>
					<button type='button' className='button ghost' onClick={reset}>
						Reset to defaults
					</button>
					<button type='button' className='button primary' onClick={close} data-autofocus>
						Done
					</button>
				</>
			}>
			<fieldset className='term-field'>
				<legend>Theme</legend>
				<div className='term-themes' role='radiogroup' aria-label='Theme'>
					{(Object.keys(TERMINAL_THEMES) as TerminalThemeId[]).map((id) => {
						const { label, palette } = TERMINAL_THEMES[id];
						return (
							<button
								key={id}
								type='button'
								role='radio'
								aria-checked={settings.theme === id}
								className='term-theme'
								onClick={() => update({ theme: id })}>
								<span
									className='term-theme-preview'
									style={{ background: palette.background, color: palette.foreground }}
									aria-hidden='true'>
									<span style={{ color: palette.green }}>$</span> ls
									<span className='term-theme-swatches'>
										{[palette.red, palette.yellow, palette.green, palette.blue, palette.magenta].map((color) => (
											<i key={color} style={{ background: color }} />
										))}
									</span>
								</span>
								<span>{label}</span>
							</button>
						);
					})}
				</div>
			</fieldset>
			<label className='field'>
				<span>
					Font size <output className='mono'>{settings.fontSize}px</output>
				</span>
				<input
					type='range'
					min={FONT_SIZE_MIN}
					max={FONT_SIZE_MAX}
					step={1}
					value={settings.fontSize}
					onChange={(event) => update({ fontSize: Number(event.target.value) })}
				/>
				<small>Also Ctrl/⌘ + and − in the terminal, Ctrl/⌘ 0 to reset.</small>
			</label>
			<div className='term-settings-grid'>
				<label className='field'>
					<span>Font</span>
					<select value={settings.fontFamily} onChange={(event) => update({ fontFamily: event.target.value })}>
						{FONT_FAMILIES.map((item) => (
							<option key={item.value} value={item.value}>
								{item.label}
							</option>
						))}
					</select>
				</label>
				<label className='field'>
					<span>Scrollback</span>
					<select value={settings.scrollback} onChange={(event) => update({ scrollback: Number(event.target.value) })}>
						{SCROLLBACK_OPTIONS.map((value) => (
							<option key={value} value={value}>
								{value.toLocaleString()} lines
							</option>
						))}
					</select>
				</label>
				<label className='field'>
					<span>Cursor</span>
					<select value={settings.cursorStyle} onChange={(event) => update({ cursorStyle: event.target.value as CursorStyle })}>
						{CURSOR_STYLES.map((value) => (
							<option key={value} value={value}>
								{CURSOR_LABELS[value]}
							</option>
						))}
					</select>
				</label>
				<label className='field'>
					<span>Extra keys</span>
					<select value={settings.extraKeysMode} onChange={(event) => update({ extraKeysMode: event.target.value as ExtraKeysMode })}>
						{EXTRA_KEYS_MODES.map((value) => (
							<option key={value} value={value}>
								{EXTRA_KEYS_LABELS[value]}
							</option>
						))}
					</select>
				</label>
				<label className='field'>
					<span>Rendering</span>
					<select value={settings.renderer} onChange={(event) => update({ renderer: event.target.value as RendererMode })}>
						{RENDERER_MODES.map((value) => (
							<option key={value} value={value}>
								{RENDERER_LABELS[value]}
							</option>
						))}
					</select>
					<small>Use Compatibility if text looks wrong or flickers, or if you use a screen reader or find in page.</small>
				</label>
			</div>
			<label className='term-check'>
				<input type='checkbox' checked={settings.cursorBlink} onChange={(event) => update({ cursorBlink: event.target.checked })} />
				<span>Blinking cursor</span>
			</label>
			{persistent !== undefined && (
				<p className='term-settings-note' data-persistent={persistent || undefined}>
					{persistent
						? 'Shells keep running if the server restarts or is updated.'
						: 'Shells end if the server restarts: the separate shell host is not running.'}
				</p>
			)}
		</Modal>
	);
}
