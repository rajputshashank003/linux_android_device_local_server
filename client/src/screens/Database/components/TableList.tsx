import type { DatabaseTableSummary } from '../../../utils/api_request/database';

type TableListProps = { tables: DatabaseTableSummary[]; selected: string; onSelect: (name: string) => void };

/** Table navigator: a list on wide screens, a native select on phones. */
export default function TableList({ tables, selected, onSelect }: TableListProps): React.JSX.Element {
	return (
		<>
			<nav className='db-tables' aria-label='Database tables'>
				<p className='eyebrow'>Tables · {tables.length}</p>
				<ul>
					{tables.map((table) => (
						<li key={table.name}>
							<button type='button' aria-current={table.name === selected ? 'true' : undefined} onClick={() => onSelect(table.name)}>
								<span className='mono'>{table.name}</span>
								<span className='db-count'>{table.recordCount.toLocaleString()}</span>
							</button>
						</li>
					))}
				</ul>
			</nav>
			<label className='field db-table-select'>
				<span>Table</span>
				<select className='select' value={selected} onChange={(event) => onSelect(event.target.value)}>
					{tables.map((table) => (
						<option key={table.name} value={table.name}>
							{table.name} ({table.recordCount})
						</option>
					))}
				</select>
			</label>
		</>
	);
}
