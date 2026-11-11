# Spec: 여러 spec 동시 진행의 spec별 workflow 보기와 진행 추적

## 1. Problem

spec마다 세션(worktree)을 따로 열어 여러 spec을 동시에 돌릴 수 있지만, 사람이 그 spec들의 진행을 한곳에서 보거나 한 spec의 workflow를 자세히 볼 방법이 없다.

1. **세션 pane은 자기 작업 하나만 그린다.** `/bake-pane` 핸들러(`mod/register.ts:495-508`)는 보기를 `session`으로 돌리고 자기 작업만 다시 읽는다. 시작할 때 읽는 것은 자기 `state/<session-id>.json`의 `task_id` 하나(`loadPointer`, `mod/register.ts:163-168`)와 그 작업의 `events.jsonl`(`refreshTask`, `mod/register.ts:189-210`)뿐이다. 이 제한은 SPEC D18, D45와 수용 조건 A24(3)(`docs/SPEC.md:851`)가 정한다. 다른 세션이 돌리는 spec의 단계 그림을 볼 경로가 없다.
2. **floor는 작업마다 한 줄이고 진행 정도를 보이지 않는다.** `loadFloor`(`mod/register.ts:319-363`)가 만드는 `FloorTask`(`lib/render.ts:506-516`)에는 stage id, 잡은 세션, 대기 여부만 있다. `renderFloorLines`(`lib/render.ts:531-545`)는 `project/id status @ stage · waiting title`을 한 줄로 쓴다. spec 제목, 경로, `step n of m`이 없고, 내 차례인 작업이 목록 순서에서 앞에 오지 않으며, 대기는 줄 끝의 `· waiting` 글자와 색으로만 보인다. handoff 멈춤(`blocked`)은 floor에 따로 보이지 않는다.
3. **구현 작업(task 파일)이 몇 개 끝났는지 알 출처가 없다.** task 파일 형식(SPEC §4.4.2, D51)에는 상태 항목이 없고, `/bake`는 task 파일을 고치지 않는다(D58, `skills/bake/SKILL.md` §5 accept). 작업 기록을 접는 `foldRecord`(`lib/taskrecord.ts:42-102`)에도 끝난 task 파일을 나타내는 줄이 없다.
4. **task 파일 폴더를 다른 세션에서 읽기 어렵다.** project 모드(adapter `specs_dir`)에서 `bake spec new`는 spec 폴더를 명령을 부른 worktree 안에 만든다(`specsRoot`, `lib/node/commands/f0.ts:159-160`, `p.repoRoot ?? p.cwd` 기준). 이 spec도 그렇게 이 worktree의 `docs/specs/` 아래에 있다. mod는 spec 폴더를 주 worktree 기준으로 찾으므로(`specsRoot`, `mod/register.ts:213-216`), 다른 worktree에서 커밋 전에 생긴 task 파일은 보이지 않는다. 그래서 mod가 폴더를 나열해 task 파일 수를 세는 방식은 project 모드에서 틀린다.
5. **무인 실행은 `bake task`를 부를 수 없다.** 무인 실행이 부를 수 있는 bake 하위 명령은 `HEADLESS_BAKE`(`lib/headless.ts:194`)이고 `task`가 없다.

확인 방법: 위 파일을 읽었다(이 worktree, `a38deef`). 실행해 본 것은 없다.

## 2. Intent

사람은 이미 여러 spec을 세션(worktree)마다 하나씩 동시에 돌린다. 변경 뒤에는 그 spec들을 하나만 돌릴 때처럼 관리할 수 있어야 한다(사람의 말: "여러개의 스팩을 동시에 실행하는 경우도 관리할 수 있도록").

- 어느 세션에서든 `/bake-pane`으로 열린 spec 하나를 골라, 그 spec의 workflow를 지금 세션 pane과 같은 단계 그림으로 본다(interview 답 2).
- `/bake-floor`에서 spec마다 지금 단계, 전체 중 위치, 경로, 끝난 구현 작업 수를 한눈에 본다(interview 답 2, 3).
- 내가 답해야 하는 spec(gate 대기, handoff 멈춤)을 다른 것보다 먼저, 눈에 띄게 본다(interview 답 3). 동시에 돌리는 spec이 늘수록 놓치는 질문이 사람의 병목이 되기 때문이다 `[가정]`.
- 한 세션이 spec 하나를 맡는 지금 방식(D45 묶기)은 그대로 둔다(interview 답 1). 보기만 넓히고, 일을 맡는 규칙은 바꾸지 않는다.
- 자기 세션 pane은 계속 타이머 없이 가볍게 돈다. 다른 작업 기록은 사람이 pane을 열거나 spec을 고를 때만 읽는다(interview 답 2).

## 3. Non-goals

