## id
13

## title
titleOf와 기록 줄 생성을 모은다

## goal
작업 제목이 한 규칙이고 기록 줄을 만드는 곳이 한 곳이다.

## units
- D8
- D9
- D6
- I4
- F5
- A6

## files
- lib/record/lines.ts
- lib/record/files.ts
- lib/record/progress.ts
- lib/node/tasks.ts
- lib/node/stagefile.ts
- hooks/verify-record.ts
- lib/node/commands/task.ts
- lib/node/commands/f1.ts
- lib/node/commands/f0.ts
- lib/render.ts
- mod/register.ts
- test/record.spec.ts
- test/cli-golden.spec.ts
- test/fixtures/cli-golden/

## blockers
- 12

## checks
- test/record.spec.ts
- test/cli-golden.spec.ts

## done-when
- [ ] `titleOf`가 spec 제목, spec id, 기록 제목, 요청 제목, 작업 id 순으로 고르고 pane, floor, `bake tasks`, `bake task list`가 모두 쓴다(O4). 바뀐 출력은 cli-golden에 사람이 고른 변경으로 반영했다.
- [ ] 단계를 모른다는 표시를 사실 하나로 넘기고 출력마다 지금 모양으로 그린다.
- [ ] `lib/record/lines.ts`가 기록 줄을 만들고 경로는 `tasks.ts`만 안다. `hooks/verify-record.ts`가 `appendEvent`를 쓴다.
- [ ] stagefile `applyEvent`가 줄을 덧붙인 뒤에만 다시 접는다.
- [ ] mod의 `PaneTaskContext` 변환과 stage 줄이 없는 작업의 단계 복원이 투영을 쓴다.
- [ ] 줄 생성 결과가 지금 JSON과 같다.
