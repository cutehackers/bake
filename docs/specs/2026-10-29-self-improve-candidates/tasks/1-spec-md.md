# Task 1: SPEC.md에 spec 4.6 변경을 넣는다

## id

1

## title

SPEC.md에 spec 4.6 변경을 넣는다(D8 단서, D55, §4.4, §4.4.1, §6, §6.1, §9, §10, §12)

## goal

SPEC이 hook의 교정 후보 쓰기를 허용하고 출처, 줄 형식, 회고 흐름을 정해 두어 뒤 구현이 SPEC을 기준으로 진행된다.
Intent의 "후보는 교정이 아니고 승인은 사람이 한다" 경계를 SPEC에 남긴다.

참고: 지금 SPEC에는 D56(A88–A90)이 이미 있다. D55는 D54와 D56 사이에, A66–A87은 A65 다음이자 D56 블록 앞에 넣는다.
spec 4.6의 줄 번호는 D56 커밋 전 기준이라 밀려 있으므로(예: §9 교정 항목은 724행) 내용으로 찾아 고친다.

## files

- `docs/SPEC.md`

## blockers

없음

## acceptance

- A-19(SPEC 부분)

## checks

- `rg -n '^\| D55 \|' docs/SPEC.md`
- `rg -n 'candidate.record' docs/SPEC.md`
- `rg -n '^- A66\.|^- A87\.' docs/SPEC.md`
- `rg -n '1단계 구현, 2·3단계는 제안' docs/SPEC.md`
- `npm run check`

## done-when

- [ ] D8 행이 spec 4.6(1)의 글로 바뀌었다
- [ ] D55가 D54와 D56 사이에 있다
- [ ] §4.4에 `candidate` 모듈과 두 파일 줄이 있고, §4.4.1 표에 두 행이 있으며, D44 영구 보관 목록에 두 파일이 있다
- [ ] §6 Hook names와 §6.1 Components에 `candidate.record` 행이 있고, `/bake-retro` 행에 후보 문장이 있다
- [ ] §9 교정 항목이 바뀌었고, `is_interrupt` 미확인 항목이 끝에 있다
- [ ] §10에 A66–A87(spec 8절 A-1–A-22를 같은 순서로)이 A65 다음, D56 블록 앞에 있다
- [ ] §12 첫 문단, 표 1행, 1·2단계 문장이 spec 4.6(8)대로 바뀌었다
- [ ] `npm run check`가 통과하고 커밋했다(D36)
