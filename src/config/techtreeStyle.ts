/**
 * 테크트리 화면 스타일 — "살아있는 전쟁 지도" (옛 지휘관 책상 위 손으로 그린 원정 장부).
 * 색·선 굵기·불투명도·간격·애니메이션 시간 등 모든 시각 수치는 여기서만 바꾼다.
 * (CSS 는 이 값을 --tt-* 변수로 받아 씀: applyTechtreeStyle)
 */
export const TECHTREE_STYLE = {
  /** 팔레트 — 이 색만 쓴다 */
  palette: {
    parchment: '#E8DCC0',
    parchmentDark: '#D9C9A3',
    /** 철 몰식자 잉크 갈색 */
    ink: '#3B2A1A',
    inkBlack: '#1E1812',
    /** 왕국 파랑: 선택된 병과·선택 강조 */
    royal: '#2F4A7A',
    /** 인장 빨강: 경고·골드 부족에만 */
    seal: '#8E2A22',
    /** 바랜 금색: 구매한 단계·마스터 */
    gold: '#B08A3E',
  },
  fonts: {
    /** 제목·숫자(큰 골드 액수): 옛 스타일 세리프 (라틴 글자) → 한국어는 명조 */
    serif: "'Cormorant Garamond', 'Nanum Myeongjo', serif",
    /** 본문·작은 숫자: 산세리프 */
    sans: "'Pretendard Variable', Pretendard, sans-serif",
  },
  /** 양피지 텍스처 (SVG feTurbulence → 캔버스에 한 번 그려 캐시) */
  paper: {
    seed: 7,
    /** 색조 얼룩: 아주 낮은 주파수 노이즈, 짙은 양피지색을 이 불투명도까지 섞음 */
    toneFreq: 0.0032,
    toneOpacity: 0.55,
    /** 섬유질: 가로로 길게 늘어진 가는 노이즈 [x, y 주파수] */
    fiberFreq: [0.008, 0.45] as [number, number],
    fiberOpacity: 0.11,
    /** 잔 알갱이 */
    grainFreq: 0.9,
    grainOpacity: 0.1,
    /** 물 얼룩 (화면 비율 좌표, 반지름 = 짧은 변 비율) — 가장자리 근처에 몇 개 */
    stains: [
      { x: 0.07, y: 0.8, r: 0.1, opacity: 0.1 },
      { x: 0.94, y: 0.15, r: 0.075, opacity: 0.09 },
      { x: 0.84, y: 0.9, r: 0.05, opacity: 0.07 },
    ],
    /** 그을린 가장자리: 짧은 변 대비 두께, 불투명도 */
    burnWidth: 0.11,
    burnOpacity: 0.42,
    /** 캐시 크기 단위 (px): 화면 크기를 이 단위로 올려 같은 크기면 다시 만들지 않음 */
    cacheStep: 256,
  },
  /** 지도 장식 (노드 연결선보다 훨씬 옅고 얇게, 노드에서 끝나지 않게 화면 끝에서 끝까지) */
  deco: {
    /** 위도선·경도선 */
    gridOpacity: 0.06,
    gridWidth: 0.8,
    gridSpacing: 170,
    /** 나침반 장미 (왼쪽 아래 구석) */
    compassSize: 104,
    compassOpacity: 0.16,
    /** 축척 막대 (오른쪽 아래) */
    scaleOpacity: 0.22,
    scaleWidth: 120,
  },
  header: {
    goldSize: 34,
    pageSize: 15,
    diamond: 7,
  },
  arrows: {
    /** 잉크 화살표 크기·선 굵기 */
    size: 40,
    stroke: 2.4,
    /** 터치 영역 최소 (px) */
    hit: 56,
  },
  buttons: {
    border: 1.5,
    radius: 2,
  },
  /** 페이지 전환 시간 (ms) */
  pageTurnMs: 250,
};

/** 루트 요소에 CSS 변수로 심기 */
export function applyTechtreeStyle(el: HTMLElement) {
  const s = TECHTREE_STYLE;
  const p = s.palette;
  const v: Record<string, string | number> = {
    '--tt-paper': p.parchment,
    '--tt-paper-dark': p.parchmentDark,
    '--tt-ink': p.ink,
    '--tt-ink-black': p.inkBlack,
    '--tt-royal': p.royal,
    '--tt-seal': p.seal,
    '--tt-gold': p.gold,
    '--tt-serif': s.fonts.serif,
    '--tt-sans': s.fonts.sans,
    '--tt-gold-size': `${s.header.goldSize}px`,
    '--tt-page-size': `${s.header.pageSize}px`,
    '--tt-diamond': `${s.header.diamond}px`,
    '--tt-arrow-hit': `${s.arrows.hit}px`,
    '--tt-btn-border': `${s.buttons.border}px`,
    '--tt-btn-radius': `${s.buttons.radius}px`,
    '--tt-turn': `${s.pageTurnMs}ms`,
  };
  for (const [k, val] of Object.entries(v)) el.style.setProperty(k, String(val));
}
