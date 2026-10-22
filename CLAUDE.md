# bake

private software factory. Claude Code 플러그인이다. 설계의 단일 출처는 [docs/SPEC.md](docs/SPEC.md)다.
SPEC과 이 파일이 어긋나면 SPEC이 맞고, 이 파일을 고친다.

## 지금 상태

- 단계: F0–F4 구현(2026-10-22). 명령 목록은 `node bin/bake.ts help`.
- §9의 F0 확인 항목 spike 결과: [docs/spikes/f0-verification.md](docs/spikes/f0-verification.md).

## 지켜야 할 경계

- **팀 저장소는 읽기만 한다.** sgp-981-app 등 팀 저장소의 파일(특히 `.claude/skills/ship`)을 고치지 않는다(D2).
  팀 층 변경은 `$BAKE_HOME/<project>/proposals/`에 제안서로만 쓴다(D3).
- **데이터는 저장소 밖.** 교정, 실행 기록, 상태는 `$BAKE_HOME`(기본 `~/.bake`)에만 쓴다(D5).
  이 저장소에 교정 기록, 회사 코드 조각, holdout 사례를 커밋하지 않는다(D24).
- **core는 프로젝트를 모른다.** `skills/`, `agents/`, `hooks/`, `lib/`, `mod/`, `bin/`에 프로젝트 이름, 팀 스킬 이름
  (`ship` 포함), 프로젝트 경로를 쓰지 않는다. 프로젝트별 값은 `adapters/<project>.json`에만 둔다(D14, A7).
- **회사 코드를 두지 않는다.** 이 저장소와 `$BAKE_HOME` 어디에도 프로젝트 소스 코드를 복사하지 않는다.
  코드는 참조(`path:line-range@sha`)로만 가리킨다(D32).
- **프로젝트 규칙은 프로젝트에.** 프로젝트에 매인 규칙은 bake에 두지 않고, 승인 뒤 그 프로젝트에 draft PR로 낸다(D3, D33).
- **사용자 설정을 건드리지 않는다.** `~/.claude/settings.json`에 쓰지 않는다. 터미널은 `claude --plugin-dir`, Desktop은
  프로젝트별 local scope 설치(`.claude/settings.local.json`, gitignore된 프로젝트만)로 켠다(D6).
- **커밋.** bake 구현 작업은 작업 조각이 테스트와 타입 검사를 통과하면 자동으로 커밋한다(D36). push하지 않는다(remote 없음).
  하네스가 스스로 규칙을 바꾸는 변경(승격, self-improvement)은 사람이 승인한다(D10). 이 저장소에는 D19를 적용하지 않는다.

## 용어와 이름

- 단계 이름은 SPEC §4.5의 stage id 13개만 쓴다. 표시 라벨("Spec review")은 adapter `graph`에만 둔다.
- hook은 `<area>.<action>`으로 부르고 파일은 `hooks/<area>-<action>.ts`다. Claude Code 이벤트 이름은 연결표에만 쓴다.
- 스킬: `/bake`(기본 workflow), `/bake-note`(교정 기록), `/bake-retro`(회고). 한 개념에 한 용어(D11).
- adapter 필드는 SPEC §4.9 표에만 정의한다. 새 필드가 필요하면 SPEC부터 고친다.

## 구현 규칙

- 언어: hook, `lib/`, mod, `bin/`은 TypeScript(D34). 빌드 없이 `node` v26이 `.ts`를 바로 실행한다.
  타입 표기만 지워지는 문법만 쓴다(TS `enum`, `namespace`, parameter property 금지). import는 `.ts` 확장자까지 쓴다.
  런타임 의존성은 두지 않고, 개발 의존성은 `typescript` 하나다. adapter는 JSON.
- `lib/*.ts`는 mod에서도 import하므로 node 내장 모듈을 쓰지 않는 순수 함수로 둔다. 파일·git·잠금은
  `lib/node/`에 두고, hook과 `bin/`만 그것을 쓴다. 명령 구현은 `lib/node/commands/f0.ts`–`f4.ts`.
- 이벤트 → 단계 규칙은 `lib/stage.ts` 하나에만 둔다. hook과 mod가 같은 모듈을 쓴다(D18).
- hook은 실패해도 작업을 막지 않는다. `$BAKE_HOME`을 못 쓰거나 예외가 나면 조용히 exit 0(§8, A4).
  예외: F1의 `headless.guard`는 막는 것이 목적이다.
- 파일마다 쓰는 쪽은 하나(D20). 로그(`*.jsonl`)는 한 줄씩 덧붙이기만, 상태 파일은 임시 파일에 쓰고 rename한다.
- 교정 기록과 inbox 항목은 쓰기 전에 비밀값 패턴을 가리고 코드 블록을 참조로 바꾼다.
- 단계는 추정값이다. 모르면 마지막 단계에 `?`를 붙이고, 지어내지 않는다.

## 문서 쓰는 법

- 문서와 커밋 메시지는 한국어, 다이어그램 라벨과 식별자는 영어.
- SPEC의 주장 표시(`[확인]`, `[결정]`, `[리뷰]`, `[가정]`, `[외부]`)를 지킨다. spike로 확인한 사실은 `[확인]`과
  확인 방법(명령, 버전)을 같이 적고, §9에서 해당 항목을 지우거나 결과로 바꾼다.

## 확인 방법

- 플러그인을 켜고 열기: `claude --plugin-dir ~/workspace/bake` (F0에 `bin/bake`가 생기면 그것을 쓴다).
- A7 검사 스크립트가 생기면 core 변경마다 돌린다.
- `npm run check`: 타입 검사, `test/*.spec.ts`(node:test), `mod/tests/*.test.ts`(`claude plugin test`), core 검사.
  모두 통과해야 커밋한다(D36). mod 타입 검사는 `npm run typecheck:mod`(대화형 세션이 만든 타입이 있을 때).
- node 테스트는 `*.spec.ts`로 이름 짓는다. `*.test.ts`는 `claude plugin test`가 mod 테스트로 읽는다.
