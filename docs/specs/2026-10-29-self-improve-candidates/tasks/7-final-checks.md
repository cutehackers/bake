# Task 7: 범위, core, 호환 최종 확인

## id

7

## title

범위, core, 호환을 최종 확인한다

## goal

바꾸지 않기로 한 파일이 그대로이고, 새 파일에 프로젝트 이름이 없고, 기존 완료 조건이 그대로 통과한다는 증거를 남긴다.
Intent의 "후보 기록이 지금 흐름을 깨지 않는다"를 확인한다.

## files

없음(확인만 한다)

## blockers

- 3
- 4
- 5

## acceptance

- A-20, A-21, A-22

## checks

- `git diff --stat c8ea43d -- lib/stage.ts lib/node/stagefile.ts lib/gates.ts lib/review.ts lib/node/reviews.ts hooks/review-record.ts hooks/stage-prompt.ts hooks/stage-detect.ts hooks/retro-remind.ts lib/correction.ts lib/node/corrections.ts lib/headless.ts lib/metrics.ts agents/ mod/`
- `node bin/bake.ts check-core`
- `npm run check`
- `git diff c8ea43d -- test/hooks.spec.ts test/retro.spec.ts test/gate-retro-metrics.spec.ts test/flows.spec.ts`

## done-when

- [ ] 위 범위 diff의 출력이 비어 있다
- [ ] `check-core`가 `ok`다
- [ ] `npm run check`가 통과한다
- [ ] 기존 테스트 파일의 diff는 추가만 있고 고치거나 지운 줄이 없다
