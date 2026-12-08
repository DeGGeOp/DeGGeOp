import { defineConfig, Plugin } from 'vite';
import { existsSync } from 'node:fs';
import { CONFIG } from './src/core/config';

/** 게임 이름(CONFIG.gameTitle) → index.html 의 %GAME_TITLE% / %GAME_TITLE_EN%, 홈 화면 추가용 manifest 생성 */
function gameTitle(): Plugin {
  const manifest = () =>
    JSON.stringify(
      {
        name: CONFIG.gameTitle,
        short_name: CONFIG.gameTitle,
        description: `${CONFIG.gameTitle} (${CONFIG.gameTitleEn}) - 3D 중세 RTS`,
        start_url: './',
        scope: './',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#9fd3f5',
        theme_color: '#9fd3f5',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        ],
      },
      null,
      2,
    );
  return {
    name: 'game-title',
    transformIndexHtml: (html) => html.replaceAll('%GAME_TITLE_EN%', CONFIG.gameTitleEn).replaceAll('%GAME_TITLE%', CONFIG.gameTitle),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.endsWith('/manifest.webmanifest')) return next();
        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(manifest());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest() });
    },
  };
}

export default defineConfig({
  // 상대 경로로 빌드 → GitHub Pages 하위 경로(/<저장소명>/)나 저장소 이름 변경에도 안전
  base: './',
  plugins: [gameTitle()],
  // public/art/ 에 직접 그린 그림이 있는지 (없으면 요청 자체를 하지 않아 404 없음)
  define: {
    __ART__: JSON.stringify({ emblem: existsSync('public/art/emblem.png'), logo: existsSync('public/art/logo.png') }),
  },
  build: {
    outDir: 'dist',
    // three.js 단일 청크가 커서 생기는 경고 기준만 완화
    chunkSizeWarningLimit: 1500,
  },
});
