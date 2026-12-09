import { useRef } from 'react';
import { ListChecks, Search, X } from 'lucide-react';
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
	const input = useRef<HTMLInputElement>(null);
	const clear = () => {
		onClearSearch();
		input.current?.focus();
	};
	const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'Escape' && search) {
			event.preventDefault();
			onClearSearch();
		}
	};
	return (
		<div className='ws-clip-toolbar'>
			<div className='ws-clip-search'>
				<Search aria-hidden='true' className='ws-clip-search-icon' />
				<input
					ref={input}
					className='input'
					type='search'
					aria-label='Search clipboard history'
					placeholder='Search text, titles and folders'
					value={search}
					onChange={(event) => onSearch(event.target.value)}
					onKeyDown={onKeyDown}
					enterKeyHint='search'
				/>
				{search && (
					<button type='button' className='icon-button ghost sm ws-clip-search-clear' aria-label='Clear search' onClick={clear}>
						<X aria-hidden='true' />
					</button>
				)}
			</div>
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
