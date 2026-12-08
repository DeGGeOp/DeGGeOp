/**
 * 캠페인 "왕국의 칼" 화면: 지도 → 스테이지 소개 → 부대 관리(모병·보충) → (배치·전투) → 결과 [결과 확정]/[다시하기] → 후일담.
 */
import { CONFIG, UNIT_TYPES, unitCost, UnitTypeId } from '../core/config';
import {
  addRosterUnit,
  CampaignSave,
  KINGDOM_TYPES,
  refill,
  retrain,
  retrainCost,
  refillCost,
  RosterUnit,
  StageOutcome,
  UNLOCK_HINT,
  VETERAN,
  vetRank,
  writeSave,
} from '../campaign/Campaign';
import { CAMPAIGN_TITLE, CampaignStage, NEXT_NODES, STAGES, stageOpen } from '../campaign/stages';
import { ownedLevels } from '../tech/TechTree';
import { techBonus, UnitStats } from '../tech/StatModifier';
import { unitIcon } from './Icons';
import { DESC, esc, Screens, stars } from './Screens';
import { GOLD_ICON } from './TechScreen';
import { withCmdIcons } from './CmdIcons';

const fmtTime = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** 베테랑 등급 배지 (★ 개수 + 이름) */
export function rankBadge(xp: number) {
  const r = vetRank({ xp });
  return `<span class="vet r${r}" title="${VETERAN.names[r]} · 경험 ${xp}${r < 3 ? ` (다음 등급 ${VETERAN.xpFor[r + 1]})` : ''}">${r ? '★'.repeat(r) : '☆'} ${VETERAN.names[r]}</span>`;
}

const enemyChips = (st: CampaignStage) =>
  st.battle.enemy.map((e) => `<span class="sc-chip red">${unitIcon(e.type, 18)} ${UNIT_TYPES[e.type].name} <b>${e.size}명</b></span>`).join('');

// ---------------------------------------------------------------------------
// 캠페인 지도
// ---------------------------------------------------------------------------

