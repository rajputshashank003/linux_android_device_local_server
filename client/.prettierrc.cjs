// Formatting is owned by Prettier, not by hand or by agents. Pre-commit runs it on staged files
// and CI runs `npm run format:check`. Options follow the team's photo-room setup.
module.exports = {
	arrowParens: 'always',
	bracketSpacing: true,
	bracketSameLine: true,
	embeddedLanguageFormatting: 'auto',
	endOfLine: 'lf',
	htmlWhitespaceSensitivity: 'css',
	jsxSingleQuote: true,
	printWidth: 140,
	proseWrap: 'preserve',
	quoteProps: 'as-needed',
	semi: true,
	singleQuote: true,
	tabWidth: 2,
	trailingComma: 'all',
	useTabs: true,
};
