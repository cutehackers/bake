## id
9

## title
check-arch에 맥락용 git·env 규칙을 더하고 pickRepo를 지운다

## goal
맥락 해석이 probe 두 파일 밖에서 새로 생기지 않게 막는다.

## units
- I2
- I1
- D18
- A1

## files
- lib/node/archcheck.ts
- test/check-arch.spec.ts
- lib/speclayout.ts

## blockers
- 6
- 7
- 8

## checks
- test/check-arch.spec.ts

## done-when
- [ ] 규칙 (4)가 맥락 git 명령과 env 이름이 `lib/node/probe.ts`와 `mod/io.ts` 밖에 있으면 위반으로 찍는다.
- [ ] `selectAdapter`, `projectKey`, `pickRepo`를 `resolveContext`와 `repoFor` 밖에서 부르지 않는다. `pickRepo`는 `lib/speclayout.ts`에서 지웠다.
- [ ] 위반 파일을 둔 임시 트리에서 규칙과 줄을 찍고 exit 1이다.
