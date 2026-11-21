import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '../../../../assets/fonts/fonts.css';
import './styles.css';
import { applyTheme, readThemePreference } from './use-theme';

const root = document.getElementById('root');
applyTheme(readThemePreference());
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
