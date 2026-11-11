# 6. floor에 진행 요약 그리기

## id

6

## title

`/bake-floor`가 작업마다 진행 요약 두 줄을 그린다

## goal

여러 프로젝트의 열린 작업이 한 floor에서 spec 제목, 단계, `step n of m`, task 파일 수와 함께 보이고, 내 차례인 작업이 맨 위에 온다(Intent: 여러 spec 진행을 한곳에서 보기).

## files

- lib/render.ts
- mod/register.ts
- mod/tests/task.test.ts

## blockers

- 5

## acceptance

- A-7 (A117)

## checks

- `claude plugin test mod/tests/task.test.ts`
- `node --test test/render.spec.ts`
- `npm run typecheck`

## done-when

- [ ] `FloorTask`에 `summary`가 있고 `renderFloorLines`와 `renderFloorSvg`가 `summaryLines`와 `status`를 그린다. 순서는 모든 프로젝트를 합친 `sortSummaries`다.
- [ ] `loadProject`가 adapter 목록을 둔다. adapter가 없는 프로젝트는 내장 graph로 `step n of m`을 센다.
- [ ] spec 제목은 `spec.md`에서 읽고(`specs_dir`가 있으면 `project.json`의 `repo` 기준) 경로별 기억을 쓴다. 못 읽으면 spec id다.
- [ ] `$.clock.every`는 10초 하나이고 `spec.md` 수정 시각은 비교 대상에 넣지 않는다(A26).
