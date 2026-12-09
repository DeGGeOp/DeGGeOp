/**
 * 캠페인 "왕국의 칼" — 진행 저장 (localStorage), 보유 부대(로스터)·베테랑·부상 귀환·병과 해금.
 * 스테이지 데이터는 campaign/stages/ (스테이지별 BattleSetup 파일).
 *
 * 흐름: 지도 → 스테이지 소개 → (모병) → 배치 → 전투 → 결과 [결과 확정] / [다시하기]
 *  - [다시하기]: 이번 전투 결과를 버리고 전투 전 부대 그대로 다시 (저장 안 함)
 *  - [결과 확정]: 생존·부상 귀환·경험치·골드·해금·별을 저장
 */
import { clampSize, CONFIG, UNIT_TYPES, UnitTypeId } from '../core/config';
import type { StatBonus } from '../tech/StatModifier';

/** 모병한 부대 하나: 병과 + 인원 */
export interface ArmyEntry {
  type: UnitTypeId;
  size: number;
}

/** 병과 기본 인원으로 부대 만들기 */
export function entry(type: UnitTypeId, size = UNIT_TYPES[type].unitSize): ArmyEntry {
  return { type, size: clampSize(UNIT_TYPES[type], size) };
}

/** 보유 부대 (전투를 거치며 인원·경험이 이어짐) */
export interface RosterUnit {
  /** 고유 번호 (결과 반영할 때 짝 맞춤) */
  uid: number;
  type: UnitTypeId;
  /** 현재 인원 */
  size: number;
  /** 정원 (보충하면 여기까지 채움) */
  max: number;
  /** 경험치 (적 처치 1 + 승리한 전투 생존 시 BATTLE_XP) → 베테랑 등급 */
  xp: number;
  battles: number;
  kills: number;
}

export interface StageRecord {
  cleared: boolean;
  stars: number;
  bestTime: number;
  plays: number;
}

export interface CampaignSave {
  version: 2;
  /** 보유 골드 — 게임의 유일한 재화 (모병·보충·재훈련·테크) */
  gold: number;
  /** 이미 깬 스테이지를 연속으로 다시 이긴 횟수 (보상 감소). 새 스테이지를 깨면 지움 */
  replay?: { stage: number; count: number } | null;
  stages: Record<number, StageRecord>;
  roster: RosterUnit[];
  /** 모병·테크트리를 쓸 수 있는 병과 */
  unlocked: UnitTypeId[];
  nextUid: number;
}

// ---------------------------------------------------------------------------
// 베테랑 · 부상 귀환 · 보충 규칙 (밸런스 값)
// ---------------------------------------------------------------------------

export const VETERAN = {
  /** 등급 이름 (0 = 신병) */
  names: ['신병', '숙련', '정예', '베테랑'],
  /** 등급에 필요한 경험치 */
  xpFor: [0, 12, 30, 60],
  /** 등급당 공격력·방어력 보정 (+3%) */
  perRank: 0.03,
  /** 이긴 전투에서 살아남은 부대가 받는 경험치 */
  battleXp: 4,
};

/** 쓰러진 병사 중 부상으로 돌아오는 비율 (승리 / 패배) */
export const WOUNDED_RETURN = { win: 0.4, lose: 0.2 };

/** 다시 이긴 횟수(0부터) → 기본 보상 배율 (CONFIG.economy.replayFactors) */
export function replayFactor(n: number) {
  const f = CONFIG.economy.replayFactors;
  return f[Math.min(n, f.length - 1)] ?? 1;
}

export function vetRank(u: Pick<RosterUnit, 'xp'>): number {
  let r = 0;
  VETERAN.xpFor.forEach((v, i) => {
    if (u.xp >= v) r = i;
  });
  return r;
}

/** 베테랑 등급 보정 (테크와 같은 StatModifier 형식) */
export function vetBonus(u: Pick<RosterUnit, 'xp'>): StatBonus {
  const r = vetRank(u);
  return r ? { attack: r * VETERAN.perRank, defense: r * VETERAN.perRank } : {};
}

