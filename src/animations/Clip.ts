import { Pose, POSE_KEYS } from '../units/Pose';

/**
 * 키프레임 애니메이션 클립.
 *
 * - 각 키프레임은 시각(초)과 "바꾸고 싶은 관절 각도만" 담은 Partial<Pose>
 * - 키에 빠진 채널은 이전 키 값을 이어받음 (정의 시 채워 넣음)
 * - 구간 보간은 "도착 키"의 ease 곡선을 사용 (선형 금지 → 기본 inOut)
 * - mode 'override': 기존 포즈를 클립 값으로 가중치만큼 덮어씀
 *   mode 'additive': 클립 값을 기존 포즈에 더함 (흔들림, 움찔 등)
 * - 시작/끝은 blendIn/blendOut 동안 가중치가 0↔1로 부드럽게 변함
 *
 * 새 모션 추가 = defineClip({...}) 한 번이면 끝.
 */

export type EaseName = 'linear' | 'in' | 'out' | 'inOut' | 'snap' | 'back' | 'hold';

export const EASE: Record<EaseName, (t: number) => number> = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  // 휘두르기: 매우 빠르게 치고 끝에서 감속
  snap: (t) => 1 - (1 - t) ** 5,
  // 살짝 넘쳤다 돌아옴 (후딜/복귀)
  back: (t) => {
    const c1 = 1.4;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
  hold: () => 0,
};

export type PoseChannel = keyof Pose;

export interface KeyframeDef {
  t: number; // 초
  ease?: EaseName; // 이전 키 → 이 키 구간의 곡선
  pose: Partial<Pose>;
}

export interface ClipDef {
  name: string;
  keys: KeyframeDef[];
  mode?: 'override' | 'additive';
  blendIn?: number;
  blendOut?: number;
  /** 타격 판정 시점 (초). 공격 클립 전용 */
  hitTime?: number;
  /** 게임플레이 메타 (피해 배율, 넉백 등) */
  meta?: { damageMul?: number; knockback?: number; reachMul?: number };
}

export interface Clip extends Required<Omit<ClipDef, 'hitTime' | 'meta'>> {
  duration: number;
  hitTime: number;
  meta: NonNullable<ClipDef['meta']>;
  channels: PoseChannel[];
  /** values[k][c]: k번째 키의 c번째 채널 값 (빈칸 채움 완료) */
  values: number[][];
  times: number[];
  eases: ((t: number) => number)[];
}

export function defineClip(def: ClipDef): Clip {
  const keys = [...def.keys].sort((a, b) => a.t - b.t);
  const chSet = new Set<PoseChannel>();
  for (const k of keys) for (const c of Object.keys(k.pose) as PoseChannel[]) chSet.add(c);
  const channels = POSE_KEYS.filter((c) => chSet.has(c));
  const values: number[][] = [];
  for (let i = 0; i < keys.length; i++) {
    values.push(
      channels.map((c) => {
        // 해당 키에 없으면 이전 키 값, 처음부터 없으면 다음에 처음 등장하는 값
        for (let j = i; j >= 0; j--) if (keys[j].pose[c] !== undefined) return keys[j].pose[c]!;
        for (let j = i + 1; j < keys.length; j++) if (keys[j].pose[c] !== undefined) return keys[j].pose[c]!;
        return 0;
      }),
    );
  }
  return {
    name: def.name,
    keys,
    mode: def.mode ?? 'override',
    blendIn: def.blendIn ?? 0.12,
    blendOut: def.blendOut ?? 0.18,
    duration: keys[keys.length - 1].t,
    hitTime: def.hitTime ?? -1,
    meta: def.meta ?? {},
    channels,
    values,
    times: keys.map((k) => k.t),
    eases: keys.map((k) => EASE[k.ease ?? 'inOut']),
  };
}

/** 클립의 t초 시점 포즈를 가중치 w로 out에 합성 */
export function applyClip(clip: Clip, time: number, w: number, out: Pose) {
  if (w <= 0) return;
  const { times, values, channels, eases } = clip;
  let i = 1;
  while (i < times.length - 1 && time > times[i]) i++;
  const t0 = times[i - 1];
  const t1 = times[i];
  const raw = t1 > t0 ? Math.min(1, Math.max(0, (time - t0) / (t1 - t0))) : 1;
  const e = eases[i](raw);
  const a = values[i - 1];
  const b = values[i];
  const additive = clip.mode === 'additive';
  for (let c = 0; c < channels.length; c++) {
    const v = a[c] + (b[c] - a[c]) * e;
    const ch = channels[c];
    if (additive) out[ch] += v * w;
    else out[ch] += (v - out[ch]) * w;
  }
}

/** 재생 중인 클립 인스턴스 */
export class ClipPlayer {
  clip: Clip | null = null;
  time = 0;
  speed = 1;
  /** 직전 프레임 시각 (이벤트 감지용) */
  private prev = 0;

  play(clip: Clip, speed = 1) {
    this.clip = clip;
    this.time = 0;
    this.prev = 0;
    this.speed = speed;
  }

  stop() {
    this.clip = null;
  }

  get playing() {
    return this.clip !== null;
  }

  /** 진행. 반환: 이번 프레임에 hitTime을 지났는지 */
  advance(dt: number): boolean {
    const c = this.clip;
    if (!c) return false;
    this.prev = this.time;
    this.time += dt * this.speed;
    const hit = c.hitTime >= 0 && this.prev < c.hitTime && this.time >= c.hitTime;
    if (this.time >= c.duration) this.clip = null;
    return hit;
  }

  /** 시작/끝 블렌딩 가중치 (easing 적용) */
  weight(): number {
    const c = this.clip;
    if (!c) return 0;
    const wi = c.blendIn > 0 ? Math.min(1, this.time / c.blendIn) : 1;
    const wo = c.blendOut > 0 ? Math.min(1, (c.duration - this.time) / c.blendOut) : 1;
    return EASE.inOut(Math.max(0, Math.min(wi, wo)));
  }

  apply(out: Pose, scale = 1) {
    if (this.clip) applyClip(this.clip, this.time, this.weight() * scale, out);
  }
}
