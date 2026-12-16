# Changelog

bake의 배포 기록이다. 버전 규칙과 배포 순서는 [docs/PUBLISH.md](docs/PUBLISH.md)에 있다.

## 0.9.4 (2026-12-16)

- 추가: pane에 `Activity`. 단계 하나가 한 줄이고 걸린 시간, 사람을 기다린 시간(`waited 4m for you`), 재작업(`again after …`, `2nd pass`), 검사 결과, 고친 파일 수를 보인다. 지금 단계는 열려 최근 Edit·Run·Agent 줄을 시각과 함께 보이고, 끝난 단계는 눌러서 펼친다. 작업 기록에서 단계를 읽으므로 다른 세션이 잡은 작업과 `/bake-pane`으로 고른 작업에도 나온다. 도구 호출 줄은 이 세션의 메모리에만 있어 pane을 다시 열면 비고, 거부한 Edit·Write도 줄에 센다.
- 수정: 넓은 Desktop 창에서 단계 그림이 창 너비로 확대되던 문제. 그림은 자기 폭으로만 그리고, 960px 이상이면 왼쪽에 카드와 단계, 오른쪽에 Activity와 Files의 두 열로 나눈다. 실제 Desktop에서는 아직 확인하지 않았다.
- 추가: `bake spec export`가 task 파일의 `work`를 싣고 다시 넣는다.

## 0.9.3 (2026-12-11)

- 추가: 새 명령 `bake spec amend`. 표준 입력의 `M` 블록 JSON(`vg new-links draft`의 출력)을 지금 작업의 승인된 스펙에 다음 번호로 더하고, 색인과 check를 거쳐 `amendments.jsonl`에 기록한 뒤 vg Intent layer에 다시 넣는다. `--task`가 없으면 지금 브랜치의 열린 작업 중 승인된 스펙을 가진 하나를 고른다. 하나로 정해지지 않으면 후보를 보이고 멈춘다.
- 추가: `M` 블록이 `at` 다음에 선택 필드 `by`를 받는다. 사람이 정한 관계를 그 말과 함께 남긴다.
- 추가: `bake verify`가 테스트 다음에 `vg verify`를 부른다. Intent 파일이 있을 때만 부르고, vg가 실패하면 검증을 실패로 기록하며 첫 실패 줄을 보인다. vg가 없거나 5분을 넘기면 한 줄만 보이고 넘어간다.
- 바뀜: 승인된 스펙은 그대로 둔다는 규칙에 예외 하나가 생겼다. `bake spec amend`로 `M` 블록만 더할 수 있다.

## 0.9.2 (2026-12-10)

- 수정: bake 명령의 출력을 파이프로 넘기면 64KiB에서 잘리던 문제. `bake spec export <spec-id> | vg intent import -`가 깨진 JSON을 넘겼고, `bake spec text`도 큰 스펙에서 뒷부분이 빠졌다. 이제 bake는 출력이 다 넘어간 뒤 끝난다.

## 0.9.1 (2026-12-10)

- 추가: 새 명령 `bake spec export <spec-id>`. 스펙 블록을 JSON으로 찍는다. 스펙 파일의 블록 뒤에 research 파일의 블록이 오고, 블록마다 원문 파일과 줄을 가진다.
- 추가: 새 명령 `bake spec intent <spec-id> check|import`. 그 JSON을 `vg intent check|import -`에 넘기고 vg가 찍은 줄을 그대로 보인다. 스펙 게이트 요약에 check 줄이 들어간다.
- 추가: `bake spec mark <spec-id> approved`가 상태 줄을 쓴 뒤 vg Intent layer에 스펙을 넣는다. 설정은 없고, vg가 PATH에 있으면 언제나 부른다.
- 그대로: vg가 없거나 실패하거나 30초를 넘기면 한 줄만 보이고 넘어간다. 승인과 게이트의 종료 코드는 바뀌지 않는다. 스펙이 저장소 밖에 있으면 vg를 부르지 않는다.

## 0.9.0 (2026-12-08)

