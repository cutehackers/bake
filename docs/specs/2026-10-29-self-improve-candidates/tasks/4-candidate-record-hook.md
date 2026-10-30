# Task 4: candidate.record hook

## id

4

## title

`candidate.record` hook 추가, `hooks.json` 연결, `HookInput.is_interrupt`

## goal

일하는 동안 gate 답, rework, reviewer 판정, 중단, 부정 프롬프트가 `/bake-note` 없이 `candidates.jsonl`에 쌓이고, hook이 실패해도 작업은 막히지 않는다.
Intent의 "재료가 모인다"와 "흐름을 막지 않는다"를 이룬다.

## files

- `test/hooks.spec.ts`
- `hooks/candidate-record.ts`(새 파일)
- `hooks/hooks.json`
- `lib/node/hookio.ts`

## blockers

- 2

## acceptance

- A-8, A-9, A-10, A-11, A-12, A-14
- A-24 (spec 2절의 첫 의도)

## checks

- `node --test test/hooks.spec.ts`
- `npx tsc --noEmit`
- `node bin/bake.ts check-core`
- `npm run check`

## done-when

- [ ] A-8–A-12, A-14 테스트를 먼저 쓰고 구현 전에 실패하는 것을 확인했다
- [ ] hook이 spec 4.2의 다섯 출처를 판별하고 상태 파일은 읽기만 한다
- [ ] `gates.jsonl`, `reviews/`, `stage-log.jsonl`, `corrections/`를 읽거나 쓰지 않는다
- [ ] `runHook`로 감싸 실패하면 출력 없이 exit 0이다
- [ ] `hooks.json`의 이벤트 여섯에 `2>/dev/null || true`로 연결했고, `PostToolUseFailure`는 matcher `*`로 따로 넣었고, `description`을 고쳤다
- [ ] `HookInput.is_interrupt?: boolean`이 있다
- [ ] 기존 `test/hooks.spec.ts` 테스트를 고치지 않고 통과한다
- [ ] `npm run check`가 통과하고 커밋했다(D36)
- [ ] A-24 테스트를 먼저 썼고, hook이 쓰는 줄마다 `describeCandidate`로 만든 `summary`가 있다(결정16, 의도 추가 2026-10-30).
