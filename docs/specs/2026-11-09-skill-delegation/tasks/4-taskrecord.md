# 4. taskrecord artifact fold와 needsCleanup

## id
4

## title
taskrecord에 `artifact` 줄 접기와 `needsCleanup`을 추가한다

## goal
작업이 프로젝트의 spec 경로와 작업 파일 폴더를 가리키고, 방치된 작업을 순수 함수로 판정한다. Intent의 셋째·넷째 항목의 데이터 쪽이다.

## files
- lib/taskrecord.ts
- lib/status.ts
- test/taskrecord.spec.ts

## blockers
1

## acceptance
- A-6 중 `foldRecord`의 `specPath`와 `tasksDir`, 그리고 `path`가 없는 줄 무시
- A-12 중 `needsCleanup` 부분
- 근거: D68, D71

## checks
- `node --test test/taskrecord.spec.ts test/status.spec.ts`
- `npm run typecheck`

## done-when
- [ ] `TaskEvent` 종류에 `artifact`가 있다.
- [ ] `TaskView`에 `specPath`, `tasksDir`가 있다.
- [ ] `foldRecord`가 종류별 마지막 `artifact` 줄로 두 값을 채우고 `path`가 없는 줄은 무시한다.
- [ ] `needsCleanup(v, now, staleMs = STALE_MS)`가 있고 `STALE_MS`는 12시간이다.
- [ ] `needsCleanup`은 열림이고 `pushed`·`pr`(`branch`·`pr`)이 없고 12시간을 넘겼을 때만 참이다.
- [ ] 닫힘, 12시간 이내, `pr` 있음이면 거짓이다.
- [ ] `isOpen`은 바뀌지 않고 주석만 고쳤다.