/** 1명 보충 비용 = 병과 기본 비용 ÷ 기본 인원 */
export function refillCostPer(type: UnitTypeId) {
  const t = UNIT_TYPES[type];
  return Math.round(t.cost / t.unitSize);
}
export function refillCost(u: RosterUnit) {
  return (u.max - u.size) * refillCostPer(u.type);
}

/** 보충: 새 병사가 섞이면 경험치는 인원 비율만큼 묽어짐 */
export function refill(s: CampaignSave, uid: number): boolean {
  const u = s.roster.find((x) => x.uid === uid);
  if (!u || u.size >= u.max) return false;
  const cost = refillCost(u);
  if (cost > s.gold) return false;
  s.gold -= cost;
  u.xp = Math.floor((u.xp * u.size) / u.max);
  u.size = u.max;
  return true;
}

/** 재훈련(병과 교환) 비용: 새 병과 1명 비용 × 인원 × 비율 */
export function retrainCost(u: RosterUnit, type: UnitTypeId) {
  const n = clampSize(UNIT_TYPES[type], u.size);
  return Math.round(refillCostPer(type) * n * CONFIG.economy.retrainRate);
}
/** 재훈련: 병과를 바꾸고 경험치 일부만 남김 (인원은 새 병과 범위로) */
export function retrain(s: CampaignSave, uid: number, type: UnitTypeId): boolean {
  const u = s.roster.find((x) => x.uid === uid);
  if (!u || u.type === type || !s.unlocked.includes(type)) return false;
  const cost = retrainCost(u, type);
  if (cost > s.gold) return false;
  s.gold -= cost;
  const t = UNIT_TYPES[type];
  u.type = type;
  u.size = clampSize(t, u.size);
  u.max = clampSize(t, u.max);
  u.xp = Math.floor(u.xp * CONFIG.economy.retrainXpKeep);
  return true;
}

export function addRosterUnit(s: CampaignSave, type: UnitTypeId, size: number): RosterUnit {
  const n = clampSize(UNIT_TYPES[type], size);
  const u: RosterUnit = { uid: s.nextUid++, type, size: n, max: n, xp: 0, battles: 0, kills: 0 };
  s.roster.push(u);
  return u;
}

// ---------------------------------------------------------------------------
// 해금
// ---------------------------------------------------------------------------

/** 처음부터 쓸 수 있는 병과 */
export const START_UNLOCKED: UnitTypeId[] = ['spear'];
/** 잠긴 병과 안내 (모병·테크트리) */
export const UNLOCK_HINT: Partial<Record<UnitTypeId, string>> = {
  sword: '1스테이지 클리어 시 해금',
  archer: '3스테이지 클리어 시 해금',
  cavalry: '이후 스테이지에서 해금',
};
/** 정규군 병과 (모병 목록 순서) */
export const KINGDOM_TYPES: UnitTypeId[] = ['spear', 'pike', 'sword', 'heavyShield', 'archer', 'crossbow', 'cavalry'];
UNLOCK_HINT.pike = '테크트리 창병 「사거리 증가」 마스터 후 골드로 해금';
UNLOCK_HINT.heavyShield = '테크트리 보병 「방패 막기」 마스터 후 골드로 해금';
UNLOCK_HINT.crossbow = '테크트리 궁병 「관통력」 마스터 후 골드로 해금';

/**
 * 테크트리 병과 노드(파이크병 등) 해금 반영: on = 지금 드러난 병과, off = 숨겨진 병과.
 * 꺼진 병과의 보유 부대는 그 계열 기본 병과(파이크병 → 창병)로 되돌림. 되돌린 부대 수를 돌려줌
 */
