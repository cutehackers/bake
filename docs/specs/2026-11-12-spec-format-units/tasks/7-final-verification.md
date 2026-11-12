# 7. 이 spec의 색인·검사, 문서 검사 테스트, 실제 specifier 확인

## id
7

## title
이 spec의 색인·검사, 문서 검사 테스트, 실제 specifier 확인

## goal
구현이 실제 흐름에서 동작한다는 증거를 남긴다. 손으로 쓴 예가 아니라 실제 specifier가 낸 spec이 check를 통과함을 보인다.

## files
- `test/spec-docs.spec.ts`
- `docs/specs/2026-11-12-spec-format-units/spec.md` (색인 표시 줄 사이만)
- `docs/acceptance.md`

## blockers
4, 5, 6, 8

## units
A14, A15

## checks
- `test/spec-docs.spec.ts`
- 수동: scratch 저장소에서 design-first를 돌린다

## done-when
- [ ] `bake spec index`와 `bake spec check`를 이 spec에 돌려 색인이 채워졌고 check가 exit 0이다(A14).
- [ ] `test/spec-docs.spec.ts`가 `docs/specs/`에서 색인 표시 줄이 있는 spec마다 check exit 0임을 확인하고, `npm run check`에 들어간다.
- [ ] 저장소 밖 scratch 위치에서 실제 `bake-specifier`를 작은 주제로 dispatch했다. 손으로 쓴 예는 인정하지 않는다.
- [ ] 그 결과물에 `bake spec check`를 돌렸고, 결과와 Claude Code 버전을 `docs/acceptance.md`에 기록했다.
- [ ] 결정 다섯 개 이상인 spec의 design-first 실제 실행을 transcript로 확인했다. spec gate 전에 check가 돌고 implementer가 `bake spec show` 출력을 읽으며 spec 파일 전체를 Read하지 않았다. 결과를 `docs/acceptance.md`에 남겼다(A15).
- [ ] `npm run check`가 통과한다.
- [ ] spec 본문(색인 줄 밖)은 고치지 않았다.
