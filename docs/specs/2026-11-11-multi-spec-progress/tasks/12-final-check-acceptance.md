# 12. 최종 확인과 실제 claude 수용 기록

## id

12

## title

전체 검사를 돌리고 실제 `claude`로 확인한 결과를 acceptance에 남긴다

## goal

여러 spec을 동시에 돌릴 때 floor 정렬, 고르기, 진행 요약이 실제 `claude`에서 동작하는지 확인하고 기록한다(Intent 전체의 확인).

## files

- docs/acceptance.md

## blockers

- 1
- 2
- 4
- 5
- 6
- 7
- 8
- 9
- 10
- 11

## acceptance

- A-13 (A123, 수동)
- A-14

## checks

- `npm run check`
- `bin/bake check-core`
- scratch 저장소에서 `bin/bake dev`로 실제 `claude` 실행

## done-when

- [ ] `npm run check`와 `bin/bake check-core`가 통과한다.
- [ ] scratch 저장소의 worktree 둘에서 spec 하나는 spec gate에서 기다리고 다른 하나는 implement까지 간다.
- [ ] `/bake-floor` 맨 위에 기다리는 spec이 `⏸ YOUR TURN`으로 보이고 다른 spec에 `tasks k of n`이 보인다.
- [ ] 다른 세션에서 `/bake-pane`으로 고르면 그 spec의 단계 그림이 보인다.
- [ ] 결과와 Claude Code 버전을 `docs/acceptance.md`에 A123으로 남긴다.
- [ ] 터미널 pane에서 버튼을 실제로 누르는 확인은 사람이 해야 할 수 있다. 에이전트가 할 수 없으면 확인한 척하지 않고 남은 일로 보고한다.
- [ ] 이 저장소에 교정 기록, 회사 코드, 프로젝트 데이터를 커밋하지 않는다.
