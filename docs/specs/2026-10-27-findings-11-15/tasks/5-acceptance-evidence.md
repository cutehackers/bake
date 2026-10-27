## id

5

## title

리뷰어가 수용 조건마다 근거를 적는다 (발견15, spec 3.6, 결정8–10)

## goal

리뷰 판정이 수용 조건마다 근거를 갖고, 근거 없는 조건이 남으면 `ready`가 false가 되어 handoff가 PR을 열지 않는다. Intent의 "리뷰 판정이 수용 조건마다 근거를 갖게 한다"에 닿는다.

## files

- `lib/review.ts`: `LINE`(:10)에 `수용 근거`를 더한다. `parseVerdict`는 `k/n`에서 k < n이거나 형식이 깨지면 `ready`를 false로 둔다. `해당 없음`이나 줄이 없으면 지금과 같다. 시그니처는 그대로다.
- `agents/bake-reviewer.md`: spec 경로를 받으면 수용 조건을 모두 읽고 조건마다 근거(diff 안의 테스트, `bake-verify.log`, 직접 돌린 명령의 결과 줄)를 적는다. 근거 없는 조건이 있으면 `Changes required`. 실제 `claude`로만 확인할 조건은 `수동`으로 적고 막지 않는다. 보고 끝에 `수용 근거: <k>/<n>`(spec이 없으면 `해당 없음`).
- `skills/bake/SKILL.md` §5 step 4: reviewer 보고의 세 줄(`판정:`, `민감 변경:`, `수용 근거:`).
- `test/gate-retro-metrics.spec.ts`
- `lib/node/reviews.ts`: 바꾸지 않을 것으로 본다. 기록은 `ready`만 쓴다(`reviews.ts:42`). 필요할 때만 고친다.
- `docs/SPEC.md`: D49(새), §10 A36, A39.

범위:

- 새 adapter 필드를 두지 않는다.
- `lib/review.ts`는 node 내장 모듈을 import하지 않는다.

## blockers

4 (`skills/bake/SKILL.md`, `test/gate-retro-metrics.spec.ts`를 같이 쓴다)

## acceptance

A-6, A-9, A-11의 A13 유지.

테스트(먼저 쓴다), A-6:

- `판정: Ready to merge`와 `수용 근거: 2/3`이면 `ready` false.
- `수용 근거: 3/3`이면 true.
- `수용 근거: 해당 없음`이나 줄이 없으면 지금과 같은 결과.
- `수용 근거: 모름`이면 false.
- `` ` ``, `-`, `*`가 붙은 줄도 읽는다.

## checks

- `node --test --test-reporter=spec test/gate-retro-metrics.spec.ts`
- `npm run check` (A13 직행 경로 테스트 포함)

## done-when

- [ ] A-6 사례가 모두 통과하고 A13 테스트가 통과한다.
- [ ] reviewer 프롬프트에 근거 규칙과 셋째 줄 형식이 있다.
- [ ] SKILL.md §5 step 4를 고쳤다.
- [ ] SPEC의 D49, A36, A39를 고쳤다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
