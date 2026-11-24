# pane에 workflow 문서 모아 보이기

<!-- bake: index -->
| ID | title | status | relations | covered by | area | hash | tasks |
|---|---|---|---|---|---|---|---|
| I1 | 문서 목록은 한 순수 함수에서만 나온다 |  | basis X1, X3 | A1 | global | 8075cce7 | 1-workflow-docs-module.md |
| I2 | mod의 읽기 제한은 넓어지지 않는다 |  | basis X8, main:D16, main:D53, main:D54 | A7 | pane | fc62ddbc | 7-mod-repo-and-stat.md |
| I3 | CLI와 mod는 같은 규칙으로 저장소 루트를 고른다 |  | basis X9, X10, X11 | A3, A4 | global | 4bcddb6e | 2-repo-root-pickrepo.md |
| I4 | core는 프로젝트의 문서 이름을 모른다 |  | basis main:D14, main:D43 | A14 | global | e2716bf3 | 1-workflow-docs-module.md |
| I5 | 한 경로는 목록에 한 번만 나온다 |  | basis X1, X3, X6 | A1 | docs | eaa78509 | 1-workflow-docs-module.md |
| I6 | 휴대폰 화면은 여는 동작을 그리지 않는다 |  | basis X15, main:D110 | A6 | pane | e7c5b958 | 8-mod-open-reveal-actions.md |
| I7 | 문서 목록 계산이 실패해도 pane과 작업은 멈추지 않는다 |  | basis X8 | A7 | pane | d883139f | 7-mod-repo-and-stat.md |
| D1 | 문서 목록을 lib/docs.ts 한 모듈에서 계산한다 | decided | basis X1, X3, I1, I4 | A1, A16 | docs, pane, cli | 85cf8b91 | 1-workflow-docs-module.md |
| D2 | 출처 넷을 경로 기준으로 합친다 | proposed | basis X2, X3, X5, X6, X7, I5; depends D1 | A1, A2 | docs | 8c3c9834 | 1-workflow-docs-module.md |
| D3 | spec 줄에 repo를 더하고 pickRepo로 저장소 루트를 고른다 | proposed | basis X9, X10, X11, X12, I3 | A3, A4, A16 | docs, cli, pane | 897de1d5 | 2-repo-root-pickrepo.md |
| D4 | 목록을 Task, Spec, Project, Delivery 네 묶음으로 나눈다 | decided | basis I1 | A1, A12 | docs, pane | 0ce88dcb | 1-workflow-docs-module.md |
| D5 | 개별 task 파일은 pane에서 기록의 이름만, CLI에서 폴더 목록까지 보인다 | proposed | basis X5, I2, D1 | A11 | docs, pane, cli | 2b2724c4 | 1-workflow-docs-module.md |
| D6 | 파일은 Open과 Reveal, 폴더는 Show in Finder 하나 | decided | basis X13, X14, X15, I6; replaces main:D112 | A5, A16 | pane | 1d276fe8 | 8-mod-open-reveal-actions.md |
| D7 | 항목이 있는지는 기록이 바뀔 때만 stat으로 본다 | decided | basis I2, X8; depends D1 | A7, A8 | pane | e1f0d7cb | 7-mod-repo-and-stat.md |
| D8 | doctor가 layout 없는 프로젝트 스킬 adapter를 알린다 | decided | basis X4, X18 | A9 | cli | 11d386a9 | 4-doctor-layout-warning.md |
| D9 | infer는 기존 adapter에 layout 초안만 보이고, 쓰기는 approve가 한다 | decided | basis X16, X17, X19, main:D10 | A10 | cli | c949feb9 | 5-adapter-infer-approve-layout.md |
| D10 | bake task docs가 같은 목록을 터미널에 찍는다 | decided | basis I1, D1, D5 | A11 | cli | 86cc10f1 | 3-task-docs-command.md |
| D11 | 원격 칩에서 task 파일은 개수 칩 하나로 줄인다 | decided | basis D4, D5, X15 | A12 | pane | f2946942 | 6-render-grouped-files.md |
| D12 | floor, 브랜치와 PR, 휴대폰 규칙은 그대로 둔다 | proposed | basis main:D53, main:D54, main:D110, I6 | A6, A13 | pane | 48665e47 | 6-render-grouped-files.md |
| D13 | SPEC에는 새 결정 하나로 적는다 | proposed | basis main:D53, main:D68, D6, D14 | A15 | global | aec65745 | 9-spec-decision-114.md |
| D14 | 문서 목록은 보기만 해도 무엇이고 무엇을 할 수 있는지 알게 그린다 | proposed | basis D4, D6, D7, D11, I6, main:D54 | A17 | pane, docs | 08c003ff | 6-render-grouped-files.md |
| F1 | spec 줄에 repo가 없는 옛 기록 |  | basis D3, X11 | A3 |  | 90f29a25 | 2-repo-root-pickrepo.md |
| F2 | 기록의 repo worktree가 지워졌다 |  | basis D3, D7, I2 | A4 |  | dd9903e4 | 7-mod-repo-and-stat.md |
| F3 | 프로젝트 스킬 adapter에 layout과 artifacts가 모두 없다 |  | basis D2, D8, X4 | A2, A9 |  | 7fd0a89f | 4-doctor-layout-warning.md |
| F4 | layout으로 계산한 spec 경로와 artifact 줄의 경로가 다르다 |  | basis D2, I5 | A1 |  | cd16120f | 1-workflow-docs-module.md |
| F5 | specLocation이 경로를 내지 못한다 |  | basis D1, D3 | A2 |  | f15cfaf5 | 1-workflow-docs-module.md |
| F6 | 목록의 경로가 아직 없다 |  | basis D7 | A8 |  | b43882f0 | 7-mod-repo-and-stat.md |
| F7 | open이 실패한다 |  | basis D6 | A5 |  | ebb4d18b | 8-mod-open-reveal-actions.md |
| F8 | 휴대폰에서 누른다 |  | basis D6, I6 | A6 |  | 9fca596b | 8-mod-open-reveal-actions.md |
| F9 | task-files done 이름에 경로 구분자가 있다 |  | basis D5, X5 | A11 |  | 7825c1e1 | 1-workflow-docs-module.md |
| F10 | bake task docs의 작업이 없다 |  | basis D10 | A11 |  | 0c1c9333 | 3-task-docs-command.md |
| F11 | infer가 layout을 추정하지 못한다 |  | basis D9, X16 | A10 |  | 3743087e | 5-adapter-infer-approve-layout.md |
| F12 | layout.named 경로가 저장소 밖이다 |  | basis D2, X6 | A1 |  | 906deb61 | 1-workflow-docs-module.md |
| R1 | 팀 스킬 문서 이름이 날짜로 시작하지 않으면 infer가 layout을 못 만든다 |  | basis X16, D9, main:D14 |  |  | 02f404c0 |  |
| R2 | 세션 cwd의 toplevel이 사람이 일하는 worktree가 아닐 수 있다 |  | basis D3, X10 |  |  | 5aa8e932 |  |
| R3 | 폴더에 open과 open -R이 하는 일을 실제로 돌려 보지 않았다 |  | basis X14, D6 |  |  | 6f4e720c |  |
| R4 | stat 개수가 늘어 원격 화면 반응이 느려질 수 있다 |  | basis D7, I2 |  |  | 9a844c56 |  |
| R5 | 칩 하나로 줄인 task 파일 목록이 휴대폰에서 충분한지 모른다 |  | basis D11, X15 |  |  | 225ea47c |  |
| A1 | workflowDocs가 출처 넷을 묶음별로 합친다 |  | covers D1, D2, D4, I1, I5, F4, F12 |  |  | a629d726 | 1-workflow-docs-module.md |
| A2 | spec id 없이 artifact 줄만 있는 작업에도 Spec과 Tasks가 나온다 |  | covers D2, F3, F5 |  |  | 0995cc1d | 6-render-grouped-files.md |
| A3 | spec 줄의 repo와 pickRepo 순서 |  | covers D3, I3, F1 |  |  | 2eb56331 | 2-repo-root-pickrepo.md |
| A4 | worktree에서 만든 spec의 pane 경로가 그 worktree를 가리킨다 |  | covers D3, I3, F2 |  |  | 275274de | 7-mod-repo-and-stat.md |
| A5 | 파일은 Open과 Reveal, 폴더는 Show in Finder |  | covers D6, F7 |  |  | 7300fc3b | 8-mod-open-reveal-actions.md |
| A6 | 휴대폰 화면에는 여는 동작이 없다 |  | covers I6, F8, D12 |  |  | 39f5d72f | 8-mod-open-reveal-actions.md |
| A7 | mod는 폴더를 나열하지 않고 정해진 때만 stat한다 |  | covers I2, D7, I7 |  |  | 30d69336 | 7-mod-repo-and-stat.md |
| A8 | 없는 경로는 흐리게, 여는 버튼 없이 그린다 |  | covers D7, F6 |  |  | e280d9b4 | 7-mod-repo-and-stat.md |
| A9 | doctor가 layout 없는 프로젝트 스킬 adapter를 경고한다 |  | covers D8, F3 |  |  | 01b95695 | 4-doctor-layout-warning.md |
| A10 | infer는 기존 adapter를 덮지 않고, approve --layout은 layout만 더한다 |  | covers D9, F11 |  |  | f95c0603 | 5-adapter-infer-approve-layout.md |
| A11 | bake task docs가 같은 목록을 찍는다 |  | covers D10, D5, F9, F10 |  |  | 1aa973f3 | 3-task-docs-command.md |
| A12 | 원격 칩은 task 파일을 개수 칩 하나로 그린다 |  | covers D11, D4 |  |  | d716434a | 7-mod-repo-and-stat.md |
| A13 | floor와 브랜치, PR 동작이 그대로다 |  | covers D12 |  |  | 43a26f59 | 8-mod-open-reveal-actions.md |
| A14 | core에 프로젝트 이름과 경로가 없다 |  | covers I4 |  |  | 50275b69 | 10-final-check-acceptance.md |
| A15 | SPEC에 새 결정이 들어가고 기존 완료 조건이 깨지지 않는다 |  | covers D13 |  |  | 718c6ede | 10-final-check-acceptance.md |
| A16 | 실제 pane에서 문서를 열어 본다 |  | covers D1, D6, D3 |  |  | a4fa37e6 | 10-final-check-acceptance.md |
| A17 | 문서 목록의 이름, 누름, 상태가 D14와 같다 |  | covers D14 |  |  | d4515ec5 | 8-mod-open-reveal-actions.md |
| O1 | 문서가 늘어 원격 pane 목록이 길어지는 것을 어떻게 줄일까 |  | decides D11 |  |  | e75d4a2f |  |
| O2 | 아직 없는 문서(만들기 전의 brief 등)를 어떻게 보일까 |  | decides D7 |  |  | 7af16bc2 |  |
| O3 | bake adapter infer가 이미 있는 adapter의 layout을 어디까지 정할까 |  | decides D9 |  |  | 2e07d742 |  |
| X16 | bake adapter infer는 이미 layout을 추정한다 |  |  |  |  | f278ccbe |  |
| X17 | infer는 adapter가 있으면 멈추고, --force면 파일 전체를 덮는다 |  |  |  |  | a346418c |  |
| X18 | doctor는 layout이 없다고 알리지 않는다 |  |  |  |  | d1b9af29 |  |
| X19 | 옮기기 규칙은 프로젝트 스킬의 위치를 짐작하지 않는다 |  |  |  |  | d53077a7 |  |
| X13 | Open과 Reveal은 경로 종류를 보지 않는다 |  |  |  |  | e5ac5aa3 |  |
| X14 | 작업 기록과 Tasks는 폴더다 |  |  |  |  | 5a90db9c |  |
| X15 | 휴대폰 화면은 열기 버튼을 그리지 않는다 |  | basis main:D110 |  |  | cec52801 |  |
| X1 | paneResources는 spec id가 있을 때만 spec 문서를 붙인다 |  |  |  |  | d3a2742f |  |
| X2 | spec id는 두 명령의 spec 줄에서만 생긴다 |  | basis main:D68 |  |  | 6b901743 |  |
| X3 | artifact 줄은 기록에 접히지만 pane이 쓰지 않는다 |  | basis main:D68 |  |  | 27e3ff47 |  |
| X4 | layout도 artifacts도 없는 adapter는 artifact 줄을 만들지 못한다 |  | basis main:D14 |  |  | a469f3d4 |  |
| X5 | task-files 줄은 끝낸 파일 이름과 총수만 남긴다 |  |  |  |  | 2681a4c4 |  |
| X6 | layout.named는 해석되지만 pane에 나오지 않는다 |  |  |  |  | 12f9eec5 |  |
| X7 | breakdown.md는 brief 옆 $BAKE_HOME에 있다 |  | basis main:D63 |  |  | 9334c5e1 |  |
| X8 | mod는 작업 기록과 spec.md 말고는 읽지 않는다 |  | basis main:D16, main:D53, main:D54 |  |  | a1de0d5c |  |
| X9 | CLI는 지금 worktree를 저장소 루트로 쓴다 |  |  |  |  | 88f26d86 |  |
| X10 | mod는 main checkout을 저장소 루트로 쓴다 |  |  |  |  | 5a004384 |  |
| X11 | spec 줄에는 spec id만 있다 |  |  |  |  | a1ef8689 |  |
| X12 | 이번 세션에서 doctor의 specs가 worktree 경로였다 |  |  |  |  | 9520c0fe |  |
<!-- bake: index end -->

