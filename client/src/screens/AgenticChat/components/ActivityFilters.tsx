import { useAgenticContext } from '../context';
import { ACTIVITY_CATEGORIES } from '../helpers';

const LEVELS = ['all', 'DEBUG', 'INFO', 'WARN', 'ERROR'];

/** Level / category / text filters plus Copy and Clear for the activity log view. */
export default function ActivityFilters({ onCopy }: { onCopy: () => void }): React.JSX.Element {
	const { activity } = useAgenticContext();
	const { filters, setFilters } = activity;
	return (
		<div className='agentic-activity-filters'>
			<select
				className='select'
				aria-label='Level'
				value={filters.level}
				onChange={(event) => setFilters({ ...filters, level: event.target.value })}>
				{LEVELS.map((level) => (
					<option key={level} value={level}>
						{level === 'all' ? 'All levels' : level}
					</option>
				))}
			</select>
			<select
				className='select'
				aria-label='Category'
				value={filters.category}
				onChange={(event) => setFilters({ ...filters, category: event.target.value })}>
				<option value='all'>All categories</option>
				{ACTIVITY_CATEGORIES.map((category) => (
					<option key={category} value={category}>
						{category}
					</option>
				))}
			</select>
			<input
				type='search'
				className='input'
				aria-label='Search activity'
				placeholder='Search events'
				value={filters.query}
				onChange={(event) => setFilters({ ...filters, query: event.target.value })}
			/>
			<button type='button' className='button ghost sm' onClick={onCopy} disabled={!activity.visible.length}>
				Copy
			</button>
			<button type='button' className='button ghost sm' onClick={activity.clear} disabled={!activity.events.length}>
				Clear
			</button>
		</div>
	);
}