- 추가: `/bake`가 작은 설계는 먼저 버릴 코드로 해 본다(Try first). 질문을 3개까지 적고 질문마다 판정한 뒤, 기준에 걸리면 설계부터 하는 경로로 바꾼다. 결정이 남을 때만 짧은 spec을 쓴다.
- 추가: 새 명령 `bake spike start`와 `bake spike drop <sha>`. 작업 트리가 깨끗할 때만 시험을 시작하고, 끝나면 시험 코드를 저장소 루트부터 지운다. 시험 중에 commit이 생겼으면 아무것도 지우지 않는다.
- 추가: pane 머리 아래 첫 줄이 지금 할 일 하나를 보인다. 기다리는 inbox 항목에 pane에서 바로 답할 수 있다.
- 추가: pane이 HTML spec의 남은 결정과 추천안을 보이고, 그 블록을 바로 연다. Files 버튼은 늘 보이고, 누르면 할 일을 이름으로 쓴다(Open in browser, Show in Finder, Copy path).
- 추가: 기존 테스트에서 지워지거나 바뀐 assertion을 `bake assertions`가 찍고, reviewer와 PR 본문에 보인다.
- 추가: `bake metrics`가 spec gate 답의 합의율과 질문 실패율을 낸다. `bake gates check`가 묶인 질문, 긴 질문, 뜻 없는 코드를 찾는다.
- 수정: 끝난 PR은 더 묻지 않고, 3일 멈춘 대화형 작업도 PR이 병합되거나 닫혔으면 보관한다.
- 수정: 내 시간은 답 하나에 5분까지만 더하고, 단계 교정률은 그 단계에 이른 세션 기준으로 잰다.
- 바뀜: 돈이 드는 명령(`bake eval`, `bake improve propose`, `bake improve evaluate`)은 `--spend`를 붙여야 claude를 띄운다. 없으면 무엇을 돌릴지만 알린다.
- 바뀜: adapter가 없는 폴더에서는 교정 후보를 모으지 않는다. 부정어 키워드로 후보를 잡던 동작은 adapter의 `candidates.prompt_signals`로 켤 때만 돈다.

## 0.8.0 (2026-12-04)

- 추가: `/bake`가 새 명세를 `spec.html` 파일 하나로 쓴다. 브라우저로 바로 열 수 있고, 요약과 용어 풀이, 정해야 할 질문과 권장안이 맨 앞에 나온다. 뼈대는 새 명령 `bake spec skeleton <spec-id>`가 쓰고, agent는 새 명령 `bake spec text <spec>`로 태그 없는 글을 받는다.
- 바뀜: 명세를 쓰기 전 사전 인터뷰 질문은 최대 3개이고 한 번만 묻는다.
- 그대로: 이미 있는 `spec.md` 명세는 그대로 읽고 고친다. 같은 자리에 둘 다 있으면 `.html`을 먼저 본다.
- 추가: pane 첫 줄이 `Bake · 프로젝트 · 스킬`이고, 그 아래에 현재 브랜치가 나온다. 세션 중에 브랜치를 바꾸면 다음 도구 호출 때 바뀐다.
- 추가: pane 브랜치 줄 옆의 `VS Code` 버튼이 세션 폴더를 VS Code로 연다(`code <폴더>`). 휴대폰 화면에는 없다.

## 0.7.11 (2026-11-26)

- 수정: 교정 후보에 사람이 치지 않은 프롬프트가 섞이던 문제. 백그라운드 작업 알림(`<task-notification>`), 시스템 알림, 다른 세션의 메시지, `claude -p`로 도는 세션의 프롬프트는 이제 `prompt` 후보가 되지 않는다.
- 수정: rework 후보가 재작업과 사람의 새 요청을 구분할 수 없던 문제. 후보 요약 끝에 직전 사람 요청(`직전 요청: "..."`)을 붙이고, `/bake-retro`가 새 요청으로 보이는 후보를 알려 준다.
- 수정: `/bake-retro`의 Drop이 회고 중 새로 생긴, 사람이 보지 않은 후보까지 닫던 문제. 이제 처음 보여 준 목록에서 고르지 않은 후보만 닫는다.
- 그대로: 이미 쌓인 후보는 자동으로 닫히지 않는다.

