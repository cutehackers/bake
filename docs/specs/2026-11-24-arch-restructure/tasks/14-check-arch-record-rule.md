## id
14

## title
check-arch에 기록 해석 규칙을 더하고 문서를 고친다

## goal
기록 이벤트를 `lib/record` 밖에서 다시 해석하지 못하게 막고, 문서가 옮긴 구조를 적는다.

## units
- I4
- D18
- D20
- A1

## files
- lib/node/archcheck.ts
- test/check-arch.spec.ts
- docs/SPEC.md
- docs/ARCHITECTURE.md

## blockers
- 11
- 12
- 13

## checks
- test/check-arch.spec.ts

## done-when
- [ ] 규칙 (2)가 `parseEvents`, `readEvents`, `readRecord` import를 `lib/record/`와 `lib/node/tasks.ts` 밖에서 막고, `events.jsonl` 글자를 `tasks.ts` 밖에서 막는다.
- [ ] `lib/record/`가 `lib/view/`와 `lib/draw/`를 import하지 않는다는 규칙이 있다.
- [ ] SPEC과 ARCHITECTURE의 `lib/taskrecord.ts`, `lib/status.ts`, `lib/docs.ts` 참조를 새 경로로 고쳤다.
- [ ] 위반 파일을 둔 임시 트리에서 규칙과 줄을 찍고 exit 1이다.
