import './ui/style.css';
import { Game } from './core/Game';
import { sfx } from './audio/Sound';

// iOS Safari 핀치 확대 / 더블탭 확대 방지
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}
let lastTouchEnd = 0;
document.addEventListener(
  'touchend',
  (e) => {
    const now = performance.now();
    if (now - lastTouchEnd < 300) e.preventDefault();
    lastTouchEnd = now;
  },
  { passive: false },
);

const game = new Game(document.getElementById('app')!);
game.start();
// 로딩 화면 걷기
const loading = document.getElementById('loading');
if (loading) {
  loading.classList.add('done');
  setTimeout(() => loading.remove(), 500);
}

// 디버그용
(window as unknown as { game: Game }).game = game;
(window as unknown as { sfx: typeof sfx }).sfx = sfx;
