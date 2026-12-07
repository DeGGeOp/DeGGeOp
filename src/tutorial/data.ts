import type { UnitTypeId } from '../core/config';

/**
 * 튜토리얼 데이터: 문구·목표·성공 조건·준비(적·마커 배치)를 여기서만 고치면 된다.
 * 진행 로직은 Tutorial.ts (check.kind / setup 필드를 해석).
 *
 * 좌표: 맵 북쪽 평지(x 5~85, z 100~200, 서쪽 x≈-5 에 길, 동쪽 x≈95 에 개울), 습지 x 50~85 · z 0~25.
 * facing: 라디안, 0 = +Z(북쪽), π/2 = +X(동쪽), π = 남쪽.
 */

/** 문자열이면 공통, 객체면 PC / 모바일 따로 */
export type Txt = string | { pc: string; mobile: string };

export type CmdId = 'hold' | 'move' | 'attack' | 'run';

/** 강조 대상 (화살표는 지금 보이는 첫 대상을 가리킴) */
export type Highlight =
  | { ui: CmdId | 'panel' | 'stamina' } // 명령창 버튼 / 명령창 / 명령창 스태미나 줄
  | { flag: 'player' | string } // 깃발 ('player' 또는 적 key)
  | { flagStam: 'player' } // 깃발의 스태미나 아이콘
  | { marker: string }; // 바닥 마커 key

export interface MarkerDef {
  key: string;
  x: number;
  z: number;
  /** 원 반지름 (m) */
  r?: number;
  /** ring: 바닥 원, flag: 깃발 목표, drag: (x,z)→(x2,z2) 드래그 가이드 */
  kind?: 'ring' | 'flag' | 'drag';
  x2?: number;
  z2?: number;
}

export interface EnemyDef {
  key: string;
  type: UnitTypeId;
  size: number;
  x: number;
  z: number;
  facing: number;
  /** hold: 제자리 대기 / passive: 제자리에서 싸우지 않음 / attackPlayer: 아군에게 돌진 / routOnContact: 맞붙으면 바로 패주 */
  script?: 'hold' | 'passive' | 'attackPlayer' | 'routOnContact';
}

export type Check =
  | { kind: 'camMove'; dist: number }
  | { kind: 'zoomInOut'; amount: number }
  | { kind: 'rotate'; deg: number }
  | { kind: 'select' }
  | { kind: 'deselect' }
  /** 부대 ratio 이상이 마커 반경 안 (order 지정 시 그 명령일 때만) */
  | { kind: 'arrive'; marker: string; ratio: number; order?: 'move' | 'hold' }
  /** 이 단계에서 새로 내린 대기 명령의 진형 완성 */
  | { kind: 'holdFormed' }
  /** 마커 근처에서 대기 진형 완성 */
  | { kind: 'holdAt'; marker: string; radius: number }
  | { kind: 'engaged' }
  /** 적 부대 전멸 또는 패주 */
  | { kind: 'enemyBroken'; enemy: string }
  /** 아군·적 중 한쪽이 전멸·패주 */
  | { kind: 'battleOver'; enemy: string }
  /** 스태미나 전투 효율이 이 값 이하 (숨이참 = 0.55) */
  | { kind: 'staminaAtMost'; efficiency: number }
  /** 스태미나 전투 효율이 이 값 이상 (활기참 = 0.9) */
  | { kind: 'staminaAtLeast'; efficiency: number }
  /** [확인] 버튼 */
  | { kind: 'confirm' };

export interface StepSetup {
  /** 아군 부대를 이 자리로 (onlyIfBroken: 전멸·패주했을 때만 새로 뽑음) */
  resetPlayer?: { x: number; z: number; facing: number; onlyIfBroken?: boolean };
  /** 아군 스태미나 지정 / 상한 */
  stamina?: number;
  staminaMax?: number;
  clearEnemies?: boolean;
  enemies?: EnemyDef[];
  /** 바닥 마커 (지정하면 이전 마커는 지움) */
  markers?: MarkerDef[];
  /** 아군 부대 자동 선택 */
  select?: boolean;
  /** 카메라를 이 지점으로 */
  camera?: { x: number; z: number; dist?: number };
}

