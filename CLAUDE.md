# Bake

A software factory. Claude Code 플러그인이다. 설계의 단일 출처는 [docs/SPEC.md](docs/SPEC.md)다.
SPEC과 이 파일이 어긋나면 SPEC이 맞고, 이 파일을 고친다.

코드 작성 원칙은 @AGENTS.md를 따른다.

## 개선 단계

SPEC의 기능은 모두 구현했고 완료 조건 A1–A20를 충족했다([docs/acceptance.md](docs/acceptance.md)). 이제 하는 일은 개선이다.

- 동작을 바꾸는 변경은 SPEC부터 고친다. 새 결정은 §5에 D 번호로 덧붙이고, 확인한 사실은 §9에 반영한다.
- 고친 동작에는 테스트를 먼저 붙인다. 완료 조건 A1–A20를 깨는 변경은 하지 않는다.
- 실제 `claude`로만 확인할 수 있는 변경(무인 실행, launchd, pane)은 scratch 저장소에서 돌려 보고, 결과를 acceptance 기록에 남긴다.
- 지난 기록(F0 spike 등)은 [docs/history/](docs/history/)에 둔다. 지금 동작의 기준은 SPEC이다.

## 지켜야 할 경계

- **팀 저장소는 읽기만 한다.** 팀 저장소의 파일(특히 프로젝트 스킬 `.claude/skills/<skill>/`)을 고치지 않는다(D2).
  팀 층 변경은 `$BAKE_HOME/<project>/proposals/`에 제안서로만 쓴다(D3).
- **데이터는 저장소 밖.** 교정, 실행 기록, 상태는 `$BAKE_HOME`(기본 `~/.bake`)에만 쓴다(D5).
  이 저장소에 교정 기록, 회사 코드 조각, holdout 사례를 커밋하지 않는다(D24).
- **core는 프로젝트를 모른다.** `skills/`, `agents/`, `hooks/`, `lib/`, `mod/`, `bin/`에 프로젝트 이름, 프로젝트 스킬
  이름, 프로젝트 경로를 쓰지 않는다. 프로젝트별 값은 `$BAKE_HOME/adapters/<project>.json`에만 둔다(D14, D43, A7). 스킬 이름이 바뀌면 `bake adapter approve --skill <새 이름>`으로 adapter만 고친다(D115). 이 저장소에는 특정 프로젝트의 adapter를 두지 않는다.
- **회사 코드를 두지 않는다.** 이 저장소와 `$BAKE_HOME` 어디에도 프로젝트 소스 코드를 복사하지 않는다.
  코드는 참조(`path:line-range@sha`)로만 가리킨다(D32).
- **프로젝트 규칙은 프로젝트에.** 프로젝트에 매인 규칙은 bake에 두지 않고, 승인 뒤 그 프로젝트에 draft PR로 낸다(D3, D33).
- **사용자 설정을 건드리지 않는다.** bake 코드는 Claude Code 설정 파일을 쓰지 않는다. 설치와 삭제는 사람이 실행한
  `claude plugin` 명령이 설정을 바꾼다(D6, D42).
- **커밋.** bake 작업은 작업 조각이 테스트와 타입 검사를 통과하면 자동으로 커밋한다(D36). push는 사람이 시킬 때만 한다(remote `cutehackers/bake`, push가 곧 배포다). 버전과 태그, 배포 순서는 [docs/PUBLISH.md](docs/PUBLISH.md).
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
  `lib/node/`에 두고, hook과 `bin/`만 그것을 쓴다. 명령 구현은 `lib/node/commands/`의 기능별 파일(`task.ts`, `spec.ts`,
  `inbox.ts`, `measure.ts` 등)이 `commands`로 내보내고, `index.ts`(registry)가 모은다. dispatch, HELP, boolean 플래그,
  사용법 오류는 모두 registry의 `usage`와 `booleans`에서 나오고, `bin/bake.ts`에는 명령 이름을 쓰지 않는다(D117).
