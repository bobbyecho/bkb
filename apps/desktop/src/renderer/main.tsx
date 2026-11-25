import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { NotificationsProvider } from './ui/Notifications';
import '../../../../assets/fonts/fonts.css';
import './styles.css';
import { applyTheme, readThemePreference } from './use-theme';

const root = document.getElementById('root');
// Lets the stylesheet make room for the macOS window buttons in the header.
document.documentElement.dataset.platform = navigator.userAgent.includes('Mac')
  ? 'darwin'
  : 'other';
applyTheme(readThemePreference());
if (root)
  createRoot(root).render(
    <StrictMode>
      <NotificationsProvider>
        <App />
      </NotificationsProvider>
    </StrictMode>,
  );
