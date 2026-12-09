import { CONFIG } from './config';

/** 그래픽 품질 프리셋 */
export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface GameSettings {
  quality: Quality;
  /** FPS가 낮으면 자동으로 품질/연출을 낮춤 */
  autoQuality: boolean;
  ragdoll: boolean;
  decapitation: boolean;
  executions: boolean;
  maxCorpses: number;
  edgeScroll: boolean;
  /** 선택한 창병·파이크병 앞에 창 사거리 표시 */
  showSpearReach?: boolean;
  /** 카메라 이동 속도 배율 */
  cameraSpeed: number;
  showFps: boolean;
  showKeyHints: boolean;
  /** 디버그: 깃발에 스태미나 수치 */
  debugStamina: boolean;
  /** 디버그: 선택 부대 병사 → 현재 목표 선 */
  debugTargets: boolean;
  /** 디버그: 선택한 기병의 예정 회전 경로 */
  debugCavPath: boolean;
  debugColliders: boolean;
  /** 디버그: 재생 중인 효과음 수 */
  debugSounds: boolean;
  /** 디버그: 창병 창벽 유효 방향 */
  debugSpearWall: boolean;
  debugPikeRange?: boolean;
  debugShieldDir?: boolean;
  debugLof?: boolean;
  debugFacing?: boolean;
  /** 디버그: 방어 무시 타격 위치 */
  debugDefenseIgnore: boolean;
  /** 은폐 상태·발견 거리 원 표시 */
  debugConceal: boolean;
  /** 효과음 볼륨 (0~100) */
  soundVolume: number;
  /** 전투 UI 크기 (화면 크기 자동 배율에 곱함) */
  uiSize: UiSize;
}

export type UiSize = 'small' | 'normal' | 'large';
export const UI_SIZES: Record<UiSize, { label: string; mul: number }> = {
  small: { label: '작게', mul: 0.85 },
  normal: { label: '보통', mul: 1 },
  large: { label: '크게', mul: 1.2 },
};

export const QUALITY_PRESETS: Record<Quality, { label: string; pixelRatio: number; shadow: number; lodScale: number }> = {
  low: { label: '낮음', pixelRatio: 0.75, shadow: 0, lodScale: 0.6 },
  medium: { label: '보통', pixelRatio: 1, shadow: 1024, lodScale: 0.85 },
  high: { label: '높음', pixelRatio: 1.5, shadow: 2048, lodScale: 1 },
  ultra: { label: '최고', pixelRatio: 2, shadow: 4096, lodScale: 1.4 },
};
export const QUALITY_ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];

const KEY = 'jollaman.settings.v1';
const mobile = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export function defaultSettings(): GameSettings {
  return {
    quality: mobile ? 'medium' : 'high',
    autoQuality: mobile,
    ragdoll: true,
    decapitation: true,
    executions: true,
    maxCorpses: mobile ? 120 : 300,
    edgeScroll: !mobile,
    cameraSpeed: 1,
    showFps: true,
    showKeyHints: !mobile,
    debugStamina: false,
    debugTargets: false,
    debugCavPath: false,
    debugColliders: false,
    debugSounds: false,
    debugSpearWall: false,
    debugDefenseIgnore: false,
    debugConceal: false,
    soundVolume: 80,
    uiSize: 'normal',
  };
}

export function loadSettings(): GameSettings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...d, ...JSON.parse(raw) };
  } catch {
    /* 저장소 사용 불가 → 기본값 */
  }
  return d;
}

export function saveSettings(s: GameSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 무시 */
  }
}

/** 게임 로직 쪽(CONFIG)에 반영되는 설정 */
export function applyGameplaySettings(s: GameSettings) {
  CONFIG.effects.ragdoll = s.ragdoll;
  CONFIG.effects.decapitation = s.decapitation;
  CONFIG.effects.executions = s.executions;
  CONFIG.effects.maxCorpses = s.maxCorpses;
  CONFIG.render.lodScale = QUALITY_PRESETS[s.quality].lodScale;
  CONFIG.debug.stamina = s.debugStamina;
  CONFIG.debug.targets = s.debugTargets;
  CONFIG.debug.cavPath = !!s.debugCavPath;
  CONFIG.debug.colliders = !!s.debugColliders;
  CONFIG.debug.sounds = !!s.debugSounds;
  CONFIG.debug.spearWall = !!s.debugSpearWall;
  CONFIG.debug.pikeRange = !!s.debugPikeRange;
  CONFIG.debug.shieldDir = !!s.debugShieldDir;
  CONFIG.debug.lof = !!s.debugLof;
  CONFIG.debug.facing = !!s.debugFacing;
  CONFIG.controls.showSpearReach = !!s.showSpearReach;
  CONFIG.debug.defenseIgnore = !!s.debugDefenseIgnore;
  CONFIG.debug.conceal = !!s.debugConceal;
}