## 1. Problem

프로젝트 스킬로 일하는 세션의 pane `Files`에는 작업 기록 폴더(`Task record`)와 브랜치, PR만 나온다. spec, brief, tasks 같은 workflow 문서가 빠진다. 원인은 다섯 가지이고, 모두 HEAD 9464cde 코드를 읽어 확인했다. 사실 블록은 research 폴더에 있다.

- 목록 함수 `paneResources`는 기록의 spec id가 있을 때만 spec 문서를 붙인다(X1). spec id는 `bake spec new --task`와 `bake task files`의 `spec` 줄에서만 생기는데, 프로젝트 스킬은 둘 다 부르지 않는다(X2).
- 프로젝트 스킬이 문서를 쓰면 `artifact` 줄이 `specPath`, `tasksDir`를 남기지만 pane은 이 값을 읽지 않는다(X3). 게다가 adapter에 `layout`과 `artifacts`가 둘 다 없으면 `artifact` 줄 자체가 생기지 않는다. 실제 한 팀 adapter가 그렇다(X4). `bake doctor`는 이 상태를 알리지 않고(X18), 이미 있는 `bake adapter infer`는 adapter가 있으면 멈추거나 파일 전체를 덮는다(X16, X17).
- CLI는 지금 worktree를, mod는 main checkout을 저장소 루트로 쓴다(X9, X10). `spec` 줄에는 어느 루트에서 만들었는지가 없다(X11). 그래서 worktree에서 만든 spec의 pane 경로가 main checkout의 없는 파일을 가리킨다(X12).
- `layout.named` 문서, research 폴더, `breakdown.md`, 개별 task 파일이 목록에 없다(X5, X6, X7).
- `Open`과 `Reveal`은 경로 종류를 보지 않는다(X13). 목록의 로컬 경로 셋 중 둘이 폴더라서 두 버튼이 모두 Finder를 열고, task 파일은 아예 기본 앱으로 열 수 없다(X14).

