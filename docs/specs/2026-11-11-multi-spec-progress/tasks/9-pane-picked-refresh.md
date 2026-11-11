# 9. 고른 작업 보기의 갱신과 경계 동작

## id

9

## title

고른 작업 보기를 자기 이벤트 때 갱신하고 끝남, 보관, 묶기, 닫기를 처리한다

## goal

고른 동안 다른 세션의 단계 변화가 타이머 없이 그림에 반영된다(D16 안). 자기 세션 pane은 계속 가볍다(Intent: 자기 세션은 타이머 없이 가볍게).

## files

- mod/register.ts
- mod/tests/pane.test.ts

## blockers

- 8

## acceptance

- A-10 (A120)
- A-11 (A121)

## checks

- `claude plugin test mod/tests/pane.test.ts`
- `npm run typecheck`

## done-when

- [ ] `prompt.submit`, `tool.call`, `turn.complete` 때 고른 기록을 stat해 수정 시각이 바뀐 때만 읽고, 그린 내용이 바뀐 때만 `$.ui.invalidate`를 부른다.
- [ ] 자기 이벤트가 없으면 다시 그리지 않는다. 자기 세션 보기와 고른 작업 보기는 `$.clock.every`를 부르지 않는다(A25).
- [ ] 고른 작업 폴더가 사라지면 `archived`를 그리고 `pick-back`만 남기며 더 읽지 않는다.
- [ ] 이 세션이 고른 작업을 `bake task bind`로 묶으면 보기가 `session`으로 돌아간다.
- [ ] `ui.close` 뒤에는 `session`으로 돌아가고 고른 작업을 잊으며 고르기 목록과 `read <HH:MM>`은 남는다.
