# Changelog

bake의 배포 기록이다. 버전 규칙과 배포 순서는 [docs/PUBLISH.md](docs/PUBLISH.md)에 있다.

## 0.2.3 (2026-10-23)

첫 태그 배포다. 플러그인 동작은 0.2.2와 같다.

- 문서: 영문 README와 한국어 README(`README-ko.md`), 구조·작업 흐름·스킬별 흐름 그림, 사용 예.
- 문서: 사용자 문서는 `/bake` 기준으로 설명한다. 다른 workflow 스킬을 따라가는 adapter는 고급 기능으로 한 줄만 남겼다.
- 문서: 버전 관리와 배포 순서(`docs/PUBLISH.md`), 이 변경 기록.

## 0.2.2 이전

태그 없이 배포했다. 주요 변경은 git 기록에 있다.

- 0.2.2: pane 리뷰 지적 반영. 터미널 줄바꿈, 밝은 테마 대비, 재작업 표시, PR이 열리면 handoff가 내 차례가 된다.
- 0.2.1: pane을 다시 그렸다(지금 카드, 경로와 step N of M, 다섯 묶음, 내 차례 표시).
- 0.2.0: marketplace 한 줄 설치, `bake setup`·`bake remove`, adapter를 `~/.bake/adapters`로.
