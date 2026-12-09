/**
 * 테크트리 화면: 양피지 지도, 5개 페이지 (내정 · 보병 · 창병 · 기병 · 궁병).
 *   - 그림 (TechArt.ts, 같은 펜·같은 종이): 문장 방패 = 병과(페이지 중심) · 밀랍 인장 = 일반 능력 4개(상하좌우)
 *     · 봉인된 명령서 = 특수 능력 4개(대각선)·내정 빈 자리. 단계는 탈리 눈금, 비용은 장부식 숫자
 *   - 선은 data 의 connections 에 적힌 것만
 *   - 숨겨진 노드(hidden): 해금 전엔 아예 그리지 않음. revealedBy 노드를 마스터하는 순간
 *     파편이 터지고 → 선이 잉크로 그려지듯 뻗고 → 선 끝에 노드가 튀어나옴. 초기화하면 거꾸로 사라짐
 *   - 단계 강화: 눌렸다 튀는 노드 + 새 눈금 획 / 마스터: 금색 밀랍 + 금색 파편 · 충격파 · 흔들림
 *   - 양옆 큰 화살표(<, >) 또는 지도 가장자리에서 시작한 좌우 스와이프로 페이지 전환
 *   - 드래그로 이동, 휠·핀치로 확대/축소
 *   - 노드를 누르면 옆에 툴팁: 이름 · 현재 → 다음 효과 · 비용 · [강화](길게 누르기)
 *   - 중심 노드 툴팁에 그 페이지 [무료 초기화]
 * 페이지·노드·연결선·좌표는 data/techtree.json (TechTree.ts).
 */
import { UNIT_TYPES, UnitTypeId } from '../core/config';
import { STAT_LABELS, StatKey } from '../tech/StatModifier';
import {
  groupLevelsOn,
  groupNodes,
  groupRefund,
  levelOf,
  levelable,
  resetGroup,
  loadTech,
  nodeVisible,
  maxLevel,
  pageRefund,
  nextCost,
  nodeState,
  NodeState,
  pageConnections,
  pageRoot,
  resetLosses,
  requiresText,
  resetPage,
  START_PAGE,
  TECH,
  TECH_NODES,
  TECH_PAGES,
  TechLevels,
  TechNode,
  upgradeNode,
} from '../tech/TechTree';
import { campaignUnlocked, goldNow, UNLOCK_HINT } from '../campaign/Campaign';
import { unitIcon } from './Icons';
import type { Screens } from './Screens';
import { TechParticles } from './TechFx';
import { applyTechtreeStyle, TECHTREE_STYLE } from '../config/techtreeStyle';
import { mountPaper, paperLayerHtml } from './TechPaper';
import { costHtml, orderSvg, sealSvg, SealIcon, shieldSvg, ShieldKind, tallySvg } from './TechArt';

/** 장부 머리글의 동전 (잉크 선화 + 바랜 금색) */
const LEDGER_COIN =
  '<svg class="tm-coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="var(--tt-gold)" stroke="var(--tt-ink)" stroke-width="1.3"/><circle cx="12" cy="12" r="6.1" fill="none" stroke="var(--tt-ink)" stroke-width="0.9"/><path d="M12 8.2v7.6M9.6 10.3h4.8" stroke="var(--tt-ink)" stroke-width="1" fill="none"/></svg>';
/** 잉크로 그린 화살표 (살짝 휜 축 + 촉) — 오른쪽 방향, 왼쪽은 뒤집어 씀 */
const INK_ARROW =
  '<svg class="tm-ink-arrow" viewBox="0 0 48 32" aria-hidden="true"><path d="M5 17.2c8.5-1.6 19.8-2.6 34.6-1.1" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M30.5 7.6c3.2 3.4 6.6 6.4 10.4 8.6-3.6 2.4-7 5.4-9.8 8.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M7.4 14.6l-2.6 2.6 2.8 2.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
import { CONFIG } from '../core/config';
import { sfx } from '../audio/Sound';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------------------------------------------------------------------------
// 아이콘 (직접 그린 SVG, 24×24, currentColor)
// ---------------------------------------------------------------------------

const ICON_PATHS: Record<string, string> = {
  // 검: 칼날 · 코등이 · 손잡이 · 폼멜
  sword:
    '<path d="M12 2.2l2.3 2.4V14.6h-4.6V4.6z" fill="currentColor"/><path d="M6.5 14.6h11v2.2h-11z" fill="currentColor"/><path d="M10.9 16.8h2.2v3.3h-2.2z" fill="currentColor" opacity=".85"/><circle cx="12" cy="21.2" r="1.5" fill="currentColor"/>',
  // 방패 + 가운데 십자 띠
  shield:
    '<path d="M12 2.3l8.2 2.9v6.3c0 5.1-3.5 8.8-8.2 10.2-4.7-1.4-8.2-5.1-8.2-10.2V5.2z" fill="currentColor"/><path d="M12 5.2v14.6M6.4 10.6h11.2" stroke="var(--ic-cut, #0008)" stroke-width="1.7" fill="none"/>',
  heart: '<path d="M12 20.6s-8.2-4.9-8.2-10.8C3.8 6.8 6 4.8 8.5 4.8c1.5 0 2.8.8 3.5 2.1.7-1.3 2-2.1 3.5-2.1 2.5 0 4.7 2 4.7 5 0 5.9-8.2 10.8-8.2 10.8z" fill="currentColor"/>',
  bolt: '<path d="M13.6 1.8L4.8 13.6h5.7l-1.1 8.6 9.8-12.6h-5.8z" fill="currentColor"/>',
  // 왕관
  crown:
    '<path d="M3 8.2l4.6 3.6L12 4.6l4.4 7.2L21 8.2l-1.9 10H4.9z" fill="currentColor"/><path d="M4.9 19.6h14.2v2H4.9z" fill="currentColor"/><circle cx="3" cy="7.4" r="1.4" fill="currentColor"/><circle cx="12" cy="3.6" r="1.4" fill="currentColor"/><circle cx="21" cy="7.4" r="1.4" fill="currentColor"/>',
  // 성 (내정)
  castle:
    '<path d="M3 21V9h2.5v2h2V9H10v2h4V9h2.5v2h2V9H21v12h-7v-4.2a2 2 0 0 0-4 0V21z" fill="currentColor"/><path d="M11 2.5h4.5l-1.2 1.4 1.2 1.4H12V9h-1z" fill="currentColor"/>',
  // 금화 (골드 수입)
  coin: '<circle cx="12" cy="12" r="8.6" fill="currentColor"/><circle cx="12" cy="12" r="5.6" fill="none" stroke="var(--ic-cut, #0008)" stroke-width="1.6"/><path d="M12 8.6v6.8" stroke="var(--ic-cut, #0008)" stroke-width="1.8"/>',
  // 보충 (둥근 화살표 + 더하기)
  refill:
    '<path d="M19.2 12a7.2 7.2 0 1 1-2.1-5.1" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M19.8 3.2v5.2h-5.2z" fill="currentColor"/><path d="M12 8.6v6.8M8.6 12h6.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  // 깃발 (출전 슬롯)
  flag: '<path d="M5 2.5h2v19H5z" fill="currentColor"/><path d="M7 3.5h11.5l-2.6 4 2.6 4H7z" fill="currentColor"/>',
  // 특수 스탯 자리 (반짝이 별)
  special: '<path d="M12 2.5l2.2 6.6 6.8.2-5.4 4.1 1.9 6.6L12 16.1 6.5 20l1.9-6.6L3 9.3l6.8-.2z" fill="currentColor"/>',
  // 빈 자리 (교차 해금 예정)
  slot: '<path d="M9.2 9.3a2.9 2.9 0 1 1 3.9 2.7c-.7.3-1.1.9-1.1 1.6v.9M12 17.4v.4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
};

