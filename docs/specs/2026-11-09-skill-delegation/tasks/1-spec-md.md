# 1. SPEC.md에 D65–D72와 고칠 곳을 먼저 반영한다

## id
1

## title
SPEC.md에 D65–D72와 spec §4.6 표의 항목을 먼저 반영한다

## goal
동작을 바꾸는 코드가 들어가기 전에 SPEC이 새 동작의 기준이 된다. Intent 전체(위임, hook 기록, 섞임 경고, 정리 표시)의 단일 출처를 만든다.

## files
- docs/SPEC.md

## blockers
없음

## acceptance
- 직접 해당하는 A-번호는 없다. 모든 acceptance의 전제인 SPEC 갱신이다.
- A-13(팀 파일 무변경)과 A-15는 지킨다.

## checks
- `grep -nE "D6[5-9]|D7[0-2]" docs/SPEC.md`
- `grep -n "artifacts" docs/SPEC.md`
- `grep -n "mixed-flow" docs/SPEC.md`
- `npm run check`

## done-when
- [ ] §5에 D65–D72가 `[결정]` 표시와 함께 있다.
- [ ] §4.4에 `events.jsonl`의 `artifact` 줄 종류와 `state/<session-id>.json`의 `flow`가 있다.
- [ ] §4.7에 프로젝트 스킬 저장소에서 `/bake`가 위임한다는 문단이 있다(D65, D66).
- [ ] §4.9 표에 `artifacts` 행이 있다.
- [ ] §6 hook 이름표의 `stage.detect` 설명에 `artifact` 기록, `mixed-flow` 경고, `Agent` 규칙 덧붙임이 있다.
- [ ] §8에 새 실패·경계 행이 있다.
- [ ] §9에서 확인된 항목을 정리했다.
- [ ] inbox 종류 목록에 `mixed-flow`가 있다.
- [ ] `npm run check`가 통과한다.
