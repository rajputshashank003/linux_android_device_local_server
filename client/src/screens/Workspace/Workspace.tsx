import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
	Activity,
	Bot,
	ClipboardList,
	Database as DatabaseIcon,
	FolderOpen,
	Globe,
	MessagesSquare,
	ScrollText,
	type LucideIcon,
} from 'lucide-react';
import { useFeatures } from '../../context/CapabilitiesContext';
import { useIsEmbedded } from '../../components/ToolPanel/embedded';
import Agent from '../Agent/Agent';
import { usePillTabs } from '../../components/PillTabs/usePillTabs';
import Database from '../Database/Database';
import DirectHosting from '../System/DirectHosting';
import Health from '../System/Health';
import Logs from '../System/Logs';
import ChatSection from './components/Chat/ChatSection';
import ClipboardSection from './components/Clipboard/ClipboardSection';
import FilesSection from './components/Files/FilesSection';
import './Workspace.css';

type Section = {
	key: string;
	label: string;
	title: string;
	description: string;
	icon: LucideIcon;
	feature?: string;
	render: () => React.JSX.Element;
};

export const SECTIONS: Section[] = [
	{
		key: 'files',
		label: 'Files',
		title: 'Your files',
		description: 'Browse, preview and organise everything on this device.',
		icon: FolderOpen,
		render: () => <FilesSection />,
	},
	{
		key: 'agent',
		label: 'Agent',
		title: 'Agent',
		description: 'Ask questions about your files with a cloud or on-device model.',
		icon: Bot,
		feature: 'agent',
		render: () => <Agent />,
	},
	{
		key: 'clipboard',
		label: 'Clipboard',
		title: 'Clipboard',
		description: 'Move text between your devices.',
		icon: ClipboardList,
		feature: 'clipboard',
		render: () => <ClipboardSection />,
	},
	{
		key: 'chat',
		label: 'Chat',
		title: 'Chat',
		description: 'Talk with everyone connected to this server.',
		icon: MessagesSquare,
		feature: 'chat',
		render: () => <ChatSection />,
	},
	{
		key: 'health',
		label: 'Health',
		title: 'Health',
		description: 'Live status of the server, resources and services.',
		icon: Activity,
		feature: 'health',
		render: () => <Health />,
	},
	{
		key: 'logs',
		label: 'Logs',
		title: 'Logs',
		description: 'Recent server activity and service output.',
		icon: ScrollText,
		feature: 'logs',
		render: () => <Logs />,
	},
	{
		key: 'direct',
		label: 'Direct Hosting',
		title: 'Direct Hosting',
		description: 'Serve this device on your own domain.',
		icon: Globe,
		feature: 'directHosting',
		render: () => <DirectHosting />,
	},
	{
		key: 'database',
		label: 'Database',
		title: 'Database',
		description: 'Read-only view of the local SQLite database.',
		icon: DatabaseIcon,
		feature: 'databaseExplorer',
		render: () => <Database />,
	},
];

const FEATURE_KEYS = SECTIONS.flatMap((section) => (section.feature ? [section.feature] : []));

/** Older links pointed at sections that are now dedicated pages. */
const MOVED: Record<string, string> = { agentic: '/agentic', dev: '/dev', hosting: '/host' };

export default function Workspace(): React.JSX.Element {
	const [params] = useSearchParams();
	const requested = params.get('section') || 'files';
	const features = useFeatures(FEATURE_KEYS);
	const embedded = useIsEmbedded();
	const visible = SECTIONS.filter((section) => !section.feature || features[section.feature]);
	const section = visible.find((entry) => entry.key === requested) ?? visible[0];
	const tabsRef = usePillTabs(section.key);
	useEffect(() => {
		if (MOVED[requested]) window.location.replace(MOVED[requested]);
	}, [requested]);
	useEffect(() => {
		// In the tool side panel the page behind owns the tab title.
		if (!embedded) document.title = `${section.label} · MyFile`;
	}, [embedded, section.label]);
	return (
		<div className='ws-screen'>
			<header className='page-header ws-header'>
				<div>
					<p className='eyebrow'>Workspace</p>
					<h1>{section.title}</h1>
					<p>{section.description}</p>
				</div>
			</header>
			<nav ref={tabsRef} className='pill-tabs ws-sections' aria-label='Workspace sections'>
				{visible.map(({ key, label, icon: Icon }) => (
					<Link key={key} to={key === 'files' ? '/admin' : `/admin?section=${key}`} aria-current={key === section.key ? 'page' : undefined}>
						<Icon aria-hidden='true' />
						{label}
					</Link>
				))}
			</nav>
			<div className='ws-section' key={section.key}>
				{section.render()}
			</div>
		</div>
	);
}
