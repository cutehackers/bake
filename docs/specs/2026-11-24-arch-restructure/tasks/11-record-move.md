## id
11

## title
기록 해석 파일을 lib/record로 옮긴다

## goal
이벤트 타입, 접기, 상태 계산, 작업 문서가 `lib/record/` 한 폴더에 모인다.

## units
- D6
- I4
- D19
- A6

## files
- lib/record/fold.ts
- lib/record/status.ts
- lib/record/docs.ts
- lib/taskrecord.ts
- lib/status.ts
- lib/docs.ts
- lib/metrics.ts
- lib/render.ts
- lib/io.ts
- lib/node/approvals.ts
- lib/node/stagefile.ts
- lib/node/tasks.ts
- hooks/headless-guard.ts
- lib/node/commands/f1.ts
- lib/node/commands/f3.ts
- lib/node/commands/task.ts
- mod/register.ts
- mod/tsconfig.json
- test/flows.spec.ts
- test/render.spec.ts
- test/ship-adapter.spec.ts
- test/status.spec.ts
- test/task-command.spec.ts
- test/taskrecord.spec.ts
- test/tick-interactive.spec.ts
- test/workflow-docs.spec.ts
- test/record-golden.spec.ts

## blockers
- 10

## checks
- test/taskrecord.spec.ts
- test/flows.spec.ts
- test/record-golden.spec.ts
- test/workflow-docs.spec.ts

## done-when
- [ ] `lib/record/fold.ts`가 이벤트 타입, `parseEvents`, `foldRecord`를, `status.ts`가 `computeStatus`를, `docs.ts`가 `workflowDocs`(그대로 옮김)를 담는다.
- [ ] 옛 경로(`lib/taskrecord.ts`, `lib/status.ts`, `lib/docs.ts`)를 지웠고 재수출 파일도 없으며 모든 import가 새 경로다. (`lib/status.ts`는 `lib/record/status.ts`로 옮기며 없어진다.)
- [ ] `test/workflow-docs.spec.ts`의 import 검사가 "순수 층만 import"로 바뀌었다.
- [ ] `mod/tsconfig.json`이 `lib/` 하위 폴더를 싣고, `npm run typecheck:mod`와 `claude plugin test`가 통과한다(R4).
- [ ] golden이 그대로 통과한다.
