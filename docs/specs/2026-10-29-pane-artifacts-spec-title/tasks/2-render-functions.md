## id

2

## title

`lib/render.ts` 순수 함수(`shortPath`, `copyNotice`, `resourceChip`, `specTitle`)를 더하고 spec 줄을 그린다(`renderLines`, `renderSvg`) (spec 4.1, 4.2, 결정3, 결정5, 결정6, 결정8)

## goal

mod가 그대로 가져다 쓸 순수 함수가 생긴다. 이 함수들이 알림 글, 칩 글, spec 제목, spec 줄을 만들고, 그 규칙을 node 테스트로 확인할 수 있다. Intent의 결과 알림, 칩 배치, "spec.md 첫 제목" 표시에 해당한다.

## files

- `lib/render.ts`
  - `shortPath`, `copyNotice`, `resourceChip`, `specTitle`을 spec 4.1, 4.2대로 더한다.
  - `PaneTaskContext.spec`과 `PaneModel.spec`을 더한다.
  - `renderLines`는 제목 줄 다음, `Task:` 줄 바로 위에 spec 줄을 한 줄로 그리고 `cols`에 맞춰 `…`로 줄인다. `renderSvg`는 같은 자리에 `fit(m.spec, inner, 12)`로 그리고 아래 줄을 내린다.
- `test/render.spec.ts`

범위:

- mod는 작업 3 전까지 `ctx.spec`을 넘기지 않는다. `ctx.spec`이 없거나 null이면 spec 줄을 그리지 않는다. 그래야 이 작업만으로 `npm run check`(mod 테스트 포함)가 통과한다.
- 루트 `tsconfig.json`은 `mod/`를 포함하지 않는다. `npm run typecheck:mod`는 작업 3에서 맞춘다.
- `paneResources`와 작업 기록 형식은 바꾸지 않는다.

## blockers

없음

## acceptance

A-1, A-4(node `resourceChip` 부분), A-5, A-6, A-15(이 작업 범위)

## checks

- `node --test --test-reporter=spec test/render.spec.ts`
- `npm run check`

## done-when

- [ ] 테스트를 구현보다 먼저 붙였다.
- [ ] A-1, A-5 테스트가 통과한다.
- [ ] 일곱 종류(Spec, Brief, Tasks, Task record, Branch, PR, 그 밖의 path)의 `resourceChip` 테스트가 통과한다.
- [ ] A-6 테스트(spec 줄 위치, `…` 줄임, Svg y 순서, ctx가 없거나 `ctx.spec`이 null일 때 출력이 그대로)가 통과한다.
- [ ] 기존 render 테스트가 고치지 않은 채 통과한다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
