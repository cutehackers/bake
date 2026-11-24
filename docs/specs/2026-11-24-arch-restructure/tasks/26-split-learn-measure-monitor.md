## id
26

## title
명령 파일을 기능별로 쪼갠다 (learn, measure, monitor)

## goal
`f0.ts`의 note, `f2.ts`의 retro와 collect, `f3.ts`, `f4.ts`가 기능 이름의 파일이 된다.

## units
- D13

## files
- lib/node/commands/learn.ts
- lib/node/commands/measure.ts
- lib/node/commands/monitor.ts

## blockers
- 23

## checks
- test/retro.spec.ts
- test/gate-retro-metrics.spec.ts

## done-when
- [ ] note, retro, collect가 learn.ts에, `f3.ts` 전체가 measure.ts에, `f4.ts` 전체가 monitor.ts에 옮겨졌다.
- [ ] 각 파일이 `{name, usage, booleans, run}`을 내보낸다.
- [ ] 명령 이름은 그대로이고 옛 파일은 27번 작업에서 지운다.
