# 작업 기록(events.jsonl)과 lib/render.ts 조사

HEAD 5528956 기준으로 확인한 사실이다.

### X30. 작업 기록 이벤트 타입은 19개이고, 타입 정의는 lib/taskrecord.ts가 아니라 lib/status.ts에 있다
- source: lib/status.ts:19-57@5528956, lib/taskrecord.ts:4@5528956

`TaskEvent` union은 무인 실행용 11개(started, exited, asked, needs_interactive, opened, pushed, pr, blocked, verify, note, retry)와 작업 기록용 8개(created, bound, unbound, stage, spec, artifact, task-files, ended)로 되어 있다. lib/taskrecord.ts는 이 타입을 lib/status.ts에서 가져다 쓴다. 파싱 함수 `parseEvents`도 lib/status.ts:220-235에 있다.

### X31. 기록 줄을 쓰는 곳은 대부분 appendEvent를 거치지만 hooks/verify-record.ts는 파일에 직접 덧붙인다
- source: lib/node/tasks.ts:45-51@5528956, hooks/verify-record.ts:34@5528956, lib/node/commands/f1.ts:875@5528956

`appendEvent`는 `eventsFile` 경로에 `appendJsonl`로 한 줄을 붙인다. hooks/verify-record.ts는 `taskDir(...)/events.jsonl` 경로를 스스로 만들고 `appendJsonl`로 verify 줄을 쓴다. verify 줄은 f1.ts `verify`에서도 쓴다. 경로를 만드는 곳이 둘이다.

### X32. 작업 기록용 줄(created, bound, unbound, stage, artifact, ended 등)은 stagefile.ts applyEvent와 bake task 명령이 쓴다
- source: lib/node/stagefile.ts:95-105@5528956, lib/node/stagefile.ts:155-168@5528956, lib/node/stagefile.ts:220-232@5528956, lib/node/stagefile.ts:249-275@5528956, lib/node/stagefile.ts:316-326@5528956, lib/node/commands/task.ts:60@5528956, lib/node/commands/task.ts:85-87@5528956, lib/node/commands/task.ts:154-155@5528956, lib/node/commands/f0.ts:237@5528956

hook 쪽 `applyEvent`는 created(auto 작업), unbound, ended abandoned, pushed와 pr(gh pr create 결과), blocked(handoff 중단), bound와 stage, artifact를 쓴다. `bake task`는 created(new), pushed·pr·ended(end), spec·task-files(files)를 쓰고, `bake spec new`(f0.ts specNew)가 spec 줄을 쓴다. spec 줄 모양은 task.ts `specLine`(117-119) 하나로 만든다.

### X33. 무인 실행용 줄은 f1.ts 명령과 headless-guard hook이 쓴다
- source: lib/node/commands/f1.ts:218@5528956, lib/node/commands/f1.ts:526-555@5528956, lib/node/commands/f1.ts:622@5528956, lib/node/commands/f1.ts:648-651@5528956, lib/node/commands/f1.ts:713@5528956, lib/node/commands/f1.ts:943@5528956, lib/node/commands/f1.ts:1025-1063@5528956, hooks/headless-guard.ts:113-153@5528956

f1.ts는 note(archiveTask), started·exited·note(runTask), retry, asked·needs_interactive(ask), opened(openTask), blocked·pushed·pr(handoff)를 쓴다. headless-guard는 asked와 needs_interactive를 쓴다. pushed와 pr은 handoff, bake task end, stagefile 세 곳에서 쓴다.

### X34. foldRecord는 작업 기록용 8개 타입과 pushed, pr만 읽고 무인 실행용 줄은 무시한다
- source: lib/taskrecord.ts:8-31@5528956, lib/taskrecord.ts:47-116@5528956

`TaskView`는 title, mode, state, holder, specId, repo, specPath, tasksDir, branch, pr, ended, taskFiles, updatedAt를 담는다. branch는 마지막 pushed 또는 ended.branch, pr은 마지막 pr 또는 ended.pr에서 온다. started, exited, asked, verify 같은 줄은 `updatedAt`에만 반영되고, auto 여부(created.auto)와 bound 줄이 있었는지는 `TaskView`에 없다.

### X35. computeStatus는 TaskView를 쓰지 않고 원시 이벤트에서 종료 사유, PR 유무, 마지막 시각을 다시 계산한다
- source: lib/status.ts:124-217@5528956, lib/taskrecord.ts:52@5528956, lib/taskrecord.ts:107-111@5528956