- 한 세션이 여러 spec을 동시에 붙잡는 일. 묶기 규칙(D45)과 `bake task bind`는 바꾸지 않는다(interview 답 1).
- 고르기로 작업에 묶이는 일. 고른 작업 보기는 보기만 바꾸고 상태 파일이나 작업 기록에 아무것도 쓰지 않는다.
- pane의 고르기 목록에 다른 프로젝트의 작업을 넣는 일. 여러 프로젝트는 floor가 다룬다 `[가정]`.
- 진행 요약에 spec 상태(draft, approved …)나 PR 링크를 넣는 일(interview 답 3에서 고르지 않음).
- 자기 세션 보기나 고른 작업 보기에 타이머를 두는 일(D16). floor의 10초 타이머 하나는 그대로다.
- task 파일에 상태 항목을 더하거나 task 파일을 고치는 일(D51, D58).
- 프로젝트 스킬(adapter `skill`) 작업의 끝난 task 파일 수. 팀 스킬은 bake 명령을 부르지 않으므로(D2, D67) 그 작업은 진행 요약에 task 파일 수를 보이지 않는다 `[가정]`.
- 단계 그림(자기 세션 보기, 고른 작업 보기)에 task 파일 수 줄을 더하는 일. task 파일 수는 진행 요약에만 쓴다 `[가정]`.
- `bake task list`의 출력 변경.

## 4. Design

### 4.1 용어

| 용어 | 뜻 |
|---|---|
| 열린 작업 | `tasks/<task-id>/events.jsonl`이 있고 `isOpen`(`ended` 줄 없음)인 작업. spec이 있으면 그 작업이 곧 그 spec의 진행이다(세션마다 spec 하나, interview 답 1) |
| 진행 요약 | 열린 작업 하나의 요약: 제목, 지금 단계, 경로와 `step n of m`, 내 차례, task 파일 수. floor 한 행과 고르기 목록 한 행이 같은 요약을 쓴다 |
| 내 차례 | 마지막 `stage` 줄이 `waiting: true`인 작업. `blocked`가 있으면 "멈춤"(handoff 멈춤, R6), 없으면 "대기"(gate 질문, PR merge 대기) |
| task 파일 | spec 폴더 `tasks/<n>-<slug>.md`(§4.4.2). bake 작업(`tasks/<task-id>/`)과 다른 것이다 |
| task 파일 기록 | 작업 기록의 `task-files` 줄. task 파일 전체 수(`total`)와, 있으면 끝난 task 파일 이름 하나(`done`) |
| 고르기 목록 | `/bake-pane`이 자기 세션 보기 아래에 그리는, 이 프로젝트의 다른 열린 작업의 진행 요약 버튼 목록 |
| 고른 작업 보기 | 고르기 목록에서 누른 작업의 단계 그림. 보기만 하고 묶지 않는다 |

### 4.2 task 파일 기록 (`bake task files`)

- 새 하위 명령 `bake task files <task-id> [--spec <spec-id>] [--done <file>]`(`lib/node/commands/task.ts`, `USAGE` 갱신). 열린 작업이어야 하고(`openTask`), 기록에 `spec` 줄이 있거나 `--spec`을 받아야 한다. 둘 다 없으면 오류로 끝나고 아무것도 쓰지 않는다.
- `--spec`(accept 단계 추가 `[가정]`): 무인 실행은 `bake spec new`를 부를 수 없어 기록에 `spec` 줄이 생기지 않는다(`spec` 줄을 쓰는 곳은 `lib/node/commands/f0.ts:203` 하나). 기록에 `spec` 줄이 없을 때 `--spec`이 가리키는 spec 폴더가 있으면 `{type: 'spec', spec_id}` 줄을 먼저 덧붙인다. 기록에 이미 `spec` 줄이 있으면 `--spec`은 그 값과 같아야 하고, 다르면 오류다.
- 명령을 부른 worktree에서 spec 폴더를 찾는다(`bake paths`의 `specs`와 같은 규칙, `lib/node/commands/f0.ts` `specsRoot`). `<specs>/<spec-id>/tasks/`에서 이름이 `<숫자>-<이름>.md`인 파일 수를 `total`로 센다. 다른 worktree나 주 worktree를 읽지 않으므로 project 모드에서도 세션의 실제 파일 수를 기록한다(Problem 4).
- `--done <file>`은 그 폴더에 있는 task 파일 이름이어야 한다. 경로 구분자가 있거나 폴더에 없으면 오류.
- 작업 기록에 `{type: 'task-files', at, total, done?}` 한 줄을 덧붙인다(`appendEvent`). 같은 `done` 이름이 이미 기록에 있고 마지막 `total`도 같으면 덧붙이지 않는다.
- 출력은 `task-files: <끝난 수> of <total>` 한 줄이다. `task: `로 시작하지 않으므로 `lib/stage.ts`의 묶기 판독(`TASK_COMMAND`는 `new|bind|unbind`만)에 걸리지 않는다.
- `foldRecord`(`lib/taskrecord.ts`)는 `TaskView`에 `taskFiles: { total: number; done: string[] } | null`을 더한다. `total`은 마지막 줄의 값, `done`은 모든 줄의 `done` 이름을 중복 없이 모은 것이다. `task-files` 줄이 없으면 `null`.
- `/bake` 스킬(`skills/bake/SKILL.md`):
  - design-first step 4: task 파일을 쓴 뒤 `bake task files <task-id>`를 한 번 부른다(전체 수만 기록).
  - §5 accept: task 파일 하나의 결과를 받아들일 때마다 `bake task files <task-id> --done <n>-<slug>.md`. 거절한 결과에는 부르지 않는다.
  - direct 경로는 task 파일이 없으므로 부르지 않는다.