mod의 읽기 제한(X8)과 휴대폰 화면 규칙(X15)은 지금 그대로 지켜지고 있고, 이번 변경도 지켜야 한다.

## 2. Intent

사람은 "workflow를 운영하면서 관리되는 문서들은 모여야 한다"고 했다. spec, task 같은 adapter의 문서도 마찬가지라고 했다. 바꾼 뒤에는 작업에 묶인 pane 한 곳에서 그 작업의 문서를 모두 찾아 열 수 있어야 한다. 내장 `/bake`든 프로젝트 스킬이든 같아야 한다.

사람은 "bake 아키텍처를 고려하여 시스템적 모듈과 기능을 설계"하라고 했다. 그래서 pane만 고치는 땜질이 아니라, 문서 목록을 한 곳에서 계산하고 CLI와 pane이 같이 쓰는 구조를 바란다. 사람은 제안한 모듈 다섯 개를 보고 "Spec 작성 시작"으로 방향을 승인했다.

사람은 task 파일을 열었더니 Finder가 열린다며 "파일의 기본 앱으로 열리는 게 아니라? reveal과의 차이도 없다"고 했다. 파일은 기본 앱으로 열리고, `Open`과 `Reveal`이 다른 일을 해야 한다.

[가정] 같은 작업을 다른 worktree나 다른 세션에서 이어 가도 pane이 실제로 있는 파일을 가리켜야 한다. 사람이 직접 말하지 않았지만, 경로가 틀리면 문서를 모은 의미가 없다.

## 3. Non-goals

- 팀 스킬과 팀 저장소의 파일은 고치지 않는다(main:D2). 팀 스킬이 `bake spec new`를 부르게 만들지 않는다.
- factory floor에는 문서 목록을 넣지 않는다(main:D54의 floor 규칙 그대로).
- 브랜치와 PR 자료의 표시와 동작(복사, `Link`)은 바꾸지 않는다. 묶음 안 위치만 옮긴다.
- mod가 폴더를 나열하거나 문서 내용을 읽게 하지 않는다. spec.md 제목 읽기(main:D54)만 그대로 둔다.
- 휴대폰 화면에서 파일을 여는 동작은 더하지 않는다(main:D110).
- `stage_map` 정규식에서 문서 위치를 거꾸로 뽑아내지 않는다. 위치는 adapter `layout`에만 둔다(main:D86).
- 특정 프로젝트의 adapter 값을 이 저장소에 적지 않는다(main:D14).

## 4. Design

변경은 다섯 모듈이다. SPEC §5에는 새 결정(번호 114) 하나로 적고, main:D53, main:D68과 파일 열기 결정(SPEC 결정 112, D6이 대체)의 해당 문장을 고친다.

**모듈1 문서 목록 `lib/docs.ts`(새 파일, 순수).** 한 작업의 workflow 문서를 계산한다.

- `workflowDocs(view: TaskView, layout: ResolvedLayout, roots: DocRoots): DocEntry[]`
- `DocEntry { group: 'task' | 'spec' | 'project' | 'delivery'; role: string; label: string; path: string; kind: 'file' | 'dir' | 'copy' | 'url'; source: 'record' | 'layout' | 'artifact' | 'named'; done?: boolean }`
- `DocRoots { taskDir: string; specStatus: string; repo: string | null; taskFileNames?: string[] }`

출처는 넷이다. (1) 기록의 spec id와 `specLocation`으로 spec 파일, tasks 폴더, research 폴더를 계산하고, `specStatus` 아래 brief와 breakdown을 더한다. (2) `artifact` 줄의 `specPath`, `tasksDir`. (3) `task-files` 줄의 끝낸 이름(과 CLI가 넘긴 폴더 목록)으로 개별 task 파일. (4) adapter `layout.named`를 project 묶음으로, 묶인 spec이 없어도 넣는다. 브랜치와 PR은 delivery 묶음이다. 경로가 같은 항목은 하나로 합친다. 지금의 `paneResources`(lib/render.ts:311-322@9464cde)는 `workflowDocs` 결과를 `PaneResource`로 옮기는 얇은 함수가 되고, `resourceChip`(lib/render.ts:348-357@9464cde)은 `DocEntry.kind`로 배지를 고른다.

**모듈2 저장소 루트 한 규칙.** `bake spec new`(lib/node/commands/f0.ts:232@9464cde)와 `bake task files`(lib/node/commands/task.ts:139@9464cde)가 쓰는 `spec` 줄에 `repo`(명령을 부른 worktree의 toplevel)를 더한다. `foldRecord`(lib/taskrecord.ts:44-110@9464cde)는 이를 `view.repo`로 읽는다. 새 순수 함수 `pickRepo(candidates: (string | null)[]): string | null`(lib/speclayout.ts)이 앞에서부터 처음 값을 고른다. 후보 순서는 `view.repo`, 세션 cwd의 toplevel, main checkout이다. 호출하는 쪽이 없는 경로를 후보에서 뺀다. mod의 `locate`(mod/register.ts:235-239@9464cde)와 CLI의 spec 경로 계산이 이 함수를 같이 쓴다.

**모듈3 layout 점검.** `bake doctor`(lib/node/commands/f0.ts:452-486@9464cde)는 프로젝트 스킬 adapter에 `layout`과 `artifacts`가 모두 없으면 경고 한 줄을 낸다. `bake adapter infer`(lib/node/commands/f2.ts:279-290@9464cde)는 그런 adapter에서 파일을 덮지 않고 layout 초안만 보인다. 사람이 `bake adapter approve --layout`을 실행해야 adapter에 `layout`만 더해진다. 값은 `$BAKE_HOME/adapters/<project>.json`에만 쓴다.

**모듈4 `bake task docs <task-id>`.** 같은 `workflowDocs`를 묶음 순서대로 터미널에 찍는다. `--json`이면 `DocEntry[]`를 그대로 낸다. CLI는 읽기 제한이 없으므로 tasks 폴더를 나열해 `taskFileNames`로 넘긴다.

**모듈5 pane `Files`.** 목록을 Task, Spec, Project, Delivery 묶음 머리 아래에 그린다. 파일 항목은 `Open`(기본 앱)과 `Reveal`(Finder에서 고르기), 폴더 항목은 `Show in Finder` 하나만 둔다(`openResource`, `resourceTree`, mod/register.ts:616-691@9464cde). mod는 폴더를 나열하지 않는다. 항목마다 있는지는 stat으로만 보고, 작업 기록의 mtime이 바뀌었을 때와 `/bake-pane` 때만 본다.

### I1. 문서 목록은 한 순수 함수에서만 나온다
- by: 사람 (brief "제안한 설계" 모듈1, 모듈4)
- area: global
- basis: X1, X3

pane의 `Files`, 원격 칩, `bake task docs`는 모두 `workflowDocs` 결과로 그린다. `lib/docs.ts`는 node 내장 모듈을 쓰지 않고 파일을 읽지 않는다. 같은 입력이면 같은 목록이다. 다른 곳에서 문서 경로를 따로 계산하지 않는다.

### I2. mod의 읽기 제한은 넓어지지 않는다
- by: 사람 (brief "제안한 설계" 모듈5)
- area: pane
- basis: X8, main:D16, main:D53, main:D54

mod는 작업 기록과 spec.md(main:D54)만 읽는다. 폴더를 나열하지 않는다. 항목이 있는지 보는 stat은 작업 기록의 mtime이 바뀐 자기 세션 이벤트와 `/bake-pane` 때만 한다. 타이머는 없다. 이 블록이 main:D53의 "mod는 작업 기록만 읽는다"를 stat 허용으로 바꾼다.

