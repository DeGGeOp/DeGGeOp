import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { getHeight } from '../core/Terrain';
import { Team } from './Materials';
import type { Soldier } from './Soldier';
import { HEAD_R } from './Stickman';

const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * 몸에서 분리된 머리 (마네킹 느낌으로 통통 튀며 굴러감, 피 표현 없음).
 * 시체(owner)가 가라앉으면 같이 가라앉는다.
 */
export class LooseHead {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly quaternion = new THREE.Quaternion();
  private spin = new THREE.Vector3();
  private resting = false;
  readonly team: Team;
  readonly scale: number;
  visible = true;

  constructor(
    readonly owner: Soldier,
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    heading: number,
  ) {
    this.team = owner.team;
    this.scale = owner.scaleW;
    this.position.copy(pos);
    this.velocity.copy(vel);
    this.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    this.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 14);
  }

  update(dt: number) {
    const o = this.owner;
    this.visible = o.visible;
    const r = HEAD_R * this.scale;
    if (o.sinkT >= 0) {
      this.position.y = getHeight(this.position.x, this.position.z) + r - (o.sinkT / CONFIG.corpseSinkTime) * 0.6;
      return;
    }
    if (this.resting) return;

    const v = this.velocity;
    v.y -= 14 * dt;
    this.position.addScaledVector(v, dt);
    const ground = getHeight(this.position.x, this.position.z) + r;
    let onGround = false;
    if (this.position.y <= ground) {
      this.position.y = ground;
      onGround = true;
      if (v.y < -1.2) {
        // 통 튀기
        v.y = -v.y * 0.45;
        v.x *= 0.8;
        v.z *= 0.8;
        this.spin.multiplyScalar(0.6);
      } else v.y = 0;
    }

    const hs = Math.hypot(v.x, v.z);
    if (onGround) {
      // 굴러가기: 미끄러짐 없이 회전 (각속도 = 속도/반경)
      const fr = Math.exp(-1.6 * dt);
      v.x *= fr;
      v.z *= fr;
      if (hs > 1e-3) {
        _axis.set(v.z, 0, -v.x).normalize();
        _q.setFromAxisAngle(_axis, (hs / r) * dt);
        this.quaternion.premultiply(_q);
      }
      if (hs < 0.04 && Math.abs(v.y) < 0.01) this.resting = true;
    } else {
      // 공중 회전
      const w = this.spin.length();
      if (w > 1e-3) {
        _axis.copy(this.spin).divideScalar(w);
        _q.setFromAxisAngle(_axis, w * dt);
        this.quaternion.premultiply(_q);
      }
    }
  }
}