## 0.7.10 (2026-11-25)

- 수정: factory floor가 열린 동안 10초마다 오는 floor 갱신이 쌓여, 세션의 tool call과 prompt가 그 갱신을 다 기다린 뒤에야 진행되던 문제. 이제 다른 갱신이 도는 중에 온 prompt, tool call, turn은 기다리지 않고 넘어가고, 그사이 floor 갱신은 버린다. 한 단계가 실패해도 pane은 직전 화면을 그린다.
- 수정: 공백뿐인 `BAKE_PROJECT`는 설정하지 않은 것으로 본다. 모르는 `--project`의 오류 글이 모든 명령에서 같다(`run bake once inside its repository`).
- 바뀜: 내부 코드 구조를 기능별로 나눴다(D117). 명령 이름, 플래그, 출력, 파일 형식은 그대로다. 구조 경계는 새 명령 `bake check-arch`가 검사한다.
- 문서: 문서와 시험에서 특정 팀 스킬 이름을 빼고 "프로젝트 스킬"로 쓴다. 스킬 이름이 바뀌면 `bake adapter approve --skill <새 이름>`으로 adapter만 고친다.

## 0.7.9 (2026-11-24)

- 수정: 프로젝트 스킬 이름이 Claude Code 내장 스킬과 겹치면(`ship` 등) `/bake`의 위임이 내장 스킬로 가서 사용법만 찍고 멈추던 문제. 저장소에 `.claude/skills/<skill>/SKILL.md`가 있으면 `bake doctor`가 그 파일을 알려 주고, `/bake`는 `Skill` 대신 그 파일을 읽어 따른다.
- 추가: `bake adapter approve --skill <name>`으로 adapter에 프로젝트 스킬을 등록하거나 이름을 바꾼다. 시작 규칙 두 개와 검증 단계 규칙, 기본 graph를 써 준다. 나머지 단계 규칙은 그대로 둔다.
- 추가: pane의 Files가 작업 문서를 `Task`, `Spec`, `Project`, `Delivery` 묶음으로 모아 보인다. 파일은 Open·Reveal, 폴더는 Show in Finder로 연다. 같은 목록을 `bake task docs <task-id>`로도 본다.
- 추가: `bake adapter approve --layout`, 그리고 skill adapter에 `layout`과 `artifacts`가 없으면 `bake doctor`가 pane에 spec 문서가 나오지 않는다고 알린다.
- 수정: 프로젝트 스킬 작업의 Spec과 Tasks가 pane에서 열리지 않던 문제(artifact 줄의 상대 경로를 저장소 루트 아래로 읽는다). 어두운 테마에서 원격 pane 글자가 사라지던 문제.

## 0.7.8 (2026-11-23)

- 수정: gh가 볼 수 없는 저장소의 상태 알림이 "브랜치가 없어졌다"(branch-gone)로 닫힐 수 있던 문제. 저장소가 보일 때만 브랜치가 없어졌는지 판단한다.

## 0.7.7 (2026-11-23)

- 수정: floor의 `Open in Terminal`과 알림 클릭이 대화형 작업을 열 때 그 작업을 잡은 세션을 잇지 않고 새 `claude`를 띄우던 문제. 이제 잡은 세션을 `--resume`으로 연다.

## 0.7.6 (2026-11-21)

