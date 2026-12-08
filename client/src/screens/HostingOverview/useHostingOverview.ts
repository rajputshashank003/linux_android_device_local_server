import { useMemo } from 'react';
import useDeploymentList from './common/useDeploymentList';
import { byNewest, countByState } from './common/helpers';

export const RECENT_LIMIT = 5;

export default function useHostingOverview() {
	const list = useDeploymentList();
	const counts = useMemo(() => countByState(list.apps), [list.apps]);
	const recent = useMemo(() => [...list.apps].sort(byNewest).slice(0, RECENT_LIMIT), [list.apps]);
	return { ...list, counts, recent };
}
