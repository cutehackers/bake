## id

7

## title

spec의 Intent 절, task의 goal 항목, SPEC의 형식 정의 (발견17, spec 3.10, 결정14–18)

## goal

spec에서 Intent 절을, task에서 `goal`을 빠뜨리면 `npm run check`가 실패하고, implementer는 dispatch에서 task의 goal을 받는다. Intent의 "implementer와 리뷰어가 왜 그 일을 하는지 알게 한다"와 "두 형식은 SPEC 한 곳에서 정하고 테스트가 프롬프트와 맞는지 본다"에 닿는다.

## files

- `agents/bake-specifier.md` (:12-19): 절 목록을 spec 3.10의 9개(`Problem`, `Intent`, `Non-goals`, `Design`, `Decisions`, `Failure and boundary behavior`, `What could be wrong`, `Acceptance criteria`, `Open decisions`)로 바꾼다. 이름은 SPEC §4.4.2 표와 글자까지 같게 쓴다. 뼈대(작업 3)도 이 9개 제목을 쓴다.
- `agents/bake-tasker.md` (:7-8): 항목을 이름 붙인 번호 목록(`id`, `title`, `goal`, `files`, `blockers`, `acceptance`, `checks`, `done-when`)으로 적고, task 파일에도 같은 이름을 쓰게 한다. `goal`은 한두 문장, 끝나면 가능해지는 것과 spec Intent의 어느 부분인지를 쓴다.
- `agents/bake-implementer.md` (:3): description의 dispatch 입력 목록에 goal을 더한다. TDD와 쓰기 범위 규칙은 바꾸지 않는다.
- `skills/bake/SKILL.md`: design-first step 6에 "각 implementer dispatch에 task의 goal 한 줄을 넣는다" 문장 하나. §5 step 5의 spec 요약에서 Intent가 있으면 문제 다음에 한두 문장으로 넣는다.
- `docs/SPEC.md`: §4.4.2 "Spec and task file format"(새, §4.4.1 바로 뒤, spec 절 표 9개와 task 항목 표 8개, 첫 열이 이름), D51(새), §4.4.1의 `spec.md`와 `tasks/` 행에 "형식: §4.4.2", §10 A43.
- `test/file-format.spec.ts` (새, node:test)

범위:

- `lib/taskrecord.ts`와 `events.jsonl`에 goal을 더하지 않는다.
- 이 spec보다 먼저 쓴 spec과 task 파일을 옮기지 않는다. 이 spec의 절 번호를 다시 매기지 않는다.
- 프롬프트가 SPEC 파일을 읽게 하지 않는다(다른 프로젝트의 에이전트는 bake SPEC을 읽을 수 없다).
- `test/file-format.spec.ts`의 쓰는 쪽은 이 작업 하나다. 미완 표시 비교(spec 3.10 5번)도 여기에 둔다.

## blockers

6 (`skills/bake/SKILL.md`, `docs/SPEC.md`를 같이 쓴다), 3 (`agents/bake-specifier.md`를 같이 쓰고 뼈대 지시가 먼저 있어야 한다)

## acceptance

A-13 1–5, A-7의 코드 검사(spec 3.10 5번). A-13 6은 작업 8에서 확인한다.

테스트(먼저 쓴다), `test/file-format.spec.ts`:

1. SPEC의 `### 4.4.2`부터 다음 `### ` 전까지에서 첫 표의 첫 열(S)과 둘째 표의 첫 열(T)을 읽는다. S는 9개 절, T는 8개 항목이다.
2. `agents/bake-specifier.md`의 `^\d+\. ` 줄에서 번호 뒤부터 첫 ` (` 앞까지를 읽은 배열이 S와 길이, 순서, 글자까지 같고 `Intent`가 있다.
3. `agents/bake-tasker.md` 번호 목록 줄의 첫 `` `...` `` 이름 배열이 T와 같고 `goal`이 있다.
4. 한쪽에서 `Intent`나 `goal`을 지운 fixture 문자열로 비교 함수를 부르면 실패를 돌려준다.
5. §4.4.2가 없는 SPEC 문자열이면 "SPEC §4.4.2 not found"로 실패한다.
6. `skills/bake/SKILL.md` design-first의 implementer dispatch 문단에 `goal`이 있다.
7. `<!-- bake: pending -->`가 `agents/bake-specifier.md`와 `skills/bake/SKILL.md` 둘 다에 있다.

## checks

- `node --test --test-reporter=spec test/file-format.spec.ts`
- `git diff --stat -- docs/specs lib/taskrecord.ts` (이 spec 폴더 밖의 기존 spec 파일과 `lib/taskrecord.ts`가 없어야 한다)
- `npm run check`

## done-when

- [ ] `test/file-format.spec.ts`의 일곱 사례가 통과한다.
- [ ] specifier, tasker, implementer 프롬프트를 고쳤다.
- [ ] SKILL.md step 6과 spec 요약의 Intent 문장을 고쳤다.
- [ ] SPEC의 §4.4.2, D51, §4.4.1, A43을 고쳤다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
