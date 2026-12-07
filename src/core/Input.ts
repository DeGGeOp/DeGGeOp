/**
 * 키보드/마우스 상태를 모아두는 간단한 입력 관리자.
 * 게임 로직은 매 프레임 이 상태를 읽는다 (이벤트 → 폴링).
 */
export class Input {
  private keys = new Set<string>();
  private pressedThisFrame = new Set<string>();

  mouseX = 0;
  mouseY = 0;
  mouseInside = false;
  /** 이번 프레임 누적 휠 델타 */
  wheel = 0;

  constructor(private el: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      this.pressedThisFrame.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    // 터치 기기의 호환용 마우스 이벤트로 가장자리 스크롤이 켜지지 않도록 pointerType 확인
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') {
        this.mouseInside = false;
        return;
      }
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.mouseInside = true;
    });
    document.documentElement.addEventListener('mouseleave', () => (this.mouseInside = false));
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') this.mouseInside = false;
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.wheel += e.deltaY;
      },
      { passive: false },
    );
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** 이번 프레임에 새로 눌렸는지 */
  wasPressed(code: string): boolean {
    return this.pressedThisFrame.has(code);
  }

  get element() {
    return this.el;
  }

  /** 프레임 끝에 호출 */
  endFrame() {
    this.pressedThisFrame.clear();
    this.wheel = 0;
  }
}
