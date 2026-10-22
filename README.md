# bake

private software factory. 내 Claude Code 작업에 붙는 플러그인으로, 세 가지를 한다.

1. **지금 어디인지 보여 준다.** 작업이 workflow의 어느 단계에 있는지, 어느 경로로 가는지, 무엇이 나를 기다리는지 pane에 그린다.
2. **사람 없이 돌린다.** 작업을 대기열에 넣어 두면 bake가 혼자 PR까지 진행하고, 내 판단이 필요한 것만 inbox로 모은다.
3. **고친 것을 규칙으로 만든다.** 내가 에이전트를 고친 일을 기록해 두면, 회고에서 lint·표준·프롬프트로 바꿔 다음 실행부터 반영한다.

팀 저장소의 스킬과 설정은 고치지 않고, 데이터는 `~/.bake`에만 쓴다. 설계와 결정은 [docs/SPEC.md](docs/SPEC.md), ship과의 연결은
[docs/bake-ship-map.html](docs/bake-ship-map.html)에 있다.

## 켜기

```bash
~/workspace/bake/bin/bake
```

터미널에서 이 세션에만 bake를 켜서 Claude Code를 연다.

```bash
~/workspace/bake/bin/bake install ~/workspace/<project>
```

Desktop에서 쓸 프로젝트마다 한 번 설치한다. 그 프로젝트의 `.claude/settings.local.json`이 gitignore돼 있어야 한다.

```bash
~/workspace/bake/bin/bake agent install
```

무인 실행을 쓸 프로젝트에서 한 번 실행한다. launchd가 대기열을 지켜본다.

bake를 고친 뒤에는 `bin/bake sync`로 설치본을 갱신한다.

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

프로젝트마다 다른 값(workflow 단계, 검증 명령, 기준 브랜치, 무인 실행 허용 도구)은 `adapters/<project>.json` 하나에 둔다.
adapter가 없으면 `/bake`가 저장소를 보고 초안을 만들어 승인을 받는다. 그전에도 교정 기록과 pane은 동작한다.

## 개발

```bash
npm install
```

```bash
npm run check
```

`check`는 타입 검사, node 테스트, mod 테스트(`claude plugin test`), core 검사(core에 프로젝트 이름이 없는지)를 돌린다.
작업 규칙은 [CLAUDE.md](CLAUDE.md), 완료 조건 검증 기록은 [docs/acceptance.md](docs/acceptance.md), 지난 기록은
[docs/history/](docs/history/)에 있다.