export interface StepDef {
  id: string;
  /** 상단 말풍선 (최대 2줄, \n 으로 줄바꿈) */
  text: Txt;
  /** 좌측 상단 체크박스 목표 */
  goal: string;
  check: Check;
  setup?: StepSetup;
  highlight?: Highlight[];
  /** 성공 시 짧은 칭찬 (없으면 랜덤) */
  praise?: string;
  /** 성공 후 추가 안내 ([다음] 버튼으로 넘어감) */
  after?: Txt;
  /** 추가 안내 중 강조할 곳 */
  afterHighlight?: Highlight[];
  /** 튜토리얼 전용 배율 (이 단계에서만) */
  mods?: { staminaDrain?: number; staminaRecover?: number };
  /** 제한 시간(초) — 넘기면 failText 후 이 단계 다시 */
  timeLimit?: number;
  failText?: string;
  /** 스태미나 단계가 바뀔 때마다 '활기참: 전투 효율 90%' 표시 */
  notifyStamina?: boolean;
  /** 화면 구석에 현재 전투 효율(%) */
  showEfficiency?: boolean;
}

export interface ChapterDef {
  id: number;
  title: string;
  desc: string;
  player: { type: UnitTypeId; size: number; x: number; z: number; facing: number };
  camera: { x: number; z: number; dist: number; yaw?: number };
  steps: StepDef[];
  /** 챕터 완료 문구 */
  doneText: string;
}

const E = Math.PI / 2; // 동쪽
const S = Math.PI; // 남쪽

