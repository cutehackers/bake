# 7. stage.detect 연결

## id
7

## title
`stage.detect`에 `artifact` 기록, 섞임 감지, inbox 경고를 연결한다

## goal
실제 hook 흐름에서 프로젝트 산출물이 작업에 연결되고, 섞인 흐름이 inbox에 non-blocking 경고 한 건으로 남는다. Intent의 셋째·넷째 항목을 이벤트 처리에 이어 붙인다.

## files
- lib/node/stagefile.ts
- hooks/stage-detect.ts
- test/stagefile-task.spec.ts
- test/auto-task.spec.ts
- test/hooks.spec.ts

## blockers
1, 3, 4, 6

## acceptance
- A-5
- A-6 중 hook 쪽
- A-8
- A-9
- A-11
- A-14
- 근거: D57, D67, D69, D70

## checks
- `node --test test/stagefile-task.spec.ts test/auto-task.spec.ts test/hooks.spec.ts`
- `bin/bake check-core`
- `npm run typecheck`

## done-when
- [ ] `Edit|Write|MultiEdit|NotebookEdit`의 경로가 `artifacts.spec`이나 `artifacts.tasks`에 맞으면 열린 작업의 `events.jsonl`에 `artifact` 줄이 한 줄 생기고, 같은 경로는 중복되지 않는다.
- [ ] 작업이 없거나 경로가 저장소 밖이거나 `artifacts`가 없으면 줄을 쓰지 않는다.
- [ ] `flow`가 `state/<session-id>.json`에 저장되고 reset에서 초기화된다.
- [ ] bind로 이어받은 세션이 slice 이후 작업이면 `slice: 1`로 시작한다.
- [ ] `bake task new` → slice 이후 spec 수정 → implement `Agent` 호출 순서에서 `mixed-flow`(non-blocking) inbox 항목이 정확히 1건이다.
- [ ] 같은 종류의 경고는 `writeOnce`로 한 건이다.
- [ ] (a)는 slice 호출 없이 implement 호출이 두 번일 때만 울린다. 그 사이에 slice 호출이 있으면 0건이고, 작업이 묶이지 않은 세션도 0건이다.
- [ ] `bake doctor` Bash 호출은 상태와 작업을 바꾸지 않고, `Skill` 호출 뒤 spec 단계에서 자동 작업 한 개가 생겨 제목이 `args`의 첫 줄이다.
- [ ] `BAKE_TASK_ID`가 있으면 `artifact` 줄과 경고가 없다.
- [ ] 상태 파일이나 inbox 쓰기에 실패해도 `stage.detect`는 exit 0이다.
- [ ] `hooks/hooks.json`의 이벤트 이름 집합이 변경 전과 같다.
