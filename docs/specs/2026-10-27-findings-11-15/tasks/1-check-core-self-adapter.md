## id

1

## title

check-core가 자기 adapter를 건너뛴다 (발견16, spec 3.9, 결정12–13)

## goal

`$BAKE_HOME/adapters/bake.json`이 있어도 `npm run check`가 통과해 이 spec의 나머지 조각을 커밋할 수 있다. Intent의 "bake 자신의 adapter가 있어도 core 검사가 통과해 커밋할 수 있게 한다"에 닿는다.

## files

- `lib/node/commands/f0.ts`: `BAKE_ROOT/.claude-plugin/plugin.json`의 `name`을 읽는 작은 함수를 더한다. `forbiddenNames()`는 `project`가 그 이름과 같은 adapter를 통째로 건너뛴다. manifest를 읽지 못하면 아무것도 건너뛰지 않는다. 시그니처는 그대로다.
- `test/retro.spec.ts`
- `docs/SPEC.md`: D50(새), D14의 예외 구절, §10 A7 문장 끝, §10 A42. §6.1에 check-core 설명이 있을 때만 그 문장을 고친다(조사 때 찾지 못함).

범위:

- `forbiddenNames()`만 바꾼다. `scanCore`, `CORE_DIRS`, 프로젝트 경로 규칙은 바꾸지 않는다.
- `$BAKE_HOME/adapters/bake.json`을 고치거나 지우지 않는다.
- `CLAUDE.md`는 고치지 않는다.

## blockers

없음

## acceptance

A-12 1–4, 이 조각의 A-11.

테스트(먼저 쓴다). `test/retro.spec.ts`의 A7 테스트(:169-176) 옆에 둔다. `clone()`은 `.claude-plugin/`도 복사한다.

1. `project`가 manifest `name`과 같은 adapter(`skill`, 흔하지 않은 `git.base`, `match.remote` 포함)만 있으면 `forbiddenNames()`에 그 값이 없고 `bake check-core`가 exit 0이다.
2. `project` "app", `skill` "ship" adapter를 더하고 clone의 core 파일에 "ship"을 적으면 exit 1이고 `names "ship"`을 출력한다.
3. clone의 manifest를 지우거나 깨뜨리면 자기 adapter의 이름도 금지되어 exit 1이다.

## checks

- `node --test --test-reporter=spec test/retro.spec.ts`
- `node bin/bake.ts check-core`
- `npm run check`

## done-when

- [ ] 새 테스트 세 개와 기존 A7 테스트가 통과한다.
- [ ] `$BAKE_HOME/adapters/bake.json`이 있는 채로 이 저장소에서 `npm run check`가 exit 0이다(A-12 5, 기록은 작업 8).
- [ ] SPEC의 D50, D14, A7, A42를 고쳤다.
- [ ] 한 커밋으로 남겼다.
