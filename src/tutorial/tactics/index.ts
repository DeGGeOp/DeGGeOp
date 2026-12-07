import { CH1 } from './ch1';
import { CH2 } from './ch2';
import { CH3 } from './ch3';
import { CH4 } from './ch4';
import { TacticsEntry } from './types';

/** 전술 교본 목록 (chapter 가 없으면 '준비 중') */
export const TACTICS: TacticsEntry[] = [
  { num: 1, title: '수적 우위', chapter: CH1 },
  { num: 2, title: '고지 선점', chapter: CH2 },
  { num: 3, title: '측면 공격', chapter: CH3 },
  { num: 4, title: '각개 격파', chapter: CH4 },
  { num: 5, title: '화력 집중' },
  { num: 6, title: '망치와 모루' },
  { num: 7, title: '협공' },
];
