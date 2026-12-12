import { render } from '@solidjs/web';
import './styles/drawer.css';
import { App } from './App';

document.addEventListener('webOSRelaunch', () => {
  (window as Window & { PalmSystem?: { activate(): void } }).PalmSystem?.activate();
});

const root = document.getElementById('app');
if (root) {
  render(() => <App />, root);
}
