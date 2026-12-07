/** 튜토리얼 챕터 완료 기록 (localStorage) */
const KEY = 'jollaman.tutorial.v1';

export function loadTutorialDone(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { done?: number[] };
    return Array.isArray(v.done) ? v.done : [];
  } catch {
    return [];
  }
}

export function markTutorialDone(id: number) {
  const d = new Set(loadTutorialDone());
  d.add(id);
  try {
    localStorage.setItem(KEY, JSON.stringify({ done: [...d].sort() }));
  } catch {
    /* 저장 불가 — 무시 */
  }
}
