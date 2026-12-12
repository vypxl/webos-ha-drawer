import { render } from '@solidjs/web';
import './styles/drawer.css';
import { App } from './App';

const root = document.getElementById('app');
if (root) {
  render(() => <App />, root);
}
