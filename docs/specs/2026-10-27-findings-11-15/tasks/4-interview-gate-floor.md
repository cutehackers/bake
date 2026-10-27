## id

4

## title

interview는 자동 승인하지 않고, retro가 gate 제안을 보여 준다 (발견14a, 14b, spec 3.5, 결정6–7)

## goal

interview 답은 어떤 설정에서도 사람에게서 받고, 다른 gate의 자동 승인 제안은 `/bake-retro`에서 사람에게 보여 바로 승인하거나 넘길 수 있다. Intent의 "interview는 사람에게만 답을 받고"에 닿는다.

## files

- `lib/gates.ts`: 자동 승인할 수 없는 `GateKind` 목록 상수를 두고 interview를 넣는다. `gateProposals`는 그 종류에 `auto-approve` 제안을 내지 않는다. 시그니처는 그대로다.
- `lib/node/commands/f3.ts` `gatesCmd`: `FLOOR_KINDS`(:78)에 interview를 넣는다(위 상수를 함께 쓴다). `check interview`는 `ask`, `accept interview`는 D29 하한 오류로 거부하고 아무 파일도 쓰지 않는다. `revert interview`는 허용한다.
- `skills/bake-retro/SKILL.md`: §4 승인 뒤, §5 보고 전에 `bake gates propose` 단계. 제안마다 AskUserQuestion(`Accept`, `Not now`)으로 묻고 `bake gates accept <kind>` 또는 `revert <kind>`를 돌린다. 제안이 없으면 "gates: nothing to propose" 한 줄.
- `skills/bake/SKILL.md`: Gates 절(:24-27) kind 목록에서 interview를 뺀다. design-first step 1: 코드와 문서로 답할 수 있는 질문은 묻지 않고 `[가정]`으로 적는다. 사람만 답할 목적, 제약, 성공 기준만 묻고, 4개를 넘으면 나눠 묻는다.
- `test/gate-retro-metrics.spec.ts`, `test/retro.spec.ts`
- `docs/SPEC.md`: D29 하한에 interview, D47(새), §8 interview accept 거부 행, §9 AskUserQuestion 질문 수 상한 항목, §10 A34, A35, A38의 Gates와 retro 부분.

범위:

- AUTO_MIN_SAMPLES, AUTO_MIN_RATE를 바꾸지 않는다.
- tick에서 `gates propose`를 부르지 않는다(결정6).
- `lib/gates.ts`는 node 내장 모듈을 import하지 않는다.

## blockers

3 (`skills/bake/SKILL.md`를 같이 쓴다), 1 (`test/retro.spec.ts`를 같이 쓴다)

## acceptance

A-4, A-5, A-8 중 Gates 절과 retro, A-11의 A19 유지.

테스트(먼저 쓴다):

- A-4: interview 답 12개가 모두 추천안이어도 interview 제안이 없다. slice는 지금처럼 제안된다.
- A-5: adapter `gates.auto_approve`에 interview가 있어도 `check interview`는 `ask`(exit 1)다. `accept interview`는 0이 아닌 코드로 끝나고 adapter와 `gates-enabled.json` 내용이 그대로다. `revert interview`는 성공한다.

## checks

- `node --test --test-reporter=spec test/gate-retro-metrics.spec.ts test/retro.spec.ts test/headless.spec.ts`
- `npm run check`

## done-when

- [ ] A-4, A-5 테스트와 기존 A19 테스트가 통과한다.
- [ ] 두 SKILL.md를 고쳤다.
- [ ] SPEC의 D29, D47, §8, §9, A34, A35, A38 일부를 고쳤다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
