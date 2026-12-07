import * as THREE from 'three';
import { pickGround } from '../core/Picking';
import { cellIndex, cellSlope, cellType, getHeight, isImpassable, terrainInfo } from '../core/Terrain';
import { slopeText, terrainEffects } from './TerrainText';

/**
 * 지형 툴팁: PC 는 마우스를 잠깐 멈추면, 모바일은 길게 누르면 지형 이름·효과 표시.
 * 길게 눌러 툴팁을 띄운 경우 손을 뗄 때의 탭은 무시하도록 consumeTap() 제공.
 */
export class TerrainTip {
  private el: HTMLDivElement;
  private timer = 0;
  private x = 0;
  private y = 0;
  private sx = 0;
  private sy = 0;
  private touchDown = false;
  private longShown = false;
  private v = new THREE.Vector3();
  enabled = true;

  constructor(
    canvas: HTMLElement,
    private readonly camera: () => THREE.Camera,
  ) {
    this.el = document.createElement('div');
    this.el.id = 'terrain-tip';
    document.body.appendChild(this.el);
    canvas.addEventListener('pointermove', (e) => {
      this.x = e.clientX;
      this.y = e.clientY;
      if (e.pointerType === 'mouse') {
        if (e.buttons) return this.hide();
        if (this.el.style.display === 'block' && Math.hypot(e.clientX - this.sx, e.clientY - this.sy) < 6) return;
        this.hide();
        this.sx = e.clientX;
        this.sy = e.clientY;
        this.timer = window.setTimeout(() => this.show(), 550);
      } else if (this.touchDown && Math.hypot(e.clientX - this.sx, e.clientY - this.sy) > 12) {
        this.touchDown = false;
        this.hide();
      }
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.hide();
      this.longShown = false;
      if (e.pointerType === 'mouse' || !e.isPrimary) {
        this.touchDown = false;
        return;
      }
      this.touchDown = true;
      this.sx = this.x = e.clientX;
      this.sy = this.y = e.clientY;
      this.timer = window.setTimeout(() => {
        if (!this.touchDown) return;
        this.show();
        this.longShown = this.el.style.display === 'block';
      }, 650);
    });
    const up = () => {
      this.touchDown = false;
      window.clearTimeout(this.timer);
      if (this.longShown) window.setTimeout(() => this.hide(), 1500);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => this.hide());
    canvas.addEventListener('wheel', () => this.hide(), { passive: true });
  }

  /** 길게 눌러 툴팁을 띄운 직후의 탭이면 true (그 탭은 명령으로 쓰지 않음) */
  consumeTap(): boolean {
    const r = this.longShown;
    this.longShown = false;
    return r;
  }

  hide() {
    window.clearTimeout(this.timer);
    this.el.style.display = 'none';
  }

  private show() {
    if (!this.enabled) return;
    const p = pickGround(this.camera(), this.x, this.y, this.v);
    if (!p) return;
    const idx = cellIndex(p.x, p.z);
    const info = terrainInfo(cellType(idx));
    const sl = slopeText(cellSlope(idx));
    const blocked = isImpassable(idx);
    const lines = terrainEffects(info).map((t) => `<div>· ${t}</div>`).join('');
    this.el.innerHTML = `<b>${info.icon} ${info.name}</b> <small>높이 ${getHeight(p.x, p.z).toFixed(1)}m</small>${lines}${
      blocked ? '<div class="warn">· 지나갈 수 없음</div>' : sl ? `<div>· ${sl}</div>` : ''
    }`;
    this.el.style.display = 'block';
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const left = Math.min(window.innerWidth - w - 6, this.x + 14);
    const top = this.y - h - 14 < 4 ? this.y + 18 : this.y - h - 14;
    this.el.style.left = `${left}px`;
    this.el.style.top = `${top}px`;
  }
}