/** 에델 왕국 지도 (기본 도형): 땅·국경·강·숲·산·왕도 + 스테이지 길 */
function kingdomSvg(save: CampaignSave, sel: number) {
  const cleared = (id: number) => !!save.stages[id]?.cleared;
  const pts = [...STAGES.map((s) => s.node), ...NEXT_NODES];
  const road = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
  // 지나온 길 (클리어한 곳까지) 진하게
  const doneN = STAGES.findIndex((s) => !cleared(s.id));
  const reach = doneN < 0 ? STAGES.length : doneN + 1;
  const roadDone = pts
    .slice(0, reach)
    .map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`)
    .join(' ');
  const capital = { x: 110, y: 545 };
  const tree = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><circle r="11" cy="-8" fill="#6f8f4e"/><circle r="8" cx="-8" cy="-2" fill="#7b9a58"/><circle r="8" cx="8" cy="-1" fill="#678748"/></g>`;
  const mountain = (x: number, y: number, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-30 0 L0 -42 L30 0 Z" fill="#a8977a"/><path d="M0 -42 L-9 -29 L-3 -31 L2 -26 L9 -29 Z" fill="#f3ead6"/></g>`;
  const house = (x: number, y: number) => `<g transform="translate(${x} ${y})"><rect x="-6" y="-5" width="12" height="9" fill="#e2d2ae" stroke="#7a5a3a" stroke-width="1"/><path d="M-8 -5 L0 -12 L8 -5 Z" fill="#a8763e"/></g>`;
  const nodes = STAGES.map((st, i) => {
    const open = stageOpen(i, cleared);
    const done = cleared(st.id);
    const rec = save.stages[st.id];
    const { x, y } = st.node;
    return `<g class="cm-node ${done ? 'done' : open ? 'open' : 'locked'} ${i === sel ? 'sel' : ''}" data-node="${i}" transform="translate(${x} ${y})" role="button" tabindex="0">
      ${house(-26, 6)}${house(24, 10)}
      <circle class="cm-ring" r="24"/>
      <circle class="cm-dot" r="18"/>
      <text class="cm-num" y="6">${open ? st.id : '🔒'}</text>
      ${done ? `<g class="cm-flag" transform="translate(10 -20)"><line x1="0" y1="0" x2="0" y2="-34" stroke="#3b2a1a" stroke-width="2.5"/><path d="M0 -34 L26 -27 L0 -19 Z" fill="#2f6fd6"/></g>` : ''}
      <text class="cm-label" y="46">${esc(st.title)}</text>
      ${done ? `<text class="cm-stars" y="66">${'★'.repeat(rec!.stars)}${'☆'.repeat(3 - rec!.stars)}</text>` : ''}
    </g>`;
  }).join('');
  const next = NEXT_NODES.map(
    (n) => `<g class="cm-node locked soon" transform="translate(${n.x} ${n.y})"><circle class="cm-dot" r="16"/><text class="cm-num" y="6">🔒</text><text class="cm-label" y="40">${esc(n.label)}</text></g>`,
  ).join('');
  return `<svg class="cm-svg" viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid meet" aria-label="에델 왕국 지도">
    <defs>
      <pattern id="cm-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="8" stroke="#8fae6a" stroke-width="1" opacity=".35"/></pattern>
    </defs>
    <!-- 바다 (동쪽) -->
    <path d="M1000 0 L1000 620 L905 620 Q870 520 900 430 Q940 330 890 240 Q860 140 915 60 Q930 20 940 0 Z" fill="#9fbcc4" opacity=".75"/>
    <!-- 왕국 땅 -->
    <path class="cm-land" d="M30 600 Q20 420 60 300 Q90 170 200 110 Q330 40 520 50 Q700 40 860 90 Q900 160 880 250 Q930 340 880 430 Q860 530 890 600 Z" fill="#d9cfa4"/>
    <path d="M30 600 Q20 420 60 300 Q90 170 200 110 Q330 40 520 50 Q700 40 860 90 Q900 160 880 250 Q930 340 880 430 Q860 530 890 600 Z" fill="url(#cm-hatch)"/>
    <!-- 국경선 -->
    <path d="M40 590 Q30 420 70 305 Q100 180 205 120 Q330 52 520 62 Q700 52 850 100 Q888 165 868 252 Q915 340 868 428 Q850 525 878 592" fill="none" stroke="#9a3b2e" stroke-width="3" stroke-dasharray="10 7" opacity=".7"/>
    <!-- 강 -->
    <path d="M330 52 Q360 150 330 230 Q300 300 380 340 Q480 380 560 330 Q640 280 700 330 Q760 380 905 430" fill="none" stroke="#6d99b0" stroke-width="7" stroke-linecap="round"/>
    <!-- 산맥 (북쪽) -->
    ${mountain(430, 140, 1.1)}${mountain(490, 120, 0.9)}${mountain(560, 138, 1.2)}${mountain(630, 118, 0.9)}${mountain(240, 180, 0.9)}
    <!-- 숲 -->
    ${tree(150, 330)}${tree(172, 345, 0.9)}${tree(135, 352, 0.8)}${tree(610, 470, 1)}${tree(632, 486, 0.9)}${tree(590, 490, 0.85)}${tree(780, 200, 0.9)}${tree(760, 220, 0.8)}${tree(400, 470, 0.8)}
    <!-- 왕도 에델 -->
    <g transform="translate(${capital.x} ${capital.y})">
      <rect x="-26" y="-22" width="52" height="30" fill="#cfc2a2" stroke="#5b4630" stroke-width="2"/>
      <rect x="-34" y="-36" width="14" height="44" fill="#cfc2a2" stroke="#5b4630" stroke-width="2"/>
      <rect x="20" y="-36" width="14" height="44" fill="#cfc2a2" stroke="#5b4630" stroke-width="2"/>
      <path d="M-34 -36 L-27 -48 L-20 -36 Z M20 -36 L27 -48 L34 -36 Z" fill="#2f6fd6"/>
      <rect x="-6" y="-6" width="12" height="14" fill="#5b4630"/>
      <text class="cm-place" y="30">왕도 에델</text>
    </g>
    <!-- 출정 길 -->
    <path d="M${capital.x + 30} ${capital.y - 10} Q190 500 ${STAGES[0].node.x} ${STAGES[0].node.y}" fill="none" stroke="#7a5a3a" stroke-width="4" stroke-dasharray="2 9" stroke-linecap="round"/>
    <path d="${road}" fill="none" stroke="#7a5a3a" stroke-width="4" stroke-dasharray="2 9" stroke-linecap="round" opacity=".55"/>
    ${reach > 1 ? `<path d="${roadDone}" fill="none" stroke="#2f6fd6" stroke-width="4" stroke-dasharray="2 9" stroke-linecap="round"/>` : ''}
    <text class="cm-place" x="700" y="580">에델 왕국</text>
    ${next}${nodes}
  </svg>`;
}

export function campaignMap(sc: Screens, save: CampaignSave, h: { open: (st: CampaignStage) => void; tech: () => void; army: () => void; menu: () => void }) {
  const cleared = (id: number) => !!save.stages[id]?.cleared;
  // 기본 선택: 아직 깨지 않은 첫 스테이지 (모두 깼으면 마지막)
  let sel = STAGES.findIndex((s) => !cleared(s.id));
  if (sel < 0) sel = STAGES.length - 1;
  const render = () => {
    const st = STAGES[sel];
    const open = stageOpen(sel, cleared);
    const rec = save.stages[st.id];
    const men = save.roster.reduce((a, u) => a + u.size, 0);
    sc.show(`
      <div class="cm">
        <div class="cm-top">
          <div class="cm-title"><small>캠페인</small>${esc(CAMPAIGN_TITLE)}</div>
          <div class="cm-res"><span>${GOLD_ICON} 골드 <b class="gold">${save.gold}</b></span><span>부대 <b>${save.roster.length}</b> · ${men}명</span></div>
        </div>
        <div class="cm-map">${kingdomSvg(save, sel)}</div>
        <div class="cm-side">
          <p class="tac-kicker">${st.id}스테이지${rec?.cleared ? ` · ${stars(rec.stars)}` : ''}</p>
          <h2>${esc(st.title)}</h2>
          ${open ? `<div class="sc-story">${st.story.map((l) => `<p>${esc(l)}</p>`).join('')}</div><p class="cm-goal">목표: ${esc(st.goal)}</p>` : `<p class="sc-sub">🔒 ${STAGES[sel - 1].id}스테이지를 클리어하면 열립니다</p>`}
          <button class="sc-btn primary" data-a="go" ${open ? '' : 'disabled'}>${rec?.cleared ? '다시 출정' : '출정'} ⚔</button>
        </div>
        <div class="cm-bottom">
          <button class="sc-btn" data-a="menu">메인 메뉴</button>
          <button class="sc-btn" data-a="tech">테크트리</button>
          <button class="sc-btn" data-a="army">부대 관리</button>
        </div>
      </div>`);
    sc.root.querySelectorAll<SVGGElement>('[data-node]').forEach((el) =>
      el.addEventListener('click', () => {
        sel = Number(el.dataset.node);
        render();
      }),
    );
    sc.on('[data-a=go]', () => h.open(STAGES[sel]));
    sc.on('[data-a=menu]', h.menu);
    sc.on('[data-a=tech]', h.tech);
    sc.on('[data-a=army]', h.army);
  };
  render();
}

// ---------------------------------------------------------------------------
// 스테이지 소개
// ---------------------------------------------------------------------------

export function stageIntro(sc: Screens, st: CampaignStage, save: CampaignSave, h: { next: () => void; back: () => void }) {
  const total = st.battle.enemy.reduce((a, e) => a + e.size, 0);
  const rec = save.stages[st.id];
  const unlock = (st.reward.unlock ?? []).map((t) => UNIT_TYPES[t].name).join(', ');
  sc.show(`
    <div class="sc-panel cm-intro">
      <p class="tac-kicker">「${esc(CAMPAIGN_TITLE)}」 ${st.id}스테이지${rec?.cleared ? ` · 최고 ${stars(rec.stars)}` : ''}</p>
      <h2>${esc(st.title)}</h2>
      <div class="sc-story cm-story">${st.story.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
      <ul class="sc-rules">
        <li><b>목표</b> ${esc(st.goal)}</li>
        ${st.hint ? `<li>💡 ${withCmdIcons(esc(st.hint))}</li>` : ''}
        <li>별: 승리 ★ · 아군 50% 이상 생존 ★★ · 75% 이상 ★★★</li>
        <li>보상: 골드 <b class="gold">${rec?.cleared ? Math.round(st.reward.gold * 0.3) : st.reward.gold}</b>${rec?.cleared ? ' (재도전 30%)' : ''}${unlock && !rec?.cleared ? ` · <b class="unlock">${esc(unlock)} 해금</b>` : ''}</li>
      </ul>
      <h3>적 병력 <small>${st.battle.enemy.length}부대 · ${total}명 · 농민군</small></h3>
      <div class="sc-enemy">${enemyChips(st)}</div>
      ${st.recruit ? '' : `<h3>출정 부대 <small>지급 · 모병 없음</small></h3><div class="sc-enemy">${save.roster
        .slice(0, st.maxUnits)
        .map((u) => `<span class="sc-chip blue">${unitIcon(u.type, 18)} 정규군 ${UNIT_TYPES[u.type].name} <b>${u.size}명</b></span>`)
        .join('')}</div>`}
      <div class="sc-actions">
        <button class="sc-btn" data-a="back">지도로</button>
        <button class="sc-btn primary" data-a="next">${st.recruit ? '출정 준비 (모병·보충) →' : '배치하러 가기 →'}</button>
      </div>
    </div>`);
  sc.on('[data-a=back]', h.back);
  sc.on('[data-a=next]', h.next);
}

// ---------------------------------------------------------------------------
// 부대 관리 (보유 부대·베테랑·보충·해산 + 모병) / 출정 준비
// ---------------------------------------------------------------------------

export function armyScreen(
  sc: Screens,
  save: CampaignSave,
  stage: CampaignStage | null,
  h: { back: () => void; tech: () => void; march?: (uids: number[]) => void },
) {
  /** 출정할 부대 (기본: 앞에서부터 최대 부대 수) */
  const picked = new Set(save.roster.slice(0, stage?.maxUnits ?? 0).map((u) => u.uid));
  /** 모병 인원 (병과별) */
  const buySize: Partial<Record<UnitTypeId, number>> = {};
  let confirmRm = -1;
  /** 재훈련 선택지를 펼친 부대 */
  let retrainOpen = -1;
  const owned = ownedLevels();
  const render = () => {
    const scroll = sc.root.scrollTop;
    const card = (u: RosterUnit) => {
      const t = UNIT_TYPES[u.type];
      const miss = u.max - u.size;
      const cost = refillCost(u);
      const on = picked.has(u.uid);
      return `<div class="cm-unit ${stage && on ? 'on' : ''}" data-uid="${u.uid}">
        <div class="cm-u-h">${unitIcon(u.type, 26)}<b>정규군 ${t.name}</b>${rankBadge(u.xp)}</div>
        <div class="cm-u-n"><span class="sc-bar"><i style="width:${(u.size / u.max) * 100}%"></i></span> <b>${u.size}</b>/${u.max}명</div>
        <div class="cm-u-s">전투 ${u.battles} · 처치 ${u.kills}${vetRank(u) ? ` · 공격·방어 +${Math.round(vetRank(u) * VETERAN.perRank * 100)}%` : ''}</div>
        <div class="cm-u-a">
          ${miss > 0 ? `<button class="sc-btn sm" data-refill="${u.uid}" ${cost > save.gold ? 'disabled' : ''}>보충 +${miss}명 <span class="gold">${cost}</span></button>` : '<span class="cm-full">정원</span>'}
          ${stage ? `<button class="sc-btn sm ${on ? 'primary' : ''}" data-pick="${u.uid}">${on ? '✔ 출정' : '출정 안 함'}</button>` : ''}
          ${save.unlocked.length > 1 ? `<button class="sc-btn sm ${retrainOpen === u.uid ? 'primary' : ''}" data-rtopen="${u.uid}">재훈련</button>` : ''}
          <button class="sc-btn sm ${confirmRm === u.uid ? 'danger' : ''}" data-rm="${u.uid}">${confirmRm === u.uid ? '해산 확인' : '해산'}</button>
        </div>
        ${
          retrainOpen === u.uid
            ? `<div class="cm-u-a cm-rt"><small>병과 교환 · 경험 ${Math.round(CONFIG.economy.retrainXpKeep * 100)}% 유지</small>${save.unlocked
                .filter((ty) => ty !== u.type)
                .map((ty) => {
                  const c = retrainCost(u, ty);
                  return `<button class="sc-btn sm" data-rt="${u.uid}:${ty}" ${c > save.gold ? 'disabled' : ''}>${unitIcon(ty, 14)} ${UNIT_TYPES[ty].name} <span class="gold">${c}</span></button>`;
                })
                .join('')}</div>`
            : ''
        }
      </div>`;
    };
    const buyCard = (type: UnitTypeId) => {
      const t = UNIT_TYPES[type];
      const open = save.unlocked.includes(type);
      const n = buySize[type] ?? t.unitSize;
      const cost = unitCost(t, n);
      const x = new UnitStats(t, techBonus(owned, type));
      const b = (v: number, base: number) => (Math.round(v - base) > 0 ? ` <i class="bonus">(+${Math.round(v - base)})</i>` : '');
      return `<div class="sc-card cm-buy ${open ? '' : 'locked'}">
        <div class="sc-card-h">${unitIcon(type, 28)}<b>${t.name}</b>${open ? `<span class="gold">${cost}</span>` : '<span>🔒</span>'}</div>
        ${
          open
            ? `<div class="sc-stats"><span>체력 ${t.hp}${b(x.hp, t.hp)}</span><span>공격 ${t.attack}${b(x.attack, t.attack)}</span><span>방어 ${t.defense}${b(x.defense, t.defense)}</span></div>
          <p>${DESC[type]}</p>
          <div class="cm-buy-row"><button class="sc-step" data-bstep="${type}:-5">-5</button><b>${n}명</b><button class="sc-step" data-bstep="${type}:5">+5</button>
          <button class="sc-btn sm primary" data-buy="${type}" ${cost > save.gold ? 'disabled' : ''}>모병</button></div>`
            : `<p class="cm-lock">${esc(UNLOCK_HINT[type] ?? '잠김')}</p>`
        }
      </div>`;
    };
    const pickedList = save.roster.filter((u) => picked.has(u.uid));
    const men = pickedList.reduce((a, u) => a + u.size, 0);
    sc.show(`
      <div class="sc-panel cm-army">
        <h2>${stage ? `출정 준비 <small>${stage.id}스테이지 · ${esc(stage.title)}</small>` : '부대 관리'}</h2>
        <div class="sc-budget">
          <span>보유 골드 <b class="gold">${save.gold}</b></span>
          <span>보유 부대 <b>${save.roster.length}</b> · ${save.roster.reduce((a, u) => a + u.size, 0)}명</span>
          ${stage ? `<span>출정 <b>${pickedList.length}</b>/${stage.maxUnits}부대 · ${men}명</span>` : ''}
        </div>
        <h3>보유 부대 <small>생존 병사·경험 유지 · 보충 1명 = 병과 비용 ÷ 기본 인원 (경험 희석) · 재훈련 = 새 병과 1명 비용 × 인원 × ${Math.round(CONFIG.economy.retrainRate * 100)}%</small></h3>
        <div class="cm-units">${save.roster.length ? save.roster.map(card).join('') : '<span class="sc-empty">보유 부대가 없습니다 — 아래에서 모병하세요</span>'}</div>
        <h3>모병 <small>골드로 새 부대 (정규군)</small></h3>
        <div class="sc-cards">${KINGDOM_TYPES.map(buyCard).join('')}</div>
        ${stage ? `<h3>적 병력 <small>${stage.battle.enemy.length}부대 · ${stage.battle.enemy.reduce((a, e) => a + e.size, 0)}명</small></h3><div class="sc-enemy">${enemyChips(stage)}</div>` : ''}
        <div class="sc-actions">
          <button class="sc-btn" data-a="back">${stage ? '뒤로' : '지도로'}</button>
          <button class="sc-btn" data-a="tech">테크트리</button>
          ${stage ? `<button class="sc-btn primary" data-a="march" ${pickedList.length ? '' : 'disabled'}>배치하러 가기 →</button>` : ''}
        </div>
      </div>`);
    sc.root.scrollTop = scroll;
    sc.on('[data-refill]', (el) => {
      if (refill(save, Number(el.dataset.refill))) writeSave(save);
      render();
    });
    sc.on('[data-rtopen]', (el) => {
      const uid = Number(el.dataset.rtopen);
      retrainOpen = retrainOpen === uid ? -1 : uid;
      render();
    });
    sc.on('[data-rt]', (el) => {
      const [uid, ty] = el.dataset.rt!.split(':');
      if (retrain(save, Number(uid), ty as UnitTypeId)) {
        retrainOpen = -1;
        writeSave(save);
      }
      render();
    });
    sc.on('[data-pick]', (el) => {
      const uid = Number(el.dataset.pick);
      if (picked.has(uid)) picked.delete(uid);
      else if (stage && picked.size < stage.maxUnits) picked.add(uid);
      render();
    });
    sc.on('[data-rm]', (el) => {
      const uid = Number(el.dataset.rm);
      if (confirmRm !== uid) {
        confirmRm = uid;
        render();
        return;
      }
      save.roster = save.roster.filter((u) => u.uid !== uid);
      picked.delete(uid);
      confirmRm = -1;
      writeSave(save);
      render();
    });
    sc.on('[data-bstep]', (el) => {
      const [type, d] = el.dataset.bstep!.split(':') as [UnitTypeId, string];
      const t = UNIT_TYPES[type];
      buySize[type] = Math.max(t.minSize, Math.min(t.maxSize, (buySize[type] ?? t.unitSize) + Number(d)));
      render();
    });
    sc.on('[data-buy]', (el) => {
      const type = el.dataset.buy as UnitTypeId;
      const t = UNIT_TYPES[type];
      const n = buySize[type] ?? t.unitSize;
      const cost = unitCost(t, n);
      if (cost > save.gold) return;
      save.gold -= cost;
      const u = addRosterUnit(save, type, n);
      if (stage && picked.size < stage.maxUnits) picked.add(u.uid);
      writeSave(save);
      render();
    });
    sc.on('[data-a=back]', h.back);
    sc.on('[data-a=tech]', h.tech);
    if (h.march) sc.on('[data-a=march]', () => h.march!(save.roster.filter((u) => picked.has(u.uid)).map((u) => u.uid)));
  };
  render();
}

// ---------------------------------------------------------------------------
// 결과: [결과 확정] / [다시하기]
// ---------------------------------------------------------------------------

export function campaignResult(
  sc: Screens,
  st: CampaignStage,
  o: StageOutcome,
  roster: RosterUnit[],
  enemy: { type: UnitTypeId; alive: number; size: number }[],
  h: { confirm: () => void; retry: () => void },
) {
  const before = o.units.reduce((a, u) => a + u.before, 0);
  const alive = o.units.reduce((a, u) => a + u.alive, 0);
  const wounded = Object.values(o.wounded).reduce((a, v) => a + v, 0);
  const eSize = enemy.reduce((a, e) => a + e.size, 0);
  const eAlive = enemy.reduce((a, e) => a + e.alive, 0);
  const row = (u: StageOutcome['units'][number]) => {
    const r = roster.find((x) => x.uid === u.uid);
    if (!r) return '';
    const [r0, r1] = o.ranks[u.uid] ?? [0, 0];
    const back = Math.min(r.max, u.alive + (o.wounded[u.uid] ?? 0));
    return `<tr>
      <td>${unitIcon(r.type, 16)} ${UNIT_TYPES[r.type].name}</td>
      <td><span class="sc-bar"><i style="width:${(u.alive / Math.max(1, u.before)) * 100}%"></i></span> ${u.alive}/${u.before}</td>
      <td class="green">${o.wounded[u.uid] ? `+${o.wounded[u.uid]}` : '—'}</td>
      <td><b>${back}</b>/${r.max}</td>
      <td>${u.kills}</td>
      <td>${r1 > r0 ? `<b class="unlock">▲ ${VETERAN.names[r1]}</b>` : VETERAN.names[r0]}</td></tr>`;
  };
  sc.show(`
    <div class="sc-panel sc-result ${o.victory ? 'win' : 'lose'}">
      <p class="tac-kicker">${st.id}스테이지 · ${esc(st.title)}</p>
      <h1>${o.victory ? '승리!' : '패배'}</h1>
      ${o.victory ? `<div class="sc-stars">${stars(o.stars)}</div>` : `<p class="sc-sub">💡 ${withCmdIcons(esc(st.hint ?? '부대를 보충하고 다시 도전하세요'))}</p>`}
      <div class="sc-budget">
        <span>전투 시간 <b>${fmtTime(o.time)}</b></span>
        <span>아군 생존 <b>${alive}</b>/${before}${wounded ? ` · 부상 귀환 <b class="green">+${wounded}</b>` : ''}</span>
        <span>적 처치 <b>${eSize - eAlive}</b>/${eSize}</span>
        ${o.victory ? `<span>기본 보상 <b class="gold">+${o.gold}</b>${o.replayPct < 1 ? ` <small>(재출정 ${Math.round(o.replayPct * 100)}%)</small>` : ''}</span>` : ''}
        ${o.starGold ? `<span>별 보너스 <b class="gold">+${o.starGold}</b> <small>(첫 달성 ★${o.newStars})</small></span>` : ''}
        ${o.victory ? `<span>합계 ${GOLD_ICON} <b class="gold">+${o.gold + o.starGold}</b></span>` : ''}
        ${o.unlocks.length ? `<span><b class="unlock">${o.unlocks.map((t) => UNIT_TYPES[t].name).join(', ')} 해금</b></span>` : ''}
      </div>
      <div class="sc-tables">
        <table class="cm-res-t"><caption class="blue">아군</caption><tr><th>부대</th><th>생존</th><th>부상 귀환</th><th>확정 후</th><th>처치</th><th>등급</th></tr>${o.units.map(row).join('')}</table>
      </div>
      <p class="sc-sub">[결과 확정]을 누르면 생존·부상 귀환 인원과 경험${o.gold ? '·보상' : ''}이 저장됩니다. [다시하기]는 이번 결과를 버리고 전투 전 부대로 다시 싸웁니다.</p>
      <div class="sc-actions">
        <button class="sc-btn" data-a="retry">다시하기</button>
        <button class="sc-btn primary" data-a="confirm">결과 확정</button>
      </div>
    </div>`);
  sc.on('[data-a=retry]', h.retry);
  sc.on('[data-a=confirm]', h.confirm);
}

/** 후일담 (승리 확정 후) */
export function epilogue(sc: Screens, st: CampaignStage, o: StageOutcome, h: { map: () => void }) {
  sc.show(`
    <div class="sc-panel cm-epi">
      <p class="tac-kicker">${st.id}스테이지 · ${esc(st.title)} — 진압 완료</p>
      <div class="sc-story cm-story">${st.epilogue.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
      <div class="sc-budget">
        <span>기본 보상 <b class="gold">+${o.gold}</b></span>
        ${o.starGold ? `<span>별 보너스 <b class="gold">+${o.starGold}</b></span>` : ''}
      </div>
      ${o.unlocks
        .map(
          (t) => `<div class="cm-unlock">${unitIcon(t, 34)}<div><b>${UNIT_TYPES[t].name} 해금!</b><small>이제 모병할 수 있고, 테크트리 ${t === 'sword' ? '보병' : UNIT_TYPES[t].name} 페이지가 열렸습니다</small></div></div>`,
        )
        .join('')}
      <div class="sc-actions"><button class="sc-btn primary" data-a="map">지도로 →</button></div>
    </div>`);
  sc.on('[data-a=map]', h.map);
}