### I3. CLI와 mod는 같은 규칙으로 저장소 루트를 고른다
- by: 사람 (brief "제안한 설계" 모듈2)
- area: global
- basis: X9, X10, X11

spec 경로를 계산하는 모든 곳은 `pickRepo`에 `view.repo`, 세션 cwd의 toplevel, main checkout 순서로 후보를 넘긴다. CLI와 mod가 같은 작업에서 다른 spec 경로를 내지 않는다.

### I4. core는 프로젝트의 문서 이름을 모른다
- by: 사람 (brief "읽은 규칙")
- area: global
- basis: main:D14, main:D43

`lib/docs.ts`가 아는 이름은 bake 기본 이름(`spec.md`, `brief.md`, `breakdown.md`, `tasks/`, `research/`)뿐이다. 프로젝트의 문서 위치와 별칭은 adapter `layout`에서만 온다. core 파일에 프로젝트 이름, 팀 스킬 이름, 프로젝트 경로를 쓰지 않는다.

### I5. 한 경로는 목록에 한 번만 나온다
- by: 가정 (여러 출처가 같은 파일을 가리킬 때 하나로 합친다)
- area: docs
- basis: X1, X3, X6

출처 넷이 같은 경로를 내면 항목 하나로 합친다. 끝 `/`와 `.` 마디를 정리한 뒤 비교한다. 남는 항목의 `source`는 출처 순서(record, artifact, layout, named)에서 앞선 것이다.

### I6. 휴대폰 화면은 여는 동작을 그리지 않는다
- by: 가정 (brief 가정: main:D110 그대로)
- area: pane
- basis: X15, main:D110

`mobile` 화면에는 `Open`, `Reveal`, `Show in Finder`를 그리지 않고, 휴대폰에서 온 누름은 실행하지 않는다. 복사는 지금처럼 된다.

### I7. 문서 목록 계산이 실패해도 pane과 작업은 멈추지 않는다
- by: 가정 (CLAUDE.md의 mod·hook 실패 규칙)
- area: pane
- basis: X8

`workflowDocs` 호출이나 stat이 예외를 내면 mod는 직전 목록을 그대로 그린다. 직전 목록이 없으면 `Task record`만 그린다. 오류 때문에 hook이나 세션을 막지 않는다.

## 5. Decisions

### D1. 문서 목록을 lib/docs.ts 한 모듈에서 계산한다
- by: 사람 (brief "제안한 설계" 모듈1, "Spec 작성 시작" 승인)
- status: decided
- area: docs, pane, cli
- basis: X1, X3, I1, I4

`workflowDocs`가 기록, layout, `artifact` 줄, `layout.named`를 받아 `DocEntry` 목록을 낸다. `paneResources`는 이 목록을 `PaneResource`로 옮기기만 한다. 출처마다 따로 고치면 pane과 CLI가 다시 어긋나고, 순수 함수라야 node 테스트로 모든 조합을 확인할 수 있다.

### D2. 출처 넷을 경로 기준으로 합친다
- by: 사람 (brief "제안한 설계" 모듈1); 가정 (같은 역할에 경로가 다르면 둘 다 보인다)
- status: proposed
- area: docs
- basis: X2, X3, X5, X6, X7, I5
- depends: D1

출처 (1) 기록의 spec id와 layout, (2) `artifact` 줄, (3) `task-files` 줄, (4) `layout.named`를 이 순서로 모은다. spec id가 없어도 `artifact` 줄의 `specPath`, `tasksDir`이 있으면 Spec과 Tasks가 나온다. 이것이 프로젝트 스킬 작업에 문서가 안 나오던 첫 원인을 푼다. 같은 역할인데 경로가 다르면(예: layout 계산값과 실제로 쓴 파일이 다름) 둘 다 보이고, `artifact` 쪽 라벨에 파일 이름을 붙인다. 어느 쪽이 맞는지 bake가 고르면 틀린 쪽을 숨길 수 있기 때문이다.

### D3. spec 줄에 repo를 더하고 pickRepo로 저장소 루트를 고른다
- by: 사람 (brief "제안한 설계" 모듈2); 가정 (옛 기록은 세션 cwd toplevel, main checkout 순서, brief 가정)
- status: proposed
- area: docs, cli, pane
- basis: X9, X10, X11, X12, I3

`spec` 줄에 그 spec을 만든 worktree 루트를 남기면, 어느 세션이 이어 가도 spec 파일이 있는 곳을 안다. `repo`가 없는 옛 기록이나 그 경로가 사라진 경우는 세션 cwd의 toplevel, main checkout 순서로 내려간다. `foldRecord`는 모르는 필드를 무시하므로 옛 bake도 새 줄을 읽는다.

### D4. 목록을 Task, Spec, Project, Delivery 네 묶음으로 나눈다
- by: 사람 (brief "제안한 설계" 모듈1, 모듈5)
- status: decided
- area: docs, pane
- basis: I1

Task 묶음은 작업 기록 폴더와 개별 task 파일, Spec 묶음은 spec 파일, brief, breakdown, tasks 폴더, research 폴더다. Project 묶음은 `layout.named` 문서, Delivery 묶음은 브랜치와 PR이다. 비어 있는 묶음은 머리도 그리지 않는다. 문서가 늘어도 사람이 어느 단계의 문서인지 한눈에 찾게 하려는 것이다.

### D5. 개별 task 파일은 pane에서 기록의 이름만, CLI에서 폴더 목록까지 보인다
- by: 가정 (pane은 폴더를 나열하지 않으므로 기록에 있는 이름만 안다)
- status: proposed
- area: docs, pane, cli
- basis: X5, I2, D1

`task-files` 줄의 `done` 이름은 tasks 폴더 아래 파일 항목이 되고 완료 표시를 단다. 아직 끝내지 않은 파일 이름은 기록에 없어서 pane에는 `n of total` 개수만 보인다. `bake task docs`는 읽기 제한이 없으므로 폴더를 나열한 이름을 `taskFileNames`로 넘겨 모든 파일을 보인다. pane에서 나머지 파일은 tasks 폴더의 `Show in Finder`로 찾는다.

### D6. 파일은 Open과 Reveal, 폴더는 Show in Finder 하나
- by: 사람 (brief "사람이 한 말" 세 번째, "제안한 설계" 발견6 반영)
- status: decided
- area: pane
- basis: X13, X14, X15, I6
- replaces: main:D112

`kind: file` 항목은 `Open`(`open <경로>`, 기본 앱)과 `Reveal`(`open -R <경로>`)을 둔다. `kind: dir` 항목은 `Show in Finder`(`open <경로>`) 하나만 둔다. 폴더에서 두 버튼은 거의 같은 일을 해서 사람이 차이를 못 느꼈다. 알림 글은 `Opened <label>`, `Revealed <label>`, `Showed <label> in Finder`, 실패는 지금처럼 `Could not open <label> (<오류 첫 줄>)`이다. 원격 칩의 hover 동작과 터미널 버튼도 같은 규칙을 따른다.

### D7. 항목이 있는지는 기록이 바뀔 때만 stat으로 본다
- by: 사람 (brief "제안한 설계" 모듈5; spec gate 2026-11-24 O2 답 "흐리게 표시")
- status: decided
- area: pane
- basis: I2, X8
- depends: D1

mod는 작업 기록의 mtime이 바뀐 이벤트와 `/bake-pane` 때 목록의 경로마다 stat한다. 결과는 다음 stat까지 그대로 쓴다. 아직 만들지 않은 brief나 research 폴더를 사람이 눌러 `Could not open`을 보는 일을 줄인다. 없는 항목은 흐린 글에 `not yet`을 붙여 그리고 여는 버튼을 뺀다. 복사 버튼은 남긴다.

