export default function BrandMark({ size = 26 }: { size?: number }): React.JSX.Element {
	return (
		<svg className='brand-mark' width={size} height={size} viewBox='0 0 32 32' aria-hidden='true'>
			<rect width='32' height='32' rx='9' fill='var(--ink)' />
			<path
				d='M10.5 10.5l5.5 6.2 5.5-6.2M16 16.7V22.5'
				fill='none'
				stroke='var(--bg)'
				strokeWidth='2.4'
				strokeLinecap='round'
				strokeLinejoin='round'
			/>
			<circle cx='10.5' cy='10.5' r='2.2' fill='var(--bg)' />
			<circle cx='21.5' cy='10.5' r='2.2' fill='var(--bg)' />
			<circle cx='16' cy='22.5' r='2.4' fill='var(--accent)' />
		</svg>
	);
}
