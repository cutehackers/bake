# Task 3: /bake-retro 스킬에 Candidates 단계를 넣는다

## id

3

## title

`/bake-retro` 스킬에 "1. Candidates" 단계와 보고 줄을 넣는다

## goal

회고에서 사람이 열린 후보를 보고 고른 것만 `bake note`로 교정을 만들고 나머지는 버리거나 남긴다.
Intent의 "사람이 고른 것만 교정이 된다"와 "고르기가 직접 쓰기보다 가볍다"를 이룬다.

## files

- `skills/bake-retro/SKILL.md`

## blockers

- 1

## acceptance

- A-19(SKILL 부분)
- A-26 (spec 2절의 첫 의도)

## checks

- `rg -n 'Candidates|bake retro candidates|bake note|bake retro triage|--nominate' skills/bake-retro/SKILL.md`
- `node bin/bake.ts check-core`
- `npm run check`

## done-when

- [ ] spec이 SKILL 문서용 테스트 파일을 정하지 않아 `rg` 확인으로 대신한다는 것을 확인했다
- [ ] Prepare 앞에 "1. Candidates"가 있고 뒤 단계 번호가 하나씩 밀렸다
- [ ] spec 4.4의 1–6이 적혀 있다(번호 목록, 글로 번호 묻기, 초안 JSON 채우기, `--dry-run` 확인 뒤 `bake note --json -`, `triage --noted`, `Drop the rest (Recommended)` / `Keep them open`)
- [ ] `bake retro candidates`, `bake note`, `bake retro triage`를 그 순서로 부른다
- [ ] Prepare 단계에 Candidates에서 쓴 교정 id마다 `--nominate <id>`를 붙인다고 적었다(결정15)
- [ ] Report에 후보 처리 결과 한 줄이 있다
- [ ] `npm run check`가 통과하고 커밋했다(D36)
- [ ] "지난 개선" 목록과 보고의 "문제 → 교정 → 개선" 줄 형식이 있고, 후보는 `summary`를 먼저 보인다(결정16, 18, 의도 추가 2026-10-30).