### D8. doctor가 layout 없는 프로젝트 스킬 adapter를 알린다
- by: 사람 (brief "제안한 설계" 모듈3)
- status: decided
- area: cli
- basis: X4, X18

adapter에 `skill`이 있고 `layout`과 `artifacts`가 모두 없으면 `bake doctor`가 adapter 알림 줄에 경고 한 줄을 더한다. 경고는 pane에 spec 문서가 나오지 않는다는 결과와 `bake adapter infer`를 돌리라는 안내를 담는다. 사람이 원인을 모른 채 pane만 보고 있지 않게 하려는 것이다.

### D9. infer는 기존 adapter에 layout 초안만 보이고, 쓰기는 approve가 한다
- by: 사람 (brief "제안한 설계" 모듈3; spec gate 2026-11-24 O3 답 "초안만, 승인은 따로")
- status: decided
- area: cli
- basis: X16, X17, X19, main:D10

adapter가 이미 있고 `layout`이 없으면 `bake adapter infer`는 파일을 덮지 않는다. 같은 `inferLayout`으로 만든 layout 초안과 `notes`를 찍고, 쓰려면 `bake adapter approve --layout`을 실행하라고 안내한다. `approve --layout`은 다시 추정한 `layout`만 더하고 다른 필드는 그대로 둔다. 추정하지 못하면 아무것도 쓰지 않는다. 지금 `--force`는 `skill`과 `stage_map`을 지우고, adapter를 바꾸는 일은 사람이 실행한 명령만 한다(main:D10).

### D10. bake task docs가 같은 목록을 터미널에 찍는다
- by: 사람 (brief "제안한 설계" 모듈4)
- status: decided
- area: cli
- basis: I1, D1, D5

`bake task docs <task-id>`는 묶음 머리 아래 한 줄에 하나씩 `<label>  <경로>`를 찍고, 경로의 HOME은 `~`로 줄인다. `--json`이면 `DocEntry[]`를 그대로 낸다. 없는 경로에는 `(missing)`을 붙인다. 작업 기록이 없으면 오류로 끝나고 아무것도 쓰지 않는다. 스킬과 사람이 pane 없이도 같은 문서를 찾게 한다.

### D11. 원격 칩에서 task 파일은 개수 칩 하나로 줄인다
- by: 사람 (spec gate 2026-11-24 O1 답 "개수 칩 하나")
- status: decided
- area: pane
- basis: D4, D5, X15

원격 화면(Desktop, VS Code, 휴대폰)은 Task 묶음의 개별 task 파일을 `Task files · n of total` 칩 하나로 그린다. 그 칩은 tasks 폴더 항목처럼 동작한다. 나머지 항목은 하나에 칩 하나다. 접기는 누름 상태를 pane이 들고 있어야 하고, 칩 수는 task 파일에서만 크게 늘어나기 때문이다. 터미널은 개별 파일을 모두 그린다.

### D12. floor, 브랜치와 PR, 휴대폰 규칙은 그대로 둔다
- by: 가정 (brief 가정: floor 목록 없음, 브랜치·PR 동작 그대로, 휴대폰은 여는 동작 없음)
- status: proposed
- area: pane
- basis: main:D53, main:D54, main:D110, I6

factory floor에는 문서 목록을 넣지 않는다. 브랜치는 복사, PR은 `Link`로 지금처럼 동작하고 Delivery 묶음으로 자리만 옮긴다. 휴대폰 화면 규칙은 I6을 따른다.

### D13. SPEC에는 새 결정 하나로 적는다
- by: 가정 (brief 가정: 새 번호 하나에 SPEC 결정 53, 68, 112의 갱신을 묶는다)
- status: proposed
- area: global
- basis: main:D53, main:D68, D6, D14

SPEC §5에 번호 114인 결정 하나를 더하고, main:D53(목록 출처와 stat 허용), main:D68(`artifact` 줄을 pane도 읽음)의 문장을 그 결정을 가리키게 고친다. D6이 대체하는 파일 열기 결정(SPEC 결정 112)의 문장도 D6의 파일과 폴더 동작으로 바꾸고, SPEC 결정 54(2)의 이름 누름 문장을 D14의 규칙으로 바꾼다. §4.9 adapter 필드 표는 바꾸지 않는다(새 adapter 필드 없음). 모두 한 spec에서 나온 pane 문서 변경이라 결정 하나로 묶는다.

### D14. 문서 목록은 보기만 해도 무엇이고 무엇을 할 수 있는지 알게 그린다
- by: 사람 (spec gate 2026-11-24 승인 메시지 "mod에서 표현되는 ux와 design은 사용자가 인지하기에 분명하며 직관적인 인터페이스와 ui적인 디테일을 개선해서 표현하도록 해"); 가정 (아래 세부 규칙)
- status: proposed
- area: pane, docs
- basis: D4, D6, D7, D11, I6, main:D54

사람이 칩을 누르기 전에 그것이 어떤 문서이고 누르면 무슨 일이 일어나는지 알 수 있어야 한다. 규칙은 다섯 가지다. (1) **묶음 머리**: `Task`, `Spec`, `Project`, `Delivery` 순서로 그리고, 머리 옆에 흐린 글로 항목 수를 붙인다. (2) **항목 한 줄의 구성**: 종류 배지(`MD`, `DIR`, `GIT`, `PR`), 사람이 읽는 이름(`Spec`, `Brief`, `Breakdown`, `Research`, `Task files · 3 of 5`, `layout.named` 별칭), 흐린 보조 글(파일 이름이나 폴더 이름, 절대 경로는 쓰지 않음) 순서다. (3) **누름의 뜻**: 칩 이름을 누르면 그 항목의 주 동작이 일어난다. 파일은 `Open`, 폴더는 `Show in Finder`, 브랜치는 복사, PR은 링크다. 보조 동작(`Reveal`, 복사)은 hover 때 아이콘만이 아니라 글자 라벨이 있는 버튼으로 보인다. 휴대폰은 여는 동작이 없으므로 이름 누름이 복사다(I6). SPEC 결정 54(2)의 "이름 누름은 복사"를 이 규칙으로 바꾼다. (4) **상태 표시**: 끝낸 task 파일은 초록 `✓`, 아직 없는 항목은 흐린 글과 `not yet`(D7), 지금 단계가 쓰는 문서(spec·spec-review 단계의 Spec, slice·implement 단계의 Tasks와 Task files)는 이름을 굵게 하고 앞에 `●`를 붙여 지금 볼 문서를 가리킨다. 단계 그래프 SVG는 이미지로 그려지므로 자체 `prefers-color-scheme` 스타일로 글자색을 정한다. (5) **알림 글**: 동작마다 `<동사> <이름>` 한 줄(D6)이고, 복사 알림은 SPEC 결정 54(1) 그대로다. 터미널 pane도 같은 묶음 머리, 이름, 상태 표시를 쓰고, 동작은 `[Open]` `[Reveal]` `[Show in Finder]`처럼 글자 버튼으로 그린다.

## 6. Failure and boundary behavior

### F1. spec 줄에 repo가 없는 옛 기록
- basis: D3, X11

`view.repo`가 null이면 `pickRepo`는 세션 cwd의 toplevel, 그다음 main checkout을 고른다. 지금 동작과 같거나 낫다. 기록을 고쳐 쓰지 않는다.

### F2. 기록의 repo worktree가 지워졌다
- basis: D3, D7, I2

mod와 CLI는 `view.repo`를 stat해 없으면 후보에서 뺀다. 브랜치가 병합된 뒤라면 main checkout에서 spec 파일을 찾는다. 병합 전에 worktree를 지웠다면 spec 항목은 없는 경로로 남고, 없는 항목 규칙(D7)대로 흐리게 그린다.

