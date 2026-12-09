import { defaultSettings, GameSettings, Quality, QUALITY_ORDER, QUALITY_PRESETS, UI_SIZES, UiSize } from '../core/Settings';

declare global {
  interface Window {
    /** Electron(PC 버전) preload 가 노출하는 API. 웹에서는 undefined */
    desktop?: { isDesktop: true; quit(): void; toggleFullscreen(): void };
  }
}

const SHORTCUTS: [string, string][] = [
  ['W A S D / 방향키', '카메라 이동 (Shift: 빠르게)'],
  ['Q / E', '카메라 회전'],
  ['휠', '줌'],
  ['좌클릭 / 드래그', '부대 선택 / 박스 선택'],
  ['Shift + 클릭', '선택 추가'],
  ['Ctrl + A', '아군 전체 선택'],
  ['우클릭', '이동 / 적 부대 공격'],
  ['우클릭 드래그', '진형(앞줄) 지정'],
  ['C / M / H', '공격 / 이동 / 대기 명령'],
  ['R', '달리기 전환'],
  ['F', '특수능력 (창벽진 · 쐐기대형)'],
  ['T', '지형 오버레이 켜기/끄기'],
  ['마우스 멈춤 / 길게 누르기', '지형 정보 툴팁'],
  ['P / Pause', '일시정지'],
  ['[ / ]', '게임 속도 낮춤 / 높임'],
  ['Esc', '명령 취소 → 선택 해제 → 메뉴'],
  ['F10', '설정 메뉴'],
  ['F11', '전체화면'],
];

/**
 * 설정 메뉴 (PC/모바일 공용 모달).
 * 값이 바뀔 때마다 onChange 로 전체 설정을 넘긴다 → Game 이 적용 + 저장.
 */
export class SettingsMenu {
  private root: HTMLDivElement;
  private s: GameSettings;
  open = false;
  /** 전투 중: '전투 포기' 버튼 (없으면 숨김) */
  private leave: { label: string; fn: () => void } | null = null;

