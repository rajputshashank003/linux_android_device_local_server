import toast from 'react-hot-toast';
import { Copy } from 'lucide-react';
import Modal from '../../../components/Modal/Modal';
import type { DatabaseColumn } from '../../../utils/api_request/database';
import { prettyValue } from '../helpers';

type RecordModalProps = { tableName: string; columns: DatabaseColumn[]; record: Record<string, unknown>; onClose: () => void };

export default function RecordModal({ tableName, columns, record, onClose }: RecordModalProps): React.JSX.Element {
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(JSON.stringify(record, null, 2));
			toast.success('Record copied');
		} catch {
			toast.error('Copy is not available in this browser.');
		}
	};
	return (
		<Modal
			title={`${tableName} record`}
			onClose={onClose}
			width={720}
			footer={
				<button className='button' type='button' onClick={() => void copy()}>
					<Copy aria-hidden='true' /> Copy JSON
				</button>
			}>
			<dl className='db-record'>
				{columns.map((column) => (
					<div key={column.name}>
						<dt>
							<span className='mono'>{column.name}</span>
							{column.type && <small>{column.type}</small>}
						</dt>
						<dd>{record[column.name] === null ? <span className='db-null'>NULL</span> : <pre>{prettyValue(record[column.name])}</pre>}</dd>
					</div>
				))}
			</dl>
		</Modal>
	);
}
