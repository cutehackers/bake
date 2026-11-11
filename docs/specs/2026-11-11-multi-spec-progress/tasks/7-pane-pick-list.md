# 7. /bake-pane 고르기 목록

## id

7

## title

`/bake-pane`의 자기 세션 보기 아래에 고르기 목록을 그린다

## goal

어느 세션에서든 `/bake-pane`을 부르면 이 프로젝트의 다른 열린 작업이 진행 요약 버튼으로 보인다. 부르기 전에는 자기 세션 pane이 지금처럼 가볍다(Intent: 다른 세션의 spec을 고를 수 있게 하되 읽기는 사람이 부를 때만).

## files

- mod/register.ts
- mod/tests/pane.test.ts

## blockers

- 6

## acceptance

- A-8 (A118)

## checks

- `claude plugin test mod/tests/pane.test.ts`
- `npm run typecheck`

## done-when

- [ ] `/bake-pane` 전에는 묶인 세션이든 아니든 `tasks/`를 나열하지 않고 자기 작업 외의 기록을 읽지 않는다(`$.fs` 호출 기록).
- [ ] `/bake-pane`이 `loadPickList`를 한 번 불러 이 세션 작업을 뺀 열린 작업을 `sortSummaries` 순서로 만든다.
- [ ] `Other open tasks · read <HH:MM>` 제목과 `pick-<i>` 버튼을 그린다. 비었으면 `No other open tasks`다.
- [ ] 자기 이벤트로는 목록을 다시 읽지 않고, floor 보기에는 목록을 그리지 않는다.
- [ ] `tasks/`가 없음, 못 읽는 기록, 깨진 마지막 줄을 spec §6대로 처리한다.
