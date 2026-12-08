# 토탈워 킹덤 — 작업 규칙

- **UI 작업 시 [STYLE.md](STYLE.md)를 반드시 따를 것.** (색·형태·글꼴·문구·금지 항목)
- 사용자에게 보고는 한국어로.
- 개발 서버: `npx vite --port 5173`, 확인 스크린샷은 `.shots/`(git 제외).
- 수치는 `src/core/config.ts`(`CONFIG`), 테크 노드는 `data/techtree.json`, 캠페인 스테이지는 `src/campaign/stages/`.
- 변경 후 `npx tsc --noEmit -p .`, `npm run build`, 관련 `npm run sim:*` 로 확인.
