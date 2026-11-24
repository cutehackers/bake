# pane 문서 목록의 출처

pane `Files` 목록이 지금 어디서 오고 무엇을 빠뜨리는지 코드로 확인한 사실이다. 모두 HEAD 9464cde 기준이다.

### X1. paneResources는 spec id가 있을 때만 spec 문서를 붙인다
- source: lib/render.ts:311-322@9464cde

`paneResources`는 `Task record`(작업 기록 폴더)를 늘 넣고, `task.specId`가 있을 때만 `Spec`, `Brief`, `Tasks`를 넣는다. 그 뒤 브랜치와 PR을 붙인다. 이 함수는 `specPath`, `tasksDir`, `taskFiles`, `layout.named`를 보지 않는다. 함수를 읽어 확인했다.

### X2. spec id는 두 명령의 spec 줄에서만 생긴다
- source: lib/node/commands/f0.ts:232@9464cde, lib/node/commands/task.ts:139@9464cde, lib/taskrecord.ts:87-89@9464cde
- basis: main:D68

작업 기록의 `spec` 줄은 `bake spec new --task`와 `bake task files`만 쓴다. `foldRecord`는 이 줄의 `spec_id`로만 `specId`를 채운다. 프로젝트 스킬은 두 명령을 부르지 않으므로(main:D68 근거 칸) 그 작업의 `specId`는 비어 있다. `spec_id`를 쓰는 곳을 검색해 확인했다.

### X3. artifact 줄은 기록에 접히지만 pane이 쓰지 않는다
- source: lib/taskrecord.ts:90-94@9464cde, lib/render.ts:311-322@9464cde
- basis: main:D68

`foldRecord`는 `artifact` 줄(main:D68)로 `specPath`(kind spec), `tasksDir`(kind tasks)를 채운다. `paneResources`는 두 값을 읽지 않는다. 지금은 `bake task list`만 이 값을 보인다.

### X4. layout도 artifacts도 없는 adapter는 artifact 줄을 만들지 못한다
- source: lib/speclayout.ts:114-120@9464cde, brief 발견3
- basis: main:D14

`artifactPatterns`는 `layout`이 없으면 `artifacts`를 그대로 돌려주고, 둘 다 없으면 빈 객체다. 그러면 `stage.detect`가 맞춰 볼 정규식이 없어 `artifact` 줄이 생기지 않는다. 사람이 쓰는 한 팀 adapter가 실제로 둘 다 없고 문서 위치를 `stage_map` 정규식에만 적어 두었다(brief 발견3). 그 adapter 값은 이 저장소에 적지 않는다(main:D14).

### X5. task-files 줄은 끝낸 파일 이름과 총수만 남긴다
- source: lib/taskrecord.ts:95-101@9464cde, lib/node/commands/task.ts:128-140@9464cde

`task-files` 줄은 `total`과 선택적인 `done`(파일 이름 하나)만 담는다. `foldRecord`는 `done` 이름을 한 번씩 모은다. 아직 끝내지 않은 task 파일 이름은 기록에 없다. 그 이름을 알려면 tasks 폴더를 나열해야 한다.

### X6. layout.named는 해석되지만 pane에 나오지 않는다
- source: lib/speclayout.ts:22-29@9464cde, lib/speclayout.ts:98-105@9464cde

`effectiveLayout`은 `layout.named`(별칭에서 저장소 안 경로로)를 `ResolvedLayout.named`로 넘긴다. `layout`이 없으면 `named`도 없다. `paneResources`는 이 값을 받지 않는다.

### X7. breakdown.md는 brief 옆 $BAKE_HOME에 있다
- source: docs/SPEC.md:185@9464cde, docs/SPEC.md:233@9464cde, lib/speclayout.ts:223-230@9464cde
- basis: main:D63

`/bake`의 slice gate가 승인한 분해안은 `$BAKE_HOME/<project>/specs/<spec-id>/breakdown.md`에 있다(main:D63). brief와 같은 폴더다. research 폴더는 layout `research` 템플릿의 폴더이고 `specLocation`이 계산한다.

### X8. mod는 작업 기록과 spec.md 말고는 읽지 않는다
- source: docs/SPEC.md:585-586@9464cde, mod/register.ts:210-260@9464cde
- basis: main:D16, main:D53, main:D54

main:D53은 mod가 작업 기록만 읽게 하고, main:D54가 spec.md 하나를 예외로 둔다. 둘 다 자기 세션 이벤트와 `/bake-pane` 때 mtime을 비교해 바뀌었을 때만 읽는다(main:D16). `refreshTask`와 `refreshSpec`을 읽어 확인했다.
