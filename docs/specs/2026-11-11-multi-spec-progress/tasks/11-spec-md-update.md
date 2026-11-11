# 11. docs/SPEC.md 반영과 문서 검사

## id

11

## title

`docs/SPEC.md`에 D73–D76과 새 수용 조건을 반영하고 문서 검사를 더한다

## goal

설계의 단일 출처인 SPEC이 새 동작과 어긋나지 않는다. A24(3)의 예외도 SPEC에 적혀 기존 조건과 새 동작이 충돌하지 않는다.

## files

- docs/SPEC.md
- test/spec-multi-progress.spec.ts

## blockers

- 10

## acceptance

- A-12 (A122)
- A-14

## checks

- `node --test test/spec-multi-progress.spec.ts`
- `npm run check`

## done-when

- [ ] §5에 D73(고르기 목록과 고른 작업 보기), D74(진행 요약과 floor), D75(task 파일 기록), D76(무인 실행의 `bake task files`)을 덧붙인다.
- [ ] D18, D45의 "자기 세션 보기가 읽는 파일은 둘뿐" 문장 끝에 "(사람이 `/bake-pane`을 부르거나 고를 때는 D73)"을 붙이고, D20의 작업 이벤트 기록 쓰는 쪽에 `bake task files`를 더한다.
- [ ] §4.4 `events.jsonl` 줄 종류에 `task-files`, §4.4.1 `tasks/<task-id>/` 행의 쓰는 쪽에 `bake task files`, §4.6에 고르기 목록과 고른 작업 보기를 더한다.
- [ ] §10 A24(3)에 "`/bake-pane`을 부르기 전까지"를 붙이고 A111부터 이 spec의 수용 조건을 덧붙인다.
- [ ] 새 테스트가 SPEC.md의 위 항목과 `skills/bake/SKILL.md`의 두 호출 위치를 검사한다.
