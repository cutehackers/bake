## id
27

## title
registry로 dispatch, HELP, 플래그를 만들고 f0–f4를 지운다

## goal
명령 이름, 사용법, boolean 플래그가 registry 하나에서 나오고 개발 단계 이름의 파일이 사라진다.

## units
- I7
- D13
- D16
- D17
- F6
- D19
- A9

## files
- lib/node/commands/index.ts
- bin/bake.ts
- lib/headless.ts
- lib/node/commands/f0.ts
- lib/node/commands/f1.ts
- lib/node/commands/f2.ts
- lib/node/commands/f3.ts
- lib/node/commands/f4.ts
- test/commands.spec.ts
- test/cli.spec.ts
- test/doctor.spec.ts
- test/prune.spec.ts
- test/cli-golden.spec.ts

## blockers
- 24
- 25
- 26

## checks
- test/commands.spec.ts
- test/cli.spec.ts
- test/doctor.spec.ts
- test/prune.spec.ts

## done-when
- [ ] `commands/index.ts`가 registry를 모으고 `bin/bake.ts`가 명령 이름을 적지 않는다. `dev`도 registry에 있다.
- [ ] dispatch, HELP, boolean 합집합이 모두 registry에서 나오고 HELP 목록과 dispatch 목록이 같다. `notifier`가 HELP에 나온다.
- [ ] 무인 `dev`는 exit 3이고, 모르는 명령은 exit 2, 무인에서 막힌 명령은 exit 3이다.
- [ ] `boundary`는 boolean, `baseline`은 삭제, `note --json <file>`은 파일을 읽고 `--json -`는 그대로다(O7).
- [ ] 무인 허용 표(`lib/headless.ts`)의 이름이 registry에 있는지 `commands.spec.ts`가 본다.
- [ ] 무인 `bake gates check`가 `BAKE_PROJECT`를 쓴다(O5).
- [ ] `test/doctor.spec.ts`, `test/prune.spec.ts`, `test/cli.spec.ts`의 import가 새 경로다.
- [ ] `lib/node/commands/f0.ts`–`f4.ts`를 지웠다.
- [ ] cli-golden이 사람이 고른 변경 외에는 그대로 통과한다.
