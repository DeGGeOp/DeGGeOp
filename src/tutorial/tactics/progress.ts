/** 전술 교본 진행 저장 (장별 클리어·최고 별) */
const KEY = 'jollaman.tactics.v1';

export type TacticsProgress = Record<string, { cleared: boolean; stars: number }>;

export function loadTactics(): TacticsProgress {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export function recordTactics(id: string, victory: boolean, stars: number): TacticsProgress {
  const p = loadTactics();
  const r = p[id] ?? { cleared: false, stars: 0 };
  if (victory) {
    r.cleared = true;
    r.stars = Math.max(r.stars, stars);
  }
  p[id] = r;
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* 저장 실패는 무시 */
  }
  return p;
}
