import { ArrowDown, ArrowUp, ArrowUpDown, KeyRound, ShieldOff } from 'lucide-react';
import type { DatabaseTable, SortDirection } from '../../../utils/api_request/database';
import { cellText } from '../helpers';

type DataGridProps = {
	table: DatabaseTable;
	sort: { sort: string; direction: SortDirection };
	onSort: (column: string) => void;
	onOpen: (record: Record<string, unknown>) => void;
};

/** Sortable, scrollable record grid. Clicking (or Enter on) a row opens its detail view. */
export default function DataGrid({ table, sort, onSort, onOpen }: DataGridProps): React.JSX.Element {
	const active = sort.sort || table.sort || '';
	return (
		<div className='table-wrap db-grid'>
			<table className='table'>
				<thead>
					<tr>
						{table.columns.map((column) => {
							const isActive = active === column.name;
							const direction = (sort.sort ? sort.direction : table.direction?.toLowerCase()) === 'desc' ? 'descending' : 'ascending';
							const Icon = !isActive ? ArrowUpDown : direction === 'descending' ? ArrowDown : ArrowUp;
							return (
								<th key={column.name} aria-sort={isActive ? direction : 'none'} scope='col'>
									<button type='button' className='db-sort' onClick={() => onSort(column.name)} data-tooltip={column.type || undefined}>
										{column.primaryKey && <KeyRound aria-label='Primary key' />}
										{column.redacted && <ShieldOff aria-label='Redacted' />}
										<span>{column.name}</span>
										<Icon className='db-sort-icon' aria-hidden='true' />
									</button>
								</th>
							);
						})}
					</tr>
				</thead>
				<tbody>
					{table.records.map((record, index) => (
						<tr
							key={index}
							tabIndex={0}
							onClick={() => onOpen(record)}
							onKeyDown={(event) => {
								if (event.key === 'Enter' || event.key === ' ') {
									event.preventDefault();
									onOpen(record);
								}
							}}>
							{table.columns.map((column) => {
								const value = record[column.name];
								return (
									<td key={column.name} className={value === null ? 'db-null' : undefined}>
										{value === null ? 'NULL' : cellText(value)}
									</td>
								);
							})}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