- 추가: factory floor에서 바로 답한다. 작업 행을 누르면 그 작업의 진행이 열리고(다른 프로젝트도), inbox 행을 누르면 본문, bake가 권하는 선택과 근거, 선택지와 동작 버튼이 펼쳐진다. 누르면 bake 명령이 실행되고 floor가 곧바로 다시 그려진다(D108, D109). 휴대폰에서 누르면 Mac에서 실행하기 전에 한 번 더 확인한다(D110).
- 추가: `bake inbox plan <item>`(항목마다 할 일과 권장 선택, `/bake-retro`도 같은 규칙을 쓴다), `bake inbox prune [--apply]`(쌓인 상태 알림 정리), `bake inbox --proposals`, `bake open <task> --terminal`(Terminal 새 창에서 세션 잇기).
- 추가: pane의 Files에서 로컬 파일을 기본 앱으로 열거나 Finder에서 본다(Open, Reveal). 휴대폰 화면에는 없다(D112).
- 추가: 막는 항목의 알림을 누르면 그 작업의 세션을 Terminal에서 잇거나 Claude를 앞으로 띄운다. `bake setup`을 한 번 다시 실행하면 알림 전용 applet이 생긴다(D113).
- 수정: 끝난 일의 inbox 항목이 쌓이던 문제. `tick`이 PR이 병합·종료된 상태 알림, 같은 원인의 이전 알림, 원격과 checkout 어디에도 없는 브랜치의 알림을 닫는다. 개선 제안은 사람이 정하고, `gates`·`improve` 명령이 자기 항목을 닫는다(D99–D104).
- 수정: 활성 gh 계정이 볼 수 없는 저장소의 PR 상태를 묻지 못하던 문제. 로그인된 다른 계정으로 다시 묻는다(D102).
- 수정: 대화형 handoff가 작업 없는 inbox 항목과 알림을 남기던 문제. 세션이 잡은 작업이 있을 때만 항목을 쓴다(D98).
- 수정: floor와 `bake tasks`가 같은 작업을 다르게 보이던 문제. 끝난 대화형 작업은 보관하고, 3일 멈춘 작업은 끝났는지 묻는다. launchd가 없는 프로젝트도 다른 프로젝트의 `tick`이 돌본다(D105–D107).
- 수정: 대화형 spec gate와 adapter gate에서 승인하면 hook이 `bake spec mark`·`bake adapter approve`를 실행한다. 모델이 명령을 빠뜨려 기록이 어긋나지 않는다(D111).

## 0.7.5 (2026-11-13)

- 수정: 프로젝트 스킬에서 spec을 쓰기 전에 노트 파일 하나만 써도 pane이 직행·구현으로 보이던 문제. adapter 규칙에 `field: file_path` 조건을 넣어 노트·조사·spec 폴더를 뺄 수 있다(D94).
- 추가: adapter `graph.cycles`. 여기 적은 되돌아감(예: wave마다 accept → implement)은 rework로 세지 않는다(D95).
- 추가: 규칙의 `force_route`에 경로 목록을 줄 수 있다. 그 경로일 때만 덮어써서, 직행에서 설계 먼저로 올라간 실행은 경로가 바뀌고 조사 먼저는 그대로다(D97).
- 수정: Claude Desktop에서 fork한 세션의 pane이 비어 있던 문제. fork한 세션은 첫 도구 호출에서 원래 세션의 작업을 이어받는다(D96).

## 0.7.4 (2026-11-12)

- 수정: GitHub remote(origin)가 없는 저장소에서 `bake adapter approve`한 adapter가 골라지지 않아 `bake verify`가 "no verify.command"로 실패하던 문제. 이제 adapter `match.path`(저장소 폴더의 절대 경로)로 고른다. `bake adapter infer`가 이 값을 쓰고, 예전에 `match` 없이 써진 adapter는 `bake adapter approve`를 다시 하면 채워진다.
- 수정: `specs_dir: "."`이나 `./{id}.md`처럼 폴더 이름이 없는 위치는 검증 오류다. 전에는 무인 실행이 저장소 전체를 고칠 수 있었다.
- 바뀜: adapter에 그런 `specs_dir`이나 `layout`이 있으면 그 adapter를 읽지 않는다. `bake doctor`나 `bake adapter validate`로 확인하고 `docs/specs`처럼 폴더 이름으로 시작하게 고친다.

## 0.7.3 (2026-11-12)