export function techIcon(name: string, size = 22) {
  if (name.startsWith('unit:')) return unitIcon(name.slice(5) as UnitTypeId, size);
  return `<svg class="tt-ic" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${ICON_PATHS[name] ?? ''}</svg>`;
}
/** 노드 아이콘 이름 (파생 병과 자리는 그 페이지 병과 아이콘) */
const iconOf = (n: TechNode) => (n.icon === 'derived' ? (TECH_PAGES.get(n.page)?.icon ?? 'slot') : n.icon);
/** 골드 아이콘 (금화 한 닢) */
export const GOLD_ICON =
  '<svg class="tt-gold" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="#c9a24a" stroke="#6e5420" stroke-width="1.5"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#6e5420" stroke-width="1.2"/></svg>';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** 효과 문구: { attack: 0.08 } → '공격력 +8%' */
export function effectText(e: Partial<Record<StatKey, number>>, mul = 1): string {
  const parts = (Object.entries(e) as [StatKey, number][])
    .filter(([, v]) => Math.abs(v * mul) > 1e-9)
    .map(([k, v]) => `${STAT_LABELS[k]} ${v > 0 ? '+' : ''}${Math.round(v * mul * 1000) / 10}%`);
  return parts.length ? parts.join(' · ') : '없음';
}

/** 노드 반지름 (지도 px) */
const RADIUS: Record<TechNode['kind'], number> = { root: 50, unit: 38, stat: 28, special: 30, slot: 24 };
/** 연결선이 노드 중심에서 떨어져 끝나는 거리 (그림 가장자리 + 여백) */
const LINE_GAP: Record<TechNode['kind'], number> = { root: 52, unit: 40, stat: 34, special: 32, slot: 30 };
const f1 = (v: number) => v.toFixed(1);

// ---------------------------------------------------------------------------

/** 테크트리 화면이 읽고 쓰는 곳 — 실제 저장(기본) 또는 테스트 메뉴의 시연용 */
export interface TechSource {
  pages: string[];
  levels(): TechLevels;
  gold(): number;
  /** 한 단계 올리기 (실패하면 이유) */
  upgrade(id: string): string | null;
  /** 페이지 초기화 → 돌려준 골드 */
  reset(page: string): number;
  /** 페이지 초기화 때 돌려받을 골드 */
  refund(page: string): number;
  /** 잠긴 페이지 안내 (열렸으면 null) */
  lock(page: string): string | null;
  /** 등장 연출을 이미 보여 준 숨겨진 노드 (다시 열 때 또 튀어나오지 않게) */
  shown: Set<string>;
  saveShown(): void;
  /** 마지막으로 본 페이지 기억 여부 */
  remember?: boolean;
  /** 페이지 초기화 경고 (다시 잠기는 병과·되돌아가는 부대) */
  resetWarn?(page: string): string;
  /** 파생 병과 묶음만 초기화 → 돌려준 골드 (없으면 버튼 없음) */
  resetGroup?(unitId: string): number;
  groupRefund?(unitId: string): number;
}

const PAGES = TECH.pages.map((p) => p.id);
const SHOWN_KEY = 'jollaman.techshown.v1';
try {
  localStorage.removeItem('jollaman.techfog.v1'); // 예전 안개 저장 (안개 삭제됨)
} catch {
  /* 무시 */
}
/** 실제 저장을 쓰는 기본 소스 */
function realSource(): TechSource {
  let shown: string[] = [];
  try {
    shown = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? '[]') ?? [];
  } catch {
    /* 무시 */
  }
  const src: TechSource = {
    pages: PAGES,
    levels: () => loadTech().levels,
    gold: goldNow,
    upgrade: upgradeNode,
    reset: resetPage,
    refund: (p) => pageRefund(loadTech(), p),
    lock: pageLock,
    shown: new Set(shown),
    saveShown: () => {
      try {
        localStorage.setItem(SHOWN_KEY, JSON.stringify([...src.shown]));
      } catch {
        /* 무시 */
      }
    },
    remember: true,
    resetGroup,
    groupRefund: (u) => groupRefund(loadTech(), u),
    resetWarn: (p) =>
      resetLosses(p)
        .map((x) => `${x.label}이(가) 다시 잠깁니다${x.squads ? ` — 보유 중인 ${x.label} ${x.squads}부대는 일반 ${UNIT_TYPES[UNIT_TYPES[x.type].cls as UnitTypeId].name}으로 되돌아갑니다` : ''}.`)
        .join(' '),
  };
  return src;
}

