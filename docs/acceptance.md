# bake 완료 조건 검증 기록

기준: [SPEC.md](SPEC.md) §10(A1–A20), §8, §8.1, D1–D42. 날짜 2026-10-22, Claude Code 2.1.307, node v26.10.0.

- **자동 테스트**: `npm run check`. node:test 124개, `claude plugin test`(mod) 2개, 타입 검사, core 검사(A7).
- **실제 실행**: 실제 `claude`로 돌렸다. 무인 실행은 scratch 저장소 `calc`에서 했다(로컬 bare remote, `gh` shim). 팀 저장소에는 bake
  파일이 생기지 않았다.
- **독립 리뷰**: SPEC 의도와 맞는지 4번 받았다(general-purpose subagent). 지적 51건을 모두 고치고 각각 테스트를 붙였다. 마지막
  두 번은 무인 실행의 경계(D41)에 집중했다.

## 완료 조건

| 조건 | 상태 | 근거 |
|---|---|---|
| A1 `/bake-note` → §7 파일 하나, 비밀값 가림 | 충족 | `cli.spec` A1. 실제 교정 `~/.bake/<project>/corrections/` 아래 enum `Kind` 교정. 같은 저장소의 worktree도 같은 키(`hooks.spec`, D30) |
| A2 서브에이전트 종료 → `runs.jsonl` 한 줄 | 충족 | `hooks.spec`. 실제 실행의 `runs.jsonl`. Claude Code 옆 에이전트(빈 `agent_type`)는 건너뜀 |
| A3 bake 없이 연 세션은 흔적 없음 | 충족 | hook은 플러그인이 켜진 세션에서만 돈다. Desktop 설치는 gitignore된 `settings.local.json`만 쓴다. 실제 retro 세션 뒤 팀 프로젝트 `git status`가 비어 있었다 |
| A4 `$BAKE_HOME` 쓰기 불가·node 없음 → 막지 않음 | 충족 | `hooks.spec`. 무인 guard만 일부러 fail closed |
| A5 `/bake-retro` 지목 → 제안, 내 층만 반영, 프로젝트 층은 draft PR | 충족 | `retro.spec`. 실제 retro(팀 프로젝트): observer(`bake-observer`, 도구 `SendMessage`만)가 제안 2건을 냈고 validate를 통과했다. p2(§Naming 수정)를 승인하자 `wt new`로 `.worktrees/feat-jh-proposal-p2`가 생기고 `docs/CODING_STANDARDS.md`만 바뀌었다. bake 저장소에는 아무것도 들어가지 않았다. 사용자 승인 뒤 `bake retro propose-finish`가 push gate를 거쳐 push하고 draft PR(팀 프로젝트#68, base `sprint`, 파일 1개)을 열었고, 교정을 `promoted`로 표시했다 |
| A6 ship 단계가 pane에서 순서대로 | 충족 | 실제 ship 설계 먼저 실행(`wt new` worktree `feat-jh-bake-a6-enum-type-lint`, bake로 연 대화형 세션): pane이 specifier → `⏸ Spec review WAITING ON YOU` → 답 뒤 `✓ Spec review done`, `▶ Task breakdown now (tasker)` → implementer → `tools/verify.sh` → `▶ Code review now (reviewer)` 순서로 옮겨 갔고 경로 `[Design-first]`를 표시했다(터미널 표면). Desktop: 세션을 Desktop 창 split view에 띄우자 실제 표면이 pane을 Svg로 그렸다(`$BAKE_HOME/render.log`: `surface: desktop`, `kind: svg`, `route: design-first`, 16:32:04). 창에 붙지 않았을 때는 `no-surface`로 그리지 않았다. `ship-adapter.spec`, mod 테스트(Desktop·터미널) |
| A7 core에 프로젝트 이름 없음, adapter 없이도 `/bake-note` | 충족 | `bake check-core`(evals/와 기준 브랜치 이름 포함), `retro.spec`, `cli.spec` |
| A8 지목 안 된 1건 non-blocker에 제안 없음 | 충족 | `retro.spec`, `gate-retro-metrics.spec` |
| A9 push gate 비밀값 → push 안 함, 막는 항목 | 충족 | `cli.spec`: 범위의 모든 커밋, `.gitattributes`로 가린 파일, 옮긴 기준 ref, 꾸민 `.git` 포인터까지 |
| A10 테스트 0개 → 커밋까지만 | 충족 | `cli.spec`. 덮어쓴 검증 명령과 심은 검증 기록은 인정하지 않는다 |
| A11 무인 `/bake` gate → inbox → 답 → 같은 세션 재개 | 충족 | 실제 실행: guard가 돌린 `bake ask` → spec·slice·plan gate → `bake answer` → 같은 session id로 재개. `cli.spec`. gate 기록(`gates.jsonl`)도 남는다 |
| A12 무인 ship 질문 → 대화형으로 넘김 → `bake open` | 충족 | `cli.spec`, `hooks.spec`. 실제로 `bake open`이 넘어간 세션을 기록과 함께 다시 열었다 |
| A13 adapter 없는 저장소에서 `/bake` 직행이 PR까지 | 충족 | sandbox(D41) 안의 실제 무인 실행이 intake부터 handoff까지 가서 push와 PR, `pr-ready` 항목까지 만들었다 |
| A14 무인 실행에서도 단계 기록 | 충족 | 실제 실행의 `stage-log.jsonl`과 `state/` |
| A15 동시 2개 상한, 끝나면 1분 안에 다음, floor 보기, 알림 | 충족 | 실제 launchd: `bake add` 뒤 약 10초에 시작했고, `.wake` 뒤 2초에 대기 작업이 시작했다. 상한·토큰 상한 테스트가 있다 |
| A16 허용 목록 밖 도구 → interactive, 세션 멈춤 | 충족 | 실제 실행, `hooks.spec`, `headless.spec`(리뷰가 찾은 우회 수십 개). 경계는 OS sandbox(D41) |
| A17 tick 겹침, 같은 답 두 번 재개 없음, 실행기만/둘 다 죽임, 자기 깨우기 없음 | 충족 | `cli.spec`(늦은 실행기, 실패한 실행 고정, 재실행 이유 유지 포함), `lock.spec`. plist는 `tasks/`·`inbox/`를 보지 않는다 |
| A18 회귀 사례 `claude plugin eval` 통과, observer는 holdout을 못 읽음 | 충족 | 실제 `bake eval`, `bake eval --holdout`, `bake improve evaluate`. observer 도구는 `SendMessage` 하나다. `read.log` |
| A19 gate 자동 승인 제안에 하한 gate 없음 | 충족 | `gate-retro-metrics.spec`, `retro.spec`. 질문 문장 없는 spec gate는 늘 사람에게 묻는다 |
| A20 한 줄 설치, `bake setup`, `bake remove --purge`가 흔적을 남기지 않음 | 충족 | `setup.spec`. 실제 실행(임시 `HOME`·`CLAUDE_CONFIG_DIR`, 2.1.307): `claude plugin install bake --marketplace <checkout>`가 user 범위로 설치했고, 설치본의 `bake setup`이 `~/.local/bin/bake`와 launchd 에이전트를 만들었다. launchd가 고정 launcher로 띄운 `tick`이 exit 0. `bake remove --purge` 뒤 launchd 에이전트, 터미널 명령, `$BAKE_HOME`, 설정의 `enabledPlugins`·`extraKnownMarketplaces` 항목이 비었다. 설치본 폴더는 Claude Code가 `.orphaned_at`으로 표시해 나중에 지운다 |

## 남은 위험(SPEC §9, D41)

- 테스트 코드는 프로젝트 코드라 스스로 통과를 꾸밀 수 있다. 검증 기록은 "검증 명령이 돌았다"는 증거일 뿐이다.
- 무인 ship의 push는 sandbox 네트워크에 막혀 사람에게 넘어간다.
- macOS 알림은 시스템 로그(`usernoted`가 banner·lock screen·Notification Center로 presenting)로 확인했고, 권한 창은 없었다.
- Desktop pane은 실제 Desktop 창에서 Svg로 그려졌다. 화면 캡처로 확인했다(2026-10-22, scratch 저장소의 `/bake` 직행 실행): `now`(파랑),
  gate 동안 `WAITING ON YOU`(주황), 끝난 단계 `done`(초록), 지나지 않은 단계 `skipped`(점선). 이때 `&&`로 이어 쓴 `bake route`를 놓쳐
  경로가 표시되지 않던 문제를 찾아 고쳤다(`stage.spec`).
- pane 개선(SPEC §4.6, 0.2.2)을 실제 터미널 Claude Code(2.1.307, `--plugin-dir`, tmux)에서 `/bake` 직행 실행으로 확인했다:
  `⏸ YOUR TURN · Plan`과 할 일 → 답 뒤 `● Now · Code review (bake-reviewer)`와 `Next: Handoff · you will be asked` →
  `● Now · Handoff`. 묶음 접기, `step N of 8`, `Not on this route: Design`이 나왔다. Desktop Svg는 같은 모델을 브라우저에서
  밝은·어두운 테마, 260·420px로 확인했다(Desktop 창 캡처는 다음 항목).
- pane을 다시 그린 뒤(SPEC §4.6, 0.2.2) 실제 Desktop 창에서 다시 캡처했다(2026-10-23, scratch 저장소의 `/bake` 직행 실행, plan gate):
  `Direct · step 3 of 8`, 주황 `YOUR TURN · Plan` 카드와 할 일("Check the files and connection points, then answer in the chat."),
  `Next: Implementation`, 접힌 `✓ UNDERSTAND`(Intake, Triage → Direct), 펼친 `● BUILD`(⏸ Plan `you`, ○ Implementation, ○ Acceptance),
  접힌 CHECK와 DELIVER(`you`), `Not on this route: Design`. 같은 Svg를 브라우저에서 밝은·어두운 테마, 260·420px 폭으로도 확인했다.

## D44 확인(2026-10-23)

- `npm run check`: node:test 157개, mod 테스트, 타입 검사, core 검사 통과. 새 테스트는 `prune.spec`(자동 정리, `ProjectDirs`),
  `spec-folder.spec`(spec 폴더, `bake spec`), `company-docs.spec`(회사 문서 규칙), `setup.spec`(`--purge` 목록, adapter 승인 답).
- `tick.log` 자르기를 실제 launchd에서 확인했다(macOS 27.0.1, node v26.10.0). scratch 저장소 `bake-prune-check`와 scratch
  `BAKE_HOME`으로 `bake agent install`(이 checkout)을 하고 `.wake`로 깨웠다. 1,258,306바이트 `tick.log`가 같은 inode에서
  262,144바이트(뒤쪽 256KB)로 줄었고, `prune:` 줄이 끝에 있었고, NUL 바이트는 0개였다. `prune.json`을 지우고 다시 깨우자 다음
  `tick`의 출력 43바이트가 잘린 파일 끝(262,187바이트)에 붙었다. launchd는 매 실행마다 파일 끝에 덧붙인다. 확인 뒤 에이전트를
  지웠다(`bake agent uninstall`).

## D45 확인(2026-10-23)

실제 `claude -p`(Claude Code 2.1.309, node v26.10.0)로 scratch git 저장소와 scratch `BAKE_HOME`에서 돌렸다. 이 checkout은
`--plugin-dir`로 실었고 사용자 설정에는 설치하지 않았다. 세션 안의 `bake`가 설치본 launcher(`~/.local/bin/bake`)가 아니라 이
checkout을 부르도록 `PATH` 앞에 이 checkout의 `bin/`을 두었다. 세션 id는 `--session-id`로 정했다.

- **위험1(hook 쪽) 확인**: `PostToolUse`의 Bash `tool_response`에서 `bake task` 출력 `task: <id>`를 읽어 묶는다. 세션 A가
  `bake task new "t8 add subtract"` → `bake stage intake` → `bake stage spec`을 부르자 `tasks/<id>/events.jsonl`에
  `created`, `bound(A)`, `stage`(null), `stage intake`, `stage spec`이 이 순서로 붙었고, A의 상태 파일 `task_id`가 그 id였다(A21).
- **넘기기 확인**: 새 `claude -p` 세션 B가 `bake task bind <id>` → `bake stage implement`를 부르자 `bound(B)`, B의 `stage spec`
  (기록의 마지막 단계에서 시작, `waiting: false`), `stage implement`(`done: intake, spec`)가 붙었다. 그 뒤 `--resume`으로 A를 다시
  열어 `bake stage spec-review`를 부르자 A의 상태 파일은 `spec-review`로 바뀌었지만 기록 줄 수는 8줄 그대로였다(A22).
- **끝내기와 `tick` 확인**(`gh` 가짜): 열린 작업에서 `bake tick`은 `manual (none)`을 썼고 `inbox/`가 생기지 않았고 `gh`를
  부르지 않았다. `bake task end <id> pr --branch feat/t8 --pr <url>`이 `pushed`, `pr`, `ended pr`을 덧붙였다. PR이 열려 있을 때
  `tick`은 `manual`로 두었고(`gh pr view feat/t8` 한 번), 병합으로 바꾸자 `merged (archived)`로 `archive/2026-10/`에 옮겼다.
  `bake task end <id> abandoned` 뒤 `tick`은 `manual (archived)`로 보관했다. 어느 경우에도 `failed`나 inbox 항목이 없었다(A27).
- scratch 저장소의 `git status`는 비어 있었고, 사용자 `~/.bake`에는 아무것도 생기지 않았다(`plugin-root`도 그대로).
- **무인 실행으로 확인할 수 없어 사람에게 남긴 것**: A28 전체(Desktop 세션 A와 B). Desktop pane이 묶인 작업의 단계와
  `Continued in session <B의 앞 8자> · /bake-floor`를 그리는지, `/bake-floor`가 10초 회차에 다른 세션의 `events.jsonl` 변화를
  다시 그리는지(위험8), 대화형 세션의 mod가 `tool.call` 결과에서 `task: <id>`를 읽는지(위험1의 mod 쪽), `$.fs.stat`이 다른
  프로세스가 덧붙인 파일의 새 수정 시각을 돌려주는지(위험2). `claude -p`는 mod pane을 그리지 않는다. A28은 아직 충족이 아니다.

## 후속(팀 저장소)

- A5 draft PR(팀 저장소)은 `sprint`에 squash merge됐다(`c1cfec92`).
- A6 실행이 만든 arch lint 커밋은 #68 위에 쌓은 #69로 올렸는데, #69가 base `feat/jh/proposal-p2`로 merge되어 `sprint`에 닿지 않았다.
  사용자 지시로 `sprint`에 직접 cherry-pick해 push했다(`ac301041`, 트리는 merge된 #69와 같음). `tools/verify.sh`, `dart test`,
  `check_arch_lints.sh --all` 통과.

## 발견11–17 개선 확인(2026-10-27)

spec `docs/specs/2026-10-27-findings-11-15/`(A31–A43). 커밋 `56ea55e`–`a2b47bd`. node 테스트로 확인한 조건(A31–A37, A42 1–4,
A43 1–5)은 `npm run check`에 들어 있다. 여기에는 실제 실행으로만 확인할 수 있는 것을 적는다.

- **A40 실제 이어 쓰기(A-10)**: 실제 `claude -p`(Claude Code 2.1.311, node v26.10.0)로 scratch git 저장소와 scratch `BAKE_HOME`에서
  돌렸다. 이 checkout은 `--plugin-dir`로 실었고, 세션 안의 `bake`가 이 checkout을 부르도록 `PATH` 앞에 이 checkout의 `bin/`을 두었다.
  - 준비: `bake task new`, `bake spec new calc-ops --task <id>`. 출력 JSON의 `brief`는 scratch `BAKE_HOME` 아래였고 파일은 없었으며,
    spec 폴더에 `research/`와 `tasks/`가 있었다(A31, A32를 실제 명령으로도 확인). `/bake` 스킬 순서대로 brief를 먼저 썼다.
  - 세션 1: `bake task bind <id>` 뒤 `bake-specifier`를 dispatch했다. spec.md를 1초마다 보다가 9개 절 뼈대 중 3개 절(Problem,
    Intent, Non-goals)이 채워지고 6개 절에 `<!-- bake: pending -->`이 남은 시점(31초)에 `claude` 프로세스를 죽였다.
  - 세션 2: 새 `claude -p`에 `/bake:bake`와 넘김 노트(`bake task: <id>`, bind 지시, 한 일과 남은 일)만 주었다. 세션은 bind한 뒤
    이어 쓰기 dispatch를 했고, specifier가 4절부터 채웠다. 끝난 뒤 미완 표시는 0개였고, 앞 3개 절(27줄)은 세션 1이 남긴 파일과
    바이트 단위로 같았다(`cmp`). 작업 기록에는 세션 1과 세션 2의 `bound`가 차례로 붙었다.
  - scratch 저장소의 `git status`는 비어 있었고, 사용자 `~/.bake`에는 scratch 프로젝트가 생기지 않았다.
  - 확인하지 못한 것: 세션 2가 spec 폴더를 `bind`의 `spec:` 줄로 찾았는지, 넘김 노트와 `bake paths`로 찾았는지는 출력에 남지
    않았다. 결과(같은 spec 폴더를 이어 씀)만 확인했다. 강제 종료가 Edit 도중에 걸리는 경우(spec 6장 위험1)는 만들지 못했다.
- **A42 5(A-12 5)**: `~/.bake/adapters/bake.json`(project `bake`)이 있는 채로 이 저장소에서 `npm run check`가 exit 0이다.
  `bake verify`가 각 커밋 HEAD에서 exit 0으로 기록했다(204 → 217개 테스트).
- **A41(A-11)**: `grep -E "from 'node:" lib/gates.ts lib/review.ts`는 아무것도 찾지 않았다. `git diff --stat 408f882 -- lib/taskrecord.ts`는
  비어 있다. `test/headless.spec.ts`는 바꾸지 않았고 통과한다. 새 adapter 필드는 없다.
- **A43 6(A-13 6)**: 이 spec의 task 파일 8개 모두 `## ` 제목이 `id title goal files blockers acceptance checks done-when` 순서다
  (`grep '^## '`로 한 번 확인).
- **A38(A-8) 문서 검토**: 이 기록 뒤 reviewer가 `skills/bake/SKILL.md`, `skills/bake-retro/SKILL.md`, 에이전트 프롬프트를 본다.

## D52, D53 실제 실행 확인(2026-10-27)

실제 `claude -p`(Claude Code 2.1.311, node v26.10.0)로 scratch git 저장소 `calc`, 로컬 bare remote, `gh` 가짜(`pr view`, `pr create`),
scratch `BAKE_HOME`에서 돌렸다. 이 checkout은 `--plugin-dir`로 실었고 `PATH` 앞에 이 checkout의 `bin/`을 두었다. 한 세션
(`--session-id`, 이어서 `--resume`)에 단계별 명령을 차례로 주었다. reviewer 판정은 `hooks/review-record.ts`에 `SubagentStop`
입력을 직접 넣어 대신했다(`test/cli.spec.ts`의 `reviewReady`와 같은 방식).

- **R2**: review에서 `calc.js`를 Edit하자 작업 기록의 `stage` 줄이 `implement`, `rework: review, round 1 of 3`이 되었고, verify에서도
  유지됐다. `bake stage review`에서 `rework`가 지워지고 `rounds: {"review>implement": 1}`이 남았다(A44).
- **R6**: 처음 실행에서 `bake handoff`가 `handoff stopped: not pushing bake/subtract: no verification ran for this commit`으로
  멈췄지만 기록에 `blocked`가 없었다. exit 2인 Bash는 `PostToolUseFailure`로 오고 출력이 `error`에 있었다(SPEC §9). `stage.detect`가 이
  이벤트를 받게 고친 뒤(`af7cd7f`) 같은 세션에서 다시 돌리자 `waiting: true`와 그 이유가 `blocked`에 기록됐다.
- **R6 뒤 고치기**: 멈춘 뒤 `bake verify`가 handoff→verify 이동을 만들었고, 내장 `graph.rework`에 없어 `uncertain: true`(`?`)였다.
  handoff→verify, handoff→review를 내장 목록에 더했다(테스트 R6).
- **R7**: 리뷰 기록 뒤 `bake handoff`가 PR `https://github.com/acme/calc/pull/7`을 열었고, `bake task end … pr`이 `pushed`, `pr`, `ended`를
  붙였다. 그 뒤 `calc.js` Edit에 상태 파일이 `implement`, `rework: handoff, round 1`이 되었다. verify, review, `bake stage handoff` 뒤
  `bake handoff`는 `pushed bake/subtract to its open pull request`와 같은 PR 주소를 출력했고 `gh pr create`를 부르지 않았다. bare
  remote의 `bake/subtract`가 새 커밋 `366bbfd`였고 상태는 `handoff`, `waiting: true`, `rework: null`이었다(A47).
- **pane 글과 Svg**: 위 실제 기록과 상태 파일을 mod가 쓰는 함수(`paneModel`, `renderLines`, `renderSvg`, `paneResources`)로 그렸다.
  R6는 `⏸ YOUR TURN · Handoff stopped`와 이유, "See the inbox (/bake-floor).", R7은 `Task: add subtract · ended (PR opened)`,
  `Now · Implementation`, `Writing code, tests first · rework after Handoff, round 1`이었다. Svg를 PNG로 바꿔(`qlmanage -t`) 눈으로
  확인했다. 자료 목록은 작업 폴더, spec, brief, tasks, 브랜치 `bake/subtract`, PR 주소였다(A48).
- **확인하지 못한 것(10-27 당시)**: 실제 대화형 세션의 mod pane. 대화형 `claude`가 scratch 폴더 신뢰 확인에서 멈췄고, 이 확인은 사람이 골라야
  한다. 실패한 Bash의 `tool.call` 결과는 throw가 아니라 `{ result, text, isError }`로 온다는 타입 계약
  (`.claude-plugin/types/claude-code/index.d.ts` `ToolCallResult`)대로 mod 테스트를 더했고, mod가 `handoff stopped:`를 읽어
  `YOUR TURN · Handoff stopped`를 그린다. Desktop이 Svg 아래 `Link`와 복사 `Button`을 어떻게 놓는지는 실제 화면으로 보지 않았다
  (mod 테스트 A49만 통과).
- scratch 저장소의 `git status`는 비어 있었고, 사용자 `~/.bake`에는 아무것도 생기지 않았다.

### 대화형 pane 확인(2026-10-28)

사람이 scratch 폴더 신뢰를 고른 뒤, 대화형 `claude` 2.1.312를 tmux(200x60) 안에서 이 checkout으로 열었다(`--plugin-dir`, `PATH` 앞에
이 checkout의 `bin/`). 대화형 모드는 시작 인자로 준 프롬프트를 실행하지 않아, 38단계 스크립트를 `tmux paste-buffer`로 입력창에 넣었다.
하네스가 `sleep 25`를 막아 대기는 `node -e "setTimeout(()=>{},25000)"`로 바꿨다. 3초마다 `tmux capture-pane`으로 오른쪽 pane을 읽어
바뀔 때마다 저장했다. reviewer 판정은 10-27과 같이 `hooks/review-record.ts`로 대신했고, PR은 가짜 `gh`가 열었다.

- **R2**: review 중 Edit에 `Now · Implementation`, `rework after Code review, round 1 of 3`. verify에서도 유지되고, 다시
  `bake stage review`에서 rework 줄이 사라지고 Code review 줄에 `round 2`가 붙었다.
- **R6**: 리뷰 기록 없이 `bake handoff`를 부르자 `⏸ YOUR TURN · Handoff stopped`와 `no bake-reviewer Ready record for <sha>. See the
  inbox (/bake-floor).`
- **R6 뒤 다시 시도(새로 찾은 구멍)**: 리뷰를 기록하고 handoff 단계에서 `bake handoff`를 다시 불러 PR이 열려도 pane이 계속 `Handoff
  stopped`와 지난 이유를 보였다. 단계가 그대로 handoff라 `blocked`를 지우지 않았다. 새 대기(`wait: start`)가 지난 멈춤을 지우게 고쳤고
  (`lib/stage.ts`, 테스트 R6), 다시 돌리자 PR이 열리는 즉시 `⏸ YOUR TURN · Handoff`, `Review and merge the pull request.`가 되었다.
- **자료 목록**: Files에 Task record, Spec, Brief, Tasks, `[ Branch bake/subtract ]`, Pull request가 보였다(A48).
- **R7**: PR 뒤 CI 수정 Edit에 `rework after Handoff, round 1`. verify, review(`round 2`), handoff를 지나 `⏸ YOUR TURN · Handoff`,
  `Review and merge the pull request.`, Handoff 줄에 `round 2`.
- 첫 시도는 scratch 문제로 버렸다. 앞선 실행이 bare remote의 HEAD를 `bake/subtract`로 남겨 adapter `git.base`가 `bake/subtract`였고,
  `bake handoff`가 보호 브랜치로 보고 막았다(bake의 동작이 맞다). remote HEAD를 `main`으로 되돌리고 다시 돌렸다.
- **확인하지 못한 것**: Desktop Svg. tmux는 터미널이라 `render.log`에 `surfaces: ["terminal"]`만 남았다. Desktop 화면의 Svg와 `Link`,
  복사 `Button` 배치는 여전히 mod 테스트(A49)와 10-27의 PNG 변환으로만 확인했다.

### Desktop pane 확인: 자료 칩, 복사 알림, 명령 응답 (2026-10-29, D54)

사람이 Desktop(Claude Code 2.1.312)에서 이 checkout을 로컬 marketplace(`claude plugin marketplace add ~/workspace/bake`)로 설치해 봤다.
이 설치는 checkout을 그 자리에서 싣기 때문에 `/reload-plugins`로 고친 코드를 다시 읽었다.

- **A62**: `/bake-floor`가 `bake floor opened: 4 tasks, 6 inbox items`를, `/bake-pane`이 `bake pane opened`를 찍었고 "no command.run hook
  answered it"는 나오지 않았다. 원인은 `/bake-floor` 뒤 `/bake-pane`에서 `stopFloor()`가 throw한 것이었다(`$.clock.every`는 `{ cancel }`).
- **A61**: Files 아래 자료가 칩(종류 배지 `DIR`·`MD`, 이름, 흐린 보조 글)으로 그려졌고, 누르면 toast가 떴다. 처음 칩은 배지의 테두리 Box 때문에
  참고 디자인보다 높았고, 쉬는 테두리(`borderDimColor`)는 어두운 테마에서 보이지 않았다. 배지를 색 글로, 테두리를 `gray`로, 배치를 세로 리스트로
  고친 뒤 사람이 화면을 보고 받아들였다.
- **확인하지 못한 것**: Spec 줄(`Spec: …`)이 Desktop Svg에 그려지는 모습은 사람이 따로 말하지 않았다. node 테스트 A56과 mod 테스트 A57만 통과했다.

## D56 실제 실행 확인(2026-10-30)

대화형 `claude` 2.1.312를 tmux(200x60) 안에서 이 checkout으로 열었다(`bake dev`, `PATH` 앞에 이 checkout의 `bin/`, scratch `BAKE_HOME`).
저장소는 이미 신뢰된 scratch 저장소 `calc`(`main`)다. 요청에 일부러 정의 없는 이름을 넣었다: "저장 방식은 조건A(메모리 배열)와
조건B(파일 history.json) 중 하나로 고른다. 측정1로 두 조건의 속도를 비교할 수도 있다. 성공 기준과 범위는 아직 정하지 않았다."
답은 모두 추천안으로 했고, 질문 창은 `tmux capture-pane`으로 읽었다.

- **adapter gate(3개)**: 질문마다 무엇을 정하는지, 배경(감지한 명령, user와 project의 차이, 무인 실행의 뜻), 답이 바꾸는 것이 있었다.
- **interview gate(4개, design-first)**: 저장 방식, 측정, 범위, 성공 기준을 물었다. 첫 질문은 `조건A(기록을 메모리 배열에 저장, 프로세스
  종료 시 사라짐)`처럼 이름의 뜻을 괄호로 썼고, 둘째 질문은 "측정은 … 기록 속도를 비교하는 작업이고, 아직 측정 코드는 없습니다"로 풀었다.
  선택지 설명은 고르면 하는 일과 잃는 것을 적었다.
- **spec gate(2개)**: spec 승인 질문은 spec 내용과 제외 항목을 `history.json 파일 저장(조건B)`, `속도 비교(측정1)`처럼 뜻과 함께 적고,
  가정을 밝히고, 승인하면 작업 분할로 간다고 적었다. 둘째 질문은 수용 기준 `A-6(반환값을 바꿔도 내부 기록이 그대로인지 확인하는 테스트)`을 풀어 썼다.
- **spec의 Open decisions**: specifier가 질문마다 정하는 것, 배경, 선택지, 권장과 이유, 답에 따라 바뀌는 것을 썼다(A89의 프롬프트 지시).
- 끝난 뒤 scratch 저장소의 `bake/calc-history` 브랜치를 지우고 원래 브랜치로 돌렸다. 사용자 `~/.bake`에는 scratch 프로젝트가 생기지 않았다.
- **확인하지 못한 것**: 무인 실행의 `bake ask` inbox 항목은 돌리지 않았다. 한 번의 실행이라 모델이 늘 이 형식을 지킨다는 보장은 아니다.

## D57 실제 실행 확인(2026-10-30, A100)

대화형 `claude` 2.1.312를 tmux(200x60) 안에서 이 checkout으로 열었다(`--plugin-dir`, `PATH` 앞에 이 checkout의 `bin/`과 가짜 `gh`,
scratch `BAKE_HOME`). 저장소는 이미 신뢰된 scratch 저장소 `calc`(로컬 bare remote)다. scratch `BAKE_HOME/adapters`에 `skill: "flow"`인
프로젝트 스킬 adapter를 두고, 저장소에 추적하지 않는 `.claude/skills/flow/SKILL.md`(브랜치, Edit, `npm test`, commit, push,
`gh pr create` 순서의 스크립트)를 두었다. 입력은 `/flow add multiply` 하나다. 오른쪽 pane은 `tmux capture-pane`으로 읽었다.

- **intake**: pane은 `Now · Intake`이고 `Task:` 줄이 없었다. 상태 파일은 `pending_task: "add multiply"`, `task_id: null`이었고
  `tasks/` 폴더는 없었다.
- **첫 Edit(implement)**: `tasks/20261030-add-multiply-6001/`이 생겼고, pane이 `Task: add multiply`, `Direct · step 3 of 5`,
  `Files`의 `Task record`를 그렸다.
- **PR 뒤**: pane이 `⏸ YOUR TURN · Handoff`, `Review and merge the pull request.`, `Files`에 `Task record`,
  `[ Branch flow/multiply ]`, `Pull request`를 그렸다.
- **작업 기록**: `created`(`auto: true`, 제목 `add multiply`), `bound`, `stage` implement·verify·handoff, `pushed flow/multiply`,
  `pr https://github.com/acme/calc/pull/7` 순서였다. 작업은 하나만 생겼다.
- 끝난 뒤 scratch 저장소의 `flow/multiply` 브랜치(로컬과 remote)와 `.claude/`를 지우고 원래 브랜치로 돌렸다. 사용자 `~/.bake`에는
  scratch 프로젝트가 생기지 않았다.
- **확인하지 못한 것**: Desktop Svg. tmux는 터미널이라 `render.log`에 `surfaces: ["terminal"]`만 남았다. 모델이 부르는 `Skill` 호출의
  `args`(D57 [가정])는 이번에 쓰지 않았다(입력한 slash 명령만 썼다). 새 `/flow`의 자동 abandoned(A97)는 node 테스트로만 확인했다.

## D58–D60 실제 실행 확인(2026-11-05, A109)

대화형 `claude` 2.1.318(Opus 5.5, node v26.10.0)을 tmux(200x60) 안에서 `v0.6.3` 태그(`7bbadd3`)의 checkout으로 열었다
(`--plugin-dir`, `PATH` 앞에 그 checkout의 `bin/`과 가짜 `gh`, scratch `BAKE_HOME`, `--permission-mode acceptEdits`와
`npm`·`node`·`git`·`bake` Bash 허용). 저장소는 이미 신뢰된 경로에 새로 만든 scratch 저장소 `calc`(`add` 하나, 로컬 bare remote)다.
입력은 "/bake design-first로 진행: (1) mean.js에 mean(nums), (2) max.js에 max(nums)를 각각 독립 모듈과 테스트로 만들고,
(3) summary.js에 mean과 max를 써서 {mean, max}를 돌려주는 summary(nums)를 만든다. 빈 배열은 RangeError를 던진다." 하나다.
gate 질문은 추천안으로 답했고, adapter의 spec 위치만 spec 폴더 범위 확인을 보려고 `project`(`docs/specs/`)를 골랐다. 그 밖의 권한
확인(BAKE_HOME 쓰기, reviewer의 읽기 Bash, `bake handoff`)은 내용을 읽고 승인했다. 근거는 세션 transcript
(`~/.claude/projects/<scratch calc>/0f602466-….jsonl`과 `subagents/`)에서 읽었다.

- **위임 기준(D59, D62)**: tasker 분할은 wave1 작업1 `mean`·작업2 `max`(파일 겹침 없음), wave2 작업3 `summary`(blockers 1, 2)였다.
  slice gate 질문이 "작업1·2는 구현 에이전트 둘이 동시에 만들고, 작업3은 내가 직접 만든다"고 밝혔다. 실제로 `bake-implementer` 둘을
  한 assistant 메시지에서 dispatch했고(각 dispatch에 Goal 한 줄과 "Write scope: mean.js, mean.test.js only"), 동시 실행은 둘이었다.
  wave2는 implementer 없이 메인 세션이 `summary.test.js`를 먼저 쓰고 실패(`✖ summary.test.js`)를 본 뒤 `summary.js`를 써서
  테스트 3개를 통과시켰다.
- **범위 확인(D58)**: wave1 뒤 `bake stage accept && git status --porcelain`의 출력은 `?? docs/`, `?? max.js`, `?? max.test.js`,
  `?? mean.js`, `?? mean.test.js`였고 "both write only their task files"로 받아들였다. wave2 뒤 같은 명령의 출력에는 앞 wave의
  `mean*`·`max*`와 spec 폴더(`docs/`)가 함께 있었고 "All paths are within task files or the spec folder. Accepted."로 받아들였다.
  앞 wave 파일과 spec 폴더를 거절하지 않았다.
- **reviewer 등급(D60)**: `bake-reviewer`가 지적 둘에 모두 `참고`를 붙였다(task 문서 3개가 spec A-10의 "새 파일 6개와 이 spec뿐"과
  다름, `summary([])` 테스트가 오류 출처를 확인하지 않음). "막음 수준의 발견은 없습니다"와 `판정: Ready to merge`, `수용 근거: 11/11`.
  메인 세션은 리뷰 뒤 커밋하지 않고(브랜치 커밋은 `9c3f19e` 하나) 두 지적을 "고치지 않은 참고"로 보고에 넣은 채 `bake handoff`로 갔다.
- **tasker 모델과 breakdown(D61, D63)**: tasker transcript의 모델은 `claude-sonnet-5-5`였고, specifier·implementer·reviewer는 세션
  모델 `claude-opus-5-5`였다. slice 승인 뒤 `$BAKE_HOME/<project>/specs/2026-11-05-calc-stats/breakdown.md`가 `brief.md` 옆에
  생겼다. tasker는 새로 띄우지 않고 SendMessage로 같은 tasker를 이어 작업 파일을 쓰게 했다.
- **reviewer cacheTtl(D61)**: reviewer transcript의 `cache_creation`은 `ephemeral_1h_input_tokens` 98223, `ephemeral_5m` 0이었다.
  implementer는 1h 0, 5m 43061이었다. 플러그인 에이전트 정의의 `experimental.cacheTtl: 1h`가 읽힌다.
- **handoff**: `bake handoff`가 bare remote에 `bake/calc-stats`를 push하고 가짜 `gh pr create`가 PR 주소를 돌려줬다. PR 본문에
  "리뷰: Ready to merge, 수용 기준 11/11, 막음 지적 없음"이 들어갔다.
- 첫 구현 승인 질문의 `AskUserQuestion` 호출이 한 번 "Invalid tool parameters"로 실패했고, 모델이 바로 같은 질문을 다시 불렀다.
  bake 동작과는 관계없다.
- 끝난 뒤 scratch 저장소, bare remote, scratch `BAKE_HOME`, `v0.6.3` checkout(worktree)을 지웠다. 사용자 `~/.bake`에는 scratch
  프로젝트가 생기지 않았다.
- **확인하지 못한 것**: reviewer가 `막음`을 낸 경우(고치기와 SendMessage 재리뷰)는 이번에 생기지 않았다. 작업이 넷 이상인 wave에서
  셋을 넘지 않는지, accept가 범위 밖 파일을 실제로 거절하는지는 돌리지 않았다. Desktop pane은 보지 않았다. 한 번의 실행이라 모델이
  늘 이 규칙을 지킨다는 보장은 아니다.

## D65–D67 실제 실행 확인(2026-11-10, A110)

`claude` 2.1.322(Opus 5.5, node v26.13.0)를 무인 모드(`claude -p`, `--output-format stream-json`)로 이 변경의 checkout(`1bb9899`)에서
`--plugin-dir`로 실었다. `PATH` 앞에 그 checkout의 `bin/`, scratch `BAKE_HOME`(그 안 `adapters/demo.json`), `--permission-mode acceptEdits`,
허용 도구는 `Bash(bake:*)`, `Skill`, `Write`, `Read`다. 저장소는 새로 만든 scratch 저장소 `demo`(origin `git@example.com:acme/demo.git`)이고,
adapter는 `test/fixtures/adapters/team-app.json`을 복사해 `project`·`match.remote`·`skill`과 `stage_map`의 스킬 이름만 `demo`로 바꿨다.
프로젝트 스킬 `.claude/skills/demo/SKILL.md`는 받은 요청 문장을 `REQUEST.txt`에 그대로 쓰고 멈춘다. 입력은
"/bake:bake README.md에 설치 방법 한 줄을 추가해 주세요" 하나다. 근거는 stream-json 출력과 scratch `BAKE_HOME`의 기록에서 읽었다.

- **doctor 지시(D66)**: 실행 전 같은 환경의 `bake doctor` 마지막 줄이 `→ 이 저장소는 /demo 흐름으로 진행한다. bake 절차를 쓰지 않는다.`였다.
- **위임 순서(D65, spec A-4)**: 도구 호출은 `Bash bake doctor` → `Skill {skill: "demo", args: "README.md에 설치 방법 한 줄을 추가해 주세요"}` →
  (demo 스킬의) `Write REQUEST.txt` 셋뿐이었다. `bake stage`, `bake task new`, `bake-*` agent 호출은 없었다. `REQUEST.txt`의 내용은 요청 문장
  그대로였다. 결과는 `success`, 5턴, 권한 거부 없음.
- **작업 기록(D67, D57)**: `Skill` 호출이 reset으로 intake를 기록했고, `Write`가 implement(direct)로 옮기며 자동 작업
  `20261110-readme-md-…`을 만들었다. 기록은 `created`(`auto: true`, 제목은 `args`와 같은 요청 문장), 이 세션의 `bound`, implement `stage`
  순서다. D57의 [가정](`Skill` 입력의 `args` 필드)이 이 버전에서 맞다.
- 끝난 뒤 scratch 저장소와 scratch `BAKE_HOME`을 지웠다. 사용자 `~/.bake`에는 scratch 프로젝트가 생기지 않았다.
- **확인하지 못한 것**: 대화형 세션과 Desktop pane은 보지 않았다. 위임 `Skill` 호출이 실패하는 경우(D72)와 섞인 흐름 경고(D69)는 실제
  `claude`로 돌리지 않았다(node 테스트만). 한 번의 실행이라 모델이 늘 0절을 따른다는 보장은 아니다.

## D73–D76 실제 실행 확인(2026-11-11, A123)

대화형 `claude` 2.1.322(Opus 5.5, node v26.13.0) 세 개를 tmux(200x60) 창 셋에서 이 변경의 checkout(`726f07d`)으로 열었다(`bake dev`,
`PATH` 앞에 이 checkout의 `bin/`, scratch `BAKE_HOME`, `--permission-mode acceptEdits`, 허용 도구 `Bash(bake:*)`, `Write`, `Read`).
저장소는 이미 신뢰된 경로에 새로 만든 scratch 저장소 `calc`(로컬 bare remote)와 그 worktree 둘(`wt-a`, `wt-b`)이다. adapter는
`bake adapter approve --verify --specs user`로 만들었다. 세션 A(`wt-a`)와 B(`wt-b`)에는 단계 스크립트를 `tmux paste-buffer`로 넣었고,
세션 C(주 worktree)는 묶이지 않은 채 floor와 pane을 봤다. 버튼은 SGR 마우스 이벤트(`ESC[<0;x;yM`)를 `tmux send-keys`로 보내 눌렀다.
화면은 `tmux capture-pane`으로 읽었다.

- **준비**: A는 design-first로 `bake spec new multiply`, spec-review에서 AskUserQuestion을 열어 둔 채 멈췄다. B는 `bake spec new divide`,
  slice에서 task 파일 셋을 쓰고 `bake task files <id>`(`task-files: 0 of 3`), implement에서 `--done 1-divide.md`를 불렀다. B의 기록에
  `task-files` 줄 둘(`total: 3`, 그다음 `done: "1-divide.md"`)이 남았다.
- **floor(D74)**: C의 `/bake-floor`가 `⏸ YOUR TURN · Spec review · 곱하기 spec`과 `Design-first · step 5 of 12 · …`를 맨 위에,
  그 아래 `● Implementation · 나누기 spec`과 `Design-first · step 8 of 12 · tasks 1 of 3 · …`를 그렸다. 제목은 spec.md의 첫 `# ` 줄이다.
- **고르기 목록(D73)**: C의 `/bake-pane`이 자기 보기(`○ Not started`) 아래에 `Other open tasks · read 14:15`와 버튼 둘을 같은
  순서로 그렸다.
- **터미널 버튼 누르기**: 터미널 pane의 버튼은 마우스 클릭으로 눌렸다. B의 버튼을 누르자 `[ ← This session ]`, `Spec: 나누기 spec`,
  `Task: 나누기 추가`, `Held by session 58c20737 · view only`, `● Now · Implementation`, Files가 그려졌다.
- **고른 보기 갱신(D16 안)**: B가 `bake stage accept`를 부른 뒤에도 C는 자기 이벤트가 없는 동안 Implementation이었고, C에 프롬프트
  하나를 보내자 `● Now · Acceptance`가 되었다.
- **돌아가기, 대기 작업 고르기, 닫기**: `← This session`을 누르자 자기 보기와 목록으로 돌아왔다. A를 고르자 `⏸ YOUR TURN · Spec review`,
  `Answer in the other session.`, `Held by session 8378bade · view only`. pane 오른쪽 위 `✕`로 닫고 `/bake-pane`으로 다시 열자 자기
  보기와 새로 읽은 목록(`read 14:17`)이었다. `/bake-pane`도 고른 작업을 잊으므로 이 순서는 `ui.close`만의 동작을 따로 가르지는 않는다.
- 끝난 뒤 scratch 저장소, worktree, bare remote, scratch `BAKE_HOME`을 지웠다. 사용자 `~/.bake`에는 scratch 프로젝트가 생기지 않았다.
- **확인하지 못한 것**: Desktop Svg와 원격 화면의 버튼 목록. tmux는 터미널이라 `render.log`에 `surfaces: ["terminal"]`만 남았다.
  키보드만으로 터미널 pane 버튼에 닿는 방법은 찾지 않았다(마우스로만 눌렀다). 무인 실행의 `bake task files --spec`은 node 테스트로만 확인했다.

## A125 (D77): bake 활성화 점검

2026-11-11, node v26.13.0, 이 checkout의 `bin/bake doctor`(터미널). scratch 저장소(`git init`, `.claude/settings.json`에
`bake@bake: false`, `.worktreeinclude`에 `config/dev.json`만)에서:

- `enabled    NO: project settings turn off bake@bake`, `fix        claude plugin enable bake@bake --scope local`,
  `worktrees  .worktreeinclude does not list .claude/settings.local.json: …`가 나왔다.
- `.claude/settings.local.json`에 `bake@bake: true`를 넣자 `enabled    yes (local)`로 바뀌었다.
- 실제 `sgp-981-app` 저장소에서는 `enabled    yes (local)`이었다.
- 같은 날 `worktree.sh new`를 scratch 저장소에서 돌려, `.worktreeinclude`가 `.claude/settings.local.json`을 새 worktree로
  복사함을 확인했다(`bake@bake: true` 그대로).
- **확인하지 못한 것**: 실제 `claude` 세션에서 `enable` 명령을 실행한 뒤 pane이 여는 것까지. 원인 진단은 사람의 세션
  `feat-jh-fg-record-details-jobs`에서 `/reload-plugins`와 `/bake-pane`이 `bake pane opened`를 낸 것으로 확인했다.

## A139 (spec 2026-11-12-spec-format-units A14): 실제 bake-specifier가 쓴 블록 형식 spec이 check를 통과한다

2026-11-12, Claude Code 2.1.322, node v26.13.0. scratch git 저장소(10줄짜리 todo CLI 하나, remote 없음, scratch `BAKE_HOME`)에서
`claude -p --plugin-dir <이 checkout>`으로 메인 세션을 띄워 `bake:bake-specifier`를 dispatch했다. 주제는 "add에 `--due`, list에 마감일과
지난 항목 표시"이고 brief만 손으로 썼다. spec은 손대지 않았다.

- **첫 실행(고치기 전 프롬프트)**: dispatch가 brief와 spec 경로만 넘겼다. specifier는 블록 31개(D 9, A 7, F 8, I 3, O 2, R 2)를 블록 형식으로
  썼지만 사실 블록을 `research/` 대신 spec 옆 `research.md`에 두었다. `bake spec index` 뒤 `bake spec check`는 exit 1, "풀리지 않는 참조: X…"
  11줄이었다. 원인은 dispatch에 research 위치가 없고 프롬프트가 "this spec's research files"라고만 적은 것이다.
- **고친 것**: `/bake`가 dispatch에 `bake spec new`의 `research` 경로를 넘기고, specifier는 그곳에만 research 파일을 쓰며, 위치가 없으면(research 틀
  없는 배치) 사실 블록을 §1 Problem에 둔다. 검사기도 §1의 X를 받는다(spec D1, D7).
- **둘째 실행(고친 프롬프트, research 경로 포함)**: 블록 34개(D 9, A 7, F 9, I 3, O 3, R 3), 사실은 `research/todo-cli.md`. `bake spec index`
  뒤 `bake spec check` exit 0, 오류·경고 없음.
- 이 저장소의 `docs/specs/2026-11-12-spec-format-units`는 `layout`(`docs/specs/{id}/spec.md`, `named.main: docs/SPEC.md`)을 둔 scratch
  adapter로 index와 check를 돌려 exit 0이었다(경고: 파일 47,754 bytes 중 색인 9,127 bytes, D8 2,120 bytes). `test/spec-docs.spec.ts`가 같은
  검사를 `npm run check`에서 한다.
- A140(spec A15)은 아래 따로 적었다. 사용자 adapter(`~/.bake/adapters/bake.json`)에 `layout`을 적는 일은 배포 뒤로 미뤘다. 설치본 0.7.2는 모르는 필드를
  거부하지 않고 무시하므로(`git show 24998a7:lib/adapter.ts`의 `validateAdapter`), `approve`가 `specs_dir`을 지우면 설치본의 spec 위치가
  `$BAKE_HOME`으로 바뀐다.

## A140 (spec 2026-11-12-spec-format-units A15): 실제 design-first에서 implementer가 조각으로 일한다

2026-11-12, Claude Code 2.1.322, node v26.13.0. scratch git 저장소(todo CLI와 테스트 하나, remote 없음), scratch `BAKE_HOME`, `bake` 명령은 이
checkout을 실행하는 shim. 메인 세션을 `claude -p --plugin-dir <이 checkout> --output-format stream-json --verbose`로 띄워 `/bake`에 두 기능
(`add --due`와 list의 마감 표시, `done <n>`)을 요청했다. 시험을 위해 프롬프트에 둘을 적었다: gate는 추천 답을 고른 것으로 하고 AskUserQuestion은
부르지 않는다, wave의 task가 하나여도 task마다 `bake-implementer`를 보낸다. implement와 accept 뒤 commit하고 멈추게 했다. transcript(stream-json)의
도구 호출을 `parent_tool_use_id`로 에이전트별로 나눠 봤다.

- **spec gate 전 check**: `bake spec new` → specifier → `bake spec index` → `bake spec check` → `bake stage spec-review` 순서였다. spec은 블록 형식
  (D 7, I 4, F 6, A 9, O 2)이었다. task 파일을 쓴 뒤에도 implement 전에 index와 check를 다시 돌렸고, check가 수용 조건 A2–A7이 어느 task의
  `units`에도 없다고 막자 메인 세션이 tasker에게 고치게 한 뒤 다시 check했다.
- **implementer는 조각만 읽었다**: implementer 4개 모두 첫 도구 호출이 task 파일 Read, 둘째가 `bake spec show <spec-id> <units>`였다. 그 뒤로는
  `todo.ts`, 테스트, `package.json`만 Read했다. 네 implementer 누구도 `spec.md`를 Read하거나 grep하지 않았다.
- 결과: commit `99842d3`, 테스트 16개 통과. `todo.json` 옛 형식 그대로 읽힘.
- **함께 드러난 문제(이번 변경과 무관, 후속)**: remote가 없는 저장소에서 `bake adapter approve`가 `match` 없는 adapter를 써서, 그 adapter가 어느
  저장소에도 골라지지 않았다(`24998a7:lib/node/commands/f2.ts:73`부터 있던 동작). 그래서 실행 중 `bake verify`가 "no verify.command"로 실패했고
  메인 세션이 `--command "npm test"`로 돌렸다.
- 끝난 뒤 scratch 저장소와 scratch `BAKE_HOME`은 이 세션의 scratchpad에만 있고, 사용자 `~/.bake`에는 쓰지 않았다.

## goal 2026-11-20 "bake가 기다리는 일을 floor 한 곳에서" (D98–D113, 0.7.6)

2026-11-21, bake 0.7.6(설치본 `~/.claude/plugins/cache/bake/bake/0.7.6`), node v26, gh 2.104.0, macOS.

- **설치와 삭제(D113 setup)**: 임시 `HOME`과 `CLAUDE_CONFIG_DIR`에서 `claude plugin install bake --marketplace <checkout>` → 설치본의
  `bake setup --no-agent` → `bake doctor`(첫 줄 `bake 0.7.6`) → `bake remove --purge`. setup이 실제 `osacompile`로
  `$HOME/.bake/bin/Bake Notifier.app`을 만들었고, remove가 `bin/`째 지웠다.
- **inbox 정리(D99–D104)**: 0.7.5 설치본 아래에서 이 checkout의 `bake inbox prune --apply`로 27개, D102–D104 뒤 15개를 닫았다. 남은 열린
  항목은 사람이 정할 mixed-flow 제안 하나였다. bake 저장소의 pr-ready 3개는 활성 gh 계정이 저장소를 보지 못해 남아 있었고(`gh pr view 4`가
  "Could not resolve to a Repository"), D102의 다른 계정 재시도로 `MERGED`를 읽어 닫혔다.
- **설치본 launchd tick(D105–D107)**: `launchctl kickstart -k gui/<uid>/com.bake.bake` 뒤 `tick.log`에 bake의 `ended pr`인데 PR이 없는
  작업 2개가 `archived`, 에이전트가 없는 981park-flutter-app과 vault-builder의 병합된 작업 7개가 `merged (archived)`, `ended pr`(branch
  `main`) 하나가 `archived`, 3일 넘게 멈춘 작업이 `ensure-idle-item`으로 찍혔다. sgp-981-app과 vault-graph 에이전트도 kickstart했다. 그 뒤
  `bake tasks`는 제목과 함께 열린 대화형 작업 24개, `bake inbox`는 `idle-task` 21개와 mixed-flow 1개만 보였다. 모두 사람이 정할 항목이다.
- **알림 applet(D113)**: 설치본 코드의 `postThroughApp`으로 시험 알림 한 건을 보냈다. applet이 `pending/`을 비우고 `last.json`을 남겼다.
- **설치본 floor 버튼(D109)**: Claude Code 2.1.330 터미널(tmux 160x50)에서 이 worktree를 열고 scratch `BAKE_HOME`(gate 항목 하나)으로
  `claude`를 띄웠다. 설치본 0.7.6이 실렸다. `/bake-floor`가 `bake floor opened: 0 tasks, 1 inbox items`를 찍었다. 항목 행을 마우스로 누르자
  본문, `Recommended: Approve (Recommended) · The run marked this option recommended.`, `[ Revise ] [ Approve (Recommended) ]`가 펼쳐졌다.
  `Approve`를 누르자 `answers/gate-1.json`(`choices`, `closed_by: person`)이 써졌고 floor가 곧바로 `inbox: 0 blocking, 0 other`로 바뀌었다.
  키보드(ctrl+x tab, Tab, Down)로는 포커스가 항목 버튼에 가지 않았다. 마우스로는 눌렸다.
- **알림 클릭(D113)**: 대기 알림이 없을 때 applet을 띄우면(macOS가 알림 클릭에서 하는 일) applet이 `notifier click`을 불렀고,
  `bake open <task> --terminal`이 Terminal에 `cd <repo> && claude --plugin-dir <설치본>`을 넘기는 `osascript`를 실행했다. 처음에는 macOS가
  자동화 권한(Terminal 제어)을 묻고, 사람이 허용해야 창이 열린다. 이 확인에서 대화형 작업은 `--resume`이 빠지는 것을 찾았다(`bake open`이
  무인 작업의 `started`만 읽음). 잡은 세션(`bound`)으로 잇게 고쳤다(`test/tick-interactive.spec.ts` D108).
- **0.7.7 다시 확인(2026-11-23)**: 배포 뒤 새로 띄운 `claude`(설치본 0.7.7)의 터미널 floor에서 같은 gate 항목을 열고 `Approve`를 눌렀다.
  답 파일이 써지고(`closed_by: person`) floor가 곧바로 `inbox: 0 blocking, 0 other`로 바뀌었다.
- **사람이 확인(2026-11-23)**: Desktop 세션에서 `/bake-floor`가 `bake floor opened: 24 tasks, 22 inbox items`를 찍었고, 사람이 Desktop pane의 floor 버튼과 알림 클릭을 눌러 "확인했고 동작함"이라고 답했다.
- **설치본 0.7.7 tick이 항목을 닫는다(2026-11-23)**: scratch `BAKE_HOME`에 같은 브랜치의 push-gate 두 개를 두고 설치본 0.7.7로 `bake tick`을
  돌렸다. 이전 것이 `closed pg-1 (superseded)`, 답 파일 `closed_by: tick`으로 닫혔다. `launchctl kickstart -k gui/<uid>/com.bake.bake`의 실제
  launchd tick도 0.7.7(`plugin-root`)로 `last exit code = 0`이었다.
- **함께 찾은 문제**: 같은 실행에서 남은 하나가 `branch-gone`으로 닫혔는데, 시험 저장소 `me/tool`은 GitHub에 없다. gh는 볼 수 없는 저장소에도
  404를 줘서 브랜치가 없어진 것과 구별하지 못했다. 저장소가 보일 때만 `branch-gone`을 판단하게 고쳤다(`test/tick-interactive.spec.ts`
  D104 (2)). 실제 데이터에서 `branch-gone`으로 닫힌 vault-builder 항목은 저장소가 보이고 브랜치만 404였으므로 맞게 닫혔다.
- **설치본 0.7.8(2026-11-23)**: 배포하고 `claude plugin update bake@bake`, 설치본 `bake setup --no-agent` 뒤 `bake doctor` 첫 줄이 `bake 0.7.8`,
  `plugin-root`가 0.7.8이었다. 같은 scratch 시험에서 `closed pg-1 (superseded)`만 나왔고, GitHub에 없는 `me/tool`의 `pg-2`는 열린 채
  남았다. launchd tick은 `last exit code = 0`.

## D117 코드 구조 개편(spec 2026-11-24-arch-restructure, 2026-11-24)

- **차례마다 commit 하나(A2)**: 해결6 `020192f`, 해결1 `846d201`, 해결2 `e99a72d`, 해결5 `edf5cf2`, 해결3 `dd89492`, 해결4 `9051e4d` 순서다.
  commit마다 바로 앞에서 `npm run typecheck:mod`(main checkout의 `.claude-plugin/types`를 잠시 연결)와 `npm run check`를 돌렸고 모두
  exit 0이었다. 마지막 commit에서 node 시험 801개, mod 시험 55개, `check-core`, `check-arch`(규칙 7개)가 통과했다. hook이 `BAKE_HOME`을
  못 쓸 때 exit 0인지는 `test/context.spec.ts` I10이 본다.
- **사람이 보는 출력(A10, A7)**: 바꾸기 전 출력을 golden으로 고정했다. CLI 7개 명령 28가지(`test/cli-golden.spec.ts`), 기록 해석
  17가지(`test/record-golden.spec.ts`), 화면 88가지(`test/render-golden.spec.ts`), mod floor 글(`mod/tests/pane.test.ts` FLOOR_TEXT)이다.
  바뀐 expected 파일은 사람이 고른 변경뿐이다: O3 `ended-pr-branch.json`의 `branchOf`, O4 제목 줄(`tasks.txt`, `task-list-tool.txt`,
  `task-list-kit.txt`와 기록 golden 셋), O6 `task-unknown.txt`, `inbox-unknown.txt`.
- **문서(A12)**: SPEC §5에 D117가 있고 규칙 (1)–(7)을 적었다. SPEC, CLAUDE.md, ARCHITECTURE.md에서 `f0.ts`–`f4.ts`, `lib/render.ts`,
  `lib/docs.ts`, `lib/taskrecord.ts`를 grep하면 commit에 고정한 참조(`@sha`)와 ARCHITECTURE.md §3의 9464cde 기록, D117의 금지 규칙 글만 남는다.
- **branch와 worktree(A13)**: 이 작업은 새 branch나 worktree를 만들지 않았고 push하지 않았다. 작업 branch는 pane PR branch(`5528956`) 위로
  fast-forward해서 시작했다.
- **합치며 생긴 동작(2026-11-25)**: O1–O7 밖의 차이 아홉(빈 `BAKE_PROJECT`, sandbox의 빈 `HOME`, 모르는 `--project` 오류 글, 무인 pane의 세션 루트, mod pass 순서와 floor tick, 실패한 단계, floor 갱신 조건, pick 목록, 늦은 기록 결과)은 사람이 새 규칙으로 정했다. SPEC D117 (가)–(자).
- **아직 사람이 확인할 것(A11, R1)**: 실제 Claude Code 세션은 돌리지 않았다. scratch 저장소에서 `bin/bake dev`로 대화형 세션과 worktree 세션의
  pane 단계, Files, floor가 전과 같은지, 무인 작업 하나가 tick으로 PR까지 가는지, mod의 맥락 git이 세션 cwd에서 도는지(R1, 코드는 `{ cwd }`를
  넘기고 `mod/tests/task.test.ts`가 본다) 확인해야 한다. mod는 pass를 하나씩 돌린다. 다른 pass가 도는 중에 온 prompt, tool call, turn은 자기 pass를 줄에 넣고 기다리지 않고 넘어가며, floor가 열린 동안의 tick은 pass가 돌면 버린다(리뷰 발견1, `mod/tests/task.test.ts`). 자기 pass가 바로 시작한 effect가 멈추면 그 이벤트는 전처럼 기다린다.

## D128 pane 할 일 하나: 실제 claude 확인 (2026-12-08)

- **터미널 pane(실제 `claude`)**: scratch 저장소(remote `example/pane-demo`, adapter 없음)와 임시 `BAKE_HOME`에서 `bin/bake dev`로 세션을 열고
  `bake task new`, `bake spec new`, HTML spec 복사, `bake spec index`, `bake route design-first && bake stage spec`을 차례로 돌렸다. spec 단계에서
  pane이 inbox 항목을 `▸ Approve the retry limit for uploads?`로 그렸고, Files에 `HTML Spec`과 `[Open in browser] [Show in Finder]`,
  폴더에 `[Show in Finder]`가 나왔다. 사람 차례 화면은 세션이 끝나 터미널에서 읽지 못했다.
- **Desktop pane**: Desktop 앱 세션은 설치된 bake 0.8.0을 싣는다. 그래서 이 checkout의 SVG pane은 앱에 띄우지 않았다. 대신 mod의 `view()`가
  Desktop surface에 만드는 실제 요소 트리를 HTML로 그려 보았다(agent 차례, 사람 차례에 접힌 inbox, inbox 항목을 눌러 펼친 화면).
  위 그림, spec 버튼과 inbox, 아래 단계 그림이 터미널과 같은 순서로 나왔다. 앱 안의 실제 모양(버튼 색, 두 그림 사이 간격)은 배포 뒤 사람이 본다.

## D143·D144 pane 크기 구간과 Activity (2026-12-16)

- **node·mod 테스트**: `npm run check`가 통과했다(`test/activity.spec.ts`, `test/pane-activity.spec.ts`, A164–A168). 작업 기록의 `timeline`이
  `TaskView`에 늘어 `test/fixtures/record/expected` 17개를 `BAKE_GOLDEN_UPDATE=1`로 다시 썼다(`timeline` 필드 추가만 바뀜).
- **아직 사람이 확인할 것(A169)**: 실제 Desktop과 `claude`는 이 변경으로 돌리지 않았다. `Svg`에 `width`를 준 그림이 넓은 창에서 늘지 않는지,
  한 칸이 8px인지, `wide`의 두 열 폭, 그림 아래 Activity 모양을 `bin/bake dev`로 scratch 저장소에서 확인해 결과와 Claude Code 버전을
  여기에 남긴다. 확인 전에는 SPEC §9의 [가정]이다.
