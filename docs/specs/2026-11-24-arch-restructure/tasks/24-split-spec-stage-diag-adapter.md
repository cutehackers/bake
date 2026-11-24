## id
24

## title
명령 파일을 기능별로 쪼갠다 (spec, stage, diag, adapter)

## goal
`f0.ts`와 `f2.ts`의 일부가 기능 이름의 파일이 된다.

## units
- D13

## files
- lib/node/commands/spec.ts
- lib/node/commands/stage.ts
- lib/node/commands/diag.ts
- lib/node/commands/adapter.ts

## blockers
- 23

## checks
- 수동: `npm test`로 test/cli-golden.spec.ts가 옮기기 전과 같이 통과하는지 본다 (이 작업은 그 파일을 쓰지 않는다)

## done-when
- [ ] `f0.ts`의 spec 구역, stage·route, check-core·paths·doctor와 `f2.ts`의 adapter 구역이 새 파일로 옮겨졌다.
- [ ] 각 파일이 `{name, usage, booleans, run}`을 내보낸다.
- [ ] 명령 이름과 하위 명령 이름은 그대로다.
- [ ] 옛 파일은 지우지 않고 27번 작업에서 지운다.