### F3. 프로젝트 스킬 adapter에 layout과 artifacts가 모두 없다
- basis: D2, D8, X4

spec 문서 출처가 없으므로 목록은 Task record, Project(없음), Delivery만이다. bake는 `stage_map` 정규식에서 위치를 짐작하지 않는다. `bake doctor`가 경고하고 `bake adapter infer`를 안내한다.

### F4. layout으로 계산한 spec 경로와 artifact 줄의 경로가 다르다
- basis: D2, I5

두 항목을 모두 보인다. `artifact` 쪽 라벨에는 파일 이름을 붙여 구분한다. 같으면 하나로 합친다.

### F5. specLocation이 경로를 내지 못한다
- basis: D1, D3

layout이 저장소 상대 경로인데 고를 저장소 루트가 없으면 `specLocation`은 null이다. Spec 묶음에서 저장소 쪽 항목(spec, tasks, research)을 빼고 `$BAKE_HOME`의 brief와 breakdown만 보인다.

### F6. 목록의 경로가 아직 없다
- basis: D7

stat 결과가 없음이면 흐린 글에 `not yet`을 붙이고 여는 버튼을 그리지 않는다. 다음 기록 변경이나 `/bake-pane` 때 다시 본다. stat이 예외를 내면 있다고 보고 지금처럼 그린다.

### F7. open이 실패한다
- basis: D6

종료 코드가 0이 아니거나 예외가 나면 `Could not open <label> (<오류 첫 줄>)` 알림 한 줄을 띄운다. pane 상태는 바꾸지 않는다.

### F8. 휴대폰에서 누른다
- basis: D6, I6

여는 버튼이 없고, 다른 경로로 온 누름도 실행하지 않는다. 복사는 된다.

### F9. task-files done 이름에 경로 구분자가 있다
- basis: D5, X5

