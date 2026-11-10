# 6. mixedflow 순수 모듈과 inbox mixed-flow 종류

## id
6

## title
섞인 흐름 판정 순수 모듈 `lib/mixedflow.ts`와 inbox `mixed-flow` 종류를 추가한다

## goal
두 절차가 섞인 순간을 판정하는 규칙(a, b)과 경고를 담을 inbox 종류가 생긴다. Intent의 넷째 항목(섞임을 inbox에서 알 수 있음)의 판정부다.

## files
- lib/mixedflow.ts
- lib/node/inbox.ts
- test/mixedflow.spec.ts

## blockers
1

## acceptance
- A-8과 A-9의 판정 로직 단위 수준
- 근거: D69, D70

## checks
- `node --test test/mixedflow.spec.ts`
- `node --test test/file-format.spec.ts`
- `bin/bake check-core`
- `npm run typecheck`

## done-when
- [ ] `lib/mixedflow.ts`가 node 내장 모듈 없이 `flow = {slice, implement, spec_edited, warned}`와 `stepFlow(flow, input)`을 낸다.
- [ ] 경고 (a)는 열린 작업이 있고 `slice`가 0이고 `implement`가 2가 되는 순간이다.
- [ ] 경고 (b)는 slice 이후 단계에서 spec 수정이 있었고 그 뒤 slice 호출 없이 implement 호출이 일어나는 순간이다.
- [ ] slice 호출이 오면 `spec_edited`를 지운다.
- [ ] 같은 종류의 경고는 한 번만 낸다.
- [ ] `ItemKind`에 `mixed-flow`가 있고 `BLOCKING`에는 없다.
- [ ] 서브에이전트 호출은 `spec_edited`를 세지 않는다는 입력 규칙이 테스트에 있다.
