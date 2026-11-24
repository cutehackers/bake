# 6. render가 workflowDocs로 묶음별 Files를 그린다

## id
6

## title
render가 workflowDocs로 묶음별 Files를 그린다

## goal
pane Files가 Task, Spec, Project, Delivery 묶음으로, 보기만 해도 무엇이고 무엇을 할 수 있는지 알게 그려진다. Intent의 "문서를 모아 보이고 UX를 분명하게"를 렌더 순수 함수에서 맡는다.

## units
D11, D12, D14, A2

## files
- lib/render.ts
- test/render.spec.ts

## blockers
1

## checks
- test/render.spec.ts

## done-when
- [ ] test/render.spec.ts를 먼저 쓴다. spec 줄 없이 artifact 줄만 있는 기록의 paneResources에 Spec과 Tasks가 있고, artifact도 layout도 없으면 Task record와 Delivery만 있다
- [ ] specLocation이 null이면 brief와 breakdown만 Spec 묶음에 있다
- [ ] paneResources가 workflowDocs 결과를 PaneResource로 옮기는 얇은 함수가 되고, resourceChip이 kind로 배지를 고른다
- [ ] 묶음 머리, 항목 수, 배지, 이름, 보조 글이 D14와 같고 비어 있는 묶음은 머리가 없다
- [ ] ✓, not yet, ●와 굵은 이름 상태 표시를 그린다
- [ ] 원격은 Task files · n of total 칩 하나로, 터미널은 개별 파일 모두와 `[Open]` `[Reveal]` `[Show in Finder]` 글자 버튼으로 그린다
- [ ] floor 출력에 문서 목록이 없고 기존 floor, 브랜치, PR 테스트가 고치지 않고 통과한다
- [ ] `npm run check`가 통과한다
