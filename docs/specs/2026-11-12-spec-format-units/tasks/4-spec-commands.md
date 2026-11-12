# 4. bake spec 하위 명령, bake task files, doctor

## id
4

## title
`bake spec` 하위 명령, `bake task files`, `doctor`

## goal
터미널과 에이전트가 `bake spec show|check|impact|index|evidence|new`를 쓰게 한다. 사람 손이 아니라 도구로 관계를 찾고, implementer에게 조각을 주는 Intent를 맡는다.

## files
- `lib/node/commands/f0.ts` (`spec()`, `doctor`)
- `lib/node/commands/task.ts`
- `lib/node/specs.ts` (읽기·쓰기 보조 함수가 필요하면)
- `test/specblocks.spec.ts` (명령 단위 테스트 추가)
- `test/speclayout.spec.ts` (A20과 F1 출력, `bake task files` 추가)
- `test/adapter-layout.spec.ts` (doctor 경고 추가)

## blockers
1, 2, 3

## units
D8, F1, F2, F4, F6, A11 (node 부분), A20

## checks
- `test/specblocks.spec.ts`
- `test/speclayout.spec.ts`
- `test/adapter-layout.spec.ts`

## done-when
- [ ] `show`, `check`, `impact`, `index`, `evidence`가 T2의 순수 함수를 호출한다. `check`는 `<file>:<line>: <ID>: <이유>`를 출력하고 오류가 있으면 exit 1이다.
- [ ] `show`와 `impact`는 F2대로 `<ref>: not found`를 내고 나머지를 계속 출력하며 exit 1이다. F4대로 절 형식 파일은 `check`가 `format: sections`와 exit 0이고, `show`가 제목부터 다음 같은 수준 제목이나 표 행 끝까지 낸다.
- [ ] 배치로 spec을 못 찾으면 F1대로 아무것도 쓰지 않고 exit 1이며, 찾아 본 경로 틀과 검증에 실패한 adapter 파일 이름을 한 줄씩 출력한다.
- [ ] `bake spec evidence <spec> <A-id> <text>`가 그 조건의 `evidence` 줄 밖의 바이트를 바꾸지 않는다.
- [ ] D4의 (8) 위반(`units`가 풀리지 않음, 어느 task에도 없는 수용 조건, `checks` 경로가 저장소와 `files`에 없음)이 각각 오류다.
- [ ] 평평한 `layout.spec`에서 `bake spec new my-change`가 F6대로 폴더만 만들고 JSON의 `spec`이 틀을 채운 경로다. 같은 날 다시 부르면 `-2`가 붙고, 그 id로 `mark`와 `list`가 동작한다.
- [ ] `bake task files`가 `layout.tasks`로 센다.
- [ ] `bake doctor`가 `layout`을 무시한 옛 필드를 경고로 보이고 오류를 보인다.
- [ ] `bake spec show`의 시작 집합에 `area: global` 블록이 들어간다(T2의 `closure` 사용).
