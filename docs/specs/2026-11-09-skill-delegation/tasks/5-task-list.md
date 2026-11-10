# 5. bake task list 경로 줄과 정리 필요 안내

## id
5

## title
`bake task list`에 연결 경로 줄과 정리 필요 안내를 낸다

## goal
사람이 `bake task list`에서 작업이 가리키는 프로젝트 산출물과 방치된 작업을 한눈에 본다. Intent의 넷째 항목(정리 대상 표시)이다.

## files
- lib/node/commands/task.ts
- test/task-command.spec.ts

## blockers
1, 4

## acceptance
- A-7
- A-12 중 `list` 부분
- 근거: D71

## checks
- `node --test test/task-command.spec.ts`
- `npm run typecheck`

## done-when
- [ ] 첫 줄 형식 `id  stage  holder  time  title`은 그대로다.
- [ ] 연결된 경로가 있으면 다음 줄에 들여써서 `spec: <path>  tasks: <dir>`가 나온다.
- [ ] `needsCleanup`이 참인 작업에 `정리 필요: bake task end <id> abandoned`가 나온다.
- [ ] implement에서 멈춘 작업과 triage에서 멈춘 작업이 모두 표시된다.
- [ ] `hooks/hooks.json`은 바뀌지 않았다.
