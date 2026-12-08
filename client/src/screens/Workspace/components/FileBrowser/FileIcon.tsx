import { File, FileArchive, FileAudio, FileCode, FileImage, FileText, FileVideo, Folder, type LucideIcon } from 'lucide-react';
import { fileKind, type FileKind } from '../../helpers/files';

const ICONS: Record<FileKind, LucideIcon> = {
	folder: Folder,
	image: FileImage,
	video: FileVideo,
	audio: FileAudio,
	pdf: FileText,
	markdown: FileText,
	text: FileText,
	code: FileCode,
	archive: FileArchive,
	other: File,
};

type FileIconProps = {
	name: string;

	folder?: boolean;
	size?: 'md' | 'lg';
};

export default function FileIcon({ name, folder = false, size = 'md' }: FileIconProps): React.JSX.Element {
	const kind = fileKind(name, folder);
	const Icon = ICONS[kind];
	return (
		<span className={`ws-file-icon ws-kind-${kind} ws-icon-${size}`} aria-hidden='true'>
			<Icon />
		</span>
	);
}
