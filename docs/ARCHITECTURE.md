# bake 코드 구조와 개선 방향

이 문서는 지금 코드가 어떻게 나뉘어 있는지와, 다음에 고칠 구조 문제를 적는다. 동작의 기준은 [SPEC.md](SPEC.md)다.
여기 적은 개선안은 아직 결정이 아니다. 하나씩 착수할 때 SPEC §5에 D 번호로 올리고 테스트부터 붙인다.

기준 commit: `9464cde`. 줄 수는 `wc -l`로 잰 값이다.

## 1. 지금 구조

```
skills/, agents/          모델이 읽는 지시문
hooks/*.ts                Claude Code 이벤트 진입점 (stage-detect, headless-guard 등 10개)
bin/bake.ts               CLI 진입점
mod/*.ts                  workflow pane과 floor (Claude Code mod). 상태(state), 읽기(io), 효과(effects), 화면(view), 연결(register)
lib/*.ts                  순수 함수. node 내장 모듈 없음. mod도 import한다
lib/record/*.ts           작업 기록(events.jsonl) 해석과 투영. 순수 함수
lib/view/*.ts             화면 모델(pane, floor, 진행 요약, 문서 목록). 순수 함수. lib/draw를 import하지 않는다
lib/draw/*.ts             그리기(term, svg, chip). lib/view와 자기 폴더만 import한다
lib/node/*.ts             파일, git, 잠금, 알림 같은 I/O
lib/node/commands/        CLI 명령 구현 (f0.ts–f4.ts, task.ts)
```

지킬 원칙(그대로 둔다):

- `lib/`는 순수 함수, I/O는 `lib/node/`와 진입점에만 둔다. 테스트 가능성이 이 경계에서 나온다.
- 작업 상태는 `tasks/<id>/events.jsonl`에 덧붙이기만 하고, 읽는 쪽은 `foldRecord`(lib/record/fold.ts)로 접는다.
- 이벤트에서 단계를 정하는 규칙은 `lib/stage.ts` 한 곳(D18), spec 위치 계산은 `lib/speclayout.ts` 한 곳(D86).

## 2. 폴더 구조

저장소 폴더마다 무엇을 두고 무엇을 두지 않는지 적는다. 기준 commit `9464cde`에서 `ls`로 확인했다.

```
.claude-plugin/          plugin.json, marketplace.json, icon.png. 배포 정보 (PUBLISH.md)
skills/<name>/           /bake, /bake-note, /bake-retro, /bake-setup 지시문. 코드 없음
agents/<name>.md         bake-specifier, bake-tasker, bake-implementer, bake-reviewer, improver, observer
hooks/
  hooks.json             Claude Code 이벤트 ↔ hook 연결표. 이벤트 이름은 여기에만 쓴다
  <area>-<action>.ts     hook 진입점 (stage-detect.ts, headless-guard.ts …)
bin/
  bake                   셸 진입점
  bake.ts                CLI 진입점
  flock.pl               잠금 보조
mod/
  state.ts               State 값 하나와 순수 reduce(state, msg) → { state, effects }. `$`를 부르지 않는다
  io.ts                  $.fs, $.process 호출과 mod probe. Reader를 $.fs에 맞춘다
  effects.ts             effect 실행, $.ui 호출, 캐시와 floor 타이머를 가진 Runtime
  view.ts                State → UI 요소. `$`를 부르지 않는다
  register.ts            Claude Code 이벤트를 Msg로 바꿔 effects.ts에 넘긴다
  tests/*.test.ts        claude plugin test가 읽는 mod 테스트
lib/
  *.ts                   순수 함수. node 내장 모듈 금지. mod도 import한다
  record/*.ts            작업 기록 해석과 투영(fold, record, status, docs, delivery, progress …)
  view/*.ts              화면 모델(pane, floor, summary, files)
  draw/*.ts              그리기(term, svg, chip)
  node/*.ts              파일, git, 잠금, 알림 I/O
  node/commands/*.ts     CLI 명령 구현
test/
  *.spec.ts              node:test 테스트
  fixtures/              테스트 입력
evals/<YYYY-MM-DD-slug>/ 지시문 평가 사례
docs/
  SPEC.md                설계의 단일 출처
  ARCHITECTURE.md        이 문서
  acceptance.md          완료 조건 확인 기록
  PUBLISH.md             버전, 태그, 배포 순서
  specs/<spec-id>/       spec.md, research/, tasks/ (이 저장소 adapter의 layout)
  history/               지난 기록. 지금 동작의 기준이 아니다
  images/, *.svg         그림
```

