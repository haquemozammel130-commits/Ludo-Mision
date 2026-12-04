import { createRoot } from 'react-dom/client';
import { initPWAUpdater } from './utils/pwaUpdater';
import App from './App.tsx';
import './index.css';

initPWAUpdater();

createRoot(document.getElementById('root')!).render(<App />);