- 무인 실행: `lib/headless.ts`의 bake 하위 명령 검사가 `bake task files`만 허용한다. `task`의 다른 하위 명령(`new`, `bind`, `unbind`, `end`, `list`)은 지금처럼 막는다(9절 질문3).

### 4.3 진행 요약 (`lib/render.ts`, 순수 함수)

- `interface ProgressSummary { id; project; title; stage: string | null; progress: string; turn: 'waiting' | 'stopped' | null; files: { done: number; total: number } | null; holder: string | null; mode; updatedAt }`
- `progressSummary(graph: Graph, view: TaskView, opts: { project: string; skill: string; specTitle: string | null; fallbackTitle: string | null }): ProgressSummary`
  - `stage`, `progress`는 `paneModel(graph, state, skill)`이 만드는 지금 단계 라벨(`?` 포함)과 `progress` 문자열(`Design-first · step 5 of 12`)을 그대로 쓴다. 세션 pane과 floor의 단계 수가 어긋나지 않게 계산을 한 곳에 둔다.
  - `title`: spec 제목(`specTitle`) → spec id → 작업 제목 → `fallbackTitle`(queue 요청 제목) → 작업 id 순.
  - `files`: `taskFiles`가 있으면 `done`은 `min(done 이름 수, total)`, 없으면 `null`.
- `sortSummaries(list: ProgressSummary[]): ProgressSummary[]`: 멈춤 → 대기 → 나머지, 같은 묶음 안에서는 `updatedAt`이 최근인 것이 먼저.
- `summaryLines(s: ProgressSummary, opts: { project: boolean }): TermLine[]`: 두 줄.
  - 첫 줄(굵게): 내 차례면 `⏸ YOUR TURN · <단계> stopped · <제목>` 또는 `⏸ YOUR TURN · <단계> · <제목>`(노란색). 아니면 `● <단계> · <제목>`, 단계가 없으면 `○ Not started · <제목>`. 색만으로 구분하지 않고 기호와 글자를 같이 쓴다(§4.6).
  - 둘째 줄(흐리게): `<progress> · tasks <k> of <n> · <project>/<id> · session <앞 8자>`. 없는 칸은 빼고, `project`는 floor에서만 쓴다.

### 4.4 floor (`mod/register.ts` `loadFloor`, `lib/render.ts` `renderFloorLines`, `renderFloorSvg`)

- `FloorTask`에 `summary: ProgressSummary`를 더하고, `renderFloorLines`는 작업마다 `summaryLines`의 두 줄과 지금의 `status`를 그린다. 작업 순서는 모든 프로젝트를 합쳐 `sortSummaries`다. inbox 절은 그대로다.
- 그래프: `loadProject`가 읽은 adapter 목록을 버리지 않고 둔다. floor는 프로젝트마다 `project`가 같은 adapter를, 없으면 `effectiveAdapter(null, <project>)`의 내장 graph를 쓴다.
- spec 제목: 그 프로젝트의 spec 폴더에서 `spec.md`를 읽는다. adapter에 `specs_dir`가 있으면 `$BAKE_HOME/<project>/project.json`의 `repo`(주 worktree) 기준, 없으면 `$BAKE_HOME/<project>/specs`. 경로와 수정 시각이 같으면 다시 읽지 않는다(경로별 기억). 못 읽으면 spec id를 쓴다.
- 10초 타이머와 그 비교 대상은 그대로다. `spec.md`의 수정 시각은 비교 대상에 넣지 않는다. 제목은 다른 이유로 다시 그릴 때 맞춰진다 `[가정]`.

### 4.5 고르기 목록과 고른 작업 보기 (`mod/register.ts`, `lib/render.ts` `paneModel`)

- `/bake-pane` 핸들러가 지금 하는 일 뒤에 `loadPickList`를 부른다. 이 프로젝트(`state.project`)의 `tasks/`를 한 번 나열하고, 각 `events.jsonl`을 읽어 접고, 열린 작업 중 이 세션이 가리키는 작업(`taskId`)을 뺀 것으로 진행 요약을 만들어 `sortSummaries`로 줄 세운다. spec 제목은 이 세션의 `specsRoot`로 읽는다. 읽은 시각을 기억한다. spec이 없는 열린 작업도 넣고, 제목은 작업 제목이다(9절 질문2 답).
- 자기 세션 보기는 `/bake-pane`을 한 번이라도 부른 뒤에만 단계 그림과 `Files` 아래에 고르기 목록을 그린다: 제목 줄 `Other open tasks · read <HH:MM>`, 작업마다 `Button`(key `pick-<i>`, 글자는 `summaryLines`의 두 줄). 비었으면 `No other open tasks`. 이 목록은 `/bake-pane`을 다시 부를 때만 다시 읽는다. 자기 세션 이벤트로는 다시 읽지 않는다.
- `pick-<i>`를 누르면 보기가 `picked`가 되고, 그 작업의 `events.jsonl`과 spec 제목을 읽어 그린다. 그림은 `paneModel(graph, <그 작업의 마지막 stage>, skill, ctx)`이고 자기 세션 보기와 같은 단계 그림, `Task:` 줄, `Spec:` 줄, `Files`(`paneResources`, 기록만으로 만듦)를 쓴다. 맨 위에 `Button`(key `pick-back`, `← This session`)을 둔다.
- `PaneTaskContext`에 `picked?: boolean`을 더한다. 참이면 `elsewhere` 줄은 `Held by session <앞 8자> · view only`(잡은 세션이 없으면 `No session holds it · view only`)이고, 대기 카드 본문은 지금의 다른 세션 문구(`OTHER_SESSION`)다.
- 고른 작업 보기의 갱신(D16 안): 자기 세션 이벤트(`prompt.submit`, `tool.call`, `turn.complete`) 때 고른 작업의 `events.jsonl`을 한 번 stat하고, 수정 시각이 바뀌었을 때만 읽고, 그린 내용이 바뀌었을 때만 `$.ui.invalidate`를 부른다. 자기 세션의 단계 판별(`detect`)과 자기 작업 갱신(`refreshTask`)은 보기와 상관없이 지금처럼 돈다.
- 고르기와 돌아가기는 상태 파일과 작업 기록에 아무것도 쓰지 않고, `taskId`(묶기)를 바꾸지 않는다. pane을 닫으면(`ui.close`) 보기는 `session`으로 돌아가고 고른 작업을 잊는다. 고르기 목록은 남는다.
- `/bake-floor` 동안에는 고르기 목록과 고른 작업 보기를 그리지 않는다(보기 하나만 그린다).

