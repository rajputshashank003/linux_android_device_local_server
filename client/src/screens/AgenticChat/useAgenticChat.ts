import { useMemo } from 'react';
import { readStorage, writeStorage } from '../../utils/storage';
export default function useAgenticChat() {
	return useMemo(() => {
		let owner = readStorage('myforever-conversation-owner');
		if (!owner) {
			owner = crypto.randomUUID().replaceAll('-', '');
			writeStorage('myforever-conversation-owner', owner);
		}
		return { owner };
	}, []);
}
