export default function BrandMark({ size = 26 }: { size?: number }): React.JSX.Element {
	return (
		<svg className='brand-mark' width={size} height={size} viewBox='0 0 32 32' aria-hidden='true'>
			<rect width='32' height='32' rx='9' fill='var(--ink)' />
			<path d='M9 22V11.5l7 6 7-6V22' fill='none' stroke='var(--bg)' strokeWidth='2.6' strokeLinecap='round' strokeLinejoin='round' />
			<circle cx='23.5' cy='8.5' r='2.5' fill='var(--accent)' />
		</svg>
	);
}