- 추가: spec 블록 형식. 결정·불변 조건·수용 조건·실패·위험·사실·질문이 각각 `### D17. 제목` 블록이고, 관계는 `basis`·`depends`·`covers`·`replaces` 필드에만 적는다. 기존 spec과 `docs/SPEC.md`는 그대로 읽힌다.
- 추가: `bake spec check`(관계가 빠진 spec을 오류로 막음), `bake spec index`(색인과 바뀐 블록에 기대는 블록 "다시 확인"), `bake spec show`(구현 에이전트용 관계로 닫힌 조각), `bake spec impact`(다른 spec까지 영향받는 블록), `bake spec evidence`(리뷰 기록에서 수용 근거 채우기). `/bake`는 spec gate 전과 구현 전에 check를 돌린다.
- 추가: adapter `layout`. spec·task·research 위치를 경로 틀로 적는다(예: 평평한 `docs/design/specs/{id}.md`). `bake adapter infer`가 기존 파일 모양으로 초안을 내고, `bake adapter approve --named main=docs/SPEC.md`로 별칭을 적는다.
- 바뀜: 새 버전의 첫 세션(또는 `bake setup`)이 `specs_dir`만 있는 adapter를 같은 위치의 `layout.spec`으로 옮긴다. 손댈 것은 없다. 프로젝트 스킬 adapter와 `bake dev` 세션에서는 옮기지 않는다.
- 바뀜: task 파일은 `acceptance` 대신 `units`(블록 ID)를 쓰고, `checks`는 테스트 파일 경로다. reviewer는 수용 근거를 보고서의 `## 수용 근거` 절에 쓴다. 근거 값만 바뀐 커밋은 리뷰와 검증을 다시 돌리지 않는다.

## 0.7.2 (2026-11-11)

- 추가: `bake doctor`가 이 저장소에서 bake가 켜져 있는지 `enabled` 줄로 보인다(`yes (user)`, `unset`, `NO: project settings turn off bake@bake`). 꺼져 있으면 `fix` 줄에 `claude plugin enable bake@bake --scope local`을 알려 준다. 팀 저장소 `settings.json`이 bake를 끄면 user 범위로 설치해도 hook과 pane이 돌지 않던 문제를 찾아 준다.
- 추가: `.worktreeinclude`가 있는데 `.claude/settings.local.json`이 거기 없으면 `worktrees` 줄이 새 worktree가 bake 없이 시작한다고 알린다.
- 바뀜: `/bake-setup`이 `enabled`가 `NO`이면 위 명령과 `/reload-plugins`를 사람에게 전한다. bake는 settings 파일을 읽기만 하고 쓰지 않는다.

## 0.7.1 (2026-11-11)

- 추가: `/bake-pane`을 부르면 이 프로젝트에서 다른 세션이 돌리는 열린 작업이 버튼 목록(`Other open tasks`)으로 보인다. 내 차례인 작업이 맨 위에 온다. 하나를 누르면 그 작업의 workflow 그림을 보기 전용으로 보고, `← This session`으로 돌아온다. 고르기는 이 세션의 작업 묶음을 바꾸지 않는다.
- 추가: `/bake-floor`가 작업마다 두 줄 진행 요약(spec 제목, 지금 단계, `step n of m`, `⏸ YOUR TURN`, `tasks k of n`)을 보이고, 멈춘 작업과 답을 기다리는 작업을 맨 위에 둔다.
- 추가: `bake task files <task-id> [--spec <spec-id>] [--done <file>]`. task 파일 전체 수와 끝난 이름을 작업 기록에 남긴다. `/bake`가 작업을 나눈 뒤와 결과를 받아들일 때마다 부르고, 무인 실행도 이 명령은 부를 수 있다.

## 0.7.0 (2026-11-10)