두지 않는 것:

- 프로젝트 이름, 팀 스킬 이름, 프로젝트 경로를 `skills/`, `agents/`, `hooks/`, `lib/`, `mod/`, `bin/`에 두지 않는다(D14, D43, A7).
- 교정 기록, 실행 기록, 상태, adapter는 저장소가 아니라 `$BAKE_HOME`에 둔다(D5, D24).
- 빌드 산출물을 두지 않는다. node가 `.ts`를 바로 실행한다(D34).

개선안(§4)을 적용하면 늘어날 폴더와 파일:

```
lib/context.ts, lib/record/*.ts                                 개선1, 개선2
lib/view/*.ts, lib/draw/*.ts                                    개선5
lib/node/commands/<group>.ts                                    개선4 (f0.ts–f4.ts 대신)
mod/state.ts, mod/io.ts, mod/effects.ts, mod/view.ts            개선3
```

## 3. 문제

### 문제1. 같은 사실을 두 곳에서 다르게 계산한다

저장소 루트를 CLI는 현재 worktree(`topLevel(cwd)`, lib/node/project.ts:78@9464cde)로,
mod는 main checkout(`--git-common-dir`의 부모, mod/register.ts:134-139@9464cde)으로 잡는다.
worktree에서 만든 spec을 pane이 main checkout의 없는 경로로 가리키는 버그가 여기서 나왔다.
D86이 spec 위치를 한 곳으로 모은 것처럼, 실행 문맥 전체가 한 곳에서 정해져야 한다.

### 문제2. 작업 기록을 읽는 쪽마다 자기 방식으로 다시 해석한다

`foldRecord`는 `specPath`, `tasksDir`(D68)를 채우지만 pane의 `paneResources`(lib/render.ts:311-322@9464cde)는
이 값을 쓰지 않고 `specId`만 본다. 그래서 프로젝트 스킬 작업은 pane에 문서가 보이지 않는다.
pane, floor, CLI가 같은 투영(projection)을 공유하지 않아 생긴 어긋남이다.

### 문제3. `mod/register.ts`(937줄@9464cde)에 상태, I/O, 화면이 섞여 있다

모듈 전역 가변 변수가 20개쯤 있다(`task`, `taskMtime`, `specPath`, `specMtime`, `specText`, `picked`, `awaitTask`,
`floor`, `floorSig` …). 어떤 이벤트가 어떤 변수를 바꾸는지 함수마다 흩어져 있어, 순서 버그를 node 테스트로 잡기 어렵다.
지금 mod 테스트는 `claude plugin test`(mod/tests)에만 기댄다.

### 문제4. 명령 파일이 기능이 아니라 개발 단계로 나뉜다

`lib/node/commands/f0.ts`–`f4.ts`는 만든 단계(F0–F4)의 이름이다. `f1.ts`는 1077줄, `f2.ts` 624줄, `f0.ts` 486줄이다.
`spec new`나 `handoff`가 어느 파일에 있는지 이름으로 알 수 없다.

### 문제5. `lib/render.ts`(640줄)에 화면 모델과 그리기가 섞여 있다

`paneModel`, `progressSummary`, `paneResources` 같은 화면 모델과 `renderLines`, `renderSvg`, `resourceChip` 같은
출력 형식이 한 파일에 있다. 동작(무엇을 보일지)과 형식(어떻게 그릴지)을 따로 테스트하기 어렵다.

### 문제6. 파일 읽기 인터페이스가 둘이다

`lib/node`는 node `fs`를, mod는 `$.fs`를 쓴다. "mtime이 바뀔 때만 spec.md를 읽는다" 같은 규칙이
mod 안(refreshSpec, floorSpecTitle)에 두 번 따로 있다(mod/register.ts:255-278, 465-480@9464cde).

## 4. 개선안

### 개선1. 실행 문맥 해석 `lib/context.ts` (문제1)

```ts
// 순수 함수. 진입점은 git 출력과 환경 변수만 읽어 넘긴다.
resolveContext(raw: { cwd, toplevel, gitCommonDir, env, record?: TaskView, adapters }): {
  repo: string        // 기록의 repo → 세션 toplevel → main checkout 순
  mainRepo: string
  home: string        // BAKE_HOME 또는 HOME/.bake
  project: string | null
  adapter: Adapter | null
}
```

CLI(`lib/node/project.ts`), hook, mod가 모두 이 함수를 거친다. `bake spec new`가 쓰는 `spec` 줄에 `repo`를 남기면
기록만으로 어느 worktree의 spec인지 안다.

