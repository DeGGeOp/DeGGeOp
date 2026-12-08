import { cmdIcon, withCmdIcons } from './CmdIcons';
import { CONFIG, UNIT_TYPES, unitCost, UnitTypeId } from '../core/config';
import { ArmyEntry, CampaignSave, StageDef } from '../campaign/Campaign';
import { unitIcon } from './Icons';
import type { ChapterDef } from '../tutorial/data';
import type { TacticsChapter, TacticsEntry } from '../tutorial/tactics/types';
import type { TacticsProgress } from '../tutorial/tactics/progress';
import { tacticsDiagram } from '../tutorial/tactics/diagram';

/**
 * 캠페인 화면들 (HTML 오버레이): 메인 메뉴 → 장 소개 → 모병 → (배치 막대) → (전투 막대) → 결과.
 * 화면 하나만 #screen 에 그린다.
 */

const TYPE_ORDER: UnitTypeId[] = ['spear', 'sword', 'archer', 'cavalry'];

const DESC: Record<UnitTypeId, string> = {
  spear: '기병에 강함(피해 ×2). 대기 진형을 갖추면 창벽으로 기병 돌격을 막음.',
  sword: '창병에 강함(×1.25). 방패로 정면 화살을 막음. 근접전의 주력.',
  archer: '70m 포물선 사격, 화살 20발(소진 시 단검). 근접전·기병에 약함.',
  cavalry: '가장 빠름. 돌격으로 보병을 날려버림. 궁병 사냥(×1.5). 창병벽에 약함.',
};

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

function stars(n: number, max = 3) {
  return `<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(max - n)}</i></span>`;
}

export type ScenarioKind = 'sword' | 'spear' | 'flank' | 'high' | 'marsh' | 'rocks' | 'large' | 'spearFlank' | 'spearRear' | 'wallCav' | 'holdWedge' | 'wallArcher' | 'wallFlank';

export interface UnitResult {
  type: UnitTypeId;
  alive: number;
  size: number;
  kills: number;
  /** 패주 / 붕괴 / 전멸 등 마지막 상태 */
  status?: string;
}

export interface BattleResult {
  victory: boolean;
  time: number;
  stars: number;
  reward: number;
  mine: UnitResult[];
  theirs: UnitResult[];
}