/** 캠페인에서 아직 해금하지 않은 병과의 페이지 → 안내 문구 (해금됐으면 null) */
function pageLock(id: string): string | null {
  const types = TECH_PAGES.get(id)?.unitTypes;
  if (!types?.length) return null;
  const open = campaignUnlocked();
  if (types.some((t) => open.includes(t))) return null;
  return UNLOCK_HINT[types[0]] ?? '캠페인 진행 시 해금';
}
let lastPage = START_PAGE;

export function techScreen(sc: Screens, h: { back: () => void; backLabel?: string; recruit?: () => void; source?: TechSource }) {
  const src = h.source ?? realSource();
  const PAGES = src.pages;
  let page = !src.remember ? PAGES[0] : PAGES.includes(lastPage) ? lastPage : START_PAGE;
  sc.show(`
    <div class="tm">
      ${paperLayerHtml()}
      <div class="tm-view"><div class="tm-world"></div></div>
      <canvas class="tm-fx"></canvas>
      <div class="tm-top">
        <span class="tm-have">${LEDGER_COIN}<b></b></span>
        <i class="tm-rule" aria-hidden="true"></i>
        <b class="tm-page-name"></b>
        <span class="tm-dots-page">${PAGES.map((id) => `<i data-dot="${id}" title="${esc(TECH_PAGES.get(id)!.label)}"></i>`).join('')}</span>
      </div>
      <button class="tm-arrow left" data-a="prev" aria-label="이전 페이지">${INK_ARROW}<span></span></button>
      <button class="tm-arrow right" data-a="next" aria-label="다음 페이지">${INK_ARROW}<span></span></button>
      <div class="tm-lockpage" hidden></div>
      <div class="tm-tip" hidden></div>
      <div class="tm-bottom">${h.recruit ? '<button class="tm-stamp" data-a="recruit">모병</button>' : ''}<button class="tm-stamp" data-a="back">${esc(h.backLabel ?? '돌아가기')}</button></div>
    </div>`);
  const root = sc.root.querySelector<HTMLElement>('.tm')!;
  applyTechtreeStyle(root);
  mountPaper(root.querySelector<HTMLElement>('.tt-paper')!);
  const viewEl = root.querySelector<HTMLElement>('.tm-view')!;
  const world = root.querySelector<HTMLElement>('.tm-world')!;
  const tipEl = root.querySelector<HTMLElement>('.tm-tip')!;
  const haveEl = root.querySelector<HTMLElement>('.tm-have b')!;
  // 연출: 마스터 파편 (화면 좌표 캔버스)
  const fx = new TechParticles();
  root.querySelector('.tm-fx')!.replaceWith(fx.el);
  /** 초기화로 사라지는 중인 숨겨진 노드 (애니메이션 동안만 그림) */
  const leaving = new Set<string>();
  const shownNow = (L: TechLevels, n: TechNode) => nodeVisible(L, n) || leaving.has(n.id);
  root.querySelector('[data-a=back]')!.addEventListener('click', h.back);
  if (h.recruit) root.querySelector('[data-a=recruit]')!.addEventListener('click', h.recruit);

  // --- 카메라 (지도 좌표 → 화면: x * z + vx) ---
  const view = { x: 0, y: 0, z: 1 };
  const size = () => ({ w: viewEl.clientWidth || window.innerWidth, h: viewEl.clientHeight || window.innerHeight });
  /** 페이지 전체가 들어오는 배율 */
  /** 머리글 아래 ~ 아래 버튼 위 (지도가 들어갈 세로 구간, 화면 좌표) */
  const band = () => {
    const { h: hh } = size();
    const top = root.querySelector<HTMLElement>('.tm-top')?.getBoundingClientRect().bottom ?? 90;
    const bot = root.querySelector<HTMLElement>('.tm-bottom')?.getBoundingClientRect().top ?? hh - 60;
    const vr = viewEl.getBoundingClientRect();
    return { y0: top - vr.top + 6, y1: Math.min(hh, bot - vr.top - 6) };
  };
  const fitZoom = () => {
    const { w } = size();
    const b = band();
    const L0 = src.levels();
    const nodes = TECH_PAGES.get(page)!.nodes.filter((n) => nodeVisible(L0, n));
    const ex = Math.max(...nodes.map((n) => Math.abs(n.x))) * 2 + 150;
    const ey = Math.max(...nodes.map((n) => Math.abs(n.y))) * 2 + 170;
    return Math.max(0.4, Math.min(1.15, Math.min((w - 150) / ex, (b.y1 - b.y0 + 40) / ey)));
  };
  const centerOn = (x: number, y: number, z = view.z) => {
    const { w, h: hh } = size();
    view.z = z;
    view.x = w / 2 - x * z;
    // 머리글과 아래 버튼 사이 가운데로
    const b = band();
    view.y = (b.y0 + b.y1) / 2 - y * z;
    void hh;
  };
  const apply = () => {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    world.style.setProperty('--z', String(view.z));
    placeTip();
  };
  centerOn(0, 0, fitZoom());

  let picked: string | null = null;
  let confirmReset = false;

  // --- 그리기 ---
  const render = () => {
    const L = src.levels();
    const have = src.gold();
    haveEl.textContent = String(have);
    const pg = TECH_PAGES.get(page)!;
    root.querySelector('.tm-page-name')!.textContent = pg.label;
    root.querySelectorAll<HTMLElement>('[data-dot]').forEach((d) => {
      d.classList.toggle('on', d.dataset.dot === page);
      d.classList.toggle('lock', !!src.lock(d.dataset.dot!));
    });
    const lock = src.lock(page);
    const lockEl = root.querySelector<HTMLElement>('.tm-lockpage')!;
    lockEl.hidden = !lock;
    if (lock) lockEl.innerHTML = `<b>${esc(pg.label)} — 잠김</b><small>캠페인 「왕국의 칼」 ${esc(lock)}</small>`;
    world.classList.toggle('pg-locked', !!lock);
    root.classList.toggle('single', PAGES.length < 2);
    const i = PAGES.indexOf(page);
    root.querySelector('.tm-arrow.left span')!.textContent = TECH_PAGES.get(PAGES[(i + PAGES.length - 1) % PAGES.length])!.label;
    root.querySelector('.tm-arrow.right span')!.textContent = TECH_PAGES.get(PAGES[(i + 1) % PAGES.length])!.label;
    // 연결선: data 의 connections 에 적힌 것만, 두 끝이 모두 보일 때만.
    // 숨겨진 노드로 가는 선은 보이는 쪽에서 출발하도록 (잉크로 뻗는 방향)
    const lines = pageConnections(page)
      .filter(([na, nb]) => shownNow(L, na) && shownNow(L, nb))
      .map(([na, nb]) => {
        if (na.hidden && !nb.hidden) [na, nb] = [nb, na];
        const on = levelOf(L, na.id) >= 1 && levelOf(L, nb.id) >= 1;
        // 선은 그림 가장자리에서 조금 떨어져 끝남 (그림 위로 지나가지 않게)
        const dx = nb.x - na.x;
        const dy = nb.y - na.y;
        const d = Math.hypot(dx, dy) || 1;
        const ga = LINE_GAP[na.kind] / d;
        const gb = LINE_GAP[nb.kind] / d;
        return `<line x1="${f1(na.x + dx * ga)}" y1="${f1(na.y + dy * ga)}" x2="${f1(nb.x - dx * gb)}" y2="${f1(nb.y - dy * gb)}" data-to="${esc(nb.id)}" class="${on ? 'on' : ''}"/>`;
      })
      .join('');
    const nodes = pg.nodes
      .filter((n) => shownNow(L, n))
      .map((n) => nodeHtml(n, L, have, picked === n.id))
      .join('');
    world.innerHTML = `<svg class="tm-lines" width="1" height="1">${lines}</svg>${nodes}`;
    renderTip(L, have);
  };

  /** 숨겨진 노드로 이어지는 선 (보이는 쪽 → 숨겨진 노드) */
  const lineTo = (id: string) => world.querySelector<SVGLineElement>(`line[data-to="${CSS.escape(id)}"]`);
  const nodeEl = (id: string) => world.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);
  const lineLen = (l: SVGLineElement) => Math.hypot(l.x2.baseVal.value - l.x1.baseVal.value, l.y2.baseVal.value - l.y1.baseVal.value);

  /** 등장: 선이 잉크로 그려지듯 뻗고 → 선 끝에 노드가 튀어나옴 + 짧은 종소리 */
  const appear = (n: TechNode, delay: number, lineTime = CONFIG.techFx.lineTime, popTime = CONFIG.techFx.popTime, sound = true) => {
    const line = lineTo(n.id);
    let t = delay;
    if (line) {
      const len = lineLen(line);
      line.style.strokeDasharray = `${len}`;
      line.animate({ strokeDashoffset: [`${len}`, '0'] }, { duration: lineTime * 1000, delay: t, easing: 'ease-in-out', fill: 'backwards' }).onfinish = () => {
        line.style.strokeDasharray = '';
      };
      t += lineTime * 1000;
    }
    nodeEl(n.id)?.animate(
      { scale: ['0', '1.3', '0.92', '1'], opacity: ['0', '1', '1', '1'] },
      { duration: popTime * 1000, delay: t, easing: 'ease-out', fill: 'backwards' },
    );
    if (sound) setTimeout(() => sfx.ui('techtree_reveal'), t);
  };

  /** 초기화로 사라짐: 노드가 줄어들고 → 선이 거꾸로 거둬짐 → 다시 그림 */
  const vanish = (n: TechNode) => {
    const f = CONFIG.techFx;
    const el = nodeEl(n.id);
    const line = lineTo(n.id);
    const done = () => {
      leaving.delete(n.id);
      if (document.body.contains(root)) render();
    };
    const a = el?.animate({ scale: ['1', '1.12', '0'], opacity: ['1', '1', '0'] }, { duration: f.hideNodeTime * 1000, easing: 'ease-in', fill: 'forwards' });
    const retract = () => {
      if (!line) return done();
      const len = lineLen(line);
      line.style.strokeDasharray = `${len}`;
      line.animate({ strokeDashoffset: ['0', `${len}`] }, { duration: f.hideLineTime * 1000, easing: 'ease-in-out', fill: 'forwards' }).onfinish = done;
    };
    if (a) a.onfinish = retract;
    else retract();
  };

  /**
   * 숨겨진 노드 보임 상태 맞추기.
   * animate=false (페이지 열기): 조용히 기록만. true (강화·초기화 직후): 등장/사라짐 연출 대상을 돌려줌
   */
  const syncHidden = (animate: boolean) => {
    const L = src.levels();
    const show: TechNode[] = [];
    const hide: TechNode[] = [];
    for (const n of TECH_PAGES.get(page)!.nodes) {
      if (!n.hidden) continue;
      const vis = nodeVisible(L, n);
      if (vis && !src.shown.has(n.id)) {
        src.shown.add(n.id);
        show.push(n);
      } else if (!vis && src.shown.has(n.id)) {
        src.shown.delete(n.id);
        hide.push(n);
      }
    }
    if (show.length || hide.length) src.saveShown();
    if (!animate) return { show: [], hide: [] };
    for (const n of hide) leaving.add(n.id);
    if (picked && hide.some((n) => n.id === picked)) picked = null;
    return { show, hide };
  };

  /** 화면 아래 알림 (잠깐 떴다 사라짐) */
  const notify = (text: string, delay = 0) => {
    setTimeout(() => {
      if (!document.body.contains(root)) return;
      const el = document.createElement('div');
      el.className = 'tm-notice';
      el.textContent = text;
      root.appendChild(el);
      setTimeout(() => el.classList.add('out'), 2600);
      setTimeout(() => el.remove(), 3200);
    }, delay);
  };

  /** 단계가 바뀐 뒤: 다시 그리고 강화/마스터 효과 + 숨겨진 노드 등장/사라짐 */
  const afterChange = (id: string | null) => {
    const { show, hide } = syncHidden(true);
    render();
    const L = src.levels();
    const n = id ? TECH_NODES.get(id) : null;
    const el = n ? nodeEl(n.id) : null;
    let delay = 0;
    if (n && el) {
      const lv = levelOf(L, n.id);
      if (lv >= maxLevel(n)) {
        // 마스터: 튕김 · 파편 · 충격파 · 화면 살짝 흔들림 · 짧은 진동
        el.animate({ scale: ['1', '1.32', '0.93', '1.04', '1'] }, { duration: 560, easing: 'ease-out' });
        const r = RADIUS[n.kind] * view.z;
        fx.burst(view.x + n.x * view.z, view.y + n.y * view.z, r);
        viewEl.animate({ translate: ['0 0', '3px -2px', '-3px 2px', '2px 2px', '-1px -1px', '0 0'] }, { duration: 280, easing: 'linear' });
        navigator.vibrate?.(40);
        sfx.ui('techtree_master');
        delay = 160;
      } else {
        // 일반 강화: 눌렸다 튀어 오름 + 로마 숫자 반짝임
        el.animate({ scale: ['1', '0.86', '1.1', '1'] }, { duration: 340, easing: 'ease-out' });
        // 새로 그은 눈금 획: 잉크가 번지듯 진해짐
        el.querySelector('.tt-tally')?.animate({ scale: ['1.5', '1'], opacity: ['0.3', '1'] }, { duration: 520, easing: 'ease-out' });
        sfx.ui('techtree_upgrade');
      }
    }
    // 병과 노드가 먼저 (별 → 선 → 네모), 그 뒤 주변 묶음이 차례로 펼쳐짐
    const fx0 = CONFIG.techFx;
    const unitDone = delay + (fx0.lineTime + fx0.popTime) * 1000;
    const groupIdx = new Map<string, number>();
    for (const m of show) {
      if (m.group) {
        // 해금한 병과 네모 주위로 차례로 펼쳐짐 (네모가 같이 등장하는 중이면 그 뒤)
        const i = groupIdx.get(m.group) ?? 0;
        groupIdx.set(m.group, i + 1);
        const base = show.some((u) => u.id === m.group) ? unitDone : delay + 120;
        appear(m, base + i * fx0.groupStagger * 1000, fx0.groupLineTime, fx0.groupPopTime, false);
      } else appear(m, delay);
    }
    // 신규 병과 해금 알림 (화면 아래): 골드로 해금한 순간 + 종소리
    if (n && n.kind === 'unit' && n.unitType && levelOf(L, n.id) >= 1) {
      notify(`신규 병과 해금: ${n.label}`, delay);
      setTimeout(() => sfx.ui('techtree_reveal'), delay + 80);
    }
    hide.forEach(vanish);
    // 새로 나타난 노드가 화면 밖이면 페이지 전체가 들어오게 천천히 물러남
    if (show.length) {
      const { w, h: hh } = size();
      const out = show.some((m) => {
        const sx = view.x + m.x * view.z;
        const sy = view.y + m.y * view.z;
        const r = RADIUS[m.kind] * view.z + 40;
        return sx - r < 70 || sx + r > w - 70 || sy - r < 90 || sy + r > hh - 70;
      });
      const r0 = pageRoot(page);
      if (out) glide(r0?.x ?? 0, r0?.y ?? 0, Math.min(view.z, fitZoom()));
    }
  };

  // --- 툴팁 ---
  const renderTip = (L: TechLevels, have: number) => {
    const n = picked ? TECH_NODES.get(picked) : null;
    if (!n) {
      tipEl.hidden = true;
      return;
    }
    tipEl.hidden = false;
    const st = nodeState(L, n);
    const lv = levelOf(L, n.id);
    const max = maxLevel(n);
    const head = `<div class="tm-tip-h"><span class="tm-tip-ic k-${n.kind}">${techIcon(iconOf(n), 20)}</span><b>${esc(n.label)}</b>${
      levelable(n) && n.kind !== 'unit' ? `<span class="tm-lv">${lv ? ROMAN[lv] : '0'} / ${ROMAN[max]}</span>` : ''
    }<button class="tm-x" data-a="close" title="닫기">✕</button></div>`;
    let body = '';
    if (n.kind === 'root') {
      const pg = TECH_PAGES.get(n.page)!;
      const stats = pg.nodes.filter((x) => x.kind === 'stat' && !x.group);
      const pageSpent = src.refund(n.page);
      body = `<p>${esc(n.desc ?? '')}</p>`;
      if (stats.length) {
        body += `<div class="tm-sum">${stats
          .map((x) => {
            const l = levelOf(L, x.id);
            return `<span>${techIcon(x.icon, 14)} ${esc(TECH.stats[x.stat ?? '']?.label ?? x.label)} <b>${l ? ROMAN[l] : '-'}</b>${l ? ` <em>${esc(effectText(x.effects ?? {}, l))}</em>` : ''}</span>`;
          })
          .join('')}</div>
          ${
            confirmReset
              ? `<div class="tm-confirm"><p>이 페이지의 테크를 초기화하고 ${pageSpent}골드를 돌려받습니다. 해금 별이 풀리면 파생 병과와 노드 묶음도 함께 사라지고, 파생 병과 해금 비용·묶음에 쓴 골드도 모두 포함됩니다.</p>${(() => {
                  const w = src.resetWarn?.(n.page);
                  return w ? `<p class="tm-warn">⚠ ${esc(w)}</p>` : '';
                })()}<div class="sc-row"><button class="sc-btn" data-a="reset-no">취소</button><button class="sc-btn primary" data-a="reset">초기화</button></div></div>`
              : `<button class="sc-btn tm-reset" data-a="reset" ${levelsOn(L, n.page) ? '' : 'disabled'}>초기화 <small>${esc(pg.label)} 페이지 · ${pageSpent}골드 반환</small></button>`
          }`;
      } else body += `<p class="tm-dim">보유 골드 ${have}</p>`;
    } else if (n.kind === 'unit' && n.unitType && st === 'max') {
      body = `<p>${esc(n.desc ?? '')}</p><p class="tm-max">✔ 해금됨 — 모병·재훈련에서 고를 수 있습니다</p>`;
      // 파생 병과 전용 노드 묶음: 요약 + 묶음만 초기화
      const gs = groupNodes(n.id).filter((x) => x.kind === 'stat');
      if (gs.length) {
        const back = src.groupRefund?.(n.id) ?? 0;
        body += `<p class="tm-dim">${esc(n.label)}은(는) ${esc(TECH_PAGES.get(n.page)!.label)} 페이지 보너스를 받지 않고 주변 전용 노드만 받습니다.</p><div class="tm-sum">${gs
          .map((x) => {
            const l = levelOf(L, x.id);
            return `<span>${techIcon(x.icon, 14)} ${esc(TECH.stats[x.stat ?? '']?.label ?? x.label)} <b>${l ? ROMAN[l] : '-'}</b>${l ? ` <em>${esc(effectText(x.effects ?? {}, l))}</em>` : ''}</span>`;
          })
          .join('')}</div>`;
        if (src.resetGroup)
          body += confirmReset
            ? `<div class="tm-confirm"><p>${esc(n.label)} 전용 노드를 초기화하고 ${back}골드를 돌려받습니다. (병과 해금은 그대로)</p><div class="sc-row"><button class="sc-btn" data-a="reset-no">취소</button><button class="sc-btn primary" data-a="reset-group">초기화</button></div></div>`
            : `<button class="sc-btn tm-reset" data-a="reset-group" ${groupLevelsOn(L, n.id) ? '' : 'disabled'}>초기화 <small>${esc(n.label)} 전용 노드 · ${back}골드 반환</small></button>`;
      }
    } else if (n.kind === 'unit' && n.unitType && levelable(n)) {
      // 잠긴 파생 병과: 장단점 요약 · 해금 비용 · [해금]
      const lock = src.lock(n.page);
      body = `<p>${esc(n.desc ?? '')}</p>${n.summary ? `<p class="tm-dim">${esc(n.summary)}</p>` : ''}<p class="tm-dim">해금하면 모병·재훈련에서 고를 수 있고, 주변에 ${esc(n.label)} 전용 강화 노드가 펼쳐집니다.</p>`;
      body += lock ? `<p class="tm-warn">${esc(lock)}</p>` : buyRow(n, st, lv, have, L, '해금');
    } else if (!levelable(n)) {
      body = `<p>${esc(n.desc ?? '')}</p><p class="tm-dim">준비 중</p>`;
    } else {
      const eff = n.effects ?? {};
      body = `<div class="tm-eff">단계당: <b>${esc(effectText(eff))}</b></div>
        <div class="tm-eff">현재: ${lv ? esc(effectText(eff, lv)) : '없음'}${lv < max ? ` → <b class="up">${esc(effectText(eff, lv + 1))}</b>` : ''}</div>`;
      const lock = src.lock(n.page);
      body += lv >= max ? '<p class="tm-max">✔ 최대 단계</p>' : lock ? `<p class="tm-warn">🔒 ${esc(lock)}</p>` : buyRow(n, st, lv, have, L, '강화');
    }
    tipEl.innerHTML = head + body;
    tipEl.querySelector('[data-a=close]')?.addEventListener('click', () => pick(null));
    tipEl.querySelector('[data-a=reset]')?.addEventListener('click', () => {
      if (!confirmReset) {
        confirmReset = true;
        render();
        return;
      }
      confirmReset = false;
      src.reset(n.page);
      afterChange(null);
    });
    tipEl.querySelector('[data-a=reset-group]')?.addEventListener('click', () => {
      if (!confirmReset) {
        confirmReset = true;
        render();
        return;
      }
      confirmReset = false;
      src.resetGroup?.(n.id);
      afterChange(null);
    });
    tipEl.querySelector('[data-a=reset-no]')?.addEventListener('click', () => {
      confirmReset = false;
      render();
    });
    bindHold(tipEl.querySelector<HTMLButtonElement>('[data-buy]'), () => {
      if (!src.upgrade(n.id)) afterChange(n.id);
    });
    placeTip();
  };

  /** 툴팁: 넓은 화면은 오른쪽 패널, 좁은 화면은 아래쪽 */
  const TIP_W = () => (size().h <= 520 ? 250 : 290);
  const docked = () => size().w < 620;
  function placeTip() {
    tipEl.classList.toggle('dock', docked());
  }
  /** 툴팁에 가리지 않는 지도 영역의 가운데 (화면 좌표) */
  const freeCenter = () => {
    const { w, h: hh } = size();
    const b = band();
    if (!picked) return { x: w / 2, y: (b.y0 + b.y1) / 2 };
    if (docked()) return { x: w / 2, y: (hh - (tipEl.offsetHeight || 180) - 70) / 2 + 40 };
    return { x: (w - TIP_W() - 84) / 2 + 30, y: (b.y0 + b.y1) / 2 };
  };

  const pick = (id: string | null) => {
    picked = id;
    confirmReset = false;
    render();
  };

  // --- 부드러운 이동 ---
  let flyRaf = 0;
  /** 지도 좌표 (x, y) 를 툴팁에 가리지 않는 곳 가운데로 */
  const glide = (x: number, y: number, z: number) => {
    const from = { ...view };
    const c = freeCenter();
    const to = { x: c.x - x * z, y: c.y - y * z, z };
    const t0 = performance.now();
    cancelAnimationFrame(flyRaf);
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 450);
      const e = 1 - Math.pow(1 - k, 3);
      view.x = from.x + (to.x - from.x) * e;
      view.y = from.y + (to.y - from.y) * e;
      view.z = from.z + (to.z - from.z) * e;
      apply();
      if (k < 1) flyRaf = requestAnimationFrame(step);
    };
    flyRaf = requestAnimationFrame(step);
  };
  /** 페이지 전환: 툴팁 닫고 중심 노드를 화면 가운데로 */
  const setPage = (id: string, dir = 0) => {
    page = id;
    if (src.remember) lastPage = id;
    picked = null;
    confirmReset = false;
    cancelAnimationFrame(flyRaf);
    const r = pageRoot(id);
    centerOn(r?.x ?? 0, r?.y ?? 0, fitZoom());
    syncHidden(false);
    render();
    apply();
    // 넘기는 방향으로 살짝 미끄러지며 나타남
    if (dir) {
      world.animate(
        [
          { opacity: 0, translate: `${dir * 60}px 0` },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 260, easing: 'ease-out' },
      );
    }
  };
  const turn = (d: number) => setPage(PAGES[(PAGES.indexOf(page) + d + PAGES.length) % PAGES.length], d);
  root.querySelector('[data-a=prev]')!.addEventListener('click', () => turn(-1));
  root.querySelector('[data-a=next]')!.addEventListener('click', () => turn(1));
  root.querySelectorAll<HTMLElement>('[data-dot]').forEach((d) =>
    d.addEventListener('click', () => {
      const k = PAGES.indexOf(d.dataset.dot!) - PAGES.indexOf(page);
      if (k) setPage(d.dataset.dot!, Math.sign(k));
    }),
  );
  const onKey = (e: KeyboardEvent) => {
    if (!document.body.contains(root)) {
      window.removeEventListener('keydown', onKey);
      return;
    }
    if (e.key === 'ArrowLeft') turn(-1);
    if (e.key === 'ArrowRight') turn(1);
  };
  window.addEventListener('keydown', onKey);
  /** 노드를 눌렀는데 툴팁 밑에 깔리면 살짝 옮김 */
  const reveal = (id: string) => {
    const n = TECH_NODES.get(id);
    if (!n) return;
    const { w, h: hh } = size();
    const sx = view.x + n.x * view.z;
    const sy = view.y + n.y * view.z;
    const r = RADIUS[n.kind] * view.z + 30;
    const hidden = docked() ? sy + r > hh - (tipEl.offsetHeight || 180) - 70 || sy - r < 50 : sx + r > w - TIP_W() - 84 || sx - r < 70;
    if (hidden) glide(n.x, n.y, view.z);
  };

  // --- 드래그 이동 · 핀치/휠 확대 ---
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch: { d: number; z: number; cx: number; cy: number } | null = null;
  /** 지도 가장자리(좌우 36px)에서 시작한 한 손가락 드래그 = 페이지 스와이프 */
  let swipe: { x0: number; y0: number } | null = null;
  const EDGE = 36;
  const zoomAt = (z: number, cx: number, cy: number) => {
    z = Math.max(0.35, Math.min(2.2, z));
    const wx = (cx - view.x) / view.z;
    const wy = (cy - view.y) / view.z;
    view.z = z;
    view.x = cx - wx * z;
    view.y = cy - wy * z;
    apply();
  };
  const local = (e: PointerEvent | WheelEvent) => {
    const r = viewEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  viewEl.addEventListener('pointerdown', (e) => {
    cancelAnimationFrame(flyRaf);
    try {
      viewEl.setPointerCapture(e.pointerId);
    } catch {
      /* 합성 이벤트 등 */
    }
    const p0 = local(e);
    pts.set(e.pointerId, p0);
    if (pts.size === 1) {
      moved = 0;
      swipe = e.pointerType !== 'mouse' && (p0.x < EDGE || p0.x > size().w - EDGE) ? { x0: p0.x, y0: p0.y } : null;
    } else swipe = null;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: view.z, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    }
  });
  viewEl.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const q = local(e);
    if (pts.size === 1 && swipe) {
      // 가장자리 스와이프: 지도는 움직이지 않고, 충분히 옆으로 밀면 페이지 넘김
      moved += Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
      pts.set(e.pointerId, q);
      const dx = q.x - swipe.x0;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(q.y - swipe.y0) * 1.5) {
        swipe = null;
        pts.clear();
        turn(dx < 0 ? 1 : -1);
      }
    } else if (pts.size === 1) {
      moved += Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
      view.x += q.x - p.x;
      view.y += q.y - p.y;
      pts.set(e.pointerId, q);
      apply();
    } else if (pinch) {
      pts.set(e.pointerId, q);
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      // 두 손가락 가운데를 따라 이동하며 확대
      view.x += cx - pinch.cx;
      view.y += cy - pinch.cy;
      pinch.cx = cx;
      pinch.cy = cy;
      moved += 99;
      zoomAt(pinch.z * (d / pinch.d), cx, cy);
    }
  });
  const up = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size === 0) swipe = null;
    if (pts.size === 0 && moved < 8 && e.type === 'pointerup') {
      // 드래그가 아니면 탭: 노드 고르기 / 빈 곳은 툴팁 닫기
      const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-node]');
      const id = el?.dataset.node ?? null;
      pick(id === picked ? null : id);
      if (picked) reveal(picked);
    }
  };
  viewEl.addEventListener('pointerup', up);
  viewEl.addEventListener('pointercancel', up);
  viewEl.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = local(e);
      zoomAt(view.z * Math.exp(-e.deltaY * 0.0015), p.x, p.y);
    },
    { passive: false },
  );
  const onResize = () => {
    if (!document.body.contains(root)) {
      window.removeEventListener('resize', onResize);
      return;
    }
    placeTip();
  };
  window.addEventListener('resize', onResize);

  setPage(page);
}

