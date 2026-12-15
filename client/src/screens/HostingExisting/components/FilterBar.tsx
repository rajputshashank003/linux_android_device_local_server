import SearchField from '../../../components/SearchField/SearchField';
import type { StateGroup } from '../../HostingOverview/common/helpers';
import type { StateFilter } from '../useHostingExisting';

type Props = {
	query: string;
	filter: StateFilter;
	total: number;
	counts: Record<StateGroup, number>;
	onQuery: (value: string) => void;
	onFilter: (value: StateFilter) => void;
};

const FILTERS: Array<{ key: StateFilter; label: string }> = [
	{ key: 'all', label: 'All' },
	{ key: 'running', label: 'Running' },
	{ key: 'transitioning', label: 'Transitioning' },
	{ key: 'stopped', label: 'Stopped' },
	{ key: 'failed', label: 'Failed' },
];

export default function FilterBar({ query, filter, total, counts, onQuery, onFilter }: Props): React.JSX.Element {
	return (
		<div className='host-toolbar'>
			<SearchField
				className='host-search'
				value={query}
				onChange={onQuery}
				label='Search deployments'
				placeholder='Search by name, image, repository or ID'
			/>
			<div className='pill-tabs host-filters' role='group' aria-label='Filter by status'>
				{FILTERS.map((item) => (
					<button key={item.key} type='button' aria-pressed={filter === item.key} onClick={() => onFilter(item.key)}>
						{item.label}
						<span className='host-count'>{item.key === 'all' ? total : counts[item.key]}</span>
					</button>
				))}
			</div>
		</div>
	);
}