export function applyTechUnlocks(on: UnitTypeId[], off: UnitTypeId[]): number {
  const s = loadSave();
  let changed = false;
  for (const t of on)
    if (!s.unlocked.includes(t)) {
      s.unlocked.push(t);
      changed = true;
    }
  let reverted = 0;
  for (const t of off) {
    if (s.unlocked.includes(t)) {
      s.unlocked = s.unlocked.filter((x) => x !== t);
      changed = true;
    }
    for (const u of s.roster)
      if (u.type === t) {
        const base = UNIT_TYPES[t].cls as UnitTypeId;
        u.type = base;
        u.size = clampSize(UNIT_TYPES[base], u.size);
        u.max = clampSize(UNIT_TYPES[base], u.max);
        reverted++;
        changed = true;
      }
  }
  if (changed) writeSave(s);
  return reverted;
}

/** 보유 부대 중 이 병과 부대 수 */
export function rosterCount(t: UnitTypeId) {
  return loadSave().roster.filter((u) => u.type === t).length;
}

// ---------------------------------------------------------------------------
// 저장
// ---------------------------------------------------------------------------

const KEY = 'jollaman.campaign.v2';

/** 새 캠페인: 정규군 창병 30명 1부대 지급 */
export function newSave(): CampaignSave {
  const s: CampaignSave = { version: 2, gold: 0, stages: {}, roster: [], unlocked: [...START_UNLOCKED], nextUid: 1 };
  addRosterUnit(s, 'spear', 30);
  return s;
}

export function loadSave(): CampaignSave {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return newSave();
    const s = JSON.parse(raw) as CampaignSave;
    if (s.version !== 2) return newSave();
    const d = newSave();
    return { ...d, ...s, roster: (s.roster ?? []).filter((u) => UNIT_TYPES[u.type]), unlocked: s.unlocked?.length ? s.unlocked : d.unlocked };
  } catch {
    return newSave();
  }
}

export function writeSave(s: CampaignSave) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 저장 불가 (사생활 모드 등) — 무시 */
  }
}

export function resetSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// 골드 지갑 (저장소 직접 — 테크트리·전술 교본 보상도 같은 골드를 씀)
// ---------------------------------------------------------------------------

export function goldNow() {
  return loadSave().gold;
}
export function addGold(n: number) {
  if (!n) return;
  const s = loadSave();
  s.gold += n;
  writeSave(s);
}
/** 골드 쓰기. 모자라면 false (쓰지 않음) */
export function spendGold(n: number): boolean {
  const s = loadSave();
  if (s.gold < n) return false;
  s.gold -= n;
  writeSave(s);
  return true;
}

/** 지금 저장된 해금 병과 (테크트리 화면이 페이지 잠금에 씀) */
export function campaignUnlocked(): UnitTypeId[] {
  return loadSave().unlocked;
}

/** 캠페인을 한 번이라도 진행했는지 */
export function campaignStarted(s: CampaignSave) {
  return Object.keys(s.stages).length > 0;
}

/**
 * 부대가 모두 사라졌고 골드로 1부대도 못 살 때: 왕국이 지원병(창병 30)을 보냄 → 진행이 막히지 않게.
 * 보냈으면 true
 */
export function ensureArmy(s: CampaignSave): boolean {
  if (s.roster.length) return false;
  const cheapest = Math.min(...s.unlocked.map((t) => UNIT_TYPES[t].cost));
  if (s.gold >= cheapest) return false;
  addRosterUnit(s, 'spear', 30);
  return true;
}

/** 별점: 승리 1, 아군 생존 50% 이상 2, 75% 이상 3 */
export function starsFor(victory: boolean, survivalRatio: number) {
  if (!victory) return 0;
  return survivalRatio >= 0.75 ? 3 : survivalRatio >= 0.5 ? 2 : 1;
}

// ---------------------------------------------------------------------------
// 전투 결과 → 저장 (결과 확정 때 적용)
// ---------------------------------------------------------------------------

/** 전투 뒤 부대 하나의 결과 (uid 로 로스터와 짝) */
export interface UnitOutcome {
  uid: number;
  /** 전투 시작 인원 */
  before: number;
  /** 살아남은 인원 (패주해 전장을 벗어난 병사 포함) */
  alive: number;
  kills: number;
}