대화형 작업 분기(133-151)는 created.mode, created.auto, 마지막 ended의 reason과 pr, pr 줄 존재, 모든 줄의 최대 at를 직접 읽는다. 같은 값을 foldRecord가 `ended`, `pr`, `updatedAt`로 이미 만든다. 다만 computeStatus는 retry 뒤로 잘라 읽는 구간(126-127)이 있어 그대로 바꾸면 의미가 달라질 수 있다.

### X36. f1.ts branchOf와 prOf는 TaskView.branch, pr과 비슷하지만 다른 규칙으로 브랜치와 PR을 구한다
- source: lib/node/commands/f1.ts:172-191@5528956, lib/taskrecord.ts:84-89@5528956, lib/taskrecord.ts:107-111@5528956

`branchOf`는 worktree.json, 요청의 branch, 마지막 pushed 줄 순으로 고르고 ended.branch는 보지 않는다. `prOf`는 마지막 pr 줄 url만 보고 ended.pr은 보지 않는다. foldRecord는 ended 줄의 branch와 pr까지 반영하므로 두 결과가 갈릴 수 있다.

### X37. "배달했는가" 판정이 세 곳에서 서로 다른 조건으로 되어 있다
- source: lib/node/stagefile.ts:225-226@5528956, lib/node/commands/f1.ts:188@5528956, lib/taskrecord.ts:143-145@5528956

stagefile `letGo`는 pushed, pr, ended 줄 중 하나가 있으면 손댄 작업으로 본다. f1 `prOf`는 pushed, pr, exited code 0을 본다. taskrecord `needsCleanup`은 `branch`와 `pr`이 모두 null인지를 본다. 세 판정 모두 원시 줄이나 TaskView를 각자 해석한다.

### X38. auto 작업 판정과 "bound 줄이 있었는가" 판정은 TaskView에 없어 원시 이벤트로 두 곳 이상에서 한다
- source: lib/node/stagefile.ts:151@5528956, lib/node/stagefile.ts:254@5528956, lib/node/stagefile.ts:324@5528956, lib/status.ts:136@5528956

`isAuto`(stagefile 151)와 computeStatus 136이 각각 `created.auto === true`를 찾는다. stagefile 324는 무인 실행인지 알려고 `events.some(type === 'bound')`를 직접 본다. 그래서 stagefile은 foldRecord 결과와 원시 events 배열을 함께 들고 다닌다.

### X39. "마지막 started 세션"을 구하는 코드가 lib/node/tasks.ts와 mod/register.ts에 따로 있다
- source: lib/node/tasks.ts:106-112@5528956, mod/register.ts:596-598@5528956, lib/node/commands/f1.ts:710@5528956

`lastSession`은 lib/node에 있어 mod가 import할 수 없으므로 mod loadFloor가 같은 반복문을 다시 쓴다. f1 `openTask`는 `lastSession ?? foldRecord(...).holder`로 세션을 고른다.

### X40. "launched_at 뒤에 started가 있는가"와 "started 뒤에 멈췄는가" 판정이 여러 곳에 흩어져 있다
- source: lib/status.ts:157@5528956, lib/status.ts:168@5528956, lib/node/commands/f1.ts:124@5528956, lib/node/commands/f1.ts:518@5528956, hooks/headless-guard.ts:29-37@5528956

started.at과 launched_at 비교가 computeStatus 두 곳, f1 countActive, f1 runTask에 같은 식으로 있다. headless-guard `stoppedSinceStart`는 마지막 started 뒤에 asked나 needs_interactive가 있는지를 직접 찾는데, computeStatus 174-189도 started 뒤 구간을 따로 잘라 같은 줄을 찾는다.

### X41. 집계용 이벤트 읽기는 f1.ts, lib/metrics.ts, f3.ts가 각자 하고 파서도 둘이다
- source: lib/node/commands/f1.ts:78-110@5528956, lib/metrics.ts:80-100@5528956, lib/node/commands/f3.ts:38-51@5528956

f1 `startedToday`와 `tokensToday`가 started, exited를 날짜별로 센다. f1 `readJsonlEvents`(92-98)는 readEvents와 같은 일을 archive 경로에 한다. f3 `archivedTasks`는 `parseEvents` 대신 `readJsonl`로 읽고, lib/metrics.ts는 started, exited, pr, verify를 센다.

### X42. 작업 목록 한 줄 규칙은 taskListRow로 묶였지만 bake task list는 따로 계산한다
- source: lib/taskrecord.ts:122-132@5528956, lib/node/commands/f1.ts:807-818@5528956, mod/register.ts:586-590@5528956, lib/node/commands/task.ts:96-113@5528956