/** 페이지에 찍은 단계가 있는지 */
const levelsOn = (L: TechLevels, page: string) => Object.entries(L).some(([id, lv]) => lv > 0 && TECH_NODES.get(id)?.page === page);

/** 병과 방패 종류 (페이지 아이콘 기준) */
const SHIELD_OF: Record<string, ShieldKind> = {
  'unit:sword': 'infantry',
  'unit:spear': 'spear',
  'unit:cavalry': 'cavalry',
  'unit:archer': 'archer',
  crown: 'domestic',
};
const shieldOf = (n: TechNode): ShieldKind => n.unitType === 'pike' ? 'pike' : SHIELD_OF[TECH_PAGES.get(n.page)?.icon ?? n.icon] ?? SHIELD_OF[n.icon] ?? 'infantry';
/** 능력치 인장 각인 */
const SEAL_OF: Record<string, SealIcon> = { sword: 'attack', shield: 'defense', heart: 'hp', bolt: 'stamina' };

/**
 * 지도 위 노드 하나 — 모두 같은 펜·같은 종이 (TechArt.ts)
 *   병과(root·unit) = 문장 방패 · 능력치(stat) = 밀랍 인장 · 특수(special)·빈 자리(slot) = 봉인된 명령서
 * 버튼 자체는 투명한 터치 영역, 그림은 가운데에 겹쳐 그림
 */
