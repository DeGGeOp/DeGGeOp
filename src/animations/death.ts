import { getHeight } from '../core/Terrain';
import { Pose, POSE_KEYS, copyPose, createPose } from '../units/Pose';
import { applyClip, Clip, defineClip, EASE } from './Clip';
import { walkPose } from './locomotion';

/**
 * 사망 모션.
 *
 * 구성: [사전 동작(pre)] → [쓰러짐(topple)] → [안착(rest)]
 *  - 사전 동작: 키프레임 클립 (무릎 꿇기, 움찔, 비틀거림 등)
 *  - 쓰러짐: 발을 축으로 한 역진자 물리 (θ'' = g/L·sinθ) → 처음엔 천천히, 점점 빠르게
 *            바닥에 닿으면 작게 튕기고 멈춤
 *  - 팔다리: 목표 자세를 스프링-댐퍼로 따라감 (간이 래그돌) → 바닥 충돌 때 출렁,
 *            병사마다 강성/감쇠/최종 자세가 달라 매번 조금씩 다르게 쓰러짐
 */

export type DeathKind =
  | 'fallBack' // 뒤로 벌러덩
  | 'fallForward' // 앞으로 엎어짐
  | 'fallSide' // 옆으로 픽
  | 'kneelForward' // 무릎 꿇었다가 앞으로
  | 'stagger' // 비틀거리며 걷다가
  | 'crumple' // 움찔하고 주저앉듯 (화살)
  | 'launched' // 공중으로 날아가 굴러떨어짐 (기병 돌격)
  | 'decapitated'; // 머리가 떨어짐

export const DEATH_KINDS: DeathKind[] = [
  'fallBack',
  'fallForward',
  'fallSide',
  'kneelForward',
  'stagger',
  'crumple',
  'launched',
  'decapitated',
];

export type DeathCause = 'melee' | 'slash' | 'arrow' | 'charge';

/** 상황별 사망 모션 선택. lz<0 이면 앞에서 맞음, lx는 맞아서 밀리는 좌우 방향 */
export function chooseDeath(cause: DeathCause, lz: number, knockback: number, allowDecap: boolean): DeathKind {
  if (cause === 'charge' || knockback >= 4) return 'launched';
  if (cause === 'arrow') return Math.random() < 0.75 ? 'crumple' : 'fallBack';
  const r = Math.random();
  if (cause === 'slash' && allowDecap && r < 0.22) return 'decapitated';
  const fromBehind = lz > 0.3;
  const table: [DeathKind, number][] = [
    [fromBehind ? 'fallForward' : 'fallBack', 0.3],
    ['fallSide', 0.2],
    ['kneelForward', 0.18],
    ['stagger', 0.12],
    ['crumple', 0.12],
    [fromBehind ? 'fallBack' : 'fallForward', 0.08],
  ];
  let x = Math.random() * table.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of table) {
    if ((x -= w) <= 0) return k;
  }
  return 'fallBack';
}

// ---------------------------------------------------------------------------
// 사전 동작 클립 (override, 시작 포즈 위에)
// ---------------------------------------------------------------------------

