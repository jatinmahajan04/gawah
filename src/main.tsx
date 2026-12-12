import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/500.css';
import '@fontsource/figtree/600.css';
import '@fontsource/mukta/400.css';
import '@fontsource/mukta/500.css';
import '@fontsource/mukta/600.css';
import '@fontsource/jetbrains-mono/400.css';
import './index.css';
import App from './App.tsx';
import Regulator from './components/Regulator.tsx';
import Showcase from './showcase/Showcase.tsx';

const params = new URLSearchParams(window.location.search);
const view = params.get('view');
// The one link is the showcase with both sides. ?view=app (a borrower's phone, and the debug mode the tests
// drive) and ?view=regulator show one side alone.
const page = view === 'regulator' ? <Regulator /> : view === 'app' || params.get('debug') === '1' ? <App /> : <Showcase />;

createRoot(document.getElementById('root')!).render(<StrictMode>{page}</StrictMode>);
