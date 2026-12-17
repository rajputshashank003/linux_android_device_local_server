import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useDialog } from '../../components/Dialog/DialogContext';
import { hostingApi, type HostingStatus } from '../../utils/api_request/hosting';
import { errorMessage, isSafeId } from '../HostingOverview/common/helpers';
import { buildPayload, initialValues, MAX_ENV, NODE_DEFAULT_PORT, validate, type DeployKind, type FormValues } from './helpers';

type TextField = Exclude<keyof FormValues, 'kind' | 'env' | 'visibility'>;

export default function useHostingNew() {
	const { confirm } = useDialog();
	const navigate = useNavigate();
	const [values, setValues] = useState<FormValues>(initialValues);
	const [attempted, setAttempted] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState('');
	const [status, setStatus] = useState<HostingStatus | null>(null);
	const [statusError, setStatusError] = useState('');
	const nextEnvId = useRef(2);
	const mounted = useRef(true);

	useEffect(() => {
		mounted.current = true;
		hostingApi
			.status()
			.then((result) => mounted.current && setStatus(result))
			.catch((error: unknown) => mounted.current && setStatusError(errorMessage(error, 'Hosting runtime status is unavailable.')));
		return () => {
			mounted.current = false;
		};
	}, []);

	const errors = useMemo(() => validate(values), [values]);
	const visibleErrors = attempted ? errors : {};

	const setField = useCallback((field: TextField, value: string) => setValues((current) => ({ ...current, [field]: value })), []);

	/** Switching type keeps every value; Node.js gets its default port only when the port is blank. */
	const setKind = useCallback((kind: DeployKind) => {
		setValues((current) => ({
			...current,
			kind,
			port: kind === 'node-source' && !current.port.trim() ? String(NODE_DEFAULT_PORT) : current.port,
		}));
	}, []);

	const setVisibility = useCallback((visibility: FormValues['visibility']) => setValues((c) => ({ ...c, visibility })), []);

	const addEnv = useCallback(() => {
		setValues((current) =>
			current.env.length >= MAX_ENV ? current : { ...current, env: [...current.env, { id: nextEnvId.current++, key: '', value: '' }] },
		);
	}, []);
	const updateEnv = useCallback((id: number, patch: { key?: string; value?: string }) => {
		setValues((current) => ({ ...current, env: current.env.map((row) => (row.id === id ? { ...row, ...patch } : row)) }));
	}, []);
	const removeEnv = useCallback((id: number) => {
		setValues((current) => {
			const env = current.env.filter((row) => row.id !== id);
			return { ...current, env: env.length ? env : [{ id: nextEnvId.current++, key: '', value: '' }] };
		});
	}, []);

	const submit = useCallback(
		async (event?: FormEvent) => {
			event?.preventDefault();
			if (submitting) return;
			setAttempted(true);
			setSubmitError('');
			if (Object.keys(errors).length) {
				toast.error('Fix the highlighted fields before deploying.');
				return;
			}
			if (values.visibility === 'public') {
				const accepted = await confirm({
					title: 'Publish this application publicly?',
					message:
						'Public applications bypass YouNode authentication and are reachable by anyone with the link. Continue only for an application you trust.',
					confirmLabel: 'Deploy publicly',
					danger: true,
				});
				if (!accepted) return;
			}
			setSubmitting(true);
			try {
				const payload = buildPayload(values);
				const result = values.kind === 'node-source' ? await hostingApi.source(payload) : await hostingApi.create(payload);
				if (!isSafeId(result?.id)) throw new Error('The server did not return a valid deployment ID.');
				toast.success(`${String(payload.name)} is being deployed.`);
				navigate(`/deployed/${result.id}`);
			} catch (error) {
				if (mounted.current) setSubmitError(errorMessage(error, 'Deployment failed. Your form values are kept.'));
			} finally {
				if (mounted.current) setSubmitting(false);
			}
		},
		[confirm, errors, navigate, submitting, values],
	);

	return {
		values,
		errors: visibleErrors,
		errorCount: attempted ? Object.keys(errors).length : 0,
		submitting,
		submitError,
		status,
		statusError,
		setField,
		setKind,
		setVisibility,
		addEnv,
		updateEnv,
		removeEnv,
		submit,
	};
}

export type HostingNewModel = ReturnType<typeof useHostingNew>;
