# 4. doctor가 layout 없는 프로젝트 스킬 adapter를 경고한다

## id
4

## title
doctor가 layout 없는 프로젝트 스킬 adapter를 경고한다

## goal
사람이 pane에 spec 문서가 안 나오는 원인을 doctor에서 바로 알고 `bake adapter infer`로 이어 간다. Intent의 "프로젝트 스킬에서도 문서가 모인다"를 진단 쪽에서 돕는다.

## units
D8, F3, A9

## files
- lib/node/commands/f0.ts
- test/doctor.spec.ts

## blockers
2

## checks
- test/doctor.spec.ts

## done-when
- [ ] 테스트를 먼저 쓴다. skill이 있고 layout과 artifacts가 없는 adapter에서 doctorText에 경고 한 줄이 있다
- [ ] 경고에 pane에 spec이 안 나온다는 결과와 `bake adapter infer` 안내가 있다
- [ ] layout이나 artifacts가 있거나 skill이 없으면 그 줄이 없다
- [ ] `npm run check`가 통과한다
