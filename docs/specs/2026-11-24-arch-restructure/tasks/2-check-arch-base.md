## id
2

## title
bin/bake check-arch의 뼈대, 첫 규칙, SPEC 결정 115번을 넣는다

## goal
이후 차례마다 경계 규칙을 더해 갈 검사 도구가 생긴다. Intent의 "경계를 검사가 지킨다"를 시작한다.

## units
- D18
- I3
- F4
- D20
- A1

## files
- lib/node/archcheck.ts
- bin/bake.ts
- package.json
- test/check-arch.spec.ts
- docs/SPEC.md
- CLAUDE.md

## blockers
- 없음

## checks
- test/check-arch.spec.ts

## done-when
- [ ] `bake check-arch`가 규칙 (1) 순수 층의 `node:`와 `lib/node/` import 금지, 규칙 (7) 상대 import 대상 파일 존재(docs/images 포함)를 `<file>:<line>: <rule>: <reason>`으로 찍고 위반이면 exit 1이다.
- [ ] 규칙마다 위반 파일 하나를 둔 임시 트리에서 그 규칙과 줄을 찍고, 올바른 트리에서 exit 0이다.
- [ ] `npm run check`가 check-arch를 부른다.
- [ ] SPEC §5에 결정 115번(이 구조와 check-arch)이 있다.
- [ ] CLAUDE.md의 확인 방법에 check-arch를 적었다.
