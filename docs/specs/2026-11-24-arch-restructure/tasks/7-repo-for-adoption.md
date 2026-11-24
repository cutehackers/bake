## id
7

## title
저장소 루트 고르기를 repoFor로 모으고 stagefile spec 경로를 layout으로 구한다

## goal
pane, `bake task`, spec 명령, stage 기록이 같은 규칙으로 저장소 루트를 고른다.

## units
- D5
- F9
- A4

## files
- lib/node/specs.ts
- lib/node/stagefile.ts
- lib/node/commands/task.ts
- lib/node/commands/f0.ts
- lib/node/commands/f1.ts
- hooks/headless-guard.ts
- test/workflow-docs.spec.ts

## blockers
- 6

## checks
- test/workflow-docs.spec.ts

## done-when
- [ ] `specs.ts`, `layoutRoots` 호출(run-task, headless-guard), stagefile, `bake task`, `bake spec new`가 `repoFor`를 쓴다.
- [ ] stagefile의 spec 경로가 adapter layout으로 구한 경로다.
- [ ] `f1.ts` handoff의 `remote get-url` 호출이 ctx.remote를 쓰도록 바뀌었다(규칙 (4)).
- [ ] layout이 있는 adapter에서 stage 기록이 layout 경로를 가리키는 시험이 통과한다.
