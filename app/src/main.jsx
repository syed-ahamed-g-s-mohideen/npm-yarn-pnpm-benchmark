import '@fontsource-variable/geist';
import './styles/tokens.css';
import './styles/base.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App.jsx';
import { loadResults } from './data/loadResults.js';

const root = document.getElementById('root');
if (!root) {
    throw new Error('index.html has no #root element');
}

createRoot(root).render(
    <StrictMode>
        <App results={loadResults()} />
    </StrictMode>,
);