### 4.6 SPEC 반영 (`docs/SPEC.md`)

- §5에 D73(고르기 목록과 고른 작업 보기, D18·D45 읽기 제한의 예외), D74(진행 요약과 floor), D75(task 파일 기록), D76(무인 실행의 `bake task files`)을 덧붙인다. D18, D45의 "자기 세션 보기가 읽는 파일은 둘뿐" 문장 끝에 "(사람이 `/bake-pane`을 부르거나 고를 때는 D73)"을 붙인다. D20의 작업 이벤트 기록 쓰는 쪽에 `bake task files`를 더한다.
- §4.4 `events.jsonl` 줄 종류에 `task-files`, §4.4.1 `tasks/<task-id>/` 행의 쓰는 쪽에 `bake task files`, §4.6에 고르기 목록과 고른 작업 보기 항목을 더한다.
- §10: A24(3)에 "`/bake-pane`을 부르기 전까지"를 붙이고, 이 spec의 수용 조건을 A111부터 덧붙인다(8절).

## 5. Decisions

| # | 결정 | 이유 | 누가 |
|---|---|---|---|
| 결정1 | 세션마다 spec 하나. 묶기(D45)는 바꾸지 않고, 고르기는 보기만 바꾼다 | 사람이 고른 실행 모습이다. 고르기가 묶기를 바꾸면 그 작업을 잡은 다른 세션의 `stage` 줄 쓰기 규칙(D45)이 흔들린다 | 사람(interview 답 1). 고르기가 묶지 않는다는 것은 `[가정]` |
| 결정2 | 보는 곳은 둘이다: `/bake-pane`의 고르기 목록과 고른 작업 보기, `/bake-floor`의 진행 요약 | 사람이 둘 다 골랐다 | 사람(interview 답 2) |
| 결정3 | 자기 세션 보기는 `/bake-pane`을 부를 때만 `tasks/`를 나열하고, 고를 때만 고른 작업을 처음 읽는다. 타이머는 두지 않는다 | 사람이 고른 읽기 범위다. 사람이 부르지 않은 세션은 지금과 같아서 A24(3)의 뜻(묶이지 않은 세션이 다른 작업 때문에 무거워지지 않음)을 지킨다 | 사람(interview 답 2) |
| 결정4 | 고른 작업 보기는 자기 세션 이벤트 때 그 기록을 stat하고 바뀌었을 때만 다시 읽는다 | 묶인 작업과 같은 방식(D16)이라 새 갱신 규칙이 없고, 고른 동안 그림이 멈춰 있지 않다. 이벤트가 없으면 다시 그리지 않는 대가는 D16과 같다 | `[가정]`(brief가 specifier에게 맡김) |
| 결정5 | 고르기 목록은 `/bake-pane`을 다시 부를 때만 다시 읽고, 읽은 시각을 제목 줄에 쓴다 | 목록 전체를 이벤트마다 다시 읽으면 열린 작업 수만큼 읽기가 늘어난다. 시각을 쓰면 오래된 목록임을 사람이 안다 | `[가정]` |
| 결정6 | 진행 요약은 제목, 지금 단계, 경로와 `step n of m`, 내 차례, task 파일 수다. spec 상태와 PR 링크는 넣지 않는다 | 사람이 고른 항목이다 | 사람(interview 답 3) |
| 결정7 | `step n of m`과 단계 라벨은 `paneModel`의 계산을 그대로 쓴다 | 세션 pane과 floor가 같은 작업에 다른 숫자를 보이면 안 된다 | `[가정]` |
| 결정8 | 내 차례는 마지막 `stage` 줄의 `waiting`과 `blocked`로 정하고, 멈춤 → 대기 → 나머지 순으로 위에 둔다. 글자 `⏸ YOUR TURN`과 색을 같이 쓴다 | 사람이 "먼저, 눈에 띄게"를 골랐다. 멈춤은 사람이 손대기 전에는 풀리지 않으므로 가장 위다. 색만 쓰지 않는 규칙은 §4.6을 따른다 | 사람(interview 답 3). 순서 안의 세부는 `[가정]` |
| 결정9 | 끝난 task 파일은 작업 기록의 `task-files` 줄로 센다. `/bake`가 accept에서 `bake task files --done`을 부른다. 전체 수도 명령이 그 worktree에서 세어 같은 줄에 남긴다 | task 파일은 고치지 않는다(D51, D58). project 모드의 task 파일은 다른 worktree에 있어 mod가 셀 수 없다(Problem 4). 기록은 이미 floor와 pane이 읽는 파일이다 | 사람(spec gate 2026-11-11, 9절 질문1) |
| 결정10 | 무인 실행도 `bake task files`만 부를 수 있다 | 무인 `/bake`도 accept를 지나므로, 막으면 무인 작업만 task 파일 수가 비어 보인다. 이 명령은 그 작업 기록에 한 줄을 덧붙이기만 한다 | 사람(spec gate 2026-11-11, 9절 질문3) |
| 결정11 | 고르기 목록은 이 프로젝트만 보인다. 여러 프로젝트는 floor | pane은 이 저장소의 adapter graph로 그리므로, 다른 프로젝트의 작업은 graph가 다르다 | `[가정]`(brief) |
| 결정12 | SPEC은 A24(3)을 고쳐 예외를 적고, 새 동작은 A111부터 새 조건으로 덧붙인다 | A24(3)을 그대로 두면 고르기 목록이 그 조건을 깬다. 새 동작을 A24에 섞으면 한 조건이 너무 많은 것을 본다. SPEC §10의 마지막 번호는 A109이고, A110은 `docs/acceptance.md`의 D65–D67 기록이 이미 쓴다 | `[가정]`(brief가 specifier에게 맡김) |
| 결정13 | floor는 `spec.md` 수정 시각을 10초 비교에 넣지 않는다 | stat가 작업마다 늘어난다. 제목은 거의 바뀌지 않고, 다른 변경으로 다시 그릴 때 맞춰진다 | `[가정]` |
| 결정14 | spec 없는 열린 작업도 고르기 목록에 넣고, 목록 제목은 `Other open tasks`다 | 팀 스킬 작업(D57)과 direct 작업도 단계 그림을 그릴 수 있고, floor와 같은 기준이다 | 사람(spec gate 2026-11-11, 9절 질문2) |

