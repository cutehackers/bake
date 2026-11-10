# 3. adapter artifacts 필드와 Agent 규칙 덧붙임

## id
3

## title
adapter `artifacts` 필드와 `effectiveAdapter`의 bake `Agent` 규칙 덧붙임을 구현한다

## goal
hook이 프로젝트 스킬의 spec 경로와 작업 파일 폴더를 가려내고, 프로젝트 세션에서 `bake-*` agent 호출을 단계로 읽는다. Intent의 셋째·넷째 항목에 필요한 입력을 만든다.

## files
- lib/adapter.ts
- lib/types.ts
- test/ship-adapter.spec.ts

## blockers
1

## acceptance
- A-10
- 근거: D68, D69
- spec §7-10(`ship-adapter.spec.ts`가 `stage_map` 내용을 단정하는지)을 이 작업이 확인하고 고친다.

## checks
- `node --test test/ship-adapter.spec.ts test/adapter-mask-correction.spec.ts`
- `bin/bake check-core`
- `npm run typecheck`

## done-when
- [ ] `artifacts`(`spec`, `tasks` 정규식, 모두 선택)를 adapter 읽기와 검증이 받는다.
- [ ] 잘못된 정규식은 맞는 것이 없는 것으로 본다.
- [ ] `skill`이 있는 adapter에 `BAKE_STAGE_MAP`의 `Agent` 규칙 네 개만 adapter 규칙 뒤에 덧붙는다.
- [ ] 프로젝트 규칙이 같은 호출에 맞으면 그 규칙이 먼저다.
- [ ] `bake stage <id>`와 슬래시 reset 규칙은 덧붙지 않는다.
- [ ] 프로젝트 adapter 세션에서 `bake-implementer` 호출이 implement로 읽히는 테스트가 통과한다.
- [ ] core에 프로젝트 이름이나 팀 스킬 이름이 없다.
