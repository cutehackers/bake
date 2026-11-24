# bake 코드 구조

이 문서는 코드가 어떻게 나뉘어 있는지와, 그 구조를 정한 이유가 된 문제를 적는다. 동작의 기준은 [SPEC.md](SPEC.md)다.
§1, §2, §4는 SPEC 결정 115번(D115)으로 개편한 뒤의 구조를 지은 대로 적는다. §3은 개편 전 기준 commit `9464cde`에서 잰
문제이고, 기록으로 남긴다. 줄 수는 `wc -l`로 잰 값이다. 개편의 근거와 수용 조건은 `docs/specs/2026-11-24-arch-restructure/spec.md`다.

## 1. 구조

```
skills/, agents/          모델이 읽는 지시문
hooks/*.ts                Claude Code 이벤트 진입점 (stage-detect, headless-guard 등 10개)
bin/bake.ts               CLI 진입점. 명령은 registry에서 찾고, 명령 이름을 적지 않는다
mod/*.ts                  workflow pane과 floor (Claude Code mod). 읽기(io), 상태(state), 실행(effects), 화면(view), 연결(register)
lib/*.ts                  순수 함수. node 내장 모듈 없음. mod도 import한다
lib/context.ts            실행 맥락(home, key, adapter, 저장소 루트, remote, 폴더)을 정하는 resolveContext
lib/io.ts                 읽기 인터페이스 Reader와 MtimeCache, 공유 loader
lib/record/*.ts           작업 기록(events.jsonl) 해석과 투영. 순수 함수
lib/view/*.ts             화면 모델(pane, floor, 진행 요약, 문서 목록). 순수 함수. lib/draw를 import하지 않는다
lib/draw/*.ts             그리기(term, svg, chip). lib/view와 자기 폴더만 import한다
lib/node/*.ts             파일, git, 잠금, 알림 같은 I/O. 맥락용 git과 env는 probe.ts만 읽는다
lib/node/commands/*.ts    CLI 명령. 기능별 파일이 commands를 내보내고 index.ts(registry)가 모은다
```

지킬 원칙:

- `lib/`는 순수 함수, I/O는 `lib/node/`와 진입점에만 둔다. 테스트 가능성이 이 경계에서 나온다.
- 작업 상태는 `tasks/<id>/events.jsonl`에 덧붙이기만 하고, 해석은 `lib/record/`에서만 한다. 나머지는 투영(`TaskRecord`)만 받는다.
- 이벤트에서 단계를 정하는 규칙은 `lib/stage.ts` 한 곳(D18), spec 위치 계산은 `lib/speclayout.ts` 한 곳(D86),
  실행 맥락은 `resolveContext` 한 곳, "mtime이 바뀐 때만 읽기"는 `MtimeCache` 한 곳이다.
- 이 경계는 `bin/bake check-arch`가 import 그래프로 지킨다(§4 개선7). `npm run check`가 부른다.

## 2. 폴더 구조

저장소 폴더마다 무엇을 두고 무엇을 두지 않는지 적는다. D115 개편 뒤 `ls`로 확인했다.

```
.claude-plugin/          plugin.json, marketplace.json, icon.png. 배포 정보 (PUBLISH.md)
skills/<name>/           /bake, /bake-note, /bake-retro, /bake-setup 지시문. 코드 없음
agents/<name>.md         bake-specifier, bake-tasker, bake-implementer, bake-reviewer, improver, observer
hooks/
  hooks.json             Claude Code 이벤트 ↔ hook 연결표. 이벤트 이름은 여기에만 쓴다
  <area>-<action>.ts     hook 진입점 (stage-detect.ts, headless-guard.ts …)
bin/
  bake                   셸 진입점
  bake.ts                CLI 진입점. registry로 dispatch, HELP, 플래그 해석을 한다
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
  context.ts             resolveContext: probe가 모은 사실에서 실행 맥락을 정한다
  io.ts                  Reader, MtimeCache, 작업 기록·spec 제목·상태·adapter를 읽는 공유 loader
  record/*.ts            작업 기록 해석과 투영(fold, record, status, docs, delivery, progress, activity, lines, files)
  view/*.ts              화면 모델(pane, floor, summary, files)
  draw/*.ts              그리기(term, svg, chip)
  node/*.ts              파일, git, 잠금, 알림 I/O. probe.ts는 맥락용 git과 env를 읽고 해석하지 않는다
  node/archcheck.ts      check-arch 규칙
  node/commands/*.ts     CLI 명령. index.ts(registry), types.ts(Command), 기능별 파일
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
  images/, *.svg         그림. images/render-pane.ts는 pane 그림을 lib/view와 lib/draw로 그린다
```

