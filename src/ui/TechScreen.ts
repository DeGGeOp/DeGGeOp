/**
 * 테크트리 화면: 양피지 지도, 5개 페이지 (내정 · 보병 · 창병 · 기병 · 궁병).
 *   - 페이지마다 가운데 큰 중심 노드 + 떨어진 칸들. 선은 data 의 connections 에 적힌 것만
 *   - 밝혀지는 지도: 처음엔 중심 주변만 밝고, 노드를 찍을수록 그 주변이 드러남 (TechFx.ts)
 *   - 단계 강화: 눌렸다 튀는 노드 + 로마 숫자 반짝임 / 마스터: 금색 파편 · 충격파 · 흔들림
 *   - 양옆 큰 화살표(<, >) 또는 지도 가장자리에서 시작한 좌우 스와이프로 페이지 전환
 *   - 드래그로 이동, 휠·핀치로 확대/축소
 *   - 노드를 누르면 옆에 툴팁: 이름 · 현재 → 다음 효과 · 비용 · [강화](길게 누르기)
 *   - 중심 노드 툴팁에 그 페이지 [무료 초기화]
 * 페이지·노드·연결선·좌표는 data/techtree.json (TechTree.ts).
 */
import type { UnitTypeId } from '../core/config';
import { STAT_LABELS, StatKey } from '../tech/StatModifier';
import {
  levelOf,
  loadTech,
  maxLevel,
  pageRefund,
  nextCost,
  nodeState,
  NodeState,
  pageConnections,
  pageRoot,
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
import { TechFog, TechParticles } from './TechFx';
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
const CHECK = '<svg viewBox="0 0 12 12" width="10" height="10"><path d="M2.2 6.4l2.4 2.4 5-5.2" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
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
const RADIUS: Record<TechNode['kind'], number> = { root: 50, stat: 28, slot: 22 };

// ---------------------------------------------------------------------------

const PAGES = TECH.pages.map((p) => p.id);

/** 캠페인에서 아직 해금하지 않은 병과의 페이지 → 안내 문구 (해금됐으면 null) */
function pageLock(id: string): string | null {
  const types = TECH_PAGES.get(id)?.unitTypes;
  if (!types?.length) return null;
  const open = campaignUnlocked();
  if (types.some((t) => open.includes(t))) return null;
  return UNLOCK_HINT[types[0]] ?? '캠페인 진행 시 해금';
}
let lastPage = START_PAGE;

export function techScreen(sc: Screens, h: { back: () => void; backLabel?: string; recruit?: () => void }) {
  let page = PAGES.includes(lastPage) ? lastPage : START_PAGE;
  sc.show(`
    <div class="tm">
      <div class="tm-view"><div class="tm-world"></div></div>
      <canvas class="tm-fx"></canvas>
      <div class="tm-top">
        <span class="tm-have">${GOLD_ICON}<b></b></span>
        <div class="tm-page"><b class="tm-page-name"></b><span class="tm-dots-page">${PAGES.map((id) => `<i data-dot="${id}" title="${esc(TECH_PAGES.get(id)!.label)}"></i>`).join('')}</span></div>
      </div>
      <button class="tm-arrow left" data-a="prev" aria-label="이전 페이지"><svg viewBox="0 0 24 24" width="34" height="34"><path d="M15 4l-8 8 8 8" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span></button>
      <button class="tm-arrow right" data-a="next" aria-label="다음 페이지"><svg viewBox="0 0 24 24" width="34" height="34"><path d="M9 4l8 8-8 8" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span></button>
      <div class="tm-lockpage" hidden></div>
      <div class="tm-tip" hidden></div>
      <div class="tm-bottom">${h.recruit ? '<button class="sc-btn" data-a="recruit">모병</button>' : ''}<button class="sc-btn primary" data-a="back">${esc(h.backLabel ?? '돌아가기')}</button></div>
    </div>`);
  const root = sc.root.querySelector<HTMLElement>('.tm')!;
  const viewEl = root.querySelector<HTMLElement>('.tm-view')!;
  const world = root.querySelector<HTMLElement>('.tm-world')!;
  const tipEl = root.querySelector<HTMLElement>('.tm-tip')!;
  const haveEl = root.querySelector<HTMLElement>('.tm-have b')!;
  // 연출: 안개(지도 좌표, world 안) + 파편(화면 좌표)
  const fog = new TechFog(() => fogNodes());
  const fx = new TechParticles();
  root.querySelector('.tm-fx')!.replaceWith(fx.el);
  /** 밝혀지지 않은 칸은 실루엣만 (누를 수 없음) */
  const fogNodes = () => {
    world.querySelectorAll<HTMLElement>('[data-node]').forEach((el) => {
      const n = TECH_NODES.get(el.dataset.node!);
      el.classList.toggle('fog', !!n && !fog.revealed(n));
    });
  };
  const leave = () => fog.stop();
  root.querySelector('[data-a=back]')!.addEventListener('click', leave);
  root.querySelector('[data-a=recruit]')?.addEventListener('click', leave);
  root.querySelector('[data-a=back]')!.addEventListener('click', h.back);
  if (h.recruit) root.querySelector('[data-a=recruit]')!.addEventListener('click', h.recruit);

  // --- 카메라 (지도 좌표 → 화면: x * z + vx) ---
  const view = { x: 0, y: 0, z: 1 };
  const size = () => ({ w: viewEl.clientWidth || window.innerWidth, h: viewEl.clientHeight || window.innerHeight });
  /** 페이지 전체가 들어오는 배율 */
  const fitZoom = () => {
    const { w, h: hh } = size();
    const nodes = TECH_PAGES.get(page)!.nodes;
    const ex = Math.max(...nodes.map((n) => Math.abs(n.x))) * 2 + 150;
    const ey = Math.max(...nodes.map((n) => Math.abs(n.y))) * 2 + 170;
    return Math.max(0.5, Math.min(1.15, Math.min((w - 150) / ex, (hh - 130) / ey)));
  };
  const centerOn = (x: number, y: number, z = view.z) => {
    const { w, h: hh } = size();
    view.z = z;
    view.x = w / 2 - x * z;
    // 위쪽 골드·페이지 표시만큼 조금 아래로
    view.y = hh / 2 + (hh <= 520 ? 22 : 12) - y * z;
  };
  const apply = () => {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    placeTip();
  };
  centerOn(0, 0, fitZoom());

  let picked: string | null = null;
  let confirmReset = false;

  // --- 그리기 ---
  const render = () => {
    const s = loadTech();
    const L = s.levels;
    const have = goldNow();
    haveEl.textContent = String(have);
    const pg = TECH_PAGES.get(page)!;
    root.querySelector('.tm-page-name')!.textContent = pg.label;
    root.querySelectorAll<HTMLElement>('[data-dot]').forEach((d) => {
      d.classList.toggle('on', d.dataset.dot === page);
      d.classList.toggle('lock', !!pageLock(d.dataset.dot!));
    });
    const lock = pageLock(page);
    const lockEl = root.querySelector<HTMLElement>('.tm-lockpage')!;
    lockEl.hidden = !lock;
    if (lock) lockEl.innerHTML = `🔒 <b>${esc(pg.label)} 페이지 잠김</b><small>캠페인 「왕국의 칼」 ${esc(lock)}</small>`;
    world.classList.toggle('pg-locked', !!lock);
    const i = PAGES.indexOf(page);
    root.querySelector('.tm-arrow.left span')!.textContent = TECH_PAGES.get(PAGES[(i + PAGES.length - 1) % PAGES.length])!.label;
    root.querySelector('.tm-arrow.right span')!.textContent = TECH_PAGES.get(PAGES[(i + 1) % PAGES.length])!.label;
    // 연결선: data 의 connections 에 적힌 것만
    const lines = pageConnections(page)
      .map(([na, nb]) => {
        const on = levelOf(L, na.id) >= 1 && levelOf(L, nb.id) >= 1;
        const soon = na.kind === 'slot' || nb.kind === 'slot' || na.comingSoon || nb.comingSoon;
        return `<line x1="${na.x}" y1="${na.y}" x2="${nb.x}" y2="${nb.y}" class="${on ? 'on' : ''}${soon ? ' soon' : ''}"/>`;
      })
      .join('');
    const nodes = pg.nodes.map((n) => nodeHtml(n, L, have, picked === n.id)).join('');
    world.innerHTML = `<svg class="tm-lines" width="1" height="1">${lines}</svg>${nodes}`;
    world.appendChild(fog.el);
    fogNodes();
    renderTip(L, have);
  };

  /** 단계가 바뀐 뒤 연출: 안개 걷힘(또는 다시 어두워짐) + 강화/마스터 효과 + 소리 */
  const celebrate = (id: string | null) => {
    const L = loadTech().levels;
    const res = fog.sync(L);
    const n = id ? TECH_NODES.get(id) : null;
    const el = n ? world.querySelector<HTMLElement>(`[data-node="${CSS.escape(n.id)}"]`) : null;
    if (n && el) {
      const lv = levelOf(L, n.id);
      if (lv >= maxLevel(n)) {
        // 마스터: 튕김 · 파편 · 충격파 · 화면 살짝 흔들림 · 짧은 진동
        el.animate({ scale: ['1', '1.32', '0.93', '1.04', '1'] }, { duration: 560, easing: 'ease-out' });
        const r = RADIUS[n.kind] * view.z;
        fx.burst(view.x + n.x * view.z, view.y + n.y * view.z, r);
        viewEl.animate(
          { translate: ['0 0', '3px -2px', '-3px 2px', '2px 2px', '-1px -1px', '0 0'] },
          { duration: 280, easing: 'linear' },
        );
        navigator.vibrate?.(40);
        sfx.ui('techtree_master');
      } else {
        // 일반 강화: 눌렸다 튀어 오름 + 로마 숫자 반짝임
        el.animate({ scale: ['1', '0.86', '1.1', '1'] }, { duration: 340, easing: 'ease-out' });
        el.querySelector('.tm-roman')?.animate(
          { scale: ['1.9', '1'], color: ['#e6cf8f', 'currentColor'], opacity: ['0.4', '1'] },
          { duration: 520, easing: 'ease-out' },
        );
        sfx.ui('techtree_upgrade');
      }
    }
    if (res.grew.length) sfx.ui('techtree_reveal', 0.07);
    else if (res.shrank) sfx.ui('techtree_reveal');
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
      n.kind === 'stat' ? `<span class="tm-lv">${lv ? ROMAN[lv] : '0'} / ${ROMAN[max]}</span>` : ''
    }<button class="tm-x" data-a="close" title="닫기">✕</button></div>`;
    let body = '';
    if (n.kind === 'root') {
      const pg = TECH_PAGES.get(n.page)!;
      const stats = pg.nodes.filter((x) => x.kind === 'stat');
      const pageSpent = pageRefund(loadTech(), n.page);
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
              ? `<div class="tm-confirm"><p>이 페이지의 테크를 초기화하고 ${pageSpent}골드를 돌려받습니다.</p><div class="sc-row"><button class="sc-btn" data-a="reset-no">취소</button><button class="sc-btn primary" data-a="reset">초기화</button></div></div>`
              : `<button class="sc-btn tm-reset" data-a="reset" ${levelsOn(L, n.page) ? '' : 'disabled'}>초기화 <small>${esc(pg.label)} 페이지 · ${pageSpent}골드 반환</small></button>`
          }`;
      } else body += `<p class="tm-dim">보유 골드 ${have}</p>`;
    } else if (n.kind === 'slot' || n.comingSoon) {
      body = `<p>${esc(n.desc ?? '')}</p><p class="tm-dim">준비 중</p>`;
    } else {
      const eff = n.effects ?? {};
      body = `<div class="tm-eff">단계당: <b>${esc(effectText(eff))}</b></div>
        <div class="tm-eff">현재: ${lv ? esc(effectText(eff, lv)) : '없음'}${lv < max ? ` → <b class="up">${esc(effectText(eff, lv + 1))}</b>` : ''}</div>`;
      const lock = pageLock(n.page);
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
      resetPage(n.page);
      render();
      celebrate(null);
    });
    tipEl.querySelector('[data-a=reset-no]')?.addEventListener('click', () => {
      confirmReset = false;
      render();
    });
    bindHold(tipEl.querySelector<HTMLButtonElement>('[data-buy]'), () => {
      if (!upgradeNode(n.id)) {
        render();
        celebrate(n.id);
      }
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
    if (!picked) return { x: w / 2, y: hh / 2 };
    if (docked()) return { x: w / 2, y: (hh - (tipEl.offsetHeight || 180) - 70) / 2 + 40 };
    return { x: (w - TIP_W() - 84) / 2 + 30, y: hh / 2 };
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
    page = lastPage = id;
    picked = null;
    confirmReset = false;
    cancelAnimationFrame(flyRaf);
    const r = pageRoot(id);
    centerOn(r?.x ?? 0, r?.y ?? 0, fitZoom());
    fog.setPage(TECH_PAGES.get(id)!.nodes, loadTech().levels);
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
      const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-node]:not(.fog)');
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

/** 지도 위 노드 하나 */
function nodeHtml(n: TechNode, L: TechLevels, have: number, sel: boolean) {
  const st: NodeState = nodeState(L, n);
  const lv = levelOf(L, n.id);
  const max = maxLevel(n);
  const r = RADIUS[n.kind];
  // 다음 단계를 찍을 수 있으면 아래에 비용 태그
  const buyable = (st === 'available' || st === 'owned') && n.kind !== 'root';
  const cost = buyable ? nextCost(n, lv) : 0;
  const lit = st === 'max' || st === 'owned';
  return `<button class="tm-node k-${n.kind} s-${st}${lit ? ' lit' : ''}${sel ? ' sel' : ''}" data-node="${esc(n.id)}"
    style="left:${n.x}px;top:${n.y}px;width:${r * 2}px;height:${r * 2}px" aria-label="${esc(n.label)}">
    ${n.kind === 'stat' && lv > 0 ? `<span class="tm-roman">${ROMAN[lv]}</span>` : ''}
    ${techIcon(iconOf(n), Math.round(r * (n.kind === 'stat' ? 1.05 : n.kind === 'slot' ? 0.9 : 1)))}
    ${n.kind === 'stat' && st === 'max' ? `<span class="tm-check">${CHECK}</span>` : ''}
    ${n.kind === 'stat' ? `<span class="tm-dots">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>` : ''}
    ${buyable ? `<span class="tm-cost ${have < cost ? 'poor' : ''}">${GOLD_ICON}${cost}</span>` : ''}
    ${n.kind === 'root' ? `<span class="tm-label big">${esc(n.label)}</span>` : n.kind === 'slot' ? `<span class="tm-label">${esc(n.label)}</span>` : ''}
  </button>`;
}

/** 비용 + [강화]/[해금] (길게 누르기) */
function buyRow(n: TechNode, st: NodeState, lv: number, have: number, L: TechLevels, verb: string) {
  const cost = nextCost(n, lv);
  const req = requiresText(L, n);
  const reason =
    st === 'locked'
      ? req || '선행 노드를 먼저 찍어야 합니다'
      : have < cost
        ? '골드 부족'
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
