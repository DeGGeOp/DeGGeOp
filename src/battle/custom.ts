/**
 * 커스텀 배틀: 설정 화면의 값(CustomConfig) → 전투 설정(BattleSetup).
 * 맵은 전술 교본·캠페인 맵을 재사용, 양측 배치는 autoPlacements (아군은 배치 단계에서 옮길 수 있음).
 */
import { clampSize, UNIT_TYPES, unitCost, UnitTypeId } from '../core/config';
import { MAP_BORDER_FIELD, MapDef } from '../core/MapDef';
import { CH2 } from '../tutorial/tactics/ch2';
import { CH5 } from '../tutorial/tactics/ch5';
import { CH6 } from '../tutorial/tactics/ch6';
import { fieldMap } from '../tutorial/tactics/maps';
import type { AiDifficulty, BattleSetup } from './BattleSetup';
import { ownedLevels } from '../tech/TechTree';
import { autoPlacements, mirrorZone, PLAYER_ZONE } from './deploy';

export type CustomMapId = 'plain' | 'hill' | 'river' | 'forest' | 'rocks' | 'random';

export const CUSTOM_MAPS: { id: CustomMapId; label: string; desc: string }[] = [
  { id: 'plain', label: '평지', desc: '넓은 평원 (전술 교본 6장)' },
  { id: 'hill', label: '언덕', desc: '가운데 언덕 하나 — 먼저 차지하는 쪽이 유리 (전술 교본 2장)' },
  { id: 'river', label: '강과 다리', desc: '건널 수 없는 강 + 다리 하나 (전술 교본 5장)' },
  { id: 'forest', label: '숲과 길', desc: '숲·길·습지·개울이 있는 들판 (캠페인 1장)' },
  { id: 'rocks', label: '바위 지대', desc: '가운데 바위가 흩어진 들판 — 큰 바위는 돌아가고 화살을 막음' },
  { id: 'random', label: '랜덤 생성', desc: '언덕·숲·바위·습지를 무작위로 배치' },
];

export interface CustomConfig {
  map: CustomMapId;
  /** 랜덤 맵 시드 (같은 값이면 같은 맵) */
  seed: number;
  mode: 'budget' | 'free';
  /** 예산 모드: 양측 같은 금화 */
  budget: number;
  player: { type: UnitTypeId; size: number }[];
  enemy: { type: UnitTypeId; size: number }[];
  difficulty: AiDifficulty;
  stamina: boolean;
  conceal: boolean;
  /** 테크트리 보정을 아군에 적용 */
  tech: boolean;
  /** 제한 시간 (분, 0 = 없음) */
  timeLimit: 0 | 5 | 10;
}

export const MAX_UNITS = 12;
export const BUDGET_MIN = 1000;
export const BUDGET_MAX = 10000;
export const TYPES: UnitTypeId[] = ['spear', 'sword', 'archer', 'cavalry'];

export function defaultCustom(): CustomConfig {
  const army = (['spear', 'sword', 'sword', 'spear', 'archer', 'cavalry'] as UnitTypeId[]).map((type) => ({ type, size: UNIT_TYPES[type].unitSize }));
  return {
    map: 'plain',
    seed: 1,
    mode: 'budget',
    budget: 4000,
    player: army.map((a) => ({ ...a })),
    enemy: army.map((a) => ({ ...a })),
    difficulty: 'normal',
    stamina: true,
    conceal: true,
    tech: true,
    timeLimit: 0,
  };
}

export const armyCost = (army: { type: UnitTypeId; size: number }[]) => army.reduce((a, u) => a + unitCost(UNIT_TYPES[u.type], u.size), 0);

/** 랜덤 편성: 예산 모드면 예산 안에서, 자유 모드면 4~10부대 */
export function randomArmy(cfg: CustomConfig, rnd = Math.random): { type: UnitTypeId; size: number }[] {
  const out: { type: UnitTypeId; size: number }[] = [];
  // 보병 위주 (창·검 각 30%, 궁병 20%, 기병 20%)
  const pickType = (): UnitTypeId => {
    const r = rnd();
    return r < 0.3 ? 'spear' : r < 0.6 ? 'sword' : r < 0.8 ? 'archer' : 'cavalry';
  };
  const target = cfg.mode === 'free' ? 4 + Math.floor(rnd() * 7) : MAX_UNITS;
  for (let tries = 0; out.length < target && tries < 60; tries++) {
    const t = UNIT_TYPES[pickType()];
    const size = clampSize(t, Math.round(t.minSize + rnd() * (t.maxSize - t.minSize)));
    if (cfg.mode === 'budget') {
      const left = cfg.budget - armyCost(out);
      let n = size;
      while (n > t.minSize && unitCost(t, n) > left) n--;
      if (unitCost(t, n) > left) continue;
      out.push({ type: t.id, size: n });
    } else out.push({ type: t.id, size });
  }
  return out;
}