- 바뀜: 프로젝트 스킬이 지정된 저장소(adapter에 `skill`이 있음)에서 `/bake`를 부르면 bake 절차를 진행하지 않고 그 프로젝트 스킬로 요청을 넘긴다. `bake doctor` 마지막 줄이 `→ 이 저장소는 /<skill> 흐름으로 진행한다.` 지시를 보인다. 위임 호출이 실패하면 보고하고 멈춘다.
- 추가: adapter 선택 필드 `artifacts.spec`, `artifacts.tasks`. 프로젝트 스킬이 쓴 spec 파일과 작업 파일 폴더를 bake 작업에 연결하고, `bake task list`가 그 경로를 보인다.
- 추가: 프로젝트 스킬 세션에서 bake 절차와 프로젝트 절차가 섞이면(tasker 없이 implementer 두 번, 승인 뒤 spec을 고치고 tasker 없이 구현) inbox에 막지 않는 `mixed-flow` 경고를 한 건 남긴다.
- 추가: `bake task list`가 push·PR 없이 12시간 넘게 멈춘 열린 작업에 `정리 필요: bake task end <id> abandoned`를 보인다.

## 0.6.3 (2026-11-05)

- 바뀜: `/bake`는 작업량에 맞춰 subagent를 쓴다. direct 경로와 작업이 하나뿐인 wave는 메인 세션이 직접 구현하고, 작업이 둘 이상인 wave만 implementer를 띄운다. implementer와 research 에이전트는 한 번에 셋까지 띄운다.
- 바뀜: 병렬 구현 뒤 accept 단계에서 바뀐 파일이 작업의 `files`와 spec 폴더 안에 드는지 확인한다. 같은 test helper, fixture, package manifest, lockfile을 쓰는 작업은 한 wave에 들어가지 않는다.
- 바뀜: reviewer가 지적마다 `막음` 또는 `참고`를 붙인다. 스타일 같은 `참고`는 수정 요구 판정을 만들지 않고, `/bake`는 `막음`만 고친다.
- 바뀜: 승인된 작업 분해안을 brief 옆 `breakdown.md`에 남긴다. 다른 세션으로 넘겨도 분해 질문을 다시 묻지 않고 이어 간다. 이어 쓸 수 없는 tasker나 reviewer는 새로 띄운다.
- 바뀜: `bake-tasker`는 sonnet 모델로 돌고, `bake-reviewer`는 재리뷰 사이 prompt cache를 1시간 유지한다.

## 0.6.2 (2026-11-02)

- 바뀜: `/bake`의 승인 질문(spec 승인, 열린 질문의 추천, 위치 선택, 구현 시작)이 정해진 순서로 나온다. 정할 것 한 문장, 배경 2–3줄, 사용자에게 바뀌는 것, 결과로 쓴 위험, 고르면 하는 일과 잃는 것을 담은 선택지 순서다. 질문 하나에 결정 하나만 담고, 내부 코드나 명령 이름은 필요할 때만 뜻과 함께 쓴다.
- 바뀜: 사람이 gate 질문에 답하지 않거나 질문이 어렵다고 하면, `/bake`는 같은 질문을 되풀이하지 않는다. 어려움이 드러난 부분을 한 줄로 말하고 질문을 처음부터 다시 쓴다. 결정이 여러 개 섞였으면 나눠서 하나씩 묻는다.

## 0.6.1 (2026-10-30)

- 수정: adapter의 프로젝트 스킬(예: 팀의 workflow 스킬)로 시작한 세션도 작업에 묶인다. 스킬이 spec이나 구현 단계에 들어서면 bake가 작업을 만들고, pane에 `Task:` 줄과 Files가, PR을 연 뒤에는 브랜치와 PR이 보인다. 전에는 이런 세션의 pane이 예전 모양 그대로였다. 질문만 하고 끝난 실행은 작업을 만들지 않는다.
- 바뀜: 같은 세션에서 프로젝트 스킬을 다시 시작하면, PR 없이 끝난 이전 자동 작업은 닫혀 factory floor에서 빠진다. PR이 병합되거나 병합되지 않고 닫혀도 보관된다. 프로젝트 스킬 세션에는 `Spec:` 줄이 없다.

## 0.6.0 (2026-10-30)

