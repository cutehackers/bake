## id
22

## title
check-arch에 mod 규칙을 더하고 문서를 고친다

## goal
mod가 다시 모듈 수준 상태와 흩어진 읽기를 갖지 못하게 막는다.

## units
- I6
- I8
- D18
- D20
- A1

## files
- lib/node/archcheck.ts
- test/check-arch.spec.ts
- docs/SPEC.md
- docs/ARCHITECTURE.md

## blockers
- 21

## checks
- test/check-arch.spec.ts

## done-when
- [ ] 규칙 (5)가 `$.fs`와 `$.process`를 `mod/io.ts` 밖에서, mod의 모듈 수준 `let`과 mtime 비교를 막는다.
- [ ] SPEC과 ARCHITECTURE의 `mod/register.ts` 참조와 줄 수를 새 구조로 고쳤다.
- [ ] 위반 파일을 둔 임시 트리에서 규칙과 줄을 찍고 exit 1이다.
