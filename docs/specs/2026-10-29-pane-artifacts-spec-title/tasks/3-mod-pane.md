## id

3

## title

`mod/register.ts`: 자료 칩, 복사 알림 toast, `userHome`, `refreshSpec`(mtime이 바뀔 때만 읽기), `/bake-pane`·`/bake-floor`의 `text` 응답 (spec 4.1–4.3, 결정2, 결정4, 결정7, 결정9)

## goal

Desktop pane에서 자료를 누르면 복사 결과가 toast로 뜨고, 자료가 간격 있는 칩으로 놓이고, Task 줄 위에 spec 제목이 보인다. `/bake-pane`과 `/bake-floor`는 오류처럼 보이는 줄 대신 결과 한 줄을 답한다. Intent의 첫째부터 넷째 항목에 해당한다.

## files

- `mod/register.ts`
  - `resourceTree`: 자료 버튼의 `onPress`가 `$.ui.copy` 결과로 `$.ui.toast(copyNotice(...))`를 부른다. copy가 throw하면 `{ isCopied: false, reason: 'error' }`로 보고, toast가 throw하면 무시한다. 원격 화면은 spec 4.1의 칩 구조로 그린다.
  - `userHome`: `$.env.get('HOME')`을 늘 읽어 둔다.
  - `refreshSpec`: spec 4.2대로 `specPath`, `specMtime`, `specText`를 두고, `apply`와 `/bake-pane` 핸들러에서 `refreshTask` 다음에 부른다. `drawn()`의 `ctx.spec`은 `specText ?? task.specId`(specId가 없으면 null)다.
  - `bake-pane`, `bake-floor` 핸들러는 spec 4.3의 `{ text }`를 돌려주고 핸들러 안 예외를 잡는다.
- `mod/tests/task.test.ts`

범위:

- 터미널 자료 목록은 바꾸지 않는다. 브랜치 버튼에만 복사 알림을 단다.
- floor에는 spec 줄을 넣지 않는다.
- 묶인 작업이 없는 세션은 spec.md를 stat하거나 읽지 않는다.
- `mod/tests/pane.test.ts`, `hooks/`, `lib/node/`, `lib/headless.ts`, `lib/metrics.ts`, `lib/taskrecord.ts`, `skills/bake-note/`, `skills/bake-retro/`는 고치지 않는다.
- spec 7절 위험: mod 테스트 도구가 `ui.toast`를 가로채지 못할 수 있다. 그러면 A-2, A-3의 toast 글 확인은 작업 2의 `copyNotice` 테스트와 작업 4의 수동 확인이 맡고, 그렇게 나눈 것을 작업 결과에 적는다.

## blockers

2 (`lib/render.ts`의 새 함수와 `PaneTaskContext.spec`을 import한다)

## acceptance

A-2, A-3, A-4(mod 부분), A-7, A-8, A-9, A-10, A-14, A-15

## checks

- `npm run typecheck:mod`
- `npm run test:mod`
- `git diff --stat 71c882f -- hooks lib/node lib/headless.ts lib/metrics.ts lib/taskrecord.ts skills/bake-note skills/bake-retro` (출력이 비어야 한다)
- `npm run check`

## done-when

- [ ] mod 테스트를 구현보다 먼저 붙였다.
- [ ] A-2, A-3 테스트(복사 결과 toast, throw를 실패로 처리, press가 예외 없이 끝남)가 통과한다.
- [ ] A-4 mod 테스트(칩 구조, `copy-<i>`가 같은 동작, PR 이름이 Link)가 통과하고 기존 A49 터미널 확인이 그대로 통과한다.
- [ ] A-7, A-8, A-9 테스트가 통과하고 기존 A24(3) 테스트가 그대로 통과한다.
- [ ] A-10 테스트(열림, `waiting for room`, `could not open:`)가 통과한다.
- [ ] A-14 diff 검사의 출력이 비어 있다.
- [ ] `npm run typecheck:mod`와 `npm run check`가 exit 0이고 한 커밋으로 남겼다.
