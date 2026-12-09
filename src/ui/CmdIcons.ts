/**
 * 명령 버튼 아이콘 (인라인 SVG, 단색 흰 선, viewBox 24). 외부 이미지 없음.
 * 튜토리얼·전술 교본 문구의 [공격] 같은 표기 옆에도 같은 아이콘을 작게 붙인다.
 */
export type CmdIconId = 'attack' | 'move' | 'hold' | 'run' | 'spearWall' | 'pikeSquare' | 'wedge' | 'testudo' | 'special';

const P: Record<CmdIconId, string> = {
  // 검 두 자루 X 자 (칼날 · 코등이 · 손잡이)
  attack: `<line x1="4" y1="4" x2="15.5" y2="15.5"/><line x1="13" y1="18.5" x2="18.5" y2="13"/><line x1="17" y1="17" x2="20.5" y2="20.5"/>
    <line x1="20" y1="4" x2="8.5" y2="15.5"/><line x1="5.5" y1="13" x2="11" y2="18.5"/><line x1="7" y1="17" x2="3.5" y2="20.5"/>`,
  // >> 겹친 화살표
  move: `<polyline points="4.5,5 11.5,12 4.5,19"/><polyline points="12,5 19,12 12,19"/>`,
  // 앞줄(가로선) + 뒤에 3×3 격자
  hold: `<line x1="3" y1="5" x2="21" y2="5" stroke-width="2.6"/>
    ${[8, 12.5, 17].map((y) => [6, 12, 18].map((x) => `<rect x="${x - 1.4}" y="${y - 1.4}" width="2.8" height="2.8" fill="currentColor" stroke="none"/>`).join('')).join('')}`,
  // 비상구 표지판처럼 달리는 사람
  run: `<circle cx="15.5" cy="4" r="2.1" fill="currentColor" stroke="none"/>
    <polyline points="8,10 12,8 14.5,9.5 13,14"/><polyline points="14.5,9.5 17,12.5 20,12"/>
    <polyline points="13,14 16.5,17 15,21.5"/><polyline points="13,14 9.5,17.5 4.5,17.5"/>`,
  // 창벽진: 세로로 겹친 창 여러 자루
  spearWall: `${[5, 9.7, 14.3, 19].map((x, i) => `<line x1="${x}" y1="${22 - i % 2}" x2="${x}" y2="${8 - i % 2}"/><path d="M${x - 1.9} ${8.5 - i % 2} L${x} ${3 - i % 2} L${x + 1.9} ${8.5 - i % 2} Z" fill="currentColor" stroke-width="1"/>`).join('')}`,
  // 파이크 방진: 앞쪽으로 길게 눕힌 파이크 여러 자루 + 뒤에 밀집한 방진(사각)
  pikeSquare: `<rect x="2.5" y="12" width="7" height="9" fill="currentColor" stroke="none" opacity="0.55"/>${[13, 16.5, 20].map((y) => `<line x1="3" y1="${y}" x2="18.5" y2="${y - 9}"/><path d="M${17.4} ${y - 11.4} L${21.5} ${y - 11} L${19.6} ${y - 7.3} Z" fill="currentColor" stroke-width="1"/>`).join('')}`,
  // 쐐기대형: 뾰족한 삼각형
  wedge: `<path d="M12 2.5 L21 20.5 L3 20.5 Z" stroke-linejoin="round"/><path d="M12 9 L16 17 L8 17 Z" fill="currentColor" stroke="none" opacity="0.55"/>`,
  // 방패 대형: 앞줄 방패 3장 + 위를 덮은 지붕 방패 (상자 모양 방패 벽)
  testudo: `<path d="M3 9.5 L21 9.5" stroke-width="1.6"/>${[3.2, 9.4, 15.6].map((x) => `<rect x="${x}" y="3.5" width="5.2" height="5" rx="0.6" fill="currentColor" stroke="none" opacity="0.55"/><rect x="${x}" y="11" width="5.2" height="9.5" rx="0.8" stroke-width="1.6"/><circle cx="${x + 2.6}" cy="15.7" r="0.9" fill="currentColor" stroke="none"/>`).join('')}`,
  // 특수능력 없음: 반짝이 별
  special: `<path d="M12 3 L14 10 L21 12 L14 14 L12 21 L10 14 L3 12 L10 10 Z" stroke-linejoin="round"/>`,
};

export function cmdIcon(id: CmdIconId, size = 22): string {
  return `<svg class="ci ci-${id}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[id]}</svg>`;
}

const TXT_ICON: [RegExp, CmdIconId][] = [
  [/\[공격\]/g, 'attack'],
  [/\[이동\]/g, 'move'],
  [/\[대기\]/g, 'hold'],
  [/\[달리기\]/g, 'run'],
  [/\[창벽진\]/g, 'spearWall'],
  [/\[파이크 방진\]/g, 'pikeSquare'],
  [/\[쐐기대형\]/g, 'wedge'],
  [/\[방패 대형\]/g, 'testudo'],
  [/\[특수능력\]/g, 'special'],
];

/** 이미 HTML 이스케이프된 문구의 [공격] 같은 표기 옆에 작은 아이콘을 붙임 */
export function withCmdIcons(html: string): string {
  let s = html;
  for (const [re, id] of TXT_ICON) s = s.replace(re, (m) => `<span class="txt-cmd">${cmdIcon(id, 14)}${m}</span>`);
  return s;
}