## 6. Failure and boundary behavior

| 상황 | 동작 |
|---|---|
| `/bake-pane` 때 `tasks/`가 없거나 나열에 실패 | 고르기 목록은 `No other open tasks`. 자기 세션 보기는 지금처럼 그린다. 명령 답은 지금 문구 그대로 |
| 고르기 목록을 만들 때 어떤 작업의 `events.jsonl`을 못 읽거나 마지막 줄이 깨짐 | 못 읽은 작업은 목록에서 뺀다. 깨진 마지막 줄은 건너뛴다(`parseEvents`, §8) |
| 열린 작업이 이 세션의 작업 하나뿐 | `No other open tasks` |
| 고른 작업이 그 사이 끝남(`ended`) | 기록대로 그린다(끝난 작업 그림, `Task:` 줄의 끝남 표시). 고르기 목록에서는 다음 `/bake-pane`에서 빠진다 |
| 고른 작업의 폴더가 사라짐(보관) | 마지막으로 읽은 그림에 `archived`를 그리고 `pick-back`만 남는다. 더 읽지 않는다 |
| 고른 작업의 기록을 읽다가 오류 | 이번 이벤트는 건너뛰고 다음 자기 이벤트에서 다시 stat한다(`refreshTask`와 같음) |
| 고른 작업에 `stage` 줄이 없음 | 단계 없는 그림(`Not started` 카드)을 그린다 |
| 고른 작업이 이 세션이 나중에 묶은 작업이 됨(`bake task bind`) | 묶기 결과가 오면 보기를 `session`으로 돌린다. 같은 작업을 두 보기로 그리지 않는다 |
| pane을 닫음(`ui.close`) | 보기는 `session`, 고른 작업은 잊는다. 고르기 목록은 남고 `read <HH:MM>`이 그대로 보인다 |
| `/bake-floor` 중 pane 버튼 | floor 보기에는 고르기 버튼이 없다. `/bake-pane`으로 돌아오면 고르기 목록이 다시 읽힌다 |
| spec.md가 없거나 못 읽음(다른 worktree의 project 모드 spec 포함) | 제목은 spec id. 다음 읽기에서 다시 본다 |
| 작업에 `spec` 줄이 없음 | 제목은 작업 제목. 고르기 목록에도 넣는다(9절 질문2 답) |
| `task-files` 줄이 없음(옛 기록, direct, 프로젝트 스킬, 무인 실행이 막힘) | 진행 요약에 `tasks` 칸을 쓰지 않는다. `0 of ?` 같은 추정을 쓰지 않는다 |
| `done` 이름 수가 `total`보다 많음(task 파일을 다시 나눔) | `total`로 자른다. 이름은 다시 세지 않는다 |
| accept 뒤 그 task 파일의 결과가 verify나 review에서 다시 고쳐짐 | 끝난 수는 줄지 않는다. 끝남은 "accept를 한 번 지남"이다 |
| `bake task files`: 작업이 끝났거나 없음 | `openTask` 오류(exit 1), 쓰지 않음 |
| `bake task files`: 기록에 `spec` 줄이 없고 `--spec`도 없음 | 오류 `no spec for task <id>`(exit 1), 쓰지 않음 |
| `bake task files --spec`: 기록의 `spec` 줄과 다른 id, 또는 그 spec 폴더가 없음 | 오류(exit 1), 쓰지 않음 |
| `bake task files`: spec `tasks/` 폴더가 없음 | 오류(exit 1), 쓰지 않음 |
| `bake task files --done`: 이름에 경로 구분자, 또는 폴더에 없는 이름 | 오류(exit 1), 쓰지 않음 |
| `bake task files --done`: 같은 이름, 같은 `total`이 이미 기록에 있음 | 쓰지 않고 지금 수를 출력한다(exit 0) |
| `$BAKE_HOME`을 쓸 수 없음 | 오류(exit 1). `/bake`는 보고하고 계속 간다. 끝난 수만 비어 보인다 |
| 무인 실행이 `bake task` 다른 하위 명령을 부름 | `headless.guard`가 지금처럼 막는다 |
| floor: adapter가 없는 프로젝트 | 내장 graph로 `step n of m`을 센다 |
| floor: `project.json`이 없어 `specs_dir` 기준 경로를 모름 | 제목은 spec id |
| mod 예외 | pane과 명령은 작업을 막지 않는다(지금의 `safe`, `passOn` 규칙) |

