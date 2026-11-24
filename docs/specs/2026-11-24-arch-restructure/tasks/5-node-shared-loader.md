## id
5

## title
node의 기록, spec 제목, state 읽기를 공유 loader로 바꾼다

## goal
node와 mod가 같은 loader를 각자의 Reader로 부른다.

## units
- I8
- D2
- I10

## files
- lib/node/tasks.ts
- lib/node/specs.ts
- lib/node/stagefile.ts
- lib/node/approvals.ts
- hooks/headless-guard.ts
- lib/node/commands/f0.ts
- lib/node/commands/f1.ts
- lib/node/commands/f2.ts
- lib/node/commands/f3.ts
- lib/node/commands/f4.ts
- lib/node/commands/task.ts
- lib/node/commands/setup.ts
- lib/node/commands/launchd.ts
- hooks/*.ts (R5로 async가 번지는 호출부)
- test/io.spec.ts
- test/cli-golden.spec.ts

## blockers
- 1
- 3

## checks
- test/io.spec.ts
- test/cli-golden.spec.ts

## done-when
- [ ] `readEvents`, `readRecord`, `readSpecs`, spec 제목, state 읽기가 공유 loader와 node Reader를 쓴다.
- [ ] R5의 async 전파를 따라 호출 사슬이 모두 고쳐졌다.
- [ ] adapter 목록 읽기는 이 작업에서 건드리지 않는다.
- [ ] hook은 예외가 나도 exit 0이다.
- [ ] `npm run check`가 통과한다.
