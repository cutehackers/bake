# 2. SKILL.md 0절과 doctor 위임 지시 줄

## id
2

## title
SKILL.md의 `## 0. Delegate` 절과 doctor 위임 지시 줄을 추가한다

## goal
프로젝트 스킬이 지정된 저장소에서 `/bake <요청>`이 bake 절차를 진행하지 않고 그 스킬로 요청을 넘긴다. Intent의 첫째 항목(위임)이다.

## files
- skills/bake/SKILL.md
- lib/node/commands/f0.ts
- test/doctor.spec.ts
- test/skill-delegation.spec.ts

## blockers
1

## acceptance
- A-1
- A-2
- A-3
- 근거: D65, D66, D72

## checks
- `node --test test/doctor.spec.ts test/skill-delegation.spec.ts`
- `bin/bake check-core`
- `npm run typecheck`

## done-when
- [ ] SKILL.md에서 `## 0. Delegate`가 `## 1. Intake`보다 앞에 있다.
- [ ] 0절의 한 문장에 `bake doctor`, `Skill`, `args`, 멈춘다는 말이 들어 있다.
- [ ] 0절은 무인 실행에서 건너뛴다고 쓰여 있다.
- [ ] 0절에 `Skill` 호출이 오류이면 보고하고 멈춘다는 내용이 있다(D72).
- [ ] "Project rules ... override" 문장을 CLAUDE.md, AGENTS.md가 기본값보다 우선한다는 뜻으로 줄였다.
- [ ] `doctorText`가 `skill`이 `bake`가 아닐 때 맨 끝에 `→ 이 저장소는 /<skill> 흐름으로 진행한다. bake 절차를 쓰지 않는다.`를 낸다.
- [ ] `skill`이 없거나 `bake`이면 위 줄이 없고 다른 줄은 그대로다.
- [ ] `bin/bake check-core`가 통과한다.
