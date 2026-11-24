## id
16

## title
render.ts를 lib/view와 lib/draw로 나눈다

## goal
화면 모델과 그리기가 갈리고 문구는 view가 만든다.

## units
- D10
- I5
- D19
- A7

## files
- lib/view/pane.ts
- lib/view/files.ts
- lib/view/floor.ts
- lib/view/summary.ts
- lib/draw/term.ts
- lib/draw/svg.ts
- lib/draw/chip.ts
- lib/render.ts
- lib/node/commands/task.ts
- mod/register.ts
- docs/images/render-pane.ts
- test/flows.spec.ts
- test/ship-adapter.spec.ts
- test/render-golden.spec.ts

## blockers
- 15

## checks
- test/render-golden.spec.ts
- test/flows.spec.ts
- test/ship-adapter.spec.ts

## done-when
- [ ] `lib/view/`는 `lib/draw/`를 import하지 않는다. `lib/draw/`는 `lib/view/`와 자기 폴더만 import한다.
- [ ] `filesModel`이 chip 입력만 담고, 모델 문구("YOUR TURN · " 등)는 view에 남는다.
- [ ] `GROUP_TITLE`과 `GROUP_LABEL`, `shortPath`와 `tildePath`가 하나씩으로 합쳐졌다.
- [ ] mod `floorTree`가 draw의 floor 줄을 쓴다.
- [ ] `lib/render.ts`를 지웠고 옛 경로에 재수출 파일도 없다.
- [ ] `docs/images/render-pane.ts`의 import를 고쳤고 스크립트가 돈다.
- [ ] render-golden 출력이 글자 단위로 같다.
