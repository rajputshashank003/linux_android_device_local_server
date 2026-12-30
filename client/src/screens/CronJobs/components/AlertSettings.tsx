import { useState } from 'react';
import { Bell, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import Modal from '../../../components/Modal/Modal';
import { CRON_MASK, cronApi, type CronAlerts } from '../../../utils/api_request/cron';
import { Segmented } from './bits';

type Props = { alerts: CronAlerts; onClose: () => void; onSaved: () => void };

/** One webhook for every job's alerts. The saved URL never comes back from the server (it often holds a token). */
export default function AlertSettings({ alerts, onClose, onSaved }: Props): React.JSX.Element {
	const [url, setUrl] = useState(alerts.configured ? CRON_MASK : '');
	const [format, setFormat] = useState<CronAlerts['format']>(alerts.format);
	const [enabled, setEnabled] = useState(alerts.enabled);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');

	const save = async (andTest: boolean) => {
		setSaving(true);
		setError('');
		try {
			await cronApi.saveAlerts({ url: url.trim(), format, enabled });
			onSaved();
			if (andTest) {
				const result = await cronApi.testAlert();
				if (result.ok) toast.success('Test alert sent.');
				else setError(`The webhook answered: ${result.message}`);
			} else {
				toast.success('Alert settings saved.');
				onClose();
			}
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'The settings could not be saved.');
		} finally {
			setSaving(false);
		}
	};
	return (
		<Modal
			title={
				<span className='cron-modal-title'>
					<Bell size={16} aria-hidden='true' />
					Alerts
				</span>
			}
			onClose={onClose}
			width={560}
			footer={
				<>
					<button type='button' className='button' disabled={saving || !url.trim()} onClick={() => void save(true)}>
						<Send size={14} aria-hidden='true' />
						Save and send a test
					</button>
					<span className='cron-footer-gap' />
					<button type='button' className='button ghost' onClick={onClose}>
						Cancel
					</button>
					<button type='button' className='button primary' disabled={saving} onClick={() => void save(false)}>
						Save
					</button>
				</>
			}>
			<div className='cron-editor'>
				<p className='muted cron-small'>
					Failing jobs alert here once per streak, and again when they recover. Alerts also show on the Home page. Works with ntfy, Discord,
					Slack, Telegram bots, Home Assistant or any URL that takes a POST.
				</p>
				<label className='field'>
					<span>Webhook URL</span>
					<input
						className='input mono'
						type={url === CRON_MASK ? 'text' : 'url'}
						inputMode='url'
						spellCheck={false}
						autoCapitalize='off'
						placeholder='https://ntfy.sh/my-younode-alerts'
						value={url}
						onChange={(event) => setUrl(event.target.value)}
					/>
					<small>
						{alerts.configured
							? `Saved for ${alerts.host}. Leave it as it is to keep it, or clear it to turn alerts off.`
							: 'Not set yet. Nothing leaves this device until you add one.'}
					</small>
				</label>
				<div className='field'>
					<span className='field-label'>Format</span>
					<Segmented<CronAlerts['format']>
						label='Alert format'
						size='sm'
						value={format}
						onChange={setFormat}
						options={[
							{ value: 'json', label: 'JSON', hint: 'Discord, Slack, Home Assistant and most webhooks' },
							{ value: 'text', label: 'Plain text', hint: 'ntfy and simple endpoints' },
						]}
					/>
				</div>
				<label className='cron-check'>
					<input type='checkbox' checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
					Send alerts
				</label>
				{error && (
					<p className='notice error' role='alert'>
						{error}
					</p>
				)}
			</div>
		</Modal>
	);
}
