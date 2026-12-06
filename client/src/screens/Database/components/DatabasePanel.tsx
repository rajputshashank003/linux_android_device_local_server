import { useDatabaseContext } from '../context';
export default function DatabasePanel() {
	const v = useDatabaseContext(),
		overview = v.overview || {},
		tables = Array.isArray(overview.tables) ? (overview.tables as Array<Record<string, unknown>>) : [],
		table = v.table || {},
		columns = Array.isArray(table.columns) ? (table.columns as Array<Record<string, unknown>>) : [],
		rows = Array.isArray(table.records) ? (table.records as Array<Record<string, unknown>>) : [];
	return (
		<section className='workspace-screen'>
			<header className='screen-heading'>
				<div>
					<p className='eyebrow'>Read-only inspection</p>
					<h1>Data Explorer</h1>
					<p>
						{String(overview.type || 'SQLite')} · {String(overview.state || 'Checking')} · read-only
					</p>
				</div>
				<button className='button' onClick={() => void v.refresh()}>
					Refresh
				</button>
			</header>
			{v.error && <p role='alert'>{v.error}</p>}
			<div className='toolbar-row'>
				<label>
					Table{' '}
					<select aria-label='Database table' value={v.selected} onChange={(e) => v.setSelected(e.target.value)}>
						{tables.map((t, i) => (
							<option key={String(t.name || i)} value={String(t.name)}>
								{String(t.name)} ({String(t.recordCount)})
							</option>
						))}
					</select>
				</label>
				<input
					aria-label='Search database rows'
					value={v.search}
					onChange={(e) => {
						v.setSearch(e.target.value);
						v.setPage(1);
					}}
					placeholder='Search rows'
				/>
				<span>
					Page {String(table.page || v.page)} · {String(table.total ?? 0)} rows
				</span>
			</div>
			{v.loading ? (
				<p role='status'>Loading database…</p>
			) : (
				<div className='table-scroll'>
					<table>
						<thead>
							<tr>
								{columns.map((c, i) => (
									<th key={String(c.name || i)}>{String(c.name || '')}</th>
								))}
							</tr>
						</thead>
						<tbody>
							{rows.map((row, i) => (
								<tr key={String(row.id || i)}>
									{columns.map((c, j) => (
										<td key={String(c.name || j)}>{String(row[String(c.name)] ?? '')}</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
					{!rows.length && <p className='empty-state'>No rows found.</p>}
				</div>
			)}
			<div className='toolbar-row'>
				<button className='button' disabled={v.page <= 1} onClick={() => v.setPage(v.page - 1)}>
					Previous
				</button>
				<button
					className='button'
					disabled={Number(table.page || v.page) >= Number(table.pages || 1)}
					onClick={() => v.setPage(v.page + 1)}>
					Next
				</button>
			</div>
		</section>
	);
}
