## id

2

## title

`bake spec new`가 research/와 tasks/를 만든다 (발견12, spec 3.3)

## goal

`bake spec new`가 실제로 만드는 폴더와 `/bake` 스킬 문서가 말하는 폴더가 같아져, 스킬을 따르는 에이전트가 없는 폴더를 가정하지 않는다. Intent의 "스킬 문서와 명령 동작이 같고"에 닿는다.

## files

- `lib/node/commands/f0.ts` `spec`의 `new` 분기: spec 폴더를 만든 뒤 `research/`와 `tasks/`를 만든다. 작업 기록의 `spec` 줄은 하위 폴더까지 만든 뒤에 덧붙이고, 그다음 JSON을 출력한다. 출력 필드는 그대로다.
- `test/spec-folder.spec.ts`
- `skills/bake/SKILL.md` :82-85: 문장을 명령 동작과 맞춘다. 무인 실행 문장은 그대로 둔다.
- `docs/SPEC.md`: D44에 `bake spec new`가 `research/`, `tasks/`를 만든다는 문장, §10 A31.

범위:

- `spec new` 분기만 바꾼다. 출력 JSON 필드는 더하거나 빼지 않는다(`brief`는 작업 3).

## blockers

1 (`f0.ts`를 같이 쓰고, 1이 있어야 `npm run check`가 통과한다)

## acceptance

A-1, A-8 중 design-first step 2 문장.

테스트(먼저 쓴다):

- user 모드와 `specs_dir` 모드에서 `bake spec new` 뒤 `research/`와 `tasks/`가 디렉터리다.
- 하위 폴더 생성 실패(spec 5장)는 테스트로 일으키기 어렵다. 순서(하위 폴더, `spec` 줄, JSON)는 리뷰에서 본다.

## checks

- `node --test --test-reporter=spec test/spec-folder.spec.ts`
- `npm run check`

## done-when

- [ ] A-1 테스트가 두 모드에서 통과한다.
- [ ] SKILL.md :82-85가 명령 동작과 맞다.
- [ ] SPEC의 D44, A31을 고쳤다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
