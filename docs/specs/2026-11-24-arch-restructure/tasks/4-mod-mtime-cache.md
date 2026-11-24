## id
4

## title
mod의 mtime 읽기 여섯 곳과 floor를 MtimeCache로 바꾼다

## goal
pane과 floor가 mtime이 바뀐 파일만 읽고, 규칙이 한 곳에 있다.

## units
- I8
- D2

## files
- mod/io.ts
- mod/register.ts

## blockers
- 1
- 3

## checks
- mod/tests/pane.test.ts
- mod/tests/task.test.ts

## done-when
- [ ] `awaitAutoTask`, `refreshTask`, `refreshOwnDocs`, `refreshSpec`, `refreshPicked`, `floorSpecTitle`의 mtime 비교가 `MtimeCache` 호출로 바뀌었다.
- [ ] floor가 바뀐 파일만 읽는다.
- [ ] `mod/io.ts`가 `$.fs`를 감싸 `Reader`를 만든다.
- [ ] pane, floor 화면이 바뀌기 전과 같다.
- [ ] `npm run typecheck:mod`와 `claude plugin test`가 통과한다.
