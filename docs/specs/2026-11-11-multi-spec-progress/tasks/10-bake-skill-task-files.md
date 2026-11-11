# 10. /bake 스킬이 bake task files를 부르게 하기

## id

10

## title

`/bake` 스킬이 task 파일 수와 끝난 task 파일을 `bake task files`로 기록하게 한다

## goal

구현 작업이 몇 개 끝났는지가 작업 기록에 쌓여 진행 요약에 나온다. task 파일은 고치지 않는다(D51, D58).

## files

- skills/bake/SKILL.md

## blockers

없음

## acceptance

- A-12 (스킬 쪽. 문서 검사는 작업 11)

## checks

- `grep -n "bake task files" skills/bake/SKILL.md`
- `bin/bake check-core`

## done-when

- [ ] design-first step 4가 task 파일을 쓴 뒤 `bake task files <task-id>`를 한 번 부르라고 적는다.
- [ ] §5 accept가 받아들인 task 파일마다 `bake task files <task-id> --done <n>-<slug>.md`를 부르라고 적고, 거절한 결과에는 부르지 않는다고 적는다.
- [ ] direct 경로는 부르지 않는다고 적는다.
- [ ] core에 프로젝트 이름을 쓰지 않는다.
