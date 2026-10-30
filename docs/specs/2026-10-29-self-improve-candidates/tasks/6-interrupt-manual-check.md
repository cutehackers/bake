# Task 6: 실제 claude로 interrupt 후보를 확인한다

## id

6

## title

실제 `claude`로 interrupt 후보가 생기는지 확인하고 결과를 남긴다

## goal

hook 문서로만 읽은 `PostToolUseFailure.is_interrupt`가 실제로 오는지 확인해, `interrupt` 출처가 동작하는지 SPEC §9에 한계로 남길지 정한다.
spec 7절의 첫 위험을 닫는다.

사람이 PR 뒤에 한다(slice gate 2026-10-30).

## files

- `docs/acceptance.md`
- `docs/SPEC.md`(이벤트가 오지 않을 때만 §9 항목)

## blockers

- 4

## acceptance

- A-13

## checks

- scratch 저장소에서 `bin/bake dev`로 열고 도구 실행 중 멈춘 뒤 `$BAKE_HOME/<project>/candidates.jsonl`에 `source: "interrupt"` 줄이 있는지 본다
- `rg -n 'interrupt' docs/acceptance.md`
- `npm run check`

## done-when

- [ ] scratch 저장소에서 사람이 도구 실행을 멈춰 봤다
- [ ] 결과(생김/안 생김)와 Claude Code 버전을 `docs/acceptance.md`에 남겼다
- [ ] 안 생기면 SPEC §9의 `is_interrupt` 항목을 결과로 바꿨다
- [ ] `npm run check`가 통과하고 커밋했다(D36)