const PRE: Partial<Record<DeathKind, Clip>> = {
  fallBack: defineClip({
    name: 'die-hit-back',
    blendIn: 0.04,
    blendOut: 0,
    keys: [
      { t: 0, pose: { torsoPitch: 0, headPitch: 0 } },
      { t: 0.14, ease: 'snap', pose: { torsoPitch: -0.45, headPitch: -0.5, shoulderAbdL: 0.7, shoulderAbdR: 0.7, shoulderL: 0.6, shoulderR: 0.8, kneeL: 0.3, kneeR: 0.2 } },
    ],
  }),
  fallForward: defineClip({
    name: 'die-hit-front',
    blendIn: 0.04,
    blendOut: 0,
    keys: [
      { t: 0, pose: { torsoPitch: 0 } },
      { t: 0.16, ease: 'snap', pose: { torsoPitch: 0.5, headPitch: 0.3, shoulderL: -0.3, shoulderR: -0.3, kneeL: 0.4, kneeR: 0.35 } },
    ],
  }),
  fallSide: defineClip({
    name: 'die-twist',
    blendIn: 0.04,
    blendOut: 0,
    keys: [
      { t: 0, pose: { torsoYaw: 0 } },
      { t: 0.18, ease: 'snap', pose: { torsoYaw: 0.5, torsoRoll: 0.3, headPitch: 0.2, kneeL: 0.5, kneeR: 0.1, shoulderAbdL: 0.8 } },
    ],
  }),
  kneelForward: defineClip({
    name: 'die-kneel',
    blendIn: 0.05,
    blendOut: 0,
    keys: [
      { t: 0, pose: { pelvisY: 0, kneeL: 0, kneeR: 0, hipL: 0, hipR: 0 } },
      { t: 0.12, ease: 'snap', pose: { torsoPitch: -0.25, headPitch: -0.4, shoulderAbdL: 0.5, shoulderAbdR: 0.5 } },
      { t: 0.45, ease: 'in', pose: { pelvisY: -0.3, kneeL: 1.55, kneeR: 1.5, hipL: 0.05, hipR: 0.1, torsoPitch: 0.15, headPitch: 0.3 } },
      { t: 0.5, ease: 'out', pose: { pelvisY: -0.27, squash: -0.08 } },
      // 무릎 꿇은 채 잠시 버팀
      { t: 1.05, ease: 'inOut', pose: { torsoPitch: 0.45, headPitch: 0.55, shoulderL: 0.3, shoulderR: 0.2, elbowL: 0.3, elbowR: 0.2, shoulderAbdL: 0.1, shoulderAbdR: 0.1, squash: 0 } },
    ],
  }),
  crumple: defineClip({
    name: 'die-crumple',
    blendIn: 0.03,
    blendOut: 0,
    keys: [
      { t: 0, pose: { torsoPitch: 0, pelvisY: 0 } },
      // 움찔
      { t: 0.1, ease: 'snap', pose: { torsoPitch: -0.35, headPitch: -0.4, shoulderL: 0.9, shoulderR: 1.1, elbowL: 1.4, elbowR: 1.5, shoulderAbdL: 0.2, shoulderAbdR: 0.2 } },
      { t: 0.25, pose: { torsoPitch: -0.3 } },
      // 다리가 풀리며 주저앉음
      { t: 0.6, ease: 'in', pose: { pelvisY: -0.36, kneeL: 1.9, kneeR: 1.7, hipL: 1.3, hipR: 1.15, torsoPitch: 0.3, headPitch: 0.45, shoulderL: 0.2, shoulderR: 0.3, elbowL: 0.3, elbowR: 0.4 } },
      { t: 0.75, ease: 'out', pose: { pelvisY: -0.33, squash: -0.1 } },
      { t: 0.95, pose: { squash: 0 } },
    ],
  }),
};

const PRE_TIME: Record<DeathKind, number> = {
  fallBack: 0.12,
  fallForward: 0.14,
  fallSide: 0.16,
  kneelForward: 1.0,
  stagger: 1.2,
  crumple: 0.85,
  launched: 0,
  decapitated: 0.7,
};

// ---------------------------------------------------------------------------
// 안착 목표 자세
// ---------------------------------------------------------------------------

type Lying = 'back' | 'front' | 'left' | 'right';

