import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { applyThemeAttributes, getSavedPreset, getSavedThemeMode } from './lib/theme.ts';
import App from './App.tsx';

// Apply saved theme & design preset synchronously before first paint to prevent flash
applyThemeAttributes(getSavedThemeMode('system'), getSavedPreset('studio'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
