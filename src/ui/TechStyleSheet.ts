/**
 * 테스트 메뉴 → [테크트리 스타일 시트]: 실제 테크트리에 적용하기 전에 노드 그림·글꼴을 2배 크기로 한눈에 비교.
 *  - 병과 방패 4종 (일반 · 선택)
 *  - 밀랍 인장 모든 상태 (빈 자리 · 1/5 · 3/5 · 5/5 마스터 · 골드 부족)
 *  - 잠긴 봉인 명령서
 *  - 제목 글꼴 후보 3개, 숫자 글꼴 후보
 *  - 일관성 점검: 방패 · 인장 · 명령서 나란히
 */
import { TECHTREE_STYLE, applyTechtreeStyle } from '../config/techtreeStyle';
import { costHtml, orderSvg, sealSvg, shieldSvg, tallySvg, ShieldKind } from './TechArt';
import { mountPaper, paperLayerHtml } from './TechPaper';
import type { Screens } from './Screens';

const K = 2; // 2배 크기
const ST = TECHTREE_STYLE;

const SHIELDS: [ShieldKind, string][] = [
  ['infantry', '보병'],
  ['spear', '창병'],
  ['cavalry', '기병'],
  ['archer', '궁병'],
];

/** 인장 한 묶음: 인장 + 옆에 눈금·비용 */
function sealGroup(seed: string, icon: 'attack' | 'defense' | 'hp' | 'stamina', level: number, cost: number | null, poor = false) {
  return `<div class="tss-seal${poor ? ' poor' : ''}" style="${poor ? `opacity:${ST.nodeArt.seal.poorOpacity}` : ''}">
    ${sealSvg(icon, { seed, level, size: ST.nodeArt.seal.size * K })}
    <div class="tss-seal-side">
      ${tallySvg(level, { seed, scale: K })}
      ${cost !== null ? costHtml(cost, { seed, poor, scale: K }) : ''}
    </div>
  </div>`;
}

const fig = (art: string, cap: string) => `<figure class="tss-fig">${art}<figcaption>${cap}</figcaption></figure>`;

export function techStyleSheet(sc: Screens, back: () => void) {
  const F = ST.fonts;
  const sample = '창병 · 제1창병대 2698';
  const fontRows = (Object.entries(F.titleCandidates) as [string, { label: string; family: string; weight: number }][])
    .map(
      ([key, c]) => `<div class="tss-font${key === F.title ? ' on' : ''}">
        <small>${c.label}${key === F.title ? ' — 현재 설정' : ''} <code>fonts.title = '${key}'</code></small>
        <div class="tss-font-line" style="font-family:${c.family}, serif;font-weight:${c.weight}">${sample}</div>
        <div class="tss-font-line" style="font-family:${F.number}, ${c.family}, serif;font-weight:${c.weight};font-variant-numeric:oldstyle-nums">${sample}<em>라틴·숫자 ${F.number.replace(/'/g, '')}</em></div>
      </div>`,
    )
    .join('');
  const numRows = Object.entries(F.numberCandidates)
    .map(
      ([key, fam]) => `<div class="tss-num"><small>${fam.replace(/'/g, '')}${fam === F.number ? ' — 현재 설정' : ''}${key === 'ebGaramond' ? ' (배포 서브셋에 올드스타일 기능 없음)' : ''} <code>${key}</code></small>
        <span style="font-family:${fam}, serif;font-variant-numeric:oldstyle-nums">12480 · 2698 · 200 · 1360</span></div>`,
    )
    .join('');

  sc.show(`
    <div class="tm tss">
      ${paperLayerHtml()}
      <div class="tss-scroll">
        <h1 class="tss-h">테크트리 스타일 시트 <small>2배 크기 · 실제 화면 적용 전 확인용</small></h1>

        <section><h2>병과 — 문장 방패</h2>
          <div class="tss-row">${SHIELDS.map(([k, name]) => fig(shieldSvg(k, { seed: `${k}.core`, size: ST.nodeArt.shield.width * K, label: name }), `${name}`)).join('')}</div>
          <div class="tss-row">${SHIELDS.map(([k, name]) => fig(shieldSvg(k, { seed: `${k}.core`, size: ST.nodeArt.shield.width * K, label: name, selected: true }), `${name} · 선택`)).join('')}</div>
        </section>

        <section><h2>능력치 — 밀랍 인장</h2>
          <div class="tss-row">
            ${fig(sealGroup('spear.attack', 'attack', 0, 200), '빈 자리 0/5')}
            ${fig(sealGroup('spear.defense', 'defense', 1, 240), '1/5')}
            ${fig(sealGroup('spear.hp', 'hp', 3, 400), '3/5')}
            ${fig(sealGroup('spear.stamina', 'stamina', 5, null), '5/5 마스터')}
            ${fig(sealGroup('cavalry.attack', 'attack', 2, 400, true), '골드 부족 (2/5)')}
          </div>
          <div class="tss-row">
            ${(['attack', 'defense', 'hp', 'stamina'] as const).map((ic, i) => fig(sealSvg(ic, { seed: `archer.${ic}`, level: i + 1, size: ST.nodeArt.seal.size * K }), `${['공격력', '방어력', '체력', '기력'][i]} ${i + 1}/5`)).join('')}
            ${fig(sealSvg('attack', { seed: 'infantry.attack', level: 5, size: ST.nodeArt.seal.size * K }), '공격력 5/5')}
          </div>
        </section>

        <section><h2>특수 능력 — 봉인된 명령서</h2>
          <div class="tss-row">
            ${fig(`${orderSvg({ seed: 'spear.special1', locked: true, size: ST.nodeArt.order.width * K })}<span class="tss-soon">준비 중</span>`, '잠김')}
            ${fig(`${orderSvg({ seed: 'spear.special2', locked: true, size: ST.nodeArt.order.width * K })}<span class="tss-soon">준비 중</span>`, '잠김 (다른 시드)')}
          </div>
        </section>

        <section><h2>일관성 점검 — 같은 펜, 같은 종이</h2>
          <div class="tss-row tss-together">
            ${shieldSvg('spear', { seed: 'spear.core', size: ST.nodeArt.shield.width * K, label: '창병', selected: true })}
            ${sealGroup('spear.attack2', 'attack', 3, 400)}
            ${sealGroup('spear.defense2', 'defense', 5, null)}
            <div class="tss-ordergrp">${orderSvg({ seed: 'spear.special3', locked: true, size: ST.nodeArt.order.width * K })}<span class="tss-soon">준비 중</span></div>
          </div>
        </section>

        <section><h2>제목 글꼴 후보</h2>${fontRows}</section>
        <section><h2>숫자 글꼴 (올드스타일 숫자)</h2>${numRows}</section>
      </div>
      <div class="tm-bottom"><button class="tm-stamp" data-a="back">테스트 메뉴로</button></div>
    </div>`);
  const root = sc.root.querySelector<HTMLElement>('.tss')!;
  applyTechtreeStyle(root);
  mountPaper(root.querySelector<HTMLElement>('.tt-paper')!);
  root.querySelector('[data-a=back]')!.addEventListener('click', back);
}
