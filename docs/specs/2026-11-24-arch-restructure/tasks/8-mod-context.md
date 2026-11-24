## id
8

## title
mod가 resolveContext와 repoFor로 맥락을 구한다

## goal
pane과 floor의 프로젝트 해석이 node와 같아져 기록과 어긋나지 않는다. O1 추천안의 동작을 mod에 적용한다.

## units
- I1
- D4
- D5
- A3
- A11

## files
- mod/io.ts
- mod/register.ts

## blockers
- 6

## checks
- mod/tests/pane.test.ts
- mod/tests/task.test.ts
- 수동: scratch worktree의 대화형 세션에서 mod가 도는 git 폴더가 세션 cwd인지 확인한다 (R1)

## done-when
- [ ] `mod/io.ts`가 probe 사실을 만들고 `loadProject`와 `loadFloor`가 `resolveContext`를 쓴다.
- [ ] 무인 세션 pane이 `BAKE_PROJECT`로 맥락을 구한다.
- [ ] floor가 `adapters` 폴더를 프로젝트로 세지 않는다.
- [ ] adapter를 mtime이 바뀔 때 다시 읽는다.
- [ ] mod의 `repoOf`, `pickRepo` 호출이 `repoFor`로 바뀌었다.
- [ ] R1을 scratch worktree 세션으로 확인했다.