export class Screens {
  private root: HTMLDivElement;
  private bar: HTMLDivElement;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'screen';
    for (const ev of ['pointerdown', 'wheel', 'contextmenu'] as const) this.root.addEventListener(ev, (e) => e.stopPropagation());
    document.body.appendChild(this.root);
    this.bar = document.createElement('div');
    this.bar.id = 'phase-bar';
    this.bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(this.bar);
  }

  private show(html: string) {
    this.root.innerHTML = html;
    this.root.classList.add('open');
    this.root.scrollTop = 0;
  }

  hide() {
    this.root.classList.remove('open');
    this.root.innerHTML = '';
  }

  get isOpen() {
    return this.root.classList.contains('open');
  }

  private on(sel: string, fn: (el: HTMLElement) => void) {
    this.root.querySelectorAll<HTMLElement>(sel).forEach((el) => el.addEventListener('click', () => fn(el)));
  }

  // ---------------------------------------------------------------------------

  mainMenu(
    save: CampaignSave,
    stage: StageDef,
    h: {
      campaign: () => void;
      resume: () => void;
      tutorial: () => void;
      tactics: () => void;
      free: () => void;
      settings: () => void;
      reset: () => void;
      scenario: (kind: ScenarioKind) => void;
    },
  ) {
    const rec = save.stages[stage.id];
    this.show(`
      <div class="sc-panel sc-menu">
        <div class="logo" role="heading" aria-level="1" aria-label="${esc(CONFIG.gameTitle)}">
          <div class="logo-ko">${esc(CONFIG.gameTitle)}</div>
          <div class="logo-en">${esc(CONFIG.gameTitleEn)}</div>
          <div class="logo-mark"><i></i>${cmdIcon('attack', 26)}<i></i></div>
        </div>
        <p class="sc-sub">20~30명 부대를 지휘하는 중세 전술 전투</p>
        <div class="sc-col">
          ${save.pending ? `<button class="sc-btn primary" data-a="resume">이어하기 <small>${esc(STAGE_TITLE(stage))} · 배치부터</small></button>` : ''}
          <button class="sc-btn ${save.pending ? '' : 'primary'}" data-a="campaign">캠페인 <small>${esc(stage.title)} ${rec?.cleared ? stars(rec.stars) : ''}</small></button>
          <button class="sc-btn ${Object.keys(save.stages).length || save.pending ? '' : 'tut'}" data-a="tutorial">튜토리얼 <small>기본 조작 · 명령 4종 · 스태미나</small></button>
          <button class="sc-btn" data-a="tactics">전술 교본 <small>수적 우위 · 고지 선점 · 측면 공격 · 각개 격파 · 화력 집중 · 망치와 모루 · 거짓 후퇴</small></button>
          <button class="sc-btn" data-a="free">자유 전투 <small>6 대 6 · 바로 배치</small></button>
          <div class="sc-row">
            <button class="sc-btn" data-sc="sword">돌파 테스트 <small>기병 vs 검병</small></button>
            <button class="sc-btn" data-sc="spear">창벽 테스트 <small>기병 vs 대기 창병 (정면)</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="spearFlank">기병 vs 창병 측면 돌격 <small>옆구리 돌격 · 창벽 무시 · 측면 보너스</small></button>
            <button class="sc-btn" data-sc="spearRear">기병 vs 창병 후방 돌격 <small>등 뒤 돌격 · 창벽 무시 · 후방 보너스 · 사기 급락</small></button>
            <button class="sc-btn" data-sc="flank">협공 테스트 <small>검병 2 (정면+후방) vs 창병 · 사기/패주</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="wallCav">🛡 창벽진 vs 🔺 쐐기 기병 <small>정면 · 창병 압승</small></button>
            <button class="sc-btn" data-sc="holdWedge">일반 대기 창병 vs 🔺 쐐기 기병 <small>정면 · 기병 돌파 가능</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="wallArcher">🛡 창벽진 vs 궁병 <small>못 움직여 화살에 취약</small></button>
            <button class="sc-btn" data-sc="wallFlank">🛡 창벽진 측면 vs 🔺 기병 <small>옆구리는 무방비 · 기병 우세</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="high">고지 테스트 <small>검병: 저지에서 언덕 위 적 공격</small></button>
            <button class="sc-btn" data-sc="marsh">습지 돌격 테스트 <small>기병 돌격: 평지 vs 습지</small></button>
          </div>
          <div class="sc-row">
            <button class="sc-btn" data-sc="rocks">바위 테스트 <small>보병·기병 바위지대 통과 · 큰 바위 우회, 작은 바위 밟기</small></button>
            <button class="sc-btn" data-sc="large">대규모 전투 <small>양측 8부대 · AI 대 AI · 효과음 확인</small></button>
          </div>
          <button class="sc-btn" data-a="settings">설정</button>
        </div>
        <div class="sc-foot">
          <span>보유 금화 <b class="gold">${save.gold}</b></span>
          ${Object.keys(save.stages).length || save.pending ? '<button class="sc-link" data-a="reset">기록 초기화</button>' : ''}
        </div>
      </div>`);
    this.on('[data-a=campaign]', h.campaign);
    this.on('[data-a=resume]', h.resume);
    this.on('[data-a=free]', h.free);
    this.on('[data-a=tutorial]', h.tutorial);
    this.on('[data-a=tactics]', h.tactics);
    this.on('[data-a=settings]', h.settings);
    this.on('[data-sc]', (el) => h.scenario(el.dataset.sc as ScenarioKind));
    this.on('[data-a=reset]', () => {
      if (confirm('캠페인 기록(별점·금화·진행 중인 모병)을 모두 지울까요?')) h.reset();
    });
  }

  // --- 전술 교본 ---

  /** 장 목록: 앞 장을 클리어하면 다음 장이 열림, 준비 중인 장은 잠금 */
  tacticsMenu(list: TacticsEntry[], prog: TacticsProgress, h: { open: (ch: TacticsChapter) => void; back: () => void }) {
    const unlocked = (i: number) => {
      const e = list[i];
      if (!e.chapter) return false;
      if (i === 0) return true;
      const prev = list[i - 1].chapter;
      return !!prev && !!prog[prev.id]?.cleared;
    };
    const firstTodo = list.findIndex((e, i) => unlocked(i) && !(e.chapter && prog[e.chapter.id]?.cleared));
    this.show(`
      <div class="sc-panel sc-tut sc-tac">
        <h2>전술 교본</h2>
        <p class="sc-sub">실제 전투로 익히는 전술 · 앞 장을 이기면 다음 장이 열려요</p>
        <div class="sc-col">${list
          .map((e, i) => {
            const ch = e.chapter;
            const rec = ch ? prog[ch.id] : undefined;
            const open = unlocked(i);
            const sub = !ch ? '' : !open ? `🔒 제${e.num - 1}장을 이기면 열림` : rec?.cleared ? `${ch.lesson}` : ch.lesson;
            return `<button class="sc-btn ${i === firstTodo ? 'primary' : ''} ${open ? '' : 'locked'}" ${open ? `data-tac="${i}"` : 'disabled'}>
              <span class="tut-ck">${rec?.cleared ? '✔' : open ? e.num : '🔒'}</span> 제${e.num}장 · ${esc(e.title)}${!ch ? ' <em class="tac-soon">준비 중</em>' : ''}
              ${rec?.cleared ? `<span class="tac-stars">${stars(rec.stars)}</span>` : ''}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
          })
          .join('')}</div>
        <div class="sc-actions"><button class="sc-btn" data-a="back">뒤로</button></div>
      </div>`);
    this.on('[data-tac]', (el) => {
      const ch = list[Number(el.dataset.tac)].chapter;
      if (ch) h.open(ch);
    });
    this.on('[data-a=back]', h.back);
  }

  /** 장 시작 화면: 제목 · 전술 설명 · 배치도 · [시작] */
  tacticsIntro(ch: TacticsChapter, best: number, h: { start: () => void; back: () => void }) {
    const count = (l: TacticsChapter['player']) => `${l.length}부대 · ${l.reduce((a, p) => a + p.size, 0)}명`;
    this.show(`
      <div class="sc-panel sc-tac-intro">
        <p class="tac-kicker">전술 교본 · 제${ch.num}장${best ? ` · 최고 ${stars(best)}` : ''}</p>
        <h2>${esc(ch.title)}</h2>
        <div class="tac-body">
          <div class="tac-text">
            <div class="sc-story">${ch.desc
              .split('\n')
              .map((l) => `<p>${withCmdIcons(esc(l))}</p>`)
              .join('')}</div>
            <ul class="sc-rules">
              <li><b class="blue">아군</b> ${count(ch.player)} · <b class="red">적</b> ${count(ch.enemy)}</li>
              <li>목표: ${esc(ch.goal)}</li>
              <li>별: 승리 ★ · 손실 60% 미만 ★★ · 30% 미만 ★★★</li>
            </ul>
            <p class="tac-lesson">핵심: ${esc(ch.lesson)}</p>
          </div>
          <div class="tac-diagram">${tacticsDiagram(ch)}<div class="tac-legend"><i class="b"></i>아군 <i class="r"></i>적 <span>(흰 줄 = 앞쪽)</span></div></div>
        </div>
        <div class="sc-actions">
          <button class="sc-btn" data-a="back">목록</button>
          <button class="sc-btn primary" data-a="start">시작 ⚔</button>
        </div>
      </div>`);
    this.on('[data-a=back]', h.back);
    this.on('[data-a=start]', h.start);
  }

  /** 장 결과: 승패 · 별 · 손실률, 패배 시 핵심 힌트 + [다시하기] */
  tacticsResult(
    ch: TacticsChapter,
    r: { victory: boolean; stars: number; loss: number; time: number; enemyDown: number; enemyTotal: number },
    next: TacticsEntry | null,
    h: { retry: () => void; next?: () => void; list: () => void; menu: () => void },
  ) {
    const mm = Math.floor(r.time / 60);
    const ss = String(Math.floor(r.time % 60)).padStart(2, '0');
    this.show(`
      <div class="sc-panel sc-result ${r.victory ? 'win' : 'lose'}">
        <p class="tac-kicker">전술 교본 · 제${ch.num}장 ${esc(ch.title)}</p>
        <h1>${r.victory ? '승리!' : '패배'}</h1>
        ${r.victory ? `<div class="sc-stars">${stars(r.stars)}</div>` : `<p class="tac-hint-line">💡 ${withCmdIcons(esc(ch.loseHint))}</p>`}
        <div class="sc-budget">
          <span>아군 손실 <b>${Math.round(r.loss * 100)}%</b></span>
          <span>무찌른 적 <b>${r.enemyDown}</b>/${r.enemyTotal}부대</span>
          <span>전투 시간 <b>${mm}:${ss}</b></span>
        </div>
        ${r.victory ? `<p class="sc-sub">핵심: ${esc(ch.lesson)}${r.stars < 3 ? ' · 손실 30% 미만이면 ★★★' : ''}</p>` : ''}
        <div class="sc-actions">
          <button class="sc-btn" data-a="menu">메인 메뉴</button>
          <button class="sc-btn" data-a="list">전술 교본 목록</button>
          <button class="sc-btn ${r.victory && h.next ? '' : 'primary'}" data-a="retry">다시하기</button>
          ${r.victory && h.next && next ? `<button class="sc-btn primary" data-a="next">다음: 제${next.num}장 ${esc(next.title)} →</button>` : ''}
        </div>
      </div>`);
    this.on('[data-a=menu]', h.menu);
    this.on('[data-a=list]', h.list);
    this.on('[data-a=retry]', h.retry);
    if (h.next) this.on('[data-a=next]', h.next);
  }

  /** 튜토리얼 챕터 목록 (완료 표시) */
  tutorialMenu(chapters: ChapterDef[], done: number[], h: { start: (id: number) => void; back: () => void }) {
    const firstTodo = chapters.find((c) => !done.includes(c.id))?.id ?? chapters[0].id;
    this.show(`
      <div class="sc-panel sc-tut">
        <h2>튜토리얼</h2>
        <p class="sc-sub">순서대로 따라 하면 기본 전투를 익힐 수 있어요</p>
        <div class="sc-col">${chapters
          .map(
            (c) => `<button class="sc-btn ${c.id === firstTodo ? 'primary' : ''}" data-ch="${c.id}">
              <span class="tut-ck">${done.includes(c.id) ? '✔' : c.id}</span> ${c.id}. ${esc(c.title)} <small>${esc(c.desc)} · ${c.steps.length}단계${done.includes(c.id) ? ' · 완료' : ''}</small></button>`,
          )
          .join('')}</div>
        <div class="sc-actions"><button class="sc-btn" data-a="back">뒤로</button></div>
      </div>`);
    this.on('[data-ch]', (el) => h.start(Number(el.dataset.ch)));
    this.on('[data-a=back]', h.back);
  }

  /** 챕터 완료 */
  tutorialDone(ch: ChapterDef, next: ChapterDef | null, h: { next?: () => void; campaign?: () => void; list: () => void; menu: () => void }) {
    this.show(`
      <div class="sc-panel sc-result win">
        <h1>${next ? `챕터 ${ch.id} 완료!` : '훈련 완료!'}</h1>
        <p class="sc-sub">${esc(ch.doneText)}</p>
        <div class="sc-actions">
          <button class="sc-btn" data-a="menu">메인 메뉴</button>
          ${next ? '<button class="sc-btn" data-a="list">튜토리얼 목록</button>' : ''}
          ${next ? `<button class="sc-btn primary" data-a="next">다음: ${esc(next.title)} →</button>` : '<button class="sc-btn primary" data-a="campaign">캠페인 시작</button>'}
        </div>
      </div>`);
    this.on('[data-a=menu]', h.menu);
    this.on('[data-a=list]', h.list);
    if (h.next) this.on('[data-a=next]', h.next);
    if (h.campaign) this.on('[data-a=campaign]', h.campaign);
  }

  stageIntro(stage: StageDef, h: { next: () => void; back: () => void }) {
    const total = stage.enemies.reduce((a, e) => a + (e.size ?? UNIT_TYPES[e.type].unitSize), 0);
    this.show(`
      <div class="sc-panel">
        <h2>${esc(stage.title)}</h2>
        <p class="sc-sub">${esc(stage.subtitle)}</p>
        <div class="sc-story">${stage.story.map((l) => `<p>${withCmdIcons(esc(l))}</p>`).join('')}</div>
        <h3>적 병력 <small>${stage.enemies.length}부대 · ${total}명</small></h3>
        <div class="sc-enemy">${[...stage.enemies]
          .sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type))
          .map((e) => `<span class="sc-chip red">${unitIcon(e.type, 20)} ${UNIT_TYPES[e.type].name} <b>${e.size ?? UNIT_TYPES[e.type].unitSize}명</b></span>`)
          .join('')}</div>
        <h3>승리 조건</h3>
        <ul class="sc-rules">
          <li>적 부대를 모두 섬멸하면 <b>승리</b> · 아군이 전멸하면 <b>패배</b></li>
          <li>별점: 승리 ★ · 아군 50% 이상 생존 ★★ · 75% 이상 ★★★</li>
          <li>승리 보상: 금화 <b class="gold">${stage.reward}</b></li>
        </ul>
        <div class="sc-actions">
          <button class="sc-btn" data-a="back">뒤로</button>
          <button class="sc-btn primary" data-a="next">모병하기 (금화 ${stage.budget})</button>
        </div>
      </div>`);
    this.on('[data-a=back]', h.back);
    this.on('[data-a=next]', h.next);
  }

  recruit(stage: StageDef, initial: ArmyEntry[], h: { done: (army: ArmyEntry[]) => void; back: () => void }) {
    const army = initial.map((a) => ({ ...a }));
    /** 인원을 고치는 중인 부대 (내 군대 목록 번호) */
    let sel = army.length ? army.length - 1 : -1;
    const spent = () => army.reduce((a, u) => a + unitCost(UNIT_TYPES[u.type], u.size), 0);
    /** 이 부대를 n명으로 바꿨을 때 남는 금화 */
    const leftIf = (k: number, n: number) => stage.budget - spent() + unitCost(UNIT_TYPES[army[k].type], army[k].size) - unitCost(UNIT_TYPES[army[k].type], n);
    /** 금화 안에서 늘릴 수 있는 최대 인원 */
    const maxAfford = (k: number) => {
      const t = UNIT_TYPES[army[k].type];
      let n = t.maxSize;
      while (n > army[k].size && leftIf(k, n) < 0) n--;
      return n;
    };
    const enemyTotal = stage.enemies.reduce((a, e) => a + (e.size ?? UNIT_TYPES[e.type].unitSize), 0);

    // 슬라이더를 끄는 동안엔 화면 전체를 다시 그리지 않고 숫자만 갱신
    const refresh = () => {
      const left = stage.budget - spent();
      const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s);
      q('.sc-left')!.textContent = String(left);
      q('.sc-men')!.textContent = String(army.reduce((a, u) => a + u.size, 0));
      if (sel < 0) return;
      const u = army[sel];
      const t = UNIT_TYPES[u.type];
      const top = maxAfford(sel);
      q('.sc-ed-n')!.textContent = String(u.size);
      q('.sc-ed-cost')!.textContent = String(unitCost(t, u.size));
      q(`[data-i="${sel}"] .sc-u-n`)!.textContent = `${u.size}명`;
      q(`[data-i="${sel}"] .gold`)!.textContent = String(unitCost(t, u.size));
      q<HTMLInputElement>('.sc-ed-range')!.style.setProperty('--afford', `${((top - t.minSize) / Math.max(1, t.maxSize - t.minSize)) * 100}%`);
      this.root.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
        const d = Number(b.dataset.step);
        b.disabled = d < 0 ? u.size <= t.minSize : u.size >= top;
      });
      q('.sc-ed-note')!.textContent = u.size >= t.maxSize ? `최대 ${t.maxSize}명` : u.size >= top ? '금화가 모자라 더 늘릴 수 없음' : `${t.minSize}~${t.maxSize}명`;
    };
    const setSize = (n: number) => {
      if (sel < 0) return;
      const t = UNIT_TYPES[army[sel].type];
      army[sel].size = Math.max(t.minSize, Math.min(maxAfford(sel), Math.round(n)));
      refresh();
    };

    /** 부대를 고르거나 추가하면 인원 조절 칸이 보이게 스크롤 (모바일) */
    let focusEd = false;
    const render = () => {
      const scroll = this.root.scrollTop;
      const left = stage.budget - spent();
      const full = army.length >= stage.maxUnits;
      const u = sel >= 0 ? army[sel] : null;
      const ut = u ? UNIT_TYPES[u.type] : null;
      this.show(`
        <div class="sc-panel sc-recruit">
          <h2>모병 <small>${esc(stage.title)}</small></h2>
          <div class="sc-budget">
            <span>남은 금화 <b class="gold sc-left">${left}</b> / ${stage.budget}</span>
            <span>부대 <b>${army.length}</b> / ${stage.maxUnits}</span>
            <span>병력 <b class="sc-men">${army.reduce((a, x) => a + x.size, 0)}</b>명</span>
          </div>
          <div class="sc-cards">${TYPE_ORDER.map((t) => {
            const c = UNIT_TYPES[t];
            // 기본 인원이 안 되면 살 수 있는 만큼 (최소 인원 이상)
            const can = !full && unitCost(c, c.minSize) <= left;
            return `<button class="sc-card" data-add="${t}" ${can ? '' : 'disabled'}>
              <div class="sc-card-h">${unitIcon(t, 30)}<b>${c.name}</b><span class="gold">${unitCost(c, c.unitSize)}</span></div>
              <div class="sc-stats">
                <span>체력 ${c.hp}</span><span>공격 ${c.attack}</span><span>방어 ${c.defense}</span><span>속도 ${c.walkSpeed}</span>
              </div>
              <p>${DESC[t]}</p>
              <em>+ 부대 추가 (기본 ${c.unitSize}명 · ${c.minSize}~${c.maxSize}명)</em>
            </button>`;
          }).join('')}</div>
          <h3>내 군대 <small>부대를 눌러 인원 조절 · ✕ 해산(금화 환불)</small></h3>
          <div class="sc-army">${
            army.length
              ? army
                  .map(
                    (a, i) => `<div class="sc-unit ${i === sel ? 'sel' : ''}" data-i="${i}" role="button">
                      ${unitIcon(a.type, 22)}<span class="sc-u-t"><b>${UNIT_TYPES[a.type].name}</b><span class="sc-u-n">${a.size}명</span></span>
                      <span class="gold">${unitCost(UNIT_TYPES[a.type], a.size)}</span>
                      <button class="sc-u-rm" data-rm="${i}" title="해산">✕</button></div>`,
                  )
                  .join('')
              : '<span class="sc-empty">아직 모집한 부대가 없습니다</span>'
          }</div>
          ${
            u && ut
              ? `<div class="sc-editor">
              <div class="sc-ed-h">${unitIcon(u.type, 24)} <b>${ut.name} 부대</b> <span class="sc-ed-big"><b class="sc-ed-n">${u.size}</b>명</span>
                <span class="sc-ed-c">비용 <b class="gold sc-ed-cost">${unitCost(ut, u.size)}</b> <small>(1명 ${(ut.cost / ut.unitSize).toFixed(1)} + 고정 ${CONFIG.recruit.fixedCost})</small></span></div>
              <div class="sc-ed-row">
                <button class="sc-step" data-step="-5">-5</button><button class="sc-step" data-step="-1">-1</button>
                <input class="sc-ed-range" type="range" min="${ut.minSize}" max="${ut.maxSize}" step="1" value="${u.size}">
                <button class="sc-step" data-step="1">+1</button><button class="sc-step" data-step="5">+5</button>
              </div>
              <div class="sc-ed-note"></div>
            </div>`
              : ''
          }
          <h3>적 군대 <small>${stage.enemies.length}부대 · ${enemyTotal}명</small></h3>
          <div class="sc-enemy">${[...stage.enemies]
            .sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type))
            .map((e) => `<span class="sc-chip red">${unitIcon(e.type, 18)} ${UNIT_TYPES[e.type].name} <b>${e.size ?? UNIT_TYPES[e.type].unitSize}명</b></span>`)
            .join('')}</div>
          <div class="sc-actions">
            <button class="sc-btn" data-a="back">뒤로</button>
            <button class="sc-btn" data-a="clear" ${army.length ? '' : 'disabled'}>모두 해산</button>
            <button class="sc-btn primary" data-a="done" ${army.length ? '' : 'disabled'}>배치하러 가기 →</button>
          </div>
        </div>`);
      this.on('[data-add]', (el) => {
        const t = UNIT_TYPES[el.dataset.add as UnitTypeId];
        let n = t.unitSize;
        while (n > t.minSize && unitCost(t, n) > stage.budget - spent()) n--;
        army.push({ type: t.id, size: n });
        sel = army.length - 1;
        focusEd = true;
        render();
      });
      this.root.querySelectorAll<HTMLElement>('[data-rm]').forEach((el) =>
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const k = Number(el.dataset.rm);
          army.splice(k, 1);
          sel = sel === k ? army.length - 1 : sel > k ? sel - 1 : sel;
          render();
        }),
      );
      this.on('.sc-unit', (el) => {
        sel = Number(el.dataset.i);
        focusEd = true;
        render();
      });
      this.on('[data-step]', (el) => setSize(army[sel].size + Number(el.dataset.step)));
      const range = this.root.querySelector<HTMLInputElement>('.sc-ed-range');
      range?.addEventListener('input', () => {
        setSize(Number(range.value));
        range.value = String(army[sel].size); // 금화가 모자라면 손잡이가 넘어가지 않게
      });
      this.on('[data-a=clear]', () => {
        army.length = 0;
        sel = -1;
        render();
      });
      this.on('[data-a=back]', h.back);
      this.on('[data-a=done]', () => h.done(army));
      if (sel >= 0) refresh();
      this.root.scrollTop = scroll;
      if (focusEd) this.root.querySelector('.sc-editor')?.scrollIntoView({ block: 'nearest' });
      focusEd = false;
    };
    render();
  }

  results(r: BattleResult, h: { retry: () => void; menu: () => void; recruit?: () => void }) {
    const row = (u: UnitResult) => `<tr>
      <td>${unitIcon(u.type, 16)} ${UNIT_TYPES[u.type].name}</td>
      <td><span class="sc-bar"><i style="width:${(u.alive / u.size) * 100}%"></i></span> ${u.alive}/${u.size}${u.status ? ` <em class="sc-status">${u.status}</em>` : ''}</td>
      <td>${u.kills}</td></tr>`;
    const sum = (l: UnitResult[]) => ({
      alive: l.reduce((a, u) => a + u.alive, 0),
      size: l.reduce((a, u) => a + u.size, 0),
      kills: l.reduce((a, u) => a + u.kills, 0),
    });
    const a = sum(r.mine);
    const b = sum(r.theirs);
    const mm = Math.floor(r.time / 60);
    const ss = String(Math.floor(r.time % 60)).padStart(2, '0');
    this.show(`
      <div class="sc-panel sc-result ${r.victory ? 'win' : 'lose'}">
        <h1>${r.victory ? '승리!' : '패배'}</h1>
        ${r.victory ? `<div class="sc-stars">${stars(r.stars)}</div>` : '<p class="sc-sub">병력을 다시 모아 재도전하세요</p>'}
        <div class="sc-budget">
          <span>전투 시간 <b>${mm}:${ss}</b></span>
          <span>아군 생존 <b>${a.alive}</b>/${a.size}</span>
          <span>적 처치 <b>${b.size - b.alive}</b>/${b.size}</span>
          ${r.reward ? `<span>보상 <b class="gold">+${r.reward}</b></span>` : ''}
        </div>
        <div class="sc-tables">
          <table><caption class="blue">아군</caption><tr><th>부대</th><th>생존</th><th>처치</th></tr>${r.mine.map(row).join('')}</table>
          <table><caption class="red">적군</caption><tr><th>부대</th><th>생존</th><th>처치</th></tr>${r.theirs.map(row).join('')}</table>
        </div>
        <div class="sc-actions">
          <button class="sc-btn" data-a="menu">메인 메뉴</button>
          ${h.recruit ? '<button class="sc-btn" data-a="recruit">다시 모병</button>' : ''}
          <button class="sc-btn primary" data-a="retry">${r.victory ? '다시 하기' : '같은 병력으로 재도전'}</button>
        </div>
      </div>`);
    this.on('[data-a=menu]', h.menu);
    this.on('[data-a=retry]', h.retry);
    if (h.recruit) this.on('[data-a=recruit]', h.recruit);
  }

  // --- 상단 막대 (배치 / 전투) ---

  deployBar(touch: boolean, h: { start: () => void; auto: () => void }) {
    this.bar.className = 'deploy show';
    this.bar.innerHTML = `
      <div class="pb-text"><b>배치 단계</b> ${
        touch
          ? '부대 탭 → 대기 → 파란 구역에 드래그'
          : '부대 선택 → 파란 구역에 우클릭 / 우클릭 드래그'
      }</div>
      <div class="pb-btns"><button class="sc-btn" data-a="auto">자동 배치</button>
      <button class="sc-btn primary" data-a="start">전투 시작 ⚔</button></div>`;
    this.bar.querySelector('[data-a=start]')!.addEventListener('click', h.start);
    this.bar.querySelector('[data-a=auto]')!.addEventListener('click', h.auto);
  }

  scenarioBar(title: string, h: { charge: () => void; reset: () => void; menu: () => void }) {
    this.bar.className = 'deploy show';
    this.bar.innerHTML = `
      <div class="pb-text"><b>${esc(title)}</b> 돌격! 또는 적 부대 우클릭<div class="pb-loss"></div></div>
      <div class="pb-btns"><button class="sc-btn primary" data-a="charge">돌격!</button>
      <button class="sc-btn" data-a="reset">다시</button>
      <button class="sc-btn" data-a="menu">메뉴</button></div>`;
    this.bar.querySelector('[data-a=charge]')!.addEventListener('click', h.charge);
    this.bar.querySelector('[data-a=reset]')!.addEventListener('click', h.reset);
    this.bar.querySelector('[data-a=menu]')!.addEventListener('click', h.menu);
  }

  /** 테스트 화면: 양측 손실 (이름 손실/시작 병력) */
  updateScenarioLoss(names: { blue: string; red: string }, blue: number, red: number, blue0: number, red0: number, time: number, extra = '') {
    const el = this.bar.querySelector<HTMLElement>('.pb-loss');
    if (!el) return;
    const n = (s: string) => (s ? ` ${s}` : '');
    const txt = `손실 — 아군${n(names.blue)} ${blue0 - blue}/${blue0} · 적${n(names.red)} ${red0 - red}/${red0} · ${time.toFixed(0)}초${extra}`;
    if (el.textContent !== txt) el.textContent = txt;
  }

  battleBar() {
    this.bar.className = 'battle show';
    this.bar.innerHTML = `
      <span class="pb-side blue"><b class="pb-n">0</b></span>
      <span class="pb-meter"><i class="pb-blue"></i><i class="pb-red"></i></span>
      <span class="pb-side red"><b class="pb-n">0</b></span>
      <span class="pb-time">0:00</span>`;
  }

  updateBattleBar(blue: number, red: number, blue0: number, red0: number, time: number) {
    if (!this.bar.classList.contains('battle')) return;
    const n = this.bar.querySelectorAll<HTMLElement>('.pb-n');
    n[0].textContent = String(blue);
    n[1].textContent = String(red);
    const tot = Math.max(1, blue + red);
    this.bar.querySelector<HTMLElement>('.pb-blue')!.style.width = `${(blue / tot) * 100}%`;
    this.bar.querySelector<HTMLElement>('.pb-red')!.style.width = `${(red / tot) * 100}%`;
    this.bar.title = `아군 ${blue}/${blue0} · 적 ${red}/${red0}`;
    const t = Math.floor(time);
    this.bar.querySelector<HTMLElement>('.pb-time')!.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  }

  hideBar() {
    this.bar.className = '';
    this.bar.innerHTML = '';
  }
}

const STAGE_TITLE = (s: StageDef) => s.title;
