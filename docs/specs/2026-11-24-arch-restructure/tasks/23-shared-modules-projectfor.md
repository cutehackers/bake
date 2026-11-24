## id
23

## title
명령 묶음 사이 공유 코드와 projectFor를 lib/node 모듈로 뺀다

## goal
명령 파일을 나눠도 순환과 hook의 명령 파일 import가 생기지 않는다. 같은 `projectFor` 하나가 모든 명령의 맥락을 구한다.

## units
- D14
- D15
- A3

## files
- lib/node/projectfor.ts
- lib/node/launcher.ts
- lib/node/corescan.ts
- lib/node/prlookup.ts
- lib/node/verifyfile.ts
- lib/node/commands/types.ts
- lib/node/commands/f0.ts
- lib/node/commands/f1.ts
- lib/node/commands/f2.ts
- lib/node/commands/f3.ts
- lib/node/commands/f4.ts
- lib/node/commands/setup.ts
- lib/node/commands/launchd.ts
- lib/node/commands/task.ts
- hooks/verify-record.ts
- hooks/setup-refresh.ts
- test/prune.spec.ts
- test/context.spec.ts

## blockers
- 없음

## checks
- test/context.spec.ts

## done-when
- [ ] `projectFor(args, { remember })` 하나가 무인이면 `BAKE_PROJECT`, 아니면 `--project`, 없으면 cwd로 맥락을 구한다. retro candidates만 `remember: false`이고 네 벌 복사본이 없다(O5).
- [ ] `ensureLauncher`와 `launcherPath`, `scanCore`와 `forbiddenNames`, `prLookup`, `verifyFile`이 `lib/node/`의 명령이 아닌 모듈로 옮겨졌고, setup과 launchd의 순환이 끊겼다.
- [ ] hook이 명령 파일을 import하지 않는다.
- [ ] task.ts의 `openTask`가 `requireOpenTask`가 되었다.
- [ ] 쓰지 않는 재수출 세 줄과 쓰지 않는 `allowedToolsArg` import를 지웠다.
- [ ] `Command` 타입(`{name, usage, booleans, run}`)을 `types.ts`에 정의했다.
- [ ] `projectFor`의 순서 시험이 `test/context.spec.ts`에 있다.
