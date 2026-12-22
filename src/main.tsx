import '@fontsource-variable/hanken-grotesk/wght.css';
import '@fontsource/m-plus-rounded-1c/latin-500.css';
import '@fontsource/m-plus-rounded-1c/latin-700.css';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createStage } from './app/stage';
import './style.css';
import { BENCH_BOXES } from './world/Workbench';

const stage = createStage(BENCH_BOXES);
// The play tests read Bit's position and the draw counts from here.
Object.assign(window, { stage });

createRoot(document.getElementById('root')!).render(<App stage={stage} />);
