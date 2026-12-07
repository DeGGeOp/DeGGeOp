import * as THREE from 'three';
import { Input } from './Input';
import { RtsCamera } from './RtsCamera';
import { getHeight } from './Terrain';
import { Renderer } from '../render/Renderer';
import { buildTerrain, buildTrees } from '../render/MapBuilder';
import { Soldier } from '../units/Soldier';
import { WeaponType } from '../units/Weapons';
import { Hud } from '../ui/Hud';

type DemoMode = 'idle' | 'walk' | 'run';
const WEAPONS: (WeaponType | null)[] = ['sword', 'spear', 'bow', 'lance', null];
const WEAPON_NAMES: Record<string, string> = {
  sword: '검+방패',
  spear: '창',
  bow: '활',
  lance: '기병창',
  none: '맨손',
};

/** 게임 전체를 묶는 최상위 객체: 루프, 씬, 입력, 카메라 */
export class Game {
  private renderer: Renderer;
  private input: Input;
  private cam: RtsCamera;
  private hud = new Hud();
  private timer = new THREE.Timer();

  private soldier: Soldier;
  private mode: DemoMode = 'walk';
  private weaponIdx = 0;
  private follow = false;
  private waypoints: THREE.Vector3[] = [];
  private wpIndex = 0;

  constructor(container: HTMLElement) {
    this.renderer = new Renderer(container);
    this.input = new Input(this.renderer.domElement);
    this.cam = new RtsCamera(window.innerWidth / window.innerHeight);
    this.cam.setDistance(9);
    this.cam.yaw = Math.PI * 0.8;

    const scene = this.renderer.scene;
    scene.add(buildTerrain());
    scene.add(buildTrees());

    // 데모용 순찰 경로 (원형 8점)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.waypoints.push(new THREE.Vector3(Math.sin(a) * 10, 0, Math.cos(a) * 10));
    }

    this.soldier = new Soldier('blue', WEAPONS[this.weaponIdx]);
    this.soldier.position.set(0, getHeight(0, 10), 10);
    this.soldier.heading = Math.PI / 2;
    scene.add(this.soldier.object3d);
    this.cam.target.copy(this.soldier.position);

    window.addEventListener('resize', () => {
      this.renderer.resize();
      this.cam.resize(window.innerWidth / window.innerHeight);
    });
    this.updateInfo();
  }

  start() {
    this.renderer.renderer.setAnimationLoop(() => this.frame());
  }

  private updateInfo() {
    const modeName = { idle: '대기', walk: '걷기', run: '달리기' }[this.mode];
    const w = WEAPONS[this.weaponIdx] ?? 'none';
    this.hud.setInfo(
      `상태: <b>${modeName}</b> · 무기: <b>${WEAPON_NAMES[w]}</b> · 추적: <b>${this.follow ? 'ON' : 'OFF'}</b>`,
    );
  }

  private handleKeys() {
    const i = this.input;
    let changed = false;
    if (i.wasPressed('Digit1')) ((this.mode = 'idle'), (changed = true));
    if (i.wasPressed('Digit2')) ((this.mode = 'walk'), (changed = true));
    if (i.wasPressed('Digit3')) ((this.mode = 'run'), (changed = true));
    if (i.wasPressed('KeyT')) {
      this.weaponIdx = (this.weaponIdx + 1) % WEAPONS.length;
      this.soldier.setWeapon(WEAPONS[this.weaponIdx]);
      changed = true;
    }
    if (i.wasPressed('KeyF')) ((this.follow = !this.follow), (changed = true));
    if (changed) this.updateInfo();
  }

  private updateDemo() {
    const s = this.soldier;
    if (this.mode === 'idle') {
      s.moveTarget = null;
      return;
    }
    s.running = this.mode === 'run';
    const wp = this.waypoints[this.wpIndex];
    if (Math.hypot(wp.x - s.position.x, wp.z - s.position.z) < 3) {
      this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
    }
    // 웨이포인트를 계속 앞쪽으로 밀어 감속 없이 돌게 함
    s.moveTarget = this.waypoints[this.wpIndex];
  }

  private frame() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    this.handleKeys();
    this.updateDemo();
    this.soldier.update(dt);

    this.cam.update(dt, this.input);
    if (this.follow) this.cam.follow(this.soldier.position, dt);
    this.renderer.updateShadowFocus(this.cam.target, this.cam.distance);
    this.renderer.render(this.cam.camera);

    this.hud.update(dt);
    this.input.endFrame();
  }
}
