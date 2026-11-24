## id
19

## title
mod/state.ts에 State와 reduce를 만든다

## goal
mod의 바뀌는 값이 State 하나이고 이벤트 처리 순서를 시험할 수 있다.

## units
- I6
- D11
- D12
- F3
- A8

## files
- mod/state.ts
- test/mod-state.spec.ts

## blockers
- 없음

## checks
- test/mod-state.spec.ts

## done-when
- [ ] `State`가 모듈 수준 `let` 36개와 `floorTitles` Map을 대신하고, `reduce(state, msg)`가 `{ state, effects }`를 낸다.
- [ ] `mod/state.ts`가 `$`와 Claude Code 런타임 값을 import하지 않는다.
- [ ] 다른 세션 이벤트에 읽기 effect가 없고 타이머가 없다.
- [ ] 실패 msg 뒤 state가 직전 값이다.
- [ ] 묶기·풀기·기록 갱신 순서가 달라도 같은 state다.
