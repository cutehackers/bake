# 8. 고른 작업 보기

## id

8

## title

`pick-<i>`로 고른 작업의 단계 그림을 보기만 하는 화면을 더한다

## goal

고르기 목록에서 누른 spec의 workflow를 자기 세션 pane과 같은 단계 그림으로 본다. 묶기와 기록 쓰기는 하지 않는다(Intent: 보기만 넓히고 일을 맡는 규칙은 그대로).

## files

- mod/register.ts
- lib/render.ts
- mod/tests/pane.test.ts
- test/render.spec.ts

## blockers

- 7

## acceptance

- A-9 (A119)

## checks

- `claude plugin test mod/tests/pane.test.ts`
- `node --test test/render.spec.ts`
- `npm run typecheck`

## done-when

- [ ] `PaneTaskContext.picked`가 참이면 `elsewhere` 줄이 `Held by session <앞 8자> · view only`(없으면 `No session holds it · view only`)이고 대기 카드 본문은 `OTHER_SESSION`이다.
- [ ] `pick-<i>`가 그 작업의 마지막 `stage` 줄로 `paneModel`, `Task:`, `Spec:`, `Files`를 그리고 맨 위에 `pick-back` 버튼을 둔다.
- [ ] 고르기와 돌아가기에서 `$.fs.write`가 없고(`render.log` 제외) `taskId`가 그대로다.
- [ ] `pick-back`이 자기 세션 그림으로 돌린다.