- 추가: 새 hook `candidate.record`가 교정 후보를 `~/.bake/<project>/candidates.jsonl`에 남긴다. 추천과 다른 gate 답, 되돌아간 단계, reviewer의 수정 요구 판정, 사람의 중단, 부정이나 방향을 바꾸는 프롬프트가 후보가 된다. 후보는 교정이 아니며 사람이 고른 것만 교정이 된다.
- 추가: `bake retro candidates`가 열린 후보를 보여 주고, `bake retro triage`가 고른 후보를 교정으로 잇거나 버린다. `/bake-retro`는 observer 전에 후보를 고르는 단계를 거치고, 지난 개선을 보고한다.
- 바뀜: `/bake`의 gate 질문은 질문 창 하나만 읽어도 답할 수 있게 쓴다. 무엇을 정하는지, 배경, 답이 바꾸는 것을 담고, 대화에서 붙인 이름(`조건A` 같은 것)은 처음 나올 때 뜻을 함께 쓴다. spec의 Open decisions도 같은 내용을 담는다.

## 0.5.1 (2026-10-29)

- 추가: 작업에 spec이 있으면 pane의 Task 줄 위에 `Spec: <spec 제목>`이 보인다. 제목은 spec.md의 첫 `# ` 줄이고, 없으면 spec id다.
- 바뀜: Desktop·VS Code pane의 Files가 칩 목록으로 보인다. 칩마다 종류 배지(`MD`, `DIR`, `GIT`, `PR`), 이름, 보조 글이 있고, 마우스를 올리면 복사 아이콘(PR은 여는 아이콘도)이 나온다.
- 수정: Files의 자료를 누르면 복사 결과를 toast로 알린다(`Copied Spec path: ~/…`, 실패하면 이유와 경로). 전에는 눌러도 아무 반응이 없었다.
- 수정: `/bake-floor`를 연 뒤 `/bake-pane`을 실행하면 "no command.run hook answered it"가 나오던 문제를 고쳤다. 두 명령은 이제 결과를 한 줄로 답한다.

## 0.5.0 (2026-10-28)

- 추가: pane이 되돌아가는 흐름을 그린다. 리뷰나 검증에서 돌아와 고치는 중이면 "rework after Code review, round 1 of 3"처럼 어디서 몇 번째로 돌아왔는지 보이고, 재리뷰는 Code review 줄에 "round 2"로 보인다. PR을 연 뒤 CI나 리뷰 의견을 고치는 것도 "rework after Handoff"로 보인다.
- 추가: `bake handoff`가 멈추면 pane이 "YOUR TURN · Handoff stopped"와 멈춘 이유를 보여 준다. 다시 시도해 PR이 열리면 "Review and merge"로 바뀐다.
- 추가: pane 아래 Files 목록에 작업 기록 폴더, spec, brief, tasks, 브랜치, PR 링크가 보인다.
- 추가: adapter `graph.rework`(선택)로 허용할 되돌아감과 횟수 상한을 정할 수 있다. 목록 밖의 되돌아감은 `?`로 보인다. 쓰지 않으면 모든 되돌아감을 그대로 받는다.
- 수정: 실패한 명령(exit 2인 `bake handoff` 등)의 결과도 단계 판별에 쓴다. 전에는 멈춘 handoff가 pane에 드러나지 않았다.

## 0.4.0 (2026-10-27)

- 추가: spec 작성 중 세션이 끝나도 이어 쓴다. `/bake`가 dispatch 입력을 `brief.md`에 남기고, specifier는 절 뼈대를 먼저 쓴 뒤 절마다 저장한다. 새 세션은 `bake task bind`가 출력하는 `spec: <spec-id>` 줄로 spec을 찾아 첫 미완 절부터 이어 간다.
- 추가: `/bake-retro`가 `bake gates propose`를 돌려 gate 자동 승인 제안을 하나씩 묻고, 고르면 `bake gates accept|revert`까지 한다.
- 추가: reviewer가 spec의 수용 조건마다 근거를 적고 `수용 근거: k/n` 줄을 남긴다. 근거가 모자라면 Ready로 기록되지 않아 PR이 열리지 않는다.
- 추가: user 모드(spec이 `$BAKE_HOME`에만 있음)에서 PR 본문에 spec 요약(문제, 의도, 결정과 이유, 수용 조건과 근거)을 넣는다.
- 바뀜: spec은 Problem과 Intent를 따로 둔 9개 절, task 파일은 `goal`을 포함한 8개 항목으로 쓴다. implementer dispatch에 task의 goal이 들어간다. 이미 쓴 spec과 task 파일은 그대로 읽는다.
- 바뀜: interview gate는 더는 자동 승인되지 않는다. adapter `gates.auto_approve`에 interview를 넣어 두었다면 `bake gates revert interview`로 지운다.
- 수정: `bake spec new`가 `research/`와 `tasks/` 폴더도 만든다(전에는 경로만 출력했다).
- 수정: bake 저장소 자신에 adapter가 있어도 `bake check-core`가 bake의 이름을 프로젝트 이름으로 막지 않는다.

