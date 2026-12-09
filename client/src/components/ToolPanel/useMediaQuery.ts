import { useEffect, useState } from 'react';

const matches = (query: string): boolean => {
	try {
		return window.matchMedia?.(query).matches ?? false;
	} catch {
		return false;
	}
};

/** Live result of a CSS media query (false where matchMedia is unavailable). */
const useMediaQuery = (query: string): boolean => {
	const [value, setValue] = useState(() => matches(query));
	useEffect(() => {
		const list = window.matchMedia?.(query);
		if (!list) return;
		const update = () => setValue(list.matches);
		update();
		if (typeof list.addEventListener === 'function') {
			list.addEventListener('change', update);
			return () => list.removeEventListener('change', update);
		}
		list.addListener?.(update);
		return () => list.removeListener?.(update);
	}, [query]);
	return value;
};

export default useMediaQuery;
