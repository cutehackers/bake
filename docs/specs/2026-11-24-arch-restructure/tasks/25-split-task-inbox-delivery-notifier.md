## id
25

## title
명령 파일을 기능별로 쪼갠다 (task, inbox, delivery, notifier)

## goal
`f1.ts`가 작업 흐름, inbox, 전달, notifier 파일로 갈라진다.

## units
- D13

## files
- lib/node/commands/task.ts
- lib/node/commands/inbox.ts
- lib/node/commands/delivery.ts
- lib/node/commands/notifier.ts

## blockers
- 23

## checks
- 수동: `npm test`로 test/cli-golden.spec.ts가 옮기기 전과 같이 통과하는지 본다 (이 작업은 그 파일을 쓰지 않는다)

## done-when
- [ ] `f1.ts`의 add, tick, runTask, sandboxSettings, retry, tasks가 task.ts에, ask, answer, openTask, inbox, plan, prune이 inbox.ts에, verify, pushGate, handoff가 delivery.ts에, notifierCmd가 notifier.ts에 옮겨졌다.
- [ ] 각 파일이 `{name, usage, booleans, run}`을 내보낸다.
- [ ] 명령 이름은 그대로이고 옛 파일은 27번 작업에서 지운다.
