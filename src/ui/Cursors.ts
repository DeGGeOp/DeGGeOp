/**
 * 전장 마우스 커서 (SVG 를 직접 그려 CSS cursor 로). STYLE.md 잉크 톤: 잉크 선 + 양피지 바탕(어디서나 보이게).
 *  - default: 일반 화살표 (브라우저 기본)
 *  - sword: 근접 병과 선택 + 적 위 → X자로 맞댄 칼
 *  - bow / bowFar: 궁병만 선택 + 적 위 → 당긴 활과 화살 (사거리 밖이면 흐리게)
 *  - xbow / xbowFar: 쇠뇌병만 선택 + 적 위 → 위에서 본 쇠뇌 (사거리 밖이거나 사선이 막히면 흐리게)
 *  - move: 부대 선택 + 땅 위 → 작은 이동 표시 (원 + >)
 *  - select: 아군 위 → 손가락
 */
export type CursorKind = 'default' | 'sword' | 'bow' | 'bowFar' | 'xbow' | 'xbowFar' | 'move' | 'select';

const INK = '#2b2219';
const PAPER = '#efe4c8';
const RED = '#9e2b22';

/** 바탕 테두리(양피지 두꺼운 선) 위에 잉크 선을 한 번 더 그림 */
function svg(body: string, op = 1) {
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${op}">
    <g stroke="${PAPER}" stroke-width="5">${body}</g><g stroke="${INK}" stroke-width="2">${body}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(s.replace(/\s+/g, ' '))}")`;
}

const SWORD = `<path d="M5 5 L20 20 M17 23 L23 17 M21 21 L26 26"/><path d="M27 5 L12 20 M9 17 L15 23 M11 21 L6 26"/>`;
// 활: 왼쪽으로 휜 활대, 뒤로 당겨진 시위(꺾인 선), 시위에 건 화살 (촉은 붉게)
const BOW = `<path d="M8 4 C20 8 20 24 8 28"/><path d="M8 4 L19 16 L8 28"/><path d="M19 16 L30 16"/>`;
const BOW_HEAD = `<path d="M30 16 L26.5 13.5 M30 16 L26.5 18.5" stroke="${RED}" stroke-width="2"/>`;
// 쇠뇌 (위에서 봄): 가로 활채 + 세로 개머리 + 걸쇠까지 당긴 시위 + 볼트 (촉은 붉게)
const XBOW = `<path d="M5 12 Q16 5 27 12"/><path d="M5 12 L16 18 L27 12"/><path d="M16 9 L16 29"/><path d="M13 24 L19 24"/>`;
const XBOW_HEAD = `<path d="M16 3 L13.5 6.5 M16 3 L18.5 6.5 M16 3 L16 9" stroke="${RED}" stroke-width="2"/>`;
const MOVE = `<circle cx="16" cy="18" r="8"/><path d="M13 12 L19 18 L13 24" transform="translate(1 0)"/>`;
// 손가락: 세운 집게손가락 + 접은 손
const HAND = `<path d="M11 15 L11 5.5 a2 2 0 0 1 4 0 L15 13 M15 12 a2 2 0 0 1 4 0 L19 14 M19 13 a2 2 0 0 1 4 0 L23 15 M23 15 a2 2 0 0 1 3.5 0.5 L26 22 C26 27 22 29 18 29 L15 29 C12 29 10 27 8.5 24.5 L5.5 19.5 a2 2 0 0 1 3.4 -2 L11 20"/>`;

const CSS: Record<CursorKind, string> = {
  default: 'default',
  sword: `${svg(SWORD)} 16 16, crosshair`,
  bow: '', // 아래에서 (화살촉만 붉은 잉크)
  bowFar: `${svg(BOW, 0.45)} 16 16, not-allowed`,
  xbow: '',
  xbowFar: `${svg(XBOW, 0.45)} 16 16, not-allowed`,
  move: `${svg(MOVE)} 16 18, pointer`,
  select: `${svg(HAND)} 13 4, pointer`,
};
// 활 커서: 화살촉만 붉은 잉크 (바탕 선 위에 덧그림)
CSS.bow = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${PAPER}" stroke-width="5">${BOW}${BOW_HEAD.replace(`stroke="${RED}" stroke-width="2"`, '')}</g><g stroke="${INK}" stroke-width="2">${BOW}</g>${BOW_HEAD}</svg>`,
)}") 16 16, crosshair`;

CSS.xbow = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${PAPER}" stroke-width="5">${XBOW}${XBOW_HEAD.replace(`stroke="${RED}" stroke-width="2"`, '')}</g><g stroke="${INK}" stroke-width="2">${XBOW}</g>${XBOW_HEAD}</svg>`,
)}") 16 16, crosshair`;

let current: CursorKind = 'default';

/** 캔버스 커서 바꾸기 (같으면 무시) */
export function setCursor(el: HTMLElement, kind: CursorKind, also?: (css: string) => void) {
  if (kind === current) return;
  current = kind;
  el.style.cursor = CSS[kind];
  el.dataset.cursor = kind;
  also?.(kind === 'default' ? '' : CSS[kind]);
}

/** 테스트 화면용: 모든 커서 CSS 값 */
export const CURSOR_CSS = CSS;
