import type { ConfirmOptions } from '../Dialog/DialogContext';
import { contextApi } from '../../utils/api_request/agent';
import { to_mention_requests, type ContextMention } from '../../utils/mentions';

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

/** Before clipboard text goes to a provider outside this device, show which entries match and ask to send. */
export const confirm_cloud_context = async (confirm: Confirm, mentions: ContextMention[], question: string): Promise<boolean> => {
	if (!mentions.length) return true;
	const preview = await contextApi.preview({ mentions: to_mention_requests(mentions), question });
	const secrets = preview.items.reduce((total, item) => total + item.secrets, 0);
	const more = preview.matched - preview.items.length;
	return confirm({
		title: preview.matched ? 'Send clipboard text to OpenRouter?' : 'No clipboard entries match',
		confirmLabel: 'Send',
		message: preview.matched ? (
			<div className='mention-preview'>
				<p>The best matching entries are sent with your question, as much as fits:</p>
				<ul>
					{preview.items.map((item) => (
						<li key={item.id}>
							<strong>{item.title}</strong>
							{item.folder && <span> · {item.folder}</span>}
						</li>
					))}
				</ul>
				{more > 0 && <p>…and {more} more.</p>}
				{secrets > 0 && <p>{secrets} secret-looking value(s) will be hidden before sending.</p>}
			</div>
		) : (
			<p>Nothing in the mentioned clipboard scope matches this question. Send the question without clipboard text?</p>
		),
	});
};
