import { forwardRef, useRef, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import './SearchField.css';

type SearchFieldProps = {
	value: string;
	onChange: (value: string) => void;
	label: string;
	placeholder?: string;
	/** Shown at the end while the field is empty, for example a keyboard hint. */
	hint?: ReactNode;
	onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void;
	className?: string;
	size?: 'sm' | 'md';
	autoFocus?: boolean;
	enterKeyHint?: 'search' | 'done' | 'go';
};

/**
 * The one search box: the icon sits in its own slot (never over the text), a clear button appears with text, and
 * Escape clears. Every screen uses this instead of its own icon positioning.
 */
const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(props, ref) {
	const { value, onChange, label, placeholder, hint, onKeyDown, className, size = 'md', autoFocus, enterKeyHint = 'search' } = props;
	const own = useRef<HTMLInputElement | null>(null);
	const set_ref = (node: HTMLInputElement | null) => {
		own.current = node;
		if (typeof ref === 'function') ref(node);
		else if (ref) ref.current = node;
	};
	const change = (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value);
	const clear = () => {
		onChange('');
		own.current?.focus();
	};
	const key_down = (event: React.KeyboardEvent<HTMLInputElement>) => {
		onKeyDown?.(event);
		if (event.defaultPrevented) return;
		if (event.key === 'Escape' && value) {
			event.preventDefault();
			event.stopPropagation();
			onChange('');
		}
	};
	return (
		<div className={['search-field', `search-field-${size}`, className].filter(Boolean).join(' ')}>
			<Search className='search-field-icon' aria-hidden='true' />
			<input
				ref={set_ref}
				className='search-field-input'
				type='search'
				value={value}
				onChange={change}
				onKeyDown={key_down}
				placeholder={placeholder}
				aria-label={label}
				autoComplete='off'
				spellCheck={false}
				autoFocus={autoFocus}
				enterKeyHint={enterKeyHint}
			/>
			{value ? (
				<button
					type='button'
					className='search-field-clear'
					aria-label='Clear search'
					data-tooltip='Clear search'
					data-shortcut='Esc'
					onClick={clear}>
					<X aria-hidden='true' />
				</button>
			) : (
				hint && (
					<span className='search-field-hint' aria-hidden='true'>
						{hint}
					</span>
				)
			)}
		</div>
	);
});

export default SearchField;