두지 않는 것:

- 프로젝트 이름, 팀 스킬 이름, 프로젝트 경로를 `skills/`, `agents/`, `hooks/`, `lib/`, `mod/`, `bin/`에 두지 않는다(D14, D43, A7).
- 교정 기록, 실행 기록, 상태, adapter는 저장소가 아니라 `$BAKE_HOME`에 둔다(D5, D24).
- 빌드 산출물을 두지 않는다. node가 `.ts`를 바로 실행한다(D34).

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

## 4. 개편한 구조

§3의 문제마다 같은 규칙을 한 곳에만 두는 구조로 풀었다(D115). 차례는 개선6, 1, 2, 5, 3, 4 순서였고 차례마다 commit
하나다. 명령 이름, 플래그, 종료 코드, 출력 글, 파일 형식, 화면은 그대로이고, 사람이 고른 예외(spec gate O6, O7)만 바뀌었다.

### 개선1. 실행 맥락은 `resolveContext` 하나 (문제1)

`lib/context.ts`의 순수 함수 `resolveContext(facts: ContextFacts): Context | null`이 home, key, adapter, 저장소 루트
(`cwdTop`, `mainRepo`), remote, 폴더(`dirs`)를 정한다. 사실(env 네 개, git 세 답, adapter 목록, 필요하면 `project.json`)은
probe 두 파일만 모은다. node는 `lib/node/probe.ts`(`probeCwd`, `probeKey`), mod는 `mod/io.ts`다. probe는 해석하지 않는다.
hook과 명령은 `lib/node/project.ts`의 `resolveProject`, `resolveProjectByKey`를 거쳐, mod는 `mod/effects.ts`에서 같은
함수를 부른다. 저장소 루트는 `repoFor`가 기록의 `repo` → 세션 toplevel → main checkout 순서로 고른다.
`selectAdapter`, `projectKey`, `pickRepo`는 `lib/context.ts`만 부른다.

### 개선2. 작업 기록 해석은 `lib/record/` (문제2)

원시 이벤트를 받는 함수는 `lib/record/`에만 있다. `lib/node/tasks.ts`가 기록 파일을 읽어 `TaskRecord` 투영으로 넘기고,
pane, floor, tick, stagefile, hook, CLI는 투영의 필드만 읽는다.

| 모듈 | 내놓는 것 |
| --- | --- |
| `lib/record/fold.ts` | `parseEvents`, `foldRecord` → `TaskView`, 제목과 목록 줄 |
| `lib/record/record.ts` | `TaskRecord`: 작업 하나의 투영 묶음 |
| `lib/record/status.ts` | `computeStatus`: 무인 작업의 상태와 다음 동작 |
| `lib/record/docs.ts` | `workflowDocs`: 작업의 문서 목록(D114) |
| `lib/record/delivery.ts` | 배달 판정(`touched`, `hasPrOrSuccess`, `needsCleanup`) |
| `lib/record/progress.ts`, `activity.ts` | 마지막 시작 뒤의 진행, 실행 횟수와 토큰 |
| `lib/record/lines.ts`, `files.ts` | 기록 줄 만들기, 기록 파일 이름(`events.jsonl`)과 경로 |

### 개선3. mod는 io, state, effects, view (문제3)

```
mod/state.ts     State 값 하나와 순수 reduce(state, msg) → { state, effects[] }. 모듈 수준 let 없음
mod/io.ts        $.fs, $.process 호출과 mod probe. 각 함수는 throw하지 않는다 (§8, A4)
mod/effects.ts   effect를 실행하고 결과를 Msg로 reduce에 돌려준다. $.ui 호출은 여기만
mod/view.ts      State → UI 요소. lib/view와 lib/draw를 쓴다. `$`를 부르지 않는다
mod/register.ts  Claude Code 이벤트를 Msg로 바꿔 넘긴다. 연결만 한다
```

