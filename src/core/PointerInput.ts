/**
 * Pointer Events 기반 통합 입력 (마우스 + 터치 + 펜).
 *
 * - 탭/클릭: 움직임이 작고 짧으면 onTap
 * - 한 포인터 드래그: onDragStart가 반환한 모드에 따라 처리
 *     'pan'  → onPan(dx, dy)  (터치 카메라 이동)
 *     그 외  → onDragMove / onDragEnd (진형 드래그, 박스 선택 등)
 * - 두 손가락: 핀치 줌(onPinch), 비틀기 회전(onTwist), 중점 이동(onPan)
 */

import { CONFIG } from './config';

export interface PointerInfo {
  x: number;
  y: number;
  button: number; // 0 왼쪽, 2 오른쪽
  pointerType: string;
  shift: boolean;
  /** 드래그 시작 전 그 자리에서 오래 눌렀는지 (모바일 진형 지정) */
  longPress?: boolean;
  /** 이벤트 시각(ms, performance.now 기준) — 더블클릭 판정 */
  time?: number;
}

export type DragMode = 'pan' | 'formation' | 'box' | 'none';

export interface PointerHandlers {
  onTap(p: PointerInfo): void;
  onDragStart(start: PointerInfo): DragMode;
  onDragMove(p: PointerInfo, mode: DragMode): void;
  onDragEnd(p: PointerInfo, mode: DragMode): void;
  onDragCancel(mode: DragMode): void;
  onPan(dx: number, dy: number): void;
  onPinch(scale: number): void;
  onTwist(dAngle: number): void;
}

interface Tracked {
  id: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  button: number;
  type: string;
  shift: boolean;
  t0: number;
}

export class PointerInput {
  private pointers = new Map<number, Tracked>();
  private primary: Tracked | null = null;
  private dragMode: DragMode | null = null;
  private gesture = false; // 두 손가락 제스처 중 (손을 모두 뗄 때까지 탭 무시)
  private prevDist = 0;
  private prevAngle = 0;
  private prevMidX = 0;
  private prevMidY = 0;

  constructor(
    private el: HTMLElement,
    private h: PointerHandlers,
  ) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
  }

  private info(t: Tracked): PointerInfo {
    return { x: t.x, y: t.y, button: t.button, pointerType: t.type, shift: t.shift };
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    this.el.setPointerCapture(e.pointerId);
    const t: Tracked = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      sx: e.clientX,
      sy: e.clientY,
      button: e.button,
      type: e.pointerType,
      shift: e.shiftKey,
      t0: performance.now(),
    };
    this.pointers.set(e.pointerId, t);

    if (this.pointers.size === 1) {
      this.primary = t;
      this.dragMode = null;
      this.gesture = false;
    } else if (this.pointers.size === 2 && e.pointerType !== 'mouse') {
      // 두 번째 손가락 → 진행 중이던 드래그 취소하고 제스처 시작
      if (this.dragMode && this.dragMode !== 'pan') this.h.onDragCancel(this.dragMode);
      this.dragMode = null;
      this.primary = null;
      this.gesture = true;
      this.initGesture();
    }
  };

  private initGesture() {
    const [a, b] = [...this.pointers.values()];
    this.prevDist = Math.hypot(b.x - a.x, b.y - a.y);
    this.prevAngle = Math.atan2(b.y - a.y, b.x - a.x);
    this.prevMidX = (a.x + b.x) / 2;
    this.prevMidY = (a.y + b.y) / 2;
  }

  private move = (e: PointerEvent) => {
    const t = this.pointers.get(e.pointerId);
    if (!t) return;
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    t.x = e.clientX;
    t.y = e.clientY;
    t.shift = e.shiftKey;

    if (this.gesture) {
      if (this.pointers.size < 2) return;
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      if (this.prevDist > 10 && dist > 10) this.h.onPinch(this.prevDist / dist);
      let da = ang - this.prevAngle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.h.onTwist(da);
      this.h.onPan(mx - this.prevMidX, my - this.prevMidY);
      this.prevDist = dist;
      this.prevAngle = ang;
      this.prevMidX = mx;
      this.prevMidY = my;
      return;
    }

    if (t !== this.primary) return;
    if (this.dragMode === null) {
      const thresh = t.type === 'mouse' ? CONFIG.controls.dragPx : 12;
      if (Math.hypot(t.x - t.sx, t.y - t.sy) < thresh) return;
      const start = this.info(t);
      start.x = t.sx;
      start.y = t.sy;
      start.longPress = performance.now() - t.t0 >= CONFIG.controls.longPressMs;
      this.dragMode = this.h.onDragStart(start);
      if (this.dragMode === 'pan') this.h.onPan(t.x - t.sx, t.y - t.sy);
      else this.h.onDragMove(this.info(t), this.dragMode);
      return;
    }
    if (this.dragMode === 'pan') this.h.onPan(dx, dy);
    else this.h.onDragMove(this.info(t), this.dragMode);
  };

  private up = (e: PointerEvent) => {
    const t = this.pointers.get(e.pointerId);
    if (!t) return;
    this.pointers.delete(e.pointerId);
    if (this.gesture) {
      if (this.pointers.size === 2) this.initGesture();
      if (this.pointers.size === 0) this.gesture = false;
      return;
    }
    if (t !== this.primary) return;
    if (this.dragMode === null) this.h.onTap({ ...this.info(t), time: e.timeStamp });
    else if (this.dragMode !== 'pan') this.h.onDragEnd(this.info(t), this.dragMode);
    this.primary = null;
    this.dragMode = null;
  };

  private cancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.dragMode && this.dragMode !== 'pan') this.h.onDragCancel(this.dragMode);
    this.dragMode = null;
    this.primary = null;
    if (this.pointers.size === 0) this.gesture = false;
  };
}
