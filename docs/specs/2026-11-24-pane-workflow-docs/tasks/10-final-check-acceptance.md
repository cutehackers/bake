# 10. 전체 검사와 실제 pane 확인을 acceptance에 남긴다

## id
10

## title
전체 검사와 실제 pane 확인을 acceptance에 남긴다

## goal
자동 테스트로 못 보는 부분(실제 Mac 기본 앱, Finder, 터미널과 Desktop pane)을 scratch 저장소에서 확인하고 결과를 남긴다.

## units
A14, A15, A16

## files
- docs/acceptance.md

## blockers
1, 2, 3, 4, 5, 6, 7, 8, 9

## checks
- 수동: `npm run check`를 돌려 check-core가 lib/docs.ts를 포함해 통과하고 완료 조건 1–20의 테스트가 모두 통과하는지 본다
- 수동: scratch 저장소의 worktree에서 `bin/bake dev`로 세션을 열고 spec을 만든 뒤, Desktop과 터미널 pane에서 Spec의 Open과 tasks 폴더의 Show in Finder를 누른다

## done-when
- [ ] `npm run check`가 통과하고 core 검사(check-core)가 lib/docs.ts를 포함해 프로젝트 이름과 경로를 찾지 못한다
- [ ] SPEC 완료 조건 1–20의 테스트가 통과하고 §4.9 표가 그대로다
- [ ] scratch worktree에서 Spec이 Mac 기본 앱으로 열리고 Show in Finder가 tasks 폴더를 Finder에서 연다
- [ ] pane 경로가 worktree 아래다
- [ ] R3(폴더의 open과 open -R 동작)의 확인 결과를 docs/acceptance.md에 남긴다. R2 확인 결과가 있으면 같이 남긴다
- [ ] 결과를 docs/acceptance.md에 남긴다
