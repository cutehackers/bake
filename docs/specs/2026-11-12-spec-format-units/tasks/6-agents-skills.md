# 6. agent 프롬프트와 /bake 스킬을 새 형식에 맞추고 무인 실행 허용 갱신

## id
6

## title
agent 프롬프트와 /bake 스킬을 새 형식에 맞추고 무인 실행 허용 갱신

## goal
specifier, tasker, reviewer, implementer, `/bake`, `bake-setup`이 새 spec 형식으로 쓰고 읽게 한다. 에이전트가 필요한 부분과 맥락만 받게 하는 Intent를 맡는다.

## files
- `agents/bake-specifier.md`
- `agents/bake-tasker.md`
- `agents/bake-reviewer.md`
- `agents/bake-implementer.md`
- `skills/bake/SKILL.md` (design-first, 89–92행)
- `skills/bake-setup/SKILL.md` (17행)
- `lib/headless.ts`
- `test/spec-workflow.spec.ts`

## blockers
없음

## units
D11, F8, D6, A13

## checks
- `test/spec-workflow.spec.ts`

## done-when
- [ ] 네 agent 파일과 `skills/bake/SKILL.md`를 끝까지 읽고, 새 spec의 옛 절·표 형식을 가정한 문장을 모두 고쳤다. 예시:
  - specifier: "Acceptance criteria (A-1, A-2, ...)", "한 상황에 한 행"
  - tasker: `acceptance`, "focused check commands"
  - reviewer: "A-1, A-2, ..."
- [ ] 옛 형식 안내는 "기존 절 형식 spec을 고칠 때"로 범위가 적힌 곳에만 남겼다. 그 범위 표시가 문장에 있다.
- [ ] specifier는 블록 형식(`### <ID>. <title>`, 필드 줄, 색인 표시 줄)으로 쓴다. tasker는 `units`와 테스트 파일 경로 `checks`를 쓴다. reviewer는 조건 ID마다 근거를 확인해 보고서에 쓰고 파일을 고치지 않는다. implementer는 `bake spec show`와 task 파일 경로를 받는다.
- [ ] design-first가 specifier 뒤 `bake spec index`와 `check`, 오류면 gate를 열지 않고 출력과 함께 specifier를 다시 dispatch, 경고는 gate 요약에 표시, task 파일 뒤 implement 전에 다시 check, handoff 때 `bake spec evidence`를 적는다.
- [ ] implementer dispatch가 spec 절 대신 `bake spec show` 명령과 task 파일 경로를 준다. 프로젝트 스킬 위임 경로에는 `bake spec check`가 없다.
- [ ] `bake-setup` 17행이 layout 채택을 안내한다.
- [ ] 무인 실행에서 `bake spec`의 `show`, `check`, `impact`, `index`, `evidence`는 허용이고 `new`, `mark`, `list`는 `headless.guard`가 막는다.
- [ ] `bake check-core`가 통과한다(agents와 skills에 프로젝트 이름이 없다).
