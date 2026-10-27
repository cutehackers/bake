## id

3

## title

brief, 절 단위 저장, 이어 쓰기 (발견11, spec 3.2, 결정2–4, 결정11)

## goal

세션이 끊겨도 새 세션이 `bake task bind`로 spec을 찾고, brief와 spec.md로 끝난 절은 그대로 둔 채 첫 미완 절부터 이어 쓸 수 있다. Intent의 "세션이 끊겨도 spec 작업을 이어 갈 수 있고"에 닿는다.

## files

- `lib/node/commands/f0.ts`: `spec new` 출력 JSON에 `brief`를 더한다. 값은 늘 `$BAKE_HOME/<project>/specs/<spec-id>/brief.md`(`p.dirs.specs` 기준)다. 파일은 만들지 않는다.
- `lib/node/commands/task.ts` `bind`: `foldRecord`의 `specId`가 있으면 둘째 줄 `spec: <spec-id>`를 출력한다.
- `agents/bake-specifier.md`: 입력은 brief 경로와 spec 경로다. 프롬프트의 절 목록 제목과 `<!-- bake: pending -->`만 있는 뼈대를 먼저 Write하고, 절을 끝낼 때마다 Edit로 그 절만 바꾼다. spec.md가 있으면 미완 표시가 남은 절만 쓴다. 절 목록은 이 작업에서 바꾸지 않는다(9개 절 목록은 작업 7).
- `skills/bake/SKILL.md`:
  - design-first step 2: dispatch 전에 brief를 쓴다. spec.md가 있으면 미완 절이 있을 때 이어 쓰기 dispatch, 없으면 spec-review로 간다. brief가 없으면 사람에게 다시 묻고 brief를 쓴다.
  - "Hand over to another session": `bind`의 `spec:` 줄과 `bake paths`의 `specs`로 spec 폴더를 찾는다. 넘김 브리프 없이 끝났으면 `bake task list`로 작업을 찾는다.
- `test/spec-folder.spec.ts`, `test/task-command.spec.ts`
- `docs/SPEC.md`: §4.4 `brief.md` 줄, §4.4.1 `brief.md` 행, D44 폴더 목록에 `brief.md`, D46(새), §4.7의 brief 줄과 이어 쓰기 줄, §8 spec 이어 쓰기 행, §9 무인 실행의 `$BAKE_HOME` brief 쓰기 항목, §10 A32, A33, A37, A38의 brief와 이어 쓰기 부분.

범위:

- `bind` 첫 줄 `task: <id>` 계약(`lib/stage.ts:112-117`)은 바꾸지 않는다.
- 무인 실행 허용 명령(D38)을 넓히지 않는다.
- specifier 도구 목록은 그대로다.
- specifier 프롬프트에 더하는 뼈대와 Edit 지시는 `^\d+\. `로 시작하는 줄로 쓰지 않는다. 작업 7의 형식 테스트가 그런 줄을 절 이름으로 읽는다(spec 6장).
- 미완 표시 비교 node 테스트는 이 작업에서 만들지 않는다. spec 3.10 5번에 따라 작업 7의 `test/file-format.spec.ts`가 맡는다(테스트 파일마다 쓰는 쪽 하나).

## blockers

2 (`f0.ts`, `skills/bake/SKILL.md`, `test/spec-folder.spec.ts`를 같이 쓴다)

## acceptance

A-2, A-3, A-7, A-8 중 brief와 이어 쓰기.

테스트(먼저 쓴다):

- A-2: `specs_dir`이 저장소를 가리켜도 `brief`가 `$BAKE_HOME` 경로다. 명령 뒤 brief 파일이 없다.
- A-3: `spec new --task <id>` 뒤 `bind <id>`는 두 줄(`task: <id>`, `spec: <spec-id>`)이다. `spec` 줄이 없는 작업은 한 줄이다. 두 경우 모두 `_task`가 지금과 같고 기존 stage fixture가 통과한다.
- A-7: 이 작업에서는 spec A-7대로 grep으로 확인한다. 같은 검사의 node 테스트는 작업 7에서 더한다.

## checks

- `node --test --test-reporter=spec test/spec-folder.spec.ts test/task-command.spec.ts test/headless.spec.ts`
- `grep -F '<!-- bake: pending -->' agents/bake-specifier.md skills/bake/SKILL.md` (두 파일 모두 나와야 한다)
- `npm run check`

## done-when

- [ ] A-2, A-3 테스트가 통과한다.
- [ ] A-7 grep이 두 파일에서 같은 문자열을 찾는다.
- [ ] specifier 프롬프트에 뼈대 먼저, 절마다 Edit, 미완 절만 쓰기 지시가 있다.
- [ ] SKILL.md의 step 2와 넘김 절을 고쳤다.
- [ ] SPEC의 D46, D44, §4.4, §4.4.1, §4.7, §8, §9, A32, A33, A37, A38 일부를 고쳤다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