/** 시드로 만드는 랜덤 맵 */
function randomMap(seed: number): MapDef {
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const span = (a: number, b: number) => a + r() * (b - a);
  const side = () => (r() < 0.5 ? -1 : 1);
  const hills: [number, number, number, number][] = [];
  for (let i = 0, n = 1 + Math.floor(r() * 3); i < n; i++) hills.push([span(-70, 70), span(-30, 30), span(18, 32), span(3, 8)]);
  const forests = Array.from({ length: Math.floor(r() * 3) + 1 }, () => ({ x: side() * span(45, 90), z: span(-50, 50), rx: span(10, 20), rz: span(10, 22), rot: span(-0.5, 0.5) }));
  const rocks = Array.from({ length: Math.floor(r() * 3) }, () => ({ x: span(-60, 60), z: span(-8, 8), rx: span(6, 12), rz: span(5, 9), rot: span(-1, 1) }));
  const marshes = r() < 0.5 ? [{ x: side() * span(30, 80), z: span(-10, 10), rx: span(10, 18), rz: span(8, 14), rot: span(-0.5, 0.5) }] : [];
  return fieldMap(`랜덤 들판 #${seed}`, 100 + seed, {
    hills,
    forests,
    rocks,
    marshes,
    relief: 0.25,
    keyPoints: hills.filter((h) => Math.abs(h[1]) < 20 && h[3] > 4).map((h) => ({ x: h[0], z: h[1], r: h[2] * 0.4 })),
  });
}

const HILL_MAP: MapDef = { ...CH2.map, name: '외딴 언덕', keyPoints: [{ x: CH2.map.hills[0][0], z: CH2.map.hills[0][1], r: 14 }] };
const ROCK_MAP: MapDef = fieldMap('바위 지대', 23, {
  rocks: [
    { x: -38, z: 2, rx: 12, rz: 8, rot: 0.4 },
    { x: 0, z: -4, rx: 9, rz: 7, rot: -0.3 },
    { x: 34, z: 6, rx: 13, rz: 8, rot: 0.9 },
    { x: -8, z: 26, rx: 7, rz: 5 },
    { x: 18, z: -28, rx: 7, rz: 5, rot: 1.2 },
  ],
  relief: 0.2,
});
/** 랜덤 맵은 시드별로 한 번만 만듦 (같은 객체여야 지형을 다시 굽지 않음) */
const randomMaps = new Map<number, MapDef>();

export function customMap(cfg: CustomConfig): MapDef {
  switch (cfg.map) {
    case 'plain':
      return CH6.map;
    case 'hill':
      return HILL_MAP;
    case 'river':
      return CH5.map;
    case 'forest':
      return MAP_BORDER_FIELD;
    case 'rocks':
      return ROCK_MAP;
    case 'random': {
      let m = randomMaps.get(cfg.seed);
      if (!m) randomMaps.set(cfg.seed, (m = randomMap(cfg.seed)));
      return m;
    }
  }
}

/** 설정 → 전투 설정 (아군은 남쪽 배치 구역, 적은 북쪽) */
export function customSetup(cfg: CustomConfig): BattleSetup {
  const zone = PLAYER_ZONE;
  return {
    id: 'custom',
    title: '커스텀 배틀',
    map: customMap(cfg),
    camera: { x: 0, z: zone.z1 + 2, distance: 80, yaw: Math.PI },
    player: autoPlacements(cfg.player, zone, 'south'),
    enemy: autoPlacements(cfg.enemy, mirrorZone(zone), 'north'),
    ai: { difficulty: cfg.difficulty, patience: cfg.difficulty === 'easy' ? 60 : 35 },
    options: { stamina: cfg.stamina, conceal: cfg.conceal, timeLimit: cfg.timeLimit * 60 },
    deploy: { zone },
    tech: cfg.tech ? { player: ownedLevels() } : undefined,
  };
}

// ---------------------------------------------------------------------------
// 저장 (마지막 설정 + 이름 붙인 프리셋)
// ---------------------------------------------------------------------------

const LAST_KEY = 'jollaman.custom.last';
const PRESET_KEY = 'jollaman.custom.presets';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* 저장 실패는 무시 */
  }
}

/** 저장된 값을 지금 형식에 맞춤 (빠진 칸은 기본값, 병과·인원 범위 검사) */
function sanitize(c: Partial<CustomConfig>): CustomConfig {
  const d = defaultCustom();
  const army = (a: unknown) =>
    Array.isArray(a)
      ? a
          .filter((u) => u && UNIT_TYPES[u.type as UnitTypeId])
          .slice(0, MAX_UNITS)
          .map((u) => ({ type: u.type as UnitTypeId, size: clampSize(UNIT_TYPES[u.type as UnitTypeId], Number(u.size) || 0) }))
      : null;
  return {
    ...d,
    ...c,
    map: CUSTOM_MAPS.some((m) => m.id === c.map) ? c.map! : d.map,
    budget: Math.max(BUDGET_MIN, Math.min(BUDGET_MAX, Number(c.budget) || d.budget)),
    player: army(c.player) ?? d.player,
    enemy: army(c.enemy) ?? d.enemy,
    tech: c.tech !== false,
    timeLimit: ([0, 5, 10] as const).includes(c.timeLimit as 0) ? c.timeLimit! : 0,
  };
}

export const loadLastCustom = () => sanitize(read<Partial<CustomConfig>>(LAST_KEY, {}));
export const saveLastCustom = (c: CustomConfig) => write(LAST_KEY, c);

export type CustomPreset = { name: string; cfg: CustomConfig };
export const loadCustomPresets = (): CustomPreset[] => read<CustomPreset[]>(PRESET_KEY, []).map((p) => ({ name: String(p.name), cfg: sanitize(p.cfg) }));
export function saveCustomPreset(name: string, cfg: CustomConfig) {
  const list = loadCustomPresets().filter((p) => p.name !== name);
  list.unshift({ name, cfg });
  write(PRESET_KEY, list.slice(0, 30));
}
export function deleteCustomPreset(name: string) {
  write(
    PRESET_KEY,
    loadCustomPresets().filter((p) => p.name !== name),
  );
}
