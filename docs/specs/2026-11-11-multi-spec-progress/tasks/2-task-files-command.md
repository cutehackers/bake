# 2. bake task files 명령

## id

2

## title

`bake task files <id> [--done <file>]` 명령을 더하고, 출력이 묶기를 건드리지 않는지 테스트한다

## goal

`/bake`가 task 파일을 고치지 않고도 전체 수와 끝난 이름을 작업 기록에 남길 수 있다. 명령을 부른 worktree에서 세므로 project 모드에서도 수가 맞다(Intent: 끝난 구현 작업 수 보기).

## files

- lib/node/commands/task.ts
- test/task-command.spec.ts
- test/stage.spec.ts

## blockers

- 1

## acceptance

- A-2 (A112)
- A-3 (A113)

## checks

- `node --test test/task-command.spec.ts test/stage.spec.ts`
- `npm run typecheck`

## done-when

- [ ] 명령을 부른 worktree의 `<specs>/<spec-id>/tasks/`에서 `<숫자>-<이름>.md` 수를 `total`로 세어 `task-files` 줄을 덧붙이고 `task-files: <끝난 수> of <total>`을 출력한다.
- [ ] `--done <file>`은 `done`을 담아 덧붙인다. 같은 이름과 같은 `total`을 다시 부르면 줄이 늘지 않고 exit 0이다.
- [ ] 끝난 작업, `spec` 줄 없는 작업, 없는 `tasks/` 폴더, 폴더에 없는 이름, 경로 구분자가 든 이름은 exit 1이고 기록이 바뀌지 않는다.
- [ ] `USAGE`를 갱신한다.
- [ ] `bake task files` 출력이 든 Bash 결과에서 `taskBinding`이 `undefined`를 돌려준다(`test/stage.spec.ts`).