function nodeHtml(n: TechNode, L: TechLevels, have: number, sel: boolean) {
  const st: NodeState = nodeState(L, n);
  const lv = levelOf(L, n.id);
  const max = maxLevel(n);
  const r = RADIUS[n.kind];
  const lv5 = levelable(n);
  const NA = TECHTREE_STYLE.nodeArt;
  // 다음 단계를 찍을 수 있으면 아래에 장부식 비용
  const buyable = (st === 'available' || st === 'owned') && lv5;
  const cost = buyable ? nextCost(n, lv) : 0;
  const poor = buyable && have < cost;
  let art = '';
  let under = '';
  // 중심보다 위에 있어 연결선이 아래에서 세로로 올라오는 노드는 눈금·비용·이름을 옆에 (선과 겹치지 않게)
  const r0 = pageRoot(n.page);
  const side = n.kind !== 'root' && !!r0 && n.y < r0.y && Math.abs(n.y - r0.y) > Math.abs(n.x - r0.x) * 1.5;
  if (n.kind === 'root' || n.kind === 'unit') {
    art = shieldSvg(shieldOf(n), { seed: n.id, size: n.kind === 'root' ? NA.shield.width : NA.shield.width * 0.76, label: n.label, selected: sel, place: true });
  } else if (n.kind === 'stat') {
    art = sealSvg(SEAL_OF[n.icon] ?? 'attack', { seed: n.id, level: lv, max, selected: sel });
  } else {
    art = orderSvg({ seed: n.id, locked: st === 'soon' || st === 'locked', selected: sel, size: n.kind === 'slot' ? NA.order.width * 0.9 : NA.order.width });
  }
  const lockedUnit = n.kind === 'unit' && lv5 && lv < max;
  if (lv5 && n.kind !== 'unit') under += tallySvg(lv, { seed: n.id, max });
  if (lockedUnit) art += LOCK_BADGE;
  if (buyable) under += costHtml(cost, { seed: n.id, poor });
  if (n.kind === 'special' || n.kind === 'slot') {
    if (n.kind === 'slot') under += `<span class="tm-name">${esc(n.label)}</span>`;
    if (st === 'soon') under += `<span class="tm-soon">준비 중</span>`;
  }
  return `<button class="tm-node k-${n.kind} s-${st}${poor ? ' poor' : ''}${sel ? ' sel' : ''}${n.group ? ' g-sub' : ''}${lockedUnit ? ' u-locked' : ''}" data-node="${esc(n.id)}"
    style="left:${n.x}px;top:${n.y}px;width:${r * 2}px;height:${r * 2}px" aria-label="${esc(n.label)}">
    ${art}
    ${under ? `<span class="tm-under${side ? ' side' : ''}">${under}</span>` : ''}
  </button>`;
}