`bake tasks`와 mod 공장 화면은 `taskListRow`를 함께 쓴다. `bake task list`는 isOpen만으로 거르고 merged 상태는 보지 않으며, 제목은 `v.title ?? req.title`로 taskListRow(요청 제목 우선)와 순서가 반대다. 단계 표시도 `stage?`(task.ts 104)와 pane의 ` ?`(render.ts 171)로 따로 만든다.

### X43. mod 공장 화면은 stage 줄이 없는 작업의 단계를 state 파일에서 다시 만들고, FloorTask에 쓰이지 않는 필드를 채운다
- source: mod/register.ts:591-621@5528956, lib/render.ts:703-715@5528956, lib/render.ts:735-751@5528956, mod/register.ts:898-925@5528956

view.state가 없으면 마지막 started 세션의 state 파일로 `StageState`를 만들어 progressSummary에 넘긴다. 이 규칙은 mod에만 있다. FloorTask의 stage, waiting, holder, title은 채워지지만 renderFloorLines와 mod floorTree는 summary, status, mode, project, id만 읽는다.

### X44. 제목 결정 규칙이 progressSummary, taskListRow, bake task list에서 서로 다르다
- source: lib/render.ts:259@5528956, lib/taskrecord.ts:129@5528956, lib/node/commands/task.ts:105@5528956

progressSummary는 spec 제목, specId, view.title, fallbackTitle, id 순이다. taskListRow는 요청 제목, view.title, id 순이다. FloorTask는 두 값을 모두 들고 있고(title과 summary.title), 화면은 summary 쪽을 그린다.

### X45. spec 위치를 구하는 곳이 넷이고, stagefile은 adapter layout을 무시하고 경로를 직접 만든다
- source: lib/docs.ts:70-76@5528956, mod/register.ts:274-278@5528956, mod/register.ts:556-572@5528956, lib/node/commands/task.ts:136-140@5528956, lib/node/stagefile.ts:302@5528956

docs.ts, mod `specFile`, mod loadFloor `specFileOf`는 `specLocation`을, task.ts files는 `specPaths`를 쓴다. stagefile 302는 `p.dirs.specs/<specId>/spec.md`로 고정 경로를 만든다. 저장소 루트 규칙(기록된 repo가 있으면 그것, 없으면 cwd toplevel, 그다음 main checkout)은 task.ts files 136-137, task.ts docs 192-193, mod `repoOf` 263-266에 각각 있고, loadFloor는 다른 프로젝트일 때 project.json의 repo를 쓴다.

### X46. PaneTaskContext는 mod에서 TaskView를 두 번 따로 옮겨 만든다
- source: mod/register.ts:339-353@5528956, mod/register.ts:356-370@5528956, lib/render.ts:95-107@5528956

`drawn`과 `drawnPicked`가 ended.reason, holder, specId와 spec 제목을 같은 방식으로 PaneTaskContext에 옮긴다. 차이는 mine과 picked 값, 그리고 state의 project 덮어쓰기 대상이다.

### X47. lib/stage.ts는 이벤트 줄도 TaskView도 읽지 않고, stagefile이 줄로 바꿀 입력만 만든다
- source: lib/stage.ts:17-23@5528956, lib/stage.ts:181-201@5528956, lib/stage.ts:205-210@5528956

`postInput`은 Bash 결과에서 `_pr_opened`, `_handoff_item`, `_task`를 붙이고 `taskBinding`은 `_task`를 묶기/풀기로 읽는다. `autoTaskStage`는 auto 작업을 만들 단계를 정한다. 이 값들을 실제 기록 줄로 바꾸는 일은 stagefile `applyEvent`가 한다.

### X48. stagefile applyEvent는 한 번 호출에 기록 파일을 여러 번 읽고 접는다
- source: lib/node/stagefile.ts:98-100@5528956, lib/node/stagefile.ts:183-184@5528956, lib/node/stagefile.ts:222-223@5528956, lib/node/stagefile.ts:252-253@5528956, lib/node/stagefile.ts:266-267@5528956, lib/node/stagefile.ts:297-298@5528956, lib/node/stagefile.ts:321-323@5528956, lib/node/approvals.ts:19-20@5528956

readRecord 뒤 foldRecord가 바인딩, letGo, PR 기록, handoff 중단, 흐름 계산, stage 줄 쓰기, linkArtifacts에서 각각 다시 일어난다. 중간에 줄을 덧붙이므로 매번 새로 읽어야 하는 곳도 있다. approvals.ts는 specId 하나를 얻으려고 같은 일을 한다.