export interface StageOutcome {
  stage: number;
  victory: boolean;
  time: number;
  stars: number;
  units: UnitOutcome[];
  /** 결과 확정 시 받을 기본 보상 골드 (재도전이면 감소 반영) */
  gold: number;
  /** 감소 전 기본 보상 / 적용된 배율 (재도전 표시용) */
  baseGold: number;
  replayPct: number;
  /** 처음 달성한 별 수 · 별 보너스 골드 */
  newStars: number;
  starGold: number;
  /** 이번에 처음 해금되는 병과 */
  unlocks: UnitTypeId[];
  /** 부대별 부상 귀환 인원 */
  wounded: Record<number, number>;
  /** 부대별 등급 변화 (전 → 후) */
  ranks: Record<number, [number, number]>;
  /** 처음 클리어 */
  firstClear: boolean;
}

/** 결과 계산 (저장은 하지 않음) */
export function computeOutcome(
  s: CampaignSave,
  st: { id: number; reward: { gold: number; unlock?: UnitTypeId[] } },
  victory: boolean,
  time: number,
  units: UnitOutcome[],
  /** 이 스테이지에서 이미 보상받은 별 수 */
  prevStars = 0,
): StageOutcome {
  const before = units.reduce((a, u) => a + u.before, 0);
  const alive = units.reduce((a, u) => a + u.alive, 0);
  const stars = starsFor(victory, alive / Math.max(1, before));
  const rec = s.stages[st.id];
  const firstClear = victory && !rec?.cleared;
  // 재도전: 같은 스테이지를 연속으로 이길수록 감소 (1회 100% → 80% → 60% → 50% 고정)
  const streak = s.replay && s.replay.stage === st.id ? s.replay.count : 0;
  const replayPct = victory && !firstClear ? replayFactor(streak) : 1;
  const baseGold = victory ? st.reward.gold : 0;
  const gold = Math.round(baseGold * replayPct);
  const newStars = victory ? Math.max(0, stars - prevStars) : 0;
  const starGold = newStars * CONFIG.economy.starGold;
  const unlocks = victory ? (st.reward.unlock ?? []).filter((t) => !s.unlocked.includes(t)) : [];
  const wounded: Record<number, number> = {};
  const ranks: Record<number, [number, number]> = {};
  for (const o of units) {
    const r = s.roster.find((x) => x.uid === o.uid);
    if (!r) continue;
    wounded[o.uid] = Math.round((o.before - o.alive) * (victory ? WOUNDED_RETURN.win : WOUNDED_RETURN.lose));
    const xp = r.xp + o.kills + (victory && o.alive > 0 ? VETERAN.battleXp : 0);
    ranks[o.uid] = [vetRank(r), vetRank({ xp })];
  }
  return { stage: st.id, victory, time, stars, units, gold, baseGold, replayPct, newStars, starGold, unlocks, wounded, ranks, firstClear };
}

/** [결과 확정]: 로스터·골드·해금·기록에 반영 */
export function applyOutcome(s: CampaignSave, o: StageOutcome) {
  for (const u of o.units) {
    const r = s.roster.find((x) => x.uid === u.uid);
    if (!r) continue;
    r.size = Math.min(r.max, u.alive + (o.wounded[u.uid] ?? 0));
    r.kills += u.kills;
    r.battles++;
    r.xp += u.kills + (o.victory && u.alive > 0 ? VETERAN.battleXp : 0);
  }
  s.roster = s.roster.filter((r) => r.size > 0);
  s.gold += o.gold + o.starGold;
  if (o.victory) {
    if (o.firstClear) s.replay = null;
    else s.replay = { stage: o.stage, count: (s.replay?.stage === o.stage ? s.replay.count : 0) + 1 };
  }
  for (const t of o.unlocks) if (!s.unlocked.includes(t)) s.unlocked.push(t);
  const rec = s.stages[o.stage] ?? { cleared: false, stars: 0, bestTime: 0, plays: 0 };
  rec.plays++;
  if (o.victory) {
    rec.cleared = true;
    rec.stars = Math.max(rec.stars, o.stars);
    rec.bestTime = rec.bestTime ? Math.min(rec.bestTime, o.time) : o.time;
  }
  s.stages[o.stage] = rec;
}
