# 1. layout 모델과 배치 계산

## id
1

## title
layout 모델과 배치 계산 (`lib/speclayout.ts`)

## goal
adapter `layout` 하나로 spec, task, research 위치를 계산하고 검증할 수 있게 한다. 프로젝트마다 다른 배치를 core가 이름 없이 다루게 하는 Intent("spec과 task의 위치는 adapter의 일")를 맡는다.

## files
- `lib/speclayout.ts`
- `lib/node/specs.ts` (`specFiles`)
- `lib/adapter.ts` (layout 검증)
- `lib/types.ts` (layout 타입)
- `test/speclayout.spec.ts`

## blockers
없음

## units
D9, F7, I1, A9, A10, A18

## checks
- `test/speclayout.spec.ts`
- `test/ship-adapter.spec.ts`
- `test/stagefile-task.spec.ts`
- `test/taskrecord.spec.ts`
- `test/task-command.spec.ts`

## done-when
- [ ] `expandLayout`, `matchLayout`, `templateRegex`, `effectiveLayout`이 D9의 평평한 예와 폴더 기본 배치에서 양방향으로 동작한다.
- [ ] F7의 잘못된 틀 넷(필수 자리표시 누락, 마지막 마디 밖의 `{n}`·`{slug}`·`{topic}`, 절대 경로, `..`)이 각각 필드 경로와 이유가 붙은 검증 오류다.
- [ ] `layout`이 없으면 `specs_dir`, `artifacts`, `$BAKE_HOME/<project>/specs/`의 기존 배치와 같다. A18의 네 파일은 diff 없이 통과한다.
- [ ] `lib/speclayout.ts`와 `lib/node/specs.ts`의 경로 문자열은 `spec.md`, `tasks/`, `research/`뿐이다. `bake check-core`가 통과한다.
- [ ] `lib/speclayout.ts`와 `lib/node/specs.ts` 안에서만 배치를 계산한다.