### X49. render.ts의 화면 모델(무엇을 보일지) 함수와 범위
- source: lib/render.ts:13-29@5528956, lib/render.ts:33-57@5528956, lib/render.ts:110-147@5528956, lib/render.ts:149-229@5528956, lib/render.ts:247-276@5528956, lib/render.ts:313-323@5528956, lib/render.ts:382-386@5528956, lib/render.ts:419-461@5528956

export: onRoute 13-16, nodeStatus 18-29, specTitle 110-122, paneModel 149-229, progressSummary 247-268, sortSummaries 273-276, paneResources 313-323, stageDocRoles 382-386, filesModel 446-461. 내부: PHASE_LABEL, STAGE_INFO 등 표 33-57, taskLine 126-132, phaseOf 134-136, phaseStatus 138-143, joinOr 145-147, GROUP_TITLE와 GROUP_ORDER 419-420, actionsOf 422-428, foldTaskFiles 431-442. specTitle은 spec.md 텍스트를 파싱하는 입력 함수다.

### X50. render.ts의 그리기(터미널 줄, SVG, chip 문자열) 함수와 범위
- source: lib/render.ts:280-295@5528956, lib/render.ts:326-379@5528956, lib/render.ts:465-700@5528956, lib/render.ts:735-763@5528956

export: summaryLines 280-295, shortPath 326-330, copyNotice 333-338, resourceChip 354-368, actionLabel 377-379, renderFilesLines 465-477, renderLines 527-559, renderSvg 591-700, renderFloorLines 735-751, renderFloorSvg 753-763. 내부: pathParts 348-350, ACTION_LABEL 374, esc 479-481, MARK 483, TERM_COLOR 492, wrap 494-505, clip 507-510, push 513-517, row 520-525, 색과 THEME 상수 564-569, fit 571-573, marker 575-589.

### X51. 화면 모델이 그리기 쪽을 부르고, 모델 안에 이미 표시 문구가 들어 있다
- source: lib/render.ts:455@5528956, lib/render.ts:388-400@5528956, lib/render.ts:197-228@5528956, lib/render.ts:126-132@5528956

filesModel이 resourceChip을 불러 `FileItem.chip`에 넣으므로 모델이 chip 그리기에 의존한다. paneModel은 "YOUR TURN · ", "Now · ", "Next: ", "step n of m", "Task: … · archived" 같은 완성 문구를 모델 필드에 담는다. 반대 방향으로 renderFloorLines는 sortSummaries를, progressSummary는 paneModel을, renderFloorSvg는 renderFloorLines를, renderFilesLines는 actionLabel을, copyNotice는 shortPath를 부른다.

### X52. render.ts의 타입 정의와 범위
- source: lib/render.ts:11@5528956, lib/render.ts:59-107@5528956, lib/render.ts:232-245@5528956, lib/render.ts:298-346@5528956, lib/render.ts:372@5528956, lib/render.ts:388-417@5528956, lib/render.ts:485-490@5528956, lib/render.ts:703-733@5528956

모델 타입은 NodeStatus, PaneStep, PanePhase, PaneModel, PaneTaskContext, ProgressSummary, PaneResource, FileAction, FileItem, FileGroup, FilesOptions, FloorTask, FloorItem, FloorModel이다. 그리기 타입은 ResourceChip, TermLine이다. TermLine은 485에 선언되지만 280의 summaryLines가 먼저 쓴다. FileItem이 ResourceChip을, FloorTask가 ProgressSummary를 품는다.

### X53. render.ts export를 import하는 곳은 mod/register.ts, 테스트 넷, docs/images 스크립트뿐이다
- source: mod/register.ts:18-19@5528956, test/render.spec.ts:3-12@5528956, test/flows.spec.ts:6@5528956, test/ship-adapter.spec.ts:6@5528956, docs/images/render-pane.ts:7-8@5528956

mod는 actionLabel, copyNotice, filesModel, paneModel, paneResources, progressSummary, renderFilesLines, renderLines, renderSvg, sortSummaries, specTitle, summaryLines와 타입 열 개를 가져간다. render.spec.ts는 onRoute를 뺀 export 함수 전부를, flows.spec.ts는 paneModel, paneResources, renderLines를, ship-adapter.spec.ts는 paneModel을 가져간다. docs/images/render-pane.ts는 paneModel, renderFloorSvg, renderLines, renderSvg를 쓴다. bin, hooks, lib/node는 render.ts를 import하지 않는다.

### X54. renderFloorLines와 renderFloorSvg는 mod가 쓰지 않고, mod floorTree가 같은 문구를 다시 만든다
- source: lib/render.ts:735-763@5528956, mod/register.ts:898-925@5528956