## 7. What could be wrong

- **터미널 pane의 버튼 누르기.** 터미널에서 `Button`은 브랜치 복사(D53)에 이미 쓰지만, 실제 `claude` 터미널 pane에서 사람이 그 버튼을 누를 수 있는지(키보드 초점, 마우스)는 확인한 기록이 없다. A100은 tmux에서 `Task:` 줄과 `Files`가 보이는 것까지만 확인했다. 누를 수 없으면 터미널에서는 고르기가 되지 않는다.
- **Desktop에서 Svg 아래 버튼 목록.** 자료 칩(D54)은 Svg 아래 `Box`로 그려졌지만, 버튼이 여럿인 목록이 pane 높이 안에서 어떻게 보이는지(스크롤)는 확인하지 않았다.
- **`$.command.register`의 인자.** `/bake-pane <spec-id>`처럼 명령 인자로 고르는 방법은 mods 문서에서 확인하지 않아 쓰지 않았다. 인자를 받을 수 있다면 터미널의 대안이 된다.
- **고르기 목록의 읽기 비용.** `/bake-pane` 한 번에 열린 작업마다 `events.jsonl` 하나를 읽는다. 끝나지 않고 남은 작업(D71 정리 필요)이 많으면 느려질 수 있다. 몇 개부터 느린지는 재지 않았다.
- **모델이 accept마다 `bake task files --done`을 부르는지.** 스킬 지시만으로 지켜진다. 빠뜨리면 끝난 수가 실제보다 적게 보인다. 명령으로 강제하는 장치는 두지 않는다.
- **task 파일 이름 규칙.** `<숫자>-<이름>.md`만 센다. `bake-tasker`가 다른 이름으로 쓰면 전체 수가 틀린다. §4.4.2는 `tasks/<n>-<slug>.md`를 정하지만 이름을 검사하는 테스트는 확인하지 않았다.
- **다른 worktree의 spec 제목.** project 모드에서 아직 커밋되지 않은 spec은 주 worktree에 없어 제목 대신 spec id가 보인다. 이 spec 자체가 그 경우다.
- **`headless.guard`의 하위 명령 검사.** 지금 검사는 bake 다음 낱말(`task`)까지만 본다(`lib/headless.ts:194`). `task files`만 허용하려면 셋째 낱말까지 보도록 바꿔야 하고, 그 검사가 따옴표나 연결 명령에서 새는지 확인하지 않았다.
- **A110 번호.** SPEC §10에는 A110이 없지만 `docs/acceptance.md:255`가 A110을 쓴다. 새 조건을 A111부터 붙이는 것은 이 충돌을 피하려는 `[가정]`이다.

## 8. Acceptance criteria

SPEC §10에는 괄호 안의 번호로 덧붙인다(결정12).

