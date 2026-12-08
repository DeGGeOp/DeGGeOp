import * as THREE from 'three';
import { CONFIG } from '../core/config';
import type { Soldier } from '../units/Soldier';
import type { Unit } from '../units/Unit';

/** 상태 이름 → 화면 표시 글자 */
const STATE_LABEL: Record<string, string> = {
  idle: '대기',
  down: '넘어짐',
  fight: '교전',
  wall: '대열',
  chase: '추격',
  attack: '공격',
  strafe: '옆걸음',
  cav: '기병대형',
  support: '받침',
  slot: '자리',
  shoot: '사격',
};

/**
 * 디버그: 병사 방향.
 * 병사마다 선 세 개 — 파랑 = 바라보는 방향, 초록 = 실제 이동 방향·속도(위치 변화, 0.5초 거리),
 * 빨강 = 가려는 곳(목표 적 또는 목표 위치). 머리 위 글자 = 이동 판단 상태 (Soldier.navState).
 */
export class FacingDebug {
  readonly group = new THREE.Group();
  private lines: THREE.LineSegments;
  private pos: Float32Array;
  private col: Float32Array;
  private prev = new WeakMap<Soldier, { x: number; z: number }>();
  private labels: THREE.Sprite[] = [];
  private mats = new Map<string, THREE.SpriteMaterial>();
  private static readonly MAX = 1500;
  private static readonly MAX_LABELS = 240;

  constructor() {
    const n = FacingDebug.MAX * 6;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.9 }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 7;
    this.group.add(this.lines);
  }

  private mat(state: string) {
    let m = this.mats.get(state);
    if (m) return m;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 40;
    const x = c.getContext('2d')!;
    x.font = 'bold 26px sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineWidth = 5;
    x.strokeStyle = 'rgba(244,236,216,0.95)';
    x.fillStyle = '#2b2219';
    const t = STATE_LABEL[state] ?? state;
    x.strokeText(t, 64, 20);
    x.fillText(t, 64, 20);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    m = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    this.mats.set(state, m);
    return m;
  }

  private lastTime = 0;

  /** time = 전투 시간 (배속·일시정지 반영된 실제 속도 계산용) */
  update(time: number, units: readonly Unit[]) {
    this.group.visible = CONFIG.debug.facing;
    const dt = time - this.lastTime;
    this.lastTime = time;
    if (!this.group.visible) return;
    let k = 0;
    let nl = 0;
    const P = this.pos;
    const C = this.col;
    const seg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, g: number, b: number) => {
      const i = k * 6;
      P[i] = ax;
      P[i + 1] = ay;
      P[i + 2] = az;
      P[i + 3] = bx;
      P[i + 4] = by;
      P[i + 5] = bz;
      C[i] = C[i + 3] = r;
      C[i + 1] = C[i + 4] = g;
      C[i + 2] = C[i + 5] = b;
      k++;
    };
    for (const u of units) {
      for (const s of u.soldiers) {
        if (!s.alive || k > FacingDebug.MAX * 2 - 3) continue;
        const { x, z } = s.position;
        const y = s.position.y + 0.15;
        // 파랑: 바라보는 방향
        seg(x, y, z, x + Math.sin(s.heading) * 1.3, y, z + Math.cos(s.heading) * 1.3, 0.15, 0.4, 1);
        // 초록: 실제 이동 (위치 변화)
        const p = this.prev.get(s);
        if (p && dt > 1e-4 && dt < 0.5) {
          const vx = (x - p.x) / dt;
          const vz = (z - p.z) / dt;
          // 같은 전투 시간(일시정지)이면 이전 선을 유지할 수 없으니 생략
          if (vx * vx + vz * vz > 0.01) seg(x, y + 0.05, z, x + vx * 0.5, y + 0.05, z + vz * 0.5, 0.2, 0.85, 0.25);
        }
        if (!p) this.prev.set(s, { x, z });
        else if (dt > 1e-4) {
          p.x = x;
          p.z = z;
        }
        // 빨강: 가려는 곳
        const t = s.target && s.target.alive ? s.target.position : s.goal;
        if (t) seg(x, y + 0.1, z, t.x, y + 0.1, t.z, 0.95, 0.2, 0.15);
        // 상태 글자
        if (nl < FacingDebug.MAX_LABELS && s.navState) {
          let sp = this.labels[nl];
          if (!sp) {
            sp = new THREE.Sprite(this.mat(s.navState));
            sp.scale.set(0.95, 0.3, 1);
            sp.renderOrder = 8;
            this.labels.push(sp);
            this.group.add(sp);
          }
          sp.material = this.mat(s.navState);
          sp.position.set(x, s.position.y + s.bodyHeight + 0.55, z);
          sp.visible = true;
          nl++;
        }
      }
    }
    for (let i = nl; i < this.labels.length; i++) this.labels[i].visible = false;
    const g = this.lines.geometry;
    g.setDrawRange(0, k * 2);
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
