# Changelog

bake의 배포 기록이다. 버전 규칙과 배포 순서는 [docs/PUBLISH.md](docs/PUBLISH.md)에 있다.

## 0.3.2 (2026-10-26)

- 추가: MIT 라이선스(`LICENSE`, `plugin.json`의 `license`)와 플러그인 아이콘(`.claude-plugin/icon.png`). 플러그인 동작은 0.3.1과 같다.

## 0.3.1 (2026-10-26)

- 바뀜: `bake doctor`가 맨 위에 버전(`bake 0.3.1`)을 보여 주고, 항목을 이 PC와 이 프로젝트 두 묶음으로 정렬한다. 홈 폴더 아래 경로는 `~`로 줄인다. 항목과 문구는 그대로다.

## 0.3.0 (2026-10-26)

- 추가: 대화형 `/bake`도 작업 기록을 남긴다(D45). `bake task new|bind|unbind|end|list`. 다른 세션이 `bake task bind <id>`로 같은 작업을 이어 쓴다.
- 추가: spec 하나가 폴더 하나다(`specs/<날짜>-<slug>/`). `bake spec new|mark|list`로 상태와 PR을 기록한다(D44).
- 추가: 첫 `/bake`의 adapter 승인에서 검증 명령, spec 위치(user 또는 project), 무인 실행 세 가지를 묻는다. `bake adapter approve`가 답을 플래그로 받는다.
- 추가: `tick`이 하루 한 번 다시 만들 수 있는 파일(`state/`, `verify/`, `tick.log`)만 정리한다. 기록과 사람의 결정은 지우지 않는다.
- 추가: `bake remove --purge`가 지우기 전에 사람이 만든 파일의 경로와 개수를 보여 준다.
- 바뀜: pane은 세션이 아니라 작업 기록을 그린다. 다른 세션이 이어 간 작업은 `Continued in session …`으로 보이고, 전체는 `/bake-floor`에서 본다.
- 바뀜: 회사 문서(Jira, Confluence)는 본문을 옮기지 않고 출처 링크와 요약만 남긴다.
- 수정: pane이 adapter를 `~/.bake/adapters`에서 읽는다. 전에는 모든 프로젝트에 기본 그래프를 썼다.
- 수정: `tick`이 대화형 작업을 실패로 보지 않고 `manual`로 둔다.
- 문서: README에 pane 화면, 3단계 설치, Project Configuration, 시나리오 6개.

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