- **A-1** (A111, node 테스트 `test/taskrecord.spec.ts`): `task-files` 줄이 있는 기록을 접으면 `taskFiles.total`은 마지막 줄의 값이고 `done`은 모든 `done` 이름을 중복 없이 모은 것이다. 줄이 없으면 `taskFiles`는 `null`이다. 다른 `TaskView` 필드는 지금 테스트 그대로 통과한다.
- **A-2** (A112, node 테스트 `test/task-command.spec.ts`): `bake task files <id>`는 명령을 부른 디렉터리 기준 `<specs>/<spec-id>/tasks/`의 `<숫자>-<이름>.md` 파일 수를 `total`로 한 줄 덧붙이고 `task-files: 0 of <n>`을 출력한다. `--done <file>`은 `done`을 담아 덧붙인다. 같은 이름과 같은 `total`을 다시 부르면 줄이 늘지 않는다. 끝난 작업, `spec` 줄 없는 작업, 없는 폴더, 폴더에 없는 이름, 경로 구분자가 든 이름은 exit 1이고 기록이 바뀌지 않는다.
- **A-3** (A113, node 테스트 `test/stage.spec.ts`): `bake task files` 출력이 든 Bash 결과는 `taskBinding`이 `undefined`를 돌려준다(묶기와 풀기가 일어나지 않는다).
- **A-4** (A114, node 테스트): 무인 실행 검사가 `bake task files <id> --done 1-a.md`를 허용하고, `bake task new x`, `bake task bind <id>`, `bake task end <id> pr`, `bake task list`는 지금처럼 막는다.
- **A-5** (A115, node 테스트 `test/render.spec.ts`): `progressSummary`의 `stage`와 `progress`가 같은 graph와 state의 `paneModel`의 지금 단계 라벨, `progress`와 같다. 제목은 spec 제목 → spec id → 작업 제목 → 대체 제목 → id 순이다. `done`이 `total`보다 많으면 `total`로 자른다.
- **A-6** (A116, node 테스트): `sortSummaries`가 멈춤(`waiting`+`blocked`) → 대기(`waiting`) → 나머지 순으로, 같은 묶음은 `updatedAt`이 최근인 순으로 줄 세운다. `summaryLines`의 내 차례 첫 줄은 `⏸ YOUR TURN`으로 시작하고, 내 차례가 아닌 줄에는 그 글자가 없다. `task-files`가 없으면 둘째 줄에 `tasks`가 없다.
- **A-7** (A117, mod 테스트 `mod/tests/task.test.ts`): floor가 작업마다 진행 요약 두 줄을 그리고, 두 프로젝트에 걸쳐 멈춤과 대기 작업이 다른 작업보다 위에 있다. adapter가 없는 프로젝트도 `step n of m`이 보인다. floor의 `$.clock.every`는 지금처럼 10초 하나다(A26 유지).
- **A-8** (A118, mod 테스트): 묶이지 않은 세션과 묶인 세션 모두, `/bake-pane`을 부르기 전에는 `tasks/` 아래를 나열하지 않고 자기 작업 외의 기록을 읽지 않는다(`$.fs` 호출 기록). `/bake-pane`을 부르면 `tasks/`를 한 번 나열하고, 이 세션 작업을 뺀 열린 작업이 `pick-<i>` 버튼으로 내 차례 순서대로 그려지며 제목 줄에 `read <HH:MM>`이 있다. 그 뒤 자기 이벤트로는 목록을 다시 읽지 않는다.
- **A-9** (A119, mod 테스트): `pick-<i>`를 누르면 그 작업의 마지막 `stage` 줄로 단계 그림을 그리고 `Held by session <앞 8자> · view only`와 `pick-back` 버튼이 보인다. 상태 파일과 작업 기록에 쓰기가 없고(`$.fs.write` 호출 없음, `render.log` 제외), 이 세션의 `taskId`가 그대로다. `pick-back`을 누르면 자기 세션 그림으로 돌아간다.
- **A-10** (A120, mod 테스트): 고른 동안 다른 세션이 그 작업에 `stage` 줄을 덧붙인 뒤 자기 이벤트 하나가 오면 새 단계를 그린다. 자기 이벤트가 없으면 다시 그리지 않는다. 수정 시각이 바뀌지 않은 이벤트에서는 그 기록을 읽지 않고 `$.ui.invalidate`도 부르지 않는다. 자기 세션 보기와 고른 작업 보기는 `$.clock.every`를 부르지 않는다(A25 유지).
- **A-11** (A121, mod 테스트): 고른 작업의 폴더가 사라지면 `archived`를 그리고 더 읽지 않는다. 고른 작업을 이 세션이 `bake task bind`로 묶으면 보기가 자기 세션으로 돌아간다. pane을 닫으면 다음에 열 때 자기 세션 보기다.
- **A-12** (A122, 문서 검사): `skills/bake/SKILL.md`의 design-first step 4가 task 파일을 쓴 뒤 `bake task files <task-id>`를, §5 accept가 받아들인 task 파일마다 `bake task files <task-id> --done <file>`을 부르라고 적는다. SPEC §5에 D73–D76이 있고, A24(3)에 `/bake-pane` 예외가 있으며, §4.4와 §4.4.1에 `task-files`와 `bake task files`가 있다.
- **A-13** (A123, 수동, 실제 `claude`, scratch 저장소): worktree 둘에서 spec 둘을 design-first로 돌려, 한쪽을 spec gate에서 기다리게 하고 다른 쪽은 implement까지 간다. `/bake-floor`에서 기다리는 spec이 위에 `⏸ YOUR TURN`으로 보이고 다른 spec에 `tasks k of n`이 보인다. 다른 세션에서 `/bake-pane`으로 고르면 그 spec의 단계 그림이 보인다. 터미널 pane에서 버튼을 누를 수 있는지 함께 본다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.
- **A-14** (제한): `npm run check`가 통과한다. A1–A20와 A21–A26, A49, A99의 기존 테스트는 A24(3)의 문구 변경 말고는 그대로 통과한다. mod는 bake 데이터에 쓰지 않는다. `lib/*.ts`의 새 함수는 node 내장 모듈을 쓰지 않는다. `bin/bake check-core`가 통과한다.

## 9. Open decisions

답: spec gate(2026-11-11)에서 사람이 세 질문 모두 추천 답을 골랐다. 질문1 옵션1(작업 기록에 덧붙임), 질문2 넣는다, 질문3 `bake task files`만 허용. spec을 승인했다.

