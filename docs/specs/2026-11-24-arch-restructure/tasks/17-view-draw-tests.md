## id
17

## title
render.spec.ts를 view.spec.ts와 draw.spec.ts로 나눈다

## goal
나뉜 구조를 시험도 같은 경계로 지킨다.

## units
- D10
- D19
- A7

## files
- test/view.spec.ts
- test/draw.spec.ts
- test/render.spec.ts

## blockers
- 16

## checks
- test/view.spec.ts
- test/draw.spec.ts

## done-when
- [ ] 기존 `render.spec.ts`의 경우가 모델은 view.spec.ts, 그리기는 draw.spec.ts로 나뉘어 통과한다.
- [ ] `test/render.spec.ts`를 지웠다.
