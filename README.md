# bake

private software factory. Claude Code 플러그인으로 동작한다.

설계와 결정, 단계, 아직 정할 일은 [docs/SPEC.md](docs/SPEC.md)에 있다. ship과의 연결은
[docs/bake-ship-map.html](docs/bake-ship-map.html)에 그렸다.

## 하는 일

- **교정을 규칙으로**: `/bake-note`로 교정을 한 건씩 남기고, `/bake-retro`가 observer의 제안을 하나씩
  승인받아 내 층(bake의 스킬·에이전트·hook)에 반영하거나, 프로젝트 규칙이면 그 프로젝트에 draft PR을 연다.
- **진행 위치**: hook과 workflow mod가 도구 이벤트로 단계를 판별하고 pane의 다이어그램에 현재 위치,
  고른 경로, 기다리는 gate를 그린다. `/bake-floor`는 모든 작업과 inbox를 보여 준다.
- **사람 없이 돌리기**: `bake add`로 작업을 넣으면 launchd가 깨운 `bake tick`이 작업마다 worktree 하나로
  `claude -p`를 띄운다. `-p`에는 `AskUserQuestion`이 없어서 무인 세션은 `bake ask`로 묻고 끝나며, 답하면 같은
  세션이 이어진다. 막힌 일은 inbox로 모이고, 커밋·push·PR은 검증과 기계 방어선을 통과할 때만 자동으로 한다.
  무인 세션은 자기 gate에 답하거나 bake 변경을 승인하지 못한다(D10).
- **개선 증명**: 회귀·holdout 사례(`claude plugin eval`), 지표, self-improvement 후보, gate 줄이기.
- **운영 신호**: CI 실패와 monitor 명령이 작업을 넣고, 출시 뒤 재발하면 교정으로 남는다.

## 켜기

터미널(이 세션에만):

```bash
~/workspace/bake/bin/bake
```

Desktop(프로젝트마다 한 번, 그 프로젝트의 `.claude/settings.local.json`이 gitignore돼 있어야 한다):

```bash
~/workspace/bake/bin/bake install ~/workspace/<project>
```

bake를 고친 뒤 설치본을 갱신:

```bash
~/workspace/bake/bin/bake sync
```

무인 실행용 launchd 에이전트(프로젝트마다):

```bash
~/workspace/bake/bin/bake agent install
```

## 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `bake add "<제목>" --prompt "<할 일>"` | 작업을 대기열에 넣는다 |
| `bake inbox --long` | 답할 gate, 막힌 작업, 병합 대기 PR, 승격 제안 |
| `bake answer <item> --option 1` | gate에 답한다(같은 세션이 이어서 진행) |
| `bake open <task>` | 대화형으로 넘어간 작업을 이어서 연다 |
| `bake retry <task>` | 실행기가 뜨지 못해 실패한 작업을 다시 시작한다 |
| `bake tasks`, `bake doctor` | 작업 상태, bake가 이 저장소에서 보는 것 |
| `bake metrics`, `bake gates stats` | 지표와 gate 통계 |
| `bake help` | 모든 명령 |

데이터는 `$BAKE_HOME`(기본 `~/.bake`)에만 쓰고, 회사 코드는 어디에도 복사하지 않는다(D32).

## 개발

```bash
npm install
npm run check
```

`check`는 타입 검사, node 테스트, mod 테스트(`claude plugin test`), core 검사(A7)를 돌린다.
