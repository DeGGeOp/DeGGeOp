# 졸라맨 토탈워 (Jollaman Total War)

Three.js + TypeScript로 만드는 브라우저 3D 중세 RTS 전투 게임.
모든 캐릭터·무기·지형은 외부 모델 없이 기본 도형으로 절차적으로 생성한다.

## 🎮 플레이

**▶ https://<유저명>.github.io/<저장소명>/**
(이 저장소 기준: https://deggeop.github.io/DeGGeOp/)

`main` 브랜치에 push하면 GitHub Actions가 자동으로 빌드해 GitHub Pages에 배포한다.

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
│  ├─ Game.ts              메인 루프, 선택·명령·드래그 처리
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
│  ├─ Stickman.ts / Pose.ts / Animations.ts / Weapons.ts / Materials.ts
├─ combat/Melee.ts         근접 명중/피해 판정, 병과 상성
├─ ai/                     (캠페인 단계) 적 전술 AI
└─ ui/                     깃발(Flags), 명령창(CommandPanel), HUD, 아이콘, CSS
```

## 진행 단계 (개정)

- [x] 1단계: Vite+TS+Three.js 세팅, 맵, RTS 카메라, 졸라맨 + 걷기 애니메이션
- [x] **2단계: 명령 시스템** — 30명 부대·대형, 부대 깃발, 선택, 하단 명령창(대기/이동/공격/달리기/특수능력), 대기 진형 드래그 + 미리보기 + 진형 완성 판정, 기본 근접전(창병·검병, 체력, 사망), InstancedMesh 렌더링, 모바일 입력(Pointer Events, 핀치/회전, 가로 모드 안내)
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
| Esc | 명령 모드 취소 / 선택 해제 |

### 모바일 (가로 모드)
| 입력 | 동작 |
|---|---|
| 한 손가락 드래그 | 카메라 이동 |
| 두 손가락 핀치 / 비틀기 | 줌 / 회전 |
| 깃발·병사 탭 | 부대 선택 → 하단 명령창 |
| 대기 → 한 손가락 드래그 | 진형 앞줄(폭·방향) 지정 |
| 이동 → 땅 탭 / 공격 → 적 탭 | 명령 실행 |

### 명령 규칙
- **대기**: 지정한 진형 위치로 걸어가 자리를 잡음. 이동 중엔 적을 무시하고 맞아도 반격하지 않음. 병사 60% 이상이 자기 자리에 오면 *진형 완성* → 이후 슬롯 근처에 온 적과만 교전
- **이동**: 현재 진형 모양을 유지하며 이동, 도중에 적과 접촉하면 즉시 교전 (교전이 끝나면 목적지로 계속)
- **공격**: 적 부대를 향해 걸어서 진격, 마주친 적과 자동 교전, 목표가 전멸하면 대기로 전환
- **달리기**: 켜면 현재 명령을 1.8배 속도로 수행
