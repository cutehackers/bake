# 3. bake task docs 명령을 더한다

## id
3

## title
bake task docs 명령을 더한다

## goal
스킬과 사람이 pane 없이 터미널에서 pane과 같은 문서 목록을 본다. Intent의 "내장 /bake든 프로젝트 스킬이든 같아야 한다"를 CLI에서 맡는다.

## units
D10, F10, A11

## files
- lib/node/commands/task.ts
- test/task-command.spec.ts

## blockers
1, 2

## checks
- test/task-command.spec.ts

## done-when
- [ ] 테스트를 먼저 쓴다. 출력 줄이 같은 기록의 workflowDocs 결과와 같은 순서이고, tasks 폴더의 모든 파일이 나온다
- [ ] HOME은 `~`로 줄이고, 없는 경로에는 `(missing)`이 붙는다
- [ ] `--json`이 DocEntry[]를 그대로 낸다
- [ ] 없는 작업이면 `bake task docs: no task <task-id>`와 종료 코드 1로 끝나고 아무것도 쓰지 않는다
- [ ] `npm run check`가 통과한다