/** 잠긴 파생 병과 네모 위 자물쇠 (잉크 선화) */
const LOCK_BADGE =
  '<svg class="tm-lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="10.5" width="13" height="10" rx="1.6" fill="var(--tt-parchment, #efe4c8)" stroke="var(--tt-ink)" stroke-width="1.6"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" fill="none" stroke="var(--tt-ink)" stroke-width="1.6"/><path d="M12 14.2v2.8" stroke="var(--tt-ink)" stroke-width="1.6" stroke-linecap="round"/></svg>';

/** 비용 + [강화]/[해금] (길게 누르기) */
function buyRow(n: TechNode, st: NodeState, lv: number, have: number, L: TechLevels, verb: string) {
  const cost = nextCost(n, lv);
  const req = requiresText(L, n);
  const reason =
    st === 'locked'
      ? req || '선행 노드를 먼저 찍어야 합니다'
      : have < cost
        ? `골드 부족 — ${cost - have}골드 더 필요`
        : '';
  const ok = !reason;
  return `${reason ? `<p class="tm-warn">${esc(reason)}</p>` : ''}
    <div class="tm-buy">
      <span>비용 ${GOLD_ICON}<b class="${have < cost ? 'poor' : ''}">${cost}</b> <small>보유 ${have}</small></span>
      <button class="tm-hold" data-buy="${esc(n.id)}" ${ok ? '' : 'disabled'}><i></i><span>${verb}<small>길게 누르기</small></span></button>
    </div>`;
}

/** 길게 누르기 (0.6초, 누르는 동안 게이지가 참) */
function bindHold(btn: HTMLButtonElement | null, done: () => void) {
  if (!btn || btn.disabled) return;
  const HOLD = 600;
  const fill = btn.querySelector('i')!;
  let timer = 0;
  let t0 = 0;
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
    fill.style.transition = 'none';
    fill.style.width = '0';
  };
  const finish = () => {
    stop();
    done();
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    btn.setPointerCapture?.(e.pointerId);
    // 게이지는 CSS 전환, 완료는 타이머 (프레임이 느려도 0.6초)
    fill.style.transition = `width ${HOLD}ms linear`;
    void fill.offsetWidth;
    fill.style.width = '100%';
    t0 = performance.now();
    timer = window.setTimeout(finish, HOLD);
  });
  // 손을 뗐을 때 이미 0.6초가 지났으면 (타이머가 밀렸어도) 찍음
  btn.addEventListener('pointerup', () => timer && (performance.now() - t0 >= HOLD ? finish() : stop()));
  btn.addEventListener('pointercancel', () => timer && stop());
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
