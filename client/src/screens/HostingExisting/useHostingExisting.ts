import { useMemo, useState } from 'react';
import useDeploymentList from '../HostingOverview/common/useDeploymentList';
import useDeploymentActions from '../HostingOverview/common/useDeploymentActions';
import { byNewest, countByState, matchesQuery, stateGroup, type StateGroup } from '../HostingOverview/common/helpers';

export type StateFilter = 'all' | StateGroup;

export default function useHostingExisting() {
	const list = useDeploymentList();
	const [query, setQuery] = useState('');
	const [filter, setFilter] = useState<StateFilter>('all');
	const actions = useDeploymentActions({ onSettled: list.refresh, onDeleted: list.refresh });

	const counts = useMemo(() => countByState(list.apps), [list.apps]);
	const visible = useMemo(
		() => list.apps.filter((app) => (filter === 'all' || stateGroup(app) === filter) && matchesQuery(app, query)).sort(byNewest),
		[filter, list.apps, query],
	);

	return { ...list, ...actions, query, setQuery, filter, setFilter, counts, visible };
}

export type HostingExistingModel = ReturnType<typeof useHostingExisting>;
