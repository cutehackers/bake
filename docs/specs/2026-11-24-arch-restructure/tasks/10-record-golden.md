## id
10

## title
기록 투영의 지금 결과를 golden으로 고정한다

## goal
기록 해석을 옮겨도 결과가 같은지 비교할 기준이 생긴다.

## units
- I9

## files
- test/record-golden.spec.ts
- test/fixtures/record/

## blockers
- 없음

## checks
- test/record-golden.spec.ts

## done-when
- [ ] 지금 `foldRecord`, `computeStatus`, `needsCleanup`, `taskListRow`, `progressSummary` 제목, `lastSession`, `stoppedSinceStart`의 결과를 여러 events fixture(옛 기록, retry 구간, ended 줄 포함)로 JSON 고정했다.
- [ ] 옛 경로 import 기준으로 `npm test`가 통과한다.
