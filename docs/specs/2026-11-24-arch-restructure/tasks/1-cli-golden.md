## id
1

## title
CLI 출력 golden 시험을 base 상태로 고정한다

## goal
이후 모든 차례가 사람이 보는 CLI 출력을 바꾸지 않았는지 비교할 기준이 생긴다. Intent의 "모든 기능이 지금처럼 돈다"를 지킨다.

## units
- I9
- A10

## files
- test/cli-golden.spec.ts
- test/fixtures/cli-golden/

## blockers
- 없음

## checks
- test/cli-golden.spec.ts

## done-when
- [ ] `bake tasks`, `task list`, `task docs`, `inbox`, `paths`, `doctor`, `spec list`의 출력과 종료 코드를 base commit 기준으로 고정했다.
- [ ] base 코드에서 `npm test`가 통과한다.