  constructor(
    initial: GameSettings,
    private onChange: (s: GameSettings) => void,
    private onOpenChange: (open: boolean) => void,
  ) {
    this.s = { ...initial };
    this.root = document.createElement('div');
    this.root.id = 'settings';
    this.root.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.target === this.root) this.hide();
    });
    this.root.addEventListener('wheel', (e) => e.stopPropagation());
    // 슬라이더 등에 포커스가 있어도 Esc/F10 으로 닫히게
    window.addEventListener('keydown', (e) => {
      if (this.open && e.target instanceof HTMLInputElement && (e.key === 'Escape' || e.key === 'F10')) {
        e.preventDefault();
        this.hide();
      }
    });
    document.body.appendChild(this.root);
    this.render();
  }

  get settings() {
    return this.s;
  }

  /** 외부(자동 품질 등)에서 바뀐 값 반영 */
  sync(s: GameSettings) {
    this.s = { ...s };
    if (this.open) this.render();
  }

  setLeave(leave: { label: string; fn: () => void } | null) {
    this.leave = leave;
    if (this.open) this.render();
  }

  toggle() {
    if (this.open) this.hide();
    else this.show();
  }

  show() {
    this.open = true;
    this.render();
    this.root.classList.add('open');
    this.onOpenChange(true);
  }

  hide() {
    this.open = false;
    this.root.classList.remove('open');
    this.onOpenChange(false);
  }

  private set<K extends keyof GameSettings>(k: K, v: GameSettings[K]) {
    this.s = { ...this.s, [k]: v };
    this.onChange(this.s);
    this.render();
  }

  private render() {
    const s = this.s;
    const touch = matchMedia('(pointer: coarse)').matches;
    const desktop = !!window.desktop;
    const chk = (k: keyof GameSettings, label: string, desc = '') => `
      <label class="st-row st-check"><span>${label}${desc ? `<small>${desc}</small>` : ''}</span>
        <input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}><i></i></label>`;
    this.root.innerHTML = `
      <div class="st-panel" role="dialog" aria-label="설정">
        <div class="st-head"><b>설정</b><button class="st-close" title="닫기 (Esc)">✕</button></div>
        <div class="st-body">
          <section>
            <h3>그래픽</h3>
            <div class="st-row"><span>품질<small>해상도 · 그림자 · 애니메이션 거리</small></span>
              <div class="st-seg">${QUALITY_ORDER.map(
                (q) => `<button data-q="${q}" class="${s.quality === q ? 'on' : ''}">${QUALITY_PRESETS[q].label}</button>`,
              ).join('')}</div></div>
            ${chk('autoQuality', '자동 품질 조절', 'FPS가 낮으면 품질을 자동으로 낮춤')}
            ${chk('showFps', 'FPS 표시')}
            <div class="st-row"><span>UI 크기<small>명령 버튼·부대 상태창 (화면 크기에 맞춰 자동 조정한 뒤 곱함)</small></span>
              <div class="st-seg">${(Object.keys(UI_SIZES) as UiSize[]).map(
                (k) => `<button data-ui="${k}" class="${s.uiSize === k ? 'on' : ''}">${UI_SIZES[k].label}</button>`,
              ).join('')}</div></div>
          </section>
          <section>
            <h3>전투 연출</h3>
            ${chk('ragdoll', '래그돌 사망', '관절이 흐느적거리며 쓰러짐')}
            ${chk('executions', '킬 모션 (처형 연출)', '마무리 일격 때 가끔 특별한 연출 (카메라 근처)')}
            ${chk('decapitation', '머리 분리 사망', '마네킹 머리가 떨어져 굴러감 (피 없음)')}
            <label class="st-row"><span>최대 시체 수<small>넘으면 오래된 시체부터 땅으로 가라앉음</small></span>
              <span class="st-range"><input type="range" min="50" max="600" step="10" data-r="maxCorpses" value="${s.maxCorpses}"><em>${s.maxCorpses}</em></span></label>
          </section>
          <section>
            <h3>소리</h3>
            <label class="st-row"><span>효과음 볼륨<small>0이면 소리 끔</small></span>
              <span class="st-range"><input type="range" min="0" max="100" step="5" data-r="soundVolume" value="${s.soundVolume}"><em>${s.soundVolume}</em></span></label>
          </section>
          <section>
            <h3>조작</h3>
            <label class="st-row"><span>카메라 속도</span>
              <span class="st-range"><input type="range" min="0.4" max="2.5" step="0.1" data-r="cameraSpeed" value="${s.cameraSpeed}"><em>${s.cameraSpeed.toFixed(1)}x</em></span></label>
            ${touch ? '' : chk('edgeScroll', '화면 가장자리 스크롤')}
            ${touch ? '' : chk('showKeyHints', '버튼에 단축키 표시')}
            ${chk('showSpearReach', '창 사거리 표시', '선택한 창병·파이크병 앞줄에서 창이 닿는 범위를 바닥에 작게 표시 (궁병 사거리는 항상 표시)')}
          </section>
          <section>
            <h3>디버그</h3>
            ${chk('debugStamina', '스태미나·사기 수치 표시', '깃발에 기력(기병은 말 기력도)·사기 숫자')}
            ${chk('debugTargets', '공격 목표 선 표시', '선택한 부대 병사 → 목표 (초록: 지정 부대, 노랑: 길막 적, 빨강: 그 외)')}
            ${chk('debugCavPath', '기병 예정 경로 표시', '선택한 기병 대형의 앞으로 6초 기동 경로 (주황 → 노랑)')}
            ${chk('debugColliders', '충돌체 표시', '큰 바위(빨강)·나무 줄기(주황) 충돌 범위, 작은 바위(하늘색, 밟고 넘어감)')}
            ${chk('debugSpearWall', '창벽 범위 표시', '창병 부대 정면 부채꼴 (초록: 대기 진형 100%, 노랑: 근접전 중 50%, 회색: 없음 · 진할수록 창을 내린 병사 많음)')}
            ${chk('debugFacing', '병사 방향 표시', '병사마다 선: 파랑 = 바라보는 방향, 초록 = 실제 이동 방향(속도), 빨강 = 가려는 목표 위치 · 머리 위 글자 = 이동 판단 상태')}
            ${chk('debugShieldDir', '방패 방향 표시', '대방패병마다 방패 앞면 방향 선: 노랑 = 정면, 하늘 = 왼쪽, 분홍 = 오른쪽, 초록 = 지붕, 회색 = 평소')}
            ${chk('debugLof', '쇠뇌 사선 표시', '쇠뇌병 병사마다 쏘려는 적까지 선: 초록 = 열림, 빨강 = 아군이 막음, 주황 = 바위·나무, 갈색 = 언덕')}
            ${chk('debugPikeRange', '파이크 사거리 표시', '파이크병마다 바닥에 원: 초록 = 찌르기 사거리 (앞 3열만), 빨강 = 근접 한계 (이 안의 적은 밀치기만)')}
            ${chk('debugConceal', '은폐·발견 범위 표시', '부대마다 원: 초록 = 숲에 은폐 중, 주황 = 숲 안이지만 발견됨/노출, 회색 = 숲 밖 · 원 반지름 = 상대 병사가 이 안에 들면 발견 (달리면 1.5배)')}
            ${chk('debugDefenseIgnore', '방어 무시 타격 표시', '이동 중이거나 등 뒤(120°)에서 맞아 방어 없이 들어간 근접 타격 위치에 빨간 점 · 테스트 화면 상단에 횟수·패주 부대 수')}
            ${chk('debugSounds', '효과음 수 표시', '재생 중인 효과음 수와 종류별 개수, 전투 소음 루프 볼륨')}
          </section>
          ${
            touch
              ? ''
              : `<section class="st-keys"><h3>단축키</h3><table>${SHORTCUTS.map(
                  ([k, d]) => `<tr><td><kbd>${k}</kbd></td><td>${d}</td></tr>`,
                ).join('')}</table></section>`
          }
        </div>
        <div class="st-foot">
          <button class="st-reset">기본값</button>
          ${this.leave ? `<button class="st-leave danger">${this.leave.label}</button>` : ''}
          ${desktop ? '<button class="st-full">전체화면 (F11)</button><button class="st-quit danger">게임 종료</button>' : ''}
          <button class="st-ok primary">계속하기</button>
        </div>
      </div>`;

    const q = <T extends Element>(sel: string) => this.root.querySelectorAll<T & HTMLElement>(sel);
    q('.st-close, .st-ok').forEach((b) => b.addEventListener('click', () => this.hide()));
    q<HTMLButtonElement>('[data-ui]').forEach((b) => b.addEventListener('click', () => this.set('uiSize', b.dataset.ui as UiSize)));
    q<HTMLButtonElement>('[data-q]').forEach((b) =>
      b.addEventListener('click', () => this.set('quality', b.dataset.q as Quality)),
    );
    q<HTMLInputElement>('input[data-k]').forEach((inp) =>
      inp.addEventListener('change', () => this.set(inp.dataset.k as keyof GameSettings, (inp as HTMLInputElement).checked as never)),
    );
    q<HTMLInputElement>('input[data-r]').forEach((inp) => {
      const el = inp as HTMLInputElement;
      const em = el.nextElementSibling as HTMLElement;
      el.addEventListener('input', () => {
        const v = Number(el.value);
        em.textContent = el.dataset.r === 'cameraSpeed' ? `${v.toFixed(1)}x` : String(v);
        this.s = { ...this.s, [el.dataset.r!]: v };
        this.onChange(this.s);
      });
    });
    q('.st-reset').forEach((b) => b.addEventListener('click', () => {
      this.s = defaultSettings();
      this.onChange(this.s);
      this.render();
    }));
    q('.st-leave').forEach((b) => b.addEventListener('click', () => {
      const l = this.leave;
      this.hide();
      l?.fn();
    }));
    q('.st-full').forEach((b) => b.addEventListener('click', () => window.desktop?.toggleFullscreen()));
    q('.st-quit').forEach((b) => b.addEventListener('click', () => window.desktop?.quit()));
  }
}