`workflowDocs`는 `/`나 `\`가 든 이름을 버린다. `bake task files`가 이미 그런 이름을 막지만, 손으로 고친 기록에서 tasks 폴더 밖 경로가 생기지 않게 한다.

### F10. bake task docs의 작업이 없다
- basis: D10

`<task-id>`의 작업 기록이 없으면 `bake task docs: no task <task-id>`로 끝나고 종료 코드는 1이다. 아무것도 쓰지 않는다.

### F11. infer가 layout을 추정하지 못한다
- basis: D9, X16

후보가 없거나 동률이면 `notes`만 찍고 adapter를 바꾸지 않는다. `approve --layout`도 같은 이유를 찍고 종료 코드 1로 끝난다. doctor 경고는 남는다.

### F12. layout.named 경로가 저장소 밖이다
- basis: D2, X6

`validateLayout`이 절대 경로와 `..`을 막으므로 그런 adapter는 실리지 않는다. `workflowDocs`는 저장소 루트가 없으면 named 항목을 뺀다.

## 7. What could be wrong

### R1. 팀 스킬 문서 이름이 날짜로 시작하지 않으면 infer가 layout을 못 만든다
- basis: X16, D9, main:D14

`inferLayout`은 날짜로 시작하는 파일이나 폴더만 spec 후보로 본다. 그 팀 adapter의 문서 이름 규칙을 이 spec에서는 확인하지 않았다(main:D14 때문에 값을 적지 않는다). 날짜가 아니면 infer는 초안을 내지 못하고, 사람이 `layout`을 직접 적어야 한다. 이 경우 doctor 경고가 "infer를 돌려라"만 말하면 막다른 길이 된다.

### R2. 세션 cwd의 toplevel이 사람이 일하는 worktree가 아닐 수 있다
- basis: D3, X10

mod의 `$.session.cwd()`가 세션 시작 폴더를 주는지, Bash에서 `cd`한 뒤의 폴더를 주는지 확인하지 않았다. 세션 중에 worktree를 만들어 옮겨 가면 옛 기록(`repo` 없음)은 틀린 루트를 고를 수 있다. 새 기록은 `repo`가 있어 영향이 없다.

### R3. 폴더에 open과 open -R이 하는 일을 실제로 돌려 보지 않았다
- basis: X14, D6

`open <폴더>`는 Finder에서 그 폴더를 열고 `open -R <폴더>`는 부모 폴더에서 고른다고 보았다. 사람의 관찰(brief 발견6)과 맞지만 이 spec을 쓰며 Mac에서 돌려 보지는 않았다. `workflowDocs`는 `kind`를 역할로 정한다(작업 기록, tasks, research는 폴더, 나머지는 파일). `layout.named`에 사람이 폴더를 적으면 그 항목은 파일로 잘못 분류되어 `Open`이 Finder를 연다.

### R4. stat 개수가 늘어 원격 화면 반응이 느려질 수 있다
- basis: D7, I2

`layout.named`가 많은 adapter는 기록이 바뀔 때마다 stat이 그만큼 는다. `$.fs.stat`의 원격 비용을 재지 않았다. 느리면 named 항목은 stat하지 않는 쪽으로 줄여야 한다.

### R5. 칩 하나로 줄인 task 파일 목록이 휴대폰에서 충분한지 모른다
- basis: D11, X15

휴대폰 화면 폭에서 묶음 머리와 칩이 얼마나 길어지는지 재지 않았다. 휴대폰은 여는 동작도 없으므로 task 파일을 찾으려면 Mac으로 가야 한다.

## 8. Acceptance criteria

### A1. workflowDocs가 출처 넷을 묶음별로 합친다
- covers: D1, D2, D4, I1, I5, F4, F12
- check: test/workflow-docs.spec.ts
- evidence: test/workflow-docs.spec.ts "A1: all four sources together come out by group, and a named path equal to the spec is listed once", "A1/F4/I5: an artifact path equal to the layout path is one entry; a different one shows with its file name", "F5/F12: without a repo root, repo-side spec entries and named entries are left out", "I1: lib/docs.ts imports no node built-in module" (npm run check: ℹ pass 555, fail 0)

spec id, `artifact` 줄, `task-files` 줄, `layout.named`를 조합한 기록마다 묶음과 순서가 기대값과 같다. 같은 경로는 한 번만 나온다. layout 경로와 `artifact` 경로가 다르면 둘 다 나오고 `artifact` 쪽 라벨에 파일 이름이 붙는다. 저장소 루트가 없으면 named 항목이 빠진다. `lib/docs.ts`는 node 내장 모듈을 import하지 않는다.

### A2. spec id 없이 artifact 줄만 있는 작업에도 Spec과 Tasks가 나온다
- covers: D2, F3, F5
- check: test/workflow-docs.spec.ts, test/render.spec.ts
- evidence: test/render.spec.ts "A2: artifact lines without a spec id give Spec and Tasks; neither gives Task record and Delivery only", "A2: with no repository the layout gives no place, so the Spec group has only the brief and breakdown"; test/workflow-docs.spec.ts "F5/D2: artifact paths are relative to the repository; without a repository root they are left out"

`spec` 줄 없이 `artifact` 줄만 있는 기록의 `paneResources`에 Spec과 Tasks가 있다. `artifact` 줄도 layout도 없으면 Task record와 Delivery만 있다. `specLocation`이 null이면 brief와 breakdown만 Spec 묶음에 있다.

### A3. spec 줄의 repo와 pickRepo 순서
- covers: D3, I3, F1
- check: test/speclayout.spec.ts, test/taskrecord.spec.ts, test/task-command.spec.ts
- evidence: test/speclayout.spec.ts "A3: pickRepo picks the first candidate: view.repo, then the session toplevel, then the main checkout"; test/taskrecord.spec.ts "A3: foldRecord reads repo from the spec line into view.repo; an old spec line leaves it null"; test/task-command.spec.ts "spec new --task: appends a spec line ..." (repo 확인 추가), "task files --spec: the spec line it adds carries the calling toplevel as repo (A3)", "task files: an old spec line without repo uses the calling toplevel and is left as it is (A3, F1)"

`pickRepo`가 `view.repo`, 세션 toplevel, main checkout 순서로 처음 값을 고른다. `foldRecord`가 `spec` 줄의 `repo`를 `view.repo`로 읽고, 없으면 null이다. worktree에서 부른 `bake spec new --task`와 `bake task files`가 그 worktree toplevel을 `repo`로 쓴다.

### A4. worktree에서 만든 spec의 pane 경로가 그 worktree를 가리킨다
- covers: D3, I3, F2
- check: mod/tests/pane.test.ts
- evidence: mod/tests/pane.test.ts "A4 a record made in a worktree points the Spec at that worktree; once it is gone, at the main checkout", "A4 a record without repo takes the session cwd toplevel before the main checkout"

`repo`가 worktree인 기록에서 pane의 Spec 경로가 worktree 아래다. 그 worktree가 없으면 main checkout 아래 경로로 바뀐다.

### A5. 파일은 Open과 Reveal, 폴더는 Show in Finder
- covers: D6, F7
- check: test/render.spec.ts, mod/tests/task.test.ts
- evidence: mod/tests/task.test.ts "spec 2026-11-24-pane-workflow-docs A5 A6 A17: Open, Reveal and Show in Finder; the name press is the primary action; a phone copies"; test/render.spec.ts "D6/D14: a file opens and reveals, a folder shows in Finder; the name press is the first action"

파일 항목에는 `open-<i>`, `reveal-<i>`가, 폴더 항목에는 Finder 버튼 하나만 있다. 각 버튼이 `open <경로>`, `open -R <경로>`, `open <폴더>`를 실행하고 알림 글이 D6과 같다. 실패하면 `Could not open` 알림이 뜬다.

### A6. 휴대폰 화면에는 여는 동작이 없다
- covers: I6, F8, D12
- check: mod/tests/task.test.ts
- evidence: mod/tests/task.test.ts "spec 2026-11-24-pane-workflow-docs A5 A6 A17: ..." (mobile 부분: 여는 버튼 없음, run 호출 0, 복사됨); test/render.spec.ts "I6: a phone has no open, reveal or Finder action; the name press copies"

`mobile` 화면의 `Files`에 여는 버튼이 없고, `mobile`에서 온 누름은 `$.process.run`을 부르지 않는다. 복사 버튼은 있다.

### A7. mod는 폴더를 나열하지 않고 정해진 때만 stat한다
- covers: I2, D7, I7
- check: mod/tests/pane.test.ts
- evidence: mod/tests/pane.test.ts "A7 the pane lists no folder and stats the list only when the record moved or on /bake-pane; no timer", "I7 a stat that fails for every path does not stop the pane, the tool call or the turn"

pane을 그리는 동안 `$.fs.list` 같은 폴더 나열 호출이 없다. 목록 경로의 stat은 작업 기록 mtime이 바뀐 이벤트와 `/bake-pane` 때만 일어나고, 같은 mtime의 이벤트에서는 없다. stat이나 목록 계산이 예외를 내도 pane이 직전 목록을 그린다.

### A8. 없는 경로는 흐리게, 여는 버튼 없이 그린다
- covers: D7, F6
- check: test/render.spec.ts, mod/tests/pane.test.ts
- evidence: mod/tests/pane.test.ts "A8 a path the stat did not find is dim with not yet and only a copy; a stat error draws as there"; test/render.spec.ts "A17: ✓ on finished task files, not yet on a missing item without open actions, ● and bold on the stage documents"

stat이 없음이라고 한 항목은 `not yet`이 붙은 흐린 글이고 여는 버튼이 없으며 복사 버튼은 있다. stat이 예외를 낸 항목은 있는 항목처럼 그린다.

### A9. doctor가 layout 없는 프로젝트 스킬 adapter를 경고한다
- covers: D8, F3
- check: test/doctor.spec.ts
- evidence: test/doctor.spec.ts "A9: doctor warns once when a skill adapter has no layout and no artifacts", "A9: no layout warning with layout, with artifacts, without a skill, or without an adapter", "A9: bake doctor prints the layout warning for the selected skill adapter only when it lacks layout and artifacts"

`skill`이 있고 `layout`과 `artifacts`가 없는 adapter에서 `doctorText`에 경고 한 줄이 있다. `layout`이나 `artifacts`가 있거나 `skill`이 없으면 그 줄이 없다.

### A10. infer는 기존 adapter를 덮지 않고, approve --layout은 layout만 더한다
- covers: D9, F11
- check: test/adapter-layout.spec.ts
- evidence: test/adapter-layout.spec.ts "A10/D9: infer on an existing adapter without layout prints the draft, notes and approve hint; the file stays", "A10/D9: approve --layout adds only layout; skill, stage_map and every other field stay the same", "A10/F11: infer and approve --layout leave the file as it is when the layout cannot be inferred"

프로젝트 스킬 adapter가 있을 때 `bake adapter infer`가 파일을 바꾸지 않고 layout 초안과 안내를 찍는다. `approve --layout` 뒤 adapter는 `layout`만 더해졌고 `skill`, `stage_map` 등 다른 필드가 같다. 추정 실패면 파일이 그대로이고 종료 코드가 1이다.

### A11. bake task docs가 같은 목록을 찍는다
- covers: D10, D5, F9, F10
- check: test/task-command.spec.ts
- evidence: test/task-command.spec.ts "task docs: lines follow workflowDocs order, list every tasks-folder file, shorten HOME, mark missing (A11, D10, D5)", "task docs: an unknown task exits 1 with "no task <id>" and writes nothing (F10, A11)"; pane 쪽 이름 규칙은 test/workflow-docs.spec.ts "A1/D5: task-files done names become files under the tasks folder; CLI names add the rest", "F9: task-files names holding a path separator are dropped"

`bake task docs <id>`의 줄이 같은 기록의 `workflowDocs` 결과와 같은 순서이고, tasks 폴더의 모든 task 파일이 나온다. `--json` 출력이 `DocEntry[]`다. pane 쪽 목록에는 끝낸 이름만 파일로 나오고 구분자가 든 이름은 빠진다. 없는 작업이면 종료 코드 1이고 아무 파일도 쓰지 않는다.

### A12. 원격 칩은 task 파일을 개수 칩 하나로 그린다
- covers: D11, D4
- check: test/render.spec.ts, mod/tests/pane.test.ts
- evidence: test/render.spec.ts "A12/D11: remote draws the task files as one count chip that acts as the tasks folder; the terminal lists each file", "A12/D4: an empty group has no header"; mod/tests/pane.test.ts "A12 a remote pane folds task files into one count chip; the terminal draws each file"

원격 화면의 Task 묶음에 `Task files · n of total` 칩이 하나 있고, 터미널에는 개별 파일이 모두 있다. 비어 있는 묶음은 머리가 없다.

### A13. floor와 브랜치, PR 동작이 그대로다
- covers: D12
- check: test/render.spec.ts, mod/tests/task.test.ts
- evidence: test/render.spec.ts "A13/D12: the floor output has no document list"; mod/tests/task.test.ts의 floor 테스트(A26, A-7 (A117), D109)와 브랜치 복사, PR Link 테스트(A49, A-2/A-4 (D54))가 통과한다(npm run check: 44 pass, 0 fail). 단 D54 테스트는 자료 번호만 고쳤다(발견3)

기존 floor 테스트와 브랜치 복사, PR `Link` 테스트가 고치지 않은 채 통과한다. floor 출력에 문서 목록이 없다.

### A14. core에 프로젝트 이름과 경로가 없다
- covers: I4
- check: 수동: `npm run check`의 core 검사(check-core)가 `lib/docs.ts`를 포함해 통과하는지 본다
- evidence: 수동이지만 직접 돌렸다: `npm run check` → `check-core: ok (10 names checked in skills, agents, hooks, lib, mod, bin, evals)`, `lib/docs.ts`가 포함된 lib 검사

`lib/docs.ts`와 고친 core 파일에 프로젝트 이름, 팀 스킬 이름, 프로젝트 경로가 없다.

### A15. SPEC에 새 결정이 들어가고 기존 완료 조건이 깨지지 않는다
- covers: D13
- check: 수동: docs/SPEC.md §5에 번호 114 결정이 있고 결정 53, 68, 112의 문장이 그것을 가리키는지 읽고, `npm run check`를 돌린다
- evidence: 수동이지만 직접 확인했다: docs/SPEC.md §5에 D116 행이 있고 D53, D54(2), D68, D112 행이 D116를 가리킨다. §4.9 표는 바뀌지 않았다(SPEC diff는 이 다섯 행뿐). `npm run check` exit 0(ℹ pass 555, fail 0 / 44 pass, 0 fail)

SPEC 완료 조건 1–20의 테스트가 모두 통과한다. §4.9 adapter 필드 표가 바뀌지 않았다.

### A16. 실제 pane에서 문서를 열어 본다
- covers: D1, D6, D3
- check: 수동: scratch 저장소의 worktree에서 `bin/bake dev`로 세션을 열고 spec을 만든 뒤, Desktop과 터미널 pane에서 Spec의 Open과 tasks 폴더의 Show in Finder를 누른다
- evidence: 수동: scratch 저장소의 worktree에서 `bin/bake dev`로 세션을 열고 `bake spec new --task`로 spec을 만든다. Desktop과 터미널 pane에서 Spec의 Open(기본 앱으로 열림)과 tasks 폴더의 Show in Finder(Finder에서 그 폴더)를 누르고, pane 경로가 worktree 아래인지 본다. 결과는 docs/acceptance.md에 남긴다. 아직 하지 않았다

Spec 파일이 Mac 기본 앱으로 열리고, Show in Finder가 Finder에서 tasks 폴더를 연다. pane 경로가 worktree 아래다. 결과를 docs/acceptance.md에 남긴다.

### A17. 문서 목록의 이름, 누름, 상태가 D14와 같다
- covers: D14
- check: test/render.spec.ts, mod/tests/task.test.ts
- evidence: mod/tests/task.test.ts "spec 2026-11-24-pane-workflow-docs A5 A6 A17: Open, Reveal and Show in Finder; the name press is the primary action; a phone copies"; test/render.spec.ts "A17: groups in Task, Spec, Project, Delivery order with counts; each item has badge, name and a meta without a path", "A17: ✓ on finished task files, not yet on a missing item without open actions, ● and bold on the stage documents", "A-4 resourceChip: the kind picks the badge; the meta is a file or folder name, never a path". Desktop에서 실제로 어떻게 보이는지(SVG 다크 테마 글자색, hover 라벨)는 수동이고 아직 하지 않았다

묶음 머리가 `Task`, `Spec`, `Project`, `Delivery` 순서로 항목 수와 함께 나오고, 항목마다 배지, 이름, 보조 글이 있으며 보조 글에 절대 경로가 없다. 원격 칩 이름을 누르면 파일은 `open`, 폴더는 `open`(Finder), 브랜치는 복사가 일어나고, 휴대폰에서는 복사만 일어난다. hover 보조 동작에 글자 라벨이 있다. 끝낸 task 파일에 `✓`, 없는 항목에 `not yet`, 지금 단계의 문서에 `●`와 굵은 이름이 붙는다. 터미널 pane은 같은 머리와 상태 표시에 `[Open]` 같은 글자 버튼을 쓴다.

## 9. Open decisions

### O1. 문서가 늘어 원격 pane 목록이 길어지는 것을 어떻게 줄일까
- decides: D11

배경: 원격 pane(Desktop, VS Code, 휴대폰)은 자료마다 칩을 한 줄씩 그린다. brief, breakdown, research, named 문서, task 파일이 더해지면 칩이 열 개를 넘을 수 있고, 가장 크게 느는 것은 task 파일이다.

선택지: (1) task 파일만 `Task files · n of total` 칩 하나로 줄이고 나머지는 그대로 나열한다. (2) 묶음 머리를 눌러 접고 펴게 한다. (3) 모두 그대로 나열한다.

추천: (1). 접기는 pane이 누름 상태를 들고 있어야 하고 터미널과 원격의 동작이 갈린다. 칩이 크게 느는 곳은 task 파일뿐이라 거기만 줄이면 된다. 개별 파일은 터미널 pane과 `bake task docs`에서 본다.

답이 바꾸는 것: (1)이면 원격에서 task 파일 하나를 바로 열 수 없고 tasks 폴더를 통해 찾는다. (2)면 묶음별 접힘 상태와 버튼이 늘고 테스트할 조합이 는다. (3)이면 코드는 가장 단순하지만 task가 많은 spec에서 다른 문서가 화면 밖으로 밀린다.

### O2. 아직 없는 문서(만들기 전의 brief 등)를 어떻게 보일까
- decides: D7

배경: 목록 경로는 기록과 layout에서 계산하므로, 아직 만들지 않은 파일도 들어간다. 지금은 그런 항목을 눌러야 `Could not open`이 뜬다. 있는지 보려면 기록이 바뀔 때와 `/bake-pane` 때 경로마다 stat해야 한다.

선택지: (1) 흐린 글에 `not yet`을 붙이고 여는 버튼을 뺀다(복사는 남김). (2) 목록에서 숨긴다. (3) stat하지 않고 지금처럼 모두 보인다.

추천: (1). 사람이 어떤 문서가 아직 안 나왔는지도 workflow 진행으로 읽을 수 있고, 잘못 눌러 오류를 보는 일은 막는다.

답이 바꾸는 것: (1)이나 (2)면 mod가 stat을 더 한다(읽기는 늘지 않음). (2)면 목록이 짧지만 문서가 생길 자리를 알 수 없다. (3)이면 stat이 없어 mod 변경이 가장 작지만 없는 파일을 눌러 오류를 보는 일이 남는다.

### O3. bake adapter infer가 이미 있는 adapter의 layout을 어디까지 정할까
- decides: D9

배경: `bake adapter infer`는 이미 저장소의 markdown 경로로 layout을 추정한다. 하지만 adapter가 있으면 멈추고, `--force`면 파일 전체를 덮어 사람이 적은 `skill`과 `stage_map`이 사라진다.

선택지: (1) infer는 layout 초안과 이유만 찍고 아무것도 쓰지 않는다. 사람이 `bake adapter approve --layout`을 실행하면 `layout`만 더한다. (2) infer가 기존 adapter에 `layout`을 바로 더하고 `status`를 `inferred`로 되돌려 다시 승인받게 한다. (3) infer는 그대로 두고 doctor 경고에 손으로 적는 법만 안내한다.

추천: (1). adapter를 바꾸는 일은 사람이 실행한 명령만 하고(SPEC 결정 10), 다른 필드는 건드리지 않는다. 사람이 초안을 보고 고르게 된다.

답이 바꾸는 것: (1)이면 `approve`에 `--layout` 플래그가 생긴다. (2)면 승인된 adapter가 승인 전 상태로 돌아가 무인 실행이 멈출 수 있다. (3)이면 코드가 가장 작지만 날짜 이름 규칙을 따르는 저장소에서도 사람이 템플릿을 직접 써야 한다.
