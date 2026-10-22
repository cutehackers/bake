# bake

private software factory. 내 Claude Code 작업에 붙는 플러그인으로, 세 가지를 한다.

1. **지금 어디인지 보여 준다.** 작업이 workflow의 어느 단계에 있는지, 어느 경로로 가는지, 무엇이 나를 기다리는지 pane에 그린다.
2. **사람 없이 돌린다.** 작업을 대기열에 넣어 두면 bake가 혼자 PR까지 진행하고, 내 판단이 필요한 것만 inbox로 모은다.
3. **고친 것을 규칙으로 만든다.** 내가 에이전트를 고친 일을 기록해 두면, 회고에서 lint·표준·프롬프트로 바꿔 다음 실행부터 반영한다.

팀 저장소의 스킬과 설정은 고치지 않고, 데이터는 `~/.bake`에만 쓴다. 설계와 결정은 [docs/SPEC.md](docs/SPEC.md), ship과의 연결은
[docs/bake-ship-map.html](docs/bake-ship-map.html)에 있다.

## 설치

```bash
claude plugin install bake --marketplace cutehackers/bake
```

모든 프로젝트에서 bake가 켜진다. 한 프로젝트에서만 쓰려면 그 저장소에서 `--scope local`을 붙여 설치한다.
macOS와 node 24 이상이 필요하다.

설치한 뒤 Claude Code 세션에서 한 번 `/bake-setup`을 실행한다. 터미널 명령 `bake`(`~/.local/bin/bake`)를 만들고,
그 프로젝트의 무인 실행(launchd)을 준비한다. 다른 프로젝트에서 무인 실행을 쓰려면 그 저장소에서 `bake agent install`을 실행한다.

| 할 일 | 명령 |
|---|---|
| 업데이트 | `claude plugin update bake@bake` |
| 잠시 끄기 | `claude plugin disable bake@bake` |
| 삭제 | `bake remove` |
| 기록까지 삭제 | `bake remove --purge` |

`bake remove`는 launchd 에이전트, 터미널 명령, 플러그인을 모두 지운다. 교정과 작업 기록(`~/.bake`)은 `--purge`를 붙여야 지운다.

## 작업 흐름

bake는 작업 하나를 아래 단계로 따라간다. 프로젝트에 workflow 스킬이 있으면(예: ship) 그 스킬이 단계를 진행하고 bake는
단계를 표시하고 기록한다. 없으면 `/bake`가 같은 단계로 진행한다.

```
intake → triage ─┬─ direct ────────────────────────────────────────────────┬─→ plan → implement → accept → verify → review → handoff
                 ├─ design-first: interview → spec → spec-review → slice ──┤
                 └─ research-first: research → (then design-first) ────────┘
```

직행(direct)은 기존 패턴을 따르는 한 영역의 변경, 설계 먼저(design-first)는 새 경계나 계약이 생기는 변경, 조사 먼저(research-first)는 외부 기술을 골라야 하는 변경이다.

| 단계 | 진행하는 쪽 | 사람이 할 일 |
|---|---|---|
| intake, triage | 에이전트 | 없음. pane에 고른 경로가 표시된다 |
| interview | 에이전트 | **[개입] 질문에 답한다.** 목적, 한계, 성공 기준이 정해지지 않았을 때만 묻는다 |
| research | 조사 에이전트 | 없음 |
| spec → spec-review | specifier | **[개입] spec을 읽고 답한다.** 새 경계나 공개 계약을 정하는 질문은 늘 사람에게 온다 |
| slice | tasker | **[개입] 작업 나누기를 승인하거나 합치거나 쪼갠다** |
| plan | 에이전트 | **[개입] 바꿀 파일과 연결 지점을 확인한다.** 공개 계약, 모듈 경계, 보안, 의존성을 건드릴 때만 묻는다 |
| implement, accept, verify | implementer, 검증 명령 | 없음. 검증이 실패하면 에이전트가 고치고 다시 돌린다 |
| review | reviewer | 지적을 기각하거나 보탤 때 `/bake-note`로 남긴다. 3회 고쳐도 통과하지 못하면 **[개입]** inbox 항목이 된다 |
| handoff | 에이전트 | **[개입] PR을 검토하고 merge한다** |

**개입 지점을 알리는 방법**

- 대화형 세션: 질문 창이 뜨고, pane의 그 단계에 `⏸ WAITING ON YOU`가 붙는다. 답하면 표시가 사라진다.
- 무인 실행: 질문과 막힌 일은 inbox 항목이 되고 macOS 알림이 온다. PR이 열려도 알림이 온다. `bake inbox --long`으로 보고
  `bake answer <item>`으로 답하면 멈춘 세션이 이어서 진행한다. 무인으로 못 하는 일은 `bake open <task>`로 이어서 연다.

