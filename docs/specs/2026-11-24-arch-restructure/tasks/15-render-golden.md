## id
15

## title
화면 출력 golden을 render.ts 기준으로 고정한다

## goal
render.ts를 나눠도 출력이 같은지 글자 단위로 비교할 기준이 생긴다.

## units
- I9
- R3
- A7

## files
- test/render-golden.spec.ts
- test/fixtures/render-golden/

## blockers
- 없음

## checks
- test/render-golden.spec.ts

## done-when
- [ ] 고정 입력의 `renderLines`, `renderSvg`, `renderFloorLines`, `renderFloorSvg`, `summaryLines`, `renderFilesLines` 출력을 현재 `lib/render.ts` 기준으로 고정했다.
- [ ] R3의 `floorTree` 문구를 고정했다. node:test가 `mod/register.ts`를 import할 수 없으면 `mod/tests/pane.test.ts`에서 고정하고 이 작업의 `files`에 더한다.
- [ ] `npm test`가 통과한다.