### 질문1. 구현 작업(task 파일) 하나가 "끝났다"는 것을 어디에 기록할 것인가?

- **배경**: spec을 나눈 구현 작업은 spec 폴더의 `tasks/<n>-<slug>.md` 파일(task 파일)이다. 이 파일에는 상태 칸이 없고, bake는 이 파일을 고치지 않는다(D51, D58). 그래서 지금은 몇 개가 끝났는지 아는 곳이 없다. project 모드에서는 task 파일이 그 세션의 worktree 안에만 있어, pane이 폴더를 직접 세면 다른 세션의 파일을 못 본다.
- **추천: 옵션1.** `/bake`가 accept 단계에서 결과 하나를 받아들일 때마다 새 명령 `bake task files <작업 id> --done <파일 이름>`을 부른다. 명령은 그 worktree에서 task 파일 전체 수를 세어, 작업 기록(`tasks/<작업 id>/events.jsonl`)에 끝난 파일 이름과 전체 수를 한 줄 덧붙인다. floor와 pane은 이미 읽는 그 기록만 보고 `tasks 2 of 5`를 쓴다.
  - 이유: task 파일을 고치지 않고, worktree가 달라도 수가 맞고, 기록의 쓰는 쪽 규칙(D20)에 명령 하나만 더한다.
- **옵션2.** task 파일의 `done-when` 체크 상자를 `/bake`가 채운다. 파일만 보면 끝났는지 알 수 있지만, D58(task 파일은 고치지 않는다)을 바꿔야 하고 pane은 여전히 다른 worktree의 파일을 못 읽는다.
- **옵션3.** 기록을 만들지 않고 단계만 보인다(`implement`, `accept`). 새 명령이 없지만 interview에서 고른 "끝난 수 / 전체 수"를 보이지 못한다.
- **답이 바꾸는 것**: 옵션1이면 `/bake` 스킬의 slice 뒤와 accept 단계에 명령 호출이 하나씩 생기고 모델이 빠뜨리면 끝난 수가 적게 보인다. 옵션2면 D58과 task 파일 형식 규칙을 고친다. 옵션3이면 진행 요약에서 task 파일 수가 빠지고 4.2절과 질문3이 없어진다.

### 질문2. spec 없이 열린 작업도 `/bake-pane`의 고르기 목록에 넣을 것인가?

- **배경**: `/bake-pane`의 고르기 목록은 이 프로젝트에서 다른 세션이 돌리는 열린 작업을 보여 주고, 하나를 누르면 그 단계 그림을 본다. 작업 기록에 spec이 붙지 않은 작업이 있다. 팀 스킬(adapter `skill`)로 시작해 hook이 자동으로 만든 작업(D57), direct 경로의 `/bake` 작업, spec을 만들기 전 단계의 작업이다. floor는 지금 이런 작업도 모두 보인다.
- **추천: 넣는다.** spec이 있으면 spec 제목, 없으면 작업 제목으로 보인다. 목록 제목은 `Other open specs` 대신 `Other open tasks`로 쓴다.
  - 이유: 단계 그림은 spec이 아니라 작업 기록에서 그리므로 spec이 없어도 그릴 수 있다. 팀 스킬로 여러 세션을 돌릴 때 그 세션들이 목록에서 빠지면 이 변경의 목적(동시에 도는 일을 한곳에서 보기)을 그 프로젝트에서 이루지 못한다. floor와 같은 기준이라 두 화면의 목록이 어긋나지 않는다.
- **넣지 않으면**: `spec` 줄이 있는 작업만 보이고 목록이 짧아진다. 팀 스킬 프로젝트에서는 목록이 거의 늘 비어 있다.
- **답이 바꾸는 것**: 고르기 목록의 거르는 조건 하나와 목록 제목 문구. 넣으면 끝나지 않고 남은 작업(D71 "정리 필요")도 목록 아래쪽에 보인다.

### 질문3. 무인 실행에서도 task 파일 끝남을 기록하게 할 것인가?

- **배경**: 질문1의 옵션1을 고른 경우에만 의미가 있다. 무인 실행(launchd `tick`이 띄운 `claude -p`)은 `headless.guard`가 허용한 bake 하위 명령만 부를 수 있고, 지금 `bake task`는 그 목록에 없다(`lib/headless.ts:194`). 무인 `/bake`도 design-first에서 task 파일을 만들고 accept를 지난다.
- **추천: `bake task files` 하나만 허용한다.** `bake task`의 다른 하위 명령(`new`, `bind`, `unbind`, `end`, `list`)은 지금처럼 막는다.
  - 이유: 이 명령은 자기 작업 기록에 한 줄을 덧붙이기만 하고 묶기나 작업 끝내기를 바꾸지 않는다. 막으면 floor에서 무인 작업만 task 파일 수가 비어 보인다.
- **허용하지 않으면**: 무인 실행의 허용 범위(D38)는 그대로지만, 무인 작업은 진행 요약에 task 파일 수가 없다.
- **답이 바꾸는 것**: `headless.guard`가 bake 다음 두 낱말(`task files`)까지 보도록 바뀌고, 그 검사 테스트(A-4)가 생긴다. 허용하지 않으면 A-4와 결정10이 빠진다.
