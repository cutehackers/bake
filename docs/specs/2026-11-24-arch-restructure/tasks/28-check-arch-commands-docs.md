## id
28

## title
check-arch에 명령 규칙을 더하고 문서를 고친다

## goal
명령 표가 `bin/bake.ts`에 다시 생기거나 f0–f4 이름이 돌아오지 못하게 막고, 세 문서가 결과 구조를 적는다.

## units
- I7
- D18
- D20
- A1
- A12

## files
- lib/node/archcheck.ts
- test/check-arch.spec.ts
- docs/SPEC.md
- docs/ARCHITECTURE.md
- CLAUDE.md

## blockers
- 27

## checks
- test/check-arch.spec.ts
- 수동: SPEC §5에서 결정 115번을 읽고, SPEC, CLAUDE.md, ARCHITECTURE.md에서 `f0.ts`–`f4.ts`, `lib/render.ts`, `lib/docs.ts`를 grep한다

## done-when
- [ ] 규칙 (6)이 `bin/bake.ts`의 명령 표, 명령 파일 순환 import, `f0.ts`–`f4.ts`를 위반으로 찍는다.
- [ ] 규칙 (7) 상대 import 존재 검사가 새 구조 전체에서 통과한다.
- [ ] SPEC, CLAUDE.md, ARCHITECTURE.md에서 `f0.ts`–`f4.ts`, `lib/render.ts`, `lib/docs.ts` 참조가 없다. CLAUDE.md의 "구현 규칙"과 SPEC §5 표의 옛 줄 번호도 새 파일로 고쳤다.
- [ ] ARCHITECTURE.md §1, §2, §4가 결과 구조를 적는다.
- [ ] 위반 파일을 둔 임시 트리에서 규칙과 줄을 찍고 exit 1이다.