/** 우상단 툴바: 일시정지 · 게임 속도 · 설정 */
export class Toolbar {
  private root: HTMLDivElement;
  private pauseBtn: HTMLButtonElement;
  private speedBtn: HTMLButtonElement;
  private terrainBtn: HTMLButtonElement;
  private pausedBanner: HTMLDivElement;

  constructor(h: { onPause: () => void; onSpeed: () => void; onSettings: () => void; onTerrain: () => void }) {
    this.root = document.createElement('div');
    this.root.id = 'toolbar';
    this.root.innerHTML = `
      <button class="tb-pause" title="일시정지 (P)">⏸<kbd>P</kbd></button>
      <button class="tb-speed" title="게임 속도 ([ / ])">1x</button>
      <button class="tb-terrain" title="지형 오버레이 (T)">🗺<kbd>T</kbd></button>
      <button class="tb-settings" title="설정 (F10)">⚙<kbd>F10</kbd></button>`;
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(this.root);
    this.pauseBtn = this.root.querySelector('.tb-pause')!;
    this.speedBtn = this.root.querySelector('.tb-speed')!;
    this.pauseBtn.addEventListener('click', h.onPause);
    this.speedBtn.addEventListener('click', h.onSpeed);
    this.root.querySelector('.tb-settings')!.addEventListener('click', h.onSettings);
    this.terrainBtn = this.root.querySelector('.tb-terrain')!;
    this.terrainBtn.addEventListener('click', h.onTerrain);

    this.pausedBanner = document.createElement('div');
    this.pausedBanner.id = 'paused-banner';
    this.pausedBanner.textContent = '일시정지';
    document.body.appendChild(this.pausedBanner);
  }

  setTerrain(on: boolean) {
    this.terrainBtn.classList.toggle('on', on);
  }

  update(paused: boolean, speed: number, menuOpen: boolean) {
    this.pauseBtn.firstChild!.textContent = paused ? '▶' : '⏸';
    this.pauseBtn.classList.toggle('on', paused);
    this.speedBtn.textContent = `${speed}x`;
    this.speedBtn.classList.toggle('on', speed !== 1);
    this.pausedBanner.classList.toggle('show', paused && !menuOpen);
  }
}

/** 화면 상단 잠깐 뜨는 알림 */
export function toast(msg: string) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    document.body.appendChild(box);
  }
  // 너무 많이 쌓이면 오래된 것부터 제거
  while (box.childElementCount >= 4) box.firstElementChild!.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.classList.add('hide'), 2200);
  setTimeout(() => el.remove(), 2800);
}
