import { sparklinePoints, type Sample } from '../helpers';

type SparklineProps = {
	samples: Sample[];
	label: string;
};

const WIDTH = 120;
const HEIGHT = 32;

/** Tiny inline trend line for a 0–100 series; draws nothing until two samples exist. */
export default function Sparkline({ samples, label }: SparklineProps): React.JSX.Element {
	const points = sparklinePoints(
		samples.map((sample) => sample.value),
		WIDTH,
		HEIGHT,
	);
	if (!points) return <span className='sys-spark is-empty' aria-hidden='true' />;
	const last = samples[samples.length - 1];
	return (
		<svg
			className='sys-spark'
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			preserveAspectRatio='none'
			role='img'
			aria-label={`${label}: ${samples.length} readings, latest ${last.value.toFixed(1)}%`}>
			<polyline points={`${points} ${WIDTH - 2},${HEIGHT} 2,${HEIGHT}`} className='sys-spark-fill' />
			<polyline points={points} className='sys-spark-line' />
		</svg>
	);
}
