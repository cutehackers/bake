# Task 2: 교정 후보 순수 함수와 저장 모듈

## id

2

## title

교정 후보 순수 함수(`lib/candidate.ts`)와 저장 모듈(`lib/node/candidates.ts`, `ProjectDirs` 두 경로)

## goal

다섯 출처의 판별, 가리고 줄이기, 열린 후보 계산, key 중복을 막는 저장이 생겨 hook과 회고 명령이 같은 규칙을 쓴다.
Intent의 "후보는 교정과 다른 파일에 쌓인다"의 기반이다.

## files

- `test/candidate.spec.ts`(새 파일)
- `lib/candidate.ts`(새 파일, 순수)
- `lib/node/candidates.ts`(새 파일)
- `lib/node/home.ts`

## blockers

- 1

## acceptance

- A-1, A-2, A-3, A-4, A-5, A-6, A-7
- A-21(새 파일)
- A-23, A-25(순수 함수 `improvementChain`) (spec 2절의 첫 의도)

## checks

- `node --test test/candidate.spec.ts`
- `npx tsc --noEmit`
- `node bin/bake.ts check-core`
- `npm run check`

## done-when

- [ ] A-1–A-7 테스트를 먼저 쓰고 구현 전에 실패하는 것을 확인했다
- [ ] 저장 모듈 테스트(같은 key 건너뜀, 깨진 줄 건너뜀, 읽을 수 없는 파일이면 쓰지 않음)를 `test/candidate.spec.ts`에 먼저 썼다(slice gate 2026-10-30)
- [ ] `lib/candidate.ts`에 spec 4.5의 symbol이 모두 있고 node 내장 모듈을 쓰지 않는다
- [ ] `PROMPT_SIGNALS`의 패턴마다 이름이 있고 `promptSignal`은 맞은 첫 이름을 돌려준다
- [ ] `appendCandidates`가 같은 key를 건너뛰고 id(`<YYYYMMDD>-<source>-<hex6>`)를 붙인다
- [ ] `ProjectDirs.candidates`, `ProjectDirs.candidateTriage`가 있다
- [ ] `npm run check`가 통과하고 커밋했다(D36)
- [ ] A-23과 A-25의 순수 함수 테스트를 먼저 썼고, `describeCandidate`와 `improvementChain`이 spec 4.3, 4.4(결정16, 17)대로 있다 (의도 추가 2026-10-30).
