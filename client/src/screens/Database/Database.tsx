import { useState } from 'react';
import { Database as DatabaseIcon, RefreshCw, Search } from 'lucide-react';
import { formatBytes } from '../../utils/format';
import DataGrid from './components/DataGrid';
import RecordModal from './components/RecordModal';
import TableList from './components/TableList';
import { nextSort } from './helpers';
import useDatabase from './useDatabase';
import './Database.css';

/** Read-only SQLite explorer: tables, sortable records, search and record detail. */
export default function Database(): React.JSX.Element {
	const db = useDatabase();
	const [record, setRecord] = useState<Record<string, unknown> | null>(null);
	const tables = db.overview?.tables ?? [];
	const table = db.table;
	return (
		<section className='db-panel' aria-labelledby='db-title'>
			<header className='db-head'>
				<div>
					<p className='eyebrow'>System</p>
					<h2 id='db-title'>Database</h2>
					<p className='db-sub'>
						<span className='badge plain'>{db.overview?.type || 'SQLite'}</span>
						<span className={`badge ${db.overview?.state === 'ready' ? 'success' : db.overview?.state ? 'warning' : 'plain'}`}>
							{db.overview?.state || 'checking'}
						</span>
						<span className='muted'>Read-only</span>
						{db.overview?.sizeBytes !== undefined && <span className='muted'>{formatBytes(db.overview.sizeBytes)}</span>}
						{db.overview?.schemaVersion !== undefined && <span className='muted'>Schema v{db.overview.schemaVersion}</span>}
					</p>
				</div>
				<button className='button sm' type='button' onClick={() => void db.refresh()} disabled={db.loadingOverview}>
					<RefreshCw aria-hidden='true' /> Refresh
				</button>
			</header>
			{db.overviewError && (
				<div className='notice error' role='alert'>
					<span>{db.overviewError}</span>
					<button className='button sm' type='button' onClick={() => void db.refresh()}>
						Retry
					</button>
				</div>
			)}
			{db.loadingOverview && !db.overview ? (
				<div className='db-layout' aria-busy='true' aria-label='Loading database'>
					<div className='skeleton db-skeleton-side' />
					<div className='skeleton db-skeleton-main' />
				</div>
			) : !tables.length && db.overview ? (
				<div className='empty-state'>
					<DatabaseIcon aria-hidden='true' />
					<strong>No tables yet</strong>
					<span>The local database has no user tables to inspect.</span>
				</div>
			) : (
				<div className='db-layout'>
					<TableList tables={tables} selected={db.selected} onSelect={db.setSelected} />
					<div className='db-main'>
						<div className='db-toolbar'>
							<label className='db-search'>
								<Search aria-hidden='true' />
								<input
									className='input'
									type='search'
									aria-label='Search records'
									placeholder={`Search ${db.selected || 'records'}`}
									value={db.search}
									onChange={(event) => db.setSearch(event.target.value)}
								/>
							</label>
							<span className='db-total'>
								{db.loadingTable && <span className='spinner' aria-label='Loading records' />}
								{table ? `${table.total.toLocaleString()} rows` : ''}
							</span>
						</div>
						{db.tableError && (
							<div className='notice error' role='alert'>
								{db.tableError}
							</div>
						)}
						{table && table.records.length > 0 && (
							<DataGrid
								table={table}
								sort={db.sort}
								onSort={(column) => db.setSort(nextSort(db.sort.sort ? db.sort : { sort: table.sort || '', direction: 'asc' }, column))}
								onOpen={setRecord}
							/>
						)}
						{table && !table.records.length && (
							<div className='empty-state'>
								<strong>{db.search ? 'No matching records' : 'This table is empty'}</strong>
								{db.search && <span>Try a different search.</span>}
							</div>
						)}
						{table && table.pages > 1 && (
							<div className='db-pager'>
								<button className='button sm' type='button' disabled={db.page <= 1} onClick={() => db.setPage(db.page - 1)}>
									Previous
								</button>
								<span className='muted'>
									Page {table.page} of {table.pages}
								</span>
								<button className='button sm' type='button' disabled={table.page >= table.pages} onClick={() => db.setPage(db.page + 1)}>
									Next
								</button>
							</div>
						)}
					</div>
				</div>
			)}
			{record && table && <RecordModal tableName={table.table} columns={table.columns} record={record} onClose={() => setRecord(null)} />}
		</section>
	);
}
