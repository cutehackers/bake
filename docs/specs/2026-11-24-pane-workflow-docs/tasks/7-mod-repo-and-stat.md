# 7. mod가 저장소 루트를 pickRepo로 고르고 정해진 때만 stat한다

## id
7

## title
mod가 저장소 루트를 pickRepo로 고르고 정해진 때만 stat한다

## goal
worktree에서 만든 spec의 pane 경로가 실제 파일을 가리키고, 아직 없는 문서는 흐리게 보인다. mod의 읽기 제한은 넓히지 않는다.

## units
I2, I7, D7, F2, F6, A4, A7, A8, A12

## files
- mod/register.ts
- mod/tests/pane.test.ts

## blockers
1, 2, 6

## checks
- mod/tests/pane.test.ts
- test/view.spec.ts
- test/draw.spec.ts

## done-when
- [ ] mod/tests/pane.test.ts를 먼저 쓴다. repo가 worktree인 기록은 Spec 경로가 그 worktree 아래이고, worktree가 없으면 main checkout 아래다
- [ ] locate가 pickRepo에 view.repo, 세션 cwd toplevel, main checkout 순서로 넘기고, 없는 경로는 후보에서 뺀다
- [ ] pane을 그리는 동안 폴더 나열 호출이 없다
- [ ] 목록 경로의 stat은 작업 기록 mtime이 바뀐 이벤트와 /bake-pane 때만 일어나고, 같은 mtime에서는 없다. 타이머가 없다
- [ ] stat이 없다고 한 항목은 not yet 흐린 글과 복사 버튼만 있고, stat 예외면 있는 항목처럼 그린다
- [ ] stat이나 workflowDocs가 예외를 내도 직전 목록(없으면 Task record만)을 그리고 hook과 세션을 막지 않는다
- [ ] 원격에서 Task files · n of total 칩이 pane에 하나 나오고 터미널에는 개별 파일이 모두 있다
- [ ] `npm run check`가 통과한다
