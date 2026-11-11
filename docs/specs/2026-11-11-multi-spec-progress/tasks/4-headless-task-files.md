# 4. 무인 실행에서 bake task files만 허용

## id

4

## title

무인 실행이 `bake task files`만 부를 수 있게 한다

## goal

무인 `/bake`도 accept마다 끝난 task 파일을 기록할 수 있어, 무인 작업만 task 파일 수가 비어 보이지 않는다. `bake task`의 다른 하위 명령은 계속 막는다(D38).

## files

- lib/headless.ts
- bin/bake.ts
- test/headless.spec.ts

## blockers

- 2

## acceptance

- A-4 (A114)

## checks

- `node --test test/headless.spec.ts test/retro.spec.ts`
- `npm run typecheck`
- `bin/bake check-core`

## done-when

- [ ] `lib/headless.ts`의 `checkPart`와 `bin/bake.ts`의 무인 검사가 `bake task files <id> --done 1-a.md`를 허용한다.
- [ ] `bake task new x`, `bake task bind <id>`, `bake task end <id> pr`, `bake task list`는 지금처럼 막힌다.
- [ ] 따옴표나 연결 명령으로 막힌 `task` 하위 명령을 통과시킬 수 없음을 테스트로 확인한다.
