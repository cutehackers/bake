# 1. lib/docs.ts에 workflowDocs 순수 함수를 만든다

## id
1

## title
lib/docs.ts에 workflowDocs 순수 함수를 만든다

## goal
pane, 원격 칩, `bake task docs`가 같이 쓸 문서 목록이 한 곳에서 나온다. Intent의 "문서 목록을 한 곳에서 계산하고 CLI와 pane이 같이 쓰는 구조"를 맡는다.

## units
D1, D2, D4, D5, I1, I4, I5, F4, F5, F9, F12, A1

## files
- lib/docs.ts
- test/workflow-docs.spec.ts

## blockers
(none)

## checks
- test/workflow-docs.spec.ts

## done-when
- [ ] test/workflow-docs.spec.ts를 먼저 쓰고, 출처 넷(기록 spec id, artifact 줄, task-files 줄, layout.named) 조합이 묶음과 순서대로 나오는 것을 확인한다
- [ ] 같은 경로는 한 번만 나오고, 경로가 다른 artifact 항목은 파일 이름 라벨로 따로 보인다
- [ ] 저장소 루트가 없으면 named와 저장소 쪽 항목이 빠지고, 구분자가 든 task-files 이름은 버려진다
- [ ] lib/docs.ts가 node 내장 모듈을 import하지 않는다
- [ ] `npm run check`가 통과한다
