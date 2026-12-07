import * as THREE from 'three';
import type { TacHint, TacText, TacticsChapter } from '../tutorial/tactics/types';

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/**
 * 전술 교본 전투 화면: 좌상단 목표, 정해진 순간에만 뜨는 힌트 말풍선(최대 2줄), 땅 위 강조 화살표.
 * (튜토리얼과 같은 모양의 말풍선·목표창을 씀)
 */
export class TacticsHud {
  private goals: HTMLDivElement;
  private bubble: HTMLDivElement;
  private arrow: HTMLDivElement;
  private status: HTMLDivElement;
  private statusText: string | null = null;
  private hint: TacHint | null = null;
  private hintT = 0;
  private readonly mobile = matchMedia('(pointer: coarse)').matches;
  private readonly v = new THREE.Vector3();

  constructor(ch: TacticsChapter) {
    document.body.classList.add('tactics');
    this.goals = document.createElement('div');
    this.goals.className = 'tut-goals tac-goals';
    this.goals.innerHTML = `<div class="tut-ch">전술 교본 · 제${ch.num}장 ${esc(ch.title)}</div>
      <ul><li class="cur"><i></i>${esc(ch.goal)}</li></ul>
      <div class="tut-extra">핵심: ${esc(ch.lesson)}</div>
      <div class="tac-status" style="display:none"></div>`;
    this.status = this.goals.querySelector('.tac-status')!;
    this.bubble = document.createElement('div');
    this.bubble.className = 'tut-bubble tac-bubble';
    this.bubble.style.display = 'none';
    this.arrow = document.createElement('div');
    this.arrow.className = 'tut-arrow';
    this.arrow.textContent = '▼';
    for (const el of [this.goals, this.bubble, this.arrow]) {
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      document.body.appendChild(el);
    }
  }

  private text(t: TacText) {
    return typeof t === 'string' ? t : this.mobile ? t.mobile : t.pc;
  }

  /** 힌트 표시 (같은 시점에 여러 개면 마지막 것) */
  showHint(h: TacHint) {
    this.hint = h;
    this.hintT = h.duration ?? 6;
    this.bubble.innerHTML = `<div class="tut-text">💡 ${this.text(h.text)
      .split('\n')
      .map(esc)
      .join('<br>')}</div>`;
    this.bubble.style.display = '';
    this.bubble.classList.remove('pop');
    void this.bubble.offsetWidth;
    this.bubble.classList.add('pop');
  }

  /** 목표창 아래 상태 줄 (예: 다음 적까지 카운트다운), null 이면 숨김 */
  setStatus(t: string | null) {
    if (t === this.statusText) return;
    this.statusText = t;
    this.status.style.display = t ? '' : 'none';
    this.status.textContent = t ?? '';
  }

  /** 목표 달성/실패 표시 */
  setResult(win: boolean) {
    const li = this.goals.querySelector('li');
    if (li) li.className = win ? 'done' : 'fail';
  }

  /** realDt: 실제 경과 시간 (일시정지 중에도 말풍선 시간은 멈춤 → simDt 사용) */
  update(simDt: number, arrowAt: { x: number; z: number } | null, camera: THREE.Camera, groundY: (x: number, z: number) => number) {
    if (this.hint) {
      this.hintT -= simDt;
      if (this.hintT <= 0) {
        this.hint = null;
        this.bubble.style.display = 'none';
      }
    }
    if (!this.hint || !arrowAt) {
      this.arrow.style.display = 'none';
      return;
    }
    const p = this.v.set(arrowAt.x, groundY(arrowAt.x, arrowAt.z) + 2.5, arrowAt.z).project(camera);
    if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) {
      this.arrow.style.display = 'none';
      return;
    }
    this.arrow.style.display = 'block';
    this.arrow.style.left = `${((p.x + 1) / 2) * window.innerWidth}px`;
    this.arrow.style.top = `${((1 - p.y) / 2) * window.innerHeight}px`;
  }

  get currentHint() {
    return this.hint;
  }

  dispose() {
    document.body.classList.remove('tactics');
    this.goals.remove();
    this.bubble.remove();
    this.arrow.remove();
  }
}
