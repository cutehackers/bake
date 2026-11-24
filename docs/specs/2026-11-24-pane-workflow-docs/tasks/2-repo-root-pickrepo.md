# 2. spec 줄에 repo를 남기고 pickRepo로 저장소 루트를 고른다

## id
2

## title
spec 줄에 repo를 남기고 pickRepo로 저장소 루트를 고른다

## goal
worktree에서 만든 spec을 어느 세션이 이어 가도 같은 spec 경로를 가리킨다. Intent의 "다른 worktree나 세션에서 이어 가도 pane이 실제 파일을 가리킨다"를 CLI 쪽에서 맡는다.

## units
D3, I3, F1, A3

## files
- lib/speclayout.ts
- lib/taskrecord.ts
- lib/node/commands/f0.ts
- lib/node/commands/task.ts
- test/speclayout.spec.ts
- test/taskrecord.spec.ts
- test/task-command.spec.ts

## blockers
(none)

## checks
- test/speclayout.spec.ts
- test/taskrecord.spec.ts
- test/task-command.spec.ts

## done-when
- [ ] 테스트를 먼저 쓴다. pickRepo가 view.repo, 세션 toplevel, main checkout 순서로 처음 값을 고른다
- [ ] foldRecord가 spec 줄의 repo를 view.repo로 읽고, 없으면 null이다
- [ ] worktree에서 부른 `bake spec new --task`와 `bake task files`가 그 toplevel을 repo로 쓴다
- [ ] CLI의 spec 경로 계산이 pickRepo를 쓴다. 옛 기록은 고쳐 쓰지 않는다
- [ ] `npm run check`가 통과한다
