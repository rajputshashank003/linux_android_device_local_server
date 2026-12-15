import { ListChecks } from 'lucide-react';
import SearchField from '../../../../components/SearchField/SearchField';
import type { ClipboardSort } from '../../../../utils/api_request/clipboard';

type Props = {
	search: string;
	sort: ClipboardSort;
	selecting: boolean;
	onSearch: (value: string) => void;
	onClearSearch: () => void;
	onSort: (sort: ClipboardSort) => void;
	onSelecting: (on: boolean) => void;
};

const SORTS: { value: ClipboardSort; label: string }[] = [
	{ value: 'newest', label: 'Newest' },
	{ value: 'oldest', label: 'Oldest' },
];

/** Search (debounced by the library hook), sort order and the selection-mode toggle. */
export default function ClipboardToolbar({
	search,
	sort,
	selecting,
	onSearch,
	onClearSearch,
	onSort,
	onSelecting,
}: Props): React.JSX.Element {
	// Clearing skips the search debounce so the full list comes back at once.
	const change = (value: string) => (value ? onSearch(value) : onClearSearch());
	return (
		<div className='ws-clip-toolbar'>
			<SearchField
				className='ws-clip-search'
				value={search}
				onChange={change}
				label='Search clipboard history'
				placeholder='Search text, titles and folders'
			/>
			<div className='ws-clip-toolbar-end'>
				<div className='ws-clip-seg' role='group' aria-label='Sort order'>
					{SORTS.map((option) => (
						<button key={option.value} type='button' aria-pressed={sort === option.value} onClick={() => onSort(option.value)}>
							{option.label}
						</button>
					))}
				</div>
				<button
					type='button'
					className={selecting ? 'button sm ws-clip-select is-on' : 'button sm ws-clip-select'}
					aria-pressed={selecting}
					onClick={() => onSelecting(!selecting)}>
					<ListChecks aria-hidden='true' /> Select
				</button>
			</div>
		</div>
	);
}
