# 5. adapter infer는 layout 초안만 보이고 approve --layout이 layout만 더한다

## id
5

## title
adapter infer는 layout 초안만 보이고 approve --layout이 layout만 더한다

## goal
이미 있는 프로젝트 스킬 adapter에 layout을 채우되, 사람이 적은 skill과 stage_map을 지우지 않는다. 사람이 실행한 명령만 adapter를 바꾼다는 main:D10을 지킨다.

## units
D9, F11, A10

## files
- lib/node/commands/f2.ts
- test/adapter-layout.spec.ts

## blockers
(none)

## checks
- test/adapter-layout.spec.ts

## done-when
- [ ] 테스트를 먼저 쓴다. adapter가 있을 때 `bake adapter infer`가 파일을 바꾸지 않고 같은 inferLayout의 초안, notes, approve 안내를 찍는다
- [ ] `approve --layout` 뒤 adapter에 layout만 더해지고 skill, stage_map 등 다른 필드가 같다
- [ ] 추정 실패면 파일이 그대로이고 이유를 찍고 종료 코드 1이다
- [ ] `npm run check`가 통과한다
