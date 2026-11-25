# arch-restructure: 실행 맥락, 작업 기록, 화면, mod, 명령, 읽기를 한 곳씩으로 모은다

<!-- bake: index -->
| ID | title | status | relations | covered by | area | hash | tasks |
|---|---|---|---|---|---|---|---|
| I1 | 실행 맥락은 resolveContext 한 곳에서 정한다 |  | basis X3, X4, X5, X17, X18 | A3 | global | 3f6bd974 | 6-resolve-context.md, 8-mod-context.md, 9-check-arch-probe-rule.md |
| I2 | 맥락용 git과 env 읽기는 probe 두 파일에서만 한다 |  | basis X21, X24 | A1 | context, arch | 8a4df1ba | 9-check-arch-probe-rule.md |
| I3 | lib의 순수 층은 node 내장과 lib/node를 import하지 않는다 |  | basis X29, X58 | A1 | global | 1df770f9 | 2-check-arch-base.md |
| I4 | 작업 기록 이벤트는 lib/record 안에서만 해석한다 |  | basis X30, X34, X35, X36, X37, X38, X39, X40, X41 | A6 | global | fa96174f | 11-record-move.md, 12-delivery-progress-activity.md, 13-title-and-lines.md, 14-check-arch-record-rule.md |
| I5 | view는 draw를 모르고, draw는 view만 안다 |  | basis X49, X50, X51 | A1 | view | 76edb7a9 | 16-view-draw-split.md, 18-check-arch-view-rule.md |
| I6 | mod 상태는 값 하나이고, reduce와 view는 순수하다 |  | basis X25, X28, main:D16 | A8 | mod | 32eb11b1 | 19-mod-state.md, 20-mod-view.md, 21-mod-effects-register.md, 22-check-arch-mod-rule.md |
| I7 | 명령 이름, 사용법, boolean 플래그는 registry 하나에서 나온다 |  | basis X60, X64, X65, X66 | A9 | commands | bff6cea7 | 27-command-registry.md, 28-check-arch-commands-docs.md |
| I8 | mtime으로 거르는 읽기는 MtimeCache 하나만 한다 |  | basis X25, X26, X27 | A5 | io | 3301601f | 3-io-reader-cache.md, 4-mod-mtime-cache.md, 5-node-shared-loader.md, 21-mod-effects-register.md, 22-check-arch-mod-rule.md |
| I9 | 사람이 보는 동작은 그대로다 |  | basis X60, X67 | A2, A10, A11 | global | 137d3c6c | 1-cli-golden.md, 10-record-golden.md, 15-render-golden.md, 29-final-acceptance.md |
| I10 | 어느 차례에서도 hook은 실패해도 막지 않는다 |  | basis X7, X10 | A2 | global | 09daa57f | 5-node-shared-loader.md, 6-resolve-context.md, 29-final-acceptance.md |
| D1 | 차례는 해결6, 1, 2, 5, 3, 4이고 차례마다 commit 하나다 | decided | basis main:D36, I9, I10 | A2, A13 | global | bba336c8 | 29-final-acceptance.md |
| D2 | Reader와 MtimeCache와 공유 loader를 lib/io.ts에 둔다 | decided | basis X25, X26, X27, I8 | A5 | io | 0afe63b9 | 3-io-reader-cache.md, 4-mod-mtime-cache.md, 5-node-shared-loader.md |
| D3 | resolveContext는 probe가 넘긴 사실만으로 맥락을 만든다 | decided | basis X1, X3, X4, X5, X13, X14, X16, I1, I2 | A3 | context | 6a57bac2 | 6-resolve-context.md |
| D4 | mod도 node와 같은 입력 규칙으로 맥락을 구한다 | decided | basis X17, X18, D3; depends D3 | A3, A11 | context, mod | 137b607e | 8-mod-context.md |
| D5 | 저장소 루트 고르기는 repoFor 하나다 | decided | basis X19, X20, X45; depends D3, 2026-11-24-pane-workflow-docs:I3 | A4 | context, record | 58e9d2df | 6-resolve-context.md, 7-repo-for-adoption.md, 8-mod-context.md |
| D6 | 기록 해석을 lib/record 아래 모듈로 모은다 | decided | basis X30, X34, X35, X38, X39, X40, X41, X47, X48, X56, I4, main:D18; depends 2026-11-24-pane-workflow-docs:D1 | A6 | record | f40c8cfd | 11-record-move.md, 13-title-and-lines.md |
| D7 | 배달 사실은 하나로 접고, 판정은 이름 붙은 함수로 나눈다 | decided | basis X35, X36, X37, D6; depends D6 | A6 | record | 0b7c5133 | 12-delivery-progress-activity.md |
| D8 | 작업 제목은 titleOf 하나가 정한다 | decided | basis X42, X44, D6; depends D6 | A6 | record, view | 06c0d303 | 13-title-and-lines.md |
| D9 | 기록 줄은 lib/record/lines.ts가 만들고 경로는 tasks.ts만 안다 | proposed | basis X31, X32, X33, main:D20 | A6 | record | 5897d3bb | 13-title-and-lines.md |
| D10 | render.ts를 lib/view와 lib/draw로 나누고, 문구는 view가 만든다 | decided | basis X49, X50, X51, X52, X53, X54, X55, I5 | A7 | view | 6f1f2f2a | 16-view-draw-split.md, 17-view-draw-tests.md, 20-mod-view.md |
| D11 | mod를 io, state, effects, view로 나누고 register.ts는 연결만 한다 | decided | basis X24, X25, X28, X46, I6, D2, D10 | A8, A11 | mod | 4dfd55eb | 19-mod-state.md, 20-mod-view.md, 21-mod-effects-register.md |
| D12 | reduce와 view의 순서 경우는 node:test로 시험한다 | proposed | basis D11 | A8 | mod | 06131db2 | 19-mod-state.md, 20-mod-view.md |
| D13 | 명령을 기능별 파일로 나누고 registry 하나로 모은다 | decided | basis X61, X62, X63, X68, X77, X78, I7 | A9 | commands | 39da4cda | 24-split-spec-stage-diag-adapter.md, 25-split-task-inbox-delivery-notifier.md, 26-split-learn-measure-monitor.md, 27-command-registry.md |
| D14 | 명령 묶음 사이 공유 코드는 명령이 아닌 모듈로 뺀다 | proposed | basis X70, X72, X76, X79, X80, X81, X82, X89 | A9 | commands | 9f1f5b4a | 23-shared-modules-projectfor.md |
| D15 | CLI 명령 맥락 함수는 하나다 | decided | basis X6, X13, X71, D3; depends D3, D14 | A3 | commands, context | a8fe4abe | 23-shared-modules-projectfor.md |
| D16 | HELP는 registry의 usage로 만든다 | decided | basis X64, X65, X67, D13; depends D13 | A9 | commands | 85ab5682 | 27-command-registry.md |
| D17 | boolean 플래그 불일치 셋을 registry에서 고친다 | decided | basis X66, D13; depends D13 | A9 | commands | 03c60a23 | 27-command-registry.md |
| D18 | bin/bake check-arch가 경계를 import 그래프로 지킨다 | decided | basis X29, X58, X59, I2, I3, I4, I5, I6, I7, I8 | A1 | arch | 8c36e8b8 | 2-check-arch-base.md, 9-check-arch-probe-rule.md, 14-check-arch-record-rule.md, 18-check-arch-view-rule.md, 22-check-arch-mod-rule.md, 28-check-arch-commands-docs.md |
| D19 | 옮긴 파일의 옛 경로에 재수출 파일을 남기지 않는다 | proposed | basis X53, X57, X58, X59, X89 | A7 | arch | eafc61c9 | 11-record-move.md, 16-view-draw-split.md, 17-view-draw-tests.md, 27-command-registry.md |
| D20 | SPEC, CLAUDE.md, ARCHITECTURE.md를 결과 구조로 고친다 | decided | basis X87, X88, main:D45, main:D116 | A12 | docs | 21f57bbe | 2-check-arch-base.md, 14-check-arch-record-rule.md, 18-check-arch-view-rule.md, 22-check-arch-mod-rule.md, 28-check-arch-commands-docs.md |
| F1 | git 밖이거나 git 명령이 실패한다 |  | basis D3, X3 | A3 |  | 1ec04802 | 6-resolve-context.md |
| F2 | Reader의 stat이나 read가 실패한다 |  | basis D2, X25 | A5 |  | 9b29c7e7 | 3-io-reader-cache.md |
| F3 | mod effect가 실패한다 |  | basis D11, I6 | A8 |  | eb7abad0 | 19-mod-state.md, 21-mod-effects-register.md |
| F4 | check-arch가 위반을 찾는다 |  | basis D18 | A1 |  | 15eed3df | 2-check-arch-base.md |
| F5 | 옛 작업 기록에 새 필드가 없다 |  | basis D6, D7, X34 | A6 |  | 4a03033f | 12-delivery-progress-activity.md, 13-title-and-lines.md |
| F6 | 모르는 명령이거나 무인 실행에서 막힌 명령이다 |  | basis D13, D16, X64 | A9 |  | 9e44f3dc | 27-command-registry.md |
| F7 | adapter 파일이 깨졌거나 adapter 폴더가 없다 |  | basis D2, D3, X2 | A3 |  | 4751951e | 3-io-reader-cache.md, 6-resolve-context.md |
| F8 | 리팩터 중간 commit에서 hook이 예외를 낸다 |  | basis D1, I10 | A2 |  | 37ede7d4 | 29-final-acceptance.md |
| F9 | 기록의 repo가 사라졌거나 stat 권한이 없다 |  | basis D5, X19 | A4 |  | a94a4b94 | 6-resolve-context.md, 7-repo-for-adoption.md |
| R1 | mod의 git이 어느 폴더에서 도는지 모른다 |  | basis X16, X24 |  |  | a528696b |  |
| R2 | 정적 검사가 모든 재해석을 잡지는 못한다 |  | basis X30, X34, I4 |  |  | f1365757 |  |
| R3 | floor 문구가 floorTree와 renderFloorLines에서 정말 같은지 모른다 |  | basis X54 |  |  | 5cb11136 | 15-render-golden.md |
| R4 | mod 로더가 lib 하위 폴더를 싣는지 모른다 |  | basis X58, X59 |  |  | 0b4e359c |  |
| R5 | Reader가 async라서 동기 코드가 많이 바뀐다 |  | basis X27, X48 |  |  | cd9d1445 |  |
| R6 | 무인 허용 표가 명령 이름에 묶여 있다 |  | basis X67 |  |  | 78680fde |  |
| R7 | 지난 spec 폴더의 줄 참조는 옛 경로를 가리킨다 |  | basis X88 |  |  | 1b378f81 |  |
| A1 | check-arch가 규칙마다 위반을 잡는다 |  | covers D18, I2, I3, I5, F4 |  |  | 15f07a89 | 2-check-arch-base.md, 9-check-arch-probe-rule.md, 14-check-arch-record-rule.md, 18-check-arch-view-rule.md, 22-check-arch-mod-rule.md, 28-check-arch-commands-docs.md |
| A2 | 차례마다 commit 하나이고 각 commit이 검사를 통과한다 |  | covers D1, I9, I10, F8 |  |  | 9ab8ec38 | 29-final-acceptance.md |
| A3 | 같은 사실이면 node와 mod가 같은 맥락을 낸다 |  | covers D3, D4, D15, I1, F1, F7 |  |  | ff0db508 | 6-resolve-context.md, 8-mod-context.md, 23-shared-modules-projectfor.md |
| A4 | repoFor가 후보 순서와 stat null 규칙을 지킨다 |  | covers D5, F9 |  |  | e2722c0e | 6-resolve-context.md, 7-repo-for-adoption.md |
| A5 | MtimeCache는 mtime이 바뀐 때만 읽는다 |  | covers D2, I8, F2 |  |  | 6ce02d15 | 3-io-reader-cache.md |
| A6 | 기록 투영이 지금 결과와 같고, 고른 판정을 따른다 |  | covers D6, D7, D8, D9, I4, F5 |  |  | 553bac9d | 11-record-move.md, 12-delivery-progress-activity.md, 13-title-and-lines.md |
| A7 | 화면 모델과 그리기가 나뉘고 출력은 같다 |  | covers D10, D19 |  |  | f60b36aa | 15-render-golden.md, 16-view-draw-split.md, 17-view-draw-tests.md |
| A8 | mod 이벤트 순서 경우가 node:test에서 통과한다 |  | covers D11, D12, I6, F3 |  |  | 3e6fd951 | 19-mod-state.md, 20-mod-view.md, 21-mod-effects-register.md |
| A9 | registry에서 dispatch, HELP, 플래그가 나온다 |  | covers D13, D14, D16, D17, I7, F6 |  |  | 803a2727 | 27-command-registry.md |
| A10 | 사람이 보는 CLI 출력이 바꾸기 전과 같다 |  | covers I9 |  |  | 114bcda7 | 1-cli-golden.md |
| A11 | 실제 세션에서 pane, floor, tick이 그대로 돈다 |  | covers I9, D4, D11 |  |  | 346df807 | 8-mod-context.md, 29-final-acceptance.md |
| A12 | SPEC, CLAUDE.md, ARCHITECTURE.md가 결과 구조를 적는다 |  | covers D20 |  |  | 2eb66266 | 28-check-arch-commands-docs.md, 29-final-acceptance.md |
| A13 | push하지 않고 branch나 worktree를 새로 만들지 않는다 |  | covers D1 |  |  | 04aca5d5 | 29-final-acceptance.md |
| O1 | pane(mod)이 프로젝트를 찾는 규칙을 CLI 규칙에 맞출까 |  | decides D4 |  |  | 3e105e33 |  |
| O2 | 저장소 루트를 모든 곳에서 같은 규칙으로 고를까 |  | decides D5 |  |  | 6c927eaa |  |
| O3 | "배달했는가" 판정을 어떻게 모을까 |  | decides D7 |  |  | 230fde50 |  |
| O4 | 작업 제목을 어느 순서로 고를까 |  | decides D8 |  |  | 3772f07a |  |
| O5 | CLI 명령이 프로젝트를 찾는 함수 네 벌을 하나로 할까 |  | decides D15 |  |  | 6a7087e0 |  |
| O6 | bake help를 각 명령의 사용법 글에서 만들까 |  | decides D16 |  |  | ecbd5685 |  |
| O7 | 플래그 해석 오류 셋을 이번에 고칠까 |  | decides D17 |  |  | 4cc85a26 |  |
| X60 | bin/bake.ts는 HELP 문자열, COMMANDS 표, BOOLEANS 목록 세 개로 명령을 고른다 |  |  |  |  | 0dedceef |  |
| X61 | setup.ts와 `f0.ts`가 맡는 최상위 명령 |  |  |  |  | c1778fa2 |  |
| X62 | `f1.ts`가 맡는 최상위 명령은 12개다 |  |  |  |  | fdb24398 |  |
| X63 | `f2.ts`, `f3.ts`, `f4.ts`, launchd.ts, task.ts가 맡는 명령 |  |  |  |  | eed76918 |  |
| X64 | `notifier`는 COMMANDS에만 있고, `dev`는 HELP에만 있다 |  |  |  |  | 2f33d8de |  |
| X65 | 하위 명령과 플래그 중 HELP에 빠진 것이 있다 |  |  |  |  | d2dff20b |  |
| X66 | BOOLEANS의 `baseline`은 쓰는 곳이 없고, `boundary`는 빠졌고, `json`은 `bake note`와 어긋난다 |  |  |  |  | 03bb985c |  |
| X67 | headlessBakeAllowed는 최상위 명령 이름과 둘째 단어로 무인 실행 허용을 정한다 |  |  |  |  | dc46d362 |  |
| X68 | `f1.ts`는 줄 주석 구분선으로 아홉 구역이 나뉜다 |  |  |  |  | 6579bccd |  |
| X69 | `f1.ts`의 tick 구역은 한도 계산, 실행, 상태 판정, 정리를 한곳에 둔다 |  |  |  |  | b3915ae1 |  |
| X70 | `f1.ts` 안에서 구역을 넘나드는 비공개 helper가 있다 |  |  |  |  | 195f2a3d |  |
| X71 | projectFor가 네 파일에 따로 있고 `f1.ts`의 것만 동작이 다르다 |  |  |  |  | 1aab9396 |  |
| X72 | `openTask`라는 이름이 두 파일에서 다른 뜻으로 export된다 |  |  |  |  | 25a49484 |  |
| X73 | `f0.ts`의 구역과 줄 범위 |  |  |  |  | 40716363 |  |
| X74 | `f2.ts`는 adapter, retro, failure collector 세 구역이다 |  |  |  |  | 6c5adc9b |  |
| X75 | `f3.ts`는 metrics, gates, case/eval, improve 네 구역이다 |  |  |  |  | 5d3683a4 |  |
| X76 | 명령 파일 끝의 재수출 세 줄은 저장소 안에서 가져다 쓰는 곳이 없다 |  |  |  |  | 3e0d7ad7 |  |
| X77 | 기능 묶음 중 작업 흐름 쪽 함수 배치 |  |  |  |  | 99c5d7e2 |  |
| X78 | 기능 묶음 중 학습, 측정, 운영, 진단 쪽 함수 배치 |  |  |  |  | f4b426c7 |  |
| X79 | 묶음 사이를 건너는 의존이 있다 |  |  |  |  | 4237d578 |  |
| X80 | 명령 파일 사이에는 지금 순환 import가 하나 있다 |  |  |  |  | 61cdaf7c |  |
| X81 | hook 두 개가 명령 파일을 직접 import한다 |  |  |  |  | 6bc8d67e |  |
| X82 | `f1.ts`는 allowedToolsArg를 import하지만 쓰지 않는다 |  |  |  |  | ea81f9e7 |  |
| X83 | lib/specblocks.ts는 주석 구분선으로 여덟 구역이 나뉜다 |  |  |  |  | 5a00b41d |  |
| X84 | specblocks.ts는 import가 없는 순수 함수 모음이고 작업 기록 이벤트를 읽지 않는다 |  |  |  |  | 2edab420 |  |
| X85 | lib/headless.ts의 구역과 줄 범위 |  |  |  |  | 94f63367 |  |
| X86 | headless.ts는 순수 함수지만 셸 파싱과 무인 실행 정책 두 관심사를 함께 담는다 |  |  |  |  | 9a5caa7b |  |
| X87 | CLAUDE.md와 SPEC이 명령 파일 이름을 적은 곳 |  |  |  |  | 98390792 |  |
| X88 | render.ts와 register.ts를 적은 곳, 그리고 낡은 줄 수 |  |  |  |  | 8cf76ff1 |  |
| X89 | 명령 파일을 직접 import하는 테스트는 세 개다 |  |  |  |  | d240f932 |  |
| X1 | node 쪽 `$BAKE_HOME`은 `bakeHome()` 한 곳에서 정하고, 프로젝트 폴더 배치는 `projectDirs()`가 만든다 |  |  |  |  | 3069d730 |  |
| X2 | adapter 폴더와 adapter 목록은 `project.ts`가 호출마다 디스크에서 새로 읽는다 |  |  |  |  | 922f5aa1 |  |
| X3 | `resolveProject(cwd)`는 git을 세 번 실행해 remote, main checkout, toplevel을 구하고 adapter와 key를 정한다 |  |  |  |  | b4a4443e |  |
| X4 | adapter 선택과 key 규칙은 순수 함수 `lib/adapter.ts`에만 있고, node와 mod가 같은 함수를 쓴다 |  |  |  |  | fa0655c6 |  |
| X5 | `resolveProjectByKey(key)`는 git 대신 `project.json`과 `adapter.project`로 맥락을 만든다 |  |  |  |  | c514be67 |  |
| X6 | `project.json`은 `rememberProject`만 쓰고, f1의 `projectFor`와 `bake setup`이 그것을 부른다 |  |  |  |  | 520d80bd |  |
| X7 | hook 7개가 `resolveProject(input.cwd ?? process.cwd())`로 맥락을 구하고, 캐시 없이 매번 git과 adapter를 다시 읽는다 |  |  |  |  | 76bec0a2 |  |
| X8 | 일부 hook은 git을 부르기 전에 입력만으로 일찍 끝낸다 |  |  |  |  | 17fa243d |  |
| X9 | 한 이벤트에 여러 hook이 걸려 같은 맥락을 따로 해석한다 |  |  |  |  | 5db36828 |  |
| X10 | headless-guard는 env의 key로 맥락을 구하고, 편집 검사 때 `resolveProjectByKey`를 한 번 더 부른다 |  |  |  |  | e5840ab2 |  |
| X11 | verify-record는 key로만 맥락을 구하고, git은 신뢰 기록(worktree.json)으로만 읽는다 |  |  |  |  | 01d0b57b |  |
| X12 | review-record와 handoff는 같은 `gitOps`로 신뢰 git과 일반 git을 고른다 |  |  |  |  | b17131e3 |  |
| X13 | CLI 명령의 맥락은 f1 `projectFor`가 env, 플래그, cwd 순으로 정한다 |  |  |  |  | b5cb4568 |  |
| X14 | tick은 key마다 `resolveProjectByKey`를 부르고, PR 조회는 main checkout과 remote 슬러그로 한다 |  |  |  |  | eaf6e856 |  |
| X15 | run-task는 main checkout에서 claude를 띄우고, 하위 세션의 맥락을 env로 넘긴다 |  |  |  |  | d6518f0a |  |
| X16 | mod `loadProject`는 `$.process.run`으로 git을 세 번 실행하고 lib/adapter.ts로 adapter를 고른다 |  |  |  |  | 6e1e2482 |  |
| X17 | mod와 node의 맥락 해석은 같은 순수 함수를 쓰지만 입력 처리가 여섯 군데 다르다 |  |  |  |  | b3580d80 |  |
| X18 | floor는 프로젝트마다 adapter를 `adapter.project`로 찾고 저장소를 `project.json`에서 읽어, `resolveProjectByKey`를 mod 안에서 다시 구현한다 |  |  |  |  | fce4d83e |  |
| X19 | `pickRepo`는 첫 non-null 값을 고르는 순수 함수이고, 호출부마다 후보 목록과 존재 확인 방법이 다르다 |  |  |  |  | 75ef39f2 |  |
| X20 | `pickRepo`를 거치지 않는 저장소 루트 규칙이 따로 세 가지 있다 |  |  |  |  | 9ddbda72 |  |
| X21 | git 호출 목록 1: lib/node/git.ts와 trusted.ts |  |  |  |  | 10d83180 |  |
| X22 | git 호출 목록 2: worktree, reviews, stagefile, hook, setup |  |  |  |  | 46629f8a |  |
| X23 | git 호출 목록 3: 명령 구현 f0–f4 |  |  |  |  | fa3c34cf |  |
| X24 | git 호출 목록 4: mod는 세 번만, 나머지 `$.process.run`은 git이 아니다 |  |  |  |  | 0bbf46c1 |  |
| X25 | mod에서 "mtime이 바뀌었을 때만 읽기" 규칙은 여섯 곳이다 |  |  |  |  | 87e285bb |  |
| X26 | floor의 mtime 서명은 다시 그릴지만 정하고, 읽기는 10초마다 전부 한다 |  |  |  |  | 5f45469b |  |
| X27 | lib/node에는 mtime으로 읽기를 거르는 곳이 없고, 프로세스 안 캐시는 두 개다 |  |  |  |  | 5da38851 |  |
| X28 | mod/register.ts의 모듈 수준 `let`은 36개이고, 관심사로 나누면 여덟 묶음이다 |  |  |  |  | de37565d |  |
| X29 | lib/*.ts는 node 내장 모듈을 import하지 않고, mod는 그중 여덟 파일을 직접 import한다 |  |  |  |  | fc2c1318 |  |
| X30 | 작업 기록 이벤트 타입은 19개이고, 타입 정의는 lib/taskrecord.ts가 아니라 lib/status.ts에 있다 |  |  |  |  | 7a4485f5 |  |
| X31 | 기록 줄을 쓰는 곳은 대부분 appendEvent를 거치지만 hooks/verify-record.ts는 파일에 직접 덧붙인다 |  |  |  |  | 670c5100 |  |
| X32 | 작업 기록용 줄(created, bound, unbound, stage, artifact, ended 등)은 stagefile.ts applyEvent와 bake task 명령이 쓴다 |  |  |  |  | 3cf78c84 |  |
| X33 | 무인 실행용 줄은 f1.ts 명령과 headless-guard hook이 쓴다 |  |  |  |  | 7b9918be |  |
| X34 | foldRecord는 작업 기록용 8개 타입과 pushed, pr만 읽고 무인 실행용 줄은 무시한다 |  |  |  |  | 6e09f138 |  |
| X35 | computeStatus는 TaskView를 쓰지 않고 원시 이벤트에서 종료 사유, PR 유무, 마지막 시각을 다시 계산한다 |  |  |  |  | f4abd949 |  |
| X36 | f1.ts branchOf와 prOf는 TaskView.branch, pr과 비슷하지만 다른 규칙으로 브랜치와 PR을 구한다 |  |  |  |  | 5f62113a |  |
| X37 | "배달했는가" 판정이 세 곳에서 서로 다른 조건으로 되어 있다 |  |  |  |  | f99647c6 |  |
| X38 | auto 작업 판정과 "bound 줄이 있었는가" 판정은 TaskView에 없어 원시 이벤트로 두 곳 이상에서 한다 |  |  |  |  | 5cde028d |  |
| X39 | "마지막 started 세션"을 구하는 코드가 lib/node/tasks.ts와 mod/register.ts에 따로 있다 |  |  |  |  | ec05271b |  |
| X40 | "launched_at 뒤에 started가 있는가"와 "started 뒤에 멈췄는가" 판정이 여러 곳에 흩어져 있다 |  |  |  |  | 770c0cd7 |  |
| X41 | 집계용 이벤트 읽기는 f1.ts, lib/metrics.ts, f3.ts가 각자 하고 파서도 둘이다 |  |  |  |  | 5ab2e716 |  |
| X42 | 작업 목록 한 줄 규칙은 taskListRow로 묶였지만 bake task list는 따로 계산한다 |  |  |  |  | 93e8e6a2 |  |
| X43 | mod 공장 화면은 stage 줄이 없는 작업의 단계를 state 파일에서 다시 만들고, FloorTask에 쓰이지 않는 필드를 채운다 |  |  |  |  | da8b26d1 |  |
| X44 | 제목 결정 규칙이 progressSummary, taskListRow, bake task list에서 서로 다르다 |  |  |  |  | ce36e769 |  |
| X45 | spec 위치를 구하는 곳이 넷이고, stagefile은 adapter layout을 무시하고 경로를 직접 만든다 |  |  |  |  | 93c28d79 |  |
| X46 | PaneTaskContext는 mod에서 TaskView를 두 번 따로 옮겨 만든다 |  |  |  |  | 7f458ac8 |  |
| X47 | lib/stage.ts는 이벤트 줄도 TaskView도 읽지 않고, stagefile이 줄로 바꿀 입력만 만든다 |  |  |  |  | 040ec747 |  |
| X48 | stagefile applyEvent는 한 번 호출에 기록 파일을 여러 번 읽고 접는다 |  |  |  |  | e7f5abde |  |
| X49 | render.ts의 화면 모델(무엇을 보일지) 함수와 범위 |  |  |  |  | f60bd553 |  |
| X50 | render.ts의 그리기(터미널 줄, SVG, chip 문자열) 함수와 범위 |  |  |  |  | 2abeabbe |  |
| X51 | 화면 모델이 그리기 쪽을 부르고, 모델 안에 이미 표시 문구가 들어 있다 |  |  |  |  | 8818ac5d |  |
| X52 | render.ts의 타입 정의와 범위 |  |  |  |  | bf4df22e |  |
| X53 | render.ts export를 import하는 곳은 mod/register.ts, 테스트 넷, docs/images 스크립트뿐이다 |  |  |  |  | ad854ecf |  |
| X54 | renderFloorLines와 renderFloorSvg는 mod가 쓰지 않고, mod floorTree가 같은 문구를 다시 만든다 |  |  |  |  | 016dcec5 |  |
| X55 | bake task docs와 pane Files는 workflowDocs를 함께 쓰지만, 묶음 이름과 HOME 줄임은 따로 있다 |  |  |  |  | 6e8bc412 |  |
| X56 | lib/docs.ts workflowDocs는 순수 함수이고 TaskView의 여섯 필드만 읽는다 |  |  |  |  | 433c5af3 |  |
| X57 | render.ts, docs.ts, taskrecord.ts를 직접 import하는 테스트는 일곱 파일이고 모두 '../lib/<name>.ts' 상대 경로다 |  |  |  |  | 292c6dfa |  |
| X58 | 파일 위치에 묶인 검사가 둘 있다: docs.ts import 검사와 mod tsconfig include |  |  |  |  | 8357219e |  |
| X59 | mod 테스트는 lib을 직접 import하지 않고, docs/images 스크립트는 타입 검사 범위 밖이다 |  |  |  |  | 63c579b1 |  |
<!-- bake: index end -->

## 1. Problem

`docs/ARCHITECTURE.md` §3의 문제 여섯을 HEAD 5528956에서 코드를 읽고 grep으로 사용처를 찾아 다시 확인했다. 사실은 research 폴더 세 파일에 있다.

- 문제1, 맥락: node, mod pane, floor가 home, adapter, 저장소 루트를 따로 구하고(X3, X5, X16, X18), 입력 처리가 여섯 군데 다르다(X17). `pickRepo` 후보도 호출처마다 다르고(X19, X20), `projectFor`는 네 벌이다(X71).
- 문제2, 기록: `foldRecord` 밖에서 원시 이벤트를 다시 해석하는 곳이 많다(X35–X41). 배달 판정과 제목 순서가 각각 세 가지다(X37, X44).
- 문제3, mod: 모듈 수준 `let` 36개(X28), mtime 규칙 여섯 벌(X25).
- 문제4, 명령: `f0.ts`–`f4.ts`는 개발 단계 이름이고(X68, X73–X75), HELP, COMMANDS, BOOLEANS가 어긋난다(X60, X64–X66).
- 문제5, 화면: `lib/render.ts`의 모델이 그리기를 부르고(X49–X51), mod가 floor 문구를 다시 만든다(X54).
- 문제6, 읽기: node `fs`와 mod `$.fs`가 따로이고 mtime 캐시는 mod에만 있다(X25–X27).

## 2. Intent

사람은 ARCHITECTURE.md의 개선 구조로 코드를 고치되, 모든 기능이 지금처럼 돌고 문제 여섯을 patch가 아닌 근본 해결로 풀라고 했다(brief "사람의 요청"). 그래서 같은 규칙을 한 곳에만 두고, 그 경계를 검사(`bin/bake check-arch`)가 지킨다(brief "제약"). [가정] 목적은 다음 변경 때 고칠 곳이 하나이고 파일 이름으로 찾을 수 있게 하는 것이다.

## 3. Non-goals

- 새 명령, 새 adapter 필드, 새 화면.
- 파일 형식(`events.jsonl`, `status.json`, `state/*.json`, `project.json`, adapter) 변경.
- hook 이름과 연결, stage id, 스킬과 agent 지시문 변경.
- `lib/specblocks.ts`, `lib/headless.ts` 나누기. 순수하고 기록을 해석하지 않는다(X84, X86).
- 맥락 밖 git 호출(push, worktree, commit) 정리.
- push, 새 branch나 worktree.

## 4. Design

```
lib/io.ts            Reader, MtimeCache, 공유 loader
lib/context.ts       resolveContext(facts), repoFor
lib/node/probe.ts    node의 맥락용 git·env 읽기
lib/node/reader.ts   fs Reader
lib/record/          fold, lines, status, delivery, progress, activity, docs, files
lib/view/            pane, files, floor, summary (무엇을 보일지)
lib/draw/            term, svg, chip (어떻게 그릴지)
mod/io.ts            $.fs·$.process, Reader, probe
mod/state.ts         State, reduce(state, msg) → { state, effects }
mod/effects.ts       effect 실행, 결과는 msg
mod/view.ts          view(state, el)
mod/register.ts      이벤트 → msg 연결
lib/node/commands/   task, spec, stage, adapter, diag, inbox, delivery, learn, measure, monitor, setup, notifier, launchd, index
```

진입점은 probe 사실을 `resolveContext`에 넘기고, 공유 loader로 읽은 기록을 `lib/record` 투영으로 받고, `lib/view`가 모델을, `lib/draw`가 출력을 만든다. `bin/bake check-arch`가 아래 경계를 검사한다.

### I1. 실행 맥락은 resolveContext 한 곳에서 정한다
- by: 사람 (brief 해결1)
- area: global
- basis: X3, X4, X5, X17, X18

home, key, adapter, 저장소 루트, remote, 폴더 배치는 순수 함수 `resolveContext`만 계산하고 hook, CLI, tick, pane, floor가 그 결과를 쓴다. 다른 파일은 `selectAdapter`, `projectKey`, `pickRepo`를 부르지 않는다.

### I2. 맥락용 git과 env 읽기는 probe 두 파일에서만 한다
- by: 사람 (brief 해결1, check-arch 규칙)
- area: context, arch
- basis: X21, X24

`remote get-url`, `--git-common-dir`, `--show-toplevel` 실행과 `BAKE_HOME`, `HOME`, `BAKE_ADAPTERS_DIR`, `BAKE_PROJECT` 읽기는 `lib/node/probe.ts`와 `mod/io.ts`에만 있다. probe는 해석하지 않는다.

### I3. lib의 순수 층은 node 내장과 lib/node를 import하지 않는다
- by: 사람 (CLAUDE.md "구현 규칙")
- area: global
- basis: X29, X58

`lib/node/` 밖의 `lib/` 파일(하위 폴더 포함)은 `node:` 모듈과 `lib/node/`를 import하지 않는다. mod가 그대로 싣기 때문이다.

### I4. 작업 기록 이벤트는 lib/record 안에서만 해석한다
- by: 사람 (brief 해결2)
- area: global
- basis: X30, X34, X35, X36, X37, X38, X39, X40, X41

원시 이벤트 배열을 받는 함수는 `lib/record/`에만 있다. pane, floor, tick, stagefile, CLI는 투영만 받고, 투영은 원시 배열을 내보내지 않는다.

### I5. view는 draw를 모르고, draw는 view만 안다
- by: 사람 (brief 해결5, check-arch 규칙)
- area: view
- basis: X49, X50, X51

`lib/view/`는 `lib/draw/`를, `lib/record/`는 둘 다를 import하지 않는다. `lib/draw/`는 `lib/view/`와 자기 폴더만 import한다.

### I6. mod 상태는 값 하나이고, reduce와 view는 순수하다
- by: 사람 (brief 해결3)
- area: mod
- basis: X25, X28, main:D16

mod의 바뀌는 상태는 `State` 값 하나이고 모듈 수준 `let`이 없다. `reduce`와 `view`는 `$`를 부르지 않는다. reduce는 자기 세션 이벤트에서만 읽기 effect를 내고 타이머를 두지 않는다.

### I7. 명령 이름, 사용법, boolean 플래그는 registry 하나에서 나온다
- by: 사람 (brief 해결4)
- area: commands
- basis: X60, X64, X65, X66

dispatch, HELP, boolean 플래그 목록은 명령 파일마다 내보낸 `{name, usage, booleans, run}`을 모은 registry에서 나온다. `bin/bake.ts`는 명령 이름을 적지 않는다.

### I8. mtime으로 거르는 읽기는 MtimeCache 하나만 한다
- by: 사람 (brief 해결6)
- area: io
- basis: X25, X26, X27

"mtime이 바뀐 때만 읽기"는 `MtimeCache`만 한다. mod와 node는 같은 공유 loader를 각자의 `Reader`로 부른다.

### I9. 사람이 보는 동작은 그대로다
- by: 사람 (brief "제약")
- area: global
- basis: X60, X67

명령 이름, 플래그, 종료 코드, 출력 글, 파일 형식, pane과 floor 화면이 같다. 예외는 Open decisions에서 사람이 고른 것뿐이고, 그 차례 commit에 테스트로 먼저 고정한다.

### I10. 어느 차례에서도 hook은 실패해도 막지 않는다
- by: 가정 (brief 가정, SPEC §8)
- area: global
- basis: X7, X10

중간 commit에서도 hook은 `$BAKE_HOME`을 못 쓰거나 예외가 나면 exit 0이다. `headless.guard`만 지금처럼 오류면 막는다.

## 5. Decisions

### D1. 차례는 해결6, 1, 2, 5, 3, 4이고 차례마다 commit 하나다
- by: 사람 (brief "제약")
- status: decided
- area: global
- basis: main:D36, I9, I10

읽기를 먼저 두어 맥락과 기록이 공유 loader를 쓰고, 화면을 mod보다 먼저 나눠 `mod/view.ts`가 `lib/view`, `lib/draw`를 바로 쓴다. 명령은 겹치는 곳이 없어 마지막이다. 각 commit은 `npm run check`와 SPEC 완료 조건 1–20을 통과해야 들어가고, 실패하면 그 차례만 되돌린다. "차례"는 리팩터 순서, "단계"는 stage다.

### D2. Reader와 MtimeCache와 공유 loader를 lib/io.ts에 둔다
- by: 사람 (brief 해결6); 가정 (node Reader는 lib/node/reader.ts)
- status: decided
- area: io
- basis: X25, X26, X27, I8

`Reader`는 async `stat(path) → mtime | null`과 `read(path) → string`이다. `MtimeCache`는 경로별 mtime이 바뀐 때만 읽는다. 공유 loader는 작업 기록, spec 제목(`specTitle`), adapter 목록, state 파일 넷이다. floor도 이 loader로 바뀐 파일만 읽는다.

### D3. resolveContext는 probe가 넘긴 사실만으로 맥락을 만든다
- by: 사람 (brief 해결1)
- status: decided
- area: context
- basis: X1, X3, X4, X5, X13, X14, X16, I1, I2

입력은 cwd, git 사실 셋, env 넷, adapter 목록, 찾을 key와 그 `project.json`이다. 출력은 home, key, adapter, 적용된 adapter, `cwdTop`, `mainRepo`, remote, 폴더 배치다. cwd로 찾기와 key로 찾기(tick, 무인, floor의 다른 프로젝트)는 같은 함수의 두 입력이다. `rememberProject`는 CLI에 남는다.

### D4. mod도 node와 같은 입력 규칙으로 맥락을 구한다
- by: 사람 (spec gate O1, 추천안 승인 2026-11-24)
- status: decided
- area: context, mod
- basis: X17, X18, D3
- depends: D3

X17의 여섯 차이를 node 쪽으로 맞춘다. 무인 세션 pane은 `BAKE_PROJECT`로 맥락을 구하고, floor는 `adapters` 폴더를 프로젝트로 보지 않는다. adapter는 세션당 한 번 대신 mtime이 바뀔 때 다시 읽는다.

### D5. 저장소 루트 고르기는 repoFor 하나다
- by: 사람 (spec gate O2, 추천안 승인 2026-11-24)
- status: decided
- area: context, record
- basis: X19, X20, X45
- depends: D3, 2026-11-24-pane-workflow-docs:I3

`repoFor`가 기록 repo, `cwdTop`, `mainRepo` 순으로 고르고, 기록 repo는 `Reader.stat`이 null이 아닐 때만 쓴다. specs.ts, `layoutRoots` 호출, stagefile, `bake task`, `bake spec new`, mod가 모두 이것을 쓴다. stagefile의 spec 경로도 adapter layout으로 구한다.

### D6. 기록 해석을 lib/record 아래 모듈로 모은다
- by: 사람 (brief 해결2); 가정 (status, activity, lines 모듈을 더함)
- status: decided
- area: record
- basis: X30, X34, X35, X38, X39, X40, X41, X47, X48, X56, I4, main:D18
- depends: 2026-11-24-pane-workflow-docs:D1

`fold`(이벤트 타입, `parseEvents`, `foldRecord`, auto·bound 여부, 마지막 세션), `status`(`computeStatus`), `delivery`, `progress`(단계 진행 사실), `activity`(실행 수, 토큰, launch 뒤 시작 여부), `docs`(`workflowDocs` 그대로 옮김), `files`로 나눈다. stagefile은 줄을 덧붙인 뒤에만 다시 접는다. `lib/stage.ts`의 단계 규칙(main:D18)은 그대로다.

### D7. 배달 사실은 하나로 접고, 판정은 이름 붙은 함수로 나눈다
- by: 사람 (spec gate O3, 추천안 승인 2026-11-24)
- status: decided
- area: record
- basis: X35, X36, X37, D6
- depends: D6

브랜치와 PR은 `foldRecord` 규칙(ended 줄 포함)으로 한 번 구하고 `branchOf`, `prOf`도 이것을 쓴다. "손댔는가", "PR이나 성공 종료가 있는가", "치울 것이 남았는가"는 뜻이 달라 `delivery`의 이름 붙은 함수 셋이 된다. retry 뒤만 보는 구간은 인자로 넘긴다.

### D8. 작업 제목은 titleOf 하나가 정한다
- by: 사람 (spec gate O4, 추천안 승인 2026-11-24)
- status: decided
- area: record, view
- basis: X42, X44, D6
- depends: D6

`titleOf`는 pane과 floor의 지금 순서(spec 제목, spec id, 기록 제목, 요청 제목, 작업 id)로 고르고, `bake tasks`, `bake task list`도 이것을 쓴다. 단계를 모른다는 표시는 사실 하나로 넘기고 출력마다 지금 모양으로 그린다.

### D9. 기록 줄은 lib/record/lines.ts가 만들고 경로는 tasks.ts만 안다
- by: 가정 (쓰는 쪽도 한 곳이어야 읽는 쪽 투영과 어긋나지 않는다)
- status: proposed
- area: record
- basis: X31, X32, X33, main:D20

verify-record hook도 `appendEvent`를 쓴다. 줄의 필드는 그대로이고, 파일마다 쓰는 쪽 규칙(main:D20)도 그대로다.

### D10. render.ts를 lib/view와 lib/draw로 나누고, 문구는 view가 만든다
- by: 사람 (brief 해결5); 가정 (문구와 chip의 자리)
- status: decided
- area: view
- basis: X49, X50, X51, X52, X53, X54, X55, I5

모든 출력에 같은 글("YOUR TURN · " 등)은 view에 남고, draw는 색, 너비, 줄바꿈, escape, chip만 만든다. `filesModel`은 chip 입력만 담는다. mod `floorTree`는 draw의 floor 줄을 쓴다. 같은 표 둘(`GROUP_TITLE`, `GROUP_LABEL`)과 경로 줄임 둘(`shortPath`, `tildePath`)은 합친다.

### D11. mod를 io, state, effects, view로 나누고 register.ts는 연결만 한다
- by: 사람 (brief 해결3); 가정 (`$.fs`·`$.process`는 io.ts, `$.ui`는 effects.ts)
- status: decided
- area: mod
- basis: X24, X25, X28, X46, I6, D2, D10

effect는 throw하지 않고 결과를 msg로 돌려준다. `view`는 `lib/view`, `lib/draw`로 요소를 만들고, `drawn`과 `drawnPicked`는 함수 하나가 된다.

### D12. reduce와 view의 순서 경우는 node:test로 시험한다
- by: 가정 (brief 가정)
- status: proposed
- area: mod
- basis: D11

순서 경우는 `test/mod-*.spec.ts`에 두므로 `mod/state.ts`와 `mod/view.ts`는 Claude Code 런타임 값을 import하지 않는다. `mod/tests`는 그대로 둔다.

### D13. 명령을 기능별 파일로 나누고 registry 하나로 모은다
- by: 사람 (brief 해결4); 가정 (boolean 목록은 모든 명령 목록의 합집합)
- status: decided
- area: commands
- basis: X61, X62, X63, X68, X77, X78, I7

파일 배치는 X77, X78의 묶음을 따르고 `commands/index.ts`가 모은다. `dev`도 registry에 들어간다. 파싱은 지금처럼 boolean 합집합 하나로 해서 결과가 같다. 무인 허용 표는 `lib/headless.ts`에 남고, 그 이름이 registry에 있는지 테스트가 본다.

### D14. 명령 묶음 사이 공유 코드는 명령이 아닌 모듈로 뺀다
- by: 가정 (기능 묶음 사이 순환을 없애려고)
- status: proposed
- area: commands
- basis: X70, X72, X76, X79, X80, X81, X82, X89

`projectFor`, `ensureLauncher`·`launcherPath`, `scanCore`·`forbiddenNames`, `prLookup`, `verifyFile`을 `lib/node/` 모듈로 옮겨 setup과 launchd의 순환을 끊고 hook이 명령 파일을 import하지 않게 한다. task.ts의 `openTask`는 `requireOpenTask`가 되고, 쓰지 않는 재수출과 import는 지운다.

### D15. CLI 명령 맥락 함수는 하나다
- by: 사람 (spec gate O5, 추천안 승인 2026-11-24)
- status: decided
- area: commands, context
- basis: X6, X13, X71, D3
- depends: D3, D14

`projectFor(args, { remember })` 하나가 무인이면 `BAKE_PROJECT`, 아니면 `--project`, 없으면 cwd로 맥락을 구한다. retro candidates만 `remember: false`다.

### D16. HELP는 registry의 usage로 만든다
- by: 사람 (spec gate O6, 추천안 승인 2026-11-24)
- status: decided
- area: commands
- basis: X64, X65, X67, D13
- depends: D13

HELP와 `CliError` 사용법은 같은 `usage`에서 나온다. `notifier`가 HELP에 나오고, 무인 `dev`는 exit 3으로 거절된다.

### D17. boolean 플래그 불일치 셋을 registry에서 고친다
- by: 사람 (spec gate O7, 추천안 승인 2026-11-24)
- status: decided
- area: commands
- basis: X66, D13
- depends: D13

`boundary`는 boolean, `baseline`은 삭제, `note --json`은 값(파일, `-`면 stdin)을 받는다. `--json -`는 그대로다.

### D18. bin/bake check-arch가 경계를 import 그래프로 지킨다
- by: 사람 (brief 해결 목록 끝, "제약"); 가정 (규칙 목록, 차례마다 규칙을 더함)
- status: decided
- area: arch
- basis: X29, X58, X59, I2, I3, I4, I5, I6, I7, I8

check-core처럼 소스를 정적으로 읽는다. 규칙: (1) 순수 층에 `node:`, `lib/node/` import 없음. (2) `parseEvents`, `readEvents`, `readRecord` import는 `lib/record/`와 `lib/node/tasks.ts`만, `events.jsonl` 글자는 tasks.ts만. (3) view, draw, record 방향. (4) 맥락 git 명령과 env 이름은 probe 두 파일만. (5) `$.fs`, `$.process`는 `mod/io.ts`만, mod에 모듈 수준 `let`과 mtime 비교 없음. (6) bin/bake.ts에 명령 표 없음, 명령 파일 순환 없음, `f0.ts`–`f4.ts` 없음. (7) 상대 import는 모두 있는 파일(docs/images 포함). 규칙은 그 경계를 만드는 차례에 들어간다. 위반은 `<file>:<line>: <rule>: <reason>`, exit 1.

### D19. 옮긴 파일의 옛 경로에 재수출 파일을 남기지 않는다
- by: 가정 (옛 경로가 남으면 같은 이름이 두 곳에 있는 셈이다)
- status: proposed
- area: arch
- basis: X53, X57, X58, X59, X89

테스트, mod, docs/images/render-pane.ts의 import는 옮기는 commit에서 고친다. workflow-docs 테스트의 import 검사는 "순수 층만 import"로 바꾼다.

### D20. SPEC, CLAUDE.md, ARCHITECTURE.md를 결과 구조로 고친다
- by: 사람 (brief "제약")
- status: decided
- area: docs
- basis: X87, X88, main:D45, main:D116

SPEC §5에 결정 117번(이 구조와 check-arch)을 첫 차례 commit에 더한다. SPEC의 옛 파일 참조, CLAUDE.md의 명령 파일 이름, ARCHITECTURE.md §1, §2, §4는 그 파일을 옮기는 차례 commit에서 고친다. 문서만 고치는 commit은 없다.

## 6. Failure and boundary behavior

### F1. git 밖이거나 git 명령이 실패한다
- basis: D3, X3

probe는 그 사실을 null로 넘기고, key는 지금처럼 cwd 폴더 이름이다. CLI 오류 글과 종료 코드는 그대로다.

### F2. Reader의 stat이나 read가 실패한다
- basis: D2, X25

stat 실패는 없음(null)이다. read 실패면 직전 값, 없으면 빈 결과를 내고 mtime이 바뀌면 다시 읽는다.

### F3. mod effect가 실패한다
- basis: D11, I6

예외는 실패 msg가 되고, reduce는 직전 state를 지켜 pane이 직전 화면을 그린다.

### F4. check-arch가 위반을 찾는다
- basis: D18

`npm run check`가 실패하고 그 차례 commit은 들어가지 않는다.

### F5. 옛 작업 기록에 새 필드가 없다
- basis: D6, D7, X34

spec 줄에 repo가 없거나 ended 줄이 없어도 투영은 지금 `foldRecord`와 같은 값이다. 모르는 필드와 줄은 무시한다.

### F6. 모르는 명령이거나 무인 실행에서 막힌 명령이다
- basis: D13, D16, X64

모르는 명령은 exit 2, 무인에서 막힌 명령은 exit 3이다. 무인 `dev`도 exit 3이다.

### F7. adapter 파일이 깨졌거나 adapter 폴더가 없다
- basis: D2, D3, X2

loader는 검사에 실패한 파일을 빼고, 폴더가 없으면 빈 목록이다. 맥락은 내장 /bake adapter를 쓴다.

### F8. 리팩터 중간 commit에서 hook이 예외를 낸다
- basis: D1, I10

`runHook` 감싸기는 그대로라 예외는 삼켜지고 exit 0이다.

### F9. 기록의 repo가 사라졌거나 stat 권한이 없다
- basis: D5, X19

stat이 null이면 `cwdTop`, `mainRepo`로 간다. 권한 오류도 null이라 mod와 CLI가 같은 루트를 고른다.

## 7. What could be wrong

### R1. mod의 git이 어느 폴더에서 도는지 모른다
- basis: X16, X24

`$.process.run`에 cwd를 넘기지 않아 mod git이 세션 cwd에서 도는지 확인되지 않았다. 다르면 같은 사실이라는 전제가 깨진다. 해결1 차례에 scratch worktree 세션으로 본다.

### R2. 정적 검사가 모든 재해석을 잡지는 못한다
- basis: X30, X34, I4

check-arch는 import와 글자만 본다. 투영 값을 바깥에서 다시 조합하는 코드는 I4(원시 배열을 내보내지 않음)와 리뷰가 막는다.

### R3. floor 문구가 floorTree와 renderFloorLines에서 정말 같은지 모른다
- basis: X54

연구는 순서만 비교했다. 해결5 차례에 바꾸기 전 floorTree 출력을 테스트로 먼저 고정한다.

### R4. mod 로더가 lib 하위 폴더를 싣는지 모른다
- basis: X58, X59

mod tsconfig는 `../lib/*.ts`만 넣는다. 하위 폴더가 처음 생기는 해결2 차례에 `npm run typecheck:mod`와 `claude plugin test`로 본다.

### R5. Reader가 async라서 동기 코드가 많이 바뀐다
- basis: X27, X48

lib/node와 hook은 동기 `fs`를 쓴다. loader를 쓰는 stagefile, tick, 명령의 호출 사슬이 async가 되어 해결6 차례가 커질 수 있다. node Reader는 동기 결과를 바로 푼 Promise로 내므로 순서는 같다고 본다.

### R6. 무인 허용 표가 명령 이름에 묶여 있다
- basis: X67

옮기며 명령이나 하위 명령 이름이 바뀌면 무인 실행이 막히거나 풀린다. 이름은 그대로 두고 테스트로 본다.

### R7. 지난 spec 폴더의 줄 참조는 옛 경로를 가리킨다
- basis: X88

지난 spec은 그때 commit 기준 기록이라 고치지 않는다. 그 경로를 따라가면 옛 파일이 없다.

## 8. Acceptance criteria

### A1. check-arch가 규칙마다 위반을 잡는다
- covers: D18, I2, I3, I5, F4
- check: test/check-arch.spec.ts
- evidence: test/check-arch.spec.ts "A1 rule pure-layer…", "A1 rule context-probe…", "A1 rule record-events…", "A1 rule layer-direction…", "A1 rule mod-split…", "A1 rule commands…", "A1 rule import-exists…", "A1: npm run check calls check-arch"; bake-verify.log `ℹ pass 802 ℹ fail 0`, `check-arch: ok (7 rules, 162 files)

규칙마다 위반 파일 하나를 둔 임시 트리에서 그 규칙과 줄을 찍고 exit 1, 결과 트리에서 exit 0이다. `npm run check`가 check-arch를 부른다.

### A2. 차례마다 commit 하나이고 각 commit이 검사를 통과한다
- covers: D1, I9, I10, F8
- check: 수동: 차례 commit마다 `npm run check`와 docs/acceptance.md의 완료 조건 1–20 절차를 돌린다
- evidence: 수동: 차례 commit(020192f, 846d201, e99a72d, edf5cf2, dd89492, 9051e4d)마다 `npm run check`와 docs/acceptance.md 완료 조건 1–20 절차를 돌린다. 순서는 해결6, 1, 2, 5, 3, 4이고, 리뷰 수정 commit 34f6a0f는 bake-verify.log `ℹ fail 0

commit은 해결6, 1, 2, 5, 3, 4 순서로 여섯 개이고, 각 commit에서 hook 실패 시험이 exit 0이다.

### A3. 같은 사실이면 node와 mod가 같은 맥락을 낸다
- covers: D3, D4, D15, I1, F1, F7
- check: test/context.spec.ts
- evidence: test/context.spec.ts "A3: facts as mod sees them (HOME only, relative adapters dir) give node context", "F1: outside git…", "F7: no adapters…", "D15: an unattended run takes BAKE_PROJECT over --project and the folder"; mod/tests/pane.test.ts "D4 …" 시험이 bake-verify.log에서 pass

cwd로 찾기, key로 찾기, git 밖, 상대 경로 env, 무인 `BAKE_PROJECT`, 깨진 adapter 경우에 node와 mod probe 사실이 같은 맥락을 낸다. `projectFor`의 순서도 시험한다.

### A4. repoFor가 후보 순서와 stat null 규칙을 지킨다
- covers: D5, F9
- check: test/context.spec.ts, test/workflow-docs.spec.ts
- evidence: test/context.spec.ts "A4: repoFor picks the recorded repo, then cwdTop, then mainRepo; a null stat skips the record"; test/workflow-docs.spec.ts "A4: with a layout adapter, the stage record counts an edit of the layout spec in the recorded repo"

후보 순서, stat null 건너뛰기, layout이 있는 adapter에서 stagefile spec 경로를 시험한다.

### A5. MtimeCache는 mtime이 바뀐 때만 읽는다
- covers: D2, I8, F2
- check: test/io.spec.ts
- evidence: test/io.spec.ts "A5: the same mtime reads once", "F2: stat null is absent and drops the last value", "F2: a read error keeps the last value, else empty, and reads again"

가짜 Reader로 같은 mtime이면 read 한 번, stat null이면 없음, read 예외면 직전 값임을 본다.

### A6. 기록 투영이 지금 결과와 같고, 고른 판정을 따른다
- covers: D6, D7, D8, D9, I4, F5
- check: test/record.spec.ts, test/taskrecord.spec.ts, test/flows.spec.ts
- evidence: test/record.spec.ts "delivery: touched, PR or a successful end, and cleanup are three named answers", "afterRetry: …", "titleOf: …", "lines: every builder gives the JSON the writers wrote before lib/record/lines.ts", "branch and PR come from foldRecord, ended line included (O3); old records keep their values (F5)"

기존 테스트가 새 경로에서 통과하고, 판정 셋, retry 구간, 제목 순서, ended 줄 값, 옛 기록, 줄 생성 결과가 지금 JSON과 같은지 본다.

### A7. 화면 모델과 그리기가 나뉘고 출력은 같다
- covers: D10, D19
- check: test/view.spec.ts, test/draw.spec.ts, test/render-golden.spec.ts
- evidence: test/render-golden.spec.ts 88개 case. 직접 실행: base lib/render.ts로 같은 시험 `ℹ pass 88 ℹ fail 0`. `node docs/images/render-pane.ts`(scratch 사본) exit 0

render.spec.ts 경우가 나뉘어 통과하고, 고정 입력의 터미널 줄, SVG, floor 줄이 바꾸기 전 출력과 글자 단위로 같다. docs/images/render-pane.ts가 돈다.

### A8. mod 이벤트 순서 경우가 node:test에서 통과한다
- covers: D11, D12, I6, F3
- check: test/mod-state.spec.ts, test/mod-view.spec.ts, mod/tests/pane.test.ts, mod/tests/task.test.ts
- evidence: test/mod-state.spec.ts "A8: a subagent event, a turn of a subagent and a floor tick with the floor closed read nothing", "F3: a failed record read keeps the State as an unchanged read does, and the pane draws the same", "review finding 1: a floor tick while a pass runs is dropped…"; test/mod-view.spec.ts "A8: msgs reduced before any effect is answered draw the pane each one-at-a-time order draws"; mod/tests/task.test.ts "review finding 1: a floor round that never ends does not hold up the tool call or the prompt"

다른 세션 이벤트에 읽기 effect가 없고, 실패 msg 뒤 state가 그대로이며, 묶기·풀기·기록 갱신 순서가 달라도 같은 화면이다.

### A9. registry에서 dispatch, HELP, 플래그가 나온다
- covers: D13, D14, D16, D17, I7, F6
- check: test/commands.spec.ts, test/cli.spec.ts, test/doctor.spec.ts, test/prune.spec.ts
- evidence: test/commands.spec.ts "A9: every command name is unique and HELP lists exactly the dispatched commands", "F6: an unknown command exits 2, a person-only command in an unattended run exits 3, dev too", "D17 (O7): …"

HELP와 dispatch 목록이 같고, 무인 허용 표 이름이 registry에 있고, 종료 코드와 고른 플래그 규칙을 시험한다.

### A10. 사람이 보는 CLI 출력이 바꾸기 전과 같다
- covers: I9
- check: test/cli-golden.spec.ts
- evidence: test/cli-golden.spec.ts 28개 case. 직접 실행: base 코드로 같은 시험 `pass 23 fail 5`, 실패 5개는 O4와 O6 줄뿐

고정 `$BAKE_HOME` fixture에서 `bake tasks`, `task list`, `task docs`, `inbox`, `paths`, `doctor`, `spec list`의 출력과 종료 코드가 base commit과 같다. 사람이 바꾸기로 고른 줄만 다르다.

### A11. 실제 세션에서 pane, floor, tick이 그대로 돈다
- covers: I9, D4, D11
- check: 수동: scratch 저장소에서 `bin/bake dev`로 대화형 세션과 worktree 세션의 pane, floor를 보고 무인 작업 하나를 tick으로 끝까지 돌린다
- evidence: 수동: scratch 저장소에서 `bin/bake dev`로 대화형 세션과 worktree 세션의 pane, floor를 보고, 무인 작업 하나를 tick으로 PR까지 돌린다. R1(mod git cwd)과 floor가 열린 동안의 tool call 응답도 함께 본다

pane 단계, Files, floor가 바꾸기 전과 같고 무인 작업이 PR까지 간다. 결과는 docs/acceptance.md에 남긴다.

### A12. SPEC, CLAUDE.md, ARCHITECTURE.md가 결과 구조를 적는다
- covers: D20
- check: 수동: SPEC §5에서 결정 117번을 읽고, SPEC, CLAUDE.md, ARCHITECTURE.md에서 `f0.ts`–`f4.ts`, `lib/render.ts`, `lib/docs.ts`를 grep한다
- evidence: 직접 실행: `grep -nE "f[0-4]\.ts|lib/render\.ts|lib/docs\.ts|lib/taskrecord\.ts" docs/SPEC.md CLAUDE.md docs/ARCHITECTURE.md`, 남은 것은 `@sha` 고정 참조, ARCHITECTURE.md §3 문제 서술, D117 금지 규칙 글뿐이다. SPEC.md에 D117가 있다

결정 117번이 있고 세 문서에 옛 경로가 없다.

### A13. push하지 않고 branch나 worktree를 새로 만들지 않는다
- covers: D1
- check: 수동: 작업 뒤 `git branch`, `git worktree list`, `git status -sb`를 본다
- evidence: 직접 실행: `git rev-parse --abbrev-ref @{u}`의 결과 `fatal: no upstream configured`, `git branch -r --contains 020192f`는 출력이 없다(push 안 됨)

branch와 worktree 목록이 시작 때와 같고 remote에 새 commit이 없다.

## 9. Open decisions

### O1. pane(mod)이 프로젝트를 찾는 규칙을 CLI 규칙에 맞출까
- decides: D4

배경: pane과 CLI는 상대 `BAKE_HOME`, 홈 폴더, 상대 adapter 폴더, git 밖, 무인 세션의 프로젝트를 다르게 해석하고, floor는 `adapters` 폴더도 프로젝트로 센다. 한 함수로 모으면 한쪽에 맞춰야 한다.

추천: CLI 규칙. hook과 tick이 그 규칙으로 기록을 쓰므로 pane이 기록과 어긋나지 않는다.

바뀌는 것: 드문 환경(상대 `BAKE_HOME`, `HOME`을 바꾼 세션, 무인 세션)에서 pane의 프로젝트가 CLI와 같아지고, floor의 `adapters` 줄이 사라진다. 아니오면 mod 규칙이 옵션으로 남는다.

### O2. 저장소 루트를 모든 곳에서 같은 규칙으로 고를까
- decides: D5

배경: spec을 찾을 저장소 폴더를 pane과 `bake task`는 기록 repo, 세션 폴더, main checkout 순으로 고르지만 `bake spec new`, spec 목록, 무인 sandbox, stage 기록은 기록 repo를 보지 않는다. stage 기록은 adapter layout도 무시한다. 폴더가 있는지도 pane과 CLI가 다르게 본다.

추천: 순서 하나와 "stat이 안 되면 없음" 하나로 모든 곳을 맞춘다. layout을 쓰는 프로젝트에서 stage 기록이 틀린 spec 경로를 가리키지 않는다.

바뀌는 것: worktree에서 만든 spec을 spec 목록, sandbox, stage 기록이 그 worktree에서 찾고, layout 프로젝트의 stage 기록 경로가 layout 경로가 된다. 아니오면 그곳들은 지금 규칙을 따로 둔다.

### O3. "배달했는가" 판정을 어떻게 모을까
- decides: D7

배경: 작업이 PR까지 갔는지를 stage 기록, tick, 정리가 각자 다른 조건으로 본다. tick의 브랜치와 PR 값은 `bake task end`가 쓴 ended 줄을 보지 않는다.

추천: 브랜치와 PR 값은 기록 접기 규칙(ended 줄 포함) 하나로 구하고, 뜻이 다른 판정 셋은 이름을 붙여 한 파일에 둔다. 셋을 하나로 합치면 두 곳의 결과가 바뀐다.

바뀌는 것: `bake task end`로만 PR을 남긴 작업을 tick과 `bake open`이 PR 있는 작업으로 본다. 나머지 판정 결과는 같다. 아니오면 tick용 브랜치·PR 규칙이 따로 남는다.

### O4. 작업 제목을 어느 순서로 고를까
- decides: D8

배경: pane과 floor는 spec 제목을 먼저, `bake tasks`는 요청 제목을 먼저, `bake task list`는 기록 제목을 먼저 쓴다.

추천: pane과 floor 순서로 맞춘다. 가장 자주 보는 화면이고, spec이 생기면 spec 제목이 작업을 가장 잘 설명한다.

바뀌는 것: spec이 있는 작업의 `bake tasks`, `bake task list` 제목이 spec 제목이 된다. 아니오면 순서 셋을 한 파일의 함수 셋으로 두고 출력은 같다.

### O5. CLI 명령이 프로젝트를 찾는 함수 네 벌을 하나로 할까
- decides: D15

배경: 작업 명령은 무인이면 `BAKE_PROJECT`만 보고, adapter, retro, metrics, gates, monitor 명령은 무인이어도 `--project`나 현재 폴더를 본다. 무인에서 허용된 `gates check`가 뒤쪽이다.

추천: 앞쪽 규칙 하나. 무인 세션은 자기 작업의 프로젝트만 건드려야 한다.

바뀌는 것: 무인 `bake gates check`가 `BAKE_PROJECT`를 쓴다. 사람이 친 명령은 같다. 아니오면 두 변형을 옵션으로 둔다.

### O6. bake help를 각 명령의 사용법 글에서 만들까
- decides: D16

배경: help 글은 손으로 쓴 문자열이라 `notifier`, improve의 rollback과 list, gates 하위 명령, 몇몇 플래그가 빠졌다. `dev`는 명령 표 밖이라 무인에서 exit 2(모르는 명령)다.

추천: 명령마다 내보내는 사용법 글로 help를 만든다. 글이 두 곳이면 다시 어긋난다.

바뀌는 것: `bake help`가 길어지고 빠진 명령과 플래그가 나온다. 무인 `bake dev`는 exit 3(무인 거절)이다. 아니오면 지금 help 글을 따로 담고 어긋남은 남는다.

### O7. 플래그 해석 오류 셋을 이번에 고칠까
- decides: D17

배경: `gates check --boundary` 뒤의 위치 인자가 플래그 값으로 먹힌다. `bake note --json <file>`은 파일을 무시하고 stdin을 읽는다. `--baseline`은 쓰는 곳 없이 boolean 목록에 있다. 스킬과 테스트는 `--json -`만 쓴다.

추천: 고친다. 명령마다 플래그를 선언하면 드러나는 오류이고 기대는 사람이 없다.

바뀌는 것: `--boundary` 뒤 값이 위치 인자로 남고, `note --json <file>`이 파일을 읽고, `--baseline`은 값을 받는 플래그가 된다. 아니오면 지금 동작을 일부러 흉내 내고 테스트로 고정한다.
