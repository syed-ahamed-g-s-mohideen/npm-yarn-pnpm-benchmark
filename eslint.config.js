import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import jsdoc from 'eslint-plugin-jsdoc';
import a11y from 'eslint-plugin-jsx-a11y-x';
import reactHooks from 'eslint-plugin-react-hooks';
import { reactRefresh } from 'eslint-plugin-react-refresh';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';

export default defineConfig([
    globalIgnores(['dist', 'playwright-report', 'test-results', 'bench/tools/node_modules']),
    js.configs.recommended,
    jsdoc.configs['flat/recommended-typescript-flavor-error'],
    {
        // Every function and class is documented: what it does, what it takes and what it gives back.
        settings: { jsdoc: { mode: 'typescript' } },
        rules: {
            'jsdoc/require-jsdoc': [
                'error',
                {
                    require: {
                        ArrowFunctionExpression: true,
                        ClassDeclaration: true,
                        ClassExpression: true,
                        FunctionDeclaration: true,
                        FunctionExpression: true,
                        MethodDefinition: true,
                    },
                    checkConstructors: true,
                    exemptEmptyConstructors: false,
                },
            ],
            'jsdoc/require-description': 'error',
            'jsdoc/require-param': ['error', { checkConstructors: true, checkDestructured: true }],
            'jsdoc/require-param-description': 'error',
            'jsdoc/require-returns': 'error',
            'jsdoc/require-returns-description': 'error',
            'jsdoc/check-param-names': ['error', { checkDestructured: true }],
            'jsdoc/multiline-blocks': ['error', { noSingleLineBlocks: true, singleLineTags: [] }],
        },
    },
    {
        files: ['**/*.{js,jsx}'],
        plugins: { 'simple-import-sort': simpleImportSort },
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            parserOptions: { ecmaFeatures: { jsx: true } },
            globals: globals.node,
        },
        rules: {
            'simple-import-sort/imports': 'error',
            'simple-import-sort/exports': 'error',
            eqeqeq: 'error',
            'no-duplicate-imports': 'error',
            'no-var': 'error',
            'object-shorthand': 'error',
            'prefer-const': 'error',
        },
    },
    {
        files: ['app/src/**/*.{js,jsx}'],
        extends: [a11y.configs.recommended, reactHooks.configs.flat.recommended, reactRefresh.configs.vite()],
        languageOptions: { globals: globals.browser },
        rules: {
            'no-console': 'error',
            // Scrollable regions must be focusable so keyboard users can scroll them.
            'jsx-a11y-x/no-noninteractive-tabindex': ['error', { roles: ['region'] }],
        },
    },
    {
        files: ['tests/**/*.jsx', 'tests/browser/**/*.js'],
        languageOptions: { globals: { ...globals.node, ...globals.browser } },
    },
    prettier,
    { rules: { curly: ['error', 'all'] } },
]);
