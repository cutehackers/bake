## id

4

## title

실제 Desktop 수동 확인: toast, 칩 간격, 명령 응답 줄을 보고 `docs/acceptance.md`에 기록한다 (A-11, A-12)

## goal

테스트로 볼 수 없는 두 가지를 실제 화면에서 확인해 기록으로 남긴다. 하나는 Desktop이 toast와 칩 배치를 보기 좋게 그리는지다. 다른 하나는 "no command.run hook answered it" 줄이 사라지는지다(spec 7절의 추정). Intent의 결과 알림, 배치 미관, 명령 응답에 해당한다.

## files

- `docs/acceptance.md`

범위:

- 사람이 PR 전에 실제 Desktop에서 본 것으로 이 기록을 채운다. 에이전트는 화면 결과를 지어내지 않는다.
- 확인은 scratch 저장소에서 `bin/bake dev`로 한다. 사용자 설정에는 설치하지 않는다.
- 기록에 HOME 절대 경로는 `$HOME`으로 쓴다.

## blockers

3 (구현이 끝나야 화면에서 확인할 수 있다)

## acceptance

A-11, A-12

## checks

- `grep -nE 'A5[1-9]|A6[0-9]' docs/acceptance.md`
- `npm run check`

## done-when

- [ ] 묶인 작업의 Desktop pane에서 자료 칩을 누르면 toast가 뜨는 것을 사람이 봤다.
- [ ] 칩 묶음 위 여백, 칩 사이 간격, hover 아이콘을 사람이 봤다.
- [ ] `/bake-pane`과 `/bake-floor`가 spec 4.3의 한 줄을 찍고 "no command.run hook answered it"가 나오지 않는 것을 사람이 봤다.
- [ ] 결과(날짜, Claude Code 버전, 본 것)를 `docs/acceptance.md`에 남겼고, 실패한 항목은 실패로 적었다.
- [ ] `npm run check`가 exit 0이고 한 커밋으로 남겼다.
