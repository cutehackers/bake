# 8. 근거 줄만 바뀐 커밋에 부모의 리뷰·검증 기록 쓰기

## id
8

## title
리뷰 기록에 조건별 근거 저장, `bake spec evidence <spec>`으로 채우기, 근거 줄만 바뀐 커밋 인정

## goal
리뷰가 한 번으로 끝나고 근거를 손으로 옮겨 적지 않아도, PR에 들어간 spec에서 수용 조건마다 근거가 보이게 한다. "결정 → 수용 조건 → 근거" 관계를 저장소 안에서 잃지 않는다는 Intent를 맡는다.

## units
D8, D12, A19, A21

## files
- lib/review.ts
- lib/node/reviews.ts
- lib/node/commands/f1.ts
- lib/node/commands/f0.ts (`spec evidence`의 `<spec>`만 받는 꼴)
- 리뷰 기록을 남기는 hook 파일(있으면, 확인 후)
- skills/bake/SKILL.md (handoff 단계의 근거 쓰기 문단, slice 단계의 task 파일 이름 틀 문장)
- lib/node/commands/f2.ts (`approve --named`)
- test/adapter-layout.spec.ts (`--named` 테스트)
- bin/bake.ts (HELP의 `bake spec` 줄)
- test/evidence-handoff.spec.ts

## blockers
2, 4

## checks
- test/evidence-handoff.spec.ts

## done-when
- [ ] reviewer 보고서의 조건 ID별 근거 줄을 파싱해 커밋별 리뷰 기록에 저장한다. 기존 판정·민감 변경·수용 근거 k/n 기록은 그대로다.
- [ ] `bake spec evidence <spec>`이 HEAD의 리뷰 기록으로 모든 `evidence` 줄을 채우고 다른 바이트는 바꾸지 않는다. 기록이 없으면 exit 1.
- [ ] handoff와 verify 기록 확인이 D8의 조건(부모에 Ready 리뷰와 통과 verify, HEAD 변경이 배치가 찾는 spec 파일의 `evidence` 줄뿐)일 때 부모 기록을 쓴다. 비교는 두 버전을 블록으로 읽어 `evidence` 줄을 빼고 바이트로 한다.
- [ ] A21 (1)–(5)가 node 테스트로 통과한다. 섞인 변경은 지금 메시지 그대로 막힌다.
- [ ] `skills/bake/SKILL.md` handoff 단계가 "근거 커밋을 같은 reviewer에게 다시 보낸다" 대신 `bake spec evidence <spec>` → 커밋 → `bake handoff` 순서를 적는다(리뷰를 다시 돌리지 않는다).
- [ ] `bake adapter approve --named <alias>=<path>`가 `layout.named`에 적는다(D12, A19 (4)). `layout`이 없으면 지금 위치로 `layout.spec`을 함께 만든다.
- [ ] slice 단계가 tasker에 `bake spec new` JSON의 `task_file`을 넘기라고 적는다. `bin/bake.ts` HELP가 `bake spec`의 모든 하위 명령을 적는다.
- [ ] `npx tsc --noEmit`, `bake check-core` 통과.
