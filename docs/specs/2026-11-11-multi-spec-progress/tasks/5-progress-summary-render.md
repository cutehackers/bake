# 5. 진행 요약 순수 함수

## id

5

## title

`progressSummary`, `sortSummaries`, `summaryLines`를 `lib/render.ts`에 더한다

## goal

floor 한 행과 고르기 목록 한 행이 같은 진행 요약을 쓸 수 있고, 단계 라벨과 `step n of m`은 `paneModel`과 같은 계산이다(Intent: spec마다 단계, 위치, 내 차례를 한눈에 보기).

## files

- lib/render.ts
- test/render.spec.ts

## blockers

- 1

## acceptance

- A-5 (A115)
- A-6 (A116)

## checks

- `node --test test/render.spec.ts`
- `npm run typecheck`
- `bin/bake check-core`

## done-when

- [ ] `progressSummary`의 `stage`와 `progress`가 같은 graph와 state의 `paneModel` 값과 같다.
- [ ] 제목은 spec 제목, spec id, 작업 제목, 대체 제목, 작업 id 순이다. `done`은 `total`로 자른다.
- [ ] `sortSummaries`는 멈춤, 대기, 나머지 순이고 같은 묶음은 `updatedAt`이 최근인 것이 먼저다.
- [ ] `summaryLines`의 내 차례 첫 줄은 `⏸ YOUR TURN`으로 시작하고 아닌 줄에는 없다. `task-files`가 없으면 둘째 줄에 `tasks`가 없다.
- [ ] `lib/render.ts`가 node 내장 모듈을 쓰지 않는다.
