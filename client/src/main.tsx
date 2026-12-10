import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initSession } from './auth/session';
import './index.css';
import { initInstall } from './lib/install';
import { startSyncEngine } from './sync/engine';

initInstall();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Open the login session from the phone's data (works offline), then start syncing.
void initSession().then(() => startSyncEngine());
