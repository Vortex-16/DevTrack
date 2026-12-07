module.exports = {
    root: true,
    env: { browser: true, es2022: true },
    extends: [
        'eslint:recommended',
        'plugin:react/recommended',
        'plugin:react/jsx-runtime',
        'plugin:react-hooks/recommended',
    ],
    ignorePatterns: ['dist', '.eslintrc.cjs'],
    parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    settings: { react: { version: '18.3' } },
    plugins: ['react-refresh'],
    overrides: [
        {
            files: ['vite.config.js'],
            env: { node: true },
        },
        {
            files: ['public/firebase-messaging-sw.js'],
            env: { serviceworker: true },
            globals: {
                firebase: 'readonly',
                importScripts: 'readonly',
            },
        },
    ],
    rules: {
        'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
        'react/prop-types': 'off',
        'react/no-unescaped-entities': 'off',
        'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    },
};
