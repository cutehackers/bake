# 5. docs/SPEC.md 반영과 문서 형식 검사

## id
5

## title
docs/SPEC.md 반영과 문서 형식 검사

## goal
SPEC이 새 task 항목, 블록 형식, layout, 새 결정과 완료 조건을 정본으로 적게 한다. 지금 동작의 기준이 SPEC이라는 개선 단계 규칙을 지킨다.

## files
- `docs/SPEC.md` (§4.4, §4.4.2, §4.9, §5, §10)
- `test/file-format.spec.ts`

## blockers
6

## units
A11 (문서 부분), A12 (file-format 부분), D1, D8, D9

## checks
- `test/file-format.spec.ts`

## done-when
- [ ] §4.4.2의 task 항목이 D8의 여덟 개(`id`, `title`, `goal`, `units`, `files`, `blockers`, `checks`, `done-when`)이고, 블록 종류와 필드가 D1과 같다.
- [ ] `agents/bake-tasker.md`와 `agents/bake-specifier.md`의 목록이 SPEC의 목록과 글자까지 같다는 검사가 통과한다.
- [ ] `agents/bake-reviewer.md`가 조건 ID마다 근거를 확인해 보고서에 쓰고 파일을 고치지 않는다고 적는다는 검사가 통과한다.
- [ ] §4.9에 `layout`의 `spec`, `tasks`, `research`, `named`가 정의되어 있다.
- [ ] D1–D12는 §5의 78번부터, A1–A20은 §10의 126번부터 차례로 옮겼고, 아직 없는 번호는 참조로 쓰지 않는다.
- [ ] SPEC §10의 1–20번 조건 테스트는 바뀌지 않았다.
- [ ] 새 결정은 §5에 D 번호로 덧붙이고, 확인한 사실은 §9에 반영한다. 새 `[확인]`에는 확인 방법을 적는다.
- [ ] `docs/SPEC.md`와 기존 `docs/specs/*`를 블록 형식으로 옮기지 않았다.
