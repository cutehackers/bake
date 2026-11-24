## id
20

## title
mod/view.ts에 view를 만든다

## goal
pane과 floor 요소를 State에서 순수하게 만든다.

## units
- I6
- D11
- D12
- D10
- A8

## files
- mod/view.ts
- test/mod-view.spec.ts

## blockers
- 19

## checks
- test/mod-view.spec.ts

## done-when
- [ ] `view(state, el)`이 `lib/view`와 `lib/draw`로 요소를 만들고 `$`를 부르지 않는다.
- [ ] `drawn`과 `drawnPicked`가 함수 하나가 되었다.
- [ ] 묶기·풀기·기록 갱신 순서가 달라도 같은 화면이다.
- [ ] `mod/view.ts`가 Claude Code 런타임 값을 import하지 않는다.
