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

## 폴더 구조 (최종 목표)

```
src/
├─ main.ts                 진입점
├─ core/                   엔진 공통
│  ├─ Game.ts              메인 루프, 씬/시스템 조립
│  ├─ Input.ts             키보드·마우스 상태
│  ├─ RtsCamera.ts         RTS 카메라 (WASD, Q/E, 휠, 가장자리 스크롤)
│  ├─ Terrain.ts           지형 높이 함수 (렌더/이동 공용)
│  └─ SpatialHash.ts       (3·7단계) 근접 탐색용 공간 분할 그리드
├─ render/                 렌더링
│  ├─ Renderer.ts          WebGLRenderer, 조명, 그림자
│  ├─ MapBuilder.ts        지형 메시, 나무(InstancedMesh)
│  ├─ InstancedSoldiers.ts (7단계) 신체 부위별 InstancedMesh
│  └─ Effects.ts           (8단계) 먼지, 피격 이펙트
├─ units/                  병사·부대
│  ├─ Pose.ts              관절 각도 묶음 (애니메이션 ↔ 렌더 분리)
│  ├─ Animations.ts        절차적 포즈 함수 (대기/걷기/달리기/…)
│  ├─ Stickman.ts          졸라맨 관절 리그
│  ├─ Weapons.ts           검·방패·창·활·기병창
│  ├─ Materials.ts         공유 재질, 팀 색상
│  ├─ Soldier.ts           병사 1명 (이동 + 애니메이션)
│  ├─ Unit.ts              (2단계) 30명 부대
│  ├─ Formation.ts         (2단계) 직사각형 대형 슬롯 계산
│  └─ UnitTypes.ts         (3·4단계) 병과별 스탯
├─ combat/                 (3~5단계) 근접/원거리 전투, 투사체, 사기
├─ ai/                     (6단계) 적 전술 AI
└─ ui/                     HUD, 선택 박스, 하단 부대 카드
```

## 진행 단계

- [x] 1단계: Vite+TS+Three.js 세팅, 맵, RTS 카메라, 졸라맨 1명 + 걷기 애니메이션
- [ ] 2단계: 30명 부대, 대형 이동, 선택/우클릭 이동
- [ ] 3단계: 근접 전투(검병 vs 창병), 체력, 사망 애니메이션
- [ ] 4단계: 궁병(투사체), 기병(돌격), 병과 상성
- [ ] 5단계: 사기/패주, 측면 보너스
- [ ] 6단계: 적 AI, 승패 판정, 하단 부대 UI
- [ ] 7단계: InstancedMesh 최적화, 대규모 성능 테스트
- [ ] 8단계: 연출(먼지, 피격, 깃발, 사운드)

## 조작법 (현재: 1단계)

| 키 | 동작 |
|---|---|
| WASD / 방향키 | 카메라 이동 (Shift: 빠르게) |
| Q / E | 카메라 회전 |
| 마우스 휠 | 줌 (가까울수록 시점이 낮아짐) |
| 화면 가장자리 | 스크롤 |
| 1 / 2 / 3 | 졸라맨 대기 / 걷기 / 달리기 |
| T | 무기 변경 (검+방패 → 창 → 활 → 기병창 → 맨손) |
| F | 카메라 추적 토글 |
