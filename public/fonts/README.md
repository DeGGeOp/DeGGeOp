# 폰트 (public/fonts/)

게임이 실행 중에 CDN 을 쓰지 않도록 폰트 파일을 직접 제공한다. 모두 **SIL Open Font License 1.1** (`licenses/`).
파일은 [Fontsource](https://fontsource.org) 패키지의 woff2 조각(유니코드 범위별)을 그대로 복사한 것 — 브라우저는 화면에 쓰인 글자 조각만 내려받는다.

| 글꼴 | 굵기 | 쓰임 |
|---|---|---|
| Song Myung (송명) | 400 | 제목 후보 |
| Hahmlet (함렡) | 600 | 제목 후보 |
| Gowun Batang (고운바탕) | 700 | 제목 후보 |
| Gowun Dodum (고운돋움) | 400 | 작은 라벨·본문 |
| EB Garamond | 500 | 숫자 글꼴 후보 (배포 서브셋은 onum 기능이 없어 줄맞춤 숫자) |
| IM Fell English | 400 | 숫자·골드 — 현재 설정 (기본 숫자가 올드스타일) |

`fonts.css` 의 @font-face 를 고치면 된다. 어떤 글꼴을 쓸지는 `src/config/techtreeStyle.ts` 의 `fonts`.
제목 글꼴이 정해지면 쓰지 않는 후보의 파일은 지워도 된다.
