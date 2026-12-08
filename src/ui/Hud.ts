import { CONFIG } from '../core/config';
/** 좌상단 FPS + 조작 도움말 (접기 가능) */
export class Hud {
  private el: HTMLElement;
  private fpsEl: HTMLElement;
  private frames = 0;
  private acc = 0;

  constructor() {
    this.el = document.getElementById('hud')!;
    const touch = matchMedia('(pointer: coarse)').matches;
    this.el.innerHTML = `
      <div class="hud-top"><b>${CONFIG.gameTitle}</b> <span class="fps">-- FPS</span>
        <button class="hud-toggle">?</button></div>
      <div class="hud-help">${
        touch
          ? `한 손가락 드래그: 카메라 이동 · 두 손가락: 줌/회전<br>
             깃발·병사 탭: 부대 선택 → 적 탭: 공격 · 땅 탭: 이동 (빠르게 두 번: 달리기)<br>
             길게 누른 뒤 끌기: 진형 앞줄 지정 · 선택한 부대를 다시 탭: 선택 해제<br>
             땅을 길게 누르면 지형 정보 · 🗺 지형 오버레이`
          : `카메라: WASD · Q/E 회전 · 휠 줌 · 가장자리 스크롤<br>
             좌클릭: 선택 (Shift 추가, 드래그 박스) · Ctrl+A 전체<br>
             우클릭: 이동/공격 (빠르게 두 번: 달리기) · 우클릭 드래그: 진형<br>
             단축키: C 공격 · M 이동 · H 대기 · R 달리기 · F 특수능력<br>
             T 지형 · Esc 취소 · 마우스를 멈추면 지형 정보<br>
             P 일시정지 · [ ] 게임 속도 · F10 설정 (전체 단축키 목록)`
      }</div>`;
    this.fpsEl = this.el.querySelector('.fps')!;
    const help = this.el.querySelector<HTMLElement>('.hud-help')!;
    if (touch) help.style.display = 'none';
    this.el.querySelector('.hud-toggle')!.addEventListener('click', () => {
      help.style.display = help.style.display === 'none' ? '' : 'none';
    });
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  setFpsVisible(v: boolean) {
    this.fpsEl.style.display = v ? '' : 'none';
  }

  update(dt: number, drawn: number) {
    this.frames++;
    this.acc += dt;
    if (this.acc >= 0.5) {
      this.fpsEl.textContent = `${Math.round(this.frames / this.acc)} FPS · ${drawn}명`;
      this.frames = 0;
      this.acc = 0;
    }
  }
}
