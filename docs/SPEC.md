# bake — private software factory

상태: 구현 완료(2026-10-22). F0–F4를 모두 구현했고 완료 조건 A1–A20을 충족했다(검증 기록 [acceptance.md](acceptance.md)). 지금은 개선 단계다: 동작을 바꾸려면 이 문서를 먼저 고치고, 새 결정은 §5에 D 번호로 덧붙인다. 열린 결정은 없다. 남은 위험은 §9에 있다.

주장 표시: `[확인]` 파일을 열어 읽음, `[결정]` 이 대화에서 사용자가 정함, `[리뷰]` 리뷰 지적을 반영해 정함
(사용자가 다시 볼 수 있다), `[가정]` 확인하지 못함, `[외부]` 이 저장소 밖의 사실(출처를 적음).
표시 없는 주장은 `[가정]`이다.

## 1. Problem and intent (문제와 의도)

### 문제

팀 프로젝트의 workflow 스킬(이하 프로젝트 스킬)은 Warp가 말하는 software factory의 직선 구간을 거의 그대로 갖췄다.
입력, 분류, spec, 작업 분할, 구현, 검증, 리뷰, 인계까지다. 그런데 이 공장에는 세 가지 문제가 있다.

1. **교정이 다음 실행에 남지 않는다.** 사람이 에이전트를 고쳐도 그 교정은 대화나 개인 메모리에만 남는다.
2. **사람이 병목이다.** 혼자 일하는데 gate마다 즉시 답해야 작업이 진행되고, 지금 어느 단계인지는 대화를 거슬러 읽어야 안다.
3. **팀 스킬에 묶여 있다.** 프로젝트 스킬은 팀 프로젝트의 도구와 규칙에 맞춰져 있어 다른 프로젝트에서는 쓸 수 없고,
   개인이 workflow를 실험하려면 팀 스킬을 고쳐야 한다.

증거:

- [확인] 사용자 메모리(`enum-suffix-type-not-kind.md`)는 "enum 접미사는 `Type`, `Kind` 금지"다.
  그런데 팀 프로젝트 `docs/CODING_STANDARDS.md` §Naming은 `Kind`/`Reason`/`Type`을 모두 허용한다.
  교정이 개인 메모리에만 있어서 팀 표준, lint, Codex, 다른 세션은 배우지 못했다.
- [확인] 팀 프로젝트의 하네스 평가 spec은 하네스를 9차까지 평가하고 고쳤다.
  사람이 손으로 돌린 skill loop다. 그 도구는 `/HOME/workspace/harness-eval/`에 git 없이 남아 있다.

### 의도

private software factory 층 bake를 만든다. 위 세 문제에 하나씩 답한다.

1. **교정을 공장의 규칙으로 바꾼다.** 교정을 기록하고, 가장 기계적인 층(lint, 규칙, 프롬프트 순)으로 승격해
   다음 실행이 같은 실수를 하지 않게 한다. 이것이 1순위인 skill loop다. [결정]
   나중에는 지표로 스스로 개선 후보를 찾고 검증하는 self-improvement로 넓힌다.
2. **사람의 판단을 꼭 필요한 곳으로 모은다.** 검증과 기계 방어선을 믿고 커밋·push·PR은 자동으로 하고,
   사람은 gate 질문과 PR 병합만 inbox에서 묶어 처리한다. 진행 위치는 workflow 다이어그램 위에 보여 준다. [결정]
3. **팀 하네스는 감싸고, 없는 곳에서는 스스로 돈다.** 팀 스킬은 고치지 않고 이벤트만 읽는다.
   팀 스킬이 없는 프로젝트에서는 같은 workflow를 가진 범용 스킬 `/bake`가 돈다. [결정]

팀 저장소에 나가는 것은 결과물(브랜치, PR)과 사람이 승인한 제안서뿐이다.

## 2. Non-goals (하지 않을 일)

- 팀 스킬(프로젝트 스킬)을 복사하거나 직접 고치지 않는다. 프로젝트 층에는 승인한 제안을 draft PR로만 낸다(D33). [결정]
- 사람의 판단을 모두 없애는 Level 5 "dark factory"를 목표로 하지 않는다. 자동 승인으로 바꿀 수 없는 판단의
  하한은 D29에 있다. [리뷰]
- 클라우드 실행을 쓰지 않는다. 회사 정책을 확인하기 전까지다. [결정]
- 제품 검증 단계를 따로 만들지 않는다. 프로젝트의 화면 테스트로 처리한다. [결정]
- F4 전에는 운영 모니터링(Crashlytics 등)을 입력으로 받지 않는다. [결정]

## 3. Background (참고한 공장 모델)

| 모델 | 핵심 | bake가 가져오는 것 |
|---|---|---|
| Warp, Zach Lloyd "Software Engineering Is Becoming Factory Engineering" [외부: ai.engineer 발표 페이지] | 사람은 의도·위험·제품 판단에만. 분류 → spec → 구현 → 리뷰 → 검증 → 모니터링 → 다시 입력. observer가 사람의 교정으로 skill을 고침 | 전체 흐름, skill loop, 사람 시간·토큰 시간 지표 |
| StrongDM Software Factory [외부: simonwillison.net 2026-02-07] | 구현 에이전트가 보지 못하는 holdout scenario, 확률적 satisfaction | 작성자와 채점자 분리(회귀 사례, holdout) |
| 프로젝트 스킬 (팀 프로젝트) [확인 `.claude/skills/<skill>/SKILL.md`] | 사례별 경로, gate, wave, 디스크에 남는 상태, ADR | 실행 단위로 그대로 위임 |

## 4. Architecture (구조)

### 4.1 Whole picture

```
                        +------------------------- bake (personal plugin) --------------------------+
  inputs                |                                                                           |
  - chat                |   +-------+     +-----------------+     +-------+                         |
  - my Jira tickets ----+-->| queue |---->| tick + run-task |---->| inbox |<---- me (batch review)  |
  - notes               |   +-------+     | (one worktree   |     +-------+          |              |
  - monitor (F4)        |       ^         |  per task)      |         |              |              |
                        |       |         +--------+--------+         | answers      |              |
                        |       |                  |                  v              |              |
                        |       |                  v            resume task          |              |
                        |       |         +-----------------+                        |              |
                        |       |         | project adapter |--> project skill       |              |
                        |       |         +-----------------+    (<skill>|/bake)     |              |
                        |       |                                                    |              |
                        |       |      +-------------------+     +----------+        |              |
                        |       |      | correction ledger |---->| observer |--------+              |
                        |       |      +-------------------+     +----------+   proposals           |
                        |       |                ^                                                  |
                        |       +-- monitor (F4) +-- /bake-note, failure collector (CI, reverts)    |
                        +------------------------+--------------------------------------------------+
                                                 |
                       outputs to the team repo: branches, PRs, team proposals (never bake data)
```

### 4.2 Skill loop (1순위)

```
  project run --> (1) correction record --> (2) observer --> (3) promotion --> (4) regression case
       ^                                                                             |
       |                                                                       me: approve
       |                                                                             |
       +------------------------- next run uses the changed layer <------------------+
```

### 4.3 Promotion ladder

```
  more mechanical                                                         less mechanical
  +------------------+   +--------------------+   +------------------+   +----------------+
  | lint / hook / CI |   | repo rules         |   | durable decision |   | prompt         |
  | (checks)         |   | (AGENTS, standards)|   | (ADR)            |   | (skill, agent) |
  +------------------+   +--------------------+   +------------------+   +----------------+
  personal layer: bake hooks/checks, bake skills/agents, my memory  -> apply after my approval
                  (project-agnostic only; nothing that names a project)
  project layer:  project lint, standards, ADR, team skills         -> after my approval, a draft PR
                  (team or personal project; I decide ready-for-review and merge)
```

### 4.4 Data layout

```
  bake repository                    plugin code (git, cutehackers/bake)
    .claude-plugin/plugin.json       plugin manifest; version is what users update to (D42)
    .claude-plugin/marketplace.json  marketplace `bake` with this one plugin (D42)
    skills/  agents/  hooks/
    lib/*.ts                         pure modules, imported by hooks, bin and the mod:
                                     stage.ts (event -> stage), adapter, render, status (§8.1),
                                     pushgate, mask, correction, retro, gates, metrics, headless,
                                     candidate
    lib/node/                        file, git, lock, inbox and task helpers (node only, never the mod)
    mod/                             workflow pane (Claude Code mod module) and its tests: state.ts (State,
                                     reduce), io.ts ($.fs, $.process), effects.ts (effects, $.ui),
                                     view.ts (drawing), register.ts (events to Msgs)
    bin/bake, bin/bake.ts            every command (help: bake help); on the session Bash PATH
    bin/flock.pl                     flock(2) helper: macOS has no flock(1), node has no flock (D37)
    evals/                           regression cases (claude plugin eval)
    test/                            node:test suites
    docs/SPEC.md

  $BAKE_HOME/                        data (never committed, never project code or company
                                     documents: D32, D44; lifetime: 4.4.1)
    adapters/<project>.json          how bake drives one project (schema: 4.9, D43)
    .wake                            file run-task touches on exit;
                                     every project's agent watches it
    launch.lock                      held by tick while counting and launching
    bin/bake                         fixed launcher for the terminal and launchd (D42)
    plugin-root                      installed plugin folder the launcher runs (setup.refresh)
    notifications.jsonl              every notification sent (D27)
    docs/                            the person's own notes; bake never writes here

  $BAKE_HOME/<project>/
    project.json                     path of the main worktree, for tick under launchd
    corrections/YYYY-MM-DD-<slug>.md
    runs.jsonl                       run records (hook run.record)
    stage-log.jsonl                  every stage change (hook stage.*), for the '?' rate
    gates.jsonl                      every answered gate question with its wait time (D29)
    candidates.jsonl                 correction candidates (hook candidate.record, D55)
    candidate-triage.jsonl           what retro did with each candidate (bake retro triage, D55)
    reads.jsonl                      observer read paths (hook read.log, A18)
    reviews/<sha>                    bake-reviewer verdicts and per-criterion evidence lines
                                     (hook review.record, D85)
    reviews/log.jsonl                every verdict per branch, for the rework cap (§8)
    verify/<sha>.json                bake verify result: exit code and tests that ran (D25)
    state/<session-id>.json          current stage per session and the task it points to
                                     (task_id, pending_task, flow; hook stage.detect, D45, D57, D69)
    state/<session-id>.asks/         open gate questions, for their wait time (D29)
    queue/<task-id>.json             task request (bake add)       [watched]
    answers/<item-id>.json           my answer (bake answer)       [watched]
    tasks/<task-id>/status.json      task status (tick only)
    tasks/<task-id>/events.jsonl     task events (append only); for every task, unattended or
                                     interactive: created (auto: D57), bound, unbound, stage, spec,
                                     pushed, pr, ended, artifact, task-files (D45, D57, D68,
                                     D75)
    tasks/<task-id>/run.lock         held by run-task and its claude child
    tasks/<task-id>/worktree.json    where the task's worktree is (beside the repo, not here)
    tasks/<task-id>/usage.jsonl      turns, cost and token counts of each run (numbers only)
    tasks/<task-id>/runner.log       the runner's own stderr (launch failures)
    inbox/<item-id>.json             item (written once by its creator)
    tick.lock                        guards a manual "bake tick"
    tick.log                         launchd stdout and stderr of tick (kept under 1MB, D44)
    prune.json                       when tick last cleaned regenerable files (tick only, D44)
    archive/YYYY-MM/<task-id>/       finished tasks with their items and answers (kept)
    proposals/                       proposal records: correction ids, draft PR link or bake
                                     commit, status only, no file content (F2, D33)
    retro/                           the last retro packet and observer output (F2)
    retro-remind.json                the day retro.remind last spoke (F2)
    gates-enabled.json               when each gate kind became automatic (D29)
    gate-checks.jsonl                each check of an auto-approved gate kind, for the audit sample (D133)
    collector.json, monitor.json     what the failure collector and monitor have seen (F2, F4)
    specs/<spec-id>/                 one /bake spec (F1, D44); <spec-id> = YYYY-MM-DD-<slug>
                                     (without adapter `layout` or `specs_dir`; `layout` places spec,
                                     tasks and research anywhere in the repo, §4.9, D86)
      spec.md                        the spec
      brief.md                       specifier dispatch input (/bake skill only; always in $BAKE_HOME, D46)
      breakdown.md                   approved task breakdown (/bake skill only; beside brief.md, D63)
      research/<topic>.md            research answers and X fact blocks of this spec (links and
                                     summaries only, D84)
      tasks/<n>-<slug>.md            task files from bake-tasker (format: §4.4.2)
      status.jsonl                   spec status lines (bake spec mark only, append only)
    specs/*.md                       specs written before D44, left as they are
    holdout/                         eval-only cases, hidden from observer (F3)
    improve/                         self-improvement candidates, evaluations, releases (F3)
```

### 4.4.1 File lifecycle (파일 수명)

종류: `config`(설정), `decision`(사람의 결정), `log`(기록), `derived`(다시 만들 수 있는 상태), `lock`, `work`(작업 산출물), `archive`(보관).
정리: "없음"은 bake가 지우지 않는다. "자동"은 `tick`의 하루 한 번 정리다. "보관"은 지우지 않고 `archive/`로 옮긴다.
bake는 `log`, `archive`, `decision`을 지우지 않는다. 지울 수 있는 것은 사람과 `bake remove --purge`(A20)뿐이다.

| 경로 | 종류 | 쓰는 쪽 | 수명 | 정리 | 민감도 | 재생성 |
|---|---|---|---|---|---|---|
| `adapters/<project>.json` | config, decision | `bake adapter` 명령 | 영구 | 없음 | `refs` | 아니오 |
| `.wake`, `launch.lock` | lock | `run-task`, `tick` | 설치 동안 | 없음 | `metrics` | 예 |
| `bin/bake`, `plugin-root` | config | `bake setup`, `setup.refresh` | 설치 동안 | `bake remove` | `metrics` | 예 |
| `notifications.jsonl` | log | 알림을 보낸 쪽(덧붙이기만) | 영구 | 없음 | `refs` | 아니오 |
| `docs/` | 사람의 문서 | 사람 | 영구 | 없음 | `refs` | 아니오 |
| `project.json` | config | bake 명령(주 worktree를 알게 될 때) | 영구 | 없음 | `refs` | 예 |
| `corrections/` | decision | `/bake-note`, failure collector(D8) | 영구 | 없음 | `refs` | 아니오 |
| `runs.jsonl`, `stage-log.jsonl`, `reads.jsonl` | log | 각 hook(덧붙이기만) | 영구 | 없음 | `metrics` | 아니오 |
| `gates.jsonl` | log, decision | gate 답을 기록하는 쪽(덧붙이기만) | 영구 | 없음 | `metrics` | 아니오 |
| `candidates.jsonl` | log | `candidate.record`(덧붙이기만) | 영구 | 없음 | `refs` | 아니오 |
| `candidate-triage.jsonl` | log, decision | `bake retro triage`(덧붙이기만) | 영구 | 없음 | `metrics` | 아니오 |
| `reviews/<sha>`, `reviews/log.jsonl` | log | `review.record` | 영구 | 없음 | `refs`, `metrics` | 아니오 |
| `verify/<sha>.json` | derived | `verify.record` | 30일 | 자동 | `metrics` | 예 |
| `state/<session-id>.json`, `state/<session-id>.asks/` | derived | `stage.*` hook | 마지막 수정 뒤 7일 | 자동 | `metrics` | 예(`task_id`는 작업 이벤트 기록의 `bound` 줄로 다시 안다. `pending_task`는 잃으면 그 실행에 자동 작업이 생기지 않을 뿐이다, D57) |
| `queue/` | work | `bake add` | 작업 보관까지 | 보관(§8) | `refs` | 아니오 |
| `answers/` | decision | `bake answer`, `tick`, D100의 명령, `bake inbox prune`, 상태 알림을 만드는 쪽(D99–D101, D103, 파일마다 한 번) | 작업 보관까지. 작업이 없는 항목의 답은 영구 | 보관(§8) | `refs` | 아니오 |
| `inbox/` | work | 항목을 만든 쪽 | 작업 보관까지. 작업이 없는 항목은 영구(닫혀도 파일은 남는다, D99) | 보관(작업이 있는 항목만) | `refs` | 아니오 |
| `tasks/<task-id>/` | work | D20의 각 쓰는 쪽, `bake task`, `bake task files`(D75), `bake spec new --task`, `stage.*` hook(D45) | 병합까지. 대화형 작업은 병합 또는 `ended abandoned`까지 | 보관(§8) | `refs`(`usage.jsonl`은 `metrics`) | 아니오 |
| `tick.lock` | lock | `bake tick` | 설치 동안 | 없음 | `metrics` | 예 |
| `tick.log` | derived | launchd | 1MB까지 | 자동(뒤쪽 256KB만 남김) | `refs` | 예 |
| `prune.json` | derived | `tick` | 덮어씀 | 없음 | `metrics` | 예 |
| `archive/YYYY-MM/` | archive | `tick` | 영구 | 없음 | `refs` | 아니오 |
| `proposals/` | decision | 승격 명령(F2) | 영구 | 없음 | `refs` | 아니오 |
| `retro/` | derived | `bake retro prepare`, observer 결과 저장 | 다음 retro까지 | 덮어씀 | `refs` | 예 |
| `retro-remind.json` | derived | `retro.remind` | 덮어씀 | 없음 | `metrics` | 예 |
| `gates-enabled.json` | decision | `bake gates accept` | 영구 | 없음 | `metrics` | 아니오 |
| `gate-checks.jsonl` | log | `bake gates check`(덧붙이기만) | 영구 | 없음 | `metrics` | 아니오 |
| `collector.json`, `monitor.json` | derived | failure collector, monitor | 덮어씀 | 없음 | `metrics` | 조건부(§9) |
| `specs/<spec-id>/spec.md`, `tasks/`(형식: §4.4.2) | work, decision(승인 뒤) | `/bake`(`bake-specifier`, `bake-tasker`) | 영구 | 없음 | `refs` | 아니오 |
| `specs/<spec-id>/research/` | work | `/bake` research 단계 | 영구 | 없음 | `refs` | 예(다시 조사) |
| `specs/<spec-id>/brief.md` | work | `/bake` 스킬 | 영구 | 없음 | `refs` | 아니오 |
| `specs/<spec-id>/breakdown.md` | work, decision(slice gate 승인) | `/bake` 스킬 | 영구 | 없음 | `refs` | 아니오 |
| `specs/<spec-id>/status.jsonl` | log, decision | `bake spec mark`(덧붙이기만) | 영구 | 없음 | `refs` | 아니오 |
| `holdout/` | decision | 사람 | 영구 | 없음 | `refs` | 아니오 |
| `improve/` | work, decision(`releases.jsonl`) | `bake improve` | 영구 | 없음 | `refs` | 아니오 |

### 4.4.2 Spec and task file format (spec과 task 파일 형식)

spec 파일과 task 파일의 형식이다(D51, D78, D85). 파일 위치는 adapter `layout`이 정한다(§4.9, D86). 없으면
`specs/<spec-id>/spec.md`와 `tasks/<n>-<slug>.md`다. 순서가 형식이다. 에이전트 프롬프트
(`agents/bake-specifier.md`, `agents/bake-tasker.md`)는 아래 세 목록(spec 절, 블록 종류, task 항목)을 글자까지 같게 옮겨 적고,
`test/file-format.spec.ts`가 목록마다 같은지 본다.

이 형식보다 먼저 쓴 문서는 옮기지 않고 그대로 읽는다(D87). Intent 절이 없는 spec, 색인 표시 줄이 없는 절 형식 spec(결정, 실패,
수용 조건이 `A-1` 꼴 ID의 표 행), `goal`이나 `units`가 없는 task 파일(`acceptance` 항목을 가진 파일 포함)이 그렇다. 절 형식 spec을
고칠 때는 그 형식을 지킨다. `docs/SPEC.md`도 절 형식이다.

spec 파일은 제목 줄, 색인 표시 줄 두 개(`<!-- bake: index -->`, `<!-- bake: index end -->`, 그 사이는 `bake spec index`만 쓴다,
D82), 아래 절의 순서다.

새 `/bake` spec은 같은 절과 블록을 HTML 파일 하나에 쓴다(D119). 위치는 spec 틀의 `.md`를 `.html`로 바꾼 자리이고, 블록은
`<article class="block" id="<ID>">`와 필드마다 한 줄인 `data-<field>` 속성이다. 아래 표의 절 이름, 블록 종류, 필드는 두 꼴에 같다.
에이전트는 HTML 원문 대신 `bake spec text`와 `bake spec show`가 내는 Markdown 블록 꼴 글을 읽는다.

spec 절(각 절은 `## <n>. <name>` 제목):

| 절 이름 | 써야 할 것 |
|---|---|
| Problem | 지금 무엇이 잘못됐는지와 그 근거(참조, 확인 방법) |
| Intent | 변경 뒤 사람이 참이길 바라는 것과 그 이유. 문제를 다시 쓰지 않고 설계도 쓰지 않는다. 사람의 말이 있으면 그 말에서 가져오고, 추정이면 `[가정]`을 붙인다 |
| Non-goals | 하지 않을 일 |
| Design | 경계나 계약, 건드리는 파일과 symbol, 불변 조건(`I` 블록), 구현물의 미니맵(`M` 블록, D136) |
| Decisions | 결정마다 `D` 블록 하나, 이유는 본문에. 사람이 정한 것과 가정을 `by`로 구분한다 |
| Failure and boundary behavior | 상황마다 `F` 블록 하나 |
| What could be wrong | 확인하지 못한 사실마다 `R` 블록 하나 |
| Acceptance criteria | 조건마다 `A` 블록 하나, 각각 테스트할 수 있게 |
| Open decisions | spec gate에 낼 질문. 질문마다 `O` 블록 하나. 질문마다 무엇을 정하는지, 배경, 추천 답과 이유, 답이 바꾸는 것을 쓴다. spec을 읽지 않은 사람도 질문만 읽고 답할 수 있게 쓴다(D56) |

블록(D78): 결정, 불변 조건, 수용 조건, 실패·경계, 위험, 사실, 질문은 표 행이 아니라 블록이다. 블록은 `### <ID>. <title>` 제목,
바로 아래 `- <field>: <value>` 줄, 짧은 본문이고 다음 `#`·`##`·`###` 제목에서 끝난다. ID는 종류 글자와 번호(`D1`, `A3`)이고, 번호는
종류마다 1부터, spec과 그 research 파일 안에서 유일하다. 필드 이름은 영어, 본문은 한국어다. 필드는 아래 순서로 쓰고 "필수" 칸의
필드는 빠지면 안 된다. 이름과 자리 칸은 프롬프트에 그대로 옮기는 영어 문구다.

| 종류 | 이름 | 자리 | 필드(순서대로) | 필수 |
|---|---|---|---|---|
| `D` | decision | Decisions | by, status, area, basis, depends, replaces | by, status |
| `I` | invariant | Design | by, area, basis, replaces | by |
| `A` | acceptance criterion | Acceptance criteria | covers, check, evidence | covers, check |
| `F` | failure or boundary case | Failure and boundary behavior | basis | basis |
| `R` | risk | What could be wrong | basis | basis |
| `X` | fact | a research file of this spec or in Problem | source, basis | source |
| `O` | open decision | Open decisions | decides | decides |
| `M` | map relation | Design | from, rel, to, at, by | from, rel, to |

필드 값: `by`는 `사람 (<출처>)`, `가정`, `시험 (<X ID>)` 중 하나 이상이다. `시험`의 X 블록은 `basis`에도 있어야 한다(D136). `status`는 `proposed`나 `decided`, `area`는 이름 목록(`global`은 모든
조각에 들어간다), `check`는 테스트 파일 경로(여럿이면 쉼표) 또는 `수동: <할 일>`이고 셸 명령이 아니다. 경로 뒤에 `수동:` 항목 하나를 이어 쓸 수 있다. `bake spec check`는 경로 항목에 공백이 있으면 오류로 낸다(D138). `evidence`는 spec gate에서
비어 있고 `bake spec evidence`가 채운다(D85). `M`의 `from`과 `to`는 개념 이름이고 파일 경로가 아니다. `rel`은 영어
lowerCamel 동사구(`hasRefund`)다. `at`은 그 관계가 사는 코드 자리(`path`, `path#Symbol`, `path:line-range@sha`, 여럿이면 쉼표)이고 관계 필드가
아니다(D136). `M`의 `by`는 선택이고 `at` 다음 자리다. 사람의 말로 정한 관계를 그 출처와 함께 남긴다(D141). 관계는 `basis`, `depends`, `covers`, `replaces`, `decides` 다섯 필드에만 있다(D80).
참조는 같은 spec이면 맨 ID, 다른 spec이면 `<spec-id>:<ID>`, spec id가 없는 문서는 `layout.named` 별칭(`main:D51`)이다(D79).
검사는 `bake spec check`(D81), 조각과 영향은 `bake spec show`, `bake spec impact`(D83)다.

task 항목(항목 이름은 task 파일이 한국어여도 영어로 쓴다, D85):

| 항목 이름 | 써야 할 것 |
|---|---|
| `id` | task 번호 |
| `title` | 한 줄 제목 |
| `goal` | 한두 문장. task가 끝나면 무엇이 가능해지는지와, spec Intent의 어느 부분에 닿는지. 하는 일의 목록이 아니다 |
| `units` | 맡는 spec 블록의 ID(결정, 불변 조건, 실패 블록, 수용 조건). ID만 쓰고 spec 글을 복사하지 않는다. 옛 `acceptance` 항목을 대신한다 |
| `files` | 쓰는 파일 |
| `blockers` | 먼저 끝나야 하는 task id |
| `checks` | task가 통과시키는 테스트 파일 경로, 또는 실제 실행으로만 볼 것은 `수동: <할 일>`. 셸 명령은 쓰지 않는다 |
| `done-when` | 끝났는지 볼 체크 상자 |

### 4.5 Generic core and adapters

```
  +----------------------- bake core (knows no project) -----------------------+
  |  stage ids:  intake  triage  research  interview  spec  spec-review        |
  |              slice  plan  implement  accept  verify  review  handoff       |
  |  ledger, observer, promotion, queue, inbox, workflow position display      |
  +------------------------------------+---------------------------------------+
                                       | reads
            +--------------------------+--------------------------+
            |                          |                          |
  +---------+----------+    +----------+---------+    +-----------+--------+
  | adapters/team-app  |    | adapters/<other>   |    | no adapter         |
  | .json              |    | .json              |    | (fallback)         |
  | skill: <skill>     |    | skill: <its own>   |    | skill: /bake       |
  | stage_map, graph   |    | stage_map, graph   |    | built-in graph     |
  | verify, git, limits|    | verify, git, limits|    | ledger still works |
  +--------------------+    +--------------------+    +--------------------+
```

단계 이름은 위 13개 stage id 하나로만 정한다. 그림과 pane에 보이는 이름("Spec review", "Code review")은
adapter `graph`의 표시용 라벨이고, 기록과 판별은 언제나 stage id를 쓴다. §4.7의 Design, Build 같은 이름은
stage id 여러 개를 묶은 그룹 이름이다. gate는 따로 id를 두지 않고, 대기 표시를 그 gate가 결정하는
stage에 붙인다: spec gate는 `spec-review`, slice gate는 `slice`, plan gate는 `plan`. `spec-review`만 별도
id인 이유는 프로젝트 스킬 그래프에서 Spec review가 독립된 노드이기 때문이다. [리뷰]

### 4.6 Workflow position display

Pipeline:

```
  tool events (hooks)          adapter               state file             bake mod pane
  +----------------------+     +----------------+    +----------------+     +---------------------+
  | Skill <skill>        |     | event -> stage |    | state/         |     | draws the adapter's |
  | Agent specifier      |---->| workflow graph |--->| <session>.json |---->| workflow graph and  |
  | AskUserQuestion      |     | (nodes, edges, |    | stage, route,  |     | marks where the     |
  | Bash tools/verify.sh |     |  branch names) |    | done, waiting  |     | session is now      |
  +----------------------+     +----------------+    +----------------+     +---------------------+
                                                                              Desktop: Svg
                                                                              terminal: Box/Text
```

pane은 사람이 세 가지를 바로 알 수 있게 그린다: 지금 무슨 일이 일어나는지, 전체 중 어디인지, 언제 내가 나서야 하는지
[결정 2026-10-22: pane 개선].

D128(spec `2026-12-07-pane-one-thing`)이 아래 규칙 가운데 카드, 진행, 묶음 접기, 경로 밖 줄, 다음 단계, 재작업, `Spec:`·`Task:` 줄의
글과 순서를 다시 정했다. 순서는 위에서 아래로 머리 두 줄(D121), 빈 줄, 할 일 카드, 맥락 한 줄, 빈 줄, 단계 목록, Files, 고르기 목록이다.
카드 첫 줄은 할 일 한 문장이다. 사람 차례면 노란 `⏸ Your turn: <할 일>`, agent 차례면 색 없는 굵은 `● <누가> is <하는 일>`,
시작 전이면 `○ Start with /<skill> <task>`다. 카드 아래 줄은 이유나 첫 결정, 추천안, spec 버튼(`[HTML] Open the spec at this decision`),
흐린 `Then: <다음 단계> · you approve it`이다. 맥락 줄은 흐리게 `<작업 제목> · step n of m · <꼬리>`이고, 꼬리는 작업이 끝났거나
다른 세션이 잡았으면 그것(`PR opened`, `abandoned`, `archived`, `held by another session`, 고른 작업은 `view only`), 아니면
accept부터 handoff까지는 증명된 수용 조건(`3/7 proven`), 아니면 경로 라벨이다. 접힌 묶음 아래의 단계 이름 줄은 그리지 않고, 묶음 이름은
`Understand`처럼 첫 글자만 대문자다. 건너뛴 단계는 `○`에 흐린 `skipped`, 다시 하는 단계는 `2nd pass`, 경로 밖 줄은
`Skipped for this change: Research`다. 단계 목록 위 줄은 48칸에서 8줄(`HEAD_LINES`)을 넘지 않는다. 할 일 문장은 자르지 않고
줄바꿈하며, 그만큼 카드 아래 줄을 뒤에서부터 뺀다(spec 버튼은 마지막에 뺀다). 아래 항목의 옛 글(`YOUR TURN`, `Now ·`, `Next:`,
`Not on this route`, `round 2`, `Route not announced`, `Spec:`/`Task:` 줄)은 D128 이전 기록이다.

- **지금 카드**: 맨 위에 지금 단계와 그 단계가 하는 일을 한 문장으로 쓴다(누가 하는지 포함). gate에서 답을 기다리면 같은 자리가
  `YOUR TURN` 카드가 되어 할 일을 쓴다(예: "Answer the question in the chat"). 색만으로 구분하지 않고 글자와 기호를 함께 쓴다.
- **진행**: 고른 경로 이름과 `step 5 of 12`. 단계 수는 그 경로가 지나는 단계만 센다.
- **묶음별 단계 목록**: 단계를 다섯 묶음으로 나눈다. Understand(intake, triage), Design(research, interview, spec, spec-review,
  slice), Build(plan, implement, accept), Check(verify, review), Deliver(handoff). 지금 묶음만 단계까지 펼치고, 끝난 묶음과 남은
  묶음은 한 줄로 접어 그 안의 단계 이름을 흐리게 적는다(한 번에 보이는 줄을 줄인다). 단계와 묶음은 `✓` 끝남, `●` 지금, `⏸` 나를
  기다림, `○` 아직, `–` 이번에는 필요 없어 건너뜀으로 표시한다. 사람이 나서는 단계(interview, spec-review, slice, plan, handoff의
  PR merge)와 그 단계가 든 남은 묶음에는 `you`를 미리 붙인다. 묶음 이름과 단계마다 하는 일은 core가 stage id로 정하고, 단계 라벨은
  adapter `graph`의 것을 쓴다.
- **고른 경로가 지나지 않는 단계는 그리지 않는다.** 목록 아래 한 줄로 "Not on this route: Research"처럼 적는다. 경로를 고르기 전에는
  모든 경로가 지나는 단계만 그리고, triage 아래에 고를 수 있는 경로 이름을 적는다.
- 카드 아래에 다음 단계를 흐리게 쓴다(`Next: Task breakdown · you will be asked`, 조건부로 묻는 interview·plan은 `may be asked`).
  경로를 고르기 전에는 다음 단계를 쓰지 않는다.
- `gh pr create`나 `bake handoff`의 출력에 PR 주소가 있으면 handoff가 `YOUR TURN`이 된다(할 일: review and merge). 출력은 도구 호출이
  끝난 뒤에 읽으므로 push가 실패했거나 다른 명령(`gh pr view`)이 찍은 주소는 세지 않는다. 이 규칙은 모든 adapter에 붙는다.
- 지금 단계나 이미 지난 단계는 경로 밖이어도 그린다. 앞 단계로 돌아가면(재작업) 그 뒤 단계는 다시 `○`가 된다. 묶음은 graph 순서에서
  이웃한 단계끼리 만든다(드문 순서의 graph도 위에서 아래로 읽힌다). 묶음 전체가 경로 밖이면 "Not on this route: Design"처럼 묶음 이름만 쓴다.
- 글자는 테마 색(`currentColor`)과 그 흐린 색만 쓰고, 상태 색은 도형에만 쓴다(밝은 테마의 대비). 터미널은 pane 폭에 맞춰 줄을 바꾸고,
  Svg는 긴 이름과 라벨을 `…`로 줄인다.
- 단계가 추정이면(§9) 지금 단계 라벨에 `?`를 붙인다. 아직 workflow가 시작되지 않았으면 시작하는 방법(`/bake` 또는 adapter의 스킬)을 쓴다.
- 되돌아온 단계(D52)는 카드 본문 끝에 `· rework after <단계 라벨>`과 몇 번째인지(`round 2 of 3`, 상한이 없으면 `round 2`)를 쓴다.
  경로를 바꿔 돌아왔으면 `· route changed from <경로>`를 쓴다. 이미 되돌아간 적 있는 단계에 다시 오면(재리뷰) 그 단계 줄 오른쪽에
  `round <n>`을 쓴다. 멈춘 handoff는 `YOUR TURN · Handoff stopped`와 이유를 쓰고, 작업을 그릴 때만 "See the inbox (/bake-floor)."를 붙인다. 작업이 없는 세션은 inbox에 항목이 없다(D98).
- 작업에 묶인 pane은 목록 아래에 `Files` 줄과 작업 자료 링크를 둔다(D53).
  작업에 spec이 있으면 제목 줄 다음, `Task:` 줄 바로 위에 `Spec: <spec 제목>` 한 줄(spec 줄)을 그린다. spec 제목은 spec.md의 첫 `# ` 줄이고,
  없으면 spec id다. spec 줄은 줄바꿈하지 않고 폭에 맞춰 `…`로 줄인다(D54).
  자료 버튼(누르면 경로나 브랜치를 복사하는 `Button`)을 누르면 복사 결과를 `$.ui.toast` 한 줄(복사 알림)로 띄운다. 성공은
  `Copied <label> path: <경로>`, 실패는 `Could not copy (<reason>). <label>: <경로>`이고, 알림의 경로는 HOME 아래면 `~`로 줄인다(D54).
  원격 화면(Desktop·VS Code·모바일)은 자료를 칩(둥근 테두리, 종류 배지, 이름, 흐린 보조 글, 늘 보이는 동작 버튼: D128 (9))으로 그리고,
  `Files` 묶음 위 여백 `md`, 칩은 한 줄에 하나씩 세로 리스트로 놓는다(`gap: 'xs'`). 터미널의 자료 목록은 그대로다(D54).
- adapter의 프로젝트 스킬로 시작한 세션도 spec이나 구현 단계에 들어서면 작업에 묶인다(D57). 그때부터 pane은 `/bake` 세션과 같이
  `Task:` 줄과 `Files`를 그리고, PR을 연 뒤에는 브랜치와 PR도 그린다. 프로젝트 스킬의 spec은 `bake spec new`로 만들지 않으므로
  spec 줄은 없다.
- **고르기 목록**(D73): `/bake-pane`을 한 번이라도 부른 뒤에는 자기 세션 보기의 단계 그림과 `Files` 아래에 이 프로젝트의 다른 열린
  작업을 그린다. 제목 줄은 `Other open tasks · read <HH:MM>`(목록을 읽은 시각)이고, 작업마다 진행 요약(D74) 두 줄을 글자로 쓴 `Button`
  (`pick-<i>`)을 내 차례 순서대로 둔다. 비었으면 `No other open tasks`. spec 없는 열린 작업도 넣는다. 목록은 `/bake-pane`을 다시 부를
  때만 다시 읽는다.
- **Activity와 크기 구간**(D143, D144): pane은 단계 그림 아래에 `Activity`를 둔다. 단계 하나가 한 줄이고(`✓ Build · 22m · 6 files edited ▸`), 지금 단계는 열려 최근 줄을 보이며, 사람을 기다린 시간(`waited 4m for you`)과 재작업(`again after Verification`)이 줄에 나온다. 그림은 자기 폭으로만 그리고, 넓은 Desktop 창은 왼쪽에 카드와 단계, 오른쪽에 Activity와 Files를 둔다.
- **고른 작업 보기**(D73): 고르기 목록의 버튼을 누르면 그 작업의 마지막 `stage` 줄로 자기 세션 보기와 같은 단계 그림, `Task:` 줄, spec 줄,
  `Files`를 그린다. 맨 위에 `← This session`(`pick-back`) 버튼을 두고, `elsewhere` 줄은 `Held by session <앞 8자> · view only`(잡은 세션이
  없으면 `No session holds it · view only`)다. 보기만 바꾸고 묶지 않는다. `/bake-floor` 동안에는 고르기 목록과 고른 작업 보기를 그리지 않는다.
- **진행 요약**(D74): factory floor는 작업마다 `summaryLines`의 두 줄을 그린다. 첫 줄은 `⏸ YOUR TURN · <단계> · <제목>`(멈춤이면
  `<단계> stopped`), `● <단계> · <제목>`, 또는 `○ Not started · <제목>`이고, 둘째 줄은 흐리게 `<경로> · step n of m · tasks k of n ·
  <project>/<id> · session <앞 8자>`다(없는 칸은 뺀다).

### 4.6.1 Real flows (실제 흐름)

pane이 끊기지 않고 그려야 하는 흐름이다(D52). 각 흐름은 `test/flows.spec.ts`가 이벤트 순서로 확인한다.

| id | 흐름 | 이벤트 | pane |
|---|---|---|---|
| R1 | verify 실패를 고친다 | verify에서 Edit → `bake verify` | `Bake is writing code, tests first` · `Again after Verification.` → 다시 Verification |
| R2 | review 지적을 고치고 같은 reviewer에게 다시 보낸다 | review에서 Edit → `bake verify` → `bake stage review` → `SendMessage` | `Again after Code review (1 of 3).` → Verification → Code review `2nd pass` |
| R3 | accept에서 결과를 거절하고 implementer를 다시 부른다 | accept에서 `Agent bake-implementer` | `Implementer is writing code, tests first` · `Again after Acceptance.` |
| R4 | spec gate 답으로 spec을 다시 쓴다 | spec-review에서 `bake stage spec` | `Bake is writing the spec` · `Again after Spec review.` |
| R5 | direct로 구현하다 설계가 필요해진다 | implement에서 `bake route design-first` → `bake stage spec` | `step 4 of 12 · Design first`, `The route changed from Direct.` |
| R6 | handoff가 멈춘다(push gate, 검증 부족, 3회 리뷰) | `bake handoff` 출력 `handoff stopped: <이유>` | `Your turn: Handoff stopped`, 이유. 멈춘 뒤 `bake verify`나 `bake stage review`로 고치면 `Again after Handoff.` |
| R7 | PR을 연 뒤 CI 실패나 PR 리뷰 지적을 고친다 | handoff에서 Edit → verify → review → `bake handoff`(기존 PR) | `Again after Handoff.` → … → `Your turn: Review and merge the pull request` |

세션 이어받기(D45)와 단계 추정 표시(§9)는 지금 동작 그대로다. `rework`, `rounds`, `blocked`도 `stage` 줄에 실려 이어받는다.
- 근거: 세로 목록, 상태마다 모양과 글자, 6줄 안팎, 고르지 않은 경로 숨김, gate는 할 일을 쓰는 별도 상태, 강조는 내 차례에만, 진행은
  개수로 [외부: Carbon progress indicator, Atlassian progress tracker, WCAG 1.4.1, NN/g visibility of system status, GitLab manual
  jobs, Buildkite block step, GOV.UK complete multiple tasks, clig.dev].

Example render (design-first route, spec-review gate open, two open decisions in the HTML spec; terminal lines,
Desktop draws the same words as an Svg and puts the spec button under it, D128):

```
Bake · team-app · bake
feat/csv-export

⏸ Your turn: Answer 2 open decisions in the spec
  First: Where the export button goes
  Recommended: In the report header
  [HTML] Open the spec at this decision
Add CSV export · step 5 of 12 · Design first

  ✓ Understand
  ● Design
    ○ Interview               skipped
    ✓ Spec
    ⏸ Spec review             you
    ○ Task breakdown          you
  ○ Build                     you
  ○ Check
  ○ Deliver                   you
  Skipped for this change: Research
```

### 4.7 Default workflow: bake skill

adapter에 실행 스킬이 없거나 adapter가 없는 프로젝트에서는 bake가 기본 workflow 스킬 `/bake`를 쓴다.
프로젝트 스킬과 같은 stage id와 경로를 갖지만, 프로젝트 고유 도구(ADR 도구, `verify.sh`, 팀 reviewer 렌즈)에 기대지 않는다.

```
  adapter.skill set? --yes--> project skill (adapter.skill)    same stage ids,
         |                                                      same mod pane,
         no                                                     same ledger
         v
  /bake  (general workflow; group: stage ids)
    Intake    intake: read CLAUDE.md / AGENTS.md / README, detect toolchain
              (package.json, pubspec.yaml, Cargo.toml, pyproject.toml, Makefile)
              -> draft adapter (status: inferred) -> you approve once
    Triage    triage: direct | spike-first | design-first | research-first
    Design    research, interview, spec, spec-review, slice
              (bake-specifier, bake-tasker)
    Build     plan*, implement, accept  (bake-implementer waves, TDD)
    Verify    verify: adapter verify.command once at checkpoint
    Review    review: bake-reviewer (correctness, test honesty, scope, secrets)
    Handoff   handoff: auto commit -> push gate -> push -> PR (D19)
```

- spec과 task 파일은 기본적으로 `$BAKE_HOME/<project>/specs/`에 둔다. 저장소에 두려면 adapter `specs_dir`에 경로를 적는다.
- 새 spec은 사람이 브라우저로 먼저 읽는 HTML 파일이다(`spec.html`, D119). `bake spec skeleton`이 스타일을 넣은 뼈대를 쓰고, specifier는 미완 절을 채운다. 이미 있는 `spec.md`는 그대로 읽는다.
- design-first는 목적, 제약, 성공 기준이 비었을 때만 spec 전에 세 질문 이하로 한 번 묻는다. 나머지 설계 선택은 spec gate에서 묻는다(D120).
- 설계가 갈리지만 해 보면 답이 나오는 변경은 `spike-first`로 짧게 시험 구현하고 시험 코드는 지운다. 결과는 같은 형식의 짧은 spec(X, D, A, 미니맵 `M` 블록)에 쓰고, 결정이 남을 때만 같은 파일에 O 블록을 더해 spec gate를 묻는다(D131, D136). 시험은 질문마다 판정 한 줄을 보이고, 계약이나 경계를 바꿔야 하거나 두 번 해도 답이 없으면 시험 코드를 지우고 design-first로 바꾼다(D137). spec과 interview 전에는 `bake gates history`로 사람이 추천안과 다르게 고른 지난 답을 brief에 적는다(D132).
- gate 질문은 결정 하나에 하나다. 묻기 전 `bake gates check --text`의 `lint:` 줄(묶음, 400자 넘음, 뜻 없는 코드)을 고친다(D130). gate 지표는 합의율과 질문 실패율로 나눠 잰다(D129).
- design-first는 specifier를 부르기 전에 brief(`brief.md`: 작업 id, 대상, 규칙 참조, interview 답, 가정)를 쓴다. brief는 `specs_dir`과 관계없이 늘 `$BAKE_HOME/<project>/specs/<spec-id>/`에 둔다(D46).
- 뼈대는 절 제목과 `<!-- bake: pending -->`만 있고(HTML spec은 `bake spec skeleton`이 쓴다, D119), specifier는 절마다 저장한다. spec.md에 미완 절이 남아 있으면 `/bake`는 brief와 spec.md로 이어 쓰기 dispatch를 하고, 없으면 spec-review로 간다. 새 세션은 `bake task bind`의 둘째 줄 `spec: <spec-id>`로 spec 폴더를 찾는다(D46).
- spec 폴더가 있는 변경의 PR 본문에는 spec 요약(문제, Intent, 결정과 이유, 수용 조건과 근거, 검증과 리뷰 결과)을 넣는다. user 모드는 spec id만 쓰고 `$BAKE_HOME` 절대 경로는 쓰지 않는다. project 모드는 저장소 안의 spec 경로를 적고 요약을 줄인다(D48).
- subagent 사용: direct와 작업이 하나인 wave는 메인 세션이 구현하고, 작업이 둘 이상인 wave만 implementer를 셋까지 띄운다(D59, D62). accept에서 바뀐 파일이 wave의 `files` 안에 드는지 본다(D58). reviewer 지적은 `막음`만 고친다(D60). 승인된 분해안은 `breakdown.md`에 남겨 tasker가 없어도 이어 간다(D63).
- 프로젝트 규칙(CLAUDE.md, AGENTS.md)이 `/bake`의 기본값보다 우선한다.
- 위임(D65, D66, D72): adapter에 `skill`이 있는 저장소에서 `/bake`를 부르면, `/bake`는 먼저 `bake doctor`를 돌린다. doctor의 마지막 줄이
  `→ 이 저장소는 /<skill> 흐름으로 진행한다. bake 절차를 쓰지 않는다.`이면 `Skill` 도구로 그 스킬을 부르고 요청 문장을 `args`로 그대로 넘긴 뒤
  자기 절차를 멈춘다. `bake stage`, `bake task`, bake agent를 부르지 않는다. 그 뒤 단계와 작업은 hook이 기록한다(D57, D67). 위임 호출이
  실패하면 이유를 보고하고 멈춘다. 무인 실행에는 적용하지 않는다.
  저장소에 `.claude/skills/<skill>/SKILL.md`가 있으면 그 줄은 파일 경로를 함께 적고, `/bake`는 `Skill`을 부르지 않고 그 파일을 Read로 읽어 따른다(D114).
- `/bake`는 workflow 개선을 먼저 시험하는 내 층의 실험장이다. `/bake`에서 효과가 확인된 개선만 팀 스킬(프로젝트 스킬) 변경 draft PR로 올린다(D33).

### 4.8 Self-improvement loop

skill loop(§4.2)는 사람의 교정에서 시작하는 반응형 고리다. self-improvement는 그 위에 한 겹을 더해,
bake가 지표에서 스스로 개선 후보를 찾고 검증한 뒤 사람에게 승인을 요청한다.

```
  signals                       hypothesis              candidate           evaluation                  decision
  +------------------------+    +-----------------+     +--------------+    +------------------------+   +-------------+
  | corrections (ledger)   |    | "spec gate is   |     | diff to a    |    | regression cases       |   | you approve |
  | metrics: gate rejects, |--->|  rejected 40%:  |---->| personal-    |--->| + holdout cases the    |-->| -> commit   |
  |  rework, first verify, |    |  specifier      |     | layer file   |    |   observer never sees  |   |    in bake  |
  |  task time, wait time  |    |  misses limits" |     | (skill, agent|    | + baseline comparison  |   |    repo     |
  | stage '?' rate         |    +-----------------+     |  stage map)  |    |   (claude plugin eval) |   +------+------+
  +------------------------+                            +--------------+    +------------------------+          |
            ^                                                                                                   |
            +---------------- live metrics after release: worse -> rollback proposal (git revert in bake) ------+
```

- 고칠 수 있는 범위: 내 층만이다. `/bake` 스킬, bake 에이전트 프롬프트, `lib/stage.ts` 대응 규칙, adapter 추론 규칙.
  프로젝트 층은 이 고리에서도 승인 뒤 draft PR로만 나간다(D33).
- 스스로 승인하지 않는다(D10). 모든 후보는 근거 교정 id나 지표를 인용한다.
- holdout 사례는 observer가 읽지 못하는 위치에 두고 평가에만 쓴다(D24).
- 평가 비용 상한을 두고, 넘으면 멈추고 묻는다.
- 쓰지 않는 규칙을 지우는 제안도 같은 고리로 낸다.

### 4.9 Adapter schema (adapter 필드)

adapter 필드는 이 표에만 정의한다. 다른 절은 필드 이름으로만 가리킨다. [리뷰]

| 필드 | 뜻 | 단계 |
|---|---|---|
| `project` | `$BAKE_HOME/<project>/`의 키. 판별 규칙은 D30 | F0 |
| `match.remote` | 이 adapter를 고르는 `origin` URL 패턴 | F0 |
| `match.path` | 이 adapter를 고르는 주 worktree의 절대 경로. `origin`이 없는 저장소를 가리킨다(D92). `match`에는 `remote`나 `path` 중 하나 이상이 있어야 한다 | 개선(D92) |
| `status` | `approved` 또는 `inferred`(`/bake`가 추론, 사람 승인 전) | F0 |
| `skill` | 실행 스킬 이름. 없으면 `/bake`. `bake adapter approve --skill <name>`이 쓰고 진입 규칙을 맞춘다(D115) | F0 |
| `stage_map` | 도구 이벤트 → stage id 대응 규칙 | F0 |
| `graph` | 노드(stage id와 표시 라벨), 연결, 분기 이름. `graph.rework`(선택): 되돌아감 `{from, to, max?}` 목록(D52). `graph.cycles`(선택): rework로 세지 않는 정상 되돌아감 `{from, to}` 목록(D95). 규칙의 `force_route`는 `true` 또는 덮어쓸 경로 목록(D97) | F0 |
| `verify.command`, `verify.approved` | 최종 검증 명령과 승인 여부(D25) | F1 |
| `verify.test_count` | 검증 출력에서 실행된 테스트 수를 읽는 정규식(첫 캡처 그룹). 없으면 core의 일반 패턴(flutter, node, jest, pytest, cargo 등) | F1 |
| `git.base` | 기능 브랜치의 기준 브랜치. 없으면 `origin/HEAD` 또는 main·master | F1 |
| `git.protected` | 커밋·push하지 않을 브랜치 패턴. 없으면 main·master·develop·production·release/*. `git.base`는 늘 포함 | F1 |
| `git.allowed_remotes` | push할 수 있는 remote(D19) | F1 |
| `git.sensitive_paths` | push gate가 막는 경로 패턴(D19) | F1 |
| `worktree.create`, `worktree.dispose` | 작업 worktree를 만들고 지우는 명령. `{branch}`, `{slug}`, `{path}`, `{task}`를 채운다(예: `wt new {slug}`). 없으면 저장소 옆 `<repo>.bake-worktrees/<task>`에 `git worktree add` | F1 |
| `worktree.branch` | `worktree.create`가 브랜치 이름을 스스로 정할 때 그 이름의 틀(예: `feat/jh/{slug}`). bake는 실제 브랜치를 `tasks/<task-id>/worktree.json`에 남긴다 | F1 |
| `headless.allowed_tools` | 무인 실행에서 허용할 도구 목록(D31). core의 읽기 전용 명령 집합과 meta 도구(D38)가 늘 더해진다. Edit·Write는 worktree와 specs 폴더로 좁혀진다(D41) | F1 |
| `headless.allowed_domains` | 무인 실행의 sandbox 안 명령이 닿을 수 있는 호스트(D41). 없으면 없음 | F1 |
| `limits.concurrent`, `limits.task_minutes`, `limits.daily_tasks`, `limits.daily_tokens` | 동시 실행 상한(D28). `daily_tokens`는 오늘 실행들이 쓴 토큰 합(`claude -p` JSON 결과의 `usage`)의 상한 | F1 |
| `specs_dir` | `/bake` spec 위치. 없으면 `$BAKE_HOME/<project>/specs/`. `.` 마디를 빼고 고정 폴더 이름으로 시작해야 한다(D93). `layout`이 있으면 무시한다(D86) 새 버전이 실리면 `layout.spec`으로 옮겨진다(D90) | F1 |
| `artifacts.spec`, `artifacts.tasks` | 프로젝트 스킬이 쓰는 spec 파일과 작업 파일의 경로를 알아보는 정규식(선택). 저장소 루트 기준 상대 경로(슬래시 구분)에 건다. 문법은 `stage_map`의 `match`와 같다. `stage.detect`가 맞는 경로를 작업 기록의 `artifact` 줄로 남긴다(D68). `layout`이 있으면 무시한다(D86) | 개선(D68) |
| `layout` | spec, task, research 문서의 위치 틀(선택, D86). 경로는 저장소 루트 기준이고 `..`과 절대 경로는 쓰지 않는다. 자리표시는 `/` 없는 한 마디에 맞고 `{n}`·`{slug}`·`{topic}`은 마지막 마디에만 둔다. 있으면 `bake spec new`가 만들 곳, `stage.detect`의 산출물과 승인된 spec 수정 정규식, `bake spec`과 `bake task files`가 찾는 파일을 이 틀로 계산하고, `specs_dir`, `artifacts.spec`, `artifacts.tasks`는 읽지 않는다(`bake doctor`와 `bake adapter validate`가 경고한다). 없으면 `specs_dir`·`artifacts`가 지금 뜻 그대로다 | 개선(D86) |
| `layout.spec` | spec 파일 틀. `{id}` 필수(예: `docs/design/specs/{id}.md`, `docs/specs/{id}/spec.md`) | 개선(D86) |
| `layout.tasks` | task 파일 틀. `{id}`, `{n}` 필수, `{slug}` 선택(예: `.tasks/{id}/vs-{n}-{slug}.md`). 없고 `layout.spec`이 `{id}/spec.md`로 끝나면 그 폴더의 `tasks/{n}-{slug}.md`, 아니면 task 파일이 없다 | 개선(D86) |
| `layout.research` | research 파일 틀. `{id}`, `{topic}` 필수. 없고 `layout.spec`이 `{id}/spec.md`로 끝나면 그 폴더의 `research/{topic}.md`, 아니면 없다 | 개선(D86) |
| `layout.named` | spec id가 없는 문서의 별칭(선택). 이름 → 저장소 경로(예: `{"main": "docs/SPEC.md"}`). 참조는 `<이름>:<ID>`(D79) | 개선(D86) |
| `project_layer.proposal_paths` | 프로젝트 층 제안(draft PR)이 고칠 수 있는 파일(표준, lint, ADR). 이 밖의 파일을 고치는 제안은 내지 않는다(D33) | F2 |
| `retro.remind_after` | `retro.remind`가 알리는 열린 교정 수. 없으면 5 | F2 |
| `candidates.prompt_signals` | `true`면 사람 프롬프트의 부정·방향 전환 단어로 교정 후보(`prompt` 출처)를 쓴다. 없거나 `false`면 쓰지 않고, `bake retro candidates`도 이미 쌓인 `prompt` 후보를 보이지 않는다(D123) | 개선(D123) |
| `gates.auto_approve` | 자동 승인으로 바꾼 gate 종류. `bake gates accept`로만 바뀐다(D29) | F3 |
| `monitor.sources` | 운영 신호 출처: `{kind: "ci", branch?}` 또는 `{kind: "command", name, command}`(JSON 배열을 출력하는 명령) | F4 |

### 4.10 Mechanism ledger (장치 장부)

bake가 모델의 약점을 메우려고 넣은 장치와 뺄 때 볼 신호다(D135). 신호는 `bake metrics`, `bake gates stats`, `bake assertions`로 잰다.

| 장치 | 메우는 약점 | 뺄 때 볼 신호 |
| --- | --- | --- |
| 단계 추정 규칙(`lib/stage.ts`, stage map) | 모델이 자기 단계를 빠짐없이 알리지 않는다 | `/bake` 세션에서 `bake stage` 알림이 모든 단계에 있고 `uncertainRate`가 0이면 추정 규칙을 줄인다 |
| 위임 기준(D59, D62) | 작은 일에도 subagent를 띄워 맥락을 다시 모은다 | 메인 세션 구현과 implementer 구현의 첫 verify 통과율이 같으면 기준을 뺀다 |
| interview 상한(D120) | 코드를 읽지 않고 사람에게 묻는다 | interview gate의 질문 실패율이 0.1 밑이면 상한을 푼다 |
| gate 질문 형식과 검사(D56, D130) | 묶음 질문, 긴 질문, 뜻 없는 코드를 쓴다 | `questionFailure`가 석 달 동안 0.1 밑이면 형식 지시를 줄이고 검사만 둔다 |
| 테스트 정직성 지시(D125) | 기존 테스트를 고쳐 통과시킨다 | 지시를 빼고 돌린 holdout에서 `bake assertions`가 찾는 줄이 늘지 않으면 뺀다 |
| 별도 reviewer(D60) | 작성한 맥락 안에서는 자기 결함을 못 본다 | reviewer의 `막음` 지적이 석 달 동안 없고 빠져나간 결함이 늘지 않으면 리뷰를 가볍게 한다 |
| 해 보고 쓰는 경로(D131) | 해 보면 알 일을 문서로 추측한다 | design-first spec gate의 `agreement`가 spike 없이도 0.8을 넘으면 기본 경로에서 뺀다 |
| 미니맵(D136) | 구현물이 어디 있는지 매번 다시 찾고, 문서에서 개념과 관계를 추측으로 뽑는다 | 미니맵 `at`이 가리키는 자리를 리뷰와 다음 작업이 읽지 않고, 온톨로지 추출이 M 블록 없이도 같은 관계를 `stated`로 뽑으면 뺀다 |
| 시험을 끝내는 기준(D137) | 시험이 처음 질문보다 큰 문제로 번지고, 계약이나 경계를 사람과 맞추지 않은 채 코드로 정한다 | `bake gates history`에서 전환한 시험 뒤의 spec gate가 시험 없이 바로 design-first로 간 변경과 `agreement`가 같으면 질문마다의 판정 줄을 뺀다. 전환 기준은 D131의 design-first 기준과 같아 따로 빼지 않는다 |
| 시험 시작과 삭제 명령(D138) | 더러운 트리에서 시험 코드를 지우다 사람의 파일을 지운다 | 없음. 사람의 파일을 지키는 하한이다(D133과 같다) |
| `check` 필드 검사(D138) | 수용 조건의 확인 방법에 셸 명령을 적어, reviewer와 근거 줄이 가리킬 테스트 파일이 없다 | `bake spec check`가 이 규칙으로 낸 오류가 석 달 동안 없으면 뺀다 |
| 확인 먼저와 지난 답(D132) | 확인하지 않은 사실과 사람의 방향을 모른 채 추천한다 | spec gate의 clarify 비율과 `agreement`가 지시 없이도 같으면 뺀다 |
| 자동 승인 하한과 감사(D133) | 사람이 읽지 않고 추천안을 고른다 | 없음. 사람의 판단을 지키는 하한이다 |
| 프롬프트 층 예산(D134) | 규칙이 쌓여 실행마다 비용이 는다 | 없음. 다른 장치를 빼는 근거다 |

## 5. Decisions (결정 사항)

| # | 질문 | 결정 | 이유 |
|---|---|---|---|
| D1 | 이름과 위치 | `bake`, `/HOME/workspace/bake` 별도 git 저장소 [결정] | 팀 저장소에 두면 `.claude/` 변경마다 `tools/check_push_gate.sh`가 확인을 요구하고 [확인 `tools/check_push_gate.sh` `path_findings`], sprint에 합치려면 팀 리뷰가 필요하다. 평가 도구를 저장소 밖으로 옮긴 전례도 있다 |
| D2 | 팀 하네스와의 관계 | 감싼다. 실행은 프로젝트 스킬에 위임한다 [결정] | 복사본은 팀이 프로젝트 스킬을 바꿀 때마다 어긋난다 |
| D3 | 승격 경로 | 두 갈래. 내 층(프로젝트를 모르는 것)은 승인 후 바로 반영한다. 프로젝트에 매인 규칙은 팀 프로젝트든 개인 프로젝트든 그 프로젝트 안에 두고, 승인 뒤 draft PR로만 낸다(D33). bake에는 프로젝트별 규칙을 두지 않는다 [결정] [결정 2026-10-22: 프로젝트 규칙은 프로젝트에] | 팀 계약을 혼자 바꿀 수 없다. 프로젝트 규칙이 프로젝트에 있어야 팀, lint, Codex, bake를 켜지 않은 세션도 같이 배운다 |
| D4 | 승격 우선순위 | 가장 기계적인 층부터 | 프롬프트가 불어나는 것을 막고, Codex 같은 다른 런타임도 같이 배운다 |
| D5 | 데이터 위치 | 저장소 밖 `$BAKE_HOME`, 기본값 `/HOME/.bake`. 프로젝트마다 `/HOME/.bake/<project>/` [결정] | 교정 기록과 실행 기록은 개인의 작업 기록이라 팀 저장소에 두지 않는다. 회사 코드는 여기에도 두지 않는다(D32). `wt dispose` 때 워크트리와 함께 지워지지도 않는다. 끝난 평가 장비인 `harness-eval`과 수명이 달라 그 안에 두지 않는다 |
| D6 | 켜는 방법 | marketplace에서 설치한다(D42). 기본은 user 범위라 모든 프로젝트의 터미널·Desktop 세션에서 켜지고, 프로젝트 하나에만 쓰려면 `--scope local`로 설치한다. 설정 파일은 사람이 실행한 `claude plugin` 명령이 쓰고, bake 코드는 Claude Code 설정 파일(`~/.claude/settings.json`, `.claude/settings*.json`)을 쓰지 않는다. 무인 실행(`run-task`, `bake open`)은 자기를 실행한 설치본을 `--plugin-dir`로 넘겨 같은 버전을 싣는다. bake를 고치는 사람은 `bake dev`로 checkout을 싣는다 [결정] [결정 2026-10-22: marketplace 배포, user 범위 기본] | 한 줄로 설치해야 쓰기 쉽다. `--plugin-dir`로 실은 플러그인이 같은 이름의 설치본을 대신한다 [확인 2.1.307: 설치본과 `--plugin-dir`을 함께 주면 `--plugin-dir` 쪽 hook만 돌았다]. 기존 `cld` 같은 별칭과 섞지 않는다 |
| D7 | 실행 위치와 무인 실행 구조 | 로컬만 [결정]. 무인 실행은 세 부분으로 나눈다 [결정: 이벤트 기반 감독] [리뷰]. **(1) 감독 `bake tick`**: 작업 상태(`tasks/<task-id>/status.json`)를 쓰는 유일한 주체다. 이벤트 기록에서 상태를 계산하는 규칙은 §8.1의 표 하나다. 계산한 상태가 직전과 다를 때만 쓴다. 대기열에서 작업을 골라 `run-task`를 띄우고, 답이 온 작업을 재개하고, 죽은 작업을 찾고, 병합된 작업을 보관한다. **(2) 작업 실행기 `bake run-task <id>`**: 작업 하나마다 하나씩 뜬다. 먼저 `tasks/<task-id>/run.lock`을 `flock`으로 잡고, 잡은 뒤에야 `started` 이벤트(재개라면 사용한 답의 id `answer_id` 포함)를 남긴다. 그다음 `claude -p --plugin-dir`(재개는 `--resume`)을 띄우는데, 잠금 fd를 자식에게 물려준다. 그래서 잠금은 실행기와 `claude`가 둘 다 끝나야 풀린다. 끝나면 종료 코드를 `exited` 이벤트로 남기고, PC 전체에 하나뿐인 깨우기 전용 빈 파일 `$BAKE_HOME/.wake`를 건드린다. 모든 프로젝트의 launchd 에이전트가 이 파일을 지켜보므로, 어느 프로젝트의 작업이 끝나도 상한 때문에 기다리던 다른 프로젝트의 작업이 바로 시작되고 실패 알림도 늦지 않는다. **(3) 깨우기**: 프로젝트마다 macOS launchd 사용자 에이전트(job) 하나가 `WatchPaths`로 자기 프로젝트의 `queue/`(새 작업 요청)와 `answers/`(내 답), 그리고 `$BAKE_HOME/.wake`만 지켜보다가 바뀌면 `tick`을 띄운다. `tick`과 실행기와 hook이 쓰는 `tasks/`와 `inbox/`는 지켜보지 않으므로 `tick`이 스스로를 깨우지 않는다. 이벤트가 없는 일(PR 병합 확인, 죽은 작업 찾기)을 위해 15분 주기 실행(`StartInterval`)을 안전망으로 둔다. launchd는 같은 job을 동시에 하나만 띄운다(§9). 손으로 `bake tick`을 부를 때를 위해 `$BAKE_HOME/<project>/tick.lock`도 둔다 | 클라우드 예약 실행은 GitHub을 새로 clone하고 로컬 저장소를 못 본다 [외부: code.claude.com/docs/en/routines]. Desktop 예약 작업은 앱이 켜져 있을 때만 돈다. 상태를 쓰는 쪽이 하나뿐이라 hook과 감독 사이의 경쟁이 없다. 파일 변경으로 깨우므로 답을 넣은 뒤 재개까지 기다리지 않는다. 늘 떠 있는 데몬은 죽었을 때의 복구와 업데이트를 따로 관리해야 해서 쓰지 않는다 |
| D8 | 교정 기록 방식 | 교정이 있을 때만 한 건에 파일 하나를 쓴다. 사람의 교정은 `/bake-note`, 기계 교정(CI 실패, revert, regression-fix)은 failure collector(F2)만 쓴다. hook은 교정을 쓰지 않는다. 단, `candidate.record` hook은 교정 후보만 `candidates.jsonl`에 쓴다(D55). 후보는 교정이 아니다. 사람이 `/bake-retro`에서 고른 후보만 `/bake-note`와 같은 `bake note`로 교정이 된다 [리뷰] [결정 2026-10-29: 사람(후보 포착을 1단계 spec으로)] | 교정은 사람이 확인한 것만 남는다. 확인 전의 재료는 교정과 다른 파일에 두므로 교정을 쓰는 주체는 여전히 둘이고, 기록이 어디서 왔는지 분명하다. 교정 신호가 없는 실행은 후보도 남기지 않는다 |
| D9 | 과적합 방지 | observer는 같은 패턴 2건 이상이거나 blocker 1건일 때만 스스로 제안한다. 단, `/bake-retro`에서 사람이 특정 교정을 직접 지목하면 1건이라도 제안한다 [리뷰] | 한 번의 교정은 우연일 수 있다. 사람이 지목한 교정은 우연이 아니라고 사람이 판단한 것이다. 첫 이정표의 enum `Kind` 교정(severity `major`)은 이 경로로 돈다 |
| D10 | 변경 승인 | 하네스를 바꾸는 모든 변경(승격, self-improvement 후보, gate 자동 승인 전환)은 사람이 승인한다. 프로젝트 코드의 커밋·push·PR은 D19를 따른다. 대상 저장소가 bake 자신이면 D19를 적용하지 않고 이 규칙을 따른다 [리뷰]. 사람이 시킨 bake 구현 작업의 커밋은 D36을 따른다 | 하네스가 스스로 규칙을 바꾸면 추적할 수 없다. 프로젝트 코드는 검증과 기계 방어선이 지키지만, 하네스 변경은 그 방어선 자체를 바꾼다 |
| D11 | 이름 짓기 | 교정을 기록하는 스킬은 `/bake-note`, 회고는 `/bake-retro`, 기본 workflow는 `/bake`다. hook은 `<area>.<action>`으로 부른다 | 한 개념에 한 용어 |
| D12 | 첫 이정표 | 실제 교정 한 건(enum `Kind`)을 기록부터 승격까지 끝까지 돌린다. F0 전체와 F2 최소판(§11)이다 [결정] | 루프를 작게라도 한 번 닫아야 설계가 맞는지 안다 |
| D13 | `harness-eval` 도구 | 가져오지 않고 그대로 둔다. bake는 필요한 기능을 새로 만든다 [결정] | `harness-eval`은 끝난 평가의 기록으로 남긴다 |
| D14 | 범용성 | core는 프로젝트를 모른다. core 자신의 이름은 예외다(D50). 프로젝트마다 다른 것은 adapter 파일 하나에만 둔다(필드는 §4.9, 위치는 D43). adapter가 없으면 `/bake`의 내장 그래프를 쓰고, 교정 기록과 skill loop는 그대로 동작한다. 팀 프로젝트 adapter의 F0 필드(`project`, `match.remote`, `status`, `skill`, `stage_map`, `graph`)는 F0에 만든다 [결정: 범용 요구] [리뷰: F0 adapter] | 다른 프로젝트에 붙일 때 파일 하나만 쓰면 된다. hook이 읽어야 하므로 JSON이다. 단계 판별과 pane은 대응표와 그래프가 있어야 동작하므로 그 필드는 F0에 필요하다 |
| D15 | 단계 판별 | 팀 스킬을 고치지 않는다. hook이 도구 이벤트(어떤 스킬·서브에이전트·명령이 불렸는지)와 사용자 프롬프트의 슬래시 명령을 보고 adapter `stage_map`으로 단계를 추정한다 | 스킬이 단계를 직접 알리게 하려면 프로젝트 스킬을 고쳐야 한다(D2 위반) |
| D16 | 단계 표시 | 한 줄짜리 상태 줄이 아니라 **workflow 다이어그램 위에 현재 위치를 표시**한다. 다이어그램은 bake 플러그인이 함께 싣는 **Claude Code mod의 pane**에 그린다. 자기 세션 보기는 타이머 없이, 자기 세션 이벤트(`session.start`, `prompt.submit`, `tool.call`, `turn.complete`)를 받았을 때만 단계를 다시 계산하고 **단계가 바뀌었을 때만** `$.ui.invalidate`로 다시 그린다. 세션이 작업에 묶였으면(D45) 같은 이벤트 때 그 작업 이벤트 기록의 수정 시각을 비교해 바뀌었을 때만 다시 읽는다. 그래서 다른 세션이 이어 간 작업은 이 세션의 다음 이벤트에서 맞춰진다. factory floor 보기(D27)만 예외다 [결정: 다이어그램 방식, 이벤트 기반 갱신. 사용자 제안: mod] [결정 2026-10-23: spec gate, 자기 세션 보기에 타이머를 두지 않음] [외부: code.claude.com/docs/en/plugins/mods] | 대화 옆에 바로 보이고 따로 띄울 프로그램이나 서버가 없다. mod는 플러그인의 일부라 D6의 `--plugin-dir` 하나로 함께 켜진다. 자기 세션 안에서 돌아서 어느 세션을 그릴지 헷갈리지 않는다. 다른 세션의 진행을 바로 보는 곳은 factory floor와, 사람이 `/bake-pane`을 불렀을 때의 고르기 목록(D73)이다 |
| D18 | 단계 판별 위치 | 이벤트를 단계로 바꾸는 규칙과 작업 묶기 출력을 읽는 규칙은 TS 모듈 하나(`lib/stage.ts`)에만 둔다. hook(`node`로 실행)은 이 모듈로 판별해 상태 파일과 작업 이벤트 기록(D45)에 쓴다. mod는 같은 모듈로 자기 세션 이벤트를 판별한다. 세션이 작업에 묶이지 않았으면 그 판별로 그리고, 묶였으면 hook이 쓴 그 작업 이벤트 기록을 자기 세션 이벤트 때 읽어 그린다. 자기 세션 보기가 읽는 파일은 둘뿐이다: 시작할 때 자기 세션 `state/<session-id>.json`의 `task_id`, 그리고 그 `task_id`가 가리키는 작업 이벤트 기록 하나(사람이 `/bake-pane`을 부르거나 고를 때는 D73). `tasks/`를 훑는 것은 factory floor 보기(D27)와 `/bake-pane`의 고르기 목록(D73)뿐이다. mod는 bake 데이터에 쓰지 않는다 | mod hook은 `claude -p`, Agent SDK, 클라우드 세션에서도 돌지만, 그리지는 못한다 [외부: mods overview "Where mods run"] [확인 spike, `claude -p`에서 `isInteractive: false`로 mod 이벤트 수신, 2.1.307]. 그래서 무인 실행에서 mod가 할 수 있는 일은 상태 기록뿐이고, 그 일은 hook에 둔다. 상태 파일을 쓰는 쪽을 하나로 두고(D20), 임시 파일에 쓴 뒤 이름을 바꿔 교체하는 규칙(§8)을 지키기 위해서다. mod의 `$.fs.write`는 원자적이지 않다 [외부: mods reference]. mod는 무인 실행에서도 돌지만 상태 파일을 쓰지 않는다. 자기 세션 보기가 상태 파일을 읽지 않으므로 hook과 mod의 실행 순서에 기대지 않는다. `node`는 이 PC에 있다 [확인 `node --version` v26.10.0]. 작업 이벤트 기록은 덧붙이기만 하므로 mod가 읽는 도중 hook이 써도 깨진 마지막 줄만 건너뛰면 된다(§8). mod가 hook보다 먼저 읽어 한 번 늦게 그릴 수 있지만 같은 턴의 `turn.complete`에서 맞춰진다 |
| D19 | 커밋·push·PR | 기본값은 자동이다. 검증을 통과하면 기능 브랜치에 커밋하고 push한 뒤 PR을 연다 [결정: 사람이 병목이 되지 않게]. 기계 방어선: (1) 기본 브랜치와 보호 브랜치(adapter `git.base`와 `git.protected`, 없으면 core 기본값 main·master·develop·production·release/*)에는 커밋하지 않고, 병합하지 않고, force push하지 않는다. 무인 실행의 push는 `headless.guard`가 모양까지 검사한다: force, `+` refspec, 삭제, 일괄 push, 기준·보호 브랜치로의 push는 막는다(D38). (2) push 전에 범위 안 모든 커밋을 검사하는 push gate를 돌린다. 비밀값 패턴은 bake core가, 민감 경로는 adapter `git.sensitive_paths`가 정한다. 걸리면 그 작업만 inbox로 보내고 나머지는 계속 간다. (3) PR은 `reviews/<HEAD sha>`에 `bake-reviewer` 통과 기록이 있어야 연다. 기록은 `review.record` hook만 쓴다. hook은 `SubagentStop` 입력의 `last_assistant_message`에서 `판정:` 줄을 읽는다 [외부: hooks 문서] (팀 프로젝트 `record-review.sh`와 같은 방식 [확인 `.claude/hooks/record-review.sh`]). (4) push할 remote는 `git.allowed_remotes`에 있어야 한다. (5) 검증이 약하면 push하지 않는다(D25). 프로젝트 스킬이 자기 규칙으로 커밋·push하면 그 규칙을 따른다 | 사람의 판단을 단계마다가 아니라 PR 병합 한 곳으로 모은다. 팀 프로젝트가 `ADR-20261021-007`로 같은 모델을 쓰고 있다. 그 push gate의 비밀값 **패턴**은 프로젝트와 무관해서 가져온다. 제외 경로와 테스트 경로 규칙은 프로젝트에 맞춰져 있어 가져오지 않는다 [확인 `tools/check_push_gate.sh` `secret_findings`]. 검증만으로는 비밀값 유출, 엉뚱한 remote, 범위 이탈을 막지 못한다 |
| D20 | queue와 inbox | F1에 둔다 [결정]. 항목 하나가 파일 하나다(`queue/<task-id>.json`, `inbox/<item-id>.json`). 파일마다 쓰는 쪽은 하나다: 작업 요청(`queue/<task-id>.json`)은 `bake add`가 한 번 쓰고, 작업 상태(`tasks/<task-id>/status.json`)는 `tick`만 쓰고, 작업 이벤트 기록(`tasks/<task-id>/events.jsonl`)에는 실행기, hook, `bake open`, `bake ask`, `bake retry`, `bake handoff`, `bake task new`·`end`, `bake task files`(D75), `bake spec new --task`(D45)가 한 줄씩 덧붙이기만 하고, inbox 항목은 만든 쪽이 새 파일로 한 번 쓰고, 답은 `bake answer`가 `answers/<item-id>.json`이라는 새 파일로 쓴다 [리뷰]. 항목을 닫는 답은 `tick`과 몇 명령, 상태 알림을 만드는 쪽도 쓴다(D99–D101, D103). inbox 항목은 막는 것(gate 질문, push gate 경고, 실패해서 멈춘 작업, 대화형으로 넘길 작업)과 막지 않는 것(병합 대기 PR, 승격 제안, 팀 제안서, 섞인 흐름 경고 `mixed-flow`(D69))으로 나눈다. 막힌 작업은 그 작업만 멈추고 다른 작업은 계속 간다. 병합 대기 PR 항목에는 검증 결과, 리뷰 판정, diff 크기, push gate 결과를 함께 담는다 | 자동 push 뒤 병목은 PR 병합으로 옮겨 간다. 항목마다 파일을 따로 쓰면 동시에 도는 작업끼리 같은 파일을 고치지 않는다 |
| D21 | F0에서 그릴 화면 | Desktop(`Svg`)을 먼저 그리고, 터미널(`Box`/`Text`)은 F1에 더한다 [결정] | 평소 Desktop에서 일한다. 두 화면은 같은 단계 정보를 쓰므로 터미널은 나중에 더하기 쉽다 |
| D22 | `/bake` 스킬 범위 | F1에 직행 경로만, F2에 설계 먼저와 조사 먼저 경로를 만든다 [결정] | 첫 이정표는 프로젝트 스킬 위에서 돈다. 직행만으로도 adapter가 없는 프로젝트에서 교정 기록과 pane이 동작하는지 확인된다 |
| D23 | self-improvement 시점 | F3에서 회귀 사례·지표와 함께 붙인다 [결정] | 지표와 holdout 사례 없이 스스로 고치면 개선인지 확인할 수 없다 |
| D24 | holdout 사례 위치 | `$BAKE_HOME/<project>/holdout/`에 두고, observer 에이전트 정의의 읽기 허용 범위에서 뺀다. 평가 실행기만 읽는다 [결정]. 구현: observer의 도구는 `SendMessage` 하나라 파일을 읽지 못하고, 필요한 교정은 `bake retro prepare`가 프롬프트로 넘긴다. `read.log`가 그래도 읽기를 남기고 holdout 경로를 막는다 [확인 `TodoWrite`만 둔 정의는 도구 0개로 실행이 거부됐다] | bake 저장소에 두면 observer가 코드를 읽다가 사례를 볼 수 있고, 그러면 개선이 사례에만 맞춰진다 |
| D25 | 검증이 약할 때 | adapter `verify.approved`가 참이고 이번 실행에서 테스트를 1개 이상 실제로 돌렸을 때만 push한다. 아니면 커밋까지만 하고 inbox에 막는 항목으로 올린다 [결정] | 자동 push(D19)의 근거가 검증이다. 처음 보는 프로젝트에서 추론한 검증은 비어 있을 수 있으므로, 검증이 없는 곳에서만 사람이 개입한다 |
| D26 | 무인 실행 중 gate | 무인 실행(`claude -p`)에서는 `AskUserQuestion`이 답을 받을 수 없다 [확인 팀 프로젝트 harness eval spec §4]. `/bake`는 무인 실행에서 gate를 만나면 질문을 inbox에 쓰고 세션을 끝낸다. 답이 오면 `tick`이 `bake run-task`로 `claude -p --resume <session>`을 띄워 답을 넘긴다. `tick`은 어떤 `started` 이벤트의 `answer_id`에도 없는 답만 새 답으로 보므로, 같은 답으로 두 번 재개하지 않는다. 프로젝트 스킬은 무인 실행에서 직행 경로로 판정된 작업만 돌린다. 그래도 프로젝트 스킬이 사용자에게 묻는 순간(plan gate, 설계 먼저로의 승격, push gate의 확인 요청)은 올 수 있다. 이 순간은 `headless.guard` hook이 잡는다. 다만 `claude -p`에는 `AskUserQuestion`이 없으므로(§9) 무인 실행의 질문은 `bake ask`로 보낸다: `/bake`면 gate 항목과 `asked`, 프로젝트 스킬이면 "대화형으로 넘김" 항목과 `needs_interactive`를 남기고, 그 뒤 도구 호출은 `headless.guard`가 막는다. 무인 작업 프롬프트와 `/bake` 스킬이 이를 지시한다. `run-task`가 띄운 세션에서만(`BAKE_HEADLESS=1`) 켜지는 이 hook은 `PreToolUse`에서 `AskUserQuestion`을 막고, 질문 내용을 inbox 항목으로 쓰고, 작업 이벤트 기록에 `asked`(`/bake` gate) 또는 `needs_interactive`(프로젝트 스킬의 질문)를 덧붙인 뒤 세션을 멈춘다(hook 출력 `continue: false`). 그 뒤로 같은 세션의 도구 호출은 모두 막는다. `tick`은 이 이벤트로 작업 상태를 `waiting` 또는 `interactive`로 계산한다. `waiting`은 `bake answer`의 답으로 재개하고, `interactive`는 "대화형으로 넘김" 항목이 되어 나는 `bake open <task>`로 그 세션을 대화형으로 이어 간다. `bake open`은 `opened` 이벤트를 남기고, 그 뒤로 `tick`은 그 작업을 띄우거나 재개하지 않고 병합 뒤 보관만 한다. 세션의 종료 코드나 모델의 말이 아니라 이 hook이 남긴 이벤트가 판별 근거다 [결정] [리뷰: 판별 신호] | tmux로 화면을 읽어 대신 답하는 방식은 화면 문자열에 기대서 깨지기 쉽다. 프로젝트 스킬은 고칠 수 없으므로(D2) 묻는 순간을 대화형으로 넘기는 것이 유일하게 안전한 처리다 |
| D27 | inbox를 보는 곳 | workflow mod pane에 "factory floor" 보기를 더한다. 대기열의 모든 작업 위치와 inbox를 함께 보여 준다. 대화형 작업(D45)도 같은 목록에 들고, 작업마다 작업 이벤트 기록의 마지막 단계, 잡은 세션, 대기 여부를 보인다. 대화형 작업은 `bake task end`로 끝나거나 보관될 때까지 목록에 남는다. 10초 확인에는 각 작업 `events.jsonl`의 수정 시각을 더한다(새 타이머 없음). 이 보기는 다른 세션의 상태 파일을 읽어야 하므로, 이 보기가 열려 있는 동안에만 10초 간격으로 `queue/`, `tasks/`, `inbox/`, `state/`의 수정 시각을 보고 바뀐 것이 있을 때만 다시 그린다. 막는 항목이 생겼다는 macOS 알림은 그 항목을 만든 쪽(`headless.guard`, push gate, 작업 실행기, `tick`)이 만든 즉시 보낸다 [결정] [리뷰: 갱신과 알림 경로] | 무인 작업은 내 세션 이벤트를 만들지 않으므로, 자기 세션 이벤트만으로는 factory floor를 갱신할 수 없다. 만든 쪽이 바로 알리면 다음 `tick`을 기다리지 않고, 내가 세션을 열어 두지 않아도 알 수 있다 |
| D28 | 동시 실행 상한 | 동시 작업 2개, 작업당 시간 상한, 하루 작업 수 상한. 동시 작업 수는 PC 전체의 상한이다. 각 프로젝트의 `tick`은 PC 전체 잠금 `$BAKE_HOME/launch.lock`을 잡은 채로, 모든 프로젝트에서 잡혀 있는 `run.lock`과 `launching` 상태인 작업을 더해 세고, 상한 안이면 `launching`을 기록하고 실행기를 띄운 뒤 잠금을 푼다 [리뷰]. 넘으면 대기열에서 기다린다. adapter `limits`는 그 프로젝트의 값을 더 낮출 수만 있다. 하루 토큰 상한은 `limits.daily_tokens`로 둔다(`claude -p` 결과의 `usage`, §9). core 기본값은 작업당 90분, 하루 10건이고 adapter는 이 값을 낮추기만 한다 [결정] [리뷰: 토큰 대신 시간과 작업 수] [결정 2026-10-22: 토큰 수를 확인해 상한 추가] | 다른 세션과 CPU를 나눠 쓰면 로컬 명령이 느려졌다 [확인 팀 프로젝트 harness eval spec D9]. 토큰 수는 아직 믿을 만한 출처가 없다 |
| D29 | gate 줄이기 | self-improvement(F3)가 gate 종류별로 "추천안을 그대로 고른 비율"을 잰다. 비율이 높으면 그 gate를 자동 승인으로 바꾸자고 제안하고(D10에 따라 사람이 승인), 빠져나간 결함이 늘면 되돌리자고 제안한다. 다음은 자동 승인으로 바꿀 수 없다: PR 병합, push gate 경고, 새 경계나 공개 계약을 정하는 spec gate, 팀 층 제안서 제출, interview(D47) [결정] [리뷰: 하한] | 자동 push로 Handoff 병목을 없애면 다음 병목은 gate다. 하한이 없으면 승인을 거듭하다 사람의 판단이 모두 사라질 수 있다 |
| D30 | 프로젝트 키 | `<project>`는 adapter의 `project` 값이다. adapter를 고를 때는 `origin` URL을 `match.remote`와 맞추고, 맞는 것이 없으면 주 worktree 경로를 `match.path`와 맞춘다(D92). 맞는 adapter가 없으면 `origin` URL의 저장소 이름, `origin`이 없으면 주 worktree(`git rev-parse --git-common-dir`의 상위) 폴더 이름을 쓴다 [리뷰] | 같은 저장소의 worktree(`.worktrees/feat-jh-personal-factory`)가 같은 키로 모여야 A1의 경로가 맞는다 |
| D31 | 무인 실행 권한 | 무인 실행은 `--permission-mode default`에 adapter `headless.allowed_tools`를 `--allowedTools`로 넘긴다. 권한을 건너뛰는 옵션은 쓰지 않는다. 허용 목록 밖의 도구 호출은 권한 시스템에 맡기지 않고 `headless.guard`가 먼저 잡아, D26과 같은 방식으로 막고 "대화형으로 넘김" 항목과 `needs_interactive` 이벤트를 쓴 뒤 세션을 멈춘다 [리뷰] | 너무 넓게 허용하면 기계 방어선이 무력해지고, 너무 좁으면 커밋·push에서 멈춘다. 막히면 멈추고 넘기는 쪽이 안전하다 |

| D32 | 회사 코드 | bake 저장소와 `$BAKE_HOME` 어디에도 프로젝트 소스 코드를 복사해 두지 않는다. 교정 기록, inbox 항목, 제안 기록은 코드 대신 참조(`path:line-range@sha`)와 사람의 말로 적는다. `/bake-note`는 코드 블록을 저장하지 않고 참조로 바꾼다. adapter에는 명령, 경로 패턴, 스킬·에이전트 이름 같은 설정만 둔다 [결정 2026-10-22: 원칙적으로 회사 코드를 두지 않음] | 코드가 없으면 데이터 보관 정책 문제가 생기지 않고, 참조는 sha로 원문을 다시 찾을 수 있다 |
| D33 | 프로젝트 층 제안 | 프로젝트에 매인 승격(표준, lint, ADR, 팀 스킬)은 사람이 승인하면 bake가 그 프로젝트에 기능 브랜치를 만들어 `project_layer.proposal_paths` 안의 파일만 고치고 draft PR을 연다. ready for review와 병합은 사람이 정한다. 팀이 없는 개인 프로젝트도 같은 경로를 쓴다. `proposals/`에는 근거 교정 id, PR 링크, 상태만 남긴다 [결정 2026-10-22] | 경로가 하나라 단순하고, 병합이 마지막 확인이 된다. 내용은 프로젝트 저장소에만 있다(D32) |
| D34 | 구현 언어 | hook, `lib/`, mod, `bin/`은 TypeScript로 쓴다. 타입 표기만 지워지는 문법만 쓴다(TS `enum`, `namespace`, parameter property 금지). 빌드 없이 `node`가 `.ts`를 바로 실행하고 mod도 `.ts`를 읽는다. 검사는 `tsc --noEmit`(개발 의존성 `typescript` 하나), 테스트는 `node:test`와 `claude plugin test`. `lib/`의 단계 규칙은 mod에서도 import하므로 node 내장 모듈을 쓰지 않는 순수 함수로 둔다 [결정 2026-10-22: TypeScript 선호, 에이전트가 이해하고 유지보수하기 쉬운 쪽] | 타입이 있으면 에이전트와 사람이 이벤트 필드를 덜 틀린다. `node` v26이 `.ts`와 `.ts` 확장자 import를 바로 실행한다 [확인 scratch 실행]. 빌드 단계가 없어 hook 실행 경로가 단순하다 |
| D35 | `/bake-note` 흐름 | 대화에서 `target`, `stage`, `produced`, `corrected_to`, `severity`, 참조를 채운 초안을 보여 주고 한 번 확인받은 뒤 쓴다. `reason`은 사람이 한 말 그대로 둔다 [결정 2026-10-22] | 교정 기록은 skill loop의 원재료라 틀린 기록이 승격까지 간다. 확인 한 번이면 비용이 작다 |
| D36 | bake 구현 커밋 | 사람이 시킨 bake 작업은 작업 조각이 테스트와 타입 검사를 통과하면 자동으로 커밋한다. push는 사람이 시킬 때만 한다(remote `cutehackers/bake`). 하네스가 스스로 규칙을 바꾸는 변경(승격, self-improvement)은 여전히 D10을 따른다 [결정 2026-10-22: 자동 커밋 허용] | 구현 중 커밋마다 묻는 것은 병목이다. 커밋은 되돌릴 수 있다. push는 배포가 된다(D42) |
| D37 | 잠금 구현 | `flock(2)`는 macOS에 기본으로 있는 perl로 잡는다(`bin/flock.pl`). macOS에는 `flock(1)`이 없고 node에는 flock API가 없다. `run-task`는 `run.lock`을 직접 열고, 그 fd를 helper에 넘긴다. helper는 fd를 잠그고 `LOCKED`를 알린 뒤 `GO <worktree>`를 받으면 그 디렉터리로 옮겨 `claude`로 exec한다. 그래서 잠금은 `run-task`의 fd와 `claude`의 fd가 모두 닫혀야 풀린다(§8.1). `tick`의 확인은 `flock.pl try`(non-blocking), `tick.lock`과 `launch.lock`은 `flock.pl hold`다 [결정 2026-10-22: 구현] [확인 `test/lock.spec.ts`: exec한 자식만 남아도, 실행기만 남아도 잠금 유지] | SPEC이 요구한 잠금 수명을 그대로 지킨다. perl은 macOS 기본 구성이라 새 의존성이 아니다 |
| D38 | 무인 실행의 기본 허용 | `headless.allowed_tools`에 core의 읽기 전용 명령 집합(읽기만 하는 git 하위 명령, `cat`·`head`·`tail`·`grep` 같은 출력 필터, `cd`)과 meta 도구(`ToolSearch`, `TodoWrite`)를 늘 더한다. 명령은 따옴표, heredoc, 명령 치환을 알고 나눠, 나뉜 명령 하나하나가 허용돼야 한다(`$(...)` 안의 명령도 따로 검사한다). `git -C <dir>`는 비교 전에 떼고 읽기 하위 명령에만 허용한다. 읽기 전용 명령이라도 쓰는 리다이렉트(`> file`, `/dev/null`과 스트림 합치기는 예외), 프로세스 치환, 앞의 환경 변수, git 전역 옵션(`-C`는 읽기 하위 명령에만), `--output`·`--ext-diff`·`--textconv` 같은 옵션, `sort -o`, 브랜치를 바꾸는 `git branch`는 막는다. `bake`는 `stage`·`route`·`ask`·`verify`·`handoff`·`doctor`·`paths`·`push-gate`·`help`·`gates check`만 허용하고 `--command`·`--base` 같은 덮어쓰기 플래그는 받지 않는다(D10: 무인 실행은 자기 승인·답·승격을 하지 못한다). bake 데이터와 코드에 쓰는 편집도 막는다. guard는 오류가 나면 세션을 멈춘다(fail closed) [결정 2026-10-22: 구현과 독립 리뷰] [확인 실제 무인 `/bake` 실행: `node --test 2>&1 \| tail`, 여러 줄 커밋 메시지, reviewer의 `git -C ... diff`, `-p`에서 지연 로딩되는 `AskUserQuestion`의 `ToolSearch`가 막혀 작업이 대화형으로 넘어갔다] | 읽기 전용 명령은 기계 방어선을 약하게 하지 않는다. 막혀야 할 것(쓰기, 네트워크, push)은 그대로 막힌다 |
| D39 | `/bake` 단계 알림 | `/bake` 스킬은 단계를 시작할 때 `bake stage <id>`, 경로를 정하면 `bake route <id>`를 Bash로 부른다. hook과 mod는 이 명령으로 단계를 판별한다. 알림을 건너뛰어도 행동으로 단계를 정한다: triage 뒤의 첫 편집은 implement, `bake verify`는 verify, `bake handoff`는 handoff [결정 2026-10-22: 구현] [확인 실제 무인 실행에서 모델이 implement 알림을 건너뛴 사례] | 도구를 고치지 않고 정확한 단계를 얻는다(D15). 알림만 믿으면 모델이 건너뛸 때 단계가 멈춘다 |
| D40 | 검증·리뷰 기록 | `bake verify`는 adapter의 `verify.command`를 돌리고, `verify.test_count`(없으면 core 패턴)로 실행된 테스트 수를 세어 `verify/<HEAD sha>.json`에 쓴다. D25의 "이번 실행에서 테스트를 1개 이상"은 HEAD에 대한 이 기록으로 판단한다. `handoff`는 그 기록이 adapter의 `verify.command`로, 깨끗한 작업 트리에서 돌았을 때만 받는다. push gate의 범위는 플래그로 받지 않고 기준 브랜치에서 계산한다. `review.record`는 `SubagentStop`의 `last_assistant_message`와 `PreToolUse(SubagentHandback)`의 `message` 둘 다에서 `판정:` 줄을 읽는다 [결정 2026-10-22: 구현] [확인 spike 발견 4: 판정이 `SubagentHandback`에만 있었다] | 커밋 뒤에 다시 검증하지 않으면 기록이 HEAD와 맞지 않는다. 판정이 한쪽에만 와도 PR이 열린다 |
| D41 | 무인 실행의 경계 | 무인 실행(`run-task`)은 Claude Code sandbox 안에서 돈다. `--settings`로 그 세션에만 준다(설정 파일을 쓰지 않음): `enabled`, `failIfUnavailable`, `allowUnsandboxedCommands: false`, `autoAllowBashIfSandboxed: false`(허용 목록이 그대로 적용), `excludedCommands` 없음(sandbox 밖으로 나가는 명령이 없다). Bash는 worktree와 그 worktree의 git 디렉터리, 공용 `objects`·`refs/heads`·`logs`에 쓴다. 공용 `config`·`hooks`·`info`·`packed-refs`·`HEAD`·`index`·`refs/remotes`·`refs/replace`, 기준 브랜치의 ref, 다른 worktree의 git 디렉터리, worktree의 `.git` 파일과 그 git 디렉터리의 `commondir`·`gitdir`·`config.worktree`는 쓰지 못한다. 자격 증명 폴더(`~/.ssh` 등)와 `$BAKE_HOME`의 개인 데이터는 읽지 못한다(specs 폴더는 읽고 쓴다). 네트워크는 adapter `headless.allowed_domains`뿐이다. Edit·Write는 permission 규칙으로 worktree와 specs 폴더에만 허용하고, `headless.guard`도 실제 경로(대소문자 무시)로 같은 범위와 `.git`·`.claude` 금지를 검사한다. bake 데이터를 쓰거나 push해야 하는 `bake ask`와 `bake handoff`는 sandbox 안에서 돌지 않는다: 정확히 그 명령 하나가 평범한 따옴표로 오면 `headless.guard`(sandbox 밖의 hook)가 셸 없이 argv로 bake를 직접 실행하고, 원래 도구 호출은 실행되지 않는다. sandbox 밖에서 bake가 부르는 git(`handoff`, `review.record`, `verify.record`)은 worktree를 만들 때 sandbox 밖에서 기록한 git 경로와 기준 커밋(`tasks/<task-id>/worktree.json`)만 쓰고(`GIT_DIR`, `GIT_COMMON_DIR`, `GIT_WORK_TREE`), fsmonitor·hook·replace 객체·graft를 끈다. push gate는 기록한 기준 커밋부터 검사한 커밋까지를 `--text --no-textconv --no-ext-diff`로 읽어 검사한다(`.gitattributes`로 가릴 수 없다). push는 검사한 커밋 그대로(`<sha>:refs/heads/<branch>`) 하고, 원격 브랜치가 그 커밋인지 확인한 뒤에만 PR을 연다. PR 본문 파일은 커밋된 blob에서 읽는다. 검증 기록은 실제 `bake verify` 호출의 출력에서 `verify.record` hook(sandbox 밖)만 쓴다: 그 호출이 worktree에서 돌았고, 출력이 밝힌 커밋과 작업 트리 상태가 hook이 신뢰할 git으로 본 것과 같을 때만. `bake verify`는 늘 저장소 최상위에서 돈다. 질문이 잘못 써져 `bake ask`가 실패하면 세션을 끝내지 않고 고치게 한다. `handoff`는 git hook을 끄고(`core.hooksPath=/dev/null`, `--no-verify`) push하고, worktree의 remote URL이 주 checkout의 것과 같을 때만 push한다. 무인 실행에서 프로젝트 스킬의 push는 sandbox 네트워크에 막혀 사람에게 넘어간다 [결정 2026-10-22: 2·3·4차 독립 리뷰] [확인 실제 무인 실행: 밖에 쓰기 거부, sandbox 예외 없이 PR까지; 테스트: `.git` 포인터 변조, 기준 ref 이동, 심은 검증 기록이 모두 무시됨] | 문자열 검사(`headless.guard`)만으로는 셸의 우회(heredoc 확장, 대소문자, 인터프리터)를 다 막지 못하고, sandbox 안에서 바뀐 git 메타데이터를 sandbox 밖의 git이 읽으면 경계가 무너진다. 운영체제가 막는 경계와 신뢰할 기록이 있어야 D10과 D19가 실제로 지켜진다. guard는 그 위의 작업 규칙 층이다. 남는 위험: 테스트 코드는 프로젝트 코드라 스스로 통과를 꾸밀 수 있다(검증 기록은 "검증 명령이 돌았다"는 증거이지 증명이 아니다) |
| D42 | 배포, 설치, 삭제 | 이 저장소가 marketplace `bake`이고 플러그인 id는 `bake@bake`다. **설치**: `claude plugin install bake --marketplace cutehackers/bake` 한 줄. **설정**: 첫 세션에서 `/bake-setup`이 `bake setup`을 돌려 터미널 명령 `~/.local/bin/bake`(고정 launcher `$BAKE_HOME/bin/bake`로 가는 링크)를 만들고, 그 세션이 git 저장소 안이면(macOS) 그 프로젝트의 launchd 에이전트도 만든다. 설치본은 버전마다 다른 폴더에 있으므로 플러그인 밖에서 bake를 부르는 것(터미널 명령, launchd)은 고정 launcher를 거치고, launcher는 `$BAKE_HOME/plugin-root`가 가리키는 설치본을 실행한다. `setup.refresh` hook이 세션을 시작할 때마다 그 값을 지금 실린 설치본으로 맞춘다(setup을 한 뒤에만). **삭제**: `bake remove`가 모든 프로젝트의 launchd 에이전트, 터미널 명령, launcher를 지우고 `claude plugin uninstall bake@bake`와 `claude plugin marketplace remove bake`까지 한다. 데이터(`$BAKE_HOME`)는 남기고, `--purge`면 함께 지운다. **배포 버전**: `plugin.json`의 `version`을 올려 push해야 사용자가 `claude plugin update`로 받는다 [결정 2026-10-22] | Claude Code에는 설치·삭제 때 도는 hook이 없어서, 플러그인 밖에 만든 것(launchd, 링크)은 bake가 지워야 한다 [외부: hooks 문서]. 설치본 경로 `~/.claude/plugins/cache/<marketplace>/<plugin>/<version>/`에는 버전이 들어가고 옛 버전 폴더는 업데이트 뒤 지워진다 [외부: plugins/loading]. 플러그인의 `bin/`은 세션의 Bash 도구에서만 PATH에 있다 [외부: plugins/manifest-reference] |
| D43 | adapter 위치 | adapter는 사용자 데이터 `$BAKE_HOME/adapters/<project>.json`에 둔다. 플러그인에는 특정 프로젝트의 adapter를 넣지 않는다. `bake adapter approve`도 이 폴더에 쓴다. `BAKE_ADAPTERS_DIR`가 있으면 그 폴더를 대신 쓴다(테스트용) [결정 2026-10-22] | 플러그인 폴더는 버전마다 바뀌는 설치본이라, 그 안에 쓴 adapter는 업데이트 때 사라진다(D42). 회사 저장소 주소, 브랜치 규칙, 명령이 공개 marketplace 저장소에 올라가지 않는다(D32) |
| D44 | bake가 만드는 파일의 수명과 정리 | `$BAKE_HOME`의 파일마다 종류, 쓰는 쪽, 수명, 정리, 민감도 등급, 재생성 여부를 §4.4.1 표 하나에 정한다. 새 파일은 이 표에 먼저 넣는다. **기록은 영구 보관**: `runs.jsonl`, `stage-log.jsonl`, `gates.jsonl`, `candidates.jsonl`, `candidate-triage.jsonl`, `reads.jsonl`, `notifications.jsonl`, `reviews/<sha>`, `reviews/log.jsonl`, `archive/`는 bake가 지우지 않는다. 사람의 결정(교정, 답, `gates-enabled.json`, spec, `status.jsonl`, 제안 기록, adapter, holdout, `docs/`)도 지우지 않는다. **자동 정리**: `tick`이 하루 한 번, 다시 만들 수 있는 파일만 정리한다: `state/<session-id>.json`과 `.asks/`는 마지막 수정 뒤 7일, `verify/<sha>.json`은 30일(보관되지 않은 작업의 브랜치 HEAD 기록은 남김), `tick.log`는 1MB를 넘으면 뒤쪽 256KB만 남긴다. 마지막 정리 시각은 `prune.json`(`tick`만 씀)에 남기고 24시간이 지난 첫 `tick`에서 한다. 정리는 상태 계산과 실행기 띄우기 뒤에 하고, 실패해도 `tick`을 멈추지 않는다. hook은 정리하지 않는다. 자동 정리는 `queue/`와 `answers/`를 건드리지 않는다(D7: `tick`이 스스로를 깨우지 않게). **spec 폴더**: spec 하나가 `specs/<spec-id>/` 폴더 하나다(`spec.md`, `brief.md`, `research/<topic>.md`, `tasks/<n>-<slug>.md`, `status.jsonl`). `bake spec new`는 spec 폴더와 그 안의 `research/`, `tasks/`를 만든다. 상태 값은 `draft`, `approved`, `implemented`, `abandoned`이고, 한 줄에 상태 하나와 `branch`, `pr`을 적는다. `bake spec mark`만 덧붙이고, 마지막 줄이 지금 상태다. `status.jsonl`은 adapter `specs_dir`이 저장소를 가리켜도 늘 `$BAKE_HOME/<project>/specs/<spec-id>/`에 둔다. D44 전의 평면 파일(`specs/*.md`)은 옮기지 않고 상태 없음으로 읽는다. **프로젝트 설정**: 첫 `/bake`의 adapter 승인 gate는 세 가지를 묻는다: 감지한 검증 명령이 맞는지(맞음 또는 직접 입력), spec 위치(user 기본 `$BAKE_HOME/<project>/specs/`, 또는 project `specs_dir`), 무인 실행을 켤지. 답은 `bake adapter approve`가 adapter에 적고(쓰는 쪽은 그 명령 하나), 무인 실행을 켜면 `bake agent install`까지 한다. 사람이 JSON을 고칠 필요가 없다. `/bake-setup`을 저장소 안에서 실행하면 그 승인까지 이어서 한다. **민감도**: 등급은 `metrics`, `refs` 둘이다. D32를 회사 문서(Jira, Confluence 등)로 넓힌다: 회사 문서의 본문은 `$BAKE_HOME`, spec, 조사 파일, bake 저장소, 프로젝트 저장소 어디에도 옮겨 적지 않는다. 출처 링크(URL 또는 이슈 키)와 사람이나 에이전트가 직접 쓴 요약만 두고, 쓰기 전에 비밀값 패턴을 가린다 [결정 2026-10-23: spec gate] | 다시 만들 수 있는 파일만 지우면 잘못 지워도 잃는 것이 없다. 기록을 남기면 지표, 리뷰 3회 상한, self-improvement의 출시 전후 비교가 정리 때문에 바뀌지 않는다. spec을 폴더로 묶으면 조사 파일 이름이 spec 사이에 겹치지 않는다. 상태를 덧붙이기만 하면 여러 시점(spec gate, handoff, 병합 뒤)에 적어도 D20을 지킨다. 저장소 안에 상태를 쓰지 않으면 bake가 저장소를 더럽히지 않는다(D2). 회사 문서도 코드와 같은 보관 정책 문제가 있고, 링크가 있으면 원문을 다시 찾을 수 있다 |
| D45 | 세션과 독립된 작업 기록 | 대화형 `/bake`도 시작할 때 `bake task new`로 작업 id를 만들고, 작업 이벤트 기록(`tasks/<task-id>/events.jsonl`)을 무인 작업과 함께 쓴다. 세션은 상태 파일의 `task_id`로 작업 하나를 가리키기만 한다(묶기). 묶기와 풀기는 `bake task new`·`bind`·`unbind`의 출력을 `stage.detect` hook이 읽어 `bound`·`unbound` 줄로 남긴다. 단계가 바뀌면 hook이 묶인 작업에 `stage` 줄을 덧붙이되, 그 세션이 마지막 `bound`의 세션(잡은 세션)일 때만 덧붙인다. 다른 세션으로 넘길 때는 넘김 노트에 작업 id를 적고, 받는 세션의 `bake task bind`가 기록의 마지막 단계에서 이어 간다. 묶인 세션에서 새 `/bake`를 시작하면 풀린다. `bake task end`가 `ended`를 남기고, `tick`은 대화형 작업을 `manual`로 보고 병합되거나 `abandoned`이면 보관한다. 자기 세션 pane은 이 세션이 가리키는 작업 하나의 기록만 자기 세션 이벤트 때 다시 읽어 그리고(타이머 없음, D16), `tasks/`를 훑지 않는다(사람이 `/bake-pane`을 부르거나 고를 때는 D73). 그 작업의 마지막 `bound`가 다른 세션이면 맥락 줄 끝에 `held by another session`을 붙이고, 사람 차례면 첫 줄이 `⏸ Your turn: Answer in the session that holds this task`다(D128이 `Continued in session <세션 id 앞 8자> · /bake-floor` 한 줄을 이것으로 바꿨다). 다른 세션의 작업은 factory floor 보기(D27)가 단계와 잡은 세션과 함께 보여 주고, 대화형 작업은 `bake task end`로 끝나거나 보관될 때까지 그 목록에 남는다. 시간으로 목록에서 빼는 규칙은 두지 않는다. spec 상태는 `status.jsonl`에만 두고 작업 기록에는 `spec` 줄로 spec id만 잇는다. 무인 실행은 `BAKE_TASK_ID`로 이미 묶여 있다 [결정 2026-10-23: spec gate] | 단계를 세션이 아니라 작업에 두어야, 일이 다른 세션으로 옮겨 가도 단계가 맞다(2026-10-23 spec-review에서 멈춘 사례). 명령은 세션 id를 확실히 모르므로 묶기는 세션 id를 받는 hook이 한다. 잡은 세션만 쓰게 해서 넘긴 세션의 다른 일이 기록에 섞이지 않는다. 다른 세션의 작업을 보는 곳을 factory floor 하나로 두어 자기 세션 보기에 타이머가 생기지 않는다. spec과 작업은 수명이 달라(spec 영구, 작업은 병합 뒤 보관) 파일을 합치지 않는다 |
| D46 | spec 작성 중단 대비 | 세션이 끝나 `bake-specifier`가 함께 끝나도 spec 작업을 이어 갈 수 있게 한다. **brief**: `/bake` 스킬이 specifier dispatch 전에 `specs/<spec-id>/brief.md`에 dispatch 입력(작업 id, 대상, 규칙 참조, 사람이 한 말 그대로의 interview 답, 가정)을 쓴다. 회사 문서는 링크와 요약으로, 비밀값은 가린다(D44). 위치는 adapter `specs_dir`과 관계없이 늘 `$BAKE_HOME/<project>/specs/<spec-id>/brief.md`이고, `bake spec new`는 그 경로를 출력 JSON의 `brief`로 알려 줄 뿐 파일을 만들지 않는다. 쓰는 쪽은 `/bake` 스킬 하나다(D20). **절 단위 저장**: specifier는 절 제목마다 미완 표시 `<!-- bake: pending -->` 한 줄만 있는 뼈대를 먼저 Write하고, 절을 끝낼 때마다 Edit로 그 절의 표시만 본문으로 바꾼다. 미완 절은 제목 아래 표시 줄이 남은 절이다. **이어 쓰기 dispatch**: spec.md가 있고 미완 절이 남아 있으면 `/bake`는 brief와 spec.md 경로로 다시 dispatch하고, specifier는 표시가 없는 절을 고치지 않고 첫 미완 절부터 쓴다. 미완 절이 없으면 dispatch하지 않고 spec-review로 간다. brief가 없는 옛 spec이면 사람에게 다시 묻고 brief를 쓴 뒤 이어 쓴다. **찾기**: `bake task bind`는 작업 기록에 `spec` 줄이 있으면 둘째 줄 `spec: <spec-id>`를 출력한다. 첫 줄 `task: <id>`는 그대로다(`lib/stage.ts`가 읽는 계약). 받는 세션은 `bake paths`의 `specs`와 spec id로 폴더를 찾고, 넘김 없이 세션이 끝났으면 `bake task list`로 작업을 찾는다. 무인 실행의 허용 명령(D38)은 넓히지 않는다 [결정 2026-10-27: spec gate 질문3] | 죽은 서브에이전트를 되살리는 방법은 없다. dispatch 입력이 대화에만 있으면 새 세션이 다시 dispatch할 수 없다. interview 답은 개인 작업 기록이라 저장소에 두지 않고, `status.jsonl`과 같은 위치 규칙을 써서 규칙이 늘지 않는다. 미완 표시를 HTML 주석으로 두면 렌더링된 spec에 보이지 않고 스킬과 에이전트가 같은 문자열을 찾는다. spec 정보를 둘째 줄에 id로만 내면 첫 줄 계약을 건드리지 않고 worktree마다 다른 `specs_dir` 해석과 섞이지 않는다 |
| D47 | interview와 gate 제안 | interview는 자동 승인 하한(D29)에 들어간다. `gateProposals`는 interview에 `auto-approve` 제안을 내지 않고(`lib/gates.ts`의 `NEVER_AUTO`), `bake gates check`는 adapter `gates.auto_approve`에 있어도 하한 종류(interview와 `pr-merge`, `push-gate`, `project-proposal`)에는 늘 `ask`를 출력하며, `bake gates accept interview`는 하한 오류로 거부하고 아무 파일도 쓰지 않는다. `bake gates revert interview`는 허용한다(이미 켠 사람이 끌 수 있게). 부담은 묻는 질문 수로 줄인다: design-first step 1은 코드, 기존 spec, 프로젝트 문서로 답할 수 있는 질문을 묻지 않고 brief와 spec에 `[가정]`으로 적으며, 사람만 답할 목적, 제약, 성공 기준만 묻는다. AskUserQuestion 한 번에 4개를 넘으면 나눠 묻는다(§9). 다른 gate의 제안은 `/bake-retro`가 `bake gates propose`로 보여 주고, 제안마다 AskUserQuestion(`Accept`, `Not now`)으로 물어 `bake gates accept <kind>` 또는 `revert <kind>`를 돌린다. `tick`은 `gates propose`를 부르지 않는다. `AUTO_MIN_SAMPLES`(10)와 `AUTO_MIN_RATE`(0.9)는 그대로다 [결정 2026-10-27: spec gate 질문2, 질문8] | interview 답은 사람의 목적과 제약이라 추천안이 대신할 수 없다. 제안은 받는 사람이 그 자리에 있어야 바로 승인하거나 넘길 수 있다(D10). `tick`이 부르면 inbox 항목만 쌓인다. 그전에는 `gates propose`를 부르는 곳이 없어 기준을 넘어도 사람에게 보이지 않았다 |
| D48 | PR 본문의 spec 요약 | spec 폴더가 있는 변경이면 `/bake`는 `bake handoff --body` 본문에 spec 요약을 넣는다. spec 요약은 사람이나 에이전트가 직접 쓴 요약이고, 순서는 문제(한두 문장), spec에 Intent 절이 있으면 Intent(한두 문장, D51), 결정과 이유(사람이 정한 것과 `[가정]`을 구분), 수용 조건과 각 조건의 수용 근거(D49의 리뷰 결과, `수동` 조건은 사람에게 남은 일로), 검증 결과 한 줄, 리뷰 결과 한 줄이다. user 모드(spec이 `$BAKE_HOME`에만 있음)에서는 spec id만 쓰고 `$BAKE_HOME`이나 홈의 절대 경로를 쓰지 않는다. project 모드(adapter `specs_dir`)에서는 spec 파일이 PR 안에 있으므로 저장소 안의 경로를 적고 요약을 줄여도 된다. 회사 문서는 링크와 직접 쓴 요약만(D44), 코드는 참조만(D32) 둔다. handoff는 지금처럼 본문을 `sanitize`하고 비밀값 패턴이면 PR을 열지 않는다. §6 보고에 spec 요약을 넣었는지 한 줄 적는다. 코드와 handoff 검사는 바꾸지 않는다. adapter gate의 추천 spec 위치를 project로 바꾸는 안은 거부했다 [결정 2026-10-27: spec gate 질문1] | user 모드에서는 PR 리뷰어가 spec 파일을 볼 수 없어 설계 이유를 알 수 없었다. 추천 위치를 project로 바꾸면 팀 저장소에 파일을 더하는 쪽이 기본이 되고, 팀 합의가 먼저라는 기존 규칙과 어긋난다. 본문 요약은 코드 변경 없이 리뷰어에게 이유를 보인다. 절대 경로는 리뷰어에게 쓸모가 없고 사람의 홈 경로를 드러낸다 |
| D49 | 수용 근거 | spec 경로를 받은 `bake-reviewer`는 spec의 수용 조건을 모두 읽고 조건마다 수용 근거를 적는다. 수용 근거는 diff 안의 테스트(파일과 테스트 제목), `bake verify` 로그(`git rev-parse --absolute-git-dir`의 `bake-verify.log`), 리뷰어가 직접 돌린 명령과 결과 줄 중 하나다. 근거 없는 조건이 하나라도 있으면 판정은 `Changes required`다. 실제 `claude`나 화면으로만 확인할 조건은 `수동`으로 적고 막지 않으며, PR 본문과 §6 보고의 "사람에게 남은 일"에 넣는다. 보고 끝에 셋째 줄 `수용 근거: <k>/<n>`을 쓴다. n은 수용 조건 수, k는 근거가 있는 조건과 `수동` 조건을 더한 수다. spec이 없으면 `수용 근거: 해당 없음`이다. `parseVerdict`(`lib/review.ts`)는 이 줄을 `판정:` 줄처럼 장식 문자를 떼고 읽는다. k와 n이 같으면 결과가 지금과 같고, k가 n과 다르거나 숫자 형식이 아니면(`수용 근거: 모름`) `ready`는 false다. 줄이 없거나 `해당 없음`이면 지금과 같다. 새 adapter 필드는 두지 않는다. 앱 실행 확인 명령을 adapter 필드로 두는 안은 거부했다 [결정 2026-10-27: spec gate 질문4, 질문5, 질문7] | `bake verify`는 명령 하나를 돌릴 뿐 spec의 수용 조건과 근거를 잇는 곳이 없었고, 리뷰어는 diff만 읽었다. 근거 없는 조건은 리뷰 단계에서 찾을 수 있고, `ready`가 false면 handoff가 Ready 기록이 없다며 PR을 열지 않는다. 실제 실행으로만 확인할 조건까지 막으면 PR이 열리지 않는다. 줄이 없을 때 지금과 같아야 spec 없는 직행 경로(A13)와 기존 리뷰 기록이 그대로 동작한다. 숫자를 꾸미면 코드는 알아채지 못하고, 근거가 정직한지는 리뷰어의 Test honesty 검사에 기댄다 |
| D50 | core 검사와 자기 adapter | `forbiddenNames()`(`bake check-core`, retro 검증, improve 후보 검사가 쓴다)는 `project`가 `BAKE_ROOT/.claude-plugin/plugin.json`의 `name`과 같은 adapter(자기 adapter)를 통째로 건너뛴다. 그 adapter의 `project`, `skill`, `git.base`, `match.remote`에서 나온 이름을 넣지 않는다. 다른 adapter는 지금처럼 금지 이름을 만든다. manifest가 없거나 깨져 `name`을 읽지 못하면 아무 adapter도 건너뛰지 않는다. 프로젝트 경로 규칙과 검사할 core 폴더는 바뀌지 않는다. adapter 파일은 고치지 않는다(D43) [결정 2026-10-27: spec gate] | 이 저장소에서 `/bake`를 돌리려고 `$BAKE_HOME/adapters/bake.json`을 승인하면 core 전체의 "bake"와 배포 remote가 걸려 `bake check-core`가 358건을 출력하고 `npm run check`가 exit 1이라 D36 커밋을 만들 수 없었다 [확인 `node bin/bake.ts check-core`, 2026-10-27]. 고친 뒤 같은 adapter가 있는 채로 `check-core: ok`다 [확인 `node bin/bake.ts check-core`, 2026-10-27]. core는 원래 자기 이름(명령 `bake`, 플러그인 id, 배포 remote, D42)을 쓰므로 자기 adapter의 값은 프로젝트 사실이 아니다. 이름은 Claude Code가 읽는 plugin manifest에서 읽는다(`doctor`도 같은 파일을 읽는다). 이름을 모를 때 검사를 약하게 하지 않는다 |
| D51 | spec과 task 파일 형식 | spec 절과 task 항목의 정의는 §4.4.2 하나다. spec은 Problem 바로 뒤 둘째 절에 Intent를 따로 둔다. task는 `title` 바로 뒤에 `goal`을 둔다. `agents/bake-specifier.md`와 `agents/bake-tasker.md`는 그 목록을 글자까지 같게 번호 목록으로 옮겨 적고, `test/file-format.spec.ts`가 SPEC 표와 프롬프트 목록이 같은지 본다. `/bake`는 design-first의 implementer dispatch마다 task의 `goal` 한 줄을 넣는다. 이 형식보다 먼저 쓴 spec과 task 파일은 옮기지 않는다. 작업 기록(`lib/record/fold.ts`)에는 goal을 더하지 않는다 [결정 2026-10-27: 사람] (Intent 절, goal 항목, SPEC에 정의) [가정] (위치, 문구, 테스트 방식) | "Problem and intent"를 한 절로 두면 의도를 빼도 형식이 성립하고, task에 목표가 없으면 implementer와 리뷰어가 왜 그 일을 하는지 모른다. 다른 프로젝트에서 도는 에이전트는 bake SPEC을 읽을 수 없어 프롬프트에 목록이 있어야 하고, 정의가 두 곳이면 어긋나므로 테스트로 묶는다. 이미 승인된 옛 문서를 다시 쓰면 승인 뒤 내용이 바뀐다 |
| D52 | 되돌아가는 흐름 | 실제 작업은 앞으로만 가지 않는다. pane이 다음 일곱 흐름(§4.6.1 R1–R7)을 끊기지 않게 그린다. **(1) 되돌아감**: graph 순서에서 앞 단계로 가는 이동을 rework로 본다. 상태에 `rework`(어느 단계에서 돌아왔는지, 몇 번째인지, 상한)와 `rounds`(이동마다 센 횟수)를 두고, 돌아온 단계에 다시 이르면 `rework`를 지운다. adapter `graph.rework`(선택)는 되돌아감 목록과 상한(`max`)이다. 목록이 있는데 그 밖의 되돌아감이면 `?`를 붙인다. 목록이 없으면 모든 되돌아감을 그대로 받는다. 경로를 바꾼 뒤의 되돌아감(direct에서 design-first)은 rework로 세지 않고 "route changed"로 그린다. **(2) 고치는 중**: accept, verify, review, handoff 단계에서 main 세션이 파일을 고치면 implement로 간다(spec 폴더와 `.bake` 아래 파일은 빼고). **(3) 멈춤**: `bake handoff`가 `handoff stopped:`를 출력하면(exit 2라 hook에는 `PostToolUseFailure`의 `error`로 온다) handoff가 그 이유와 함께 `YOUR TURN`이 된다(`blocked`). 다음 단계 이동이나 답, 새 대기(다시 시도한 handoff가 PR을 연 경우 등)가 지운다. **(4) PR 뒤 수정**: 열린 PR이 있는 브랜치에서 `bake handoff`는 PR을 새로 만들지 않고 push만 하고 그 PR 주소를 출력한다. 끝난 작업(`ended`)에 묶인 세션이 그 뒤에 단계를 옮기면 pane은 기록 대신 자기 세션 상태를 그린다. 기록은 바꾸지 않는다. **(5)** `/bake` 스킬은 되돌아갈 때 `bake stage <id>`로 알리고, 재리뷰 전에 `bake stage review`를 알리고, 3회 넘은 리뷰는 gate 질문으로 사람에게 묻는다. 그래프 실행기(모델의 다음 단계를 bake가 정하거나 막는 것)는 두지 않는다 [결정 2026-10-27: 사람(흐름을 반영하되 단계별 대개편은 하지 않음)] [가정] (흐름 목록, 필드 이름, 규칙) | 고치는 동안 pane이 "Running the project's checks"나 "Review and merge"를 보여 사람이 지금 일을 잘못 읽었다. 재리뷰는 `SendMessage`라 어떤 규칙에도 걸리지 않아 verify로 보였다. 끝난 기록은 다시 쓰지 않아야(§3.3 D45) 기록의 의미가 그대로다. 실행기는 hook이 막지 않는다는 원칙(§8)과 단계는 추정이라는 전제(§9)와 맞지 않고, 팀 스킬은 고칠 수 없다(D2) |
| D53 | pane의 작업 자료 링크 | 작업에 묶인 pane은 그 작업이 만든 자료를 목록으로 보여 준다: 작업 기록 폴더, spec 폴더의 `spec.md`, `brief.md`, `tasks/`, push한 브랜치, PR. 출처는 작업 기록(`spec`, `pushed`, `pr`, `ended` 줄)과 경로 규칙(spec은 adapter `specs_dir` 또는 `$BAKE_HOME/<project>/specs/`, brief는 늘 `$BAKE_HOME`)이고, 있는 것만 보인다. PR은 `Link`다. 로컬 경로는 터미널에서 `file://` `Link`, Desktop·VS Code·모바일에서는 누르면 경로를 복사하는 `Button`이다. 목록을 만드는 함수는 순수 함수(`lib/render.ts`)이고, mod는 작업 기록과, spec이 있으면 그 spec.md(경로나 mtime이 바뀔 때만)만 읽는다(spec.md 예외는 D54). Svg의 `alt`에도 목록을 넣는다 [결정 2026-10-27: 사람(자료는 링크 정도)] [가정] (항목, 복사 동작). 목록의 출처와 묶음, 있음 여부 stat은 D116가 바꿨다 | 사람이 spec이나 PR을 열려면 경로를 기억하거나 `bake paths`를 돌려야 했다. 원격 화면의 `Link`는 `https:` 주소만 연다 [확인 `.claude-plugin/types/claude-code/index.d.ts` `LinkProps`]. 그래서 로컬 파일은 복사로 준다 |
| D54 | pane의 spec 줄, 복사 알림, 칩, 명령 응답 | **(1) 복사 알림**: 자료 버튼(`Files`의 로컬 경로와 브랜치 `Button`)의 `onPress`는 `$.ui.copy` 결과를 기다려 `$.ui.toast` 한 줄을 띄운다. 글은 순수 함수 `copyNotice`(`lib/render.ts`)가 만든다: 성공 path는 `Copied <label> path: <경로>`, 성공 copy는 `Copied <label>`, 실패는 `Could not copy (<reason>). <label>: <경로>`(reason이 없거나 `$.ui.copy`가 throw하면 `error`). 알림의 경로는 `shortPath`로 `$.env.get('HOME')` 아래를 `~`로 줄이고, 클립보드에는 절대 경로를 그대로 넣는다. `$.ui.toast`가 throw하면 무시한다. 복사 말고 다른 동작(파일 열기 등)은 더하지 않는다(D112가 `Open`과 `Reveal`을 더했다). **(2) 칩**: 원격 화면(Desktop·VS Code·모바일)은 `Files` 머리와 칩 묶음을 `marginTop: 'md'`인 세로 `Box`로 감싸고, 칩은 `files-list` 세로 `Box`(`alignItems: 'stretch'`, `gap: 'xs'`)에 한 줄에 하나씩, pane 폭만큼 늘어놓는다(사람이 리스트 형태를 요청했다). 칩은 한 줄 높이(`paddingY: 0`)의 둥근 회색 테두리(`borderColor: 'gray'`, hover 때 배지 색) `Box`(`chip-<i>`) 안에 종류 배지(테두리 없는 색 글, `semibold`), 이름(`resource-<i>` plain `Button`, PR은 `Link`), 흐린 보조 글, hover 때만 보이는 동작(`copy-<i>` 복사 아이콘, PR은 여는 `Link`)이다. 배지, 색, 이름, 보조 글은 순수 함수 `resourceChip`이 정한다. 파일 크기는 읽지 않는다. 터미널은 지금 모양(`file://` `Link` 세로 목록)이고 브랜치 버튼에만 복사 알림이 붙는다. **(3) spec 줄**: 묶인 작업에 spec이 있으면 제목 줄 다음, `Task:` 줄 바로 위에 `Spec: <spec 제목>`을 그린다. spec 제목은 순수 함수 `specTitle`이 spec.md에서 뽑는다: 펜스 코드 블록 밖, 첫 `## ` 줄보다 앞의 첫 `# ` 줄의 나머지(공백 정리). 찾지 못하면 spec id다. 터미널은 `cols`에, Svg는 `fit`으로 `…`까지 줄이고 줄바꿈하지 않는다. mod는 묶인 작업이 있고 보관되지 않았고 spec id가 있을 때만 `refreshTask` 다음에 spec.md를 stat하고, 경로나 mtime이 바뀔 때만 읽는다. 시점은 자기 세션 이벤트와 `/bake-pane`이다(타이머 없음, D16). 묶인 작업이 없는 세션은 spec.md를 찾지 않는다(사람이 `/bake-pane`을 부르면 고르기 목록이 그 목록의 spec.md를 읽는다, D73). D53의 읽기 제한은 이 spec.md 하나만 예외다. factory floor에는 spec 줄을 넣지 않는다. **(4) 명령 응답**: `/bake-pane`과 `/bake-floor` 핸들러는 영어 한 줄 `text`로 답한다: `bake pane opened`, `bake floor opened: <n> tasks, <m> inbox items`, 자리가 없으면 `bake <pane\|floor> is waiting for room (<reason>)`, 핸들러 안 예외는 잡아서 `bake <pane\|floor> could not open: <오류 첫 줄>`. 경로와 `context`는 넣지 않는다 [결정 2026-10-29: 사람(복사와 알림만, 칩 모양, spec 줄 위치와 spec.md 첫 제목, spec.md 읽기, 명령 응답을 고친다)] [가정] (알림 수단과 글, `~` 줄임, 배지와 색과 보조 글, spec 줄 형식과 줄임, 명령 응답 글). (2)의 이름 누름(복사)은 D116가 항목의 주 동작으로 바꿨다 | 자료 버튼을 눌러도 화면에 아무것도 나오지 않아 복사가 됐는지 몰랐다. 버튼이 Svg 아래 여백 없이 붙어 주 버튼처럼 그려졌다. pane에는 작업 제목만 있고 어떤 spec을 따르는지 보이지 않았다. `/bake-pane`이 `{}`를 돌려주자 Desktop에 "bake registered /bake-pane but no command.run hook answered it"이 나왔다 [확인 사람이 Desktop에서 실행, 2026-10-29]. toast는 transcript와 모델을 건드리지 않고 사라진다 [확인 `.claude-plugin/types/claude-code/index.d.ts` `ui.toast`]. `~` 줄임은 사람의 HOME 절대 경로를 화면에 드러내지 않는다. 간격은 step 이름으로 줘 화면마다 자기 간격 체계를 쓴다. 제목 뽑기를 순수 함수로 두면 node 테스트로 확인할 수 있다. spec.md stat은 작업 기록에 이미 하는 일과 같은 비용이다. (1)–(4)는 모두 pane과 그 명령의 표시 변경이고 같은 spec에서 나와 한 결정으로 둔다. 근거와 수용 조건은 `docs/specs/2026-10-29-pane-artifacts-spec-title/spec.md` |
| D55 | 교정 후보 포착 | **쓰는 쪽**: `candidate.record` hook 하나가 `$BAKE_HOME/<project>/candidates.jsonl`에 한 줄씩 덧붙이기만 한다(D20). 다른 hook의 기록 파일은 읽지 않고 같은 Claude Code 이벤트를 받아 같은 순수 함수로 판별한다. rework만 `Stop` 때 `stage.detect`가 쓴 상태 파일의 `rounds`를 읽는다. **보이기**: 후보마다 사람이 읽는 한 문장 `summary`를 두고, `bake retro candidates`가 최근 고른 후보의 사슬(문제 → 교정 → 승격 결과)을 `recent`로 돌려주며, `/bake-retro`가 "지난 개선"과 "문제 → 교정 → 개선" 줄을 보인다(spec 결정16–18). 사람이 무엇이 문제였고 어떻게 고쳐졌는지 읽게 하는 것이 이 단계의 목적이다. **출처** 다섯: `gate`(추천안이 있는 질문에 다른 답), `rework`(D52 되돌아감 한 회차에 한 줄), `review`(`bake-reviewer` 판정의 `ready`가 false), `interrupt`(`PostToolUseFailure`의 `is_interrupt`), `prompt`(사람 프롬프트가 `lib/candidate.ts`의 부정·방향 전환 패턴에 맞음. `/bake`로 시작하는 프롬프트, `Answer to your question`으로 시작하는 프롬프트, 무인 실행은 뺀다. D118가 끼워 넣은 글과 `claude -p` 세션을 더 뺀다). **한 줄**: `id`, `at`, `project`, `session_id`, `task_id`, `stage`, `uncertain`, `source`, `signal`, `key`, `summary`, `text`, `run_id`, `refs`. `summary`는 사람이 읽는 한 문장이고 120자로 줄인다. `text`는 코드 블록을 빼고 비밀값을 가리고 HOME을 `~`로 바꾼 뒤 200자로 줄인다(D32). 같은 `key`는 다시 쓰지 않는다. **회고**: `/bake-retro`는 observer 전에 `bake retro candidates`로 열린 후보를 보여 준다. 사람이 고른 후보는 `bake note`로 교정이 되고, `bake retro triage`가 `candidate-triage.jsonl`에 `noted` 또는 `dropped`를 덧붙인다(쓰는 쪽은 그 명령 하나). 결과 줄이 있는 후보는 다시 보이지 않는다. 무인 실행도 후보를 쓰지만 회고 명령은 그대로 막힌다(D10). `retro.remind`의 기준은 바꾸지 않는다 [결정 2026-10-29: 사람(1단계를 별도 spec으로, 승인은 사람)] [가정] (출처 판별, 줄 형식, 패턴 목록, 200자, 회고 흐름) | 교정 재료가 사람의 기억에만 기대면 대부분 사라진다. 후보와 교정을 나누면 hook은 판단 없이 기록만 하고 판단은 사람이 한다(D10). 같은 이벤트를 직접 받으면 다른 hook과 실행 순서를 타지 않는다. 단계 계산은 `stage.detect`에만 있으므로(D18) rework는 턴이 끝난 뒤 그 결과를 읽는다. 오탐은 사람이 회고에서 버리면 되고, 놓친 신호는 되찾을 수 없다. 근거와 수용 조건은 `docs/specs/2026-10-29-self-improve-candidates/spec.md` |
| D56 | 질문 하나로 이해되는 gate 질문 | `/bake`의 gate 질문(AskUserQuestion, 무인 실행의 `bake ask`)은 질문 창 하나만 읽어도 답할 수 있게 쓴다. 질문 본문에 (1) 무엇을 정하는지 한 문장, (2) 배경(무엇과 무엇을 비교하는지, 지금 없는 것), (3) 답에 따라 다음 작업이 어떻게 바뀌는지를 넣는다. 대화나 spec에서 붙인 이름(`결정1`, `조건A`, `측정1` 같은 코드)은 질문 안에서 처음 나올 때 괄호로 뜻을 쓴다. 질문 창 앞의 대화 문단에 배경을 두지 않는다. 선택지 설명에는 고르면 하는 일과 잃는 것을 쓴다. spec의 Open decisions(§4.4.2)도 질문마다 무엇을 정하는지, 배경, 추천 답과 이유, 답이 바꾸는 것을 담아 `/bake`가 그대로 질문 창으로 옮길 수 있게 한다. 질문 문장을 기계로 검사하는 일과 `bake ask`에 배경 칸을 더하는 일은 하지 않는다 [결정 2026-10-30: 사람(제안5 → 제안1·2 순서로 진행)] [가정] (문구, 세 부분 구성) | 질문 창은 대화를 가리고, 질문이 여러 개면 앞 문단은 더 멀어진다. 무인 실행의 inbox 항목에는 대화가 아예 없다. 'Local-Graph 리서치' 세션에서 정의 없는 코드와 배경 없는 질문을 사람이 이해하지 못했다(교정 `2026-10-30-self-contained-questions`). 질문을 쓰는 specifier가 배경을 함께 쓰면 `/bake`는 옮기기만 하면 된다 |
| D57 | 프로젝트 스킬 세션의 자동 작업 | adapter에 `skill`이 있는 프로젝트(프로젝트 스킬)에서 대화형 세션이 실제 작업을 시작하면 `stage.detect`/`stage.prompt` hook이 `bake task new` 대신 작업(자동 작업)을 만들고 묶는다. hook 파일과 Claude Code 이벤트 등록은 늘리지 않고, 두 hook이 함께 쓰는 `applyEvent` 안의 분기로 둔다. 만드는 단계 조건은 `lib/stage.ts`의 순수 함수 `autoTaskStage`에 둔다(D18). **(1) 대기**: adapter의 `reset` 규칙이 메인 세션 이벤트에 맞으면 상태 파일에 `pending_task`(제목)를 적는다. 제목은 prompt면 첫 줄에서 첫 낱말(`/<이름>`)을 뺀 글, `Skill` 호출이면 입력 `args`의 첫 줄이고 [가정] (`Skill` 입력의 `args` 필드 이름), 비밀값을 가리고 80자로 자른다. 비었으면 adapter `skill` 이름이다. 제목이 빈 reset은 이미 있는 대기 제목을 지우지 않는다. **(2) 만들기**: `pending_task`가 있고, 묶인 작업이 없고, 무인 실행(`BAKE_TASK_ID`)이 아니고, 단계가 처음으로 intake·triage·research·interview 밖(spec, spec-review, slice, plan, implement와 그 뒤)이 되면 만든다. 질문(interview)이나 읽기만 하는 조사(research)로 끝난 실행은 작업을 만들지 않는다. reset 규칙의 단계가 이미 그 밖이면 reset 이벤트에서 바로 만든다. 작업 id는 제목과 세션 id·reset 시각(`entered_at`)으로 정하고, 작업 폴더를 만드는 쪽만 `created`(`mode: interactive`, `auto: true`)를 쓴다. 폴더가 이미 있으면(같은 실행의 병렬 hook, 쓰다가 죽은 hook) 그 작업에 묶기만 한다. 그 뒤 `bound`, `stage` 줄을 쓰고 상태 파일의 `task_id`를 그 id로, `pending_task`를 `null`로 한다. `bake task new`·`bind`·`unbind` 결과는 `pending_task`를 지운다. adapter에 `skill`이 없으면(내장 `/bake`) 이 규칙은 돌지 않는다. `/bake`는 스스로 `bake task new`를 부른다(D45). **(3) PR 기록**: 자동 작업에만 적용한다. 그 작업을 잡은 세션(서브에이전트 호출 포함)의 `gh pr create` 출력에 PR 주소가 있으면(`_pr_opened`) hook이 `pushed`(지금 브랜치, git으로 읽지 못하면 생략)와 `pr` 줄을 덧붙인다. 같은 주소가 이미 기록의 마지막 `pr`이면 덧붙이지 않는다. `bake task new`로 만든 작업은 지금처럼 `bake handoff`가 이 줄을 쓴다. **(4) 놓기와 보관**: 같은 세션의 새 reset이나 다른 작업으로의 묶기는 지금처럼 `unbound`를 남긴다. 그 작업이 자동 작업이고, 이 세션이 잡았고, `pushed`·`pr`·`ended` 줄이 없으면 `ended abandoned`도 남긴다. `bake task unbind`만으로는 닫지 않는다. `tick`은 자동 작업을 병합, `ended abandoned`, 병합되지 않고 닫힌 PR에서 보관하고, 브랜치를 모르면 마지막 `pr` 주소로 PR 상태를 본다(§8.1). **(5) pane**: mod는 프로젝트 스킬의 reset을 보면, 또는 시작할 때 상태 파일에 `pending_task`가 있으면 자동 작업을 기다린다. 기다리는 동안 자기 세션 이벤트마다 자기 상태 파일(`state/<session-id>.json`) 하나를 stat하고, 수정 시각이 바뀌었을 때만 읽는다. `task_id`가 있으면 그 작업을 가리키고(기록으로 단계를 다시 맞추지 않음) 기다리기를 그친다. hook과 mod가 같은 이벤트를 어느 순서로 볼지 모르므로, `pending_task`가 아직 없는 파일로는 기다리기를 그치지 않는다. `bake task` 결과로 묶이거나 풀려도 그친다. `tasks/`는 나열하지 않는다. 내장 `/bake` 세션은 기다리지 않는다 [결정 2026-10-30: 사람(hook이 자동으로 작업을 만들고 묶는다)] [리뷰 2026-10-30: 만드는 단계, 중복 방지, 보관 경로, 재개된 세션] [가정] (만드는 단계, 제목, 자동 abandoned, 닫힌 PR 보관) | 팀 스킬(프로젝트 스킬)은 `bake task new`를 부르지 않아 세션이 작업에 묶이지 않았고, 그래서 pane에 D45·D53·D54의 줄과 자료가 나오지 않았다 [확인 `$BAKE_HOME/<project>/state/<session-id>.json`의 `task_id: null`, `skill: ship`, 2026-10-30]. 팀 스킬은 고칠 수 없고(D2), 스킬에 bake 명령을 넣으면 bake가 없는 팀원이 실패하며 모델의 준수에 기댄다. 단계 신호는 이미 hook이 받으므로 같은 hook 안에서 정하는 것이 확실하다. 팀 adapter의 규칙은 intake·triage의 아무 질문을 interview로, Explore 에이전트를 research로 옮기므로 그 단계에서 만들면 질문 하나에도 작업이 생긴다. hook은 잠금 없이 병렬로 돌 수 있어 id를 실행마다 정하고 폴더 만들기로 한 번만 쓴다. 프로젝트 스킬은 `bake handoff`를 쓰지 않아 `pushed`·`pr` 줄이 없으면 보관되지 않고 [확인 `lib/node/commands/task.ts` `prOf`], 자동 작업은 사람이 `bake task end`를 부르지 않으므로 닫힌 PR도 보관 조건이 된다 |
| D58 | 병렬 구현의 쓰기 범위 | 한 wave의 `bake-implementer`들은 메인 세션과 같은 작업 트리에서 돈다. subagent의 `isolation: worktree`는 쓰지 않는다. 그 worktree는 기본 브랜치에서 갈라져 앞 wave의 변경을 보지 못한다 [외부: sub-agents 문서 `isolation`]. 대신 세 가지를 지킨다. (1) `bake-tasker`는 같은 test helper, fixture, package manifest, lockfile을 쓰는 작업을 한 wave에 두지 않는다. (2) accept에서 `/bake`는 `git status --porcelain`이 보여 주는 바뀐 파일과 새 파일이 지금까지 끝난 모든 작업과 이번 wave 작업들의 `files` 합집합, 또는 spec 폴더 안에 드는지 확인한다. 커밋은 모든 wave가 끝난 뒤 한 번이라 앞 wave의 파일과 spec 폴더도 커밋 전 상태로 보이기 때문이다 [리뷰 2026-11-05: bake-reviewer 막음]. 밖의 파일이 있으면 그 결과를 거절한다. 그 파일이 꼭 필요했으면 이유를 보고에 적고 받아들인다. task 파일은 고치지 않는다(D20). (3) implementer는 자기 쓰기 범위 밖 파일 때문에 focused check가 실패하면 고치지 않고 그 파일과 실패를 보고한다. 범위 확인은 bake 명령으로 만들지 않는다 [결정 2026-11-05: 사람(plan gate, 명령으로 만드는 안 거부)] | 파일이 겹치지 않아도 같은 트리에서는 다른 implementer의 덜 끝난 수정이 focused test에 보인다. 쓰기 범위는 프롬프트로만 지켜졌다. 명령으로 만들면 CLI와 무인 실행 허용 명령(D38)까지 넓어진다 |
| D59 | 위임 기준 | direct 경로와 작업이 하나뿐인 wave는 메인 세션이 TDD loop로 직접 구현한다. 작업이 둘 이상이고 쓰는 파일이 겹치지 않는 wave만 작업마다 `bake-implementer`를 띄우고, 그때 메인 세션은 구현하지 않고 검토와 통합만 한다. "context가 이미 크면 implementer에 넘긴다"는 기준은 없앤다 [결정 2026-11-05: 사람(plan gate)] | 새 subagent는 메인 세션이 이미 읽은 맥락을 다시 모아야 해 더 느릴 수 있고, 같은 일을 넘긴다고 답이 좋아지지 않는다 [외부: best-practices "Know what subagents cost"]. 자동 compaction이 있어 context 크기는 근거가 약하다 [외부: 같은 문서]. 새 맥락의 검토는 `bake-reviewer`가 맡는다 |
| D60 | reviewer 지적 등급 | `bake-reviewer`는 지적마다 `막음` 또는 `참고`를 붙인다. `막음`은 정확성, 수용 조건 근거(D49), 범위, 비밀값과 민감 경로, 저장소 규칙 위반이다. 스타일, 이름, 다른 설계 제안은 `참고`다. `참고`는 판정을 `Changes required`로 만들지 않는다. `/bake`는 `막음`만 고치고 `참고`는 §6 보고에 남긴다. 판정 세 줄의 형식(D40, D49)은 바꾸지 않는다 [결정 2026-11-05: 사람(plan gate)] | 문제를 찾으라고 하면 reviewer는 늘 무언가를 찾고, 모두 고치면 쓸모없는 추상화가 쌓인다 [외부: best-practices "Give Claude a check to run"]. 재리뷰 3회 상한(§8)이 스타일 지적으로 소모되지 않는다 |
| D61 | 에이전트 모델과 prompt cache | `bake-tasker`는 `model: sonnet`이다. `bake-specifier`, `bake-implementer`, `bake-reviewer`는 `model`을 두지 않아 메인 모델을 쓴다. `bake-reviewer`는 `experimental.cacheTtl: 1h`를 둔다(Claude Code 2.1.248 이상. 모르는 frontmatter 필드는 무시된다) [외부: sub-agents 문서]. 비용 비교는 `/usage`의 subagent별 사용량으로 한다. `runs.jsonl`에는 토큰 수가 없다(§9) [결정 2026-11-05: 사람(plan gate, implementer는 메인 모델 유지)] [가정] (sonnet이 분해에 충분함) | 분해는 승인된 spec을 작업 표로 옮기는 일이다. implementer는 어려운 작업의 품질을 잃지 않으려 메인 모델을 유지했다. 재리뷰 사이에는 수정, verify, 커밋이 끼어 subagent 기본 cache 5분을 넘기므로 [외부: best-practices "Know what subagents cost"], resume한 reviewer가 이력을 cache 없이 다시 읽는다 |
| D62 | 동시 실행 상한 | implementer wave와 research 에이전트는 한 번에 셋까지 띄운다. research 질문이 셋보다 많으면 가까운 질문을 한 에이전트에 묶거나 다음 묶음으로 나눈다 [결정 2026-11-05: 사람(plan gate)] | Claude Code의 기본 동시 한도는 20이지만 [외부: sub-agents 문서], 에이전트마다 토큰을 쓰고 결과가 메인 맥락에 들어온다. 문서는 3–5개로 시작하라고 권한다 [외부: agent-teams 문서 "Choose an appropriate team size"]. 이 상한은 스킬에만 있었고 research에는 없었다 |
| D63 | 이어 쓸 수 없는 subagent 대체 | 승인된 분해안은 `/bake`가 brief 옆 `$BAKE_HOME/<project>/specs/<spec-id>/breakdown.md`에 쓴다(쓰는 쪽은 스킬 하나, D20. 무인 실행은 `<spec_status>/<spec-id>/breakdown.md`). 그다음 같은 tasker에 SendMessage로 보낸다. 그 tasker를 이어 쓸 수 없으면(다른 세션으로 넘김, 멈춘 에이전트) 새 `bake-tasker`를 spec 경로와 breakdown 경로로 dispatch하고, tasker는 그 분해안 그대로 task 파일을 쓴다. 재리뷰도 같은 reviewer를 이어 쓸 수 없으면 새 `bake-reviewer`를 HEAD에 dispatch한다. 넘겨받은 세션은 breakdown.md가 있고 `tasks/`가 비어 있으면 design-first step 4의 task 파일 쓰기부터 이어 간다 [결정 2026-11-05: 사람(plan gate)] | subagent resume은 같은 세션을 이어 열 때만 된다 [외부: sub-agents 문서 "Session persistence"]. D46은 specifier만 다뤘다. 분해안이 대화에만 있으면 넘겨받은 세션이 slice gate를 다시 물어야 한다 |
| D64 | reviewer의 Bash | `bake-reviewer`는 `git diff`와 수용 근거 명령(D49)을 돌려야 해서 Bash를 둔다. 그래서 파일을 고치지 않는다는 규칙은 프롬프트로만 지켜진다. 남는 위험으로 §9에 적는다 [결정 2026-11-05: 사람(plan gate)] | Claude Code가 수정을 실제로 막는 것은 `tools`를 Read, Grep, Glob으로 좁힐 때다 [외부: best-practices "Know what subagents cost"]. Bash를 빼면 수용 근거 명령을 돌릴 수 없다 |
| D65 | `/bake`의 위임 시점 | adapter에 `skill`이 있는 저장소에서 `/bake`는 읽기 전용 `bake doctor` 한 번을 부른 뒤, 첫 호출로 `Skill(<skill>)`을 부른다. 그 앞에 다른 도구 호출은 없다. 스킬 본문에 doctor 결과를 셸 치환으로 미리 넣는 방법은 쓰지 않는다 [결정 2026-11-10: 사람(spec gate 질문1)] | `bake doctor`는 어떤 `stage_map` 규칙에도 맞지 않아 단계와 작업에 영향이 없다. 셸 치환은 이 Claude Code 버전에서 확인하지 못했고, 틀리면 위임이 조용히 빠진다. 근거: `docs/specs/2026-11-09-skill-delegation/spec.md` |
| D66 | doctor의 위임 지시 | adapter `skill`이 있고 `bake`가 아니면 `bake doctor`의 마지막 줄은 `→ 이 저장소는 /<skill> 흐름으로 진행한다. bake 절차를 쓰지 않는다.`다. `<skill>`은 adapter 값이다. `no adapter: /bake` 문구와 다른 줄은 그대로다 [결정 2026-11-10: 사람(spec gate)] | `skill` 줄이 다른 정보와 같은 무게로 보여 에이전트가 놓쳤다. core에 팀 스킬 이름을 쓰지 않는다(D14) |
| D67 | 위임 흐름의 작업 | 위임 흐름의 bake 작업은 D57 자동 작업 하나다. `/bake`는 `bake task new`를 부르지 않고, intake에서 따로 작업을 만들지 않는다 [결정 2026-11-10: 사람(spec gate 질문2)] | 위임 뒤 에이전트는 bake 명령을 부르지 않는다. 질문이나 조사만 하고 끝난 실행에 작업이 남지 않는 것은 D57이 정한 동작이다 |
| D68 | 프로젝트 산출물 연결 | adapter 선택 필드 `artifacts.spec`, `artifacts.tasks`(§4.9)에 맞는 파일을 이 세션이 잡은 열린 작업의 세션(서브에이전트 포함)이 쓰면, `stage.detect`가 작업 기록에 `artifact` 줄(`kind: spec`이면 그 경로, `kind: tasks`면 그 폴더)을 덧붙인다. 같은 종류의 마지막 줄과 경로가 같으면 덧붙이지 않는다. `foldRecord`는 마지막 줄로 `specPath`, `tasksDir`를 채우고 `bake task list`가 다음 줄에 `spec: <경로>  tasks: <폴더>`를 보인다. bake 자체 spec 폴더와 `spec` 줄은 만들지 않는다 [결정 2026-11-10: 사람(spec gate 질문3)]. pane과 `bake task docs`도 이 `specPath`, `tasksDir`을 문서 목록의 출처로 쓴다(D116) | 프로젝트 스킬은 `bake spec new`를 부르지 않아 hook이 spec 위치를 모른다. 팀 스킬을 고치지 않고(D2) 프로젝트별 값은 adapter에만 둔다(D14). 정규식은 `stage_map`과 같은 문법이다 |
| D69 | 섞인 흐름 감지 | tasker·implementer 호출은 이름이 아니라 `stage_map` 결과로 센다: 메인 세션의 `Agent` 호출이 slice로 옮기면 slice 호출, implement로 옮기면 implement 호출이다. `effectiveAdapter`는 `skill` adapter에도 `BAKE_STAGE_MAP`의 `Agent` 규칙 네 개(`bake-specifier`, `bake-tasker`, `bake-implementer`, `bake-reviewer`)만 adapter 규칙 뒤에 덧붙인다. `bake stage` 규칙은 덧붙이지 않는다. 판정은 순수 모듈 `lib/mixedflow.ts`가 하고, 상태 `flow`는 상태 파일에 두며 reset에서 지운다. (a) 잡은 열린 작업이 있고 slice 호출 없이 implement 호출이 두 번째가 될 때, (b) spec 수정(D70) 뒤 slice 호출 없이 implement 호출이 올 때, inbox에 non-blocking `mixed-flow` 항목을 같은 실행의 같은 종류마다 한 건 쓴다. 감지는 adapter에 `skill`이 있는 세션에서만 한다. 무인 실행에서는 감지하지 않는다 [결정 2026-11-10: 사람(spec gate 질문4)] [가정] (감지 범위: `skill`이 없는 저장소의 `/bake`는 한 wave에 implementer를 여럿 띄우므로 (a)가 정상 흐름에서도 울린다) | core는 팀 스킬의 agent 이름을 모른다(D14). 단계로 세면 프로젝트의 agent 이름이 바뀌어도 코드가 그대로다. bake `Agent` 규칙이 없으면 프로젝트 세션의 `bake-implementer` 호출을 볼 수 없다. `bake stage` 규칙까지 넣으면 이중 기록이 되살아난다 |
| D70 | 승인된 spec 수정의 판정 | "승인된 spec 수정"은 단계가 slice 이후일 때 `artifacts.spec`에 맞는 경로나 작업 `spec` 줄의 bake spec(`<specs>/<spec-id>/spec.md`)을 메인 세션이 수정한 것으로 본다. 승인 표시(`status.jsonl`)는 읽지 않는다 [결정 2026-11-10: 사람(spec gate 질문5)] | 프로젝트 스킬의 spec에는 승인 기록이 없다. 한 규칙으로 두면 테스트와 설명이 하나다. 대가는 단계 추정이 틀릴 때의 오탐이다(§9) |
| D71 | 정리 필요 표시 | `needsCleanup`(`lib/record/delivery.ts`)은 열려 있고, `pushed`·`pr` 기록이 없고, 마지막 줄이 12시간보다 오래된 작업에 참이다. 단계는 보지 않는다. `bake task list`가 그 작업에 `정리 필요: bake task end <id> abandoned`를 보인다. `isOpen`은 바꾸지 않는다. 새 hook 이벤트(SessionEnd)는 등록하지 않는다 [결정 2026-11-10: 사람(spec gate 질문6, 질문7)] | 요구 문장("implement 이전")과 사례("implement에서 멈춤")가 달라 단계로 가르면 한쪽을 놓친다. hook은 세션이 끝났는지 모르고 Stop은 매 턴 온다 |
| D72 | 위임 실패 | 위임 `Skill` 호출이 실패하면 `/bake`는 이유를 보고하고 멈춘다. bake 절차로 이어 가지 않는다 [결정 2026-11-10: 사람(spec gate 질문8)] | 조용히 bake 절차로 넘어간 것이 두 절차가 섞인 사례를 만들었다 |
| D73 | 고르기 목록과 고른 작업 보기 | `/bake-pane`을 부르면 mod가 이 프로젝트의 `tasks/`를 한 번 나열하고 각 `events.jsonl`을 읽어, 이 세션이 가리키는 작업을 뺀 열린 작업의 진행 요약(D74)을 자기 세션 보기 아래 고르기 목록(`Other open tasks · read <HH:MM>`, 작업마다 `Button` `pick-<i>`)으로 그린다(§4.6). spec 없는 열린 작업도 넣는다. 목록은 `/bake-pane`을 다시 부를 때만 다시 읽는다. 버튼을 누르면 고른 작업 보기가 되어 그 작업의 마지막 `stage` 줄로 자기 세션 보기와 같은 단계 그림, `Task:` 줄, spec 줄, `Files`를 그린다. 고른 작업의 기록은 자기 세션 이벤트 때 stat해 수정 시각이 바뀌었을 때만 다시 읽는다(D16, 타이머 없음). 고르기와 돌아가기(`pick-back`)는 상태 파일과 작업 기록에 쓰지 않고 묶기(D45)를 바꾸지 않는다. 고른 작업을 이 세션이 묶으면 보기는 자기 세션으로 돌아가고, pane을 닫으면 고른 작업을 잊는다. 고르기 목록은 이 프로젝트의 작업만 보인다. `/bake-pane`을 부르지 않은 세션은 D18, D45의 읽기 제한 그대로다 [결정 2026-11-11: 사람(spec gate 질문2, interview 답 1, 2)] [가정] (고르기가 묶지 않음, 고른 작업의 갱신 방식, 목록을 다시 읽는 때, 이 프로젝트만) | 여러 spec을 세션마다 돌릴 때 어느 세션에서든 다른 spec의 workflow를 볼 곳이 필요하다. 사람이 부를 때만 읽으므로 부르지 않은 세션은 지금처럼 가볍다(A24(3)). 고르기가 묶기를 바꾸면 잡은 세션의 `stage` 줄 쓰기 규칙(D45)이 흔들린다. pane은 이 저장소의 adapter graph로 그리므로 다른 프로젝트는 floor가 보인다 |
| D74 | 진행 요약과 floor | 열린 작업 하나의 진행 요약(`progressSummary`, `lib/view/summary.ts`)은 제목(spec 제목 → spec id → 작업 제목 → queue 요청 제목 → 작업 id), 지금 단계, 경로와 `step n of m`, 내 차례, task 파일 수(`tasks k of n`, D75), 잡은 세션이다. 단계 라벨과 `step n of m`은 `paneModel`의 계산을 그대로 쓴다. 내 차례는 마지막 `stage` 줄의 `waiting`이고, `blocked`가 있으면 멈춤이다. floor는 모든 프로젝트의 작업을 멈춤 → 대기 → 나머지, 같은 묶음 안에서는 최근 순으로 줄 세우고(`sortSummaries`) 작업마다 두 줄을 그린다(§4.6). 내 차례 첫 줄은 `⏸ YOUR TURN`으로 시작한다. adapter가 없는 프로젝트는 내장 graph로 센다. spec 제목은 그 프로젝트의 spec 폴더(`specs_dir`가 있으면 `project.json`의 `repo` 기준)에서 읽고, `spec.md` 수정 시각은 floor의 10초 비교에 넣지 않는다. spec 상태와 PR 링크는 넣지 않는다 [결정 2026-11-11: 사람(spec gate 승인, interview 답 2, 3)] [가정] (같은 묶음 안의 순서, `spec.md` 수정 시각 제외) | 동시에 도는 spec이 늘면 놓친 질문이 사람의 병목이 된다 [가정]. 멈춤은 사람이 손대기 전에는 풀리지 않으므로 가장 위다. 세션 pane과 floor가 같은 작업에 다른 단계 수를 보이면 안 된다. 색만으로 구분하지 않는다(§4.6) |
| D75 | task 파일 기록 | `bake task files <task-id> [--spec <spec-id>] [--done <file>]`은 명령을 부른 worktree의 `<specs>/<spec-id>/tasks/`에서 이름이 `<숫자>-<이름>.md`인 파일 수를 세어, 작업 기록에 `task-files` 줄(`total`, 있으면 `done` 파일 이름 하나)을 덧붙이고 `task-files: <끝난 수> of <total>`을 출력한다. 열린 작업이어야 하고, 기록에 `spec` 줄이 있거나 `--spec`을 받아야 한다. 기록에 `spec` 줄이 없고 `--spec`의 spec 폴더가 있으면 `spec` 줄을 먼저 덧붙이고, 이미 있으면 `--spec`은 그 값과 같아야 한다. `--done`은 그 폴더의 task 파일 이름이어야 한다. 같은 `done`과 같은 `total`이 이미 있으면 덧붙이지 않는다. `foldRecord`는 `taskFiles`(마지막 `total`, 중복 없는 `done` 이름)를 채운다. `/bake`는 design-first에서 task 파일을 쓴 뒤 한 번, accept에서 받아들인 task 파일마다 `--done <n>-<slug>.md`로 부른다. direct 경로와 프로젝트 스킬 작업에는 이 줄이 없고, 진행 요약은 `tasks` 칸을 쓰지 않는다. task 파일은 고치지 않는다(D51, D58) [결정 2026-11-11: 사람(spec gate 질문1)] [가정] (`--spec`) | task 파일에는 상태 항목이 없다. project 모드의 task 파일은 그 세션의 worktree에만 있어 mod가 셀 수 없으므로, 그 worktree에서 도는 명령이 세어 floor와 pane이 이미 읽는 기록에 남긴다. 출력이 `task: `로 시작하지 않아 묶기 판독(`lib/stage.ts`)에 걸리지 않는다. 대가는 모델이 accept에서 부르기를 빠뜨리면 끝난 수가 적게 보이는 것이다 |
| D76 | 무인 실행의 `bake task files` | `headless.guard`는 `bake task`의 하위 명령 중 `files`만 허용하고 `new`, `bind`, `unbind`, `end`, `list`는 지금처럼 막는다(D38). 무인 실행은 `bake spec new`를 부를 수 없어 기록에 `spec` 줄이 없으므로, 무인 `/bake`는 모든 `bake task files` 호출에 `--spec <spec-id>`를 붙인다 [결정 2026-11-11: 사람(spec gate 질문3)] [가정] (`--spec`) | 무인 `/bake`도 accept를 지나므로, 막으면 무인 작업만 task 파일 수가 비어 보인다. 이 명령은 그 작업 기록에 줄을 덧붙이기만 하고 묶기나 작업 끝내기를 바꾸지 않는다 |
| D77 | bake 활성화 점검 | `bake doctor`가 이 저장소에서 `bake@bake`가 실제로 켜져 있는지 읽어 `enabled` 줄로 보인다. 계산은 순수 함수 `pluginEnabled`(`lib/plugins.ts`)가 하고, 우선순위는 local(`<repo>/.claude/settings.local.json`) > project(`<repo>/.claude/settings.json`) > user(`$CLAUDE_CONFIG_DIR` 또는 `~/.claude`의 `settings.json`)다. 각 파일의 `enabledPlugins["bake@bake"]`만 읽고, 가장 높은 층의 값이 결과다. 값이 `false`면 `enabled` 줄은 `NO: <층>의 settings가 bake@bake를 끈다`와 해결 명령 `claude plugin enable bake@bake --scope local`을 보인다. 어느 층에도 없으면 `unset`, 켜져 있으면 `yes (<층>)`다. 저장소에 `.worktreeinclude`가 있는데 거기에 `.claude/settings.local.json`이 없으면(해결이 local 범위라 새 worktree에 그 파일이 복사돼야 한다) `worktrees` 줄이 새 worktree에는 복사되지 않는다고 알린다. bake는 설정 파일을 읽기만 하고 쓰지 않는다(D6, D42). 팀 저장소의 `settings.json`도 고치지 않는다(D2). `/bake-setup`은 이미 `bake doctor`를 부르므로 `enabled` 줄이 `NO`이면 그 명령을 사람에게 전한다 [결정 2026-11-11: 사람(추천안, 0.7.2)] [가정] (우선순위 local > project > user) | 팀 저장소가 `enabledPlugins`에 `bake@bake: false`를 두면 user 범위로 설치해도 그 저장소의 worktree에서 hook과 mod가 돌지 않아 pane이 열리지 않았다. 켜진 worktree가 `installed_plugins.json`의 local 설치에만 있어 새 worktree는 꺼진 채로 생겼다. 꺼진 세션 안에서는 bake가 경고할 수단이 없으므로 터미널의 `bake doctor`와 `/bake-setup`이 알린다. 설정 파일 읽기는 `~/.claude/settings.json`을 보되 쓰지 않으므로 D6, D42의 경계를 지킨다 [확인 2026-11-11: `feat-jh-fg-record-details-jobs` 세션에 `$BAKE_HOME` 기록이 없었고, 프로젝트 `settings.json`에 `bake@bake: false`가 있었다] |
| D78 | spec 블록과 필드 | 결정, 불변 조건, 수용 조건, 실패·경계, 위험, 사실, 질문은 표 행이 아니라 블록이다. 블록은 `### <ID>. <title>` 제목, 바로 아래 `- <field>: <value>` 줄, 짧은 본문이고 다음 `#`·`##`·`###` 제목에서 끝난다. 종류와 자리: `D` 결정(Decisions), `I` 불변 조건(Design), `A` 수용 조건(Acceptance criteria), `F` 실패·경계(Failure and boundary behavior), `R` 위험(What could be wrong), `X` 사실(research 파일), `O` 열린 결정(Open decisions). 번호는 종류마다 1부터, spec과 그 research 파일 안에서 유일하다. 필드와 순서, 필수 필드는 §4.4.2 표다. `by`는 `사람 (<출처>)` 또는 `가정`, `status`는 `proposed`나 `decided`, `area`는 이름 목록이다. 블록 밖 산문의 참조는 관계로 세지 않는다. 종류와 필드 이름은 다른 프로젝트의 형식과 같게 둔다 [결정 2026-11-12: 사람(brief 합의 1, spec gate 형식 맞춤)] [가정] (필드 줄 문법) | 검색 한 번으로 블록 하나를 찾고 줄 범위로 그것만 읽는다. SPEC은 209,315 bytes이고 결정 표 한 행이 최대 5,024 bytes라 부분 읽기의 최소 단위가 수 KB였다(§9). YAML front matter는 파일에 하나뿐이라 블록마다 둘 수 없다 |
| D79 | spec 사이 참조 | 같은 spec(spec 파일과 `layout.research`로 찾은 그 spec의 research 파일)의 블록은 맨 ID로 부른다. 다른 spec의 블록은 `<spec-id>:<ID>`이고, spec id는 폴더 배치면 폴더 이름, 평평한 배치면 `.md`를 뺀 파일 이름 전체(틀의 `{id}`)다. 줄인 이름은 쓰지 않는다. `layout.named` 별칭(`<이름>:<ID>`)은 spec id가 없는 문서(bake의 `docs/SPEC.md`를 `main`으로)를 위한 선택 기능이다. `A-1` 꼴은 새 spec에 쓰지 않는다 [결정 2026-11-12: 사람(brief 합의 1, spec gate 형식 맞춤)] | 다른 프로젝트에서 짧은 이름으로 쓴 "main spec"의 결정 번호 인용이, 두 spec이 같은 번호를 써서 다른 spec을 가리켰다 |
| D80 | 관계 필드와 대체 | 관계는 다섯 필드에만 둔다. `basis`: 이 블록이 참이려면 참이어야 하는 사실, 결정, 불변 조건. `depends`: 바뀌면 이 블록을 다시 확인할 블록. `covers`: 수용 조건이 확인하는 결정, 불변 조건, 실패 블록. `replaces`: 이 블록이 대체하는 블록(다른 spec 포함). `decides`: 질문이 정하는 결정. 배치가 찾는 어떤 블록이 `replaces`로 가리키면 대체된 것이고, 손으로 쓰는 대체 상태(`supersedes`, `status: superseded`)는 없다. 불변 조건은 여러 결정에 걸쳐 늘 참이어야 하는 문장이다. `area: global` 블록은 모든 조각에 들어간다 [결정 2026-11-12: 사람(brief 합의 2, spec gate 형식 맞춤)] [가정] (`decides`, `area: global`) | 문장 속 관계는 도구가 따라갈 수 없고, 양쪽에 적은 대체는 한쪽만 고쳐질 수 있다 |
| D81 | spec 검사 | `bake spec check <spec>`는 순수 함수 `checkSpec`(`lib/specblocks.ts`)의 결과를 `<file>:<line>: <ID>: <이유>`로 낸다. 오류(exit 1): (1) 관계 필드 줄 밖의 참조가 그 블록의 관계 필드에 없다. `by`의 질문 참조는 그 질문의 `decides`에 이 블록이 있으면 적힌 것으로 본다. A 블록의 `evidence` 줄은 근거 글이라 (1)(2)에서 세지 않는다(D85). (2) 참조가 풀리지 않는다. 블록 형식 spec은 종류 글자와 숫자로 된 낱말을 모두 참조로 읽는다. (3) `basis`·`depends`·`covers`가 대체된 블록을 가리킨다. (4) 결정이나 불변 조건을 덮는 수용 조건이 없다. (5) 수용 조건이 아무것도 덮지 않는다. 실패 블록에 기대는 결정이나 덮는 조건이 없다. 위험에 `basis`, 질문에 `decides`가 없다. (6) 필수 필드 누락, 모르는 필드나 값, 순서 어긋남, 중복 ID, 자리와 맞지 않는 종류. (7) 색인 오래됨(D82). (8) task 파일이 있으면 `units`가 풀리지 않거나, 어느 task에도 없는 수용 조건이 있거나, `checks` 경로가 저장소와 그 task의 `files`에 모두 없다. 경고(exit 0): 블록 2,000 bytes, 파일 40,000 bytes 초과(UTF-8). 파일 크기는 색인 표시 줄 사이를 빼고 잰다: 사람이 쓰는 양을 묶는 경고이고 생성된 색인은 본문을 다 읽지 않게 해 주는 쪽이다 [결정 2026-11-12: 사람(brief 합의 3, 나머지 일 개선)] [가정] (실패 블록·위험·질문·불변 조건·task 규칙, 크기 기준) | (1)이 문장에만 쓴 관계를 막고 (4)(5)(8)이 결정에서 테스트와 task까지 잇는다. 한 줄이 5 KB인 문서가 있어 글자 수가 아니라 바이트로 잰다. 크기 기준은 추정이다(§9) |
| D82 | spec 색인 | 색인은 spec 맨 위 `<!-- bake: index -->`, `<!-- bake: index end -->` 표시 줄 사이에 있고 `bake spec index <spec>`만 그 안을 쓴다. 이 spec의 블록마다 한 줄에 ID, 제목, status, 관계, 덮는 수용 조건, area, 본문 해시(앞 8자, `evidence` 줄 제외)를 쓴다. task 파일 칸은 배치에 task 틀이 있을 때만 둔다. 해시가 바뀐 블록이 있으면 check가 "색인 오래됨"과 그 블록에 기대는 블록을 "다시 확인"으로 보이고, 확인 뒤 index를 다시 돌리면 통과한다 [결정 2026-11-12: 사람(brief 합의 4, spec gate 질문5: 파일 맨 위 표시 줄 사이)] [가정] (해시 비교) | 손으로 쓴 색인은 어긋나고, 해시가 없으면 기대는 쪽이 바뀐 것을 모른다. 표시 줄 사이에 두면 평평한 배치에도 자리가 있고 여는 즉시 보인다 |
| D83 | 역할별 읽는 범위, 조각과 영향 | `bake spec show <spec> <ref>...`는 Intent, Non-goals, `area: global` 블록, `basis`·`depends`의 전이 폐포(다른 spec 포함), 요청한 블록, 그것을 덮는 수용 조건의 전문을 이 순서로 블록마다 한 번 낸다. 전역 블록도 폐포와 덮는 수용 조건 계산의 시작점이다. 요청한 블록을 가리키는 쪽(아래 방향)은 show가 내지 않고 impact만 낸다. `bake spec impact <ref>`는 배치가 찾는 모든 spec에서 그 참조에 전이적으로 기대는 블록, 그것을 덮는 수용 조건, 그 조건을 `units`에 가진 task 파일을 spec별로 낸다. 순수 함수 `closure`, `dependents`가 계산하고 순환은 방문 표시로 끊는다. 읽는 범위: specifier는 전체와 고치는 블록의 impact, tasker와 reviewer는 전체와 색인(reviewer는 impact도), implementer는 show 조각이다. implementer dispatch는 spec 절 대신 show 명령과 task 파일 경로를 준다 [결정 2026-11-12: 사람(brief 합의 5, 6, 위 방향만)] [가정] (출력 순서) | 구현자는 기대는 것만 있으면 안전하고, 나누고 검토하는 쪽은 빠진 관계를 찾아야 한다. 전역 블록이 들면 아래 방향 목록이 거의 모든 블록이 되고, show를 받는 implementer는 결정을 바꾸지 않는다 |
| D84 | 사실 블록과 새 라운드 | 저장소 사실과 측정값은 spec의 research 파일에 `X` 블록으로 두고 결정이 `basis`로 인용한다. research 파일은 그 spec의 일부라 맨 ID로 부른다. `/bake`는 specifier dispatch에 `bake spec new`가 알려 준 research 위치를 넘기고 specifier는 그곳에만 research 파일을 쓴다. 배치에 research 틀이 없으면 `X` 블록은 §1 Problem에 둔다 [결정 2026-11-12: 실제 specifier 실행에서 위치를 넘기지 않아 참조가 끊긴 것을 보고]. 승인된 spec의 다음 라운드는 옛 spec을 키우지 않고 새 spec을 만들어 옛 블록에 `basis`로 기대거나 `replaces`로 대체하며, 옛 spec은 고치지 않는다 [결정 2026-11-12: 사람(brief 합의 7, spec gate 형식 맞춤)] | 승인된 문서를 다시 쓰지 않고 spec 크기를 묶어 둔다. 진행 중 spec 다섯 개가 26,996–46,745 bytes였다(§9) |
| D85 | task 항목과 수용 근거 | task 항목은 `id`, `title`, `goal`, `units`, `files`, `blockers`, `checks`, `done-when`이고(§4.4.2), `units`(맡는 블록 ID)가 `acceptance`를 대신한다. spec 글을 복사하지 않는다. `checks`와 수용 조건의 `check`는 테스트 파일 경로이고 실제 실행으로만 볼 조건은 `수동: <할 일>`이다. 셸 명령은 쓰지 않는다. `evidence`는 spec gate에서 비어 있다. reviewer는 파일을 고치지 않고 보고서의 `## 수용 근거` 제목 아래에 조건 ID마다 근거 한 줄을 쓴다. `review.record`는 그 절의 줄만 커밋별 리뷰 기록(`reviews/<sha>`)에 저장한다. handoff 전에 `/bake`가 `bake spec evidence <spec>`을 부르면 HEAD의 리뷰 기록으로 모든 `evidence` 줄을 채우고(`<A-id> <text>` 꼴은 한 줄씩 손으로 고칠 때만), 값은 줄바꿈을 공백으로, HTML 주석 표시를 `&lt;!--`·`--&gt;`로 바꾼 한 줄이다. 무인 실행에서는 `headless.guard`가 이 명령을 sandbox 밖에서 대신 실행한다(D41). `수용 근거: k/n`은 그대로다(D49) [결정 2026-11-12: 사람(brief 합의 8, spec gate 질문4, 근거 줄 커밋), 리뷰 참고 반영] | reviewer가 읽기 전용으로 남고(D64) 근거를 옮겨 적는 손이 없다. 다른 세션에서 이미 없어진 arch-lint 명령이 task 파일 `checks`에 남아 있었다. Bash 명령은 승인 뒤 spec 수정 판정(D70, Edit 기준)에 걸리지 않는다 |
| D86 | 문서 위치 `layout` | 문서 위치는 adapter `layout`(§4.9) 하나가 정한다. 하위 필드: `spec`(`{id}` 필수), `tasks`(`{id}`·`{n}` 필수), `research`(`{id}`·`{topic}` 필수), 선택 `named`. `spec`이 `{id}/spec.md`로 끝나면 `tasks`, `research` 기본값은 그 폴더의 `tasks/{n}-{slug}.md`, `research/{topic}.md`이고 아니면 없다. bake는 `layout`에서 `bake spec new`가 만들 곳, `bake spec`과 `bake task files`가 찾는 파일, pane과 floor의 Spec·Tasks 경로(`specLocation`), 무인 실행이 고칠 수 있는 폴더(`layoutRoots`: 각 틀에서 자리표시 앞의 고정 폴더)를 계산한다. `stage.detect`의 산출물·승인된 spec 수정 정규식(`templateRegex`: `^…$`, 글자는 이스케이프, 자리표시는 `[^/]+`)은 프로젝트 스킬이 쓰는 파일을 알아보는 장치라(D68) 프로젝트 스킬이 있는 adapter에서만 `layout`으로 만든다. `/bake`는 task 기록의 `spec` 줄로 자기 spec을 안다(D65). spec id는 배치와 상관없이 `YYYY-MM-DD-<slug>`(`isSpecId`)다. 계산은 `lib/speclayout.ts`와 `lib/node/specs.ts` 한 곳이고 `specs_dir`을 직접 읽는 곳은 없다 [결정 2026-11-12: 리뷰에서 직접 읽던 네 곳이 옮긴 adapter를 잘못 본 것을 보고]. `layout`이 없으면 지금과 같다(`specs_dir` 아래 폴더 배치, 없으면 `$BAKE_HOME/<project>/specs/`, `artifacts`는 D68 그대로). `specs_dir`·`artifacts.*`와 겹치면 `layout`이 이기고 옛 필드는 무시하며 검증 오류가 아니다. 형식 필드는 없다. core는 기본 폴더 배치와 모양(날짜 이름, 숫자 접두어)만 알고 프로젝트 이름이나 경로를 모른다(D14, D43) [결정 2026-11-12: 사람(spec gate 질문1, 충돌 처리)] | 위치를 두 곳에 적으면 hook과 명령이 다른 파일을 본다. 겹침을 거부하면 adapter 전체가 꺼진다(`lib/node/project.ts:26`). spec 위치 계산이 세 곳에 복사돼 있었고 평평한 배치를 표현할 수 없었다(§9) |
| D87 | 기존 문서 | 새 spec만 블록 형식으로 쓴다. 색인 표시 줄이 없는 파일은 절 형식이라 관계 규칙을 쓰지 않고, 그 파일로 가는 참조는 `### <ID>.` 제목이나 `\| <ID> \|`로 시작하는 표 행이 있으면 풀린다. 그 안의 대체 여부는 알 수 없다. `docs/SPEC.md`와 기존 `docs/specs/*`는 그대로 두고, 옮기는 일은 따로 spec을 만든다. `layout` 없는 adapter, `goal`이나 `units` 없는 task 파일도 고치지 않고 지금처럼 읽힌다. A1–A20을 깨지 않는다 [결정 2026-11-12: 사람(spec gate 질문2)] [가정] (표 행으로 참조 풀기) | 승인된 문서를 다시 쓰면 승인 뒤 내용이 바뀐다 |
| D88 | check 강제 범위 | design-first에서 specifier가 끝나면 `/bake`가 `bake spec index`와 `bake spec check`를 돌리고, 오류면 gate를 열지 않고 그 출력과 함께 specifier를 다시 dispatch한다. 경고는 gate 요약에 보인다. task 파일을 쓴 뒤 implement 전에 다시 check한다. adapter `verify`는 그대로이고, 이 저장소의 `npm run check`에 블록 형식 spec 검사 테스트가 들어간다. 이 강제는 bake의 `/bake` 흐름에만 있다. adapter에 `skill`이 있는 프로젝트는 check를 부를지와 무엇을 막을지 스스로 정한다. 무인 실행은 `bake spec`의 `show`, `check`, `impact`, `index`, `evidence`만 부를 수 있고 `new`, `mark`, `list`는 지금처럼 막는다(D38) [결정 2026-11-12: 사람(spec gate 질문3, 다른 프로젝트는 강제하지 않음)] [가정] (무인 실행 허용 목록) | 경고만 하면 관계가 빠진 spec이 승인된다. 프로젝트 스킬의 흐름은 그 프로젝트가 정한다(D66) |
| D89 | `layout` 초안 추론 | `bake adapter infer`는 `git ls-files`의 markdown 파일 모양만 본다. spec 후보: 날짜로 시작하는 파일이면 `<폴더>/{id}.md`, 날짜로 시작하는 폴더의 `spec.md`면 `<폴더>/{id}/spec.md`. 맞는 파일이 가장 많은 틀 하나를 고르고 같은 수면 고르지 않는다. task 후보: 고른 spec id와 이름이 같은 폴더들에 `<글자 접두어><숫자>-<나머지>.md`가 있고 경로와 접두어가 모두 같으면 `<경로의 id 자리를 {id}로>/<접두어>{n}-{slug}.md`. 기본값인 research는 적지 않는다. 아무것도 맞지 않으면 `layout`을 적지 않고 adapter gate가 지금처럼 user·project를 묻는다(D44). `bake adapter approve`가 확인된 초안을 적고, `--specs project`·`--specs-dir <path>`는 `layout.spec: <path>/{id}/spec.md`를 적으며, `specs_dir`, `artifacts.spec`, `artifacts.tasks`를 지우고 지운 필드를 출력한다 [결정 2026-11-12: 사람(spec gate 질문1)] spec id 없는 문서의 별칭(`layout.named`)은 `approve --named <alias>=<path>`(여러 번)로 적고, 그 경로는 저장소 안의 있는 파일이어야 한다. [가정] (후보 모양 규칙) | core는 이름이 아니라 모양만 알고, 사람은 JSON을 고치지 않는다 |
| D90 | adapter 위치 이동 | 새 버전이 실리면 `setup.refresh`(SessionStart)와 `bake setup`이 `$BAKE_HOME/adapters/*.json`마다 `specs_dir`을 `layout.spec: <specs_dir>/{id}/spec.md`로 옮기고 `specs_dir`을 지운다. 이미 `layout`이 있거나, `artifacts`가 있거나(`layout`이 생기면 무시된다), 프로젝트 스킬이 있거나(그 스킬의 파일은 `specs_dir` 아래가 아니다, D65), `specs_dir`이 절대 경로이거나 저장소 밖이거나 `\`를 담으면 옮기지 않는다. `bake dev` 세션(`BAKE_DEV=1`)에서는 옮기지 않는다: `layout`을 모르는 옛 설치본이 같은 사람에게 아직 돌 수 있다. 옮기기 전과 후의 spec·task·research 위치, 고칠 수 있는 폴더, 산출물 정규식이 같음을 테스트로 확인한다. 바꿀 것이 없으면 쓰지 않고, 읽지 못하는 파일은 그대로 두며, 실패해도 세션을 막지 않는다(§8). 쓰기는 임시 파일과 rename이다. adapter의 쓰는 쪽은 `bake adapter approve`와 이 이동 둘이고 같은 규칙(D86, D89)으로 같은 값을 만든다. `layout.named`는 `approve --named`로 적는다 [결정 2026-11-12: 사람("layout은 설치시 다 정리되어야")] | 위치가 한 필드에만 있어야 hook과 명령이 같은 파일을 보고, 사람이 JSON을 고치지 않는다. 같은 위치를 가리키므로 잃는 것이 없다 |
| D91 | 근거 값만 바뀐 커밋 | `bake handoff`와 verify 기록 확인은 부모 커밋에 Ready 리뷰와 통과한 verify 기록이 있고, HEAD의 변경이 배치가 찾는 spec 파일의 A 블록 `evidence` 값뿐이면(두 버전에서 그 값만 비우면 바이트가 같고 다른 파일 변경이 없다. 줄을 더하거나 빼거나 옮기면 해당하지 않는다) 부모의 기록을 쓴다. verify와 리뷰는 따로 보아, HEAD에 자기 기록이 있으면 통과든 실패든 그것을 쓰고 없을 때만 부모 것을 쓴다. `evidence` 값은 check의 오류 규칙과 해시에 들지 않으므로 이런 커밋은 check의 오류와 exit를 바꿀 수 없고 크기 경고만 근거 길이만큼 달라질 수 있다. 기록 정리는 task 브랜치 HEAD가 이런 커밋이면 그 부모의 기록도 지킨다(D44) [결정 2026-11-12: 사람(근거 줄 커밋)] [가정] (리뷰 지적으로 조건을 좁힘) | 근거 커밋 하나 때문에 리뷰와 검증을 다시 돌리지 않는다 |
| D92 | remote 없는 저장소의 adapter | adapter `match`는 `remote`(URL 패턴)와 `path`(주 worktree의 절대 경로) 중 하나 이상을 가진다. 고를 때는 모든 adapter의 `remote`를 먼저 보고, 맞는 것이 없으면 `path`가 주 worktree(`git rev-parse --git-common-dir`의 상위, 끝 `/` 무시)와 같은 adapter를 고른다. `bake adapter infer`는 `origin`이 없으면 `match.path`를 쓰고, `bake adapter approve`는 `match`가 없는 adapter에 같은 값을 더한다. `match.path`는 절대 경로여야 하고, `{}`는 검증 오류다 [결정 2026-11-12: 후속 리뷰] | remote가 없는 저장소에서 approve한 adapter가 `match` 없이 써져 어느 저장소에도 골라지지 않았고, 실행 중 `bake verify`가 "no verify.command"로 실패했다 [확인 2026-11-12: A140 기록, `24998a7:lib/node/commands/f2.ts:73`]. adapter는 `$BAKE_HOME`에만 있으므로(D43) 절대 경로를 적어도 저장소에 들어가지 않는다. 폴더 이름(D30의 키)으로 고르면 이름이 같은 다른 저장소가 같은 adapter를 고른다. 저장소를 옮기면 approve를 다시 해야 한다 |
| D93 | 고정 폴더 없는 위치 | `layout` 틀과 `specs_dir`은 `.` 마디와 빈 마디를 빼고 첫 마디가 자리표시 없는 폴더 이름이어야 한다. `.`, `./`, `./.`, `/`, 빈 문자열인 `specs_dir`과 `./{id}.md` 같은 틀은 검증 오류이고(§8 "adapter `layout` 값이 잘못됨"), 그 adapter는 읽지 않는다. 위치 이동(D90)은 그런 `specs_dir`을 옮기지 않는다. `./docs/specs` 같은 앞의 `./`는 그대로 쓸 수 있다 [결정 2026-11-12: 후속 리뷰] | `specs_dir: "."`이나 `./`로 시작하는 틀이면 `layoutRoots`가 저장소 맨 위를 돌려줘, 무인 실행의 편집 허용 범위(`headless.guard`의 spec 폴더, sandbox 쓰기 허용)가 저장소 전체가 되었다 [확인 2026-11-12: `lib/speclayout.ts` `layoutRoots`, `absolute`가 `.` 마디를 버린다]. 자리표시로 시작하는 틀을 막은 검사와 같은 이유다 |
| D94 | 구현 판정에서 문서 쓰기 빼기 | 프로젝트 스킬 adapter의 "intake·triage에서 Edit/Write면 implement, direct" 규칙은 `field: file_path`와 부정 lookahead `match`로 노트·조사·spec 폴더(sgp adapter에서는 `.tasks/`, `docs/design/specs/`, `docs/research/`)를 뺀다. 형식은 이미 `field`+`match`로 되므로 코드는 바꾸지 않는다. 경로를 바꾸는 일은 D97이 맡는다 [결정 2026-11-13] [확인: `test/ship-adapter.spec.ts` D94, node v26] | 2026-11-13 sgp 프로젝트 스킬의 설계 먼저 실행에서 spec 전에 `.tasks/<spec>/figma-notes.md`를 쓴 Write 하나가 경로를 direct로 정했고, 정해진 경로는 `force_route` 없이는 바뀌지 않아 specifier가 와도 direct로 남았다. `force_route`는 research-first에서 specifier를 부를 때 경로를 design-first로 잘못 덮으므로 쓰지 않고, 잘못된 추측 자체를 막는다 |
| D95 | 정상 순환 | adapter `graph.cycles`(선택)는 `{from, to}` 목록이다. 목록에 있는 되돌아감은 rework가 아니다: `rework`를 새로 만들지 않고 `rounds`에 세지 않고 `?`도 붙이지 않는다. 목록 밖은 D52 그대로다 [결정 2026-11-13] [확인: `test/ship-adapter.spec.ts` D95] | 프로젝트 스킬은 wave마다 `git diff`로 accept한 뒤 다음 implementer를 부른다. 이 `accept>implement`가 rework 1회로 남아 교정 후보(D55)까지 만들었다. `graph.rework`에 넣으면 상한과 회차가 붙고, 목록 밖 되돌아감에 모두 `?`가 붙어 다른 흐름의 표시가 바뀐다 |
| D96 | fork한 세션 | Claude Desktop에서 fork한 세션은 새 session id를 받지만 transcript 앞부분은 원래 세션의 줄이고 그 줄의 `sessionId`는 원래 값이다. `stage.detect`·`stage.prompt`는 상태 파일이 아직 없는 세션의 첫 이벤트에서 `transcript_path` 앞 64KB를 읽어 처음 나온 `sessionId`가 자기와 다르면 그 세션의 상태 파일 `task_id`를 `bake task bind`처럼 이어받고(`bound` 줄, 기록의 마지막 단계에서 시작) 상태 파일에 `forked_from`을 쓴다. pane은 상태 파일이 없으면 그 파일을 기다렸다가 `forked_from`이 있으면 기록의 마지막 단계로 시작한다. 원래 세션에 작업이 없으면 이어받지 않는다 [결정 2026-11-13] [확인: 2026-11-13 sgp fork 세션 transcript, `test/stagefile-task.spec.ts`·`mod/tests/task.test.ts` D96] [가정: transcript 형식은 Claude Code 내부 형식이라 바뀔 수 있다] | fork하면 `state/<새 id>.json`이 없어 pane이 빈 상태로 시작했다. mod는 transcript 경로를 받지 못하고 hook만 받는다 |
| D97 | 고를 경로만 덮어쓰기 | 규칙의 `force_route`는 `true` 말고 경로 id 목록도 받는다. 목록이면 지금 경로가 그 목록에 있을 때만 바꾼다. sgp adapter의 specifier 규칙은 `force_route: ["direct"]`다 [결정 2026-11-13] [확인: `test/ship-adapter.spec.ts` D97] | 프로젝트 스킬은 직행 중 설계 공백이 보이면 설계 먼저로 올린다(팀 스킬 §7). 그때 specifier가 와도 direct가 남았다. `true`면 조사 먼저 뒤에 부르는 specifier가 research-first를 design-first로 잘못 덮는다 |
| D98 | 대화형 handoff의 inbox 항목 | `bake handoff`가 무인 실행 밖(`BAKE_TASK_ID` 없음)에서 막히면, 그 세션이 묶인 열린 대화형 작업(D45)이 있을 때만 그 `task_id`를 붙여 inbox 항목을 쓰고 작업 기록에 `blocked` 줄을 덧붙인다. macOS 알림은 보내지 않는다. 묶인 작업이 없으면 항목을 쓰지 않고 출력만 한다. 무인 실행은 지금 그대로다. 명령은 자기 세션 id를 모르므로, handoff는 쓰지 않은 항목을 `handoff item: <JSON>` 한 줄(kind, title, body, branch, 비밀값은 가림)로 출력하고 `stage.detect`가 그 Bash 결과에서 읽어, 그 세션이 잡은 열린 작업이 있을 때만 항목과 `blocked` 줄을 쓴다. pane은 작업을 그릴 때만 "See the inbox"를 붙인다 [결정 2026-11-20: 사람] [확인: `test/stagefile-task.spec.ts` D98, `test/cli.spec.ts` A9·A10·D41, `test/flows.spec.ts` R6] | 대화형 handoff가 늘 `task_id` 없이 항목을 써서 작업 보관(§8)에 들어가지 않고 영구로 남았다. 2026-11-20 열린 항목 43개 중 작업이 없는 프로젝트(vault-graph)의 17개가 모두 이렇게 생겼다 [확인 `bake inbox`, `bake tasks`]. 같은 세션의 `/bake`가 이미 gate 질문으로 묻고 있어서 알림은 중복이다 |
| D99 | 상태 알림 항목 닫기 | inbox 항목 종류를 둘로 나눈다. **상태 알림**은 `pr-ready`, `push-gate`, `failed`, `verify-weak`이고 **개선 제안**은 `improvement`, `promotion`, `gate-reduction`, `rollback`, `project-proposal`, `mixed-flow`다(질문인 `gate`, `interactive`와 `over-time`, `broken-log`는 지금 그대로). 상태 알림을 만드는 쪽은 항목에 `branch`를 담는다. `tick`은 열린 상태 알림을 닫는다: (1) 그 브랜치의 PR이 병합되거나 닫혔을 때, (2) 같은 프로젝트, 같은 브랜치, 같은 종류의 더 새 항목이 있을 때(D103부터 원인도 같을 때). 닫기는 항목 파일을 지우지 않고 `answers/<item-id>.json`을 쓰는 것이다. 답에 `closed_by`(`person` 또는 `tick`)와 `reason`(`pr-merged`, `pr-closed`, `superseded`)을 담는다. 기존 답처럼 `closed_by`가 없으면 `person`이다. 지표의 응답 시간(`answerLatencyMs`)은 `closed_by: person`인 답만 센다. `answers/`를 쓰는 쪽은 `bake answer`, `tick`, D100의 명령, D101의 `bake inbox prune`이다. 파일마다 한 번만 쓴다(먼저 쓴 쪽이 이긴다). `branch`가 없는 상태 알림은 D101처럼 제목에서 브랜치를 읽는다. gh에는 열린 상태 알림의 브랜치(브랜치가 없는 `pr-ready`는 PR 주소)마다 한 번 묻는다. 규칙은 순수 함수 `lib/inboxclose.ts`에 둔다 [결정 2026-11-20: 사람] [확인: `test/inboxclose.spec.ts`, `test/tick-interactive.spec.ts` D99, `test/retro.spec.ts` D100] | 상태 알림은 브랜치 상태가 바뀌면 낡는다. 병합된 PR의 `pr-ready`와 같은 브랜치의 같은 실패가 쌓여 막는 항목 36개 중 실제로 기다리는 것을 가릴 수 없었다. 지표는 inbox에서 응답 시간 하나만 읽는다 [확인 `lib/node/commands/measure.ts:36`]. 그래서 기계가 닫은 답은 거기서 뺀다 |
| D100 | 개선 제안 항목은 사람이 정한다 | bake는 개선 제안 항목을 스스로 닫지 않는다. 항목이 안내한 명령(`bake gates accept`·`revert`, `bake improve accept`·`reject`·`rollback`)은 실행에 성공하면 그 명령이 다루는 열린 항목을 `closed_by: person`, `reason: accepted`나 `rejected`로 닫는다. `/bake-retro`는 열린 개선 제안 항목을 모아, agent가 항목마다 근거(평가 결과, evidence)를 들어 수락이나 거절을 권하고 AskUserQuestion으로 묻는다. 사람이 고른 쪽의 명령을 agent가 실행한다. 명령이 없는 종류(promotion, project-proposal, mixed-flow, 롤백하지 않기)는 `bake answer`로 닫는다. 목록은 `bake inbox --proposals`가 준다. 권장은 agent가 쓰고 승인은 사람이 한다(D10) [결정 2026-11-20: 사람] [확인: `test/retro.spec.ts` D100, `test/inboxclose.spec.ts` D100] | 개선 제안은 사람이 내릴 결정이고, 명령을 실행한 뒤에도 항목이 열려 있어 같은 결정을 두 번 해야 했다. `/bake-retro`는 이미 gate 제안을 같은 방식으로 묻는다 |
| D101 | 쌓인 항목 정리 | `bake inbox prune [--project p] [--apply]`는 D99의 닫기 조건을 지금 열린 항목에 적용한다. D98 이전에 쓴 항목처럼 `branch`가 없는 상태 알림은 제목과 `details`에서 브랜치를 읽고, 못 읽으면 남긴다. 기본은 닫을 항목과 이유를 보여 주기만 하고, `--apply`를 주면 `closed_by: tick`으로 닫는다. 개선 제안은 다루지 않는다. 저장소는 `$BAKE_HOME/<project>/project.json`의 `repo`에서 읽고, 모르면 PR 상태는 묻지 않고 대체된 항목만 닫는다 [결정 2026-11-20: 사람] [확인: `test/tick-interactive.spec.ts` D101] | 이미 쌓인 43개를 하나씩 `bake answer`로 닫기는 어렵다. 미리 보여 주면 닫힐 항목을 사람이 확인할 수 있다 |
| D102 | gh 계정 고르기 | bake가 부르는 `gh`(PR 상태 조회, `handoff`의 `gh pr view`·`gh pr create`)가 "Could not resolve to a Repository"로 실패하면, 같은 호스트에 로그인된 다른 계정마다 `gh auth token --user <login>`으로 받은 토큰을 `GH_TOKEN`으로 넘겨 한 번씩 다시 부른다. 성공한 계정은 그 프로세스 안에서 저장소(`owner/name`)별로 기억한다. 계정 목록은 `gh auth status --json hosts`에서 읽는다. 저장소 폴더가 없으면(`project.json`의 `repo`가 옮겨졌을 때) `project.json`의 `remote`에서 `owner/name`을 읽어 `--repo`로 묻는다. 둘 다 없으면 PR 상태는 묻지 않는다. 어느 계정도 저장소를 보지 못하면 전처럼 PR이 없는 것으로 본다(§8.1의 `none`). 테스트는 `BAKE_GH_ACCOUNTS`로 계정 목록을 정한다 [결정 2026-11-20: goal "끝난 일은 bake가 닫는다"] [확인: `test/tick-interactive.spec.ts` D102, `test/github.spec.ts`] | 활성 gh 계정이 볼 수 없는 저장소에서는 PR 상태가 늘 실패해 상태 알림이 닫히지 않았다. bake 저장소의 pr-ready 3개가 그랬고, 같은 이유로 `gh pr create`도 실패해 failed 항목 2개가 생겼다 [확인 2026-11-20: 활성 계정으로 `gh pr view 4`는 "Could not resolve to a Repository", `GH_TOKEN=$(gh auth token --user cutehackers)`로는 `MERGED`, gh 2.104.0] |
| D103 | 상태 알림의 원인 | 상태 알림은 `cause`를 담는다. `failed`는 제목에서 브랜치, 7자 이상의 16진 sha, 숫자를 지운 글이고, 나머지 상태 알림(`pr-ready`, `push-gate`, `verify-weak`)은 종류 이름이다. 그 종류는 다시 돌 때마다 브랜치 전체를 새로 판단하기 때문이다. `cause`가 없는 예전 항목은 같은 규칙으로 제목에서 만든다. D99의 (2)는 프로젝트, 종류, 브랜치, 원인이 같을 때만 이전 항목을 닫는다. 상태 알림을 만드는 쪽은 쓰기 직후 같은 키의 이전 열린 항목을 `closed_by: tick`, `reason: superseded`로 닫는다. 그래서 같은 원인의 항목은 한 번에 하나만 열려 있다. `answers/`를 쓰는 쪽에 상태 알림을 만드는 명령과 hook이 더해진다(D20) [결정 2026-11-20: goal] [확인: `test/inboxclose.spec.ts` D103, `test/inboxcreate.spec.ts`] | 브랜치와 종류만 보면 리뷰 판정 없음과 PR 생성 실패처럼 다른 실패가 서로를 닫는다(§9의 D99 가정). 같은 원인의 항목은 다음 `tick`(최대 15분)까지 둘씩 열려 있었다 |
| D104 | 더 닫는 규칙 | D99에 셋을 더한다. (1) 제목이 sha를 담고 브랜치가 없는 예전 항목(`no bake-reviewer Ready record for <sha>`)은 `gh pr list --search <sha> --state all`로 그 sha를 담은 PR의 상태를 쓴다. (2) PR이 없는 상태 알림은 그 저장소를 gh가 볼 수 있고(`gh api repos/<owner>/<name>` 성공) 그 브랜치가 원격(`gh api repos/<owner>/<name>/branches/<branch>`가 404)과 주 checkout(`refs/heads/<branch>`) 어디에도 없으면 `reason: branch-gone`으로 닫는다. 저장소를 모르면 이 규칙은 건너뛴다. (3) 브랜치를 끝내 모르는 상태 알림은 같은 프로젝트에 그보다 새 `pr-ready` 항목이 생기면 `reason: handed-off`로 닫는다. 그 뒤 사람이 그 프로젝트에서 handoff를 끝냈다는 뜻이기 때문이다. `handoff`는 브랜치를 읽기 전에 멈추는 경우(bake 저장소 자신)에도 현재 브랜치를 항목에 담는다 [결정 2026-11-20: goal] [확인: `test/inboxclose.spec.ts` D104, `test/tick-interactive.spec.ts` D104] | 2026-11-20 prune 뒤 남은 상태 알림 13개 중 sha만 있는 항목이 6개, PR을 한 번도 만들지 못한 브랜치가 1개, 브랜치가 없는 항목이 1개였다 [확인 `bake inbox --long`] |
| D105 | 작업 목록 한 규칙 | factory floor와 `bake tasks`는 같은 순수 함수 `taskListRow`(`lib/record/fold.ts`)로 작업 한 줄을 정한다. 상태는 `status.json`의 값, 없으면 대화형 작업은 `manual`, 나머지는 `pending`이다. 제목은 작업 요청의 `title`, 없으면 기록의 `created` 제목, 없으면 작업 id다. 둘 다 끝나지 않은(`ended` 없음) 작업 중 `merged`가 아닌 것만 보이고, `bake tasks`도 제목을 찍는다. 작업 요청도 기록도 없는 것(`.DS_Store` 같은 파일, 빈 폴더)은 목록에 없다. 빈 폴더는 `taskIds`가 빼므로 `tick`도 보지 않는다 [결정 2026-11-20: goal "작업 목록이 실제와 맞다"] [확인: `test/tick-interactive.spec.ts` D105] | floor는 `status.json`이 없는 대화형 작업을 `manual`, `bake tasks`는 `pending`으로 보였고 `bake tasks`에는 제목이 없었다. `$BAKE_HOME/<project>/tasks/` 아래의 빈 폴더가 작업으로 보였다 [확인 2026-11-20 `bake tasks`, `/bake-floor`] |
| D106 | 끝난 대화형 작업 | `tick`은 대화형 작업을 둘 더 보관한다. (1) `ended pr`인데 기록에 PR 주소가 없고 gh가 그 브랜치의 PR을 모르면(`none`, 기본 브랜치에 바로 push한 경우) 보관한다. 기다릴 병합이 없다. (2) 끝나지 않은 작업의 마지막 줄이 3일보다 오래되면 막지 않는 inbox 항목 `idle-task`(`idle-<task-id>-<마지막 줄 날짜>`)로 묻는다: 질문 "Is <제목> finished?", 선택지 `Finished`와 `Keep open`. 답이 `Finished`면 다음 `tick`이 보관하고, `Keep open`이면 그대로 둔다. 새 줄이 붙고 다시 3일이 지나면 새 항목으로 다시 묻는다. 알림은 보내지 않는다. 판단은 사람이 한다. 프로젝트 스킬 실행(D57)은 `bake task end`를 부르지 않아 기록만으로는 끝났는지 알 수 없기 때문이다 [결정 2026-11-20: goal] [확인: `test/tick-interactive.spec.ts` D106, A27] | 2026-11-20 대화형 작업 33개 중 21개가 `ended`가 없었고, 그중 sgp-981-app의 15개는 모두 프로젝트 스킬 실행이었다. `ended pr`인데 브랜치가 `main`인 작업은 병합될 PR이 없어 영영 남았다 [확인 `$BAKE_HOME/*/tasks/*/events.jsonl` 집계] |
| D107 | 자기 launchd가 없는 프로젝트 | 한 프로젝트의 `tick`은 자기 일을 끝낸 뒤, `$BAKE_HOME` 아래 프로젝트 중 launchd 에이전트 plist(`com.bake.<project>.plist`)가 없는 프로젝트의 대화형 작업 상태 계산과 보관(D45, D106), 상태 알림 닫기(D99, D103, D104)도 한다. 그런 프로젝트의 무인 작업은 띄우지 않는다. 띄우는 일은 그 프로젝트의 `bake setup`이 만든 에이전트의 몫이다. 프로젝트는 adapter나 `project.json`으로 찾고, 못 찾으면 건너뛴다. 그 프로젝트의 `tick.lock`을 잡지 못하면 건너뛴다 [결정 2026-11-20: goal] [확인: `test/tick-interactive.spec.ts` D107] | 대화형 작업만 쓰는 프로젝트(981park-flutter-app, vault-builder)에는 에이전트가 없어 `status.json`이 한 번도 써지지 않았고, 병합된 작업도 보관되지 않았다 [확인 2026-11-20 `ls ~/Library/LaunchAgents`, `bake agent status`] |
| D108 | 항목마다 할 일 한 규칙 | inbox 항목에 답하는 방법은 순수 함수 `itemPlan`(`lib/inboxplan.ts`) 하나가 정한다. 결과는 질문 목록(질문, 선택지, 권하는 선택지)과 동작 목록(이름, 실행할 `bake` 인자, 열 주소, 권하는지, Mac에서만 뜻이 있는지)과 권하는 근거 한 줄이다. 질문이 있는 항목(`gate`, `idle-task`)은 고른 선택지로 `bake answer <id> --project <p> --choice <질문>=<선택지>`를 만든다. 권하는 선택지는 이름에 `(Recommended)`가 붙은 것, 없으면 첫 선택지다. 나머지는 종류마다: `improvement`는 `Accept`(`bake improve accept <후보>`)와 `Reject`, 제목이 `improvement ready`면 Accept를, 아니면 Reject를 권하고 근거는 본문의 평가 결과다. `rollback`은 `Roll back`(권함, 근거는 나빠진 지표)과 `Keep`(`bake answer --text keep`). `gate-reduction`은 본문의 `bake gates accept\|revert <kind>`(권함, 근거는 evidence)와 `Not now`(아무것도 하지 않음). `promotion`, `project-proposal`, `mixed-flow`는 `Done`(`bake answer --text done`), 본문에 주소가 있으면 `Open`. `pr-ready`는 `Open PR`(권함, 병합하면 D99가 닫는다)과 `Done`. 작업이 있는 항목(`interactive`, `over-time`, 작업이 있는 상태 알림)은 `Open in Terminal`(`bake open <task> --terminal`, Mac 전용, 권함). 그 밖의 상태 알림은 `Dismiss`(`bake answer --text dismissed`, 권함, 근거는 본문 첫 줄). `bake inbox plan <item-id> [--project p]`가 같은 결과를 JSON으로 찍고 `/bake-retro` 7단계가 그것을 쓴다. `bake open <task> --terminal`은 그 작업의 세션(무인 작업은 마지막 `started`, 대화형 작업은 잡은 세션)을 이어 가는 `claude`를 macOS Terminal 새 창에서 띄운다(`osascript`). `bake open`은 그 작업의 열린 `interactive` 항목을 `closed_by: person`, `reason: opened`로 닫는다 [결정 2026-11-20: goal "floor에서 답한다"] [확인: `test/inboxplan.spec.ts`, `test/tick-interactive.spec.ts` D108] | 종류마다 답하는 명령이 달라 사람이 본문을 읽고 명령을 골라 쳐야 했다. 같은 규칙을 floor와 `/bake-retro`가 따로 가지면 둘이 어긋난다 |
| D109 | floor에서 답하기 | factory floor는 Svg 대신 모든 화면에서 `Box`/`Text`/`Button` 트리로 그린다. 작업 행은 첫 줄이 `Button`(`task-<project>/<id>`)이고, 누르면 그 작업의 진행을 pane에 그린다(D73 고르기와 같은 보기, 다른 프로젝트 작업 포함, 위에 `← Floor`). inbox 행도 `Button`(`item-<project>/<id>`)이고, 누르면 그 아래에 본문(최대 8줄), `Recommended: <이름> · <근거>`, 질문마다 선택지 `Button`, 동작 `Button`을 펼친다. 선택지나 동작을 누르면 mod가 `$.process.run`으로 `node <plugin root>/bin/bake.ts <인자>`를 실행하고, 결과 첫 줄을 `$.ui.toast`로 보이고, floor를 곧바로 다시 읽어 그린다(10초를 기다리지 않는다). 질문이 여럿이면 모두 고른 뒤 `Send`로 보낸다. 주소 동작은 `Link`다. floor는 여전히 bake 데이터를 쓰지 않는다. 쓰는 쪽은 실행된 `bake` 명령이다(D20). 항목에는 작업이 있는 행으로 가는 링크를 두지 않는다 [결정 2026-11-20: goal] [확인: `mod/tests/task.test.ts` D109] | floor는 한 줄짜리 그림이라 답하려면 터미널에서 id를 복사해 명령을 쳐야 했다(발견4). 10초 확인만으로는 누른 결과가 늦게 보인다(발견12) |
| D110 | 원격 화면에서 누르기 | 누른 화면(`ui.press`의 `surface`)이 `mobile`이면 floor의 선택지와 동작은 바로 실행하지 않고, 같은 자리에 `Confirm on the Mac: <이름>` 버튼과 `Cancel`을 그린다. 확인을 눌러야 실행한다. Mac 전용 동작(`Open in Terminal`, 파일 열기)은 `mobile`에서 그리지 않는다. 사람이 보지 못하는 Mac에서 창이 열리거나 승인이 나가는 일을 막는다. Desktop, VS Code, 터미널은 그 Mac 앞의 사람이 누른 것이므로 바로 실행한다 [결정 2026-11-20: goal] [확인: `mod/tests/task.test.ts` D110] [가정] (원격 Desktop에서 누르는 경우는 `desktop`으로 온다) | 모바일 앱도 같은 pane을 그린다 [확인 `.claude-plugin/types/claude-code/index.d.ts` `Elements.mobile`]. `$.process.run`은 세션이 도는 Mac에서 실행한다 [확인 같은 파일 `process`: "Commands on the host"] |
| D111 | 대화형 gate 승인을 hook이 기록 | 대화형 `/bake`의 승인 gate는 AskUserQuestion 질문의 `header`로 자기를 밝힌다: spec gate는 `Spec gate`, adapter gate는 `Verify command`, `Spec location`, `Unattended runs`다. `stage.detect`는 메인 세션의 AskUserQuestion 답(PostToolUse)을 순수 함수 `gateApprovals`(`lib/approval.ts`)에 넘겨 실행할 `bake` 명령을 받고, 그 세션의 cwd에서 `node <plugin>/bin/bake.ts`로 실행한다. `Spec gate`의 답이 `Approve`로 시작하고 세션이 잡은 작업에 spec이 있으면 `bake spec mark <spec-id> approved`다. adapter gate는 세 답을 모아 `bake adapter approve` 한 번이다: 검증 명령 답이 `Yes`로 시작하면 `--verify`, 선택지에 없는 글(사람이 직접 친 명령)이면 `--verify-command <글>`, 위치 답이 `User`로 시작하면 `--specs user`, `Project`로 시작하면 `--specs project`, `Adopt`로 시작하면 플래그 없음, 무인 실행 답이 `Turn on`으로 시작하면 `--unattended`. hook은 실행한 명령과 출력 첫 줄을 PostToolUse `additionalContext`로 모델에 알린다. 그래서 `/bake`는 승인 뒤 같은 명령을 다시 부르지 않는다. 기록을 쓰는 쪽은 여전히 그 명령이다(D20, D44). 무인 실행(`bake ask`)과 subagent 안의 질문은 다루지 않는다. 명령이 실패하면 그 사실을 알리고, 모델이 SKILL.md의 예전 순서대로 명령을 부른다 [결정 2026-11-20: goal "대화에서 승인하면 기록까지 한 번에"] [확인: `test/approval.spec.ts`, `test/stagefile-task.spec.ts` D111] | 사람이 승인해도 모델이 `bake spec mark`나 `bake adapter approve`를 빠뜨리면 기록과 실제가 어긋났다(발견9). hook은 답을 이미 받고 있다(D29의 gate 기록) |
| D112 | pane에서 파일 열기 | D54(1)의 "복사 말고 다른 동작(파일 열기 등)은 더하지 않는다"를 바꾼다. `Files`의 로컬 경로 자료(`path`)에는 복사 말고 두 동작이 더 있다: `Open`(`open <경로>`, Mac의 기본 앱)과 `Reveal`(`open -R <경로>`, Finder에서 보기). mod가 `$.process.run`으로 실행하고 결과를 `$.ui.toast` 한 줄(`Opened <label>`, `Revealed <label>`(D128 (9)부터 `Showed <label> in Finder`), 실패는 `Could not open <label> (<오류 첫 줄>)`)로 알린다. 원격 Desktop·VS Code 칩은 hover 동작에 `open-<i>`(↗ 대신 ⤢)와 `reveal-<i>`를 더하고, 터미널은 경로마다 `Open`·`Reveal` 버튼을 더한다. 휴대폰(`mobile`) 화면에는 이 둘을 그리지 않고, 휴대폰에서 온 누름은 실행하지 않는다(D110) [결정 2026-11-21: 사람(goal 5, 파일 열기 허용)] [확인: `mod/tests/task.test.ts` D112]. 파일과 폴더의 동작은 D116가 나눴다: 파일은 `Open`과 `Reveal`, 폴더는 `Show in Finder` 하나 | spec과 task 파일을 보려면 경로를 복사해 터미널이나 Finder에 붙여 넣어야 했다(발견10). `$.process.run`은 세션이 도는 Mac에서 실행한다 |
| D113 | 누르면 가는 알림 | `bake setup`은 알림 전용 AppleScript applet `$BAKE_HOME/bin/Bake Notifier.app`을 `osacompile`로 만든다. 앱은 `bake notifier next`와 `bake notifier click`만 부른다(그때의 node 경로와 launcher 경로를 앱 안에 적는다). 막는 항목의 알림(`notify`)은 앱이 있으면 `$BAKE_HOME/bin/notifier/pending/`에 알림 한 건(제목, 글, 프로젝트, 항목 id, 작업 id)을 쓰고 `open -g`로 앱을 띄운다. 앱은 `next`가 주는 알림을 모두 `display notification`으로 보내고 끝난다. 알림을 누르면 macOS가 앱을 다시 띄우고, 보낼 알림이 없으면 앱은 `click`을 부른다. `click`은 마지막으로 보낸 알림의 항목에 작업이 있으면 `bake open <task> --terminal`(D108)로 그 세션을 Terminal에서 잇고, 없으면 Claude 앱을 앞으로 띄운다(`open -a Claude`). 앱이 없으면(setup 전) 지금처럼 `osascript`로 보낸다. 알림 기록(`notifications.jsonl`)은 그대로다. `bake remove`는 `bin/`과 함께 앱과 대기 중인 알림을 지운다 [결정 2026-11-21: 사람(goal 5, 알림 전용 앱)] [가정] (누른 알림이 여럿이면 어느 알림인지 앱은 모른다: 마지막 알림의 항목으로 간다) [가정] (앱의 첫 알림에서 macOS가 알림 허용을 묻는다) [확인: `test/notifier.spec.ts`] | `osascript display notification`은 누를 때 할 일을 붙일 수 없다. 알림을 보낸 앱이 눌림을 받는다. 런타임 의존(terminal-notifier)은 두지 않는다 |
| D114 | 스킬 파일로 위임 | D65, D66의 위임 방법을 바꾼다. adapter `skill`이 `[\w-]+` 이름이고 저장소 루트에 `.claude/skills/<skill>/SKILL.md`가 있으면, `bake doctor`의 마지막 줄은 `→ 이 저장소는 /<skill> 흐름으로 진행한다. bake 절차를 쓰지 않는다. Skill 도구로 부르지 말고 .claude/skills/<skill>/SKILL.md를 읽고 따른다.`다. `/bake` 0절은 이 줄을 보면 `Skill`을 부르지 않고 그 파일을 Read로 읽어 따른다. 파일의 `$ARGUMENTS`는 요청 문장으로 읽고, 같은 폴더의 파일은 그 폴더 기준으로 찾는다. 파일을 읽지 못하면 이유를 보고하고 멈춘다(D72). 파일이 없으면(플러그인 스킬 등) D66의 줄과 `Skill` 호출을 그대로 쓴다. 파일을 읽는 위임에는 `Skill` 이벤트가 없으므로, `effectiveAdapter`는 skill adapter에도 `/bake`의 진입 규칙 두 개(`/bake` 프롬프트, `Skill(bake)`, 둘 다 intake reset)를 덧붙인다(D69의 "reset 규칙은 덧붙이지 않는다"를 바꾼다). 뒤이은 `Skill(<skill>)` 진입은 `ENTRY_MERGE_MS` 안이면 같은 진입으로 합친다. 스킬 파일 Read는 단계를 옮기지 않는다 [결정 2026-11-24: 위임 실패 보고(세션 위임 작업)] [외부: https://code.claude.com/docs/en/skills.md "Resolve skills that share a name": `ship`, `ship-local`, `steward`는 내장 이름이라 같은 이름의 프로젝트 스킬을 싣지 않는다] [확인: `test/skill-file-delegation.spec.ts`] | adapter `skill: ship`인 저장소에서 `Skill("ship")`이 Claude Code 내장 `/ship`으로 가서 사용법만 찍고 멈췄다. 프로젝트 스킬을 가리키는 이름 표기는 문서에 없고, 내장 이름은 버전마다 늘 수 있으므로 겹칠 때만이 아니라 파일이 있으면 늘 읽는다. 잃는 것: 스킬의 `allowed-tools` 허용과 `` !`명령` `` 미리 실행 |
| D115 | 프로젝트 스킬 등록 명령 | `bake adapter approve --skill <name>`이 adapter의 `skill`을 쓰고, 이름을 바꿀 때도 같은 명령을 쓴다. `<name>`은 `[\w-]+` 또는 `<plugin>:[\w-]+`이고 `bake`는 받지 않는다(그 경우는 `skill`이 없는 adapter다). 순수 함수 `withSkill`(`lib/adapter.ts`)이 새 adapter를 만든다: (1) `stage_map`에서 진입 규칙(`reset: true`이면서 `on: prompt`이거나 `tool: Skill`인 규칙)을 모두 빼고, 이름의 마지막 부분으로 만든 진입 규칙 두 개(`/<name>` 프롬프트, `Skill(<name>)`, plugin 접두사 허용, intake reset)를 맨 앞에 둔다. (2) `verify.command`가 있고 `stage: verify`인 규칙이 없으면, 그 명령 글자 그대로를 찾는 `Bash` 규칙(verify)을 맨 뒤에 더한다. (3) `graph.nodes`가 비어 있으면 `/bake`의 내장 그래프를 쓴다. 나머지 규칙과 그래프는 그대로다. 같은 이름으로 다시 실행하면 바뀌는 것이 없다. 출력은 `skill: <name> (.claude/skills/<name>/SKILL.md)` 또는 그 파일이 없을 때 `skill: <name> (no .claude/skills/<name>/SKILL.md: /bake calls Skill(<name>))`다(D114). 팀 스킬이 부르는 agent와 명령의 단계 규칙은 사람이 직접 쓴다 [결정 2026-11-24: 사람(명령 위치 `approve --skill`, 규칙 범위 진입+verify)] [확인: `test/adapter-skill.spec.ts`] | `skill`, `stage_map`, `graph`를 JSON으로 직접 써야 했고, 이름을 바꿀 때 진입 규칙 두 개를 함께 고치지 않으면 위임과 단계 기록이 끊긴다. adapter를 쓰는 명령은 `approve` 하나로 둔다(D20). 팀의 agent 이름은 core가 모른다(D14) |
| D116 | pane과 CLI의 workflow 문서 목록 | **(1) 한 모듈**: 작업 하나의 문서 목록은 순수 함수 `workflowDocs`(`lib/record/docs.ts`)만 만든다. pane(`paneResources`는 이것을 옮기기만 함)과 새 명령 `bake task docs <task-id>`(`--json`이면 목록 그대로)가 같이 쓴다. **(2) 출처 넷**: 작업 기록의 `spec` 줄 spec id와 `specLocation`(spec, tasks, research, brief, breakdown), `artifact` 줄의 `specPath`·`tasksDir`(D68), `task-files` 줄의 끝낸 이름, adapter `layout.named`을 이 순서로 모으고, 경로가 같으면 한 번만 둔다. 같은 역할인데 경로가 다르면 둘 다 보이고 `artifact` 쪽 라벨에 파일 이름을 붙인다. **(3) 묶음**: `Task`(작업 기록 폴더, task 파일), `Spec`(spec, brief, breakdown, tasks 폴더, research 폴더), `Project`(`layout.named`), `Delivery`(브랜치, PR) 순서이고 빈 묶음은 그리지 않는다. 원격 화면은 task 파일을 `Task files · n of total` 칩 하나로, 터미널과 `bake task docs`는 개별 파일을 모두 보인다(pane은 기록의 끝낸 이름만 안다). **(4) 저장소 루트**: `bake spec new --task`와 `bake task files`가 쓰는 `spec` 줄에 `repo`(그 worktree 루트)를 더하고 `foldRecord`가 `view.repo`로 읽는다. CLI와 mod는 `view.repo`, 세션 cwd의 toplevel, main checkout 순서에서 있는 첫 값을 고른다(D117 뒤로는 `lib/context.ts`의 `repoFor`가 고르고, stat이 안 되는 기록 repo는 건너뛴다). **(5) 있음 여부**: mod는 작업 기록 mtime이 바뀐 이벤트와 `/bake-pane` 때만 목록 경로를 stat하고 폴더는 나열하지 않는다(D16, D53의 읽기 제한 유지). 없는 항목은 흐린 글에 `not yet`, 여는 버튼 없이 복사만 둔다. **(6) 동작과 표시**: 파일은 `Open`(`open`)과 `Reveal`(`open -R`), 폴더는 `Show in Finder`(`open`) 하나다. 칩 이름 누름은 주 동작(파일 `Open`, 폴더 `Show in Finder`, 브랜치 복사, PR 링크)이고 보조 동작은 글자 라벨 버튼이다. 휴대폰은 여는 동작이 없고 이름 누름이 복사다(D110). 항목은 배지, 이름, 파일 이름 보조 글이고 절대 경로는 쓰지 않는다. 끝낸 task 파일은 `✓`, 지금 단계의 문서는 `●`와 굵은 이름이다. floor에는 목록을 넣지 않는다. 원격 화면은 Svg를 이미지로 그려 `currentColor`가 테마와 상관없이 검정이 되므로, pane과 floor의 SVG는 첫 요소로 `prefers-color-scheme` 스타일을 두어 밝은 화면과 어두운 화면의 글자색을 스스로 정한다 [확인 어두운 색 구성의 브라우저에서 `<img>`로 그려 봄, 2026-11-24]. **(7) adapter**: `bake doctor`는 `skill`이 있고 `layout`과 `artifacts`가 없는 adapter에 pane에 spec 문서가 나오지 않는다는 경고를 낸다. adapter가 이미 있으면 `bake adapter infer`는 파일을 바꾸지 않고 layout 초안만 찍고, `bake adapter approve --layout`이 `layout`만 더한다. §4.9 필드는 늘지 않는다 [결정 2026-11-24: 사람(spec gate: 원격 task 파일은 개수 칩, 없는 문서는 흐리게, infer는 초안만; 승인 메시지: UX를 분명하고 직관적으로)] [가정] (같은 역할 다른 경로 둘 다 보임, 옛 기록의 루트 순서, 묶음과 상태 표시의 세부) | 프로젝트 스킬 작업은 `spec` 줄이 없어 pane에 `Task record`만 보였고, `artifact` 줄은 기록돼도 pane이 읽지 않았다 [확인 `lib/render.ts:311-322@9464cde`]. CLI는 지금 worktree를, mod는 main checkout을 저장소 루트로 써서 worktree에서 만든 spec의 pane 경로가 없는 파일을 가리켰다 [확인 `lib/node/project.ts:78@9464cde`, `mod/register.ts:134-139@9464cde`]. pane의 작업 항목이 폴더라 `Open`과 `Reveal`이 모두 Finder를 열었다. 근거와 수용 조건은 `docs/specs/2026-11-24-pane-workflow-docs/spec.md` |
| D117 | 코드 구조 개편과 check-arch | `docs/ARCHITECTURE.md` §3의 문제 여섯(맥락, 기록, mod 상태, 명령 파일, 화면, 읽기)을 같은 규칙을 한 곳에만 두는 구조로 푼다. 읽기는 `lib/io.ts`의 Reader와 MtimeCache, 실행 맥락은 순수 함수 `resolveContext` 하나, 작업 기록 해석은 `lib/record/`, 화면은 `lib/view`(문구)와 `lib/draw`(그리기), mod는 io·state·effects·view, 명령은 기능별 파일과 registry 하나(HELP와 boolean 플래그도 여기서 나온다)다. 차례는 해결6, 1, 2, 5, 3, 4이고 차례마다 commit 하나이며, 명령 이름, 플래그, 종료 코드, 출력 글, 파일 형식, 화면은 바뀌지 않는다. 경계는 `bake check-arch`가 지킨다: 소스를 정적으로 읽어 import 그래프로 규칙을 보고, 위반은 `<file>:<line>: <rule>: <reason>`으로 찍고 exit 1이다. `npm run check`가 부른다. 규칙은 그 경계를 만드는 차례에 하나씩 더했고 일곱 가지다: (1) `pure-layer`: `lib/node/` 밖의 `lib/` 파일은 node 내장 모듈과 `lib/node/`를 import하지 않는다, (2) `record-events`: 원시 이벤트를 다루는 `parseEvents`, `afterRetry`는 `lib/record/`와 `lib/node/tasks.ts`만 import하고 부르며, 작업 기록 파일 이름 `events.jsonl`은 `lib/record/files.ts`와 `lib/node/tasks.ts`만 적는다, (3) `layer-direction`: `lib/record/`는 `lib/view/`와 `lib/draw/`를, `lib/view/`는 `lib/draw/`를 import하지 않고, `lib/draw/`는 `lib/view/`와 자기 폴더만 import한다, (4) `context-probe`: 맥락 env(`BAKE_HOME`, `HOME`, `BAKE_ADAPTERS_DIR`, `BAKE_PROJECT`) 읽기와 git `--show-toplevel`, `--git-common-dir`, `remote get-url` 실행은 `lib/node/probe.ts`와 `mod/io.ts`만 하고, `selectAdapter`, `projectKey`, `pickRepo`는 `lib/context.ts`만 import하고 부른다, (5) `mod-split`: `$.fs`, `$.process`는 `mod/io.ts`만, `$.ui`는 `mod/effects.ts`만 쓰고, mod에는 모듈 수준 `let`, `var`가 없으며 `mod/io.ts` 밖에서 mtime을 비교하거나 `mtimeMs`를 읽지 않는다, (6) `commands`: `bin/bake.ts`는 `lib/node/commands/index.ts` 말고는 명령 파일을 import하지 않고 명령 이름을 적지 않으며, `lib/node/commands/`의 파일끼리 순환 import가 없고, 단계 번호 이름(`f0.ts`–`f4.ts`)의 명령 파일이 없다, (7) `import-exists`: `bin`, `hooks`, `lib`, `mod`, `test`, `docs/images`의 상대 import는 모두 있는 파일을 가리킨다. 줄 하나를 빼 주는 예외는 `lib/node/archcheck.ts`의 허용 목록에 이유와 함께 둔다. 규칙을 하나로 합치며 정한 동작: (가) 공백뿐인 `BAKE_PROJECT`는 설정하지 않은 값이고 앞뒤 공백은 자른다, (나) 무인 sandbox의 비밀 폴더 차단은 `HOME`이 비면 계정 홈을 쓴다, (다) 모르는 `--project`의 오류 글은 모든 명령이 같다(`run bake once inside its repository`), (라) 무인 세션 pane이 key로 찾은 프로젝트는 project.json의 repo를 세션 루트로 쓴다, (마) mod는 pass를 하나씩 돌리고, 다른 pass가 도는 중에 온 prompt, tool call, turn은 자기 pass를 줄에 넣고 기다리지 않으며, pass가 도는 중의 floor tick은 버린다, (바) mod의 한 단계가 실패해도 pass는 이어지고 화면은 직전 State를 그린다, (사) floor 갱신은 floor 화면일 때만 돈다, (아) pick 목록은 읽지 못한 기록 하나를 건너뛴다, (자) 기록 결과가 더 새 결과보다 늦게 오면 버린다 [결정 2026-11-25: 사람(합치며 생긴 동작 차이를 새 규칙으로 정함)] [결정 2026-11-24: 사람(ARCHITECTURE.md 개선 구조로 근본 해결, 기능 유지, 경계는 검사로)] [가정] (규칙 목록, 차례마다 규칙을 더함) [확인: `test/check-arch.spec.ts`] | 맥락, 기록 해석, mtime 규칙이 여러 벌이라 한 동작을 고치면 여러 곳을 같이 고쳐야 했고, `f0.ts`–`f4.ts`는 개발 단계 이름이라 파일 이름으로 명령을 찾을 수 없었다. 순수 층이 node를 import하면 mod가 그 파일을 싣지 못한다. 규칙을 사람의 기억 대신 `npm run check`에 두어야 다음 변경에서도 경계가 남는다. 근거와 수용 조건은 `docs/specs/2026-11-24-arch-restructure/spec.md` |
| D118 | 교정 후보에서 사람 말이 아닌 것 빼기 | D55를 고친다. **(1) 끼워 넣은 글**: `prompt` 후보는 앞 공백을 뺀 글이 `<task-notification`, `<system-reminder`, `<cross-session-message`, `[SYSTEM NOTIFICATION`, `Another Claude session sent a message:`로 시작하면 쓰지 않는다(`skipPrompt`). **(2) 아무도 입력하지 않는 세션**: `BAKE_HEADLESS=1`이거나 `CLAUDE_CODE_ENTRYPOINT`가 `sdk-`로 시작하면(`claude -p`는 `sdk-cli`) `prompt` 후보를 쓰지 않는다(`unattendedSession`). Desktop 같은 다른 진입점은 사람이 입력하므로 그대로 본다. **(3) rework에 직전 요청**: `Stop`에 새 회차가 있으면 hook이 `transcript_path`의 마지막 1 MiB에서 사람이 친 마지막 프롬프트를 찾아(`lastHumanPrompt`: `type: user`, sidechain과 `isMeta`가 아니고, `origin`이 있으면 `origin.kind: human`, 없으면 (1)의 글이 아닌 것) `summary` 끝에 `. 직전 요청: "<prompt>"`, `text` 끝에 ` / prompt: <prompt>`를 붙인다. 가리기와 길이 제한은 D55 그대로다. 새 요청인지 재작업인지는 hook이 정하지 않고 `/bake-retro`가 그 줄을 보고 사람에게 말한다. **(4) Drop 범위**: `/bake-retro`는 한 회고에서 `bake retro candidates`를 한 번만 부르고, Drop은 그때 보여 준 목록에서 고르지 않은 id만 `bake retro triage --drop`에 넘긴다. 닫은 후보를 다시 여는 명령은 만들지 않는다 [결정 2026-11-26: 사람(추천안: 끼워 넣은 글과 Drop은 고치고, rework는 직전 요청만 붙인다)] [확인: `test/candidate.spec.ts` D118, `test/hooks.spec.ts` D118] | sgp-981-app의 열린 후보 1026개 중 보인 30개의 절반이 `<task-notification>` 글이나 다른 도구가 `claude -p`로 보낸 프롬프트였다. handoff 뒤 되돌림 3회 중 2회는 사람의 새 요청이었다. 회고 중 후보 목록을 다시 불러 사람이 보지 않은 후보 2개가 닫혔다 [확인 2026-11-26: 다른 세션의 보고, bake 0.7.10]. `claude -p`의 hook 환경은 `CLAUDE_CODE_ENTRYPOINT=sdk-cli`, 대화형 터미널은 `cli`다 [확인 2026-11-26: `claude -p --settings`로 UserPromptSubmit hook에서 `env`를 찍음, Claude Code 2.1.332]. transcript의 사람 입력 줄은 `origin.kind: "human"`, 다른 세션의 메시지는 `isMeta: true`와 `origin.kind: "peer"`다 [확인 2026-11-26: 같은 버전의 세션 transcript]. hook 입력에는 `origin`이 없어 `UserPromptSubmit`은 글로만 가린다 |
| D119 | `/bake` spec을 HTML 파일로 쓰기 | 새 `/bake` spec은 사람이 브라우저로 먼저 읽는 HTML 파일 하나다. 블록 종류, 필드, 관계, 검사 규칙(D78–D85)은 Markdown 블록 형식과 같고 적는 꼴만 다르다. **(1) 자리**: layout의 spec 틀이 가리키는 파일에서 끝의 `.md`를 `.html`로 바꾼 자리다(기본 `specs/<spec-id>/spec.html`). adapter `layout`과 `specs_dir`은 바꾸지 않는다. 읽는 쪽(`bake spec`, `bake task docs`, pane, floor, `stage.detect`의 spec 편집 판정)은 `.html`이 있으면 그것을, 없으면 `.md`를 읽는다. 둘 다 없으면 `.html`이 새 spec 자리다. **(2) 뼈대**: `bake spec skeleton <spec-id>`가 플러그인의 `skills/bake/kit/spec.html` 틀에 `kit/spec.css`를 `<style>` 하나로 넣어 쓴다. 파일 하나만 열어도 모양이 나온다. 파일이 이미 있으면 쓰지 않는다. 무인 실행에서도 부를 수 있다. specifier는 뼈대를 쓰지 않고 미완 표시만 Edit로 바꾼다(D46의 뼈대 쓰기를 대신한다). **(3) 꼴**: `<head>`에 외부 자원을 막는 Content-Security-Policy `<meta>`, `<title>`, `<style>`이 있다. `<body>`는 `<h1>` 제목, 요약(`<section data-role="tldr">`), 용어 풀이(`<section data-role="glossary">`), 색인 표시 줄 두 개를 담은 `<details>`, 절 아홉(`<section data-section="<n>">`와 `<h2><n>. <name></h2>`, 이름과 순서는 §4.4.2)이다. 블록은 `<article class="block" id="<ID>"` 줄, 필드마다 한 줄 `  data-<field>="<value>"`, `>`로 끝나는 마지막 필드 줄, `<h3><ID>. <title></h3>`, 본문, `</article>` 줄이다. 값의 `&`, `<`, `>`, `"`는 문자 참조로 쓴다. **(4) 읽기**: 참조는 태그와 주석을 뺀 보이는 글과 필드 값에서만 센다. `<head>`와 SVG 속성 속 글자는 참조가 아니다. 크기 경고는 텍스트로 바꾼 글로 잰다(`<head>`와 색인 제외). 색인은 같은 열의 HTML 표다. 제목(D54)은 `<h1>`이다. **(5) 텍스트 보기**: `bake spec text <spec>`는 HTML spec을 Markdown 블록 꼴(`### <ID>. <title>`, `- <field>: <value>`) 글로 낸다. `show`의 블록, Intent, Non-goals도 같은 글이다. tasker, implementer, reviewer는 HTML 원문 대신 이 출력을 읽는다. 무인 실행에서도 부를 수 있다. **(6) evidence**: `bake spec evidence`는 `data-evidence` 값만 바꾸고, 근거만 바뀐 커밋 판정(D85)은 그 값을 비워 비교한다. **(7) 바꾸지 않는 것**: research 파일과 task 파일은 Markdown이다. 이미 있는 Markdown spec은 옮기지 않고 그대로 읽고, 고칠 때도 그 꼴을 지킨다(D87). spec gate에서 `/bake`는 사람에게 HTML 파일 경로를 주어 브라우저로 열게 한다. 팀 저장소의 명세 도구(ADR 규칙, 그림 카탈로그, 은퇴 표시)는 가져오지 않는다 [결정 2026-12-04: 사람(결정1 범위, 결정2 둘 다 읽기, 결정3 플러그인 안 틀과 인라인 스타일)] | 사람이 수백 줄 Markdown spec을 빨리 이해하지 못했다. 팀 프로젝트가 같은 이유로 명세를 HTML로 바꿨다. 블록과 관계를 data 속성에 두면 검사, 색인, 조각, 영향 계산을 그대로 쓴다. 스타일을 명세마다 넣으면 파일 하나만 열어도 되고, 뼈대를 명령이 쓰면 specifier가 스타일 글을 다루지 않는다. 에이전트는 텍스트 보기를 받아 태그 토큰을 쓰지 않는다 |
| D120 | spec 전 사전 interview | design-first에서 목적, 제약, 성공 기준 중 요청과 brief로 정해지지 않은 것이 있을 때만, specifier dispatch 전에 한 번 묻는다. 질문은 세 개 이하이고 AskUserQuestion 한 번이다. 코드나 문서가 답하는 것은 묻지 않고 `[가정]`으로 brief에 적는다. 나머지 설계 선택은 spec gate의 `O` 블록으로 묻는다. brief에는 사람의 답을 그대로 적는다. specifier는 답한 항목을 `by: 사람 (interview <날짜>)`로 쓰고, 답이 없는 항목, "모르겠다"나 "정해 달라"인 항목, 프로젝트 규칙과 부딪히는 답은 권장안을 단 `O` 블록으로 쓴다. specifier는 사람에게 묻지 않는다 [결정 2026-12-04: 사람(결정4 사전 인터뷰 같이 넣기)] | 질문이 길어지면 사람이 spec을 쓰기 전에 지친다. 목적과 성공 기준이 없으면 spec 전체가 틀린 방향으로 써진다. 답하지 못한 것을 결정으로 적으면 사람이 정하지 않은 것을 정한 것처럼 보인다 |
| D121 | pane 머리 두 줄 | pane 첫 줄은 `Bake · <project> · <skill>`이다(앞 글자 대문자). 둘째 줄은 브랜치다. 이 세션의 화면은 세션 폴더의 현재 브랜치를, floor에서 고른 작업은 그 작업 기록의 `branch` 줄을 보인다. 브랜치를 모르면 둘째 줄을 그리지 않는다. 현재 브랜치는 mod가 세션 시작에 `git rev-parse --absolute-git-dir`로 git 폴더를 한 번 묻고(`mod/io.ts` `probeGit`, 맥락용 git은 probe 두 파일만 읽는다, D117), 그 폴더의 `HEAD` 파일을 MtimeCache로 읽는다. 그래서 세션 중에 브랜치를 바꾸면 다음 그리기에 바뀐다. `ref: refs/heads/<name>`이면 `<name>`, 그 밖의 값(detached)이면 `detached <sha 앞 7자>`다(순수 함수 `parseGitHead`, `lib/io.ts`). 터미널 줄은 흐리게, SVG는 12px로 그린다 [결정 2026-12-04: 사람("Bake · {project} · 스킬 / {현재 브랜치}")] | 사람이 pane만 보고 어느 프로젝트, 어느 스킬, 어느 브랜치에서 일하는지 알아야 한다. 브랜치를 시작에만 물으면 `/bake`가 기능 브랜치를 만든 뒤에도 옛 이름이 남는다. HEAD 파일 읽기는 mtime이 바뀔 때만 일어나 git을 매번 부르지 않는다 |
| D122 | pane의 VS Code 버튼 | pane 머리 아래(터미널은 브랜치 줄 옆, SVG 화면은 그림 바로 아래)에 `VS Code` 버튼(터미널은 `[VS Code]`)을 둔다. 버튼 이름은 짧게 둔다 [결정 2026-12-04: 사람("Show in VS Code -> VS Code")]. 누르면 Mac에서 `code <folder>`를 실행한다. 세션 폴더에서 `code .`를 친 것과 같다. 폴더는 이 세션의 화면이면 세션 폴더의 git 최상위(`cwdGit.topLevel`), git이 아니면 세션 폴더다. floor에서 고른 작업이면 그 작업 기록의 `repo`이고, 없으면 버튼을 그리지 않는다. 휴대폰 화면에는 그리지 않고, 휴대폰에서 온 누름은 아무것도 하지 않는다(D110과 같은 이유). 결과는 Files의 Open과 같은 길(`open-file` effect, `file-opened` 토스트)로 알린다. 성공하면 `Opened <folder 이름> in VS Code`, `code` 명령이 없거나 실패하면 `Could not open …`이다 [결정 2026-12-04: 사람("show in finder와 비슷한 맥락으로 show in vscode … code . 명령어 실행")] | 사람이 pane에서 본 브랜치의 작업 폴더를 바로 편집기로 열고 싶다. 세션 폴더는 mod가 시작에 이미 안다. 새 경로 계산 없이 Files의 열기 길을 다시 쓴다 |
| D123 | 교정 후보의 입력 정리 | D55와 D118을 고친다. **(1) adapter 없는 폴더**: `candidate.record`는 고른 adapter(`approved`든 `inferred`든)가 없는 cwd에서 아무것도 쓰지 않는다. 그래서 그 폴더의 `$BAKE_HOME/<key>/`도 만들지 않는다. **(2) 키워드 신호는 기본으로 끈다**: `prompt` 출처는 adapter `candidates.prompt_signals`가 `true`일 때만 쓴다. 끈 adapter에서는 `bake retro candidates`가 이미 쌓인 `prompt` 후보를 열린 목록과 개수에서 뺀다. triage 줄은 쓰지 않는다. D118 (4)대로 닫은 후보를 다시 여는 명령이 없어서, 줄을 쓰면 다시 켜도 되돌릴 수 없기 때문이다. 다시 켜면 그 후보가 그대로 보인다. **(3) 구조가 있는 출처 둘을 더한다**: `verify`는 `bake verify` 출력의 `verify: exit N`에서 N이 0이 아닌 Bash 호출이다(`PostToolUse`의 stdout이나 `PostToolUseFailure`의 error). `revert`는 성공한 `git revert` Bash 호출이다(`--abort`, `--quit`, `--continue`, `--skip`은 뺀다). key는 각각 `verify:<tool_use_id>`, `revert:<tool_use_id>`다. 메인 세션과 서브에이전트의 호출을 모두 센다. Bash마다 node를 띄우지 않도록 hooks.json이 셸에서 입력에 `bake verify`나 `git revert`가 있을 때만 hook을 부른다. gate(추천안과 다른 답, 친 글이 곧 사유), review, rework, interrupt 출처는 그대로 둔다. **(4) 남은 폴더 보이기**: `bake doctor`는 adapter가 없는 `$BAKE_HOME/<key>/` 가운데 `candidates.jsonl` 하나만 있는 폴더를 한 줄로 보인다. bake는 그 폴더를 지우지 않는다 [결정 2026-12-07: 사람(개선 목표 1번)] [확인: `test/hooks.spec.ts` D123, `test/candidate.spec.ts` D123, `test/doctor.spec.ts` D123] | 2026-12-07 점검에서 네 프로젝트의 후보는 4,297줄이었고, 사람이 분류한 92건 중 81건을 버렸다. 버린 후보의 대부분은 "말고", "don't" 같은 단어에 맞은 프롬프트였다. adapter 없는 폴더 여섯 곳(`empty`, `eval`, `origin`, `proj2`, `project`, `scratchpad`)에 `candidates.jsonl`만 생겼다 [확인 2026-12-07: `$HOME/.bake` 집계]. 단어 신호는 오탐이 많아 회고를 미루게 만든다. 검증 실패와 되돌림은 사람이 해석하지 않아도 무언가 틀렸다는 기계 신호다 |
| D124 | 지표 정의 바로잡기 | `bake metrics`의 정의를 고친다. **(1) 내 시간** `myTimeMinutes`: 사람이 답한 이벤트마다 그 대기 시간을 5분까지만 더한다. 이벤트는 답이 있는 gate(`gates.jsonl`의 `waited_ms`)와 사람이 답한 inbox 항목(만든 시각부터 답한 시각까지)이다. 5분은 질문 하나를 읽고 답하는 데 드는 시간의 상한이다. 그보다 긴 대기는 사람이 자리를 비운 시간으로 본다. 프롬프트 입력 시각은 지금 기록하는 파일이 없어서 세지 않는다. **(2) 단계별 교정률** `stageCorrectionRate`: 단계마다 "그 단계에 이른 세션 중 그 단계 교정이 있는 세션의 비율"이다. 분모는 `stage-log.jsonl`에서 그 단계를 지난 세션 수다. 분자는 `session_id`가 분모의 세션에 드는 그 단계 교정의 세션 수다. 그래서 값은 늘 0–1이다. 분모가 0이면 null이다. 세션을 모르는 교정은 `correctionsByStage` 건수에만 든다. **(3) 잴 수 없는 값은 null**: `taskTimeMinutes`와 `tokens`는 무인 실행 기록이 없으면 null이다. `firstVerifyPassRate`는 verify 줄이 있는 작업이 없으면 null이다. `stageCorrectionRate`의 null도 같다. `unmeasured`에 지표 이름별로 null인 이유를 한 문장씩 적는다. **(4) 결과 지표 둘**: `revertRate`는 기간 안 `revert` 후보(D123) 수를 병합된 작업 수로 나눈 값이고, 병합된 작업이 없으면 null이다. `recurrence`는 승격된 교정마다, 같은 `target`을 가진 교정이 그 교정보다 나중에 만들어진 건수의 합이다. 승격 시각은 기록에 없어서 승격된 교정이 만들어진 시각 뒤로 센다 [결정 2026-12-07: 사람(개선 목표 2번)] [확인: `test/gate-retro-metrics.spec.ts` D124] | 2026-12-07 sgp-981-app의 `myTimeMinutes`는 31,404분이었다. 30일(43,200분)의 73%로, 사람이 쓴 시간이 아니라 질문과 inbox 항목이 열려 있던 시간 전체였다. `stageCorrectionRate`는 분모가 되는 agent가 없는 단계에서 건수를 그대로 내어 `correctionsByStage`와 같았다. `taskTimeMinutes`, `tokens`는 무인 실행이 없어 0이었는데 0은 "쓰지 않았다"로 읽힌다 [확인 2026-12-07: `bin/bake metrics --project sgp-981-app`]. 지표가 틀리면 `bake improve`가 근거로 쓸 값이 없다 |
| D125 | 테스트 정직성 | **(1) 구현 지시**: `bake-implementer`와 `/bake`의 구현 단계는 "기존 테스트가 spec이나 요청과 어긋나 보이면 테스트를 고치지 말고 멈추고 보고한다"를 따른다. **(2) 약해진 assertion 찾기**: `bake assertions [--base <ref>]`는 base(adapter `git.base`, 없으면 기본 브랜치)부터 HEAD까지의 diff에서, 이미 있던 테스트 파일의 지워지거나 바뀐 assertion 줄을 `<path>:<line>: <줄>`로 한 줄씩 찍는다. 없으면 `assertions: none`을 찍는다. 이 명령은 아무것도 쓰지 않는다. 테스트 파일은 경로에 `test`, `tests`, `spec`, `__tests__` 폴더가 있거나 이름이 `_test.`, `.test.`, `.spec.`, `Test.`, `Tests.`, `_spec.`을 담은 파일이다. 새로 만든 파일은 보지 않는다. assertion 줄은 `assert`, `expect(`, `XCTAssert`, `assertThat`, `should`, `verify(`, `toBe`, `toEqual`, `toThrow`, `t.is`, `t.deepEqual`, `require.` 같은 검사 호출을 담은 줄이다. 줄 번호는 base 쪽 번호다. **(3) 보이는 곳**: `bake-reviewer`는 테스트 정직성을 볼 때 이 명령을 돌리고, spec이나 요청이 그 변경을 요구하지 않는 줄은 `막음`으로 낸다. `bake handoff`가 만드는 `pr-ready` inbox 항목은 `details.assertions`에 그 줄들을 담고, PR 본문에 개수를 한 줄로 적는다. handoff를 멈추지는 않는다. 판단은 reviewer와 사람이 한다 [결정 2026-12-07: 사람(개선 목표 3번)] [확인: `test/testguard.spec.ts` D125] | `agents/bake-implementer.md`에는 테스트를 맞추려고 테스트를 고치지 말라는 지시가 없었다. 공개 연구(ImpossibleBench, arXiv 2510.20270, 2025-10)에서 에이전트는 spec과 어긋난 테스트를 assertion을 고쳐 통과했고, "테스트가 틀려 보이면 멈춰라" 한 줄로 그 비율이 크게 줄었다 [외부: arXiv 2510.20270]. 같은 모델이 쓴 테스트와 구현을 같은 모델 reviewer가 볼 때, 지워진 assertion 목록은 판단 없이 기계로 뽑을 수 있는 근거다 |
| D126 | inbox에는 결정만 | D99, D103, D106을 고친다. **(1) 끝난 PR은 묻지 않는다**: `tick`은 대화형 작업의 마지막 줄이 3일보다 오래되면, `pushed`나 `pr` 줄이 없어도 그 작업 브랜치의 PR 상태를 gh에 묻는다. PR이 병합되었으면 지금처럼 보관한다. 닫혔으면 3일 멈춘 대화형 작업도 묻지 않고 보관한다. 아직 움직이는 작업은 D57대로 auto 작업만 닫힌 PR로 보관한다. 그래서 `idle-task` 질문은 PR이 열려 있거나 PR이 없는 작업에만 남는다. 보관할 때 그 작업의 열린 항목도 함께 옮긴다(지금 동작). **(2) 브랜치마다 push 확인 하나**: 바꾸지 않는다. D103에서 `failed`가 아닌 상태 알림의 원인은 종류 자체라서, `push-gate`는 이미 같은 브랜치의 더 새 항목이 생기면 닫힌다. 이 동작을 테스트로 고정한다. **(3) 리뷰 기록은 verify 직후에 본다**: `bake verify`는 통과했을 때 HEAD의 `bake-reviewer` Ready 기록이 있는지 한 줄로 알린다. 없으면 `review: no bake-reviewer Ready record for <sha>: dispatch bake-reviewer on this commit before the handoff`를 찍는다. `/bake`는 이 줄을 보면 handoff 전에 reviewer를 부른다 [결정 2026-12-07: 사람(개선 목표 4번)] [확인: `test/inboxclose.spec.ts` D126, `test/tick-interactive.spec.ts` D126, `test/testguard.spec.ts` D126] | 2026-12-07 열린 inbox 항목 26개가 모두 `idle-task`였다. 프로젝트 스킬 실행은 `pushed`, `pr` 줄을 남기지 않아 `tick`이 PR을 묻지 않았고, 그래서 병합된 작업도 "끝났나요?"로 물었다. push 확인은 같은 브랜치에 두세 번씩 만들어졌지만(`feat/jh/ci-qa` 3개 등) 열린 것은 0개였다. 점검의 19건은 닫힌 항목까지 센 수였다. handoff 실패 18건 중 7건이 "no bake-reviewer Ready record"였다 [확인 2026-12-07: `bake inbox --all`, 점검 보고] |
| D127 | 돈이 드는 명령 표시 | registry의 명령은 `spends`(선택)로 claude를 띄워 비용이 드는지 적는다. `what`은 무엇을 돌리는지 한 문장, `when`은 그 호출이 비용을 쓰는지 가르는 함수, `ask`는 확인 플래그가 필요한지다. **표시**: `bake help`는 머리에 "`[$]`는 claude를 돌려 비용이 드는 명령"이라는 줄을 두고, `spends`가 있는 명령의 첫 사용법 줄 끝에 `[$]`를 붙인다. 사용법 오류가 찍는 사용법도 같다(D16). **확인**: `ask`가 참이고 `when`이 참인 호출은 `--spend` 없이는 아무것도 돌리지 않고, `bake: <명령> costs money: <what>. Run it again with --spend.`를 찍고 4로 끝난다. 판단은 `bin/bake.ts`가 registry 값만 보고 하므로 명령 이름을 적지 않는다(D117). 확인이 필요한 명령: `bake eval`(회귀·holdout 사례에 `claude plugin eval`), `bake improve propose`(`--from-file` 없이 improver를 `claude -p`로 한 번), `bake improve evaluate`(기준선과 후보에 `claude plugin eval`). 표시만 하는 명령: `bake tick`, `bake run-task`, `bake retry`. 이 셋은 무인 실행을 띄우고 launchd가 부르므로 플래그로 막지 않는다. 비용은 `limits.*`가 묶는다(D28) [결정 2026-12-07: 사람(개선 목표 5번)] [확인: `test/commands.spec.ts` D127] | 2026-12-07 점검에서 서브에이전트가 `bin/bake help`만 보고 `bake eval`을 읽기 명령으로 알고 돌려 $0.24를 썼다. help와 사용법에는 비용을 알릴 표시가 없었다 [확인 2026-12-07: 점검 보고] |
| D128 | pane은 할 일 하나를 먼저 말한다 | spec `2026-12-07-pane-one-thing`의 D1–D11을 따른다. **(1) 할 일 카드**: 머리 두 줄(D121) 바로 아래 첫 줄은 할 일 한 문장이다. 사람 차례는 노란 `⏸ Your turn: <할 일>`(단계별 할 일: interview `Answer the questions in the chat`, spec-review `Approve the spec in the chat`, slice `Approve the task breakdown in the chat`, plan `Check the plan in the chat`, handoff `Review and merge the pull request`, 그 밖 `Answer the question in the chat`, 멈춤 `<단계> stopped`, 다른 세션이 잡은 작업 `Answer in the session that holds this task`), agent 차례는 색 없는 굵은 `● <누가> is <하는 일>`(누가는 actor에서 플러그인 접두어와 `bake-`를 뗀 이름, 없으면 `Bake`), 시작 전은 `○ Start with /<skill> <task>`다. 아래 줄은 이유 한 줄(사람 차례), 재작업 `Again after <단계> (n of m).`, 경로 변경 `The route changed from <경로>.`이다. **(2) 사람 할 일의 순서**: 채팅 질문, spec 결정, inbox 순으로 1순위만 펼친다. **(3) 색**: 노란색은 사람 차례에만 쓴다(카드 첫 줄, `⏸` 단계 줄, 사람 결정 inbox 항목). **(4) 맥락 한 줄**: `Spec:`·`Task:`·진행 줄을 `<작업 제목> · step n of m · <꼬리>` 한 줄로 합치고 세션 id는 쓰지 않는다. **(5) 쉬운 말**: 묶음 이름 `Understand`, 경로 밖 `Skipped for this change: …`, 다시 하는 단계 `2nd pass`, 다음 단계 `Then: <단계> · you approve it`, 경로 전 `Can go: Direct, Design first or Research first`. 기본 경로 라벨은 `Design first`, `Research first`다. **(6) 단계 목록**: 접힌 묶음 아래 이름 줄을 그리지 않고, 건너뛴 단계는 남은 단계 모양(`○`)에 `skipped`다. **(7) 줄 수**: 48칸 터미널에서 머리부터 inbox 줄까지 8줄(`HEAD_LINES`) 이하다. 할 일 문장만 줄바꿈하고 나머지는 한 줄로 자른다. 자리가 모자라면 `+ N more` 줄, `Then` 줄, 검사 줄, 카드의 둘째 줄 순으로 뺀다. 접힌 inbox 줄은 카드 둘째 줄(추천안)보다 오래 남는다. SVG는 자르지 않고 줄바꿈한다. **(8) inbox**: 자기 세션 보기는 이벤트 때 이 프로젝트의 `inbox/`와 `answers/` 폴더를 읽는다. 폴더 mtime이 바뀐 때만 목록을 다시 읽는다(`mod/io.ts` InboxFiles). 답하지 않은 blocking 항목이 있으면 맥락 줄 아래에 `Waiting for you · N`, 노란 `▸ <첫 항목 제목>` 버튼, `+ N more on the floor (/bake-floor)`를 그린다. 카드가 사람 차례면 `Waiting for you · N in the inbox` 한 줄로 접는다. 누르면 floor와 같은 펼침이 열리고, 답은 floor의 `bake answer`와 휴대폰 Mac 확인(D109, D110)을 그대로 따른다. 답한 뒤에는 floor 대신 자기 세션 보기를 다시 읽는다. inbox가 보이면 멈춤 카드의 `The inbox item has the details.` 줄은 뺀다. Desktop은 그림에 버튼이 없으므로 그림을 맥락 줄 아래에서 둘로 나누고(`renderSvgSplit`), 그 사이에 spec 버튼과 inbox를 터미널과 같은 순서로 둔다. **(9) Files 버튼**: 원격 칩의 동작 버튼은 hover 없이 늘 그리고, 칩이 좁으면 이름 아래 줄로 내려간다(`flexWrap`). 버튼 이름은 누르면 일어나는 일이다. HTML 파일의 `Open`과 웹 페이지 Link는 `Open in browser`, 파일과 폴더를 Finder에서 보이는 동작은 둘 다 `Show in Finder`(옛 `Reveal`), 복사는 `Copy path`(브랜치 `Copy branch`, 링크 `Copy link`)다. 터미널도 같은 말을 `[…]`로 쓴다. **(10) 그림의 글자와 모양**(`lib/draw/svg.ts`): 글꼴은 시스템 UI 글꼴(`-apple-system`, `SF Pro Text`, `Segoe UI`), 브랜치는 고정폭 글꼴의 둥근 칩이다. 글자 크기는 제목 14, 카드 첫 줄 15, 카드 본문과 단계 13.5, 보조 글 12.5, `you` 표 11(px)이다. 글자는 모두 테마 글자색(`currentColor`)이고, 보조 글은 그 색의 불투명도 0.66 이상(흰 바탕에서 약 4.5:1)이다. 색은 모양에만 칠한다: 끝난 단계 초록 체크, 지금 단계 파란 고리, 사람 차례 주황 원의 일시정지 표시, 남은 단계 회색 고리. 카드는 둥근 모서리 12의 옅은 면이다. 사람 차례는 주황(`#d97706`), agent 차례는 파랑, 시작 전은 회색이고, 카드 첫 줄 앞에 같은 색의 표시가 있다(글자 `⏸`는 그림에서 빼고 터미널에만 쓴다). 줄바꿈과 자르기는 글자마다 폭을 어림해서 정한다(한글·한자 1em, 대문자 0.62em, 소문자 0.52em, 좁은 글자 0.3em). 그래서 한글 결정 제목도 카드 안에서 줄을 바꾼다. 맥락 줄도 자르지 않고 줄바꿈한다. Desktop의 inbox 항목은 노란 글자 대신 제목을 쓴 보통 Button이고(밝은 테마에서 노란 글자는 읽기 어렵다), 머리 줄은 굵게, `+ N more` 줄은 흐리게 그린다. floor 그림(`renderFloorSvg`)도 같은 글꼴, 크기, 대비를 쓰고 색은 줄 앞 표시에만 칠한다. 나머지(HTML spec 사실, 그림)는 같은 spec의 D7, D10, D11이 정한다 [결정 2026-12-07: 사람(spec gate O1–O4 추천안: 머리 두 줄 유지, 8줄, 채팅·spec·inbox 순, 노랑은 사람 차례만)] [확인: `test/pane.spec.ts` D128 A1–A4·D8·I1, `test/draw.spec.ts` 발견8(한글 줄바꿈), `test/specfacts.spec.ts` A5, `mod/tests/task.test.ts` D128 A6·I3, `mod/tests/pane.test.ts` D128 D7·A7, `test/view.spec.ts` D128 D9] | 사람이 pane을 3초 보고 자기 차례인지와 할 일을 알아야 한다. 옛 pane은 할 일이 여섯째 줄에 나왔고 내부 용어(`Route not announced`, `round 2`, 세션 id)를 그대로 보였다 [외부: Toss 제품 원칙 One Thing, Easy to Answer, Weed cutting, Easy to speak] |
| D129 | gate 답을 종류로 나눠 잰다 | D29의 "추천안을 그대로 고른 비율"을 고친다. gate 기록의 답을 일곱 종류로 나눈다(`answerClass`, 기록 파일은 바꾸지 않고 셀 때 답 글에서 정한다). `picked`는 추천안, `other`는 다른 선택지, `edited`는 추천안을 받아들이며 고친 글(`추천안으로 하되`, `제안대로 … 다만`, `as recommended, but`), `own`은 사람이 쓴 다른 답, `clarify`는 되묻거나 확인을 시킨 글(물음표, `무슨`, `모르겠`, `뭐야`, `설명해`, `확인해`, `what`, `unclear`), `message`는 답 대신 메시지를 보낸 경우(`[User did not answer`로 시작), `none`은 답이 없는 경우다. `bake gates stats`는 종류별로 일곱 수와 두 비율을 낸다. **합의율** `agreement`는 picked ÷ (picked + other + edited + own)이고 분모가 0이면 null이다. 사람이 답한 결정 가운데 추천안이 맞은 비율이다. **질문 실패율** `questionFailure`는 (clarify + message) ÷ 전체다. 사람이 질문에 답하지 못한 비율이다. `rate`(picked ÷ 전체)는 그대로 둔다. `bake metrics`는 `specGate`로 spec-review의 두 비율과 수를 낸다 [결정 2026-12-08: 사람(발견6, 전제3 개선 지시)] [확인: `test/gates-quality.spec.ts` D129] | 2026-12-08 sgp-981-app의 spec-review gate 125개 중 추천안은 47개(38%)였다. 그런데 27개는 답 대신 메시지였고 14개는 되물음이었다. 답이 나온 84개 중 추천안은 47개(56%)였다 [확인 2026-12-08: `gates.jsonl` 분류]. 한 비율로는 "초안이 틀렸다"와 "질문이 실패했다"를 가를 수 없다 |
| D130 | gate 질문 검사 | `bake gates check <kind> --text "<question>"`은 자동 승인 판단과 함께 질문 글을 검사해 `lint: <이유>` 줄을 찍는다. 종료 코드는 바꾸지 않는다. 이유는 셋이다. **(1) 묶음**: 결정 여럿을 한 번에 승인하게 묻는다(`모두`, `전부`, `나머지`와 추천·권장·제안이 같은 문장에 있거나, `O1–O5`처럼 결정 범위를 묻는다, `all … recommend`). **(2) 길이**: 400자를 넘는다. **(3) 뜻 없는 코드**: `O3`, `D12`, `A5`, `결정2` 같은 코드 뒤에 괄호나 콜론으로 뜻을 적지 않았다. `/bake`는 lint 줄이 나오면 질문을 고쳐 다시 검사한 뒤 묻는다. 결정마다 질문 하나를 쓰고, 여러 결정을 "모두 추천안대로"로 묻지 않는다. `bake gates stats`는 종류마다 `lint`로 이유별 질문 수와 그 질문의 질문 실패율을 낸다. 그래서 묶음 질문이 실제로 더 자주 실패하는지 기록으로 본다 [결정 2026-12-08: 사람(발견6)] [확인: `test/gates-quality.spec.ts` D130] | 묶음 승인 질문 16개 중 추천안 그대로는 4개였고 나머지는 항목별 메시지와 되물음이었다 [확인 2026-12-08: `gates.jsonl`] |
| D131 | 해 보고 쓰는 경로 | 경로 `spike-first`(표시 `Try first`)를 더한다. **고르는 기준**: 맞는 설계가 여럿이거나, 코드나 라이브러리가 어떻게 동작할지 몰라 설계가 갈리는데, 해 보면 답이 나오는 변경이다. design-first는 새 경계나 모듈 사이·공개 계약을 코드보다 먼저 사람과 맞춰야 할 때, 또는 사람이 spec을 원할 때만 고른다. **흐름**: `bake stage research`로 시험 구현(spike)을 한다. 질문은 세 개 이하이고, 각 질문에 답하는 가장 작은 코드를 짜서 돌려 본다. 기록 자리와 시험 코드 처리는 D136이 정한다. 그 다음 해 보고도 남은 결정이 없으면 경로를 그대로 두고 plan gate로 간다. plan gate는 이 경로에서 늘 묻고, 시험으로 확인한 것과 짧은 spec 경로를 보인다. 남은 결정이 있으면 같은 짧은 spec에 O 블록을 더해 spec gate를 묻는다(D136). 기본 그래프에서 research 단계는 `research-first`와 `spike-first`에 나온다 [결정 2026-12-08: 사람(전제3: 짧게 해 본 뒤 결정이 남을 때만 spec)] [확인: `test/stage.spec.ts` D131, `test/pane.spec.ts` D131, `test/questions.spec.ts` D131·D130·D132] | spec 추천안이 셋 중 둘 꼴로 사람 판단과 어긋났다(D129 전). 확인하지 않은 사실로 추천한 경우가 여럿이었다("확인해볼래?", "피그마에서 직접 확인"). spec부터 쓰면 해 보면 알 일을 문서로 추측한다 [외부: spec-kit, Kiro의 폭포수 비판] |
| D132 | 지난 답을 spec 초안에 쓴다 | `bake gates history [--kind k] [--limit n]`(기본 spec-review·interview, 20개)는 사람이 추천안과 다르게 답한 gate(`other`, `edited`, `own`, D129)를 새것부터 한 줄씩 찍는다: `<날짜> <kind> Q: <질문 앞 120자> → A: <답 앞 200자>`. 비밀값은 가린다. 아무것도 쓰지 않는다. `/bake`는 brief를 쓰기 전에 이 명령을 돌리고, 사람이 되풀이해 고른 방향(범위를 넓힘, 이전 구현을 참고, 더 풍부한 화면)을 brief의 `지난 답` 절에 사람의 말로 적는다. specifier는 추천안을 고를 때 그 절을 따르고, 따랐으면 선택지에 그렇게 적는다. specifier는 코드, 이전 구현, 디자인 파일로 답이 나오는 질문을 O 블록으로 쓰지 않는다. 확인해서 X 블록과 참조로 적는다. O 블록의 선택지마다 무엇을 확인했는지 한 줄 적는다 [결정 2026-12-08: 사람(발견6, 전제1)] [확인: `test/gates-quality.spec.ts` D132] | 교정은 드물지만 gate 답은 많다. sgp-981-app에서 사람이 추천안과 다르게 답한 spec·interview gate는 60개가 넘었고, 그중 여럿이 같은 방향(범위를 넓힘, 2.0이나 archive 화면 참고)이었다 [확인 2026-12-08: `gates.jsonl`]. 이 답을 버리면 같은 추천이 다시 어긋난다 |
| D133 | 자동 승인의 하한 | D29를 고친다. **(1) 제안 기준**: 자동 승인 제안은 `agreement`(D129)로 판단한다. 추천안을 5초 안에 고른 답은 읽지 않고 고른 것으로 보고 분자에서 뺀다(`waited_ms`가 0이면 잰 값이 없으므로 센다). `questionFailure`가 0.2를 넘는 종류는 제안하지 않는다. **(2) 감사 표본**: 자동 승인된 종류를 검사할 때마다 `bake gates check`는 `gate-checks.jsonl`에 한 줄(`at`, `kind`, `result`)을 덧붙인다(쓰는 쪽은 이 명령 하나). 켠 뒤 그 종류의 검사 가운데 다섯 번째마다 `auto` 대신 `ask`를 찍고 `audit: 1 in 5` 줄을 더한다. 자동 승인된 gate는 묻지 않아 `gates.jsonl`에 남지 않으므로 이 파일로 센다. **(3) 되돌리기**: 켠 뒤 그 종류로 기록된 gate 답(감사로 물은 답)이 5개 이상이고 그 합의율이 0.9 밑이면 `bake gates propose`가 되돌리기를 제안한다. 빠져나간 결함이 늘 때의 되돌리기(D29)는 그대로다 [결정 2026-12-08: 사람(전제5)] [확인: `test/gates-quality.spec.ts` D133] | 높은 채택률이 도장 찍기에서 나올 수 있다. 자동 승인을 켜면 사람의 답이 더 쌓이지 않아 잘못 켠 것을 알 길이 없다 |
| D134 | 프롬프트 층 예산 | 내 층의 프롬프트 파일(`skills/*/SKILL.md`, `agents/*.md`)은 실행마다 맥락에 실린다. 합계 예산을 64KB(65,536바이트)로 둔다. `bake retro prepare`의 packet은 `prompt_layer`(파일별 바이트, 합계, 예산, `over`)를 담는다. `over`가 참이면 내 층의 `prompt`·`rule` 단 제안은 `deletes`에 지우는 규칙을 하나 이상 적어야 하고, 없으면 `bake retro validate`가 "prompt layer is over its budget"으로 거절한다. check 단(lint, hook, CI)은 맥락을 먹지 않으므로 이 제한이 없다 [결정 2026-12-08: 사람(전제2)] [확인: `test/retro.spec.ts` D134] | 규칙과 프롬프트 층은 쌓이기만 했다. LLM이 쓴 AGENTS.md는 성공률을 낮췄고, 사람이 쓴 파일도 성공률을 약 4% 올리는 데 비용은 20% 넘게 늘렸다 [외부: ETH 2026-02]. 2026-12-08 합계는 61,323바이트였다 [확인: `wc -c skills/*/SKILL.md agents/*.md`] |
| D135 | 장치 장부 | bake가 모델의 약점을 메우려고 넣은 장치마다 §4.10 표 한 줄에 메우는 약점과 뺄 때 볼 신호를 적는다. 새 장치(단계 규칙, 프롬프트 지시, 검사, gate)를 더하는 결정은 이 표에 줄을 더한다. `/bake-retro`의 packet 규칙은 "신호가 뺄 쪽을 가리키는 장치는 지우자고 제안한다"를 담는다 [결정 2026-12-08: 사람(전제7)] [확인: `test/questions.spec.ts` D135] | 모델이 좋아지면 단계 추정, 위임 기준 같은 보정은 강한 모델을 묶는 제약이 된다. 무엇을 메우는지 적지 않으면 뺄지 판단할 기준이 없다 |
| D136 | 시험 결과는 짧은 spec과 미니맵 | D131을 고친다. 시장 사례(Spec Kit의 같은 폴더 `research.md`, Kiro Quick Spec의 같은 세 파일, OpenSpec의 변경 폴더와 archive, 버리는 시제품의 "판정만 남김")를 따라 시험 결과도 spec과 같은 형식, 같은 자리에 둔다. **(1) 짧은 spec**: `bake spec new`와 `bake spec skeleton`이 만든 그 변경의 spec 파일에 쓴다. 따로 `spike.md`를 두지 않는다. §1 Problem에 시험마다 `X` 블록(돌린 명령과 결과, 코드는 옮기지 않는다, D32), §4 Design에 미니맵 `M` 블록, §5 Decisions에 시험이 정한 `D` 블록(`by: 시험 (X<n>)`, `basis`에 그 X), §8에 `A` 블록을 쓰고 나머지 절은 비운다. 결정이 남으면 같은 파일 §9에 `O` 블록만 더하고 spec gate를 묻는다. 경로를 design-first로 바꾸지 않고 새 파일도 만들지 않는다. 남은 결정이 없으면 plan gate가 이 spec 경로를 보인다. **(2) 시험 코드**: 작업 트리가 깨끗할 때만 시험을 시작한다. 돌린 명령과 결과를 적어 둔 뒤 `bake spike drop`(D138)으로 지우고, 그 다음에 `bake spec new`로 짧은 spec을 만든다. project 모드(`specs_dir`, `layout`)에서는 spec 폴더도 git이 추적하지 않는 파일이라, 먼저 만들면 `git clean`이 함께 지운다. branch와 ref를 남기지 않는다. **(3) 미니맵**: `M` 블록 하나가 관계 하나다. 제목은 개념 두 개와 동사로 된 한 문장, 필드는 `from`, `rel`, `to`, `at`이다. `from`·`to`는 개념 이름(파일 경로 아님), `rel`은 lowerCamel 동사구, `at`은 코드 자리다. 구현을 commit하기 전(리뷰 전)에 `at`을 구현한 코드 자리로 고친다. handoff에서 고치면 근거 줄만 바꾼 commit이 아니어서 그 commit에 검증과 리뷰 기록이 없고 `bake handoff`가 멈춘다. `bake spec check`는 `rel` 꼴, `from`·`to`가 경로가 아님, `at` 꼴, `by: 시험`의 X가 `basis`에 있음을 본다. 경로로 보는 값은 공백 없이 `/`가 든 값 중 확장자로 끝나거나 `/`로 끝나는 것과, 소문자로 시작하는 코드 파일 이름(`order.ts`)뿐이다. `Node.js`, `CI/CD`, `입력/출력` 같은 개념 이름은 통과한다. `at`의 각 항목은 `/`나 `.`가 든 경로, 또는 확장자 없는 빌드 파일 이름(`Makefile`, `Dockerfile`, `BUILD`)이고, `.`로 끝나는 글(`e.g.`)은 받지 않는다. [결정 2026-12-08: 사람("spike 결과물은 spec과 같이 통일된 포맷", "구현물에 대한 미니맵… 온톨로지를 추출하는데 도움")] [확인: `test/specblocks.spec.ts` D136, `test/questions.spec.ts` D136] [리뷰 2026-12-08: bake-reviewer가 지우기 순서와 `at` 시점을 지적해 고침] | 시험 결과를 따로 두면 spec과 다른 파일을 따로 관리해야 한다. 버릴 branch는 사람이 지울 때까지 쌓인다. 온톨로지 추출(`onto`)은 파일 경로를 개념에서 버리고 원문 문장이 직접 말한 관계만 `stated`로 판정하므로, 개념 문장과 구조화 필드를 함께 둔 관계가 추출을 돕는다 [확인: `vault-graph/packages/ontology-extraction/README.md`] |
| D137 | 시험을 끝내는 기준 | D131·D136에 더한다. **(1) 검수**: 시간 상한은 두지 않는다. 질문 하나의 시험이 끝날 때마다 판정 한 줄을 보인다. 꼴은 `시험 <n>/<N>: <질문> → 답: <결과>. 계속`이다. **(2) 전환**: 아래 기준 중 하나라도 걸리면 agent가 사람에게 묻지 않고 `bake route design-first`로 바꾼다. ① 답하려면 공개 계약, 모듈 경계, 보안, 기존 의존성 중 하나를 바꿔야 한다. 새 외부 라이브러리나 기술을 골라야 하면 design-first가 아니라 `bake route research-first`로 바꾼다(triage의 research-first 기준과 같다). ② 가장 작은 시험 코드가 모듈 하나를 넘는다. ③ 같은 질문을 두 번 시도해도 답이 나오지 않는다. **(3) 전환 순서**: 시험 코드를 먼저 지우고(D136 (2)와 같은 명령), 걸린 기준과 알아낸 것을 한 줄로 알린 뒤, 알아낸 것을 brief에 `[확인]`으로 적고 design-first 1단계부터 간다. brief의 `[확인]` 항목마다 돌린 명령과 그 결과를 같이 적는다. specifier는 그 항목마다 §1에 `X` 블록(source: 그 명령과 결과)을 쓰고, 그 X를 근거로 결정을 쓴다. **(4) 전환 이유가 아닌 것**: 모양, 느낌, 문구처럼 사람이 고를 것은 시험을 멈추지 않는다. 짧은 spec의 `O` 블록으로 남겨 spec gate에서 묻는다(D136). **(5) 구현 중의 공백**: plan이나 implement에서 설계 공백이 보이면 spike-first로 가지 않고 design-first(외부 선택이면 research-first)로 간다. 시험 코드 삭제가 이미 쓴 구현까지 지우기 때문이다. [결정 2026-12-08: 사람(builder 세션에서 정한 Try first 종료 규칙을 bake에도 넣으라)] [확인: `test/questions.spec.ts` D137] | 시험이 길어지면 처음 질문보다 큰 문제를 풀고 있다는 뜻이다. 시간 상한은 작업 크기마다 맞는 값이 달라 정하기 어렵고, 질문 단위로 멈추면 사람이 진행을 한 줄씩 볼 수 있다. 계약이나 경계를 바꾸는 답은 코드보다 먼저 사람과 맞춰야 한다(D131의 design-first 기준) [외부: Matt Pocock `/prototype`의 질문 하나와 판정만 남기기, hermes-agent spike skill의 길어지면 멈추고 알리기, Shape Up의 circuit breaker] |
| D138 | 시험 시작과 삭제 명령 | D136 (2)를 코드로 지킨다. `bake spike start`는 현재 저장소의 작업 트리가 깨끗한지 보고, 깨끗하지 않으면 바뀐 경로를 다섯 개까지 보이고 exit 1로 멈춘다. 이때 사람의 작업을 대신 commit하지 않는다. commit이 하나도 없는 저장소에서도 멈춘다. 깨끗하면 `spike: from <sha>`(HEAD의 전체 sha)를 찍는다. `bake spike drop <sha>`는 sha만 받고(40자, SHA-256 저장소는 64자)(`HEAD`나 branch 이름은 받지 않는다), HEAD가 그 sha와 같을 때만 저장소 루트에서 추적 파일을 HEAD로 되돌리고(staged 포함) 추적하지 않는 파일과 폴더를 지운다. 시험이 만든 중첩 git 저장소도 지운다(`git clean -ffd`, 시작 때 트리가 깨끗했으므로 시험의 것이다). ignored 파일은 남긴다. 지운 경로를 찍고, 이름을 바꾼 파일은 옛 경로와 새 경로를 둘 다 찍는다. 지운 뒤에도 남은 경로가 있으면 그 경로를 보이고 exit 1로 끝난다. HEAD가 다르면(시험 중에 commit했으면) 아무것도 지우지 않고 exit 1로 멈춘다. 상태 파일은 두지 않는다. 두 명령은 무인 실행에서도 쓸 수 있다. 시험 경로에서 작업 트리가 깨끗하지 않으면 `/bake`는 사람에게 정리를 맡기고 경로를 design-first로 바꾼다. 같은 리뷰에서 나온 `check` 필드 규칙(§4.4.2, 셸 명령 금지)도 `bake spec check`가 검사한다 [결정 2026-12-08: 사람(남은 리뷰 지적까지 모두 고치라), 리뷰 발견3] [확인: `test/spike.spec.ts` D138] | 지시문만으로는 깨끗한 트리를 지키지 못한다. 트리가 더러운 채로 `git clean -fd`가 돌면 사람의 추적하지 않는 파일이 지워진다. "먼저 commit하라"는 지시는 사람의 관련 없는 작업을 기능 branch에 섞는다. 하위 폴더에서 돌면 시험 코드 일부가 남는다 |
| D139 | 스펙을 vg의 Intent layer로 넘기기 | bake는 스펙 블록을 JSON으로 내보내고, vg는 그 JSON만 읽는다. vg는 bake 폴더와 스펙 원문을 읽지 않고, bake는 `.vg` 파일을 직접 읽거나 쓰지 않는다. 두 도구는 JSON과 명령 출력으로만 만난다. **(1) export**: 순수 함수 `exportSpec`(`lib/specexport.ts`)이 파싱한 스펙을 SpecExport JSON(`format`, `spec`, `file`, `blocks`)으로 바꾼다. 블록마다 `id`, `kind`, `title`, `file`, `line`, `hash`, `fields`, `text`를 낸다. 스펙 파일의 블록을 파일 순서로 낸 뒤 research 파일의 블록을 낸다. 블록의 `file`은 그 블록이 든 파일이고 `line`은 그 파일의 줄이다. 결정의 `basis`가 research 파일의 사실(X)을 가리키므로 이 블록을 빼면 근거 연결이 끊긴다. `fields`는 읽은 순서대로 이름과 값을 내고 HTML 표기는 글자로 되돌린다. `hash`는 색인과 같은 `blockHash`다. `text`는 제목 줄과 필드 줄을 뺀 본문을 `htmlToText`로 바꾼 글이다. 맨 위 `file`과 블록의 `file`은 저장소 루트 기준 경로다. 시각 칸은 없다. 지금 `format`은 1이고, 계약을 바꾸면 번호를 올린다. `bake spec export <spec-id>`는 이 JSON을 표준 출력에 찍는다. **(2) intent 명령**: `bake spec intent <spec-id> check|import`는 같은 JSON을 `run`의 표준 입력으로 저장소 루트에서 `vg intent check -`나 `vg intent import -`에 넘기고, vg가 찍은 줄을 그대로 보인다. 두 명령은 `lib/node/commands/spec.ts`에 둔다. 스펙 게이트 요약에는 `bake spec intent <spec-id> check`가 찍은 줄을 한 구절로 더한다. 보고 줄이 있어도 게이트는 막히지 않는다. **(3) 승인 뒤 import**: `bake spec mark <spec-id> approved`는 `status.jsonl`에 상태 줄을 먼저 쓰고, 그 다음 (2)와 같은 함수로 import를 부른다. 승인 hook과 사람이 직접 돌리는 길이 모두 이 명령을 지나므로 두 길 모두 Intent layer를 쓴다. 다른 상태(`implemented` 등)에는 vg를 부르지 않는다. **(4) 건너뛰기**: `run`이 127을 내면 `vg not found: Intent layer skipped`, 124면 `vg timed out: Intent layer skipped`를 찍는다. vg가 다른 0 아닌 코드로 끝나면 vg 출력의 첫 줄 뒤에 `(Intent layer skipped)`를 붙여 찍는다. 어느 경우든 `bake spec intent`는 0으로 끝나고 mark의 종료 코드도 바뀌지 않는다. 1은 사용법 오류와 스펙을 찾지 못했을 때뿐이다. **(5) 저장소 밖 스펙**: 스펙 파일이 저장소 밖(사용자 폴더 layout)에 있으면 intent 명령과 mark의 import는 vg를 부르지 않고 `spec outside the repository: Intent layer skipped`를 찍고 0으로 끝난다. `bake spec export`는 `file`을 저장소 기준으로 만들 수 없으므로 이유를 찍고 1로 끝난다. **(6) 설정 없음**: adapter에 칸을 더하지 않는다. vg가 PATH에 있으면 언제나 부른다. vg를 쓰지 않는 프로젝트에서는 vg가 `vg init`을 하라는 줄로 1을 내고, bake는 (4)대로 그 줄을 한 번 보이고 넘어간다 [결정 2026-12-09: 사람(vault-graph 스펙 게이트: 두 저장소를 같이 바꾼다, 저장소 밖 스펙은 건너뛴다, 설정 없이 부른다)] [가정: export 직렬화 규칙, 명령 자리, 건너뛰기 문구, mark 순서] 테스트: `test/specexport.spec.ts`, `test/spec-intent.spec.ts` | 승인한 설계를 vg 기억에 넣어 팀이 함께 보게 하려 한다. 스펙 형식은 bake가 바꾸므로 vg가 HTML이나 마크다운을 직접 읽으면 bake 형식이 바뀔 때마다 vg가 깨진다. 지금 bake에는 블록을 JSON으로 내보내는 명령이 없다 [확인 2026-12-09: `lib/node/commands/spec.ts` 하위 명령 목록 @953eb2a]. 승인은 hook이 `bake spec mark`를 60초 안에 돌려 기록한다 [확인: `lib/node/approvals.ts` @953eb2a]. 저장소 밖 스펙 경로를 commit되는 intent 파일에 쓰면 팀원은 원문을 열 수 없고 홈 경로가 저장소에 남는다. vg가 없어도 bake는 그대로 돌아야 한다 |
| D140 | 두 저장소를 함께 바꿀 때의 확인 | D139는 vault-graph 저장소와 bake 저장소를 같이 바꾼다. vg 쪽은 계약, `vg intent` 두 명령, 파일 쓰기, 보고를 만들고, bake 쪽은 export, 스펙 게이트의 `vg intent check` 호출, 승인 뒤 `vg intent import` 호출을 만든다. bake 쪽은 이 결정 행과 테스트(`test/specexport.spec.ts`, `test/spec-intent.spec.ts`)를 먼저 쓴다. 테스트는 vg를 PATH에 둔 가짜 vg 스크립트로 흉내 낸다. vg 저장소의 `cargo xtask ci`는 bake를 돌리지 않으므로 bake 쪽은 이 저장소의 `npm run check`로 따로 확인한다 [결정 2026-12-09: 사람(vault-graph 스펙 게이트)] | 개선 단계 규칙대로 동작을 바꾸기 전에 SPEC과 테스트를 먼저 고친다. 두 저장소의 검증 명령이 서로를 돌리지 않으므로 한쪽 통과가 다른 쪽 통과를 뜻하지 않는다 |
| D141 | 승인된 spec에 M 블록 더하기 | 승인된 spec은 그대로 둔다는 규칙(D70, specifier 지시문)에 예외 하나를 둔다. 승인된 spec에는 `bake spec amend`로만 `M` 블록을 더한다. 다른 종류의 블록을 더하거나 이미 있는 블록을 고치는 길은 두지 않는다. 그런 변경은 지금처럼 새 spec이 `basis`나 `replaces`로 한다. `bake spec amend [--task <id>]`(없으면 `BAKE_TASK_ID`, 둘 다 없으면 이 프로젝트의 열린 작업 중 abandoned가 아닌 마지막 `spec` 줄이 approved spec을 가리키는 작업을 고른다. 그 가운데 작업 branch가 지금 git branch와 같은 작업이 하나면 그것, 아니면 후보가 하나뿐일 때 그것을 쓰고 고른 작업을 한 줄로 찍는다. 후보가 여럿이면 `pass --task <id>:`와 후보 id를, 없으면 approved spec을 가진 열린 작업이 없다는 한 줄을 찍고 멈춘다. 대화형 /bake 세션에는 `BAKE_TASK_ID`가 없어서 `vg new-links draft | bake spec amend`가 그대로 돌게 하려는 것이다)는 표준 입력의 SpecBlock JSON 배열(`vg new-links draft`의 출력)을 받아, 작업 기록에서 abandoned가 아닌 마지막 `spec` 줄이 가리키는 approved spec에(중복 `bake spec new`가 남긴 abandoned spec은 건너뛴다) 다음 번호의 `M` 블록으로 그 spec의 형식(HTML은 `data-section="4"`의 닫는 태그 앞, Markdown은 `## 4.` 절의 끝)대로 더한다. 순서는 입력 확인, 번호, 쓰기, 색인, check, 기록, `vg intent import -`다. 받을 수 없는 입력(작업 없음, 고를 작업이 없거나 여럿임, 끝난 작업, abandoned 아닌 `spec` 줄 없음, 그 spec이 approved 아님, 절 형식, JSON 아님, `M` 아닌 블록, 빈 `by`·`from`·`rel`·`to`, 이미 있는 개념 쌍)은 까닭 한 줄과 exit 1이고 아무것도 쓰지 않는다. check가 새 블록에 오류를 내면 spec을 원래 바이트로 되돌린다. 기록은 `$BAKE_HOME/<project>/specs/<spec-id>/amendments.jsonl`에 블록마다 한 줄(at, task, block, from, rel, to, by)이고 amend만 쓴다. vg가 없거나 import가 실패하면 블록과 기록은 남고 건너뛴다는 한 줄만 찍는다. 사람의 말을 블록에 남길 수 있도록 `M` 블록은 선택 필드 `by`를 `at` 다음 자리에 받는다(§4.4.2 필드 값). 값의 꼴은 다른 블록의 `by`와 같다 [가정 2026-12-11: vault-graph 스펙 2026-12-11-divergence-intent-fix D15(by 없이는 사람의 말을 블록에 남길 수 없다)] | 코드가 검증을 통과한 뒤 사람이 정한 새 연결은 지금 작업의 승인된 spec에 들어가야 다시 import된다. 손으로 고치면 기록이 없고 D70 경고만 남는다. 길을 명령 하나, 블록 종류 하나로 좁히면 승인된 결정과 수용 조건은 그대로다 |
| D142 | 스펙 export에 task 파일의 `work` 싣기 | D139 (1)에 더한다. **(1) work**: `exportSpec`은 그 spec의 task 파일을 함께 받아 SpecExport 맨 위에 선택 칸 `work`를 낸다. `work`는 task 파일마다 기록 하나(`{ "items": [블록 id], "files": [경로] }`)이고 task 번호 순서다. `items`는 task 파일 `units` 절의 참조 중 이 spec의 블록으로 풀리는 것의 id다. 풀리지 않는 참조와 다른 spec의 블록은 뺀다. vg는 spec에 없는 id를 가진 `work`를 받으면 import 전체를 거부하기 때문이다. `files`는 `files` 절의 경로(저장소 루트 기준)다. 두 목록 모두 같은 값은 한 번만 쓴다. 경로는 줄 맨 앞의 것이다: 줄이 백틱 없는 경로(`/`가 있거나 확장자로 끝나는 낱말)로 시작하면 그 낱말이고, 아니면 전처럼 첫 백틱 안의 글이다. 전에는 `- src/lib.rs (`pub mod`만)` 같은 줄에서 뒤의 메모(`pub mod`)를 경로로 읽었다. 이 규칙은 `parseTask` 하나에 있으므로 `bake spec check`의 `checks` 경로도 같이 따른다. `items`나 `files`가 비는 task는 기록을 내지 않는다. 기록이 하나도 없으면 `work` 칸 자체를 쓰지 않으므로, task 파일이 없는 spec의 출력은 전과 같은 바이트다. `format`은 1 그대로다(칸을 더할 뿐이고 vg는 없는 칸을 받는다). task 파일은 `bake spec check`와 같은 reader(`readSpecs`, `parseTask`)로 읽고 새 파서를 두지 않는다. `bake spec export`, `bake spec intent`, `bake spec mark <id> approved`, `bake spec amend`가 모두 이 JSON을 쓴다. **(2) 다시 import**: 승인은 slice보다 앞이라 승인 때의 import에는 `work`가 없다. 그래서 `bake task files <task-id>`(task 파일을 쓴 직후)와 `bake task files <task-id> --done <file>`(수용한 task마다)이 기록을 쓴 뒤 그 작업의 spec이 `approved`나 `implemented`이면 D139 (2)와 같은 함수로 `vg intent import -`를 다시 부른다. 이미 기록된 `--done`을 되풀이할 때는 부르지 않는다. `draft`와 `abandoned` spec에는 부르지 않는다. vg가 찍은 줄은 `task-files:` 줄 다음에 그대로 보인다. 건너뛰기 문구(D139 (4), (5))는 같고, vg가 없거나 실패하거나 시간을 넘기거나 spec을 읽지 못해도 `bake task files`의 종료 코드와 `task-files:` 줄은 바뀌지 않는다. **(3) 자리**: vg를 부르는 함수는 `lib/node/intent.ts`에 둔다. `task.ts`가 `spec.ts`를 import하면 명령 파일끼리 순환이 생기기 때문이다(D117) [결정 2026-12-12: 사람(vault-graph 스펙 2026-12-12-intent-reaches-the-file: export가 task 파일의 work를 싣고 `bake task files`가 다시 import한다)] [가정: `--done`에서도 다시 부르기, `implemented`에서도 부르기] 테스트: `test/specexport.spec.ts`, `test/spec-intent.spec.ts` | vg는 agent가 파일을 고치기 전에 그 파일에 걸린 불변식과 결정을 알려 주려 한다. 어느 블록이 어느 파일의 것인지는 task 파일의 `units`와 `files`에만 적혀 있고, vg는 bake 폴더를 읽지 않는다(D139). task 파일은 승인 뒤에 생기고 spec check를 거치며 고쳐지므로 한 번의 import로는 모자란다 |
| D143 | pane의 그림은 늘지 않고 넓은 화면은 두 열 | 넓은 Desktop 창에서 단계 그림이 창 너비로 확대돼 글자가 커지던 것을 고친다. **(1) 고정 폭**: 그림(`Svg`)은 자기 픽셀 폭을 `width` prop으로 명시해 그리고, 창이 넓어도 키우지 않는다. 폭은 순수 함수 `paneLayout`(`lib/view/layout.ts`)이 `bodyColumns`(한 칸을 8px로 어림)로 정한다. **(2) 크기 구간**: `narrow`(360px 미만)는 `max(260, px)`, `regular`(360–959px)는 `min(520, px)`, `wide`(960px 이상)는 480px 고정이다(오른쪽 열이 약 470px 이상 남도록 960으로 잡았다). **(3) 두 열**: `wide`의 Desktop·VS Code는 왼쪽 열(`pane-left`: 돌아가기 버튼, 카드·단계 그림, spec 버튼과 inbox, VS Code 버튼)과 오른쪽 열(`pane-right`: Activity, Files, 고르기 목록)로 가른다. 그보다 좁으면 지금처럼 한 열이다. 터미널은 열을 가르지 않는다(칸이 곧 폭이라 확대가 없다). **(4) 글은 Text로**: 폭에 따라 크기가 달라지면 안 되는 새 부분(Activity)은 그림에 넣지 않고 `Text`와 `Button`으로 그린다 [결정 2026-12-16: 사람(그룹을 지정해 반응형으로, 더 좋은 방안도 제안: 고정 폭과 구간) ] [가정] (Desktop이 `width`를 준 `Svg`를 그 폭 그대로 그린다는 것과 한 칸 8px: 실제 Desktop 확인은 A169) | 확대 때문에 넓은 창에서 pane의 글자가 본문보다 커져 사용성을 해쳤다 [확인 사람이 Desktop 화면 캡처로 알림, 2026-12-16]. 원인은 코드에서 `width`를 주지 않은 `Svg`를 이미지로 그려 창 폭에 맞춘다고 읽은 것이다 [가정]. `SvgProps.width`는 CSS px이고 없으면 "마크업 폭에서 슬롯까지"다 [확인 `.claude-plugin/types/claude-code/index.d.ts` `SvgProps`] |
| D144 | pane의 Activity: 단계별 활동 | pane에 `Activity`를 더한다. flightdeck의 도구 호출 나열 대신 단계 단위로 묶는다. **(1) 줄 단위**: 작업 기록의 단계 머묾(span) 하나가 한 줄이다. 줄은 `✓ 끝남`, `● 지금`, `⏸ 사람을 기다림`, `✗ 검사 실패나 포기(abandoned)`로 시작하고, 이름(다시 한 단계는 `· 2nd pass`), 걸린 시간(지금 단계는 자라는 시간 대신 시작 시각 `since 15:38`), 한 줄 요약을 잇는다. 요약은 `again after <단계>`, `N files edited`, 검사 결과(`Checks passed · n tests`, `Checks ran no tests`, `Checks failed (exit n)`: 0이 아닌 종료만 실패 표시), `waited 4m for you`(30초 이상, 지금 기다리면 `waiting for you`)다. 가장 최근 8줄만 그리고 앞 것은 `+ N earlier stages`다. **(2) 단계 머묾 계산**: 작업 기록의 `stage` 줄이 단계가 바뀔 때마다 새 span을 열고, 같은 단계의 줄은 기다림(`waiting`)을 켜고 끈다. `verify`, `pushed`, `pr`, `blocked`는 그때의 span에 붙고 `ended`가 마지막 span을 닫으며 끝난 이유(`pr`·`abandoned`)를 span에 남긴다. 순수 함수 `buildTimeline`(`lib/record/timeline.ts`)이 만들고 `TaskView.timeline`에 둔다. 기록 형식과 hook은 바꾸지 않는다. **(3) 지금 단계의 세부 줄**: mod는 자기 세션의 `tool.call`(pre)에서 줄을 만들어 메모리 ring(작업과 단계마다 최근 30개, 전체 300개, 파일에 쓰지 않음)에 둔다: `Edit → src/a.ts`(Edit·Write·MultiEdit·NotebookEdit), `Run <명령 첫 줄>`(Bash, 비밀값은 가림, bake 명령은 뺌), `Agent → <설명>`, `Asked you a question`. 읽기·검색은 뺀다. 서브에이전트 호출과 고른 작업(D73)에는 줄이 없다. 줄은 작업 id로 가르므로 다른 작업의 줄은 세지 않는다. 다시 열면 이 줄만 비고 단계 줄은 기록에서 그대로 돌아온다. **(4) 펼침**: 지금 단계는 늘 펼쳐 최근 5줄(앞은 `+ N earlier`)을 시각(`HH:MM:SS`)과 함께 보인다. 끝난 줄은 세부 줄이 있으면 눌러서 펼치고(`▸`/`▾`, 최대 12줄) 다시 눌러 접는다. 펼친 줄은 `activityOpen`에만 두고 작업이나 고르기가 바뀌면 비운다. **(5) 그리기**: 모든 화면에서 `Text`와 `Button`(Desktop은 `plain`, 터미널은 일반)이다. 줄 사이 색은 쓰지 않고 모양(✓ ● ⏸ ✗)으로 가른다. 노랑은 사람 차례인 `⏸` 줄에만 쓴다(D128 D3). 상대 시간(`2m ago`)은 타이머가 없어(D16) 쓰지 않고 시각과 걸린 시간을 쓴다. 시계가 없어 자라는 시간(`running 7m`)은 그리지 않는다. 멈춘 숫자가 틀리게 보이기 때문이다. 작업에 묶이지 않은 세션과 span이 없는 작업에는 그리지 않는다. **(6) 자리**: 터미널은 단계 그림 아래, `Files` 위. Desktop 한 열은 그림 아래, 두 열(D143)은 오른쪽 열 위. 8줄 머리(D128 D7)에는 넣지 않는다 [결정 2026-12-16: 사람(flightdeck와 같은 모양은 거부, 직관적이고 확실한 로그: 단계별 타임라인 + 현재 단계의 세부 줄)] [가정] (세부 줄 종류와 한도, 요약 문구) | flightdeck의 session log는 도구 호출을 시간순으로 늘어놓아, 단계와 사람을 기다린 시간이 안 보인다. bake pane의 일은 어디까지 왔는지, 어디서 막혔는지, 내가 얼마나 기다리게 했는지 알리는 것이다. 단계는 이미 작업 기록에 시각과 함께 있어 새 기록이 필요 없고, 다른 세션이 잡은 작업과 고른 작업(D73)에도 그대로 나온다. 도구 호출은 기록에 없고 기록하면 커지므로 메모리에 두어 D18·D20(mod는 bake 데이터에 쓰지 않는다)을 지킨다 |
D17은 D6에 합쳤다.

거부한 선택지: 팀 저장소 `.claude/factory/`에 두기(D1 이유), 프로젝트 스킬을 복사해 개인용으로 고치기(D2),
observer가 승인 없이 프롬프트를 고치기(D10), transcript JSONL을 지표의 근거로 삼기(§9),
tmux로 gate에 대신 답하기(D26), 1초 타이머로 다시 그리기(D16).

## 6. Phases (구현 묶음)

F0–F4는 bake를 만든 순서이고, 모두 구현했다(2026-10-22). 아래 구성 요소 표의 "단계" 열은 이 묶음을 가리킨다.

| 단계 | 목표 | 만드는 것 |
|---|---|---|
| F0 | 기록과 표시 | 플러그인 뼈대, `bake` 실행 명령과 `bake install`·`bake sync`(D6, 지금은 D42의 marketplace 설치로 바뀜), 팀 프로젝트 adapter의 F0 필드(D14), `/bake-note`, `run.record`, `stage.detect`, `stage.prompt`, workflow mod pane(Desktop, D21) |
| F1 | 사람 없이 돌리기 | adapter 나머지 필드, queue와 inbox, `bake tick`, `bake run-task`, `bake answer`, `bake open`, launchd 에이전트, factory floor 보기(D27), 동시 실행 상한(D28), push gate(D19), `review.record`, `/bake` 직행 경로(D22), 터미널 pane |
| F2 | 교정에서 배우기 | observer, `/bake-retro`, 두 갈래 승격, failure collector, `retro.remind`, `/bake` 설계 먼저·조사 먼저 경로(D22) |
| F3 | 개선 증명 | 회귀 사례(`claude plugin eval`), holdout 사례(D24), 지표, self-improvement(D23), gate 줄이기(D29) |
| F4 | 운영 신호 받기 | monitor collector(Crashlytics, CI 실패), 출시 후 재발 확인 |

첫 이정표(D12, §11)는 F0 전체와 F2 최소판이었고, 달성했다.

### Hook names (hook 이름)

bake의 hook은 Claude Code 이벤트 이름으로 부르지 않는다. `<area>.<action>` 형식의 이름을 쓰고,
스크립트 파일도 같은 이름(`hooks/<area>-<action>.ts`)을 쓴다. Claude Code 이벤트는 연결표에만 나온다.

| hook 이름 | 하는 일 | Claude Code 이벤트 | 단계 |
|---|---|---|---|
| `run.record` | 끝난 서브에이전트 실행 기록을 `runs.jsonl`에 씀 | `SubagentStop` | F0 |
| `stage.detect` | 도구 호출로 현재 단계를 판별해 상태 파일에 씀. 세션이 작업에 묶였으면 작업 이벤트 기록에 `stage` 줄을 덧붙임. `bake task` 출력으로 묶고 풂(D45). `AskUserQuestion`이 끝나면 대기 표시를 지움. 실패한 호출(`PostToolUseFailure`, 예: exit 2로 멈춘 `bake handoff`)의 출력도 읽음(D52). adapter `artifacts`에 맞는 파일 쓰기를 작업 기록의 `artifact` 줄로 남김(D68). 프로젝트 스킬 adapter에는 bake `Agent` 규칙 네 개를 덧붙여 판별하고(D69), 섞인 흐름이면 `mixed-flow` inbox 항목을 씀(D69, D70) | `PreToolUse`, `PostToolUse`, `PostToolUseFailure` | F0 |
| `stage.prompt` | 사용자가 입력한 슬래시 명령(`/<skill>`, `/bake`)으로 intake 진입을 기록함 | `UserPromptSubmit` | F0 |
| `review.record` | `bake-reviewer`가 끝나면 HEAD sha와 판정을 `reviews/<sha>`에 씀(D40). 판정이 아니면 `reviews/log.jsonl`에 남기고 3회째에 막는 항목을 만듦(§8). bake 데이터 디렉터리에 쓰는 도구 호출을 막음 | `SubagentStop`, `PreToolUse(SubagentHandback, Bash, Edit, Write)` | F1 |
| `headless.guard` | 무인 세션에서 `AskUserQuestion`과 허용 목록 밖의 도구를 막고, inbox 항목을 쓰고, `asked`나 `needs_interactive` 이벤트를 덧붙인 뒤 세션을 멈춤. 그 뒤로 그 세션의 도구 호출을 모두 막음. `bake ask`·`bake handoff`는 sandbox 밖에서 직접 실행함(D41). 오류가 나면 막음 | `PreToolUse` | F1 |
| `verify.record` | 무인 세션의 실제 `bake verify` 호출 출력으로 `verify/<sha>.json`과 `verify` 이벤트를 씀(D41) | `PostToolUse(Bash)` | F1 |
| `read.log` | observer 실행 중 파일 읽기 경로를 `reads.jsonl`에 남기고 holdout 경로를 막음(A18 확인용) | `PreToolUse` | F3 |
| `candidate.record` | 교정 후보를 `candidates.jsonl`에 한 줄씩 덧붙임(D55). 추천과 다른 gate 답, `ready`가 아닌 reviewer 판정, 사람의 중단, 부정·방향 전환 프롬프트는 그 이벤트에서, rework는 턴이 끝날 때 상태 파일의 `rounds`에서 판별함. 교정은 쓰지 않음(D8) | `UserPromptSubmit`, `PostToolUse(AskUserQuestion)`, `PostToolUseFailure`, `PreToolUse(SubagentHandback)`, `SubagentStop`, `Stop` | 개선(D55) |
| `retro.remind` | 처리하지 않은 교정이 쌓이면 회고를 알림 | `Stop` | F2 |
| `setup.refresh` | `bake setup`을 한 PC에서 `$BAKE_HOME/plugin-root`를 지금 실린 설치본으로 맞춤(D42). 새 버전이면 adapter의 `specs_dir`을 `layout`으로 옮김(D90) | `SessionStart` | 배포 |

### 6.1 Components (구성 요소)

| 구성 요소 | 하는 일 | 단계 |
|---|---|---|
| `bake setup`, `bake remove`, `/bake-setup` | 설치 뒤 한 번 터미널 명령과 launchd를 준비하고, 삭제할 때 bake가 만든 것을 모두 지운다(D42). `bake dev`는 checkout을 실어 Claude Code를 연다(bake 개발용) | 배포 |
| `/bake-note` skill | 대화 중 교정 한 건을 §7 형식의 초안으로 보여 주고 확인받은 뒤 `corrections/`에 쓴다(D35). 쓰기 전에 비밀값 패턴을 가리고 코드 블록을 참조로 바꾼다(D32) | F0 |
| `run.record` hook | 끝난 서브에이전트의 `agent_type`, `agent_id`, 시각, 브랜치를 `runs.jsonl`에 쓴다 [외부: hooks 문서. 이 입력이 있음을 확인] | F0 |
| `stage.detect`, `stage.prompt` hooks | `Skill`, `Agent`(subagent_type), `AskUserQuestion`, `Bash`(명령) 이벤트와 슬래시 명령을 `stage_map`으로 stage id에 맞춰 `state/<session-id>.json`에 쓴다 | F0 |
| workflow mod (자기 세션 보기) | adapter `graph`를 pane에 그리고, 자기 세션 이벤트로 단계가 바뀔 때만 다시 그린다 | F0(Desktop), F1(터미널) |
| workflow mod (factory floor 보기) | 대기열의 모든 작업 위치와 inbox를 그린다(D27) | F1 |
| adapter | 프로젝트마다 필요한 값을 담는 파일 하나(§4.9) | F0 일부, F1 |
| queue · inbox | 할 일과 사람이 볼 항목을 파일 하나씩으로 쌓는다(D20) | F1 |
| `bake add` | 작업 요청 하나를 `queue/`에 새 파일로 쓴다. 대화, Jira, monitor collector가 이것으로 작업을 넣는다 | F1 |
| `bake tick` (감독) | 작업 상태를 쓰는 유일한 주체. §8.1 표로 상태를 계산하고, 바뀐 상태만 쓴다. 대기열에서 작업을 골라 `run-task`를 띄우고, 새 답이 온 작업을 재개하고, 죽은 작업을 찾고, 병합된 작업을 보관한다(D7) | F1 |
| `bake run-task` (작업 실행기) | 작업 잠금을 잡은 뒤 `started`를 남기고, `worktree.create`로 worktree를 만들고, 잠금 fd를 물려준 `claude -p`를 돌린다. 끝나면 `exited`를 남긴다(D7) | F1 |
| launchd 에이전트 | 프로젝트마다 하나. `queue/`, `answers/`에 파일이 생길 때와 15분마다 `tick`을 띄운다(D7) | F1 |
| `bake answer`, `bake open` | inbox 항목의 답을 `answers/`에 새 파일로 쓴다 / 대화형으로 넘긴 작업에 `opened`를 남기고 그 세션을 대화형으로 연다 | F1 |
| `bake inbox prune` | 열린 상태 알림 중 D99 조건에 맞는 것을 보여 주고, `--apply`면 닫는다(D101) | 개선 |
| push gate script | push 범위의 모든 커밋에서 비밀값 패턴과 `git.sensitive_paths`를 찾는다(D19) | F1 |
| budget limiter | 동시 작업 수, 작업당 시간, 하루 작업 수를 센다(D28) | F1 |
| `review.record` hook | `bake-reviewer` 판정을 HEAD sha별로 남긴다(D19 (3), D40). `reviews/`, `verify/`, `answers/`, `inbox/`, `tasks/`, `queue/`에 쓰는 도구 호출을 막는다 | F1 |
| `observer` agent | 처리하지 않은 교정을 묶고, 승격 위치와 변경안, 삭제할 규칙을 제안한다. holdout은 읽지 못한다 | F2 |
| `/bake-retro` skill | observer 전에 열린 교정 후보를 보여 주고 사람이 고른 것만 `bake note`로 교정으로 만든다(D55). 이렇게 쓴 교정은 같은 회고의 `bake retro prepare`에 `--nominate`로 넘긴다(D9). observer를 실행하고 제안을 하나씩 승인받아 내 층에 반영하거나 프로젝트에 draft PR을 연다(D33). 교정을 직접 지목할 수 있다(D9) | F2 |
| `headless.guard` hook | 무인 세션에서 질문과 허용 목록 밖의 도구를 막고 inbox로 넘긴다(D26, D31) | F1 |
| failure collector | git log의 revert·regression-fix 커밋과 `gh run list`의 실패를 기계 교정으로 쓴다(D8) | F2 |
| `candidate.record` hook | 교정 신호를 후보로 남긴다. 교정은 쓰지 않는다(D8, D55) | 개선(D55) |
| `retro.remind` hook | 처리하지 않은 교정이 N건 이상이면 회고할 때라고 알린다 | F2 |
| regression cases | 승격된 교정마다 사례 하나. 내 층은 `claude plugin eval`로 돌린다 [외부: plugin-evals 문서] | F3 |
| metrics | 출시 PR 수, 내 시간, 작업 시간, 단계별 교정률, 빠져나간 결함, revert 비율, 승격 뒤 재발(D124) | F3 |
| monitor collector | Crashlytics와 CI 실패를 대기열로 넣고, 출시 후 재발하면 교정으로 남긴다 | F4 |

## 7. Correction record (교정 기록 형식)

```
---
id: 2026-10-21-enum-kind
created_at: <ISO 8601 time>
project: team-app
session_id: <session id, when known>
run_id: <agent_id from runs.jsonl, when the correction is about one subagent run>
stage: conversation | <one stage id from 4.5>
target: <agent, skill, lens, or file the correction is about>
basis: <team rule the correction relies on, with path and commit, e.g. .claude/skills/<skill>/SKILL.md section at abc1234>
source: human | ci | revert | regression-fix | monitor
severity: blocker | major | minor
status: open | promoted | dismissed
promoted_to: <path or draft PR link, when promoted>
refs: <path:line-range@sha, one per line; never the code itself (D32)>
---
produced: <what the agent did, in prose>
corrected_to: <what it should have done, in prose>
reason: <the person's own words>
```

`stage: conversation`은 workflow 밖의 대화에서 나온 교정이다. `basis`는 팀이 그 규칙을 바꿨을 때
observer가 이 교정과 그 승격 결과를 다시 검토하는 근거다(§8). [리뷰]

## 8. Failure and boundary behavior (실패와 경계 동작)

| 상황 | 동작 |
|---|---|
| `$BAKE_HOME`을 쓸 수 없음 | hook은 조용히 끝나고 작업을 막지 않는다. `/bake-note`는 실패 이유를 보고한다 |
| `node`가 없음 | hook은 조용히 끝나고 작업을 막지 않는다. `bake` 실행 명령은 시작할 때 이를 알린다 [리뷰] |
| 교정 기록에 비밀값 패턴이 들어감 | 기록 전에 해당 부분을 가리고 알린다 |
| 승격 제안이 프로젝트 파일을 고쳐야 함 | 승인 전에는 아무것도 고치지 않는다. 승인 뒤 기능 브랜치에서 `project_layer.proposal_paths` 안의 파일만 고치고 draft PR을 연다(D33) |
| 팀이 교정의 `basis` 규칙을 바꿈 | 그 교정과 승격 결과를 observer가 재검토 대상으로 표시한다 |
| bake가 꺼진 세션 | 프로젝트는 bake 없이 그대로 동작한다 |
| push 인증 실패, non-fast-forward, 같은 이름의 원격 브랜치 | 다시 시도하지 않는다. force push도 하지 않는다. 그 작업을 막는 inbox 항목으로 올린다 [리뷰] |
| `gh pr create` 실패 | 한 번만 다시 시도하고, 또 실패하면 막는 inbox 항목으로 올린다. 브랜치는 이미 push된 상태로 둔다 |
| reviewer가 계속 Changes required | 수정과 재리뷰는 3회까지 한다. 넘으면 막는 inbox 항목으로 올린다. `/bake`는 gate 질문으로 사람에게 묻고, pane은 `YOUR TURN`이 된다(D52) |
| 열린 PR이 있는 브랜치에서 `bake handoff` | 검사를 모두 통과하면 push만 하고 PR을 새로 만들지 않는다. 그 PR 주소를 출력한다(D52) |
| 무인 작업이 도중에 죽음 | §8.1의 `dead` 판정을 따른다. `tick`은 `run.lock`을 잡아 보고, 잡히면 실행기와 `claude`가 모두 없다는 뜻이다. 한 번 재개하고, 또 죽으면 `tick`이 막는 inbox 항목을 만들고 알린다. PID는 쓰지 않는다 |
| 실행기를 띄웠는데 `started`가 오지 않음 | 띄운 지 2분이 지나도 `started`가 없으면 한 번 다시 띄운다. 두 번째도 실패하면 `failed`와 막는 inbox 항목으로 넘긴다(예: launchd 환경에서 `node`나 `claude`를 찾지 못함). 잠금을 잡기 전의 틈에는 상태가 running이 아니므로 죽은 작업으로 판정되지 않는다 |
| 실행기만 죽고 `claude`는 살아 있음 | `claude`가 잠금 fd를 물려받아 잠금이 풀리지 않는다. `tick`은 이 작업을 running으로 보고 건드리지 않는다. `claude`가 끝나면 잠금이 풀리고, `exited` 없이 끝난 것으로 보아 `dead` 판정을 따른다 |
| `tick`이 이미 도는 중에 다시 깨워짐 | launchd는 같은 job을 두 번 띄우지 않는다. 손으로 부른 `tick`은 `tick.lock`을 잡지 못하면 바로 끝난다. `tick`은 끝나기 직전에 `queue/`와 `answers/`를 한 번 더 훑어, 도는 동안 생긴 요청과 답을 놓치지 않는다(D7) |
| 이벤트 기록의 줄이 깨짐 | JSON으로 읽히지 않는 줄은 건너뛴다. 깨진 줄이 마지막 줄이고 그 뒤로 새 줄이 없으면, `tick`이 그 작업을 막는 inbox 항목으로 만들고 알린다 |
| launchd 에이전트가 없거나 꺼짐 | 무인 작업이 진행되지 않는다. `bake` 실행 명령은 시작할 때 에이전트가 없으면 알린다 |
| PR이 병합됨 | `tick`이 병합을 확인한 뒤에만 `worktree.dispose`로 그 작업의 worktree를 지운다. 그다음 `tasks/<task-id>/`와 그 작업의 `queue/`, `inbox/`, `answers/` 파일을 `archive/YYYY-MM/<task-id>/`로 옮긴다. 병합되지 않은 작업은 지우지도 옮기지도 않는다 |
| 여러 쪽이 같은 파일에 씀 | 파일마다 쓰는 쪽이 하나다(D20). 이벤트 기록과 `runs.jsonl`은 한 줄씩 덧붙이기만 한다. 작업 상태 파일은 `tick`만 임시 파일에 쓴 뒤 이름을 바꿔 교체한다 |
| spec 작성 중에 세션이 끝남 | 끝난 절과 뼈대의 미완 절이 spec.md에 남는다. 새 세션은 `bake task bind`의 `spec:` 줄로 spec 폴더를 찾고, brief와 spec.md로 첫 미완 절부터 이어 쓰기 dispatch를 한다. brief가 없으면 사람에게 다시 묻는다. 미완 절이 없으면 spec-review로 간다(D46) |
| `bake gates accept interview` | D29 하한 오류로 거부하고 adapter와 `gates-enabled.json`을 쓰지 않는다. adapter `gates.auto_approve`에 이미 interview가 있어도 `gates check interview`는 `ask`이고, `gates revert interview`로 지울 수 있다(D47) |
| 무인 실행에서 질문이나 허용 목록 밖의 도구가 필요함 | `headless.guard`가 막고 inbox 항목을 쓰고 세션을 멈춘다(D26, D31) |
| 프로젝트 스킬 저장소에서 `/bake`의 위임 `Skill` 호출이나 스킬 파일 읽기가 실패함 | 이유를 보고하고 멈춘다. bake 절차로 이어 가지 않는다(D72, D114) |
| 위임 지시를 무시하고 bake 절차와 프로젝트 절차가 섞임 | 막지 않는다. 조건에 맞으면 `mixed-flow` inbox 항목(막지 않음)을 같은 실행의 같은 종류마다 한 건 쓴다(D69, D70) |
| adapter `artifacts`가 없거나 정규식이 잘못됨, 경로가 저장소 밖 | `artifact` 줄을 쓰지 않는다. hook은 작업을 막지 않는다(D68) |
| 열린 작업이 push·PR 없이 12시간 넘게 변화 없음 | `bake task list`가 `정리 필요: bake task end <id> abandoned`를 보인다. 자동으로 닫지 않는다(D71) |
| 배치로 spec을 찾지 못함 | `bake spec show`, `check`, `impact`, `index`, `evidence`는 아무것도 쓰지 않고 exit 1이며, 찾아 본 경로 틀과 검증에 실패해 읽지 않은 adapter 파일 이름을 한 줄씩 출력한다(D86) |
| spec 참조가 풀리지 않음 | check는 참조마다 오류 한 줄을 낸다. show와 impact는 `<ref>: not found`를 내고 나머지를 계속 출력하며 exit 1이다(D79, D81) |
| spec 블록 관계에 순환이 있음 | 오류가 아니다. show와 impact는 방문한 블록을 다시 따라가지 않는다(D83) |
| 절 형식 spec을 검사하거나 가리킴 | check는 `format: sections` 한 줄과 exit 0을 낸다. show는 그 파일의 블록을 제목부터 다음 같은 수준 제목이나 표 행 끝까지 내고 관계는 따라가지 않는다(D87) |
| spec 색인이 오래됨 | check는 해시가 바뀐 블록과 그것에 기대는 블록을 "다시 확인"으로 내고, index를 다시 돌리기 전까지 exit 1이다(D82) |
| 평평한 `layout.spec`에서 `bake spec new` | id `YYYY-MM-DD-<slug>`로 `layout.spec`을 채워 그 파일의 폴더와, 틀이 있으면 task·research 폴더를 만든다. spec 파일은 만들지 않는다(specifier가 뼈대를 쓴다). spec 파일이나 task 폴더가 이미 있으면 `-2`, `-3`을 붙인다. 출력 JSON의 키는 지금과 같고 틀이 없는 항목은 빠진다. `bake spec mark`와 `list`는 그 틀로 찾은 id로 동작한다(D86) |
| adapter `layout` 값이 잘못됨 | 필수 자리표시 누락, 마지막 마디 밖의 `{n}`·`{slug}`·`{topic}`, 절대 경로, `..`, 자리표시로 시작하는 틀(무인 실행이 고칠 폴더가 저장소 전체가 된다, 리뷰 2026-11-12), `.`과 빈 마디를 빼면 고정 폴더가 없는 틀(D93)은 필드 경로와 이유가 붙은 검증 오류다. 그 adapter는 지금처럼 읽지 않으므로 hook과 명령은 adapter 없이 돈다. `bake adapter validate`와 `bake doctor`가 오류를 보이고, 배치로 spec을 찾지 못할 때의 출력에도 그 파일 이름이 붙는다(D86) |
| 무인 실행이 `bake spec new`, `mark`, `list`를 부름 | 지금처럼 `headless.guard`가 막는다(D88) |
| spec 파일이나 블록이 큼 | check는 `<ID>: <n> bytes > 2000` 또는 `file: <n> bytes > 40000`(색인이 있는 spec 파일은 색인 밖만 재어 `file: <n> bytes outside the index > 40000`) 경고를 내고, 다른 오류가 없으면 exit 0이다(D81) |
| HTML spec의 블록이 `</article>`로 닫히지 않음 | check가 그 블록에 "블록이 닫히지 않았다" 오류를 낸다. 블록은 다음 블록이나 절 끝 앞에서 끝난 것으로 읽는다(D119) |
| `bake spec skeleton`을 부를 때 spec 파일이 이미 있음 | 파일을 바꾸지 않고 `<path>: exists`와 exit 0을 낸다. Markdown spec이 이미 있으면 HTML 뼈대를 쓰지 않는다(D119) |
| 같은 spec 자리에 `.html`과 `.md`가 함께 있음 | `.html`을 읽는다. `.md`는 쓰지 않고 남긴다(D119) |
| `layout`과 `specs_dir`·`artifacts.*`를 함께 적음 | 검증 오류가 아니다. 위치와 산출물 정규식(프로젝트 스킬이 있을 때)은 `layout`으로만 계산하고 `specs_dir`, `artifacts.spec`, `artifacts.tasks`는 읽지 않는다. `skill`, `verify`, `stage_map` 등 나머지는 그대로 쓴다. `bake doctor`와 `bake adapter validate`는 `adapter: layout이 있어 무시함: <필드 목록>` 경고와 exit 0, hook은 조용하다. `bake adapter approve`가 그 필드를 지운다(D86, D89) |
| `bake adapter infer`가 배치를 알아보지 못함 | spec 후보가 없거나 같은 수의 틀이 둘 이상이면 `layout` 없이 초안을 쓰고, 후보 틀마다 맞는 파일 수와 고르지 않은 이유를 출력한다. task 후보의 경로나 접두어가 다르면 `layout.tasks`만 뺀다(D89) |

### 8.1 Task status (작업 상태 계산)

`tick`은 작업마다 이벤트 기록(`tasks/<task-id>/events.jsonl`)과 잠금, 답 파일을 보고 위에서부터 처음 맞는 줄로
상태를 정한다. 상태 값은 이 표의 것만 쓴다. [리뷰]

| 조건 | 상태 | `tick`이 하는 일 |
|---|---|---|
| PR이 병합됨 | `merged` | worktree를 지우고 보관한다(§8) |
| `status.json`의 값이 `launching`이고, 그 `launched_at` 시각 뒤에 `started`가 없음 | `launching` | 기다린다. 2분이 지나면 `launch_attempts`를 늘리고 같은 이유(`reason`, `answer_id`)로 한 번 다시 띄운다. 두 번째 시도도 2분 안에 `started`가 없으면 `failed`와 `launch_failed`를 쓰고 막는 inbox 항목을 만든다(§8) |
| `status.json`이 `failed`이고 `launch_failed`이며, `launched_at` 뒤에 `started`가 없음 | `failed` | 아무것도 하지 않는다. 대기열 요청이 남아 있어도 다시 띄우지 않는다. 사람이 `bake retry`로 되살린다 |
| `opened`가 있거나, `created`의 `mode`가 `interactive`임(D45) | `manual` | 아무것도 하지 않는다. 병합 뒤, 또는 대화형 작업의 `ended`가 `abandoned`이면 보관만 한다. 자동 작업(`created`의 `auto`, D57)은 PR이 병합되지 않고 닫혀도 보관한다. 브랜치를 모르면 마지막 `pr` 주소로 PR 상태를 본다 |
| 마지막 `started` 뒤에 `needs_interactive`가 있음 | `interactive` | "대화형으로 넘김" 항목이 있는지만 확인한다 |
| 마지막 `started` 뒤에 `asked`가 있고, 그 질문의 답이 `answers/`에 있으며 어떤 `started`의 `answer_id`에도 없음 | `resumable` | 상한 안이면 `launching`을 기록하고 그 답으로 `run-task`를 띄운다 |
| 마지막 `started` 뒤에 `asked`가 있음 | `waiting` | 답을 기다린다 |
| 마지막 `started` 뒤에 `exited`가 없고 `run.lock`이 잡혀 있음 | `running` | 작업당 시간 상한을 넘으면 막는 항목을 만든다 |
| 마지막 `started` 뒤에 `exited`가 없고 `run.lock`이 비어 있음 | `dead` | `launching`을 기록하고 한 번 재개한다. 두 번째면 `failed`로 보고 막는 항목을 만든다 |
| 마지막 `exited`가 0이고 그 작업 브랜치의 PR이 열려 있음(`gh pr view`로 확인) | `done` | 병합을 기다린다 |
| 마지막 `exited`가 0인데 PR이 없음 | `failed` | 막는 항목을 만든다(D25로 push하지 않은 작업은 이미 막는 항목이 있다) |
| 마지막 `exited`가 0이 아님 | `failed` | 막는 항목을 만든다 |
| `queue/`에 요청만 있음 | `pending` | 상한 안이면 `launching`을 기록하고 `run-task`를 띄운다 |

줄 순서가 규칙이다. `launching`은 이벤트로 판정하는 모든 줄보다 위에 있어, 실행기를 띄운 뒤 `started`가 오기 전에
`tick`이 다시 돌아도 같은 작업이나 같은 답으로 한 번 더 띄우지 않는다. `asked`와 `needs_interactive` 줄은 `exited`
줄보다 위에 있어, gate에서 멈춘 세션이 `exited`를 남겨도 `failed`가 아니라 `waiting`이나 `interactive`가 된다.
`launching`은 `tick`이 실행기를 띄우면서 `status.json`에 `launched_at`, `launch_attempts`와 함께 직접 기록하는 유일한 상태다. 나머지는 모두
이벤트에서 계산한다. 실행기를 띄우는 세 경우(`pending`, `resumable`, `dead`)는 모두 먼저 `launching`을 기록한다.

2분 재시도 때 늦게 뜬 첫 실행기와 새 실행기가 함께 있을 수 있다. 잠금을 먼저 잡은 쪽만 `started`를 남기고 실행한다.
30초 안에 잠금을 잡지 못한 실행기는 아무 이벤트도 남기지 않고 끝난다. 실행기는 자기를 띄운 `launched_at`을 받고, 잠금을 잡은 뒤
그 시각 뒤의 `started`가 이미 있으면(앞의 실행기가 이미 돌고 끝남) 아무 이벤트도 남기지 않고 끝난다. `gh`가 일시적으로 답하지
못하면(네트워크, 인증, 시간 초과) 그 작업은 이번 `tick`에서 판단하지 않는다.

잠금 확인: `tick`은 `run.lock`을 기다리지 않고 잡아 보고(non-blocking), 잡히면 바로 푼다. `run-task`는 잠금을 최대
30초까지 기다리며 잡는다. 그래서 둘이 같은 순간에 잠금을 건드려도 `run-task`가 실패하지 않는다. [리뷰]

## 9. What could be wrong (틀릴 수 있는 점)

- 팀 프로젝트가 명세를 HTML로 바꾸며 "bake는 명세 파일을 직접 해석하지 않는다"를 가정으로 두었다. 맞다: 그 프로젝트 adapter에는 `layout`, `specs_dir`, `artifacts`가 없어
  bake는 그 명세 파일을 읽지 않는다. `stage_map`의 명세 폴더 제외 규칙은 경로만 보므로 `.html`에도 맞는다
  [확인 2026-12-04: `$BAKE_HOME/adapters/<project>.json` 필드와 `lib/node/stagefile.ts` `linkArtifacts`, `artifactPatterns`].
- HTML spec(D119)의 블록 경계는 줄 단위 꼴에 기댄다. specifier가 블록 시작 태그와 필드를 한 줄에 몰아 쓰면 필드를 읽지 못한다. 그때 check는
  "필수 필드가 없다"를 내므로 조용히 틀리지는 않는다 [가정].

- 위임(D65)은 SKILL.md 문장과 doctor 줄로 유도할 뿐 강제하지 않는다. 실제 `claude`가 따르는지는 scratch 저장소에서 확인해 acceptance에
  남긴다. `Skill` 입력에 요청 문장이 `args`로 들어가는지(D57의 가정)도 그때 본다.
- 섞임 판정(D69, D70)은 추정 단계에 기댄다. 단계가 `?`이면 (b)가 잘못 울리거나 놓칠 수 있다. 프로젝트 adapter가 tasker를 slice가 아닌
  단계로 옮기면 (a)가 오탐한다.
- `needsCleanup`의 12시간(D71)은 감으로 정한 값이다. 오래 걸리는 작업이 정리 필요로 보일 수 있다.
- 활성화 점검(D77)은 settings 세 층만 읽는다. 관리자 정책 층(managed settings)이나 `--plugin-dir`, `--settings` 옵션이 결과를 바꾸는 경우는 보지 못한다. 그때는 `enabled` 줄이 실제와 다를 수 있다.
- D78–D89 이전의 SPEC은 한 번에 읽을 수 없었다: 209,315 bytes, 가장 긴 줄 5,024 bytes, 2,000 bytes를 넘는 줄 11개, §5 결정 표 행 76개, `docs/specs/*/spec.md` 5개가 26,996–46,745 bytes였다
  [확인 2026-11-12: `git show 24998a7:docs/SPEC.md` 에 `wc -c`, `awk length`, `grep -c '^| D[0-9]* |'`, 각 spec에 `wc -c`]. SPEC 459행부터 120줄을 한 번에 Read하면 Read 한도(25,000 tokens)를 넘어 실패했다
  [확인 2026-11-12: spec 작성 세션의 Read 결과]. 그래서 새 spec은 블록으로 쓴다(D78). SPEC 자체는 옮기지 않았다(D87).
- D86 이전에 spec 위치 계산은 `lib/node/commands/f0.ts:163@24998a7`, `lib/node/commands/task.ts:112@24998a7`, `lib/node/commands/f1.ts:497@24998a7` 세 곳에 같은 식으로 복사돼 있었고 모두
  `<specs>/<spec-id>/spec.md` 폴더 배치를 가정했다 [확인 2026-11-12: `git grep -n specs_dir 24998a7 -- lib/node/commands/`]. 평평한 배치(spec은 날짜 이름 파일,
  task는 다른 폴더)를 쓰는 프로젝트는 `artifacts` 정규식으로 쓰인 경로만 알아볼 수 있었고, 명령이 spec id로 파일을 찾아갈 수 없었다(D68).
- 관계 검사(D81)는 쓰인 참조만 본다. 관계를 아예 적지 않으면 통과한다. 줄이는 수단은 tasker와 reviewer의 전체 읽기와, 해시가 바뀐 블록의 기대는 쪽을
  보이는 것(D82)뿐이라 "관계를 잃지 않는다"는 "쓰인 관계를 잃지 않는다"로만 보장된다.
- 평평한 배치의 task 폴더 이름이 spec 파일 이름에서 `.md`를 뺀 값과 같다고 가정했다 [가정]. 다르면 그 프로젝트는 `{id}`로 task를 spec에 잇지 못해 D81의 task
  규칙(8)을 못 쓴다. 그 저장소에서 확인하지 않았다.
- 크기 경고 기준 2,000 bytes와 40,000 bytes(D81)는 2,000 bytes 넘는 SPEC 줄이 문제였다는 것 말고 근거가 없다 [가정]. 경고뿐이라 틀려도 막히지 않는다.
- show 조각(D83)을 받아도 에이전트가 spec 파일 전체를 다시 읽을 수 있다. 전체 읽기가 줄어드는지 재지 않았다.
- 절 형식 문서(D87)의 대체는 보이지 않는다. SPEC은 결정을 합친 사실을 문장으로만 적으므로 `main:` 참조가 합쳐진 결정을 가리켜도 오류가 나지 않는다.
- 사실 블록(D84)의 측정값은 그날의 값이고 검사기는 `source`의 날짜를 보지 않는다.
- `layout` 틀에서 만든 정규식(D86)이 손으로 쓴 `artifacts`보다 넓거나 좁을 수 있다. `layout`으로 옮긴 프로젝트의 작업 기록에 없던 `artifact` 줄이 생기거나
  있던 줄이 빠지고, spec 줄과 승인된 spec 수정 판정(D70)도 바뀔 수 있다. `bake adapter approve`가 지운 옛 정규식을 출력하지만 자동 비교는 없다.
- `layout`이 있으면 `/bake` 프로젝트에도 specifier가 쓰는 spec 파일에 `artifact` 줄이 `spec` 줄 옆에 생긴다. 진행 요약과 수정 판정에 문제없다고 보았지만
  확인하지 않았다 [가정].
- `layout`과 함께 남은 `specs_dir`이나 `artifacts`를 사람이 고쳐도 동작이 그대로다(D86). 세션 안에서는 알리지 않고 `bake doctor`와 `bake adapter validate`의 경고로만 보인다.
- SPEC 산문은 구현 묶음을 대문자 F와 0–4 숫자로 부른다. 블록 형식 spec에서 그렇게 쓰면 같은 번호의 실패 블록이 없을 때 끊긴 참조 오류이고(D81의 2번),
  있으면 엉뚱하게 이어진다. 그래서 bake의 블록 형식 spec은 "구현 묶음 1"처럼 숫자만 쓴다. `main:`으로 그 낱말을 가리키면 SPEC §6 표 행에 풀릴 수 있다.

- `run.record`가 받는 `SubagentStop` 입력에는 토큰 사용량이 없다 [외부: hooks 문서]. 토큰 수는
  `claude -p --output-format json`의 결과 줄에 있다: `usage`(`input_tokens`, `output_tokens`, `cache_read_input_tokens`,
  `cache_creation_input_tokens`)와 `total_cost_usd`, `num_turns` [확인 실제 무인 실행, 2.1.307]. 그래서 D28에 하루 토큰 상한
  `limits.daily_tokens`를 더했다.
- 0이 아닌 코드로 끝난 Bash 호출은 `PostToolUse`가 아니라 `PostToolUseFailure`로 오고, 출력은 `tool_response`가 아니라 `error`에
  있다 [확인 실제 `claude -p` 2.1.311, scratch 저장소에서 `bake handoff`가 exit 2로 멈췄을 때 `stage` 줄에 `blocked`가 없었다(D52)].
  그래서 `stage.detect`는 `PostToolUseFailure`도 받는다.
- transcript JSONL 형식은 공개 계약이 아니다 [외부: sessions 문서]. 지표의 근거로 쓰지 않는다.
- `-p`와 `--agent`를 함께 쓰는 동작은 확인하지 않았다. bake는 이 조합을 쓰지 않는다: 회귀·holdout 사례는 `claude plugin eval`이
  돌리고 [확인 `bake eval`, `bake eval --holdout`, `bake improve evaluate`를 실제로 실행], improver는 프롬프트에 지침을 넣은
  `claude -p`로 부른다.
- `claude -p --resume <session>`으로 멈춘 무인 세션에 gate 답을 넘기면 같은 세션이 이어서 진행한다 [확인 실제 무인 `/bake`:
  gate 답 뒤 같은 session id로 재개해 PR까지 갔다].
- `claude -p`에는 `AskUserQuestion`이 없다. 모델이 `ToolSearch`로 찾아도 나오지 않는다 [확인 실제 무인 실행]. 그래서 무인 gate는
  `bake ask`로 보낸다(D26). `/bake` 스킬과 무인 작업 프롬프트가 이를 지시한다.
- 사용자가 직접 입력한 슬래시 명령은 `PreToolUse`의 `Skill` 이벤트를 만들지 않는다. `UserPromptSubmit`의 `prompt`(입력 그대로)와
  mod `prompt.submit`의 `command.name`(플러그인 접두사가 붙은 이름)으로만 보인다. 그래서 사용자가 친 `/<skill>`의 진입 근거는
  `stage.prompt`다. 모델이 스킬을 스스로 부를 때만 `Skill` 이벤트가 오고, 그때 두 기록을 `lib/stage.ts`가 하나로 합친다
  [확인 spike S1, [history/2026-10-22-f0-spike.md](history/2026-10-22-f0-spike.md), 2.1.307].
- mod는 터미널 CLI 2.1.287, Desktop 2.1.286 이상에서만 동작한다 [외부: mods overview]. 이 PC의 Claude Code는
  그보다 높다 [확인 `claude --version`]. Claude Code를 내리면 pane이 사라진다.
- mod의 `tool.call` 이벤트는 도구 입력을 펼쳐 담는다. `Agent`는 `subagent_type`, `Bash`는 `command`, `Skill`은 `skill`이 있다.
  `AskUserQuestion`은 그 훅의 `await next(e)`가 답한 순간에 돌아오므로 대기 표시를 지우는 근거가 된다. 그래서 자기 세션 보기는
  단계와 대기 표시를 상태 파일에서 읽지 않는다(D18). 상태 파일에서는 시작할 때 `task_id`와 `pending_task`만 읽고(D45, D57), 자동 작업을 기다리는 동안에만 자기 이벤트마다 그 파일을 stat한다(D57) [확인 spike S2, 2.1.307].
- 서브에이전트 안에서 일어난 도구 호출도 메인 세션 mod에 온다. mod 이벤트에는 `agentId`, hook 입력에는 `agent_id`와 `agent_type`이
  붙어 메인 세션 호출과 구분된다. `lib/stage.ts`는 이 호출을 단계 판별에서 뺀다. 빼지 않으면 implementer 안의 `verify.sh`를
  verify로 오판한다 [확인 spike S3, 2.1.307].
- mod의 `Svg`는 터미널에서 그려지지 않는다. 터미널과 Desktop을 따로 그리는 코드 두 벌이 필요하다.
- mod는 샌드박스 없이 내 권한으로 돈다 [외부: mods overview]. bake 코드만 쓰므로 받아들인다.
- 단계는 추정값이다. 프로젝트 스킬의 직행 경로에서 메인 세션이 직접 구현하면 intake·triage 뒤의 첫 편집을 implement로 본다. 규칙이
  애매한 편집(gate 뒤의 편집 등)은 마지막으로 알던 단계에 `?`를 붙인다. `/bake`는 `bake stage` 알림과 행동 둘 다로 정한다(D39).
- launchd 사용자 에이전트는 설치할 때의 `PATH`를 plist에 담는다. 그 환경의 `claude`는 인증을 그대로 써서 무인 작업을 PR까지
  돌렸다 [확인 실제 launchd 실행].
- macOS 알림은 `osascript`로 보낸다. 보낸 알림은 모두 `$BAKE_HOME/notifications.jsonl`에 남는다. 알림 권한 창 없이 banner, 잠금 화면,
  Notification Center로 표시됐다 [확인 macOS 시스템 로그 `usernoted`].
- `WatchPaths`를 `queue/`에 걸면 새 파일이 생길 때 `tick`이 뜬다(`bake add` 뒤 약 10초 안에 `started`), `.wake`를 건드리면
  기다리던 작업이 2초 안에 시작했다 [확인 실제 launchd 실행]. launchd가 실행 중인 job을 다시 띄우지 않는다는 점과 짧은 시간의
  여러 변경이 누락되지 않는다는 점은 따로 확인하지 않았다. 틀려도 `tick.lock`, 끝나기 직전의 재검사, 15분 안전망이 있다.
- 잠금 fd는 `spawn`의 `stdio`로 perl helper에 넘기고, helper가 exec한 `claude`가 물려받는다. 실행기만 남아도, `claude`만 남아도
  잠금이 유지된다(D37) [확인 `test/lock.spec.ts`, 실제로 실행기만 죽였을 때 `running`, 둘 다 죽였을 때 `dead`].
- 작업 하나의 이벤트 기록에 실행기와 여러 hook이 동시에 덧붙일 때, 한 줄이 4KB보다 짧으면 줄이 섞이지 않는다는
  가정(`O_APPEND`)에 기댄다.
- `headless.guard`의 `continue: false`는 `claude -p` 세션을 1초 안에 끝낸다 [확인 실제 무인 실행]. 그래도 `asked`나
  `needs_interactive` 뒤에는 그 세션의 모든 도구 호출을 막는다.
- 이 PC에서는 서브에이전트 보고가 `SubagentHandback` 도구로 나가고 `SubagentStop.last_assistant_message`가 `null`이었다
  [확인 spike]. `review.record`는 둘 다 읽는다(D40). 판정 줄을 놓치면 PR이 열리지 않는다(안전한 쪽 실패).
- factory floor 보기는 `$.clock.every(10000)`로 `queue/`, `tasks/`, `inbox/`, `state/`, `answers/`의 수정 시각을 본다
  [외부: mods api]. 실제 창에서의 10초 갱신은 눈으로 확인하지 않았다. 안 되더라도 내 세션의 `turn.complete` 때 갱신된다.
- 대화 중 교정은 사람이 `/bake-note`를 부르거나 `/bake-retro`에서 후보를 골라야 교정이 된다(D55). 후보 판별은 글 패턴과 이벤트에 기대므로 놓치는 신호(모델이 글을 쓰는 중의 중단, 권한 대화상자 거절, 패턴에 없는 표현)가 있다.
- bake를 끈 세션(`claude plugin disable bake@bake`, local 범위로 설치하지 않은 프로젝트)에서는 교정이 남지 않는다.
- marketplace로 설치한 bake를 Desktop Code 탭 세션이 싣는다: hook이 상태를 쓰고 mod가 이벤트를 받았다 [확인 local 범위 설치 뒤
  Desktop 세션]. `claude plugin update` 뒤 새 세션은 새 버전을 싣는다. 이미 열린 세션은 `/reload-plugins`나 재시작이 필요하다.
  창에 붙지 않은 세션(누가 보고 있지 않은 세션)에는 그릴 곳이 없어 pane이 열리지 않는다(`$.ui.open`이 "no surface"를
  돌려준다). Desktop 창에 띄운 세션에서는 pane이 Svg로 그려졌다 [확인 화면 캡처, render log `surface: desktop`, `kind: svg`, mod 테스트].
- 모델은 단계 알림을 다른 명령과 `&&`로 이어 쓰기도 한다(`... && bake stage triage && bake route direct`). `lib/stage.ts`는
  Bash 명령을 `&&`, `;`, `|`로 나눠 앞에서부터 차례로 판별한다 [확인 실제 Desktop 실행에서 경로를 놓친 뒤 고침].
- 회사 코드를 두지 않는다는 원칙(D32)은 `/bake-note`가 코드 블록을 참조로 바꾸는 데 기댄다. 모델이 산문에 코드를 섞어 적으면
  걸러지지 않을 수 있다. 확인 단계(D35)에서 사람이 본다.
- 기록은 영구 보관이라 `runs.jsonl`, `stage-log.jsonl`, `reads.jsonl`, `notifications.jsonl`, `archive/`가 계속 커진다 [결정 2026-10-23: spec gate]. 지표(`gatherMetrics`)는 매번 `archive/`의 모든 달을 읽는다 [확인 `lib/node/tasks.ts:91-97` `metricTasks`]. 크기나 읽는 시간이 문제가 되면 그때 정한다.
- `tick.log` 자르기: `tick`이 같은 파일에서 뒤쪽 256KB만 남기고 잘라도, 다음 `tick`의 출력은 잘린 파일 끝에 붙고 빈 바이트가 생기지 않는다 [확인 2026-10-23: 실제 launchd, macOS 27.0.1, scratch `BAKE_HOME`, docs/acceptance.md D44 확인]. `tick`은 자르기를 맨 마지막에 하고 그 뒤에 출력하지 않는다.
- `collector.json`, `monitor.json`을 지우면 collector와 monitor가 이미 본 실패를 다시 새 실패로 보고 교정이나 inbox 항목을 다시 만들 수 있다 [가정]. 그래서 자동 정리 대상에서 뺐다.
- 작업이 없는 inbox 항목(승격 제안, 롤백 제안)은 병합 보관(§8)에 들어가지 않는다 [확인 `lib/node/commands/task.ts:409` `itemsForTask`]. `inbox/`에 계속 남는다 [결정 2026-10-23: spec gate 결정8, 옮기지 않음]. 열린 목록에서는 D99–D101로 닫혀 빠진다.
- D99의 (2)는 처음에 브랜치와 종류만 봐서, 한 브랜치에 생긴 서로 다른 `failed`(리뷰 판정 없음 뒤의 PR 생성 실패)가 앞의 실패를 닫을 수 있었다. 2026-11-20 prune 미리보기에서 vault-graph `rework-feat-jh-embedding-model-config`가 다른 실패에 밀려 닫힐 대상에 들었다 [확인 `bake inbox prune`]. D103이 원인을 키에 넣어 고쳤다.
- `bake remove --purge`는 `$BAKE_HOME`을 통째로 지운다(A20). 사람이 쓴 `docs/`, `holdout/`, spec도 함께 지워진다. 그래서 지우기 전에 사람의 결정으로 분류된 경로와 파일 수를 먼저 보여 준다 [결정 2026-10-23: spec gate]. 저장소 안의 `specs_dir`은 지우지 않는다.
- 회사 문서를 옮겨 적지 않는다는 규칙(D44)은 D32처럼 모델이 원문과 요약을 구분해 적는 데 기댄다. spec gate에서 사람이 본다.
- mod가 adapter를 `$.plugin.root + '/adapters'`에서 읽었다 [확인 `mod/register.ts:79@0a5d089`]. D43으로 adapter가 `$BAKE_HOME/adapters`로
  옮겨 간 뒤 pane은 모든 프로젝트에서 내장 그래프를 썼고, adapter `project`가 저장소 이름과 다르면 mod와 hook의 프로젝트 키가
  달랐다. D45 구현에서 `$BAKE_HOME/adapters`(또는 `BAKE_ADAPTERS_DIR`)로 고친다.
- 넘겨진 세션의 pane은 그 세션에 이벤트가 올 때까지 이전 단계를 보인다(D16에 타이머가 없음). 바로 보려면 `/bake-floor`를 연다.
- 프로젝트 스킬 세션의 자동 작업(D57)은 PR 없이 세션을 닫으면 `bake task end`를 잊은 대화형 작업처럼 factory floor에 남는다.
  같은 세션에서 프로젝트 스킬을 다시 시작해야 `abandoned`로 닫힌다. 작업 제목은 첫 프롬프트의 글이라 짧거나 흐릴 수 있다 [가정].
- D57의 `pushed` 줄은 `gh pr create`를 부른 때의 지금 브랜치다. `--head`로 다른 브랜치의 PR을 열면 브랜치가 틀린다 [가정].
- 프로젝트 스킬 세션의 pane에는 spec 줄이 없다(D57). 스킬이 쓰는 spec 경로를 bake가 모르기 때문이다. 필요하면 adapter 필드부터 정한다.
- mod가 자동 작업의 `task_id`를 hook보다 먼저 찾으면 못 찾고, 다음 자기 세션 이벤트에서 다시 읽는다 [가정]. 그 사이 pane은 자기 세션 상태를 그린다.
- 질문만 하고 끝난 프로젝트 스킬 실행의 `pending_task`는 남는다. 같은 세션에서 그 뒤 관계없는 편집이 그 제목으로 작업을 만들 수 있다 [결정 2026-10-30: 리뷰(받아들임, 다음 reset이 바꾼다)].
- 사람이 `bake task end`를 잊은 대화형 작업은 병합으로 보관되기 전까지(`pushed`가 없으면 계속) factory floor 목록에 남는다
  [결정 2026-10-23: spec gate, 시간 기준을 두지 않음]. 다른 세션의 작업을 지켜보는 범위를 관리하는 방법은 필요가 생기면 제안한다.
- 묶인 세션에서 workflow와 관계없는 대화가 `AskUserQuestion`이나 단계 규칙에 맞는 도구를 부르면 그 작업의 `stage` 줄이 바뀐다
  [가정]. 다른 일을 시작할 때는 `bake task unbind`나 새 `/bake`가 푼다.
- 넘겨받은 세션의 단계는 넘김 노트가 시키는 `bake stage` 알림에 기댄다. 첫 편집→implement 규칙은 `intake`, `triage`, `plan`에서만 돈다.
- 무인 실행의 sandbox는 specs 폴더 쓰기를 허용한다(D41). adapter `specs_dir`이 저장소를 가리킬 때 스킬이 `$BAKE_HOME/<project>/specs/<spec-id>/brief.md`에도 쓸 수 있는지는 확인하지 않았다 [가정]. 안 되면 무인 실행의 brief 위치(D46)를 다시 정한다.
- `bake-reviewer`는 Bash로 작업 트리를 바꿀 수 있다(D64). 프롬프트가 금지할 뿐 막는 장치는 없다.
- D58–D63은 프롬프트 지시다. 한 번의 실제 실행에서 모델은 wave 범위를 확인하고, 작업 하나인 wave를 직접 구현하고, `참고` 지적을 고치지 않았다 [확인 2026-11-05: 대화형 `claude` 2.1.318, scratch 저장소, docs/acceptance.md A109 확인]. reviewer가 `막음`을 낸 경우, 작업이 넷 이상인 wave, accept가 범위 밖 파일을 거절하는 경우는 실제로 돌리지 않았다 [가정].
- `experimental.cacheTtl`(D61)은 플러그인 에이전트 정의에서도 읽힌다 [확인 2026-11-05: 대화형 `claude` 2.1.318, reviewer transcript의 `cache_creation.ephemeral_1h_input_tokens` 98223, `ephemeral_5m` 0].
- 서브에이전트가 Edit할 때마다 spec.md가 디스크에 남는다고 본다. 세션이 강제로 끝날 때 마지막 Edit가 반영되는지는 확인하지 않았다 [가정].
- AskUserQuestion 한 번에 질문이 4개까지라는 상한은 도구 설명에서 읽은 것이다 [외부: AskUserQuestion 도구 설명]. 지금 Claude Code 버전에서 실행으로 확인하지 않았다. 상한이 다르면 design-first step 1의 나눠 묻기 기준(D47)을 고친다.
- `PostToolUseFailure` 입력의 `is_interrupt`는 hook 문서에서 읽은 것이다 [외부: hooks 문서]. 사람이 도구 실행 중에 멈췄을 때 이 이벤트와 필드가 실제로 오는지 실행으로 확인하지 않았다. 오지 않으면 `interrupt` 후보가 생기지 않을 뿐 다른 출처는 그대로다.
- Desktop이 `width`를 준 `Svg`를 그 폭 그대로 그리고 창을 넓혀도 키우지 않는지, 한 칸이 8px인지는 실제 Desktop에서 확인하지 못했다(A169) [가정]. 확인 전에는 `wide` 두 열의 왼쪽 폭(`ceil(480/8)+1`칸)이 어긋날 수 있다.
- Activity의 줄은 도구가 실행되기 전의 호출(`tool.call` pre)로 만들어, 사람이 거부했거나 실패한 Edit·Write도 줄과 `N files edited`에 센다(D144) [가정].
- Activity의 세부 줄은 이 세션이 본 도구 호출만이다. 다른 세션이 잡은 작업, 고른 작업, 다시 연 pane에는 단계 줄만 나온다(D144).

## 10. Acceptance criteria (완료 조건)

A1–A20는 모두 충족했다(2026-10-22, [acceptance.md](acceptance.md)). 개선 변경은 이 조건을 깨지 않아야 한다. A21–A30(D45)은 아직 확인하지 않았다.

첫 이정표(F0 + F2 최소판):

- A1. bake가 켜진 팀 프로젝트 세션(기능 worktree 포함)에서 `/bake-note`를 부르면, §7 형식의 파일 하나가 `$BAKE_HOME/<project>/corrections/`에 생긴다. 비밀값 패턴은 가려진 채 저장된다.
- A2. 서브에이전트가 끝나면 `runs.jsonl`에 `agent_type`이 담긴 줄 하나가 추가된다.
- A3. bake가 켜지지 않은 세션(bake를 설치하지 않았거나 끈 세션, local 범위로 설치하지 않은 프로젝트의 세션)에서는 bake hook 출력이 없고, `$BAKE_HOME`에 새 파일이 생기지 않는다. 팀 저장소의 `git status`에도 bake 파일이 나타나지 않는다.
- A4. `$BAKE_HOME`을 쓸 수 없거나 `node`가 없어도 hook이 작업을 막지 않는다.
- A5. `/bake-retro`에서 enum `Kind` 교정을 지목하면(D9), observer가 승격 층과 근거 교정 id를 담은 제안을 낸다. 승인한 내 층 변경만 반영되고, 프로젝트 층 변경은 승인 뒤 팀 프로젝트의 draft PR로만 나간다(D33). bake에는 PR 링크만 남는다.
- A6. `bake`로 연 세션에서 프로젝트 스킬이 specifier, spec-review gate, implementer, `tools/verify.sh`, reviewer를 지나면 Desktop mod pane의 다이어그램에서 현재 위치가 그 순서대로 옮겨 가고, 고른 경로(예: Design-first)가 표시되며, gate 동안에는 해당 단계에 사람을 기다린다고 표시되고 답한 뒤에는 그 표시가 사라진다.
- A7. core 코드와 프롬프트에 프로젝트 이름, 팀 스킬 이름, 프로젝트 경로가 없다(검사 스크립트로 확인). adapter가 없는 저장소에서도 `/bake-note`가 동작한다. core가 자기 이름(plugin manifest `name`)을 쓰는 것과, 그 이름을 `project`로 가진 adapter의 값은 프로젝트 이름으로 세지 않는다(D50).
- A8. observer는 지목되지 않은 1건짜리 non-blocker 교정에는 제안을 내지 않는다(D9).

F1:

- A9. push gate가 비밀값 패턴이 든 커밋을 찾으면 그 작업은 push되지 않고 inbox에 막는 항목이 생기며, 대기열의 다른 작업은 계속 진행된다.
- A10. 이번 실행에서 테스트가 하나도 돌지 않으면 커밋까지만 되고 push와 PR은 일어나지 않는다(D25).
- A11. 무인 실행의 `/bake`가 gate를 만나면 inbox에 질문이 생기고, `bake answer`로 답하면 같은 세션이 이어서 진행된다.
- A12. 무인 실행의 프로젝트 스킬이 사용자에게 묻는 순간이 오면 그 작업은 "대화형으로 넘김" 항목이 되고, `bake open`으로 연 대화형 세션에서 이어진다.
- A13. adapter가 없는 저장소에서 `/bake` 직행 경로가 adapter 초안 승인부터 PR까지 끝까지 돈다(D22).
- A14. 무인 실행에서도 `state/<session-id>.json`에 단계가 기록된다(D18).
- A15. 두 프로젝트를 합쳐 동시 작업이 2개일 때 세 번째 작업은 대기열에서 기다리고, 앞의 작업이 끝나면 1분 안에 시작된다(D28, D7). factory floor 보기는 대기 중인 작업과 막는 inbox 항목을 보여 주고, 막는 항목이 생기면 macOS 알림이 온다(D27).

- A16. 무인 실행에서 `headless.allowed_tools`에 없는 도구가 필요하면 그 호출은 실행되지 않고, 작업은 `interactive` 상태의 "대화형으로 넘김" 항목이 되며 세션이 멈춘다(D31).
- A17. `bake tick`을 두 번 겹쳐 불러도 같은 작업이 두 번 시작되지 않는다. `bake answer`로 답을 쓰면 다음 주기를 기다리지 않고 1분 안에 작업이 재개되고, 같은 답으로 두 번 재개되지 않는다. 실행기와 `claude`를 모두 강제로 죽이면 다음 `tick`이 그 작업을 `dead`로 판정하고, 실행기만 죽이면 `running`으로 둔다. `tick`이 상태 파일을 써도 `tick`이 다시 깨어나지 않는다(D7, §8.1).

F3:

- A18. 승격된 내 층 변경마다 회귀 사례가 있고, `claude plugin eval`로 통과한다. observer 에이전트 정의의 읽기 허용 범위에 `holdout/`이 없고, observer 실행 중 `PreToolUse` 읽기 기록에 `holdout/` 경로가 한 번도 나오지 않는다(D24).
- A19. gate 자동 승인 전환 제안에 D29의 하한 gate는 한 번도 나오지 않는다.

배포(D42):

- A20. `claude plugin install bake --marketplace <repo>` 한 줄로 설치되고, `bake setup` 뒤 터미널의 `bake`와 그 프로젝트의 launchd `tick`이 설치본으로 돈다. `bake remove --purge` 뒤에는 launchd 에이전트, `~/.local/bin/bake`, `$BAKE_HOME`, 설정의 bake 플러그인·marketplace 항목이 남지 않는다.

세션과 독립된 작업 기록(D45):

- A21. 대화형 `/bake` 세션에서 `bake task new "<title>"`을 부르면 `tasks/<task-id>/events.jsonl`이 생기고 그 안에 `created`, 그 세션의 `bound`, `stage` 줄이 이 순서로 있다. 그 세션의 `state/<session-id>.json`의 `task_id`가 그 id다. 이후 `bake stage <id>` 알림과 행동 규칙(triage 뒤 첫 편집→implement, `bake verify`, `bake handoff`)마다 `stage` 줄이 하나씩 붙는다(node 테스트, hook 입력 fixture).
- A22. 세션 B에서 `bake task bind <task-id>`를 부르면 B의 상태 파일이 기록의 마지막 단계(`waiting: false`)로 시작하고, 기록에 `bound(B)`가 붙는다. 그 뒤 세션 A의 단계 변화는 기록에 `stage` 줄을 만들지 않고, B의 단계 변화만 만든다(node 테스트).
- A23. 묶인 세션에서 `/bake`를 다시 입력하면 이전 작업 기록에 `unbound(reset)`가 붙고 intake `stage` 줄은 붙지 않으며, 상태 파일의 `task_id`가 `null`이 된다. `bake task unbind`는 `unbound(unbind)`를 남긴다(node 테스트).
- A24. 자기 세션 pane(mod 테스트, `claude plugin test`): (1) 묶인 세션은 기록의 마지막 `stage` 줄로 그린다. (2) 다른 세션이 묶고 `stage` 줄을 덧붙인 뒤, 넘겨진 세션에 자기 이벤트(`prompt.submit` 또는 `turn.complete`) 하나가 오면 새 단계와 맥락 줄 끝의 `held by another session`을 그린다(D128 전에는 `Continued in session <B의 앞 8자> · /bake-floor`). 자기 이벤트가 없으면 다시 그리지 않는다. 이 세션이 잡은 세션이면 그 줄이 없다. (3) 묶이지 않은 세션은 다른 세션에 열린 작업이 있어도 그림이 지금과 같고, `/bake-pane`을 부르기 전까지 `tasks/` 아래를 한 번도 읽거나 나열하지 않는다(`$.fs` 호출 경로 확인). (4) 프로젝트 스킬 세션이 intake·triage에 있는 동안은 그림이 지금과 같고 `tasks/`를 읽지 않는다. 그 뒤는 A99다(D57).
- A25. 자기 세션 보기는 `$.clock.every`를 부르지 않는다. `$.clock.every`는 factory floor 보기에서만 불린다. 묶인 작업의 수정 시각이 바뀌지 않은 이벤트에서는 그 기록을 읽지 않고 `$.ui.invalidate`도 부르지 않는다(mod 테스트, `$.fs` 호출 수 확인).
- A26. factory floor 보기는 대화형 작업을 목록에 넣고, 작업마다 기록의 마지막 단계, 잡은 세션, 대기 여부를 그린다. `status.json`이 없는 대화형 작업은 `manual`로 보인다. 마지막 줄이 오래된 대화형 작업도 `ended`가 없고 보관되지 않았으면 보인다. 어떤 작업의 `events.jsonl`에 줄이 붙으면 다음 10초 회차에 다시 그린다. floor의 타이머는 지금의 10초 하나뿐이다(mod 테스트).
- A27. `bake tick`은 대화형 작업에 `manual`을 쓰고 막는 inbox 항목을 만들지 않는다. `bake task end <id> pr --branch b --pr u` 뒤 PR이 병합되면 보관하고, `ended abandoned`면 다음 `tick`에서 보관한다(node 테스트, `gh` 가짜). 무인 실행: `BAKE_TASK_ID`로 묶인 세션의 단계 변화가 그 작업 기록에 `stage` 줄로 붙고, `computeStatus`의 결과는 `stage` 줄이 없을 때와 같다. A11, A14, A16, A17 테스트가 그대로 통과한다.
- A28. 실제 `claude`로 scratch 저장소에서: Desktop 세션 A가 `/bake`를 design-first로 spec-review까지 진행하고, 새 세션 B에 브리프를 넘겨 B가 `bake task bind`와 `bake stage implement`를 부른다. (1) A에서 `/bake-floor`를 열면 20초 안에 그 작업이 implement와 세션 B로 보인다. (2) A에 프롬프트 하나를 보내면 A의 자기 세션 pane이 implement와 맥락 줄 끝의 `held by another session`을 보인다(D128 전에는 `Continued in session <B의 앞 8자> · /bake-floor`). 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.
- A29. mod는 `$BAKE_HOME/adapters`(또는 `BAKE_ADAPTERS_DIR`)의 adapter로 프로젝트 키와 그래프를 정한다. adapter `project`가 저장소 이름과 다른 fixture에서 mod와 hook이 같은 `tasks/` 폴더를 본다(mod 테스트).
- A30. 제약: `npm run check`(타입 검사, node 테스트, mod 테스트, `bake check-core`)가 통과한다. hook은 `$BAKE_HOME`을 쓸 수 없거나 기록이 깨져 있어도 exit 0이고 출력이 없다(A4 테스트에 새 경로 추가). `lib/record/fold.ts`와 바뀐 `lib/stage.ts`, `lib/view/`, `lib/draw/`는 node 내장 모듈을 import하지 않는다. 단계 판별 규칙은 `lib/stage.ts` 밖에 없다. 새 데이터는 `$BAKE_HOME` 밖에 쓰이지 않는다. A1–A20의 기존 테스트가 모두 통과한다.

spec 폴더의 하위 폴더(D44):

- A31. `bake spec new <slug>`가 끝나면 `<spec dir>/research/`와 `<spec dir>/tasks/`가 디렉터리로 있다. user 모드와 `specs_dir` 모드 둘 다(`test/spec-folder.spec.ts`).

spec 작성 중단 대비(D46):

- A32. `bake spec new`의 출력 JSON에 `brief`가 있고 값은 `$BAKE_HOME/<project>/specs/<spec-id>/brief.md`다. `specs_dir`이 저장소를 가리켜도 같다(`test/spec-folder.spec.ts`). `bake spec new`는 brief 파일을 만들지 않는다.
- A33. `bake spec new --task <id>` 뒤 `bake task bind <id>`의 출력은 첫 줄 `task: <id>`, 둘째 줄 `spec: <spec-id>`다. `spec` 줄이 없는 작업의 출력은 한 줄이다. hook이 읽는 묶기 결과(`_task`)는 두 경우 모두 지금과 같다(`test/task-command.spec.ts`, 기존 stage fixture).
- A34. (D47) `gateProposals`는 interview 답 12개가 모두 추천안이어도 interview `auto-approve` 제안을 내지 않는다. slice는 지금처럼 제안한다(`test/gate-retro-metrics.spec.ts`).
- A35. (D47) adapter `gates.auto_approve`에 interview가 있어도 `bake gates check interview`는 `ask`(exit 1)다. `bake gates accept interview`는 0이 아닌 코드로 끝나고 adapter와 `gates-enabled.json`이 바뀌지 않는다. `bake gates revert interview`는 성공한다(`test/retro.spec.ts`).
- A36. (D49) `parseVerdict`: `판정: Ready to merge`와 `수용 근거: 2/3`이 함께 있으면 `ready`가 false, `수용 근거: 3/3`이면 true, `수용 근거: 해당 없음`이나 줄이 없으면 지금과 같은 결과다. 형식이 깨진 줄(`수용 근거: 모름`)이면 `ready`가 false다. 장식 문자(`` ` ``, `-`, `*`)가 붙은 줄도 읽는다(`test/gate-retro-metrics.spec.ts`).
- A37. `agents/bake-specifier.md`는 (1) 뼈대를 먼저 Write하고 (2) 절마다 Edit로 저장하고 (3) spec.md가 있으면 미완 절만 쓰라고 지시하며, 미완 표시 문자열 `<!-- bake: pending -->`가 스킬과 에이전트에 똑같이 적혀 있다(검사: 두 파일에서 같은 문자열 grep).
- A38. `skills/bake/SKILL.md`: design-first step 2의 문장이 A31 동작과 맞고, dispatch 전에 brief를 쓰라는 지시와 이어 쓰기 dispatch 조건이 있다. "Hand over to another session"이 `bind`의 `spec:` 줄과 `bake paths`의 `specs`로 spec 폴더를 찾고, 넘김 없이 끝난 세션은 `bake task list`로 작업을 찾게 한다. Gates 절의 `gates check` kind 목록에 interview가 없다(D47). §5 step 5에 user 모드의 spec 요약(문제, 결정과 이유, 수용 조건과 근거, 검증과 리뷰 한 줄씩)과 홈 절대 경로 금지가 있고, §6 Report에 spec 요약을 넣었는지 한 줄이 있다(D48). `skills/bake-retro/SKILL.md`에 `bake gates propose` 단계가 있다(D47)(문서 검토, spec gate 뒤 reviewer).
- A39. (D49) `agents/bake-reviewer.md`가 수용 조건마다 근거를 적고, 근거 없는 조건이 있으면 `Changes required`, 셋째 줄 `수용 근거:` 형식을 지시한다. `수동` 조건이 k에 어떻게 들어가는지 적혀 있다(문서 검토, spec gate 뒤 reviewer).

- A40. (D46) 실제 `claude`로 scratch 저장소에서: design-first `/bake`의 spec 단계에서 specifier가 절 두세 개를 쓴 뒤 세션을 끝낸다. 새 세션에서 `bake task bind <id>`로 이어 가면 끝난 절은 바뀌지 않고 첫 미완 절부터 채워진다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.
- A41. 제약(D46–D49): `npm run check`가 통과한다. `lib/gates.ts`와 `lib/review.ts`는 node 내장 모듈을 import하지 않는다. core 파일에 프로젝트 이름이나 팀 스킬 이름이 없다(A7). 새 데이터는 `$BAKE_HOME` 밖에 쓰이지 않는다(brief 포함). 무인 실행의 허용 명령 목록(D38)이 바뀌지 않는다(`test/headless.spec.ts` 그대로 통과). 새 adapter 필드가 없다. A1–A30의 기존 테스트가 모두 통과하고, 특히 A10, A13, A19가 유지된다.

core 검사와 자기 adapter(D50):

- A42. node 테스트(`test/retro.spec.ts`, 임시 `BAKE_HOME`의 adapter 폴더):
  1. `project`가 `BAKE_ROOT/.claude-plugin/plugin.json`의 `name`과 같은 adapter(`skill`, 흔하지 않은 `git.base`, `match.remote` 포함)만 있으면 `forbiddenNames()`에 그 adapter의 값이 하나도 없고, `bake check-core`가 exit 0이다.
  2. 같은 폴더에 다른 프로젝트 adapter(예: `project` "app", `skill` "team-flow")를 더하고 core 파일에 "team-flow"를 적으면 `bake check-core`가 exit 1이고 `names "team-flow"`를 출력한다.
  3. manifest를 읽을 수 없으면(없거나 깨짐) 자기 adapter의 이름도 금지된다(core에 그 이름이 있으면 exit 1).
  4. 기존 A7 테스트가 그대로 통과한다.
  5. 이 저장소에서 `$BAKE_HOME/adapters/bake.json`이 있는 채로 `npm run check`가 exit 0이다(실제 실행, 결과를 `docs/acceptance.md`에 기록).

spec과 task 파일 형식(D51):

- A43. node 테스트 `test/file-format.spec.ts`:
  1. §4.4.2의 spec 절 배열이 `Problem, Intent, Non-goals, Design, Decisions, Failure and boundary behavior, What could be wrong, Acceptance criteria, Open decisions` 9개이고, `agents/bake-specifier.md`의 번호 목록에서 읽은 절 이름 배열과 길이, 순서, 글자가 같다.
  2. §4.4.2의 task 항목 배열이 `id, title, goal, files, blockers, acceptance, checks, done-when` 8개이고, `agents/bake-tasker.md`의 번호 목록에서 읽은 항목 이름 배열과 같다.
  3. 한쪽 목록에서 `Intent`나 `goal`을 지운 fixture 문자열로 비교 함수를 부르면 실패를 돌려준다.
  4. §4.4.2가 없는 SPEC 문자열이면 비교 함수가 "SPEC §4.4.2 not found"로 실패한다.
  5. `skills/bake/SKILL.md`의 design-first implementer dispatch 문단에 `goal`이 있다.
  6. 이 형식보다 먼저 쓴 spec과 task 파일은 바뀌지 않고, 그때의 `lib/taskrecord.ts`(D117 뒤로는 `lib/record/`)는 바뀌지 않는다(구현 커밋의 `git diff --stat`으로 확인).

되돌아가는 흐름과 작업 자료(D52, D53):

- A44. node 테스트 `test/flows.spec.ts`: §4.6.1의 R1–R7을 내장 adapter로 이벤트 순서대로 돌리면 각 줄의 pane 글이 나온다(`paneModel`).
  R2의 둘째 리뷰는 `step`이 review이고 그 줄 note가 `round 2`다. 되돌아간 단계에 다시 이르면 `rework`가 null이다.
- A45. node 테스트: `graph.rework`가 있는 adapter에서 목록 밖의 되돌아감은 `uncertain`이고, 목록이 없는 adapter(팀 스킬 adapter)에서는
  아니다. `/bake` 진입(reset)은 `rework`, `rounds`, `blocked`를 지운다. spec 폴더나 `.bake` 아래 파일 Edit는 단계를 옮기지 않는다.
- A46. node 테스트: `stage` 줄의 `rework`, `rounds`, `blocked`를 `foldRecord`가 읽고, 이어받는 세션은 `blocked`와 `waiting` 없이 시작한다.
- A47. node 테스트(가짜 `gh`): 열린 PR이 있는 브랜치의 `bake handoff`는 `gh pr create`를 부르지 않고 그 PR 주소를 출력한다.
- A48. node 테스트: `paneResources`가 작업 기록에서 작업 폴더, spec 폴더(`spec.md`, `brief.md`, `tasks/`), 브랜치, PR을 만들고,
  `specs_dir`이 있으면 spec과 `tasks/`는 저장소 쪽, brief는 `$BAKE_HOME` 쪽이다. 기록에 없는 자료는 없다.
- A49. mod 테스트: 작업에 묶인 Desktop pane은 Svg 아래 PR `Link`와 경로 복사 `Button`을 그리고, 터미널은 `file://` `Link`를 그린다.
  끝난 작업에 묶인 세션이 그 뒤 단계를 옮기면 pane이 그 단계를 그린다.
- A50. `skills/bake/SKILL.md`가 되돌아갈 때의 `bake stage` 알림, 재리뷰 전 `bake stage review`, 3회 넘은 리뷰의 gate 질문,
  PR 뒤 수정 절차를 지시한다. `npm run check`가 통과한다.

pane의 spec 줄, 복사 알림, 칩, 명령 응답(D54). 근거는 `docs/specs/2026-10-29-pane-artifacts-spec-title/spec.md` 8절이다.
node 테스트는 `test/view.spec.ts`와 `test/draw.spec.ts`, mod 테스트는 `mod/tests/task.test.ts`(테스트 world의 env는 `BAKE_HOME=/h`, `HOME=/u`)에 둔다.

- A51. node 테스트: `shortPath('/u/.bake/x', '/u')`는 `~/.bake/x`, `shortPath('/u', '/u')`는 `~`, `shortPath('/ux/a', '/u')`와
  `shortPath('/u/a', '')`는 입력 그대로다. `copyNotice`는 성공 path에 `Copied Spec path: ~/…`, 성공 copy에 `Copied Branch feat/x`,
  실패에 `Could not copy (refused). Spec: ~/…`, reason 없는 실패에 `(error)`를 만든다.
- A52. mod 테스트: 작업에 묶인 Desktop pane에서 `resource-1`(Spec)을 누르면 `ui.copy`가 절대 경로 `/h/repo/specs/<id>/spec.md`를 받고,
  그 뒤 toast 글이 `Copied Spec path: /h/repo/specs/<id>/spec.md`다(경로가 HOME `/u` 밖이라 줄이지 않는다).
- A53. mod 테스트: `ui.copy`가 `{ isCopied: false, reason: 'no-clipboard' }`면 toast가 `Could not copy (no-clipboard). Spec: …`이고,
  `ui.copy`가 deny(throw)하면 `Could not copy (error). …`이다. 두 경우 모두 press가 예외 없이 끝나고 pane은 다시 그려진다.
- A54. node 테스트 `resourceChip`: Spec, Brief, Tasks, Task record, 브랜치, PR과 그 밖의 path의 배지, 색, 이름, 보조 글.
  mod 테스트: Desktop pane의 자료 묶음은 `marginTop: 'md'`인 세로 `Box` 안에 `Files` 머리와 `files-list` 세로 `Box`(`alignItems: 'stretch'`,
  `gap: 'xs'`, `flexWrap` 없음)가 있고, 그 안에 자료마다 `borderStyle: 'round'`인 `chip-<i>` Box가 있다. 칩은 `paddingY: 0`, `borderColor: 'gray'`(흐린 테두리는 어두운 테마에서 보이지 않았다)이고 테두리 있는 Box를 품지 않는다. 칩 안에 배지 글(색, `semibold`), `resource-<i>` plain 버튼
  (PR은 Link), 동작 Box가 있다. D128 (9)부터 동작 Box는 `display: 'none'` 없이 늘 그리고, 칩은 `flexWrap: 'wrap'`이다(목록과 묶음 Box는 여전히 감싸지 않는다). `copy-<i>`를 눌러도 `resource-<i>`와 같은 복사와 알림이 난다.
  터미널 pane의 자료 트리는 바뀌지 않는다(A49의 터미널 확인이 그대로 통과).
- A55. node 테스트 `specTitle`: `# 제목\n\n## 1. Problem`에서 `제목`. 앞뒤 공백과 겹친 공백을 줄인다. `## 1. Problem`만 있으면 null.
  펜스 코드 블록 안의 `# x`만 있으면 null. 첫 `## ` 뒤의 `# x`는 null. `#제목`(공백 없음)과 `#` 하나뿐인 줄은 null.
- A56. node 테스트: `ctx.spec`이 있는 `paneModel`의 `renderLines`는 제목 줄 다음 줄이 `Spec: <spec 제목>`이고 그 다음 줄이 `Task: …`다.
  `cols`보다 긴 제목은 한 줄로 `…`에서 끝난다. `renderSvg`는 같은 글을 Task 글보다 위(y가 작음)에 그린다. `ctx.spec`이 null이거나
  ctx가 없으면 spec 줄이 없고, 그 경우 `renderLines` 결과는 이 변경 전과 같다(기존 render 테스트 통과).
- A57. mod 테스트: spec이 있는 작업에 묶인 pane은 spec.md 첫 `# ` 줄의 글로 `Spec: …`를 그린다. spec.md가 없거나 `# ` 줄이 없으면
  `Spec: <spec-id>`를 그린다. spec이 없는 작업은 spec 줄이 없다.
- A58. mod 테스트: spec.md의 mtime이 그대로면 자기 이벤트가 여러 번 와도 `read <spec.md 경로>`가 한 번이다. 파일 글과 mtime을 바꾸면
  다음 자기 이벤트에서 한 번 더 읽고 새 제목을 그린다.
- A59. mod 테스트: 작업에 묶이지 않은 세션은 `/specs/`가 든 경로를 stat하거나 읽지 않는다(A24(3)과 같은 방식).
- A60. mod 테스트: `$.command.run({ command: 'bake-pane' })`의 결과 `text`가 `bake pane opened`이고, `bake-floor`는
  `bake floor opened: <n> tasks, <m> inbox items`다. `ui.open`이 `isPlaced: false`면 `waiting for room`, deny(throw)하면
  `could not open:`으로 시작하는 `text`다.
- A61. 수동(실제 Desktop, scratch 저장소): 묶인 작업의 pane에서 자료 버튼을 누르면 toast가 뜨고, 자료 묶음에 위 여백과 버튼 사이 간격이
  보인다. 결과를 `docs/acceptance.md`에 남긴다.
- A62. 수동(실제 Desktop): `/bake-pane`과 `/bake-floor`가 "no command.run hook answered it" 대신 D54(4)의 한 줄을 찍는다.
  결과를 `docs/acceptance.md`에 남긴다.
- A63. 문서: 이 SPEC에 D54가 있고, D53의 읽기 제한 문장이 spec.md 예외를 말하며, §4.6에 spec 줄과 복사 알림이 있고, §10에 A51부터
  이 수용 조건이 있다. §12는 "없음"이 아니고 self-improvement 제안 한 항목(단계 1–3, 바꿔야 할 결정 D8·D47·D10과 `lib/headless.ts` 범위,
  D23·D24, 제안 spec 경로)을 담는다.
- A64. 범위: 구현 커밋들의 `git diff --stat 71c882f`에 `hooks/`, `lib/node/`, `lib/headless.ts`, `lib/metrics.ts`, 그때의 `lib/taskrecord.ts`(D117 뒤로는 `lib/record/`),
  `skills/bake-note/`, `skills/bake-retro/`가 없다(self-improvement 구현 없음, 작업 기록 형식 그대로).
- A65. 호환: `npm run check`(타입 검사, node 테스트, mod 테스트, `bake check-core`)가 통과하고, 완료 조건 A1–A20과 기존 A49, A24(3)
  테스트가 고치지 않은 채 통과한다.

교정 후보 포착(D55). 근거는 `docs/specs/2026-10-29-self-improve-candidates/spec.md` 8절(A-1–A-22를 같은 순서로 A66–A87)이다.
아래 "spec 4.n"과 "spec 결정n"은 그 spec의 절과 결정이다.

순수 함수(`lib/candidate.ts`):

- A66. node 테스트 `promptSignal`: `아니 그거 말고 enum으로`, `하지마`, `그건 잘못됐어`, `No, use the adapter`, `don't push yet`, `stop`, `revert that`은 패턴 이름을 돌려준다.
  `에러가 아니라 경고야`, `좋아 계속해`, `now add tests`, `notice the log`, 빈 글은 `null`이다.
- A67. node 테스트 `skipPrompt`: `/bake`, `/bake-note 아니야`, `  /bake-retro`, `Answer to your question: no`는 true다. `headless`가 true면 어떤 글이든 true다. `/team-flow 아니` 와 `아니 다시 해`는 false다.
- A68. node 테스트 `shortText`: 펜스 코드 블록은 `[code omitted: see refs]`, `ghp_` 토큰은 `[REDACTED:GitHub token]`, HOME(`/u/x`) 아래 경로는 `~/…`로 바뀐다.
  공백은 한 칸으로 줄고, 201자 이상 글은 200자(마지막 `…`)다. 200자 이하 글은 줄이지 않는다.
- A69. node 테스트 `gateCandidates`: 추천 `A (Recommended)`에 답 `B`, 답이 선택지 밖의 글인 경우 각각 후보 하나(key `gate:<tool_use_id>:<번호>`).
  답이 추천과 같거나, 추천이 없거나, 답이 `null`이면 후보가 없다. 질문 둘 중 하나만 다르면 후보 하나다.
- A70. node 테스트 `reworkCandidates`: `rounds`가 `{ "review>implement": 2 }`이고 `seen`이 비었으면 회차 1, 2의 후보 둘. `seen`에 회차 1 key가 있으면 회차 2 하나.
  `rounds`가 비었으면 없다. `task_id`가 다르면 key가 다르다.
- A71. node 테스트 `reviewCandidate`: `판정: Changes required`와 `판정: Ready to merge`+`수용 근거: 2/3`은 후보를 만든다(key `review:<agent_id>`, `run_id` 있음). `판정: Ready to merge`(+`수용 근거: 3/3`)는 null이다.
- A72. node 테스트 `openCandidates`: triage 줄(`noted`, `dropped`)이 있는 후보는 빠지고, 같은 key의 후보가 둘이면 먼저 쓴 줄 하나만 남는다. 결과는 최신순이다.

hook(`test/hooks.spec.ts`, 임시 `BAKE_HOME`과 git 저장소, `hooks/candidate-record.ts`를 stdin JSON으로 실행):

- A73. `UserPromptSubmit` `아니 그 파일 말고 ghp_<36자>`를 넣으면 `candidates.jsonl`에 한 줄이 생기고, 그 줄은 spec 4.3의 필드(`id`, `at`, `project`, `session_id`, `task_id`, `stage`, `uncertain`, `source: "prompt"`, `signal`, `key`, `text`, `refs`)를 가지며 `text`에 토큰 원문이 없다.
  `/bake-note 아니` 와 `좋아`는 줄을 만들지 않는다. `BAKE_HEADLESS=1`이면 `아니 다시 해`도 줄을 만들지 않는다.
- A74. `PostToolUse(AskUserQuestion)`에 추천과 다른 답이 있으면 `source: "gate"` 한 줄, 같은 입력을 다시 넣어도 줄이 늘지 않는다. `agent_id`가 있는 입력은 줄을 만들지 않는다.
- A75. `bake:bake-reviewer`의 `PreToolUse(SubagentHandback)`(`판정: Changes required`) 뒤 같은 `agent_id`의 `SubagentStop`이 와도 `source: "review"` 줄은 하나다. 다른 `agent_type`은 줄을 만들지 않는다.
- A76. `PostToolUseFailure`(`tool_name: "Edit"`, `is_interrupt: true`, `file_path`가 저장소 안)는 `source: "interrupt"` 한 줄과 저장소 상대 경로 `refs` 하나를 만든다. `is_interrupt`가 없거나 false면 줄이 없다.
  `hooks/hooks.json`의 `PostToolUseFailure`에 matcher `*`로 `candidate-record.ts`가 연결되어 있다.
- A77. 상태 파일에 `rounds: { "review>implement": 1 }`인 세션의 `Stop`은 `source: "rework"` 한 줄을 만들고, 두 번째 `Stop`은 줄을 더하지 않는다. `rounds`가 2가 된 뒤의 `Stop`은 한 줄을 더한다.
  이 hook은 상태 파일, `gates.jsonl`, `reviews/`, `stage-log.jsonl`, `corrections/`를 만들거나 바꾸지 않는다(실행 전후 파일 목록과 내용 비교).
- A78. 수동(실제 `claude`, scratch 저장소): 도구 실행 중 사람이 멈추면 `interrupt` 후보가 생기는지 확인하고 결과(생김/안 생김, Claude Code 버전)를 `docs/acceptance.md`에 남긴다. 안 생기면 SPEC §9 항목을 결과로 바꾼다.
- A79. 실패: `BAKE_HOME`이 쓸 수 없는 경로이거나 입력이 `not json`이면 exit 0, 출력 없음. `candidates.jsonl`이 읽을 수 없는 파일(권한 000)이면 exit 0이고 파일이 바뀌지 않는다.

회고 명령(`test/retro.spec.ts`):

- A80. `bake retro candidates`는 열린 후보 수와 최신순 최대 30개를 JSON으로 출력하고, 아무 파일도 만들거나 바꾸지 않는다. 열린 후보가 없으면 `{"open":0,"shown":[],"recent":[]}`와 같은 값이다.
- A81. `bake retro triage <id> --noted <correction-id>`는 `candidate-triage.jsonl`에 `outcome: "noted"`와 `correction_id` 한 줄을 덧붙이고, 그 뒤 `bake retro candidates`에 그 후보가 없다. `--drop`은 여러 id에 `dropped` 줄을 하나씩 덧붙인다.
- A82. `bake retro triage`에 없는 후보 id, 이미 닫힌 id, `corrections/`에 없는 교정 id 중 하나라도 있으면 exit 1이고 `candidate-triage.jsonl`이 바뀌지 않는다.
- A83. 무인 정책: `BAKE_HEADLESS` 정책 검사에서 `bake retro candidates`, `bake retro triage`는 지금처럼 거부된다(`HEADLESS_BAKE` 그대로).

문서와 범위:

- A84. 문서: `docs/SPEC.md`에 spec 4.6의 변경이 모두 있다. D8에 `candidate.record` 단서와 고친 이유, §5 끝에 D55, §4.4와 §4.4.1에 두 파일, §6 Hook names와 §6.1에 `candidate.record`, §9의 두 항목, §10에 A66부터 이 조건들, §12 1단계 "구현했다".
  `skills/bake-retro/SKILL.md`에 "Candidates" 단계가 Prepare 앞에 있고, `bake retro candidates`, `bake note`, `bake retro triage`를 그 순서로 부른다. Prepare 단계는 Candidates에서 쓴 교정 id마다 `bake retro prepare`에 `--nominate <id>`를 붙인다고 적는다(spec 결정15).
- A85. 범위: 교정 후보 구현 커밋들(같은 브랜치의 D56 커밋 `ed2171a`, `323dde1`은 빼고, `git diff --stat c8ea43d db67a78`)에 `lib/stage.ts`, `lib/node/stagefile.ts`, `lib/gates.ts`, `lib/review.ts`, `lib/node/reviews.ts`, `hooks/review-record.ts`, `hooks/stage-prompt.ts`, `hooks/stage-detect.ts`, `hooks/retro-remind.ts`, `lib/correction.ts`, `lib/node/corrections.ts`, `lib/headless.ts`, `lib/metrics.ts`, `agents/`, `mod/`가 없다.
- A86. core: `bin/bake check-core`가 `ok`다(새 파일에 프로젝트 이름, 팀 스킬 이름, 프로젝트 경로가 없다. A7).
- A87. 호환: `npm run check`가 통과하고, 완료 조건 A1–A20과 기존 `test/hooks.spec.ts`, `test/retro.spec.ts`, `test/gate-retro-metrics.spec.ts`, `test/flows.spec.ts`의 테스트가 고치지 않은 채 통과한다.

질문 하나로 이해되는 gate 질문(D56). 테스트는 `test/questions.spec.ts`에 둔다.

- A88. node 테스트: `skills/bake/SKILL.md`의 Gates 절이 질문 본문에 무엇을 정하는지, 배경, 답이 바꾸는 것을 넣고, 대화나 spec에서 붙인 이름은 처음 나올 때 괄호로 뜻을 쓰고, 질문 앞 대화 문단에 배경을 두지 않도록 지시한다.
- A89. node 테스트: `agents/bake-specifier.md`의 9번 Open decisions 항목과 SPEC §4.4.2의 Open decisions 행이 질문마다 배경과 답이 바꾸는 것을 요구한다. `test/file-format.spec.ts`가 고치지 않은 채 통과한다.
- A90. 문서와 호환: SPEC §5에 D56이 있고, `npm run check`가 통과한다.

의도 반영(spec 결정16–18, spec 8절 A-23–A-26). A88–A90은 D56이 쓴다.

- A91. node 테스트 `describeCandidate`: 다섯 출처마다 spec 4.3의 `summary` 문장을 만든다. `stage`가 `null`이면 stage 부분이 빠진다. 비밀값은 `[REDACTED:<이름>]`으로 가려지고 120자를 넘지 않는다.
- A92. hook 테스트: A73–A77에서 생긴 줄마다 비어 있지 않은 `summary`가 있다(예: rework 줄은 `review에서 implement로 되돌아갔다(1회째)`).
- A93. node 테스트 `improvementChain`과 `bake retro candidates`: `noted` 후보 둘(교정 하나는 `status: promoted`와 `promoted_to`, 하나는 `open`), `dropped` 후보 하나가 있으면 `recent`는 noted 둘만 최신순으로 담고, 각각 `summary`, `correction_id`, `correction_status`, 승격된 쪽만 `promoted_to`를 가진다. 교정 파일이 없으면 `correction_status: "missing"`이다. 명령은 파일을 바꾸지 않는다.
- A94. `skills/bake-retro/SKILL.md`에 "지난 개선" 목록과 보고의 "문제 → 교정 → 개선" 줄 형식이 있다.

프로젝트 스킬 세션의 자동 작업(D57).

- A95. node 테스트(hook 입력 fixture): `skill`이 있는 adapter에서 한 prompt `/<skill> fix login\nmore`(두 줄)는 상태 파일의 `pending_task`를
  `fix login`으로 두고 작업을 만들지 않는다. 단계가 intake·triage에 머무는 동안에도 만들지 않는다. 처음 implement로 옮기는 이벤트에서
  `tasks/<id>/events.jsonl`에 `created`(`auto: true`, 제목 `fix login`), 이 세션의 `bound`, implement `stage` 줄이 이 순서로 생기고,
  상태 파일의 `task_id`가 그 id, `pending_task`가 `null`이다. 제목 없는 `Skill` 호출은 adapter `skill` 이름을 제목으로 쓴다.
  질문 하나(interview)나 Explore 에이전트(research)에서는 작업이 생기지 않는다. 작업을 만든 hook의 상태 파일 쓰기가 사라져도 다음 hook은
  같은 작업에 묶고 `created`를 다시 쓰지 않는다.
- A96. node 테스트: 다음에는 작업이 생기지 않는다. adapter에 `skill`이 없는 저장소(내장 `/bake`), `BAKE_TASK_ID`가 있는 무인 실행,
  이미 묶인 세션, reset 없이 첫 편집을 한 세션. `bake task new` 결과로 묶인 세션은 `pending_task`가 `null`이 된다.
- A97. node 테스트: 자동 작업을 잡은 세션에서 새 reset이 오거나 `bake task new`로 다른 작업에 묶이면 `unbound`와 `ended abandoned`가
  붙는다. 그 작업에 `pr` 줄이 있으면 `unbound`만 붙는다. `bake task new`로 만든 작업은 A23 그대로 `unbound(reset)`만 붙는다.
  `computeStatus`는 PR이 닫힌 자동 작업을 보관하고, PR이 닫힌 `bake task new` 작업은 보관하지 않는다.
- A98. node 테스트: 자동 작업을 잡은 세션의 `gh pr create` 결과(서브에이전트 호출 포함)에 PR 주소가 있으면 `pushed`(지금 브랜치)와
  `pr` 줄이 붙고, 같은 주소의 두 번째 결과는 줄을 더하지 않는다. `bake handoff` 결과, 잡지 않은 세션, `bake task new`로 만든 작업은
  줄을 더하지 않는다.
- A99. mod 테스트: 프로젝트 스킬 세션이 implement로 옮긴 뒤 hook이 상태 파일에 `task_id`를 적고 기록을 만들었으면, 다음 자기 세션
  이벤트에 pane이 `Task: <제목>`과 `Files`를 그린다. 그때까지 읽는 것은 자기 상태 파일뿐이고(수정 시각이 바뀔 때만), 찾은 뒤에는
  다시 읽지 않으며, `tasks/`를 나열하지 않는다. `pending_task`가 있는 상태 파일로 재개한 세션도 다음 자기 이벤트에 같은 작업을 그린다.
  내장 `/bake` 세션은 시작 뒤 상태 파일을 읽지 않는다(§9).
- A100. 수동(실제 Desktop, 프로젝트 스킬 adapter가 있는 scratch 저장소): 스킬을 시작해 편집까지 가면 pane에 `Task:` 줄과 `Files`가
  보이고, `gh pr create` 뒤에 브랜치와 PR이 보인다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.
  [확인 2026-10-30: 대화형 `claude` 2.1.312, tmux 터미널 pane. Desktop Svg는 아직]
- A101. (D58) `skills/bake/SKILL.md`의 accept가 `git status --porcelain`의 파일을 지금까지 끝난 작업과 이번 wave의 `files`, spec 폴더와 비교하라고 지시한다. `agents/bake-tasker.md`가 test helper, fixture, package manifest, lockfile을 함께 쓰는 작업을 한 wave에 두지 않는다고, `agents/bake-implementer.md`가 범위 밖 파일의 실패를 보고만 한다고 적는다(`test/subagent-rules.spec.ts`).
- A102. (D59) direct 경로에 "context is already large"가 없고 TDD loop를 직접 돈다. design-first step 6이 작업 하나인 wave는 직접, 둘 이상인 wave만 implementer로 구현한다고 적는다.
- A103. (D60) `agents/bake-reviewer.md`가 `막음`과 `참고`를 정의하고 `참고`는 `Changes required`를 만들지 않는다고 적는다. 스킬의 review 단계가 `막음`만 고친다.
- A104. (D61) `bake-tasker`의 frontmatter에 `model: sonnet`, `bake-reviewer`에 `experimental.cacheTtl: 1h`가 있고, specifier, implementer, reviewer에는 `model`이 없다.
- A105. (D62) design-first step 6과 research-first가 모두 "at most three at once"를 적는다.
- A106. (D63) slice 단계가 `breakdown.md`를 쓰고 tasker를 이어 쓸 수 없으면 새 tasker를 dispatch한다. review 단계가 새 reviewer를 dispatch하는 경로를 적고, 넘김 절이 `breakdown.md`를 읽는다. §4.4.1에 `breakdown.md` 행이 있다.
- A107. (D64) §9에 reviewer의 Bash 위험이 있다.
- A108. §5에 D58–D64가 있다.
- A109. 수동(실제 `claude`, scratch 저장소): design-first로 작업 둘 이상인 wave와 하나인 wave를 돌려 위임 기준, accept의 범위 확인, reviewer의 `참고` 처리를 확인한다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.
  [확인 2026-11-05: 대화형 `claude` 2.1.318, tmux, `v0.6.3`. implementer 둘 동시 + 작업 하나인 wave 직접 구현, accept 범위 확인, `참고`만 있는 `Ready to merge`. `막음` 경로는 아직]

A110은 `docs/acceptance.md`의 D65–D67 기록이 쓴다. 아래 A111–A123은 여러 spec 동시 진행의 보기와 진행 추적(D73–D76)이다.

- A111. (D75) node 테스트 `test/taskrecord.spec.ts`: `task-files` 줄이 있는 기록을 접으면 `taskFiles.total`은 마지막 줄의 값이고 `done`은 모든 `done` 이름을 중복 없이 모은 것이다. 줄이 없으면 `taskFiles`는 `null`이다. 다른 `TaskView` 필드는 지금 테스트 그대로 통과한다.
- A112. (D75) node 테스트 `test/task-command.spec.ts`: `bake task files <id>`는 명령을 부른 디렉터리 기준 `<specs>/<spec-id>/tasks/`의 `<숫자>-<이름>.md` 파일 수를 `total`로 한 줄 덧붙이고 `task-files: 0 of <n>`을 출력한다. `--done <file>`은 `done`을 담아 덧붙인다. 같은 이름과 같은 `total`을 다시 부르면 줄이 늘지 않는다. `spec` 줄이 없는 작업에 `--spec <spec-id>`를 주면 `spec` 줄을 먼저 덧붙인다. 끝난 작업, `spec` 줄도 `--spec`도 없는 작업, 기록의 `spec` 줄과 다른 `--spec`, 없는 폴더, 폴더에 없는 이름, 경로 구분자가 든 이름은 exit 1이고 기록이 바뀌지 않는다.
- A113. (D75) node 테스트 `test/stage.spec.ts`: `bake task files` 출력이 든 Bash 결과는 `taskBinding`이 `undefined`를 돌려준다(묶기와 풀기가 일어나지 않는다).
- A114. (D76) node 테스트: 무인 실행 검사가 `bake task files <id> --done 1-a.md`를 허용하고, `bake task new x`, `bake task bind <id>`, `bake task end <id> pr`, `bake task list`는 지금처럼 막는다.
- A115. (D74) node 테스트 `test/view.spec.ts`: `progressSummary`의 `stage`와 `progress`가 같은 graph와 state의 `paneModel`의 지금 단계 라벨, `progress`와 같다. 제목은 spec 제목 → spec id → 작업 제목 → 대체 제목 → id 순이다. `done`이 `total`보다 많으면 `total`로 자른다.
- A116. (D74) node 테스트: `sortSummaries`가 멈춤(`waiting`+`blocked`) → 대기(`waiting`) → 나머지 순으로, 같은 묶음은 `updatedAt`이 최근인 순으로 줄 세운다. `summaryLines`의 내 차례 첫 줄은 `⏸ YOUR TURN`으로 시작하고, 내 차례가 아닌 줄에는 그 글자가 없다. `task-files`가 없으면 둘째 줄에 `tasks`가 없다.
- A117. (D74) mod 테스트 `mod/tests/task.test.ts`: floor가 작업마다 진행 요약 두 줄을 그리고, 두 프로젝트에 걸쳐 멈춤과 대기 작업이 다른 작업보다 위에 있다. adapter가 없는 프로젝트도 `step n of m`이 보인다. floor의 `$.clock.every`는 지금처럼 10초 하나다(A26 유지).
- A118. (D73) mod 테스트: 묶이지 않은 세션과 묶인 세션 모두, `/bake-pane`을 부르기 전에는 `tasks/` 아래를 나열하지 않고 자기 작업 외의 기록을 읽지 않는다(`$.fs` 호출 기록). `/bake-pane`을 부르면 `tasks/`를 한 번 나열하고, 이 세션 작업을 뺀 열린 작업이 `pick-<i>` 버튼으로 내 차례 순서대로 그려지며 제목 줄에 `read <HH:MM>`이 있다. 그 뒤 자기 이벤트로는 목록을 다시 읽지 않는다.
- A119. (D73) mod 테스트: `pick-<i>`를 누르면 그 작업의 마지막 `stage` 줄로 단계 그림을 그리고 `Held by session <앞 8자> · view only`와 `pick-back` 버튼이 보인다. 상태 파일과 작업 기록에 쓰기가 없고(`$.fs.write` 호출 없음, `render.log` 제외), 이 세션의 `taskId`가 그대로다. `pick-back`을 누르면 자기 세션 그림으로 돌아간다.
- A120. (D73) mod 테스트: 고른 동안 다른 세션이 그 작업에 `stage` 줄을 덧붙인 뒤 자기 이벤트 하나가 오면 새 단계를 그린다. 자기 이벤트가 없으면 다시 그리지 않는다. 수정 시각이 바뀌지 않은 이벤트에서는 그 기록을 읽지 않고 `$.ui.invalidate`도 부르지 않는다. 자기 세션 보기와 고른 작업 보기는 `$.clock.every`를 부르지 않는다(A25 유지).
- A121. (D73) mod 테스트: 고른 작업의 폴더가 사라지면 `archived`를 그리고 더 읽지 않는다. 고른 작업을 이 세션이 `bake task bind`로 묶으면 보기가 자기 세션으로 돌아간다. pane을 닫으면 다음에 열 때 자기 세션 보기다.
- A122. (D73–D76) 문서 검사 `test/spec-multi-progress.spec.ts`: `skills/bake/SKILL.md`의 design-first가 task 파일을 쓴 뒤 `bake task files <task-id>`를, §5 accept가 받아들인 task 파일마다 `bake task files <task-id> --done <file>`을 부르라고 적는다. §5에 D73–D76이 있고, A24(3)에 `/bake-pane` 예외가 있으며, §4.4와 §4.4.1에 `task-files`와 `bake task files`가 있다.
- A123. 수동(실제 `claude`, scratch 저장소): worktree 둘에서 spec 둘을 design-first로 돌려, 한쪽을 spec gate에서 기다리게 하고 다른 쪽은 implement까지 간다. `/bake-floor`에서 기다리는 spec이 위에 `⏸ YOUR TURN`으로 보이고 다른 spec에 `tasks k of n`이 보인다. 다른 세션에서 `/bake-pane`으로 고르면 그 spec의 단계 그림이 보인다. 터미널 pane에서 버튼을 누를 수 있는지 함께 본다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.
- A124. (D77) node 테스트 `test/plugins.spec.ts`: `pluginEnabled`는 local > project > user 순서로 `bake@bake` 값을 고른다. 높은 층의 `false`가 낮은 층의 `true`를 이기고, 어느 층에도 없으면 `unset`이다. `test/doctor.spec.ts`: `enabled` 줄이 `yes (user)`, `NO: project …`와 해결 명령, `unset`으로 나오고, `.worktreeinclude`에 `.claude/settings.local.json`이 없을 때만 `worktrees` 줄이 나온다. 새 필드가 없는 기존 doctor 출력은 그대로다. 문서 검사: `skills/bake-setup/SKILL.md`가 `enabled` 줄이 `NO`일 때 해결 명령을 전하라고 적는다.
- A125. 수동(실제 `claude`): 프로젝트 `settings.json`에 `bake@bake: false`를 둔 scratch 저장소의 터미널에서 `bake doctor`가 `NO`와 해결 명령을 보인다. 명령을 실행한 뒤 새 세션에서 pane이 열린다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.

아래 A126–A147은 spec·task 문서 형식(D78–D91)이다. 근거 spec은 `docs/specs/2026-11-12-spec-format-units/spec.md`의 A1–A22이고 차례대로 옮겼다. spec D13은 D90, D14는 D91이다.

- A126. (D78, D79) node 테스트 `test/specblocks.spec.ts`: `parseSpec`이 spec 파일과 research 파일에서 일곱 종류 블록의 ID, 제목, 필드, 본문 줄 범위를 돌려준다. D79의 세 참조 꼴(맨 ID, 폴더 이름과 파일 이름 spec id, 별칭)이 풀리고, 줄인 spec id와 `A-` 꼴은 풀리지 않는다.
- A127. (D80, D81) node 테스트 `test/specblocks.spec.ts`: 본문에 다른 결정을 언급하고 관계 필드에는 없는 결정 블록에 check가 그 ID와 함께 오류를 내고, 그 참조를 `basis`나 `depends`에 넣으면 사라진다. 다른 spec, 사실, 불변 조건 참조도 같다. `by`의 질문 참조는 그 질문의 `decides`에 이 블록이 있을 때만 통과한다. `supersedes` 필드와 `status: superseded`는 모르는 필드·값 오류다.
- A128. (D81) node 테스트 `test/specblocks.spec.ts`: D81의 (4)(5)(6) 위반(수용 조건 없는 결정과 불변 조건, `covers` 없는 조건, 기대는 결정이나 덮는 조건이 없는 실패 블록, `basis` 없는 위험, `decides` 없는 질문, 필수 필드 누락, 모르는 필드, 순서 어긋남, 중복 ID)이 각각 오류 한 줄이고, 모두 고친 fixture는 exit 0이다.
- A129. (D79, D84) node 테스트 `test/specblocks.spec.ts`: 없는 블록·spec·별칭 참조와, 블록 형식 spec에서 같은 번호의 실패 블록이 없는 F 접두어 낱말이 오류다. 둘째 spec이 첫째 spec의 결정을 `replaces`하면 첫째 파일을 고치지 않아도 그 결정을 `basis`로 가리키는 블록이 오류다. show와 impact는 §8 "spec 참조가 풀리지 않음" 행대로 계속 출력한다.
- A130. (D81) node 테스트 `test/specblocks.spec.ts`: 한글 본문 2,001 bytes 블록(문자 수 2,000 미만)과 40,001 bytes 파일에 §8 "spec 파일이나 블록이 큼" 행의 경고와 exit 0, 2,000 bytes 블록에는 경고가 없다. 색인 표시 줄 밖이 40,001 bytes면 `outside the index` 경고, 전체는 40,000 bytes를 넘어도 색인 밖이 40,000 bytes 이하면 경고가 없다.
- A131. (D82) node 테스트 `test/specblocks.spec.ts`: `renderIndex`를 넣은 파일은 통과한다. 결정 본문을 바꾸면 §8 "spec 색인이 오래됨" 행의 출력과 exit 1, `evidence` 줄만 바꾸면 통과한다. index는 표시 줄 밖을 바꾸지 않는다. 색인에는 이 spec의 블록만 있고, task 칸은 task 틀이 있는 배치에만 있다.
- A132. (D83) node 테스트 `test/specblocks.spec.ts`: 세 단계 `basis` 사슬, 다른 spec으로 가는 `depends`, 순환이 있는 fixture에서 show 출력이 D83의 내용과 순서를 지키고 블록마다 한 번만 나온다. 폐포 밖 블록의 본문은 없다. 전역 블록의 `basis` 사실이 출력에 있고, 요청한 블록을 가리키는 블록의 ID·제목 목록은 없다.
- A133. (D83, D84) node 테스트 `test/specblocks.spec.ts`: spec 셋에 걸친 fixture에서 impact가 전이적으로 기대는 블록, 그것을 덮는 조건, 그 조건을 `units`에 가진 task 파일을 spec별로 내고, 기대지 않는 블록은 내지 않는다.
- A134. (D86) node 테스트 `test/speclayout.spec.ts`: D86의 평평한 예와 폴더 기본 배치에서 `expandLayout`·`matchLayout`이 spec id와 파일, task 번호 사이를 양쪽으로 간다. `layout`이 없으면 기존 위치와 같다. §8 "adapter `layout` 값이 잘못됨" 행의 잘못된 틀 넷이 각각 검증 오류다. 찾지 못한 spec은 §8 "배치로 spec을 찾지 못함" 행의 출력과 exit 1이다. `bake task files`가 `layout.tasks`로 센다.
- A135. (D86, D14) `bake check-core`가 통과한다. node 테스트 `test/speclayout.spec.ts`: `lib/speclayout.ts`, `lib/node/specs.ts`의 경로 문자열은 기본 배치(`spec.md`, `tasks/`, `research/`)뿐이고, 평평한 배치 예는 `docs/`와 테스트 fixture에만 있다.
- A136. (D78, D81, D85) 문서 검사 `test/file-format.spec.ts`: §4.4.2의 task 항목이 D85의 여덟 개, 블록 종류와 필드가 D78과 같고, `agents/bake-tasker.md`·`agents/bake-specifier.md`의 목록이 글자까지 같다. `agents/bake-reviewer.md`는 조건 ID마다 근거를 확인해 보고서에 쓰고 파일을 고치지 않는다고 적는다. node 테스트 `test/specblocks.spec.ts`: D81의 (8) 위반이 각각 오류다. `bake spec evidence`는 그 조건의 `evidence` 줄 밖의 바이트를 바꾸지 않는다.
- A137. (D87) node 테스트 `test/specblocks.spec.ts`: 기존 `docs/specs/*/spec.md`마다 §8 "절 형식 spec을 검사하거나 가리킴" 행의 출력과 exit 0이다. 표 행 꼴의 SPEC 결정을 가리키는 `main:` 참조가 풀린다. `goal` 없는 task 파일과 `acceptance` 항목을 가진 task 파일을 그대로 읽는다. 문서 검사 `test/file-format.spec.ts`와 `npm run check`가 통과하고 A1–A20의 테스트는 바뀌지 않는다.
- A138. (D88) 문서 검사 `test/spec-workflow.spec.ts`: `skills/bake/SKILL.md` design-first가 D88의 check 순서와 implementer dispatch의 `bake spec show`를 적고, 프로젝트 스킬 위임 경로에는 `bake spec check`가 없다. node 테스트: 무인 실행에서 D88의 다섯 하위 명령은 허용, `new`, `mark`, `list`는 막힌다.
- A139. (D78, D80, D81, D88) node 테스트 `test/spec-docs.spec.ts`: `docs/specs/`에서 색인 표시 줄이 있는 spec마다 check가 exit 0이다. `docs/specs/2026-11-12-spec-format-units/spec.md`도 대상이다. 이 테스트는 `npm run check`에 들어간다.
- A140. (D83, D88) 수동(실제 `claude`, scratch 저장소): 결정 다섯 개 이상인 spec으로 design-first를 끝까지 돌려, spec gate 전에 check가 돌고 implementer가 `bake spec show` 출력을 읽으며 spec 파일 전체를 Read하지 않는지 transcript로 본다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.
- A141. (D86) node 테스트 `test/speclayout.spec.ts`, `test/stagefile-layout.spec.ts`: 평평한 spec·task 틀의 `templateRegex`가 맞는 경로에 맞고, 자리표시 자리에 `/`가 든 경로, 앞뒤에 마디가 더 붙은 경로, 글자 부분의 `.`을 바꾼 경로에는 맞지 않는다. 프로젝트 스킬이 있는 `layout` adapter로 돈 `stage.detect`가 그 경로의 쓰기에 `artifact` 줄(spec은 파일, task는 폴더)을 남기고, slice 이후 메인 세션의 spec 쓰기를 승인된 spec 수정으로 판정한다.
- A142. (D86, D89) node 테스트 `test/adapter-layout.spec.ts`: `layout`과 `specs_dir`, `artifacts.spec`, `artifacts.tasks`를 하나씩 함께 가진 adapter마다 §8 "`layout`과 `specs_dir`·`artifacts.*`를 함께 적음" 행을 본다: 검증 오류 없음, `loadAdapters`가 읽음, `skill`·`verify`·`stage_map` 사용, 옛 값에만 맞는 경로에 `artifact` 줄 없음, 경고와 exit 0, hook 출력 없음. approve는 D89대로 옛 필드를 지우고 출력한다.
- A143. (D86, D87) `test/ship-adapter.spec.ts`, `test/stagefile-task.spec.ts`, `test/taskrecord.spec.ts`, `test/task-command.spec.ts`를 바꾸지 않고 통과한다(`git diff`에 없음). node 테스트 `test/speclayout.spec.ts`: `specs_dir`만 있으면 `effectiveLayout`이 `<specs_dir>/{id}/spec.md`, `artifacts`만 있으면 산출물 판정이 그 정규식 그대로, 아무것도 없으면 `$BAKE_HOME/<project>/specs/` 폴더 배치다.
- A144. (D89, D14) node 테스트 `test/adapter-layout.spec.ts`, 임시 git 저장소 셋: (1) 날짜 이름 파일과 같은 이름 폴더의 `vs-<숫자>-<이름>.md` task가 있는 평평한 저장소에서 초안이 `<폴더>/{id}.md`와 `<task 폴더>/{id}/vs-{n}-{slug}.md`. (2) 날짜 이름 폴더마다 `spec.md`와 `tasks/`가 있으면 `<폴더>/{id}/spec.md`만(tasks, research는 기본값). (3) 날짜 이름 파일이 없으면 §8 "`bake adapter infer`가 배치를 알아보지 못함" 행대로 `layout` 없이 이유를 출력. 어느 경우에도 core 코드에 fixture 폴더 이름이 없다(`bake check-core`). (4) `approve --named main=docs/SPEC.md`가 `layout.named.main`을 적고, 없는 파일이나 저장소 밖 경로는 exit 1.
- A145. (D86) node 테스트 `test/speclayout.spec.ts`: 평평한 `layout.spec`의 임시 저장소에서 `bake spec new my-change`가 §8 "평평한 `layout.spec`에서 `bake spec new`" 행대로 폴더만 만들고 JSON의 `spec`이 틀을 채운 경로다. 같은 날 다시 부르면 id에 `-2`가 붙고, 그 id로 `bake spec mark`와 `list`가 동작한다.
- A146. (D85, D91) node 테스트 `test/evidence-handoff.spec.ts`: (1) 조건별 근거 줄이 있는 reviewer 보고서를 기록하면 그 커밋의 리뷰 기록에 조건 ID별 근거가 남는다. (2) `bake spec evidence <spec>`이 그 기록으로 모든 `evidence` 줄을 채우고 다른 바이트는 바꾸지 않는다. (3) 임시 저장소에서 기록 있는 커밋 위에 `evidence` 줄만 바꾼 커밋은 handoff 확인을 통과한다. (4) 같은 커밋에 `evidence` 밖 한 글자, 다른 파일 하나, 배치 밖 파일의 변경이 섞이면 각각 지금처럼 "기록 없음"으로 막힌다. (5) 부모에 기록이 없으면 막힌다. (6) `privilegedBake`가 인자 하나인 `bake spec evidence <spec>`만 guard 실행 대상으로 고른다. (7) `liveBranchShas`(`test/prune.spec.ts`)가 근거 줄만 바꾼 HEAD의 부모를 함께 돌려준다. (8) 근거 줄에 ID가 든 변경 앞뒤로 check 출력이 같다. (9) HEAD의 실패한 verify 기록은 부모 기록으로 덮이지 않고, HEAD의 통과한 verify 기록은 부모의 리뷰와 함께 쓰인다. (10) 근거 줄을 더하거나 옮긴 커밋은 근거 줄만 바뀐 커밋으로 보지 않는다. (11) `## 수용 근거` 밖의 ID로 시작하는 줄은 근거가 아니다. (12) 근거 값의 줄바꿈과 HTML 주석 표시는 한 줄의 무해한 글자가 된다.
- A147. (D90) node 테스트 `test/adapter-migrate.spec.ts`: (1) `specs_dir`만 있는 adapter는 `layout.spec: <dir>/{id}/spec.md`가 되고 `specs_dir`이 없어지며 다른 필드는 그대로다. (2) `layout`이 있거나, `artifacts`가 있거나, 절대 경로·`..` 경로인 adapter, 읽지 못하는 파일은 바이트 하나 바뀌지 않는다. (3) 두 번 돌려도 더 바뀌지 않는다. (4) `setup.refresh`를 `bake setup` 전에 돌려도 옮기고, 아무것도 출력하지 않는다. (5) 옮기기 전과 후의 `specLocation`, `layoutRoots`, `artifactPatterns`가 같다. (6) 프로젝트 스킬 adapter와 `\` 경로는 옮기지 않고, `BAKE_DEV=1`이면 `setup.refresh`가 옮기지 않는다. (7) 옮기지 않는 adapter는 디스크에서 바이트 하나 바뀌지 않는다. (8) 위치를 읽는 호출부마다: `sandboxSettings`의 Edit 허용(`test/cli.spec.ts`), `headless.guard`의 spec 폴더 예외와 그보다 먼저인 `.claude` 차단(`test/hooks.spec.ts`), pane의 Spec·Tasks 경로와 floor의 spec 제목(`mod/tests/task.test.ts`)이 `layout`을 따른다.
- A148. (D92) node 테스트 `test/adapter-noremote.spec.ts`: `origin` 없는 임시 저장소에서 `bake adapter infer`와 `approve --verify`가 `match.path`를 쓰고, 그 저장소와 그 저장소의 worktree에서 `bake adapter show`가 그 adapter를 보인다. `match` 없이 써진 옛 adapter는 approve 뒤 골라진다. `selectAdapter`는 `remote`가 맞는 adapter를 먼저 고른다. `match: {}`, 상대 경로 `match.path`는 검증 오류다.
- A149. (D93) node 테스트 `test/speclayout.spec.ts`, `test/adapter-migrate.spec.ts`: `./{id}.md`, `./{id}/spec.md`, `././/{id}.md` 틀과 `.`, `./`, `./.`, `.//`, `/`, 빈 문자열 `specs_dir`이 "must start with a fixed folder" 검증 오류이고 `./docs/{id}.md`, `./docs/specs`는 통과한다. `migrateLocation`은 그런 `specs_dir`을 옮기지 않는다.
- A150. (D118) node 테스트 `skipPrompt`: `<task-notification>`, `<system-reminder>`, `[SYSTEM NOTIFICATION`, `Another Claude session sent a message:`, `<cross-session-message`로 시작하는 글은 true, 글 중간에 `<task-notification>`이 있는 사람 프롬프트는 false다. `unattendedSession`: `BAKE_HEADLESS=1`, `CLAUDE_CODE_ENTRYPOINT` `sdk-cli`·`sdk-ts`는 true, `cli`, `claude-desktop`, 없음은 false다.
- A151. (D118) node 테스트 `lastHumanPrompt`와 `reworkCandidates`: 도구 결과, `isMeta`, sidechain, `origin.kind`가 `human`이 아닌 줄을 건너뛰고 마지막 사람 프롬프트를 고른다. 프롬프트를 주면 `summary`가 `. 직전 요청: "<prompt>"`, `text`가 ` / prompt: <prompt>`로 끝나고, 비밀값은 가려지고 길이는 120자와 200자를 넘지 않는다. 프롬프트가 없으면 전과 같다.
- A152. (D118) hook 테스트(`test/hooks.spec.ts`): `<task-notification>` 글, 다른 세션의 메시지, `CLAUDE_CODE_ENTRYPOINT=sdk-cli`의 프롬프트는 후보를 쓰지 않는다. `Stop`에 `transcript_path`가 있으면 rework 줄이 직전 사람 프롬프트를 담는다.
- A153. (D118) node 테스트: `skills/bake-retro/SKILL.md`의 Candidates 단계는 `bake retro candidates`를 다시 부르지 말라고 적고, Drop은 4단계 목록에서 고르지 않은 id만 넘긴다고 적는다.
- A154. (D119) node 테스트 `test/spec-html.spec.ts`: (1) 같은 블록을 Markdown과 HTML로 쓴 두 spec이 같은 블록 ID, 종류, 제목, 필드 이름과 값, 절 번호로 읽힌다. (2) 같은 잘못(빠진 필수 필드, 관계 필드에 없는 참조, 덮는 조건이 없는 결정)에 `check`가 같은 ID와 이유를 낸다. (3) `renderIndex`가 HTML spec에는 `<table>` 색인을 만들고, 색인을 쓴 뒤 `check`가 통과하며, 블록 본문을 바꾸면 "색인 오래됨"이 난다. (4) `<head>`, 주석, SVG `d` 속성 속 `A5` 같은 글자는 참조로 세지 않는다. (5) 크기 경고는 `<style>`을 세지 않는다. (6) `htmlToText`가 블록을 `### <ID>. <title>`과 `- <field>: <value>` 꼴로 바꾸고 문자 참조를 푼다. (7) `specTitle`이 HTML의 `<h1>`을 읽는다.
- A155. (D119) node 테스트 `test/spec-html.spec.ts`: `setEvidence`가 HTML spec의 `data-evidence` 값만 바꾸고 `"`, `<`, `&`를 문자 참조로 쓴다. `blankEvidence`로 비교하면 근거 값만 바뀐 HTML spec은 같고, 다른 글자 하나가 바뀌면 다르다.
- A156. (D119) node 테스트 `test/spec-html-cli.spec.ts`, 임시 `$BAKE_HOME`: (1) `bake spec new`의 JSON `spec`이 `.html`로 끝난다. (2) `bake spec skeleton <id>`가 `<!DOCTYPE html>`, CSP `<meta>`, `kit/spec.css` 내용의 `<style>`, 색인 표시 줄, 절 아홉의 미완 표시를 쓰고, 다시 부르면 파일을 바꾸지 않는다. (3) 뼈대의 미완 표시를 블록으로 바꾸고 `index` 뒤 `check`가 통과하고, `show`와 `text`가 태그 없는 블록 글을 낸다. (4) `.html` 없이 `spec.md`만 있는 spec도 `list`, `check`, `show`가 그대로 읽는다. (5) `headlessBakeAllowed`가 `spec skeleton`과 `spec text`를 허용한다. (6) `bake task docs`가 `.html`이 있으면 그 경로를, 없으면 `.md` 경로를 보인다. (7) 평평한 배치(`layout.spec`이 `docs/specs/{id}.md`)에서 `bake spec new`는 `<id>.md` 폴더를 만들지 않고, `bake spec skeleton`이 그 옆에 `<id>.html`을 쓴다.
- A157. (D119, D120) node 테스트 `test/spec-workflow.spec.ts`: `/bake` 스킬의 design-first가 specifier dispatch 전에 `bake spec skeleton`을 부르고, spec gate에서 HTML 경로를 사람에게 준다. 사전 interview는 질문 세 개 이하 한 번이다. specifier 프롬프트는 `<article class="block"`, `data-<field>`, `bake spec text`를 적고, 답하지 못한 interview 항목을 `O` 블록으로 쓰라고 적는다. tasker와 reviewer 프롬프트는 HTML 원문 대신 `bake spec text`나 `show`를 읽으라고 적는다.
- A158. (D121) node 테스트 `test/draw.spec.ts`: `paneModel`의 제목이 `Bake · team-app · bake`이고, 브랜치를 주면 `renderLines`의 둘째 줄과 `renderSvg`의 둘째 글이 그 브랜치이며, 주지 않으면 둘째 줄이 없다. `parseGitHead`는 `ref: refs/heads/feat/x`를 `feat/x`로, sha를 `detached <7자>`로, 빈 글을 null로 읽는다. mod 테스트(`mod/tests/task.test.ts`): git 폴더의 `HEAD`가 있으면 pane 둘째 줄이 그 브랜치이고, `HEAD`를 바꾼 뒤 다음 도구 호출에서 새 브랜치로 바뀐다.
- A159. (D122) mod 테스트(`mod/tests/task.test.ts`): 데스크톱 pane에 `VS Code`, 터미널 pane에 `[VS Code]` 버튼이 있고, 누르면 `code /repo`를 실행하고 `Opened repo in VS Code` 토스트를 낸다. `code`가 실패하면 `Could not open` 토스트다. 휴대폰 화면에는 버튼이 없다. node 테스트 `test/draw.spec.ts`: 제목이 여러 줄로 접혀도 `renderLines`가 브랜치 줄에 `role: 'branch'`를 붙여, 버튼이 그 줄 옆에 놓인다.
- A160. (D136) node 테스트 `test/specblocks.spec.ts`: `M` 블록은 §4에만 놓이고 `from`, `rel`, `to`가 필수다. `rel`이 lowerCamel이 아니거나 `from`·`to`가 파일 경로면, `at`이 코드 자리 꼴이 아니면, `by: 시험 (X1)`의 X1이 `basis`에 없거나 X 블록이 아니면 오류다. `at` 줄의 글은 참조로 읽지 않는다. `test/questions.spec.ts`: `/bake`의 spike-first가 짧은 spec, 미니맵, 시험 코드 삭제를 지시하고 `spike.md`와 버릴 branch를 쓰지 않는다. 시험 코드는 저장소 루트에서 `bake spec new`보다 먼저 지우고, `M` 블록의 `at`은 리뷰 전 commit 단계에서 고친다.
- A161. (D137) node 테스트 `test/questions.spec.ts`: `/bake`의 spike-first가 질문마다 `시험 <n>/<N>` 판정 한 줄을 보이고, 전환 기준 세 가지(계약·경계·보안·의존성 변경, 모듈 하나를 넘는 시험 코드, 두 번 시도해도 답 없음)에 걸리면 묻지 않고 시험 코드를 먼저 지운 뒤 `bake route design-first`로 바꾸며, 사람이 고를 것은 전환 이유가 아니라 `O` 블록이라고 지시한다. 시간 상한은 두지 않는다.
- A162. (D138) node 테스트 `test/spike.spec.ts`, 임시 git 저장소: (1) 바뀐 파일이 있으면 `bake spike start`가 exit 1이고 그 경로를 보이며 아무것도 바꾸지 않는다. (2) 깨끗하면 `spike: from <HEAD sha>`를 찍는다. (3) 고친 추적 파일, staged 파일, 하위 폴더의 새 파일이 있을 때 하위 폴더에서 `bake spike drop <sha>`를 부르면 작업 트리가 깨끗해지고 ignored 파일은 남는다. (4) 시험 중 commit해서 HEAD가 다르면 exit 1이고 아무것도 지우지 않는다. (5) `drop`은 `HEAD`나 `main`을 받지 않고, commit이 없는 저장소에서 `start`는 exit 1이다. (6) 시험이 만든 중첩 저장소도 지우고, 이름을 바꾼 파일은 옛 경로도 찍는다. (7) 무인 실행은 `spike start`와 `spike drop`만 부를 수 있다. `/bake`의 spike-first는 `bake spike start`와 `bake spike drop`만 쓰고 `git clean`을 직접 부르지 않는다.
- A163. (D136, D137) node 테스트 `test/specblocks.spec.ts`: `from`·`to`가 `Node.js`, `CI/CD`, `입력/출력`, `API v1.2`이면 통과하고 `lib/order.ts`, `order.ts`, `lib/order/`이면 오류다. `at`이 `Makefile`, `Dockerfile`이면 통과하고 `e.g.`이면 오류다. `check`가 `node --test test/a.spec.ts`처럼 셸 명령이면 오류이고, `test/a.spec.ts, 수동: <할 일>`은 통과한다. `test/questions.spec.ts`: 전환 때 brief의 `[확인]` 항목에 명령과 결과를 적고, 새 외부 라이브러리 선택은 research-first로 가며, specifier는 `[확인]` 항목마다 X 블록을 쓴다.
- A164. (D143) node 테스트 `test/activity.spec.ts`·`test/pane-activity.spec.ts`: `paneLayout`이 `bodyColumns` 20·40·48·70·100·120·250(과 없음)에 `narrow`(260 이상)·`regular`(최대 520)·`wide`(480, 두 열)를 돌려주고, Desktop의 `Svg`는 그 폭을 `width` prop으로 받는다. `wide`의 Desktop은 `pane-left`(그림)와 `pane-right`(Activity)의 두 열이고, 더 좁은 화면과 터미널은 한 열이다.
- A165. (D144) node 테스트 `test/activity.spec.ts`: `buildTimeline`이 단계마다 span을 열고 `waitedMs`, `pass`, `backFrom`, `verify` 메모를 채우며, 열린 기다림은 `waitSince`에 두고 `ended`가 마지막 span을 닫는다. `foldRecord`가 `timeline`을 채운다.
- A166. (D144) node 테스트 `test/activity.spec.ts`: `activityModel`의 끝난 줄은 걸린 시간과 요약(`N files edited`, 검사 결과, `waited 4m for you`, `again after …`, `2nd pass`)을 한 줄로 갖고, 지금 줄은 `running 7m`으로 열려 최근 5줄과 `hidden`을 갖는다. 열린 키의 끝난 줄은 시각순 세부 줄을 갖고, 다른 작업의 줄은 세지 않으며, span이 없으면 `null`이고, 8줄을 넘으면 `hiddenRows`로 접는다.
- A167. (D144) node 테스트 `test/activity.spec.ts`: `liveLine`이 Edit·Write를 `Edit → <끝 세 마디>`로, Bash를 `Run <첫 줄>`(비밀값을 가림)로, Agent와 질문을 각 줄로 만들고, bake 명령·읽기·post 단계·서브에이전트 호출은 줄로 만들지 않는다.
- A168. (D144) node 테스트 `test/pane-activity.spec.ts`: 자기 세션의 `tool.call`이 메모리 ring(최대 40)에 줄을 더하고 `drawSig`가 바뀐다. `activity-toggle`이 열린 키를 켜고 끄며 다시 그린다. 터미널과 Desktop은 지금 단계를 `Text`로, 줄이 있는 끝난 단계를 `Button`(Desktop은 `plain`)으로 그리고 누르면 `activity-toggle`을 보낸다. 작업 기록이 없는 세션에는 Activity가 없다. `mod/tests/task.test.ts` A-4(칩 목록은 줄바꿈하지 않음)가 그대로 통과한다.
- A169. 수동(실제 Desktop, scratch 저장소): 넓은 창(약 900px 이상)에서 단계 그림이 확대되지 않고 480px로 그려지며 오른쪽에 Activity와 Files가 나온다. 창을 좁히면 한 열로 돌아오고 글자 크기가 본문과 같다. 한 단계가 끝날 때 줄이 `✓`와 걸린 시간으로 바뀌고, 지금 단계에 Edit 줄이 쌓이며, 끝난 줄을 눌러 펼쳐진다. 결과와 Claude Code 버전을 `docs/acceptance.md`에 남긴다.

## 11. Done when (첫 이정표, 달성)

D12의 첫 이정표는 2026-10-22에 달성했다. 실제 교정 한 건(enum `Kind`, severity `major`)을 `/bake-note`로 기록하고
`/bake-retro`로 승격해, 프로젝트 층 변경이 팀 프로젝트 `docs/CODING_STANDARDS.md` §Naming 수정과 arch lint로 `sprint`에
들어갔다. 그때 F2 나머지로 미룬 failure collector, `retro.remind`, `/bake` 설계 먼저·조사 먼저 경로도 같은 날 구현했다.

## 12. Open decisions (아직 정할 일)

`[리뷰]` 표시가 붙은 결정은 리뷰 지적을 반영하며 정한 것이고, 사용자가 다시 볼 수 있다.

- **self-improvement 제안 (1단계 구현, 2·3단계는 제안).** 지금은 사람이 명령해야 개선이 돈다: 교정은 `/bake-note`나 `/bake-retro`의 후보 고르기로만 쓰고(D8, D55), 회고는 `/bake-retro`로만
  시작하며, launchd `tick`은 개선 명령을 부르지 않고(D47), 무인 실행은 개선 명령을 막는다(`lib/headless.ts:194`). 사람이 명령하지 않아도
  개선 후보가 모이게 하는 세 단계를 제안한다. 구현은 사람이 승인한 뒤 단계마다 별도 spec으로 하고, 승인은 모든 단계에서 사람이 한다(D10 유지).
  근거와 외부 사례는 `docs/specs/2026-10-29-pane-artifacts-spec-title/spec.md` 4.5절과 그 폴더의 `research/`다 [가정] (단계와 순서).

  | 단계 | 하는 일 | 바꿔야 할 결정 |
  |---|---|---|
  | 1. 후보 포착 | hook이 교정 후보를 후보 로그(`$BAKE_HOME/<project>/candidates.jsonl`, 쓰는 쪽은 hook 하나, D20)에 한 줄씩 덧붙인다. 후보 출처: gate 거절(`gates.jsonl`), D52 rework, reviewer `Changes required`, 사람의 중단(`is_interrupt`), 사람 프롬프트의 부정·방향 전환. 프롬프트 글은 비밀값을 가리고 짧게 줄이며 코드는 참조로만 둔다(D32). `/bake-retro`가 후보를 보여 주고 사람이 고른 것만 교정이 된다 | D8 단서와 D55로 정하고 구현했다(`docs/specs/2026-10-29-self-improve-candidates/spec.md`) |
  | 2. 회고 시점 | launchd `tick`이 후보가 N개 이상이면 `retro prepare`와 observer 초안을 만들어 inbox 항목으로 넣고 알린다. 적용은 하지 않는다 | D47(`tick`은 개선 명령을 부르지 않는다), D10과 `lib/headless.ts:194`(무인 실행의 개선 명령 금지)의 범위: 초안 작성은 허용하고 적용만 막을지. 개선 inbox 항목이 알림을 보내지 않는 규칙(`lib/node/inbox.ts:29,79`) |
  | 3. 항목 단위 수정과 평가 | observer 제안을 항목 단위 추가·수정으로만 만든다(통째 재작성 금지, 외부 사례 ACE). 회귀 사례와 holdout으로 평가한 뒤 사람에게 보인다 | D23(지표와 holdout이 먼저), D24(holdout 위치). `evals/`가 비어 있어 사례부터 모아야 한다 |

  1단계(후보 포착)는 별도 spec으로 구현했다(D55) [결정 2026-10-29: 사람]. 2·3단계는 사람이 승인한 뒤 단계마다 별도 spec으로 한다.
  후보 출처 중 "프롬프트의 부정·방향 전환"은 글 패턴으로 가려야 해서 오탐이 얼마나 될지 모른다. 권한 대화상자 거절은 hook으로 오지 않는다.
