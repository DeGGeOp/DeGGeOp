# 졸라맨 토탈워 (Jollaman Total War)

Three.js + TypeScript로 만드는 브라우저 3D 중세 RTS 전투 게임.
모든 캐릭터·무기·지형은 외부 모델 없이 기본 도형으로 절차적으로 생성한다.

## 🎮 플레이

**▶ https://<유저명>.github.io/<저장소명>/**
(이 저장소 기준: https://deggeop.github.io/DeGGeOp/)

`main` 브랜치에 push하면 GitHub Actions가 자동으로 빌드해 GitHub Pages에 배포한다.

## 💻 PC 버전 (Windows)

**⬇ https://github.com/DeGGeOp/DeGGeOp/releases/tag/pc-latest**

- `JollamanTotalWar-x.y.z-portable.exe` — 설치 없이 바로 실행
- `JollamanTotalWar-x.y.z-setup.exe` — 설치형 (시작 메뉴/바탕화면 바로가기)
- 서명되지 않은 exe라 처음 실행 시 Windows SmartScreen 경고가 뜰 수 있음 → *추가 정보 → 실행*
- `main` push 시 `.github/workflows/release-pc.yml` 이 windows-latest 에서 Electron 으로 빌드해 위 릴리스를 갱신
- 로컬 빌드: `npm run dist:win` (결과물 `release/`), 개발 실행: `npm run build && npm run electron`

## 로컬 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 타입체크 + 프로덕션 빌드
```

## 배포 (GitHub Pages)

- `vite.config.ts`의 `base: './'` → 빌드 결과가 모두 상대 경로라 저장소 이름이 바뀌어도 동작
- `.github/workflows/deploy.yml` → `main` push 시 `npm ci` → `npm run build` → `dist/`를 Pages에 배포 (Node 20)
- **최초 1회 설정**: 저장소 *Settings → Pages → Build and deployment → Source* 를 **GitHub Actions** 로 지정
- Actions 탭에서 *Deploy to GitHub Pages* → *Run workflow* 로 수동 배포도 가능

## 폴더 구조

```
src/
├─ main.ts                 진입점 (모바일 확대 방지 포함)
├─ core/                   엔진 공통
│  ├─ Game.ts              메인 루프, 선택·명령·드래그, 일시정지·배속, 자동 품질
│  ├─ Settings.ts          설정(품질 프리셋·연출·조작) + localStorage 저장
│  ├─ Battle.ts            부대/병사 시뮬레이션, 겹침 분리, 병사 피킹
│  ├─ config.ts            ★ 밸런스 값 모음 (병과 스탯, 대형, 전투, 스태미나 단계)
│  ├─ Input.ts             키보드 + 마우스 위치(가장자리 스크롤)
│  ├─ PointerInput.ts      Pointer Events 통합 (탭/드래그/핀치/회전)
│  ├─ Picking.ts           화면 → 지면 광선 교차
│  ├─ RtsCamera.ts         RTS 카메라
│  ├─ SpatialHash.ts       근접 탐색용 공간 분할 그리드
│  └─ Terrain.ts           지형 높이 함수
├─ render/
│  ├─ Renderer.ts          렌더러, 조명, 그림자 (모바일 품질 자동 하향)
│  ├─ MapBuilder.ts        지형, 나무
│  ├─ SoldierRenderer.ts   병사 InstancedMesh 렌더러 (부위별 인스턴싱)
│  └─ Markers.ts           선택 링, 진형 미리보기
├─ units/
│  ├─ Unit.ts              부대: 명령(대기/이동/공격), 진형 완성 판정, 교전
│  ├─ Soldier.ts           병사: 이동, 공격/피격/사망 애니메이션
│  ├─ Formation.ts         직사각형 대형 슬롯 계산, 슬롯 배정
│  ├─ LooseHead.ts         떨어진 머리 (튕김·굴러감)
│  ├─ Stickman.ts / Pose.ts / Weapons.ts / Materials.ts
├─ animations/             ★ 모션 데이터 (새 모션 = defineClip 한 번)
│  ├─ Clip.ts              키프레임 클립, easing, 블렌드 인/아웃, ClipPlayer
│  ├─ locomotion.ts        대기/걷기/달리기/가드 자세 (절차적)
│  ├─ attacks.ts           무기별 공격 클립 (검 3종, 창 3종 …)
│  ├─ reactions.ts         방패 막기, 창대 쳐내기, 피하기, 피격 반응
│  ├─ idle.ts              잔동작 (무기 고쳐잡기, 두리번, 들썩임 …)
│  ├─ death.ts             사망 모션 8종 (넘어짐 물리 + 스프링 래그돌)
│  └─ executions.ts        킬 모션(처형) 5종 — 공격자/희생자 짝 클립 + 위치 이동 + 사망 시점
├─ combat/Melee.ts         근접 명중/피해 판정, 병과 상성, 처형 발동
├─ ai/                     (캠페인 단계) 적 전술 AI
└─ ui/                     깃발, 명령창, HUD, 설정 메뉴·툴바(SettingsMenu), 아이콘, CSS
electron/                  PC(Windows) 버전 진입점 (main.cjs, preload.cjs)
```

## 진행 단계 (개정)

- [x] 1단계: Vite+TS+Three.js 세팅, 맵, RTS 카메라, 졸라맨 + 걷기 애니메이션
- [x] **2단계: 명령 시스템** — 30명 부대·대형, 부대 깃발, 선택, 하단 명령창(대기/이동/공격/달리기/특수능력), 대기 진형 드래그 + 미리보기 + 진형 완성 판정, 기본 근접전(창병·검병, 체력, 사망), InstancedMesh 렌더링, 모바일 입력(Pointer Events, 핀치/회전, 가로 모드 안내)
- [x] 2.1 개선: 둥글통통한 마네킹 외형 (squash & stretch)
- [x] 2.2 개선: 키프레임 모션 시스템(`src/animations/`), 블렌딩·easing, 무기별 공격 3종, 가드 자세·잔동작·옆걸음, 방향별 피격·넉백·방패 막기, 개체별 속도/체격 차이, 창 양손 IK, 거리 LOD
- [x] 2.3 개선: 교전 슬롯 — 적 1명당 공격자 3명(창병 +2) 제한, 붐비는 적 회피로 측면 감싸기, 뒷줄 빈자리 채우기, 창병 2열 찌르기, 지원 자세(밀어주기·방패 들기)
- [x] 2.4 개선: 사망 모션 8종(뒤로·앞으로·옆으로·무릎 꿇고·비틀거리다·주저앉기·날아가기·머리 분리), 맞은 방향 반영, 스프링 래그돌, 머리가 튕기며 굴러감(피 없음), 시체 일정 시간 후 가라앉기 + 최대 시체 수 제한
- [x] PC 버전: Windows exe(Electron, Actions 자동 빌드 → Releases), 설정 메뉴(품질 4단계·자동 품질·연출 토글·시체 수·카메라 속도), 일시정지·배속, 버튼 단축키 표시, 큰 화면 레이아웃
- [x] 2.5 개선: 킬 모션(처형) 5종 — 배 찌르고 발로 차기, 방패로 치고 목 베기(머리 날아감), 방패 강타 후 무릎 꿇리고 내려찍기, 창으로 꿰어 들어 올렸다 내리기, 창으로 넘어뜨리고 내려찍기. 마무리 일격 시 12% 확률, 동시 최대 3건, 카메라 근처만, 설정에서 끄기 가능
- [ ] 3단계: 스태미나 시스템 (소모/회복/5단계 효율, 애니메이션 감속) + 궁병(포물선 화살) + 기병(말, 달리기 돌격 보너스)
- [ ] 4단계: 캠페인 1스테이지 — 소개 → 모병 → 배치 → 전투 → 결과, 적 AI, 승패 판정, localStorage 저장
- [ ] 5단계: 사기/패주, 측면·후방 보너스, 상성 마무리
- [ ] 6단계: 품질 옵션(기기 성능 자동 감지로 병력/효과 조절), 대규모 성능 테스트
- [ ] 7단계: 연출 (먼지, 피격 이펙트, 깃발 펄럭임, 사운드)

## 조작법

### PC
| 입력 | 동작 |
|---|---|
| WASD / 방향키, 화면 가장자리 | 카메라 이동 (Shift: 빠르게) |
| Q / E · 마우스 휠 | 카메라 회전 · 줌 |
| 좌클릭 (깃발/병사) | 부대 선택 · Shift+클릭 추가 · 좌드래그 박스 선택 · Ctrl+A 전체 |
| 명령창 버튼 또는 Z / X / C | 대기 / 이동 / 공격 모드 → 땅·적 클릭 |
| R | 달리기 토글 |
| 우클릭 | 바로 이동 (적 클릭 시 공격) · 우클릭 드래그 = 진형 지정 |
| Esc | 명령 모드 취소 → 선택 해제 → 설정 메뉴 |
| P / Pause | 일시정지 (카메라는 계속 이동 가능) |
| [ / ] | 게임 속도 0.5x · 1x · 2x · 3x |
| F10 / 우상단 ⚙ | 설정 메뉴 (전체 단축키 목록 포함) |
| F11 | 전체화면 (PC 버전) |

### 모바일 (가로 모드)
| 입력 | 동작 |
|---|---|
| 한 손가락 드래그 | 카메라 이동 |
| 두 손가락 핀치 / 비틀기 | 줌 / 회전 |
| 깃발·병사 탭 | 부대 선택 → 하단 명령창 |
| 대기 → 한 손가락 드래그 | 진형 앞줄(폭·방향) 지정 |
| 이동 → 땅 탭 / 공격 → 적 탭 | 명령 실행 |
| 우상단 ⏸ / 1x / ⚙ | 일시정지 / 배속 / 설정 (모바일은 자동 품질 기본 ON) |

### 명령 규칙
- **대기**: 지정한 진형 위치로 걸어가 자리를 잡음. 이동 중엔 적을 무시하고 맞아도 반격하지 않음. 병사 60% 이상이 자기 자리에 오면 *진형 완성* → 이후 슬롯 근처에 온 적과만 교전
- **이동**: 현재 진형 모양을 유지하며 이동, 도중에 적과 접촉하면 즉시 교전 (교전이 끝나면 목적지로 계속)
- **공격**: 적 부대를 향해 걸어서 진격, 마주친 적과 자동 교전, 목표가 전멸하면 대기로 전환
- **달리기**: 켜면 현재 명령을 1.8배 속도로 수행
