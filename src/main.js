import './styles.css';
import { Game } from './game/Game.js';

const root = document.querySelector('#app');
const game = new Game(root);
globalThis.arteryCity = game;
game.start();
