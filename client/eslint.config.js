import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactPlugin from 'eslint-plugin-react';
import hooksPlugin from 'eslint-plugin-react-hooks';
import prettierConfig from 'eslint-config-prettier';
import globals from 'globals';

export default [
	{ ignores: ['dist/**', 'node_modules/**'] },
	js.configs.recommended,
	{
		files: ['src/**/*.{ts,tsx}'],
		languageOptions: {
			parser: tsParser,
			parserOptions: { ecmaFeatures: { jsx: true }, sourceType: 'module' },
			globals: {
				...globals.browser,
				XTermInstance: 'readonly',
				XTermFitAddon: 'readonly',
				XTermWebglAddon: 'readonly',
				BodyInit: 'readonly',
				HeadersInit: 'readonly',
				window: 'readonly',
				document: 'readonly',
				localStorage: 'readonly',
				matchMedia: 'readonly',
				URL: 'readonly',
				console: 'readonly',
				React: 'readonly',
				MediaQueryListEvent: 'readonly',
				fetch: 'readonly',
				AbortSignal: 'readonly',
				CustomEvent: 'readonly',
				Response: 'readonly',
				RequestInit: 'readonly',
			},
		},
		plugins: { '@typescript-eslint': tsPlugin, react: reactPlugin, 'react-hooks': hooksPlugin },
		rules: {
			...tsPlugin.configs.recommended.rules,
			...reactPlugin.configs.recommended.rules,
			...hooksPlugin.configs.recommended.rules,
			'react/react-in-jsx-scope': 'off',
			'react/prop-types': 'off',
			'react-hooks/rules-of-hooks': 'error',
			'react-hooks/exhaustive-deps': 'warn',
			'react/no-danger': 'error',
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{ name: 'axios', message: 'Use the centralized API request layer.' },
						{ name: 'lodash', message: 'Use per-method lodash imports when needed.' },
					],
				},
			],
		},
		settings: { react: { version: 'detect' } },
	},
	{
		files: ['src/**/*.{ts,tsx}'],
		ignores: ['src/utils/**'],
		rules: {
			'no-restricted-globals': [
				'error',
				{ name: 'fetch', message: 'Use src/utils/api_request.' },
				{ name: 'XMLHttpRequest', message: 'Use src/utils/api_request.' },
				{ name: 'localStorage', message: 'Use a storage helper.' },
			],
		},
	},
	// Last: turn off stylistic rules that would fight Prettier's formatting.
	prettierConfig,
];
