import { defineConfig } from 'vite';

export default defineConfig({
  // 상대 경로로 빌드 → GitHub Pages 하위 경로(/<저장소명>/)나 저장소 이름 변경에도 안전
  base: './',
  build: {
    outDir: 'dist',
    // three.js 단일 청크가 커서 생기는 경고 기준만 완화
    chunkSizeWarningLimit: 1500,
  },
});
