import { X } from 'lucide-react';
import { formatBytes } from '../../../utils/format';
import { useLocalModelView } from '../localModelView';
import { optimizationSummary } from '../helpers';

/** Measured before/after values from `/api/local-ai/memory/optimize` (legacy renderOptimization). */
export default function OptimizationReport(): React.JSX.Element | null {
	const { localModel } = useLocalModelView();
	const result = localModel.optimization;
	if (!result) return null;
	const summary = optimizationSummary(result);
	const precheck = result.selectedModelPrecheck;
	return (
		<div className='agent-optimization' role='status'>
			<div className='agent-recovery-head'>
				<strong>Memory optimization</strong>
				<button
					type='button'
					className='icon-button ghost sm'
					aria-label='Dismiss optimization results'
					onClick={localModel.clearOptimization}>
					<X aria-hidden='true' />
				</button>
			</div>
			<p>{summary.headline}</p>
			<div className='table-wrap'>
				<table className='table agent-optimization-table'>
					<thead>
						<tr>
							<th scope='col'>Measurement</th>
							<th scope='col'>Before</th>
							<th scope='col'>After</th>
						</tr>
					</thead>
					<tbody>
						{summary.rows.map(([label, before, after]) => (
							<tr key={label}>
								<th scope='row'>{label}</th>
								<td>{before}</td>
								<td>{after}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{result.temporaryBytesRemoved != null && (
				<p className='agent-inline-note'>Temporary files removed: {formatBytes(result.temporaryBytesRemoved)}</p>
			)}
			{precheck && (
				<p className='agent-inline-note'>
					{precheck.name ?? 'Selected model'}:{' '}
					{precheck.passesSafetyPrecheck
						? 'passes the memory safety precheck.'
						: (precheck.note ?? 'does not pass the memory safety precheck.')}
				</p>
			)}
		</div>
	);
}
