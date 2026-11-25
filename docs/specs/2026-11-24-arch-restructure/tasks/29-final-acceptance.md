## id
29

## title
여섯 commit과 실제 세션을 확인하고 acceptance에 기록한다

## goal
차례별 commit 규칙, 실제 세션 동작, 문서 갱신이 지켜졌음을 기록으로 남긴다.

## units
- D1
- I9
- I10
- F8
- A2
- A11
- A12
- A13

## files
- docs/acceptance.md

## blockers
- 28

## checks
- 수동: 차례 commit마다 `npm run check`와 docs/acceptance.md의 완료 조건 1–20 절차를 돌리고 hook 실패 시험이 exit 0임을 본다 (A2)
- 수동: scratch 저장소에서 `bin/bake dev`로 대화형 세션과 worktree 세션의 pane, floor를 보고 무인 작업 하나를 tick으로 PR까지 돌린다 (A11)
- 수동: SPEC §5의 결정 117번을 읽고 세 문서에서 `f0.ts`–`f4.ts`, `lib/render.ts`, `lib/docs.ts`를 grep한다 (A12)
- 수동: `git branch`, `git worktree list`, `git status -sb`를 본다 (A13)

## done-when
- [ ] commit이 해결6, 1, 2, 5, 3, 4 순서로 여섯 개이고 각 commit에서 `npm run check`와 완료 조건 1–20이 통과했다.
- [ ] 각 commit에서 hook 실패 시험이 exit 0이다.
- [ ] 실제 세션에서 pane 단계, Files, floor가 바꾸기 전과 같고 무인 작업이 PR까지 갔다.
- [ ] R1 확인 결과를 acceptance 기록에 남겼다.
- [ ] 세 문서에서 옛 경로 grep 결과가 없다.
- [ ] branch와 worktree 목록이 시작 때와 같고 remote에 새 commit이 없다.
