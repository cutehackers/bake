## id
12

## title
배달 판정, 단계 진행, 활동 투영을 이름 붙은 함수로 모은다

## goal
"배달했는가" 판정과 시작·정지 판정이 `lib/record` 안 이름 붙은 함수 하나씩으로 남는다.

## units
- D7
- I4
- F5
- A6

## files
- lib/record/delivery.ts
- lib/record/progress.ts
- lib/record/activity.ts
- lib/record/fold.ts
- lib/record/status.ts
- lib/node/stagefile.ts
- lib/node/tasks.ts
- hooks/headless-guard.ts
- lib/node/commands/f1.ts
- lib/node/commands/f3.ts
- lib/metrics.ts
- mod/register.ts
- test/record.spec.ts
- test/record-golden.spec.ts

## blockers
- 11

## checks
- test/record.spec.ts
- test/record-golden.spec.ts

## done-when
- [ ] 브랜치와 PR이 `foldRecord` 규칙(ended 줄 포함)으로 한 번 구해지고 `branchOf`, `prOf`가 그것을 쓴다(O3). 바뀐 결과는 golden에 사람이 고른 변경으로 반영했다.
- [ ] "손댔는가", "PR이나 성공 종료가 있는가", "치울 것이 남았는가"가 `delivery`의 이름 붙은 함수 셋이고, retry 뒤 구간은 인자로 넘긴다.
- [ ] auto·bound 여부, 마지막 started 세션, launch 뒤 시작 여부, 시작 뒤 멈춤 판정이 투영 한 곳에 있고 중복 코드가 사라졌다.
- [ ] 투영이 원시 이벤트 배열을 내보내지 않는다.
- [ ] spec 줄에 repo가 없거나 ended 줄이 없는 옛 기록도 지금 `foldRecord`와 같은 값이다.
