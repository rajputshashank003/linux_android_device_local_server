import { loadFont as loadNewsreader } from '@remotion/google-fonts/Newsreader';
import { loadFont as loadMono } from '@remotion/google-fonts/JetBrainsMono';

export const W = 1920;
export const H = 1080;
export const FPS = 30;

// YouNode light tokens (client/src/styles/tokens.css) on a warm editorial canvas
export const C = {
	canvas: '#f4f1ea',
	ink: '#0b0b0f',
	muted: '#6f6b63',
	accent: '#15803d',
	accentInk: '#ffffff',
	chrome: '#ece8df',
};

export const SERIF = loadNewsreader('normal', { weights: ['400'], subsets: ['latin'] }).fontFamily;
loadNewsreader('italic', { weights: ['400'], subsets: ['latin'] });
export const MONO = loadMono('normal', { weights: ['400'], subsets: ['latin'] }).fontFamily;
// the app's own UI font stack, so typed text matches the captured screen
export const APP_FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