- 실행 맥락은 `lib/context.ts`의 `resolveContext` 하나가 정하고, git과 env는 `lib/node/probe.ts`와 `mod/io.ts`만 읽는다.
  작업 기록 해석은 `lib/record/`, 화면 모델(무엇을 보일지)은 `lib/view/`, 그리기(터미널 줄, SVG)는 `lib/draw/`에 두고,
  mod는 `io.ts`(`$.fs`, `$.process`), `state.ts`(`State` 값 하나와 순수 `reduce`), `effects.ts`(effect 실행과 `$.ui`),
  `view.ts`(State만 보고 그리기)로 나누고 `register.ts`는 연결만 한다. "mtime이 바뀐 때만 읽기"는 `lib/io.ts`의
  `MtimeCache`만 한다. 경계는 `bin/bake check-arch`가 지킨다(D117).
- 이벤트 → 단계 규칙은 `lib/stage.ts` 하나에만 둔다. hook과 mod가 같은 모듈을 쓴다(D18).
- hook은 실패해도 작업을 막지 않는다. `$BAKE_HOME`을 못 쓰거나 예외가 나면 조용히 exit 0(§8, A4).
  예외: `headless.guard`는 막는 것이 목적이다(오류가 나면 막는다).
- 파일마다 쓰는 쪽은 하나(D20). 로그(`*.jsonl`)는 한 줄씩 덧붙이기만, 상태 파일은 임시 파일에 쓰고 rename한다.
- 교정 기록과 inbox 항목은 쓰기 전에 비밀값 패턴을 가리고 코드 블록을 참조로 바꾼다.
- 단계는 추정값이다. 모르면 마지막 단계에 `?`를 붙이고, 지어내지 않는다.

## 문서 쓰는 법

- 문서와 커밋 메시지는 한국어, 다이어그램 라벨과 식별자는 영어.
- SPEC의 주장 표시(`[확인]`, `[결정]`, `[리뷰]`, `[가정]`, `[외부]`)를 지킨다. 실행으로 확인한 사실은 `[확인]`과
  확인 방법(명령, 버전)을 같이 적고, §9에서 해당 항목을 지우거나 결과로 바꾼다.

## 확인 방법

- 고친 bake를 실어 열기: `bin/bake dev`(설치본 대신 이 checkout을 싣는다). 명령 목록은 `bin/bake help`.
- 설치·삭제(D42)를 바꿨으면 임시 `HOME`과 `CLAUDE_CONFIG_DIR`로 `claude plugin install bake --marketplace <checkout>`부터
  `bake remove --purge`까지 돌려 본다. 사용자 설정에는 설치하지 않는다.
- core 변경마다 `bin/bake check-core`(A7)로 프로젝트 이름이 섞이지 않았는지 본다(`npm run check`에 들어 있다).
- import를 바꾸면 `bin/bake check-arch`(D117)로 층 경계를 본다. 규칙은 일곱이다: 순수 `lib/`는 node 내장과 `lib/node/`를
  import하지 않는다, 원시 기록 이벤트는 `lib/record/`와 `lib/node/tasks.ts`만 다룬다, `lib/view`는 `lib/draw`를 모르고 `lib/record`는 둘 다를
  모른다, 맥락용 git과 env는 probe 두 파일만 읽는다, mod의 `$.fs`·`$.process`는 `mod/io.ts`, `$.ui`는 `mod/effects.ts`만 쓰고 모듈 수준 `let`이
  없다, `bin/bake.ts`는 명령을 적지 않고 명령 파일끼리 순환이 없다, 상대 import는 모두 있는 파일을 가리킨다. 위반은
  `<file>:<line>: <rule>: <reason>`을 찍고 실패한다(`npm run check`에 들어 있다).
- `npm run check`: 타입 검사, `test/*.spec.ts`(node:test), `mod/tests/*.test.ts`(`claude plugin test`), core 검사.
  모두 통과해야 커밋한다(D36). mod 타입 검사는 `npm run typecheck:mod`(대화형 세션이 만든 타입이 있을 때).
- node 테스트는 `*.spec.ts`로 이름 짓는다. `*.test.ts`는 `claude plugin test`가 mod 테스트로 읽는다.
