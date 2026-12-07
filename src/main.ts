import './ui/style.css';
import { Game } from './core/Game';

const game = new Game(document.getElementById('app')!);
game.start();

// 디버그용
(window as unknown as { game: Game }).game = game;