### 개선2. 작업 기록 투영 모음 (문제2)

`foldRecord` 옆에 읽는 쪽이 공유할 순수 투영을 둔다.

| 모듈 | 내놓는 것 | 쓰는 곳 |
| --- | --- | --- |
| `lib/record/fold.ts` `foldRecord` | `TaskView` (지금 그대로) | 전부 |
| `lib/record/docs.ts` `workflowDocs` | 작업의 문서 목록(spec, brief, breakdown, task 파일, research, named, 기록 폴더), 각 항목의 `kind: file\|dir` | pane, `bake task docs` |
| `lib/record/delivery.ts` | 브랜치, PR, 끝난 이유 | pane, floor, `bake task list` |
| `lib/record/progress.ts` | 단계 진행 요약 (`progressSummary`를 옮김) | pane, floor |

규칙: 기록을 해석하는 코드는 이 모듈들에만 둔다. 화면과 CLI는 투영 결과를 받아 그리기만 한다.
`workflowDocs`의 상세는 spec `2026-11-24-pane-workflow-docs`에서 정한다.

### 개선3. mod를 상태, I/O, 화면 세 층으로 (문제3)

```
mod/state.ts     State 하나와 순수 reduce(state, msg) → { state, effects[] }
mod/io.ts        $.fs, $.process 호출. 각 함수는 throw하지 않는다 (§8, A4)
mod/effects.ts   effect를 실행하고 결과를 Msg로 reduce에 돌려준다. $.ui 호출은 여기만
mod/view.ts      State → UI 요소. I/O 없음
mod/register.ts  Claude Code 이벤트를 Msg로 바꿔 넘긴다
```

`reduce`는 무엇을 읽어야 하는지(`effects`)만 돌려주고 직접 읽지 않는다. 그러면 이벤트 순서 경우를
node:test(`test/*.spec.ts`)로 확인할 수 있다. D16(타이머 없음, 자기 세션 이벤트에만 읽기)은 `reduce`가 지킨다.

### 개선4. 명령을 기능별 파일로 (문제4)

`lib/node/commands/`를 `task.ts`, `spec.ts`, `adapter.ts`, `handoff.ts`, `inbox.ts`, `stage.ts`, `setup.ts`처럼
명령 묶음별로 나눈다. 동작은 바꾸지 않는다. CLAUDE.md와 D45가 `f0.ts`–`f4.ts`를 이름으로 적으므로 SPEC부터 고친다.

### 개선5. 화면 모델과 그리기 분리 (문제5)

`lib/render.ts`를 화면 모델(`lib/view/*.ts`: 무엇을 보일지)과 그리기(`lib/draw/term.ts`, `svg.ts`, `chip.ts`)로 나눈다.
테스트는 화면 모델에 두고, 그리기는 스냅샷 몇 개로 충분하다.

### 개선6. 읽기 인터페이스 하나 (문제6)

```ts
// lib/types.ts
export interface Reader { stat(path: string): Promise<number | null>; read(path: string): Promise<string> }
```

mtime 캐시(`readIfChanged`)를 `lib/`에 한 번 두고, node 쪽은 `fs`로, mod 쪽은 `$.fs`로 `Reader`를 만든다.

## 5. 순서

| 순서 | 개선 | 이유 |
| --- | --- | --- |
| 1 | 개선1, 개선2(`workflowDocs`) | 지금 보이는 버그(pane 문서 누락, worktree 경로)의 원인. pane-workflow-docs spec과 같이 간다 |
| 2 | 개선3 | 개선2를 mod에 붙일 때 전역 변수가 더 늘지 않게 한다 |
| 3 | 개선6 | 개선3의 `mod/io.ts`와 같이 하면 싸다 |
| 4 | 개선5, 개선4 | 동작 변화 없음. 해당 파일을 고칠 일이 생길 때 같이 한다 |

각 단계는 `npm run check`(타입 검사, node 테스트, mod 테스트, `bin/bake check-core`)를 통과해야 commit한다(D36).
완료 조건 A1–A20를 깨지 않는다.

## 6. 확인하지 않은 것

- `lib/specblocks.ts`(734줄), `lib/headless.ts`(415줄), `lib/node/commands/f1.ts` 내부는 읽지 않았다. 나눌 경계는 착수할 때 다시 본다.
- mod 전역 변수 수는 `mod/register.ts` 상단(30–80줄@9464cde)을 읽고 센 대략값이다.