function lyingPose(out: Pose, lying: Lying, rnd: () => number): Pose {
  const j = (a: number) => (rnd() * 2 - 1) * a; // 랜덤 흔들림
  out.pelvisY = -0.02;
  out.squash = -0.03;
  out.torsoYaw = j(0.25);
  out.torsoRoll = j(0.15);
  out.torsoPitch = j(0.15);
  out.headPitch = j(0.3);
  out.headYaw = j(0.9);
  out.shoulderTwistL = j(0.4);
  out.shoulderTwistR = j(0.4);
  out.hipAbdL = 0.1 + rnd() * 0.35;
  out.hipAbdR = 0.1 + rnd() * 0.35;
  out.bodyPitch = 0;
  out.bodyRoll = 0;
  switch (lying) {
    case 'back':
      out.bodyPitch = -Math.PI / 2;
      out.bodyLift = 0.21;
      out.shoulderL = 0.6 + j(1.2);
      out.shoulderR = 0.6 + j(1.2);
      out.shoulderAbdL = 0.6 + rnd() * 0.9;
      out.shoulderAbdR = 0.6 + rnd() * 0.9;
      out.elbowL = rnd() * 1.2;
      out.elbowR = rnd() * 1.2;
      out.hipL = rnd() * 0.6;
      out.hipR = rnd() * 0.6;
      out.kneeL = rnd() * 1.1;
      out.kneeR = rnd() * 0.6;
      break;
    case 'front':
      out.bodyPitch = Math.PI / 2;
      out.bodyLift = 0.23;
      out.headPitch = 0.25 + j(0.2);
      out.shoulderL = 1.6 + j(1.0);
      out.shoulderR = 1.2 + j(1.2);
      out.shoulderAbdL = 0.3 + rnd() * 0.8;
      out.shoulderAbdR = 0.3 + rnd() * 0.8;
      out.elbowL = rnd() * 1.4;
      out.elbowR = rnd() * 1.4;
      out.hipL = -0.1 + rnd() * 0.3;
      out.hipR = -0.1 + rnd() * 0.3;
      out.kneeL = rnd() * 0.9;
      out.kneeR = rnd() * 0.4;
      break;
    default: {
      const s = lying === 'left' ? 1 : -1; // left = +X 쪽으로 쓰러짐 → roll 음수
      out.bodyRoll = -s * 1.42;
      out.bodyLift = 0.25;
      out.shoulderL = 0.8 + j(0.8);
      out.shoulderR = 0.9 + j(0.8);
      out.shoulderAbdL = s > 0 ? 0.1 : 1.1 + j(0.4);
      out.shoulderAbdR = s > 0 ? 1.1 + j(0.4) : 0.1;
      out.elbowL = rnd() * 1.5;
      out.elbowR = rnd() * 1.5;
      out.hipL = 0.4 + rnd() * 0.7;
      out.hipR = 0.2 + rnd() * 0.5;
      out.kneeL = 0.4 + rnd() * 1.0;
      out.kneeR = 0.3 + rnd() * 0.9;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 사망 모션 시뮬레이션 (병사당 1개, 죽을 때 생성)
// ---------------------------------------------------------------------------

export interface DeathBody {
  position: { x: number; y: number; z: number };
  heading: number;
  readonly phaseSeed: number;
}

const G = 9.8;

export class DeathMotion {
  t = 0;
  /** 다 쓰러져 더 이상 포즈 갱신이 필요 없음 */
  settled = false;
  /** 바닥에 처음 닿은 순간 (먼지 이펙트 등에 사용) */
  impacted = false;

  private start = createPose();
  private target = createPose();
  private cur = createPose();
  private vel: Record<string, number> = {};
  private stiffness: number;
  private damping: number;
  private preT: number;
  private lying: Lying;
  private axis: 'pitch' | 'roll';
  private sign: number; // 쓰러지는 방향 부호
  private angle = 0;
  private angVel = 0;
  private toppleStarted = false;
  private headless: boolean;
  // 공중(launched) 상태
  private air = 0;
  private vy = 0;
  private vx = 0;
  private vz = 0;
  private spin = 0;
  private bounces = 0;
  private walkPhase = 0;
  private walkPose = createPose();

  constructor(
    readonly kind: DeathKind,
    startPose: Pose,
    /** 밀려나는 방향 (로컬: lx 왼쪽+, lz 앞+) */
    lx: number,
    lz: number,
    /** 월드 기준 밀려나는 방향 */
    pushX: number,
    pushZ: number,
    readonly ragdoll: boolean,
    /** 사전 동작 생략 (처형 연출이 이미 그 역할을 한 경우) */
    skipPre = false,
    /** 'launched' 를 이 높이에서 시작 (말에서 떨어지는 기수) */
    startAir = 0,
  ) {
    copyPose(startPose, this.start);
    copyPose(startPose, this.cur);
    const rnd = Math.random;
    this.stiffness = 45 + rnd() * 45;
    this.damping = 2 * Math.sqrt(this.stiffness) * (0.3 + rnd() * 0.3); // 감쇠비 0.3~0.6 → 살짝 출렁
    this.preT = skipPre ? 0 : PRE_TIME[kind] * (0.85 + rnd() * 0.3);
    this.headless = kind === 'decapitated';

    // 쓰러지는 축/방향 결정
    switch (kind) {
      case 'fallBack':
        this.lying = 'back';
        break;
      case 'fallForward':
      case 'kneelForward':
      case 'stagger':
        this.lying = 'front';
        break;
      case 'fallSide':
        this.lying = (Math.abs(lx) > 0.2 ? lx > 0 : rnd() < 0.5) ? 'left' : 'right';
        break;
      case 'crumple':
        this.lying = rnd() < 0.5 ? (rnd() < 0.5 ? 'left' : 'right') : 'back';
        break;
      case 'decapitated':
        this.lying = rnd() < 0.6 ? 'front' : 'back';
        break;
      default:
        this.lying = lz < 0 ? 'back' : 'front';
    }
    this.axis = this.lying === 'back' || this.lying === 'front' ? 'pitch' : 'roll';
    this.sign = this.lying === 'back' ? -1 : this.lying === 'front' ? 1 : this.lying === 'left' ? -1 : 1;
    lyingPose(this.target, this.lying, rnd);

    if (kind === 'launched') {
      if (startAir > 0) {
        // 말 위에서 떨어짐: 높이는 이미 있으니 살짝 튕겨 나가며 반 바퀴 정도 돔
        const power = 1.0 + rnd() * 1.6;
        this.vx = pushX * power;
        this.vz = pushZ * power;
        this.air = startAir;
        this.vy = 0.8 + rnd() * 1.6;
        this.spin = (lz < 0 ? -1 : 1) * (2.5 + rnd() * 3);
      } else {
        const power = 3.5 + rnd() * 2;
        this.vx = pushX * power;
        this.vz = pushZ * power;
        this.vy = 3.5 + rnd() * 2.5;
        this.spin = (lz < 0 ? -1 : 1) * (6 + rnd() * 6);
      }
    }
  }

  get isHeadless() {
    return this.headless;
  }

  /** 매 프레임. out에 포즈를 쓰고, body 위치를 움직일 수 있음 */
  update(dt: number, out: Pose, body: DeathBody) {
    this.t += dt;
    if (this.kind === 'launched') this.updateLaunched(dt, out, body);
    else this.updateGrounded(dt, out, body);
    if (this.headless) out.headScale = 0;
  }

  private springTo(dt: number, target: Pose, out: Pose, kMul = 1) {
    if (!this.ragdoll) {
      // 래그돌 끔: 부드러운 직접 보간
      const a = Math.min(1, dt * 8);
      for (const k of POSE_KEYS) this.cur[k] += (target[k] - this.cur[k]) * a;
    } else {
      const k = this.stiffness * kMul;
      const c = this.damping * Math.sqrt(kMul);
      for (const key of POSE_KEYS) {
        if (key === 'bodyPitch' || key === 'bodyRoll' || key === 'headScale') continue;
        const v = (this.vel[key] ?? 0) + (k * (target[key] - this.cur[key]) - c * (this.vel[key] ?? 0)) * dt;
        this.vel[key] = v;
        this.cur[key] += v * dt;
      }
    }
    copyPose(this.cur, out);
  }

  /** 바닥 충돌 시 팔다리에 무작위 충격 → 출렁 */
  private impact(strength: number) {
    this.impacted = true;
    if (!this.ragdoll) return;
    const r = () => (Math.random() * 2 - 1) * strength;
    for (const key of ['shoulderL', 'shoulderR', 'shoulderAbdL', 'shoulderAbdR', 'elbowL', 'elbowR', 'kneeL', 'kneeR', 'hipL', 'hipR', 'headPitch', 'headYaw'] as const) {
      this.vel[key] = (this.vel[key] ?? 0) + r() * 4;
    }
    this.vel.squash = (this.vel.squash ?? 0) - strength * 0.8;
  }

  private updateGrounded(dt: number, out: Pose, body: DeathBody) {
    // --- 사전 동작 ---
    if (this.t < this.preT) {
      if (this.kind === 'stagger') {
        // 비틀거리며 몇 걸음: 느린 걸음 + 좌우 휘청 + 진행 방향이 흔들림
        const spd = 0.75 * (1 - this.t / this.preT) + 0.2;
        this.walkPhase += (spd * dt / 0.9) * Math.PI * 2;
        body.heading += Math.sin(this.t * 5 + body.phaseSeed * 9) * dt * 1.4;
        body.position.x += Math.sin(body.heading) * spd * dt;
        body.position.z += Math.cos(body.heading) * spd * dt;
        body.position.y = getHeight(body.position.x, body.position.z);
        walkPose(this.walkPose, this.walkPhase, 'none');
        this.walkPose.torsoPitch = 0.35 + this.t * 0.25;
        this.walkPose.torsoRoll = Math.sin(this.t * 6) * 0.25;
        this.walkPose.headPitch = 0.4;
        this.walkPose.shoulderL = 0.2;
        this.walkPose.shoulderR = 0.5;
        this.walkPose.elbowL = this.walkPose.elbowR = 0.4;
        const w = EASE.out(Math.min(1, this.t / 0.25));
        for (const k of POSE_KEYS) this.cur[k] = this.start[k] + (this.walkPose[k] - this.start[k]) * w;
        this.cur.headScale = 1;
      } else if (this.kind === 'decapitated') {
        // 머리 잃은 몸이 잠시 서 있다가 무릎부터 풀림
        const k = EASE.inOut(Math.min(1, this.t / this.preT));
        copyPose(this.start, this.cur);
        this.cur.shoulderAbdL += 0.5 * k;
        this.cur.shoulderAbdR += 0.5 * k;
        this.cur.kneeL += 1.0 * k;
        this.cur.kneeR += 0.8 * k;
        this.cur.hipL += 0.3 * k;
        this.cur.pelvisY -= 0.15 * k;
        this.cur.torsoPitch += 0.2 * k;
      } else {
        const clip = PRE[this.kind];
        copyPose(this.start, this.cur);
        if (clip) applyClip(clip, this.t, Math.min(1, this.t / clip.blendIn), this.cur);
      }
      copyPose(this.cur, out);
      out.bodyPitch = 0;
      out.bodyRoll = 0;
      return;
    }

    // --- 쓰러짐 (역진자) ---
    if (!this.toppleStarted) {
      this.toppleStarted = true;
      this.angle = this.sign * 0.04;
      this.angVel = this.sign * (this.kind === 'fallBack' || this.kind === 'fallForward' ? 1.4 : 0.7) * (0.8 + Math.random() * 0.5);
    }
    if (!this.settled) {
      // 무릎 꿇거나 주저앉은 상태는 무게중심이 낮아 L이 짧음 → 더 빨리 넘어짐
      const L = this.cur.pelvisY < -0.2 ? 0.55 : 0.95;
      this.angVel += (G / L) * Math.sin(this.angle) * dt;
      this.angVel *= Math.exp(-0.4 * dt);
      this.angle += this.angVel * dt;
      const limit = Math.PI / 2 - 0.06;
      if (Math.abs(this.angle) >= limit) {
        this.angle = Math.sign(this.angle) * limit;
        if (!this.impacted) this.impact(1);
        // 작게 튕김
        if (Math.abs(this.angVel) > 0.6) this.angVel = -this.angVel * 0.22;
        else {
          this.angVel = 0;
          if (this.t > this.preT + 2.5) this.settled = true;
        }
      }
    }
    const fall = Math.min(1, Math.abs(this.angle) / (Math.PI / 2));
    // 쓰러지는 동안 팔다리를 목표 자세로 (넘어갈수록 더 강하게)
    this.springTo(dt, this.target, out, 0.4 + fall);
    out.bodyLift = this.target.bodyLift * EASE.in(fall);
    if (this.axis === 'pitch') {
      out.bodyPitch = this.angle;
      out.bodyRoll = this.target.bodyRoll * fall;
    } else {
      out.bodyRoll = this.angle;
      out.bodyPitch = 0;
    }
  }

  private updateLaunched(dt: number, out: Pose, body: DeathBody) {
    const ground = getHeight(body.position.x, body.position.z);
    if (this.bounces < 3) {
      // 공중: 포물선 + 회전 + 팔다리 허우적
      this.vy -= 14 * dt;
      body.position.x += this.vx * dt;
      body.position.z += this.vz * dt;
      this.air += this.vy * dt;
      this.angle += this.spin * dt;
      if (this.air <= 0 && this.vy < 0) {
        this.air = 0;
        this.bounces++;
        this.impact(1.4);
        this.vy = -this.vy * 0.35;
        this.vx *= 0.55;
        this.vz *= 0.55;
        this.spin *= 0.45;
        if (this.vy < 1.2) this.bounces = 3;
      }
      // 회전하면서 몸이 지면을 뚫지 않게: 누운 상태 정도만큼 띄움
      const lieAmt = Math.abs(Math.sin(this.angle));
      body.position.y = ground + this.air + lieAmt * 0.22;
      this.springTo(dt, this.target, out, 0.5);
      out.bodyPitch = this.angle;
      out.bodyRoll = 0;
      out.bodyLift = 0;
      if (this.bounces >= 3) {
        // 착지: 가장 가까운 누운 방향(앞/뒤)으로 정착
        const a = Math.atan2(Math.sin(this.angle), Math.cos(this.angle));
        this.lying = a < 0 ? 'back' : 'front';
        lyingPose(this.target, this.lying, Math.random);
        this.angle = a;
      }
      return;
    }
    // 바닥에서 굴러 정착
    const goal = this.lying === 'back' ? -Math.PI / 2 : Math.PI / 2;
    this.angVel += (goal - this.angle) * 40 * dt - this.angVel * 8 * dt;
    this.angle += this.angVel * dt;
    body.position.x += this.vx * dt;
    body.position.z += this.vz * dt;
    this.vx *= Math.exp(-4 * dt);
    this.vz *= Math.exp(-4 * dt);
    body.position.y = getHeight(body.position.x, body.position.z);
    this.springTo(dt, this.target, out, 1);
    const fall = Math.min(1, Math.abs(Math.sin(this.angle)));
    out.bodyPitch = this.angle;
    out.bodyRoll = 0;
    out.bodyLift = this.target.bodyLift * fall;
    if (Math.abs(goal - this.angle) < 0.02 && Math.abs(this.angVel) < 0.05 && this.t > 3) this.settled = true;
  }
}