**pane 표시**: `▶ now`는 지금 단계, `⏸ WAITING ON YOU`는 답을 기다리는 gate, `✓ done`은 끝난 단계, `skipped`는 이 경로가
지나지 않는 단계다. 단계를 확신하지 못하면 마지막 단계에 `?`가 붙는다.

**어느 단계에서든**

- 에이전트가 틀린 것을 고쳤으면 그 자리에서 `/bake-note`를 실행한다. 한 번에 한 건, 이유를 한 줄 넣는다.
- 교정이 5건 쌓이면 bake가 회고를 알린다. `/bake-retro`에서 제안을 하나씩 승인하면 다음 작업부터 반영된다.

## 기능

| 기능 | 쓰는 법 | 하는 일 |
|---|---|---|
| 진행 pane | 자동(`/bake-pane`으로 다시 열기) | 현재 단계, 고른 경로, 답을 기다리는 gate를 다이어그램으로 보여 준다. 프로젝트의 workflow(예: ship)를 그대로 따라간다 |
| 기본 workflow | `/bake` | workflow 스킬이 없는 저장소에서 요청을 받아 spec, 작업 나누기, 구현, 검증, 리뷰, PR까지 진행한다 |
| 교정 기록 | `/bake-note` | 방금 고친 것을 한 건으로 남긴다. 비밀값은 가리고, 코드는 참조로만 남긴다 |
| 회고와 승격 | `/bake-retro` | 쌓인 교정에서 개선 제안을 받아 하나씩 승인한다. 내 층(bake)은 바로 반영하고, 프로젝트 규칙은 그 저장소에 draft PR로 낸다 |
| 무인 실행 | `bake add "<제목>" --prompt "<할 일>"` | 작업마다 worktree를 하나 만들어 sandbox 안에서 돌린다. 검증과 비밀값 검사를 통과해야 push하고 PR을 연다. 동시에 2개까지 돌린다 |
| inbox | `bake inbox --long`, `bake answer <item>` | 답할 gate, 막힌 작업, 병합 대기 PR, 승격 제안을 한곳에 모은다. 답하면 멈춘 세션이 이어서 진행한다. 막히면 macOS 알림이 온다 |
| factory floor | `/bake-floor`, `bake tasks` | 모든 프로젝트의 작업 위치와 inbox를 한 화면에 보여 준다 |
| 대화형으로 넘기기 | `bake open <task>` | 무인으로 못 하는 일(허용 밖 도구, 사람에게 묻기)을 만난 작업을 대화형 세션으로 이어서 연다 |
| 개선 증명 | `bake eval`, `bake metrics`, `bake improve` | 승격한 변경마다 회귀 사례로 확인하고, 지표로 bake 자체의 개선 후보와 줄일 gate를 찾는다 |
| 운영 신호 | `bake collect`, `bake monitor` | CI 실패, revert, 출시 뒤 재발을 교정이나 작업으로 바꾼다 |

모든 명령은 `bin/bake help`로 볼 수 있다. 이 PC에서 bake가 무엇을 보고 있는지는 `bin/bake doctor`로 확인한다.

## 프로젝트에 맞추기

프로젝트마다 다른 값(workflow 단계, 검증 명령, 기준 브랜치, 무인 실행 허용 도구)은 `~/.bake/adapters/<project>.json` 하나에 둔다.
플러그인에는 들어 있지 않으므로 업데이트해도 그대로 남는다.
adapter가 없으면 `/bake`가 저장소를 보고 초안을 만들어 승인을 받는다. 그전에도 교정 기록과 pane은 동작한다.

## 개발

```bash
npm install
```

```bash
npm run check
```

`check`는 타입 검사, node 테스트, mod 테스트(`claude plugin test`), core 검사(core에 프로젝트 이름이 없는지)를 돌린다.
고친 bake를 바로 써 보려면 `bin/bake dev`로 Claude Code를 연다. 설치본 대신 이 checkout이 실린다.
배포는 `.claude-plugin/plugin.json`의 `version`을 올려 push하면 되고, 사용자는 `claude plugin update`로 받는다.

작업 규칙은 [CLAUDE.md](CLAUDE.md), 완료 조건 검증 기록은 [docs/acceptance.md](docs/acceptance.md), 지난 기록은
[docs/history/](docs/history/)에 있다.