export const CHAPTERS: ChapterDef[] = [
  {
    id: 1,
    title: '기본 조작',
    desc: '카메라 이동·줌·회전, 부대 선택',
    player: { type: 'spear', size: 30, x: 40, z: 140, facing: 0 },
    camera: { x: 40, z: 130, dist: 55 },
    doneText: '기본 조작 완료! 이제 부대에 명령을 내려 볼까요?',
    steps: [
      {
        id: '1-1',
        text: {
          pc: 'WASD 키나 화면 가장자리로 마우스를 옮겨\n카메라를 움직여 보세요.',
          mobile: '한 손가락으로 화면을 끌어\n카메라를 움직여 보세요.',
        },
        goal: '카메라 이동하기',
        check: { kind: 'camMove', dist: 15 },
      },
      {
        id: '1-2',
        text: {
          pc: '마우스 휠로 확대하고 축소해 보세요.',
          mobile: '두 손가락을 벌리거나 오므려\n확대하고 축소해 보세요.',
        },
        goal: '확대·축소하기',
        check: { kind: 'zoomInOut', amount: 6 },
      },
      {
        id: '1-3',
        text: {
          pc: 'Q와 E 키로 카메라를 돌려 보세요.',
          mobile: '두 손가락을 비틀어 카메라를 돌려 보세요.',
        },
        goal: '카메라 90° 돌리기',
        check: { kind: 'rotate', deg: 90 },
      },
      {
        id: '1-4',
        text: '병사들 머리 위의 깃발을 눌러 부대를 선택하세요.\n병사를 직접 눌러도 선택돼요.',
        goal: '창병 부대 선택하기',
        check: { kind: 'select' },
        setup: { camera: { x: 40, z: 130, dist: 50 } },
        highlight: [{ flag: 'player' }],
        after: '아래에 명령창이 열렸어요.\n부대 정보와 명령 버튼이 여기 모여 있어요.',
        afterHighlight: [{ ui: 'panel' }],
      },
      {
        id: '1-5',
        text: { pc: '빈 땅을 눌러 선택을 해제하세요.', mobile: '빈 땅을 탭해 선택을 해제하세요.' },
        goal: '선택 해제하기',
        check: { kind: 'deselect' },
      },
    ],
  },
  {
    id: 2,
    title: '명령 4종',
    desc: '이동 · 대기 · 공격 · 달리기',
    player: { type: 'sword', size: 30, x: 12, z: 140, facing: E },
    camera: { x: 30, z: 140, dist: 60 },
    doneText: '명령 훈련 완료! 마지막으로 스태미나를 배워 봐요.',
    steps: [
      {
        id: '2-1',
        text: '부대를 선택하고 [이동]을 누른 뒤,\n표시된 원을 눌러 보세요.',
        goal: '원까지 이동하기',
        check: { kind: 'arrive', marker: 'm1', ratio: 0.6 },
        setup: { markers: [{ key: 'm1', x: 40, z: 150, r: 7 }] },
        highlight: [{ ui: 'move' }, { marker: 'm1' }],
      },
      {
        id: '2-2',
        text: { pc: '[대기]를 누르고 땅을 드래그해 보세요.\n드래그한 선이 부대의 앞줄이 돼요.', mobile: '[대기]를 누르고 땅을 손가락으로 끌어 보세요.\n끈 선이 부대의 앞줄이 돼요.' },
        goal: '드래그로 진형 갖추기',
        check: { kind: 'holdFormed' },
        setup: { markers: [{ key: 'drag', kind: 'drag', x: 52, z: 162, x2: 66, z2: 162 }], select: true },
        highlight: [{ ui: 'hold' }, { marker: 'drag' }],
        after: '드래그 길이로 진형의 폭을,\n방향으로 부대가 바라볼 쪽을 정할 수 있어요.',
      },
      {
        id: '2-3',
        text: '[대기]로 적 너머의 표시된 위치에 진형을 만들어 보세요.\n대기 명령은 적을 무시하고 진형 갖추기를 우선해요.',
        goal: '적을 지나 원에서 진형 완성',
        check: { kind: 'holdAt', marker: 'm3', radius: 9 },
        setup: {
          resetPlayer: { x: 12, z: 140, facing: E },
          clearEnemies: true,
          enemies: [{ key: 'blocker', type: 'sword', size: 10, x: 42, z: 145.5, facing: S, script: 'passive' }],
          markers: [{ key: 'm3', x: 72, z: 140, r: 8 }],
          select: true,
          camera: { x: 42, z: 140, dist: 62 },
        },
        highlight: [{ ui: 'hold' }, { marker: 'm3' }],
        after: '진형이 60% 이상 갖춰지면, 가까이 온 적과 그때부터 싸워요.\n단, 이동 중에는 방어를 못 하니 적 근처에서 진형을 짜는 건 위험해요.',
      },
      {
        id: '2-4',
        text: '이번엔 [이동]으로 같은 위치를 눌러 보세요.\n이동 명령은 가는 길에 적을 만나면 바로 싸워요.',
        goal: '이동 중 적과 교전하기',
        check: { kind: 'engaged' },
        setup: {
          resetPlayer: { x: 12, z: 140, facing: E },
          clearEnemies: true,
          enemies: [{ key: 'blocker', type: 'sword', size: 10, x: 42, z: 145.5, facing: S, script: 'routOnContact' }],
          markers: [{ key: 'm3', x: 72, z: 140, r: 8 }],
          select: true,
          camera: { x: 42, z: 140, dist: 62 },
        },
        highlight: [{ ui: 'move' }, { marker: 'm3' }],
      },
      {
        id: '2-5',
        text: '[공격]을 누르고 적 궁병의 깃발을 누르세요.\n지정한 적을 최우선으로 쫓아가 공격해요.',
        goal: '적 궁병 무찌르기',
        check: { kind: 'enemyBroken', enemy: 'archer' },
        setup: {
          resetPlayer: { x: 40, z: 135, facing: 0, onlyIfBroken: true },
          clearEnemies: true,
          enemies: [
            { key: 'archer', type: 'archer', size: 10, x: 62, z: 196, facing: S, script: 'hold' },
            { key: 'guard', type: 'spear', size: 10, x: 32, z: 176, facing: S, script: 'hold' },
          ],
          markers: [],
          select: true,
          camera: { x: 48, z: 165, dist: 85 },
        },
        highlight: [{ ui: 'attack' }, { flag: 'archer' }],
        after: '길을 막는 적이 아니면 다른 적은 무시하고 목표만 노려요.',
      },
      {
        id: '2-6',
        text: '[달리기]를 켜고 [이동]으로 깃발까지 가 보세요.\n시간이 얼마 없어요!',
        goal: '30초 안에 깃발 도착',
        check: { kind: 'arrive', marker: 'goal', ratio: 0.6 },
        setup: {
          resetPlayer: { x: 25, z: 112, facing: 0 },
          stamina: 100,
          clearEnemies: true,
          markers: [{ key: 'goal', kind: 'flag', x: 25, z: 172, r: 9 }],
          select: true,
          camera: { x: 25, z: 140, dist: 75 },
        },
        highlight: [{ ui: 'run' }, { ui: 'move' }, { marker: 'goal' }],
        timeLimit: 30,
        failText: '달리기를 켜면 훨씬 빨라져요. 다시 해 볼까요?',
      },
    ],
  },
  {
    id: 3,
    title: '스태미나',
    desc: '지치면 약해지고, 쉬면 회복돼요',
    player: { type: 'spear', size: 30, x: 40, z: 45, facing: E },
    camera: { x: 50, z: 45, dist: 55 },
    doneText: '기본 훈련 완료! 이제 캠페인에서 진짜 전투를 치러 보세요.',
    steps: [
      {
        id: '3-1',
        text: "명령창과 깃발에서 부대의 스태미나를 볼 수 있어요.\n지금은 '생생함' 상태예요.",
        goal: '스태미나 표시 확인',
        check: { kind: 'confirm' },
        setup: { select: true, stamina: 100 },
        highlight: [{ ui: 'stamina' }, { flagStam: 'player' }],
      },
      {
        id: '3-2',
        text: '[달리기]를 켜고 표시된 지점들을 왕복해 보세요.',
        goal: "'숨이참'까지 지치기",
        check: { kind: 'staminaAtMost', efficiency: 0.55 },
        setup: {
          markers: [
            { key: 'a', x: 32, z: 50, r: 6 },
            { key: 'b', x: 76, z: 50, r: 6 },
          ],
          select: true,
        },
        highlight: [{ ui: 'run' }, { marker: 'b' }, { marker: 'a' }],
        mods: { staminaDrain: 3 },
        notifyStamina: true,
      },
      {
        id: '3-3',
        text: '지친 상태로 적과 싸워 보세요.\n평소보다 약하다는 게 느껴질 거예요.',
        goal: '전투 끝내기 (이기든 지든)',
        check: { kind: 'battleOver', enemy: 'raider' },
        setup: {
          staminaMax: 35,
          markers: [],
          enemies: [{ key: 'raider', type: 'sword', size: 10, x: 55, z: 82, facing: S, script: 'attackPlayer' }],
          camera: { x: 52, z: 62, dist: 60 },
        },
        highlight: [{ flag: 'raider' }],
        showEfficiency: true,
        after: '스태미나가 낮으면 공격, 방어, 속도가 모두 떨어져요.\n탈진 상태에선 33%까지 약해져요.',
      },
      {
        id: '3-4',
        text: '[대기]로 진형을 짜고 가만히 쉬어 보세요.\n가만히 있으면 가장 빠르게 회복돼요.',
        goal: "'활기참' 이상으로 회복",
        check: { kind: 'staminaAtLeast', efficiency: 0.9 },
        setup: { resetPlayer: { x: 50, z: 50, facing: E, onlyIfBroken: true }, staminaMax: 35, clearEnemies: true, select: true },
        highlight: [{ ui: 'hold' }, { ui: 'stamina' }],
        mods: { staminaRecover: 3 },
        notifyStamina: true,
        after: '걸어서 이동할 땐 절반 속도로 회복되고,\n싸우는 중에는 회복되지 않아요.',
      },
      {
        id: '3-5',
        text: '습지를 지나서 표시된 지점까지 걸어가 보세요.',
        goal: '습지 건너 도착',
        check: { kind: 'arrive', marker: 'far', ratio: 0.6 },
        setup: {
          resetPlayer: { x: 66, z: 42, facing: S },
          markers: [{ key: 'far', x: 66, z: -14, r: 9 }],
          select: true,
          camera: { x: 66, z: 16, dist: 80 },
        },
        highlight: [{ ui: 'move' }, { marker: 'far' }],
        notifyStamina: true,
        after: '진흙과 습지, 오르막은 스태미나를 더 많이 써요.\n큰 전투 전에는 달리기를 아끼세요!',
      },
    ],
  },
];

export const PRAISES = ['좋아요!', '잘했어요!', '완벽해요!', '훌륭해요!', '바로 그거예요!'];
