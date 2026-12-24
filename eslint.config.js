import js from '@eslint/js';
import jsdoc from 'eslint-plugin-jsdoc';
import reactHooks from 'eslint-plugin-react-hooks';
import { reactRefresh } from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

export default defineConfig([
    globalIgnores(['dist', 'bench/tools/node_modules']),
    js.configs.recommended,
    jsdoc.configs['flat/recommended-error'],
    {
        files: ['**/*.{js,jsx}'],
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            parserOptions: { ecmaFeatures: { jsx: true } },
            globals: globals.node,
        },
        settings: { jsdoc: { mode: 'typescript' } },
        rules: {
            // Component names used only in JSX count as used.
            'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z]' }],
            'jsdoc/require-jsdoc': ['error', { require: { FunctionDeclaration: true, MethodDefinition: true } }],
        },
    },
    {
        files: ['app/src/**/*.{js,jsx}'],
        extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite()],
        languageOptions: { globals: globals.browser },
    },
]);