## 0.3.2 (2026-10-26)

- 추가: MIT 라이선스(`LICENSE`, `plugin.json`의 `license`)와 플러그인 아이콘(`.claude-plugin/icon.png`). 플러그인 동작은 0.3.1과 같다.

## 0.3.1 (2026-10-26)

- 바뀜: `bake doctor`가 맨 위에 버전(`bake 0.3.1`)을 보여 주고, 항목을 이 PC와 이 프로젝트 두 묶음으로 정렬한다. 홈 폴더 아래 경로는 `~`로 줄인다. 항목과 문구는 그대로다.

## 0.3.0 (2026-10-26)

- 추가: 대화형 `/bake`도 작업 기록을 남긴다(D45). `bake task new|bind|unbind|end|list`. 다른 세션이 `bake task bind <id>`로 같은 작업을 이어 쓴다.
- 추가: spec 하나가 폴더 하나다(`specs/<날짜>-<slug>/`). `bake spec new|mark|list`로 상태와 PR을 기록한다(D44).
- 추가: 첫 `/bake`의 adapter 승인에서 검증 명령, spec 위치(user 또는 project), 무인 실행 세 가지를 묻는다. `bake adapter approve`가 답을 플래그로 받는다.
- 추가: `tick`이 하루 한 번 다시 만들 수 있는 파일(`state/`, `verify/`, `tick.log`)만 정리한다. 기록과 사람의 결정은 지우지 않는다.
- 추가: `bake remove --purge`가 지우기 전에 사람이 만든 파일의 경로와 개수를 보여 준다.
- 바뀜: pane은 세션이 아니라 작업 기록을 그린다. 다른 세션이 이어 간 작업은 `Continued in session …`으로 보이고, 전체는 `/bake-floor`에서 본다.
- 바뀜: 회사 문서(Jira, Confluence)는 본문을 옮기지 않고 출처 링크와 요약만 남긴다.
- 수정: pane이 adapter를 `~/.bake/adapters`에서 읽는다. 전에는 모든 프로젝트에 기본 그래프를 썼다.
- 수정: `tick`이 대화형 작업을 실패로 보지 않고 `manual`로 둔다.
- 문서: README에 pane 화면, 3단계 설치, Project Configuration, 시나리오 6개.

## 0.2.3 (2026-10-23)

첫 태그 배포다. 플러그인 동작은 0.2.2와 같다.

- 문서: 영문 README와 한국어 README(`README-ko.md`), 구조·작업 흐름·스킬별 흐름 그림, 사용 예.
- 문서: 사용자 문서는 `/bake` 기준으로 설명한다. 다른 workflow 스킬을 따라가는 adapter는 고급 기능으로 한 줄만 남겼다.
- 문서: 버전 관리와 배포 순서(`docs/PUBLISH.md`), 이 변경 기록.

## 0.2.2 이전

태그 없이 배포했다. 주요 변경은 git 기록에 있다.

- 0.2.2: pane 리뷰 지적 반영. 터미널 줄바꿈, 밝은 테마 대비, 재작업 표시, PR이 열리면 handoff가 내 차례가 된다.
- 0.2.1: pane을 다시 그렸다(지금 카드, 경로와 step N of M, 다섯 묶음, 내 차례 표시).
- 0.2.0: marketplace 한 줄 설치, `bake setup`·`bake remove`, adapter를 `~/.bake/adapters`로.
