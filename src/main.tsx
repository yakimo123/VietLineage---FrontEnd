import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { installSpotlight } from '@/shared/lib/spotlight';
import '@/shared/styles/tokens.css';
import '@/shared/styles/global.css';

installSpotlight();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
