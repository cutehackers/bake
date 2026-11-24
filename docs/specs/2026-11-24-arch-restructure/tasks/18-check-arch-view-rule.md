## id
18

## title
check-arch에 view·draw 방향 규칙을 더하고 문서를 고친다

## goal
화면 모델과 그리기가 다시 섞이지 않게 막는다.

## units
- I5
- D18
- D20
- A1

## files
- lib/node/archcheck.ts
- test/check-arch.spec.ts
- docs/SPEC.md
- docs/ARCHITECTURE.md

## blockers
- 16
- 17

## checks
- test/check-arch.spec.ts

## done-when
- [ ] 규칙 (3)이 `lib/view/`가 `lib/draw/`를, `lib/record/`가 둘 다를, `lib/draw/`가 `lib/view/`와 자기 폴더 밖을 import하면 위반으로 찍는다.
- [ ] SPEC과 ARCHITECTURE의 `lib/render.ts` 참조를 새 구조로 고쳤다.
- [ ] 위반 파일을 둔 임시 트리에서 규칙과 줄을 찍고 exit 1이다.
