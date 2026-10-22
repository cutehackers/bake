# bake

private software factory. Claude Code 플러그인이다. 설계의 단일 출처는 [docs/SPEC.md](docs/SPEC.md)다.
SPEC과 이 파일이 어긋나면 SPEC이 맞고, 이 파일을 고친다.

## 지금 상태

- 단계: F0 전(코드 없음). 첫 이정표는 F0 전체 + F2 최소판(SPEC D12, §11, A1–A8).
- §9의 F0 확인 항목은 spike로 검증했다(2026-10-22). 결과와 F0 작업 목록: [docs/spikes/f0-verification.md](docs/spikes/f0-verification.md).

## 지켜야 할 경계

- **팀 저장소는 읽기만 한다.** sgp-981-app 등 팀 저장소의 파일(특히 `.claude/skills/ship`)을 고치지 않는다(D2).
  팀 층 변경은 `$BAKE_HOME/<project>/proposals/`에 제안서로만 쓴다(D3).
- **데이터는 저장소 밖.** 교정, 실행 기록, 상태는 `$BAKE_HOME`(기본 `~/.bake`)에만 쓴다(D5).
  이 저장소에 교정 기록, 회사 코드 조각, holdout 사례를 커밋하지 않는다(D24).
- **core는 프로젝트를 모른다.** `skills/`, `agents/`, `hooks/`, `lib/`, `mod/`, `bin/`에 프로젝트 이름, 팀 스킬 이름
  (`ship` 포함), 프로젝트 경로를 쓰지 않는다. 프로젝트별 값은 `adapters/<project>.json`에만 둔다(D14, A7).
- **설정 파일을 건드리지 않는다.** `~/.claude/settings.json` 등에 쓰지 않는다. bake는 `claude --plugin-dir`로만 켠다(D6).
- **bake 자신의 변경은 사람이 승인한다.** 이 저장소에서는 자동 커밋·push·PR(D19)을 적용하지 않는다(D10).
  커밋은 요청받았을 때만 하고, 이 저장소는 로컬 전용이라 push하지 않는다(remote 없음).

## 용어와 이름

- 단계 이름은 SPEC §4.5의 stage id 13개만 쓴다. 표시 라벨("Spec review")은 adapter `graph`에만 둔다.
- hook은 `<area>.<action>`으로 부르고 파일은 `hooks/<area>-<action>.js`다. Claude Code 이벤트 이름은 연결표에만 쓴다.
- 스킬: `/bake`(기본 workflow), `/bake-note`(교정 기록), `/bake-retro`(회고). 한 개념에 한 용어(D11).
- adapter 필드는 SPEC §4.9 표에만 정의한다. 새 필드가 필요하면 SPEC부터 고친다.

## 구현 규칙

- 언어: hook, `lib/`, mod는 Node(`node` v26, 외부 의존성 없이 시작). adapter는 JSON.
- 이벤트 → 단계 규칙은 `lib/stage.js` 하나에만 둔다. hook과 mod가 같은 모듈을 쓴다(D18).
- hook은 실패해도 작업을 막지 않는다. `$BAKE_HOME`을 못 쓰거나 예외가 나면 조용히 exit 0(§8, A4).
  예외: F1의 `headless.guard`는 막는 것이 목적이다.
- 파일마다 쓰는 쪽은 하나(D20). 로그(`*.jsonl`)는 한 줄씩 덧붙이기만, 상태 파일은 임시 파일에 쓰고 rename한다.
- 교정 기록과 inbox 항목은 쓰기 전에 비밀값 패턴을 가린다.
- 단계는 추정값이다. 모르면 마지막 단계에 `?`를 붙이고, 지어내지 않는다.

## 문서 쓰는 법

- 문서와 커밋 메시지는 한국어, 다이어그램 라벨과 식별자는 영어.
- SPEC의 주장 표시(`[확인]`, `[결정]`, `[리뷰]`, `[가정]`, `[외부]`)를 지킨다. spike로 확인한 사실은 `[확인]`과
  확인 방법(명령, 버전)을 같이 적고, §9에서 해당 항목을 지우거나 결과로 바꾼다.

## 확인 방법

- 플러그인을 켜고 열기: `claude --plugin-dir ~/workspace/bake` (F0에 `bin/bake`가 생기면 그것을 쓴다).
- A7 검사 스크립트가 생기면 core 변경마다 돌린다.
