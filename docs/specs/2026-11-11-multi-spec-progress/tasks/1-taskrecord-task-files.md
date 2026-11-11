# 1. task-files 줄을 TaskView.taskFiles로 접기

## id

1

## title

`task-files` 줄을 `TaskView.taskFiles`로 접는다

## goal

작업 기록만 읽어 task 파일 전체 수와 끝난 이름을 알 수 있게 된다. 이후 floor와 pane의 진행 요약이 이 값을 읽는다(Intent: 끝난 구현 작업 수를 한눈에 보기).

## files

- lib/taskrecord.ts
- test/taskrecord.spec.ts

## blockers

없음

## acceptance

- A-1 (A111)

## checks

- `node --test test/taskrecord.spec.ts`
- `npm run typecheck`
- `bin/bake check-core`

## done-when

- [ ] `foldRecord`가 `taskFiles: { total: number; done: string[] } | null`을 돌려준다. `total`은 마지막 줄의 값이고 `done`은 모든 줄의 `done` 이름을 중복 없이 모은 것이다.
- [ ] `task-files` 줄이 없으면 `taskFiles`는 `null`이고 기존 `TaskView` 테스트는 그대로 통과한다.
- [ ] `lib/taskrecord.ts`가 node 내장 모듈을 import하지 않는다.
