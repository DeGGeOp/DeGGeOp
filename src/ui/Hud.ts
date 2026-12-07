/** 좌상단 도움말 + FPS 표시 (1단계용 디버그 HUD) */
export class Hud {
  private el: HTMLElement;
  private frames = 0;
  private acc = 0;
  private fps = 0;
  private info = '';

  constructor() {
    this.el = document.getElementById('hud')!;
  }

  setInfo(info: string) {
    this.info = info;
    this.render();
  }

  update(dt: number) {
    this.frames++;
    this.acc += dt;
    if (this.acc >= 0.5) {
      this.fps = Math.round(this.frames / this.acc);
      this.frames = 0;
      this.acc = 0;
      this.render();
    }
  }

  private render() {
    this.el.innerHTML = `
      <div><b>졸라맨 토탈워</b> — 1단계 프로토타입 · <span class="fps">${this.fps} FPS</span></div>
      <div>카메라: WASD/방향키 이동 · Q/E 회전 · 휠 줌 · 화면 가장자리 스크롤 · Shift 빠르게</div>
      <div>졸라맨: <b>1</b> 대기 · <b>2</b> 걷기 · <b>3</b> 달리기 · <b>T</b> 무기 변경 · <b>F</b> 카메라 추적</div>
      <div>${this.info}</div>`;
  }
}