floorTree는 "factory floor", "  no tasks", 정렬, summaryLines 두 줄, "inbox: n blocking, m other" 문구를 renderFloorLines와 같은 순서로 다시 짠다. renderFloorLines와 renderFloorSvg를 부르는 곳은 테스트와 docs/images 뿐이다. onRoute도 export지만 render.ts 26 안에서만 쓴다.

### X55. bake task docs와 pane Files는 workflowDocs를 함께 쓰지만, 묶음 이름과 HOME 줄임은 따로 있다
- source: lib/render.ts:326-330@5528956, lib/render.ts:419@5528956, lib/node/commands/task.ts:160-168@5528956, lib/node/commands/task.ts:183-215@5528956

render.ts `GROUP_TITLE`과 task.ts `GROUP_LABEL`은 같은 표다. render.ts `shortPath`와 task.ts `tildePath`는 같은 규칙이고 HOME을 얻는 방법(인자, os.homedir)과 구분자(`/`, path.sep)만 다르다. 없는 경로 표시도 "not yet"(render.ts 472)과 "(missing)"(task.ts 211)로 따로다.

### X56. lib/docs.ts workflowDocs는 순수 함수이고 TaskView의 여섯 필드만 읽는다
- source: lib/docs.ts:64-137@5528956, lib/docs.ts:4-6@5528956, lib/render.ts:313-323@5528956, lib/node/commands/task.ts:196-197@5528956

읽는 필드는 specId, specPath, tasksDir, taskFiles, branch, pr이고 repo는 호출하는 쪽이 `roots.repo`로 넘긴다. import는 `./speclayout.ts`와 `./taskrecord.ts`(타입)뿐이다. 호출하는 곳은 render.ts paneResources와 task.ts docs(tasks 폴더를 찾으려고 한 번, 목록을 만들려고 한 번 더)다.

### X57. render.ts, docs.ts, taskrecord.ts를 직접 import하는 테스트는 일곱 파일이고 모두 '../lib/<name>.ts' 상대 경로다
- source: test/render.spec.ts:3-12@5528956, test/taskrecord.spec.ts:3@5528956, test/workflow-docs.spec.ts:6-10@5528956, test/flows.spec.ts:6-7@5528956, test/ship-adapter.spec.ts:6@5528956, test/task-command.spec.ts:492-494@5528956, test/tick-interactive.spec.ts:256@5528956

render.spec.ts(test 47개)는 세 모듈을 모두, taskrecord.spec.ts(17개)는 taskrecord를, workflow-docs.spec.ts(13개)는 docs와 taskrecord를, flows.spec.ts(12개)는 render와 taskrecord를 정적으로 import한다. task-command.spec.ts와 tick-interactive.spec.ts는 테스트 안에서 `await import`로 가져온다. 파일을 옮기면 이 경로를 모두 고치거나 원래 자리에 다시 내보내는 파일을 둬야 한다.

### X58. 파일 위치에 묶인 검사가 둘 있다: docs.ts import 검사와 mod tsconfig include
- source: test/workflow-docs.spec.ts:181-186@5528956, mod/tsconfig.json:1-5@5528956, tsconfig.json:1-15@5528956, lib/node/commands/f0.ts:89@5528956

workflow-docs.spec.ts는 `../lib/docs.ts`를 파일로 읽고 모든 import가 `./`로 시작하는지 본다. docs.ts를 하위 폴더로 옮겨 `../speclayout.ts`를 import하면 이 테스트가 깨진다. mod/tsconfig.json은 `../lib/*.ts`만 include하므로 하위 폴더 파일은 register.ts의 import를 따라서만 mod 타입 검사에 들어간다. 루트 tsconfig는 `lib/**/*.ts`를 넣고, check-core는 lib을 재귀로 훑으므로 하위 폴더도 검사된다.

### X59. mod 테스트는 lib을 직접 import하지 않고, docs/images 스크립트는 타입 검사 범위 밖이다
- source: mod/tests/pane.test.ts:1@5528956, mod/tests/task.test.ts:4@5528956, tsconfig.json:14@5528956, docs/images/render-pane.ts:1-8@5528956

mod/tests는 `claude-code/testing`으로 플러그인을 띄워 mod/register.ts의 import를 따라가므로, register.ts의 import만 맞추면 된다. docs/images/render-pane.ts는 `../../lib/render.ts`를 import하지만 루트 tsconfig include(lib, hooks, bin, test)에 없어 render.ts를 옮겨도 `npm run check`가 깨진 경로를 잡지 못한다. 손으로 고쳐야 한다.
