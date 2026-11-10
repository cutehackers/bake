# 8. 전체 확인과 수동 확인 기록

## id
8

## title
전체 확인과 실제 `claude` 수동 확인 기록을 남긴다

## goal
위임이 실제 모델 실행에서 지켜지는지 확인하고, A1–A20가 깨지지 않았음과 팀 저장소 무변경을 기록한다. Intent 첫째 항목의 검증이다.

## files
- docs/acceptance.md

## blockers
2, 5, 7

## acceptance
- A-4
- A-13
- A-15

## checks
- `npm run check`
- `bin/bake check-core`
- `git diff main --stat`로 팀 스킬과 `adapters/`의 프로젝트별 값이 없는지 확인

## done-when
- [ ] scratch 저장소(adapter에 `skill`을 둠)에서 실제 `claude`로 `/bake <요청>`을 실행했다.
- [ ] `bake doctor` 뒤 첫 호출이 `Skill(<프로젝트 스킬>)`이고 `args`가 요청 문장인 것을 기록했다.
- [ ] 같은 세션에 `bake-specifier`, `bake-tasker`, `bake-implementer` 호출과 `bake stage`, `bake task new`가 없는 것을 기록했다.
- [ ] 결과를 `docs/acceptance.md`에 남겼다(명령, 버전 포함).
- [ ] `npm run check`가 통과하고 A1–A20의 기존 테스트가 그대로 통과한다.
- [ ] diff에 팀 저장소 파일, 팀 스킬 파일, 프로젝트별 adapter가 없다.
