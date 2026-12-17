import { HashRouter } from 'react-router';
import { AppRoutes } from './router';
import { ThemeProvider } from './theme';
import { UpdatePrompt } from '../ui/components/UpdatePrompt';

export function App() {
  return (
    <ThemeProvider>
      <HashRouter>
        <AppRoutes />
        <UpdatePrompt />
      </HashRouter>
    </ThemeProvider>
  );
}
