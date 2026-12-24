import './app/loading';
import '@fontsource-variable/hanken-grotesk/wght.css';
import '@fontsource/m-plus-rounded-1c/latin-500.css';
import '@fontsource/m-plus-rounded-1c/latin-700.css';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createStage } from './app/stage';
import { KITS } from './chores/kits';
import './style.css';
import { KITCHEN_BOXES } from './world/Kitchen';

const stage = createStage(KITCHEN_BOXES, KITS);
// The play tests read Bit's position and the draw counts from here.
Object.assign(window, { stage });

createRoot(document.getElementById('root')!).render(<App stage={stage} />);
