## id
21

## title
effects를 분리하고 register.ts를 연결만 하게 한다

## goal
부수 효과가 한 곳에 모이고 effect 실패가 화면을 깨지 않는다.

## units
- D11
- I6
- F3
- I8
- A8

## files
- mod/effects.ts
- mod/io.ts
- mod/register.ts
- mod/tests/pane.test.ts
- mod/tests/task.test.ts

## blockers
- 19
- 20

## checks
- mod/tests/pane.test.ts
- mod/tests/task.test.ts

## done-when
- [ ] `mod/effects.ts`가 effect를 실행하고 결과를 msg로 돌려준다. 예외는 실패 msg가 되어 pane이 직전 화면을 그린다.
- [ ] `$.fs`, `$.process`는 `mod/io.ts`만, `$.ui`는 `mod/effects.ts`만 쓴다.
- [ ] `mod/register.ts`는 이벤트를 msg로 잇는 일만 하고 모듈 수준 `let`이 없다.
- [ ] `mod/tests`가 통과한다.
- [ ] `npm run typecheck:mod`와 `claude plugin test`가 통과한다.