`reduce`는 무엇을 읽어야 하는지(`effects`)만 돌려주고 직접 읽지 않는다. 그래서 이벤트 순서 경우를
node:test(`test/mod-view.spec.ts` 등)로 확인한다. D16(타이머 없음, 자기 세션 이벤트에만 읽기)은 `reduce`가 지킨다.

### 개선4. 명령은 기능별 파일과 registry 하나 (문제4)

`lib/node/commands/`의 파일마다 `commands: Command[]`(`{ name, usage, booleans, run }`)를 내보낸다.

| 파일 | 명령 |
| --- | --- |
| `task.ts` | task, add, tick, run-task, retry, tasks |
| `spec.ts` | spec |
| `adapter.ts` | adapter |
| `inbox.ts` | ask, answer, open, inbox |
| `delivery.ts` | verify, push-gate, handoff |
| `stage.ts` | stage, route |
| `diag.ts` | check-core, doctor, paths |
| `learn.ts` | note, retro, collect |
| `measure.ts` | metrics, gates, eval, case, improve |
| `monitor.ts`, `notifier.ts` | monitor, notifier |
| `setup.ts`, `launchd.ts` | setup, remove, dev, agent (항목은 `index.ts`가 만든다) |

`index.ts`가 이를 모아 registry를 만들고, `bin/bake.ts`는 dispatch, HELP, boolean 플래그를 여기서 얻는다(D13, D16, D17).
사용법 오류도 그 명령의 `usage`를 찍는다(`types.ts`의 `usageError`). 무인 실행 허용 표(`lib/headless.ts`)의 이름은 모두
registry에 있다.

### 개선5. 화면 모델과 그리기 분리 (문제5)

화면 모델(`lib/view/pane.ts`, `floor.ts`, `summary.ts`, `files.ts`: 무엇을 보일지와 모든 문구)과
그리기(`lib/draw/term.ts`, `svg.ts`, `chip.ts`: 표시, 들여쓰기, 색, 폭, 줄바꿈)로 나눴다. view는 draw를 모르고, draw는
view와 자기 폴더만 안다.

### 개선6. 읽기 인터페이스 하나 (문제6)

```ts
// lib/io.ts
export interface Reader { stat(path: string): Promise<number | null>; read(path: string): Promise<string> }
export class MtimeCache<T> { get(path: string): Promise<Cached<T>>; forget(path: string): void }
```

"mtime이 바뀐 때만 읽기"는 `MtimeCache`만 한다. node는 `lib/node/reader.ts`의 `nodeReader`(`fs`), mod는 `mod/io.ts`의
Reader(`$.fs`)로 같은 공유 loader(`loadTaskRecord`, `loadSpecTitle`, `loadState`, `loadAdapters`)를 부른다.

### 개선7. 경계 검사 `bin/bake check-arch`

check-core처럼 소스를 정적으로 읽어 import 그래프로 규칙을 본다. 위반은 `<file>:<line>: <rule>: <reason>`으로 찍고 exit 1이다.
규칙 목록은 SPEC D115 행에 있다: (1) `pure-layer`, (2) `record-events`, (3) `layer-direction`, (4) `context-probe`,
(5) `mod-split`, (6) `commands`, (7) `import-exists`. 줄 하나를 빼 주는 예외는 `lib/node/archcheck.ts`의 허용 목록에 이유와
함께 둔다. 규칙마다 위반 트리를 두는 시험은 `test/check-arch.spec.ts`다.

## 5. 남은 것

- `lib/specblocks.ts`, `lib/headless.ts`는 나누지 않았다. 순수하고 기록을 해석하지 않는다(spec 2026-11-24-arch-restructure Non-goals).
- 맥락 밖 git 호출(push, worktree, commit)은 정리하지 않았다. 허용 목록의 예외 줄이 그 자리다.
