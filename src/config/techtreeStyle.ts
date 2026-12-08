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
    /** 연필 회색: 아직 사지 않은 단계 눈금 */
    pencil: '#8E8577',
  },
  /** 폰트 (public/fonts/, 모두 OFL). 화면 글자 대부분이 한국어라 한국어 글꼴이 먼저 */
  fonts: {
    /** 제목·병과 이름 후보 (붓맛·새긴 맛이 있는 한국어 세리프) — 스타일 시트에서 비교 */
    titleCandidates: {
      songMyung: { label: '송명 (Song Myung)', family: "'Song Myung'", weight: 400 },
      hahmlet: { label: '함렡 (Hahmlet) 600', family: "'Hahmlet'", weight: 600 },
      gowunBatang: { label: '고운바탕 볼드', family: "'Gowun Batang'", weight: 700 },
    },
    /** 선택한 제목 글꼴 (titleCandidates 의 키) */
    title: 'songMyung' as 'songMyung' | 'hahmlet' | 'gowunBatang',
    /** 숫자·골드 액수: 올드스타일 숫자 라틴 세리프.
     *  IM Fell English 는 기본 숫자가 올드스타일. (배포용 EB Garamond 서브셋은 onum 기능이 빠져 있어 줄맞춤 숫자로 나옴) */
    number: "'IM Fell English'",
    numberCandidates: { ebGaramond: "'EB Garamond'", imFell: "'IM Fell English'" },
    /** 작은 라벨·본문: 부드러운 휴머니스트 산세리프 */
    body: "'Gowun Dodum', sans-serif",
    /** 제목 자간 */
    titleTracking: '0.05em',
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
    /** 장식 켜기/끄기 (나침반·축척·격자선은 삭제 요청으로 꺼 둠) */
    showGrid: false,
    showCompass: false,
    showScale: false,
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
  /**
   * 노드 그림 — 모두 같은 깃펜·같은 잉크·같은 종이. 외곽선은 노드 id 를 시드로 살짝 불규칙 (항상 같은 결과).
   * 크기는 1배 기준 px (스타일 시트는 2배)
   */
  nodeArt: {
    /** 깃펜 선 굵기 (모든 노드 공통) */
    pen: 1.5,
    /** 보조선: 해칭·각인·분할선 */
    penFine: 0.8,
    /** 외곽선 흔들림 (크기 비율) */
    wobble: 0.022,
    /** 한 번 더 그은 선의 불투명도 (손으로 두 번 따라 그은 느낌) */
    retrace: 0.45,
    /** 해칭 간격·불투명도 */
    hatchGap: 3.4,
    hatchOpacity: 0.5,
    /** 병과 방패 */
    shield: { width: 74, washOpacity: 0.35, divisionOpacity: 0.45, selectedGap: 1.1, ribbonFont: 12 },
    /** 능력치 밀랍 인장 */
    seal: {
      size: 56,
      /** 일부 구매(1~4) 적갈색 밀랍 · 마스터 금색 밀랍 */
      waxPartial: '#7A2E22',
      waxMaster: '#B08A3E',
      /** 울퉁불퉁한 가장자리 정도 */
      bumps: 0.075,
      /** 안쪽 볼록한 링 반지름 비율 */
      ring: 0.7,
      /** 빈 자리(0/5) 스케치 불투명도 */
      emptyOpacity: 0.42,
      /** 점묘 그림자 점 수 */
      stipple: 46,
      /** 골드 부족: 노드 불투명도 */
      poorOpacity: 0.7,
    },
    /** 단계 눈금 (탈리 막대) */
    tally: { length: 13, gap: 4.2 },
    /** 특수 능력: 봉인된 명령서 */
    order: { width: 50, lockedOpacity: 0.55 },
    /** 비용 글자 크기 */
    costSize: 15,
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
    // 제목: 라틴 글자·숫자는 숫자용 세리프, 한글은 선택한 제목 글꼴
    '--tt-serif': `${s.fonts.number}, ${s.fonts.titleCandidates[s.fonts.title].family}, serif`,
    '--tt-title-weight': s.fonts.titleCandidates[s.fonts.title].weight,
    '--tt-num': `${s.fonts.number}, serif`,
    '--tt-sans': s.fonts.body,
    '--tt-tracking': s.fonts.titleTracking,
    '--tt-pencil': p.pencil,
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
