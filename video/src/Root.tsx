import { Composition } from 'remotion';
import { Draft, DRAFT_FRAMES } from './Draft';
import { Film, FILM_SECONDS } from './film/Film';
import { FPS, H, W } from './brand';

export const RemotionRoot = () => (
	<>
		<Composition id='YouNodeFilm' component={Film} durationInFrames={FILM_SECONDS * 60} fps={60} width={W} height={H} />
		<Composition id='YouNodeDraft' component={Draft} durationInFrames={DRAFT_FRAMES} fps={FPS} width={W} height={H} />
	</>
);
