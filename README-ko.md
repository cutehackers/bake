# Bake

[English](README.md) · 한국어

Bake는 Claude Code 플러그인입니다. 코딩 작업을 요청 한 줄에서 pull request까지 이어 주고, 지금 누가 일하는지와
내가 할 일이 있는지를 늘 한 줄로 보여 줍니다.

- **한 번만 부탁하면 됩니다.** `/bake <할 일>`을 입력하면 bake가 접근 방법을 정하고, 테스트부터 쓰고, 구현하고,
  검증과 리뷰를 거쳐 pull request를 엽니다.
- **내 판단이 필요한 곳에서만 묻습니다.** 설계 선택, 작업 나누기, 마지막 merge처럼 내가 정할 일이 생기면 짧게 묻고,
  나머지는 스스로 진행합니다.
- **어디까지 왔는지 보입니다.** 대화창 옆 pane의 첫 줄이 지금 일어나는 일이나 내가 할 일을 한 문장으로 알려 줍니다.
- **내 교정에서 배웁니다.** agent를 바로잡았을 때 `/bake-note`로 기록해 두면, 회고에서 그 교정을 다음 작업의 규칙으로 바꿉니다.

bake는 팀의 스킬이나 설정 파일을 고치지 않습니다. 자기 데이터는 `~/.bake`에만 씁니다.

## 이렇게 보입니다

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/pane-waiting.svg" alt="내 차례의 Desktop pane: 카드가 spec의 남은 결정 2개에 답하라고 하고, 첫 결정과 추천안, 그 결정 위치로 HTML spec을 여는 버튼을 보인다"></td>
    <td width="50%" valign="top"><img src="docs/images/pane-working.svg" alt="구현 agent가 코드를 쓰는 동안의 Desktop pane: 파란 카드와 그 아래 나를 기다리는 inbox 항목 버튼"></td>
  </tr>
  <tr>
    <td valign="top"><b>내 차례.</b> 첫 줄이 할 일 하나를 말합니다. 이 그림에서는 spec에 남은 결정이 2개 있습니다. 카드는 첫 결정과 추천안을 보이고, 버튼을 누르면 spec이 그 결정 위치에서 열립니다.</td>
    <td valign="top"><b>작업 중.</b> 카드가 누가 무엇을 하는지 말합니다. 나를 기다리는 항목은 그 아래에 나오고, 그 자리에서 바로 답할 수 있습니다.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/pane-stopped.svg" alt="handoff가 멈춘 뒤의 Desktop pane: 카드가 멈춘 이유를 말하고, 한 줄이 inbox 항목을 가리킨다"></td>
    <td valign="top"><img src="docs/images/pane-done.svg" alt="pull request가 열린 뒤의 Desktop pane: 카드가 리뷰하고 merge하라고 하고, 맥락 줄에 PR opened가 보인다"></td>
  </tr>
  <tr>
    <td valign="top"><b>멈춤.</b> 카드가 무엇이 왜 멈췄는지 말합니다. 자세한 내용은 inbox에 있고, 한 번 누르면 열립니다.</td>
    <td valign="top"><b>pull request 열림.</b> 검사를 모두 통과했습니다. 마지막 단계인 리뷰와 merge는 내 몫입니다.</td>
  </tr>
</table>

pane은 Claude Code 세션을 열면 저절로 뜹니다. Desktop 앱과 터미널 모두에서 뜹니다. 닫았다면 `/bake-pane`으로 다시 엽니다.

## 시작하기 전에

| 필요한 것            | 확인 방법          |
| -------------------- | ------------------ |
| macOS                |                    |
| Claude Code          | `claude --version` |
| Node 24 이상         | `node --version`   |
| 작업할 git 저장소(테스트 명령이 있으면 좋습니다) | `git status` |

bake의 hook과 명령은 내 컴퓨터의 Node로 돕니다. Claude Code를 실행하는 셸에서 `node --version`이 v24 이상이어야 합니다.

## 설치

아무 터미널에서 명령 하나면 됩니다.

```bash
claude plugin install bake --marketplace cutehackers/bake
```

이 명령은 bake marketplace를 추가하고 모든 프로젝트에서 bake를 켭니다. 한 저장소에서만 쓰려면 그 저장소 안에서 같은 명령 끝에
`--scope local`을 붙여 실행합니다. 이미 열려 있는 Claude Code 세션은 다시 시작하거나 `/reload-plugins`를 실행해야 bake가 보입니다.

## 빠른 시작

1. **저장소에서 Claude Code를 열고 작은 작업을 맡깁니다.**

   ```text
   /bake 주문 목록에 CSV 내보내기 버튼을 단다. 완료 조건: UTF-8 BOM으로 내려받고 단위 테스트가 있다
   ```

   할 일, 언제 끝난 것으로 볼지, 건드리지 말아야 할 것을 적으면 충분합니다.

2. **처음 한 번 설정 질문 세 개에 답합니다.** 저장소에서 처음 `/bake`를 실행하면 묻습니다.

   | 질문           | 답하는 법                                                                                  |
   | -------------- | ------------------------------------------------------------------------------------------ |
   | 검증 명령      | bake가 찾은 테스트 명령이 맞으면 확인하고, 아니면 평소 쓰는 명령(`npm test`, `./gradlew test` 등)을 적습니다 |
   | spec 위치      | **user**는 spec을 저장소 밖 `~/.bake`에 둡니다. **project**는 `docs/specs/`에 두어 pull request에 함께 올립니다. 저장소에 이미 spec과 작업을 두는 자리가 있으면 그 자리를 쓰는 **adopt the layout**을 권합니다. 팀 저장소라면 팀과 먼저 정합니다 |
   | 무인 실행      | 작업을 줄 세워 두고 자리를 비운 사이 bake가 처리하게 하려면 켭니다. 나중에 켜도 됩니다 |

3. **pane을 봅니다.** pane이 누가 일하는지 보여 줍니다. 첫 줄이 `⏸ Your turn:`으로 바뀌면 bake가 나를 기다리는 것이고,
   질문은 대화창에 있습니다.

4. **pull request를 리뷰하고 merge합니다.** bake는 테스트와 자체 리뷰를 통과한 뒤에만 pull request를 엽니다. merge는 하지 않습니다.

이것이 한 바퀴의 전부입니다. 아래 절들은 그 사이에 무슨 일이 일어나는지와 더 할 수 있는 일을 설명합니다.

### 선택: 터미널 명령

Claude Code 세션에서 `/bake-setup`을 한 번 실행합니다. 그러면 `bake` 명령(`~/.local/bin/bake`)이 생겨서, 터미널에서도
작업을 줄 세우고 inbox를 읽고 설정을 확인할 수 있습니다. `~/.local/bin`이 PATH에 없다고 나오면 셸 설정 파일(`~/.zshrc`)에
아래 줄을 더합니다.

```bash
export PATH="$HOME/.local/bin:$PATH"
```

그다음 `bake doctor`를 실행하면 bake가 보는 것(플러그인, Node, 프로젝트와 그 설정)을 한눈에 확인할 수 있습니다.

## bake가 작업을 처리하는 방법

bake는 요청을 읽고 네 가지 경로 중 하나를 고릅니다. 내가 고를 필요는 없습니다. pane이 어떤 경로를 왜 골랐는지 보여 줍니다.

| 경로                | 언제                                                  | 내가 할 일                                        |
| ------------------- | ----------------------------------------------------- | ------------------------------------------------- |
| **바로**(Direct)    | 코드에 이미 있는 방식을 따르는 변경                   | pull request merge                                |
| **해 보고 먼저**(Try first) | 설계가 정해지지 않았지만 코드로 해 보면 알 수 있을 때 | 시험으로 정하지 못한 질문에 답하고 merge          |
| **설계 먼저**(Design first) | 새 경계나 공개 계약이 생기는 변경             | spec을 읽고 질문에 답하고, 작업 나누기를 승인하고, merge |
| **조사 먼저**(Research first) | 라이브러리나 외부 기술을 먼저 골라야 할 때  | 비교표를 보고 고른 뒤 설계 먼저와 같이 진행       |

설계가 정해지지 않은 변경은 **해 보고 먼저**가 기본입니다. bake는 질문마다 답을 낼 수 있는 가장 작은 시험 코드를 짜서
돌려 보고, 끝나면 지웁니다. 알게 된 것은 짧은 spec으로 남깁니다. 이 spec에는 변경의 미니맵(어떤 개념이 생기고 코드의 어디에 있는지)이 들어 있습니다.

- 질문 하나를 해 볼 때마다 `시험 1/3: <질문> → 답: <결과>. 계속` 같은 판정 한 줄을 보입니다.
- 작업 트리가 깨끗할 때만 시작합니다. commit하지 않은 내 파일은 commit하지도 지우지도 않습니다. 트리가 깨끗하지 않으면
  어떤 파일인지 알려 주고 설계 먼저로 갑니다.
- 답하려면 공개 계약, 모듈 경계, 보안, 기존 의존성을 바꿔야 하거나, 시험 코드가 모듈 하나를 넘거나, 두 번 해도 답이 없으면
  묻지 않고 설계 먼저로 바꿉니다. 새 라이브러리를 골라야 하면 조사 먼저로 바꿉니다.

어느 경로든 그다음은 같습니다. 테스트를 먼저 쓰고, 구현하고, 검증 명령을 돌리고, 따로 있는 리뷰 agent가 리뷰합니다(고치기는
최대 세 번). 그리고 pull request를 엽니다.

## bake가 나를 부를 때

- **세션 안에서:** 질문이 대화창에 나오고, pane 첫 줄이 `⏸ Your turn:`과 할 일로 바뀝니다. 질문은 짧고 한 번에 하나만
  정하며, 추천안이 붙어 있습니다.
- **자리를 비웠을 때:** 무인 실행의 질문은 macOS 알림과 함께 inbox로 갑니다. pane이나 `/bake-floor`에서 보거나, 터미널에서
  `bake inbox --long`으로 읽고 `bake answer <항목>`으로 답합니다. 답하면 멈춘 작업이 이어집니다.

단계마다 내가 하는 일:

| 단계                      | 일하는 쪽                   | 내가 할 일                                                                 |
| ------------------------- | --------------------------- | -------------------------------------------------------------------------- |
| intake, triage            | agent                       | 없음. pane에 고른 경로가 나옵니다                                          |
| interview                 | agent                       | **질문에 답합니다.** 목적, 한계, 성공 기준이 아직 정해지지 않았을 때만 묻습니다 |
| research                  | agent                       | 없음                                                                       |
| spec → spec review        | specifier agent(해 보고 먼저에서는 세션이 짧은 spec을 직접 씁니다) | **spec을 읽고 답합니다.** 새 경계나 계약에 관한 결정은 늘 나에게 옵니다. 해 보고 먼저에서는 시험으로 정하지 못한 결정만 묻습니다 |
| slice                     | tasker agent                | **작업 나누기를 승인하거나, 합치거나, 나눕니다**                           |
| plan                      | agent                       | **바꿀 파일과 연결 지점을 확인합니다.** 계약, 경계, 보안, 의존성을 건드릴 때 묻습니다(해 보고 먼저에서는 늘 묻습니다) |
| implement, verify         | 구현 agent, 검증 명령       | 없음. 검증이 실패하면 고치고 다시 돌립니다                                 |
| review                    | 리뷰 agent                  | 없음. 세 번 고쳐도 통과하지 못하면 inbox 항목이 됩니다                     |
| handoff                   | agent                       | **pull request를 리뷰하고 merge합니다**                                    |

## 더 할 수 있는 일

### 작업을 줄 세우고 다른 일 하기

무인 실행을 켭니다(설정 질문 세 번째, 또는 저장소에서 `bake agent install`). 그다음:

```bash
bake add "로그인 버튼 문구" --prompt "로그인 버튼 문구를 '시작하기'로 바꾼다. 다른 화면은 건드리지 않는다"
```

bake는 줄 선 작업마다 따로 worktree를 만들고 sandbox 안에서 pull request까지 진행합니다. 한 번에 두 개까지 돌립니다.
검증과 비밀값 검사를 통과해야만 push합니다. 내가 필요하면 알림이 옵니다. `/bake-floor`(또는 `bake tasks`)가 모든 작업을
보여 줍니다. 무인 실행이 할 수 없는 일에 막히면 `bake open <작업>`으로 대화형 세션에서 이어 갑니다.

### 내 교정으로 bake 가르치기

agent를 바로잡은 직후에 실행합니다.

```text
/bake-note
```

교정 하나에 이유 한 줄을 적습니다. 다섯 개가 쌓이면 bake가 `/bake-retro`를 권합니다. 회고는 규칙, 검사, 프롬프트 변경을
제안하고, 나는 하나씩 승인합니다. 프로젝트에 속한 규칙은 그 저장소에 draft pull request로 갑니다.

### 다른 세션에서 작업 이어 가기

이전 세션에 작업을 넘겨 달라고 하면, 첫 줄이 `bake task: <task-id>`인 짧은 brief를 씁니다. 이것을 새 세션에 붙여 넣으면
bake가 같은 작업을 마지막 단계부터 이어 갑니다. 이전 세션의 pane은 맥락 줄 끝에 `held by another session`을 붙이고,
작업이 나를 기다리면 `⏸ Your turn: Answer in the session that holds this task`라고 알려 줍니다.

## 명령 한눈에 보기

| 하려는 일                   | 쓰는 곳                                   |
| --------------------------- | ----------------------------------------- |
| 작업 시작                   | `/bake <요청>`                            |
| pane 다시 열기              | `/bake-pane`                              |
| 모든 작업과 inbox 보기      | `/bake-floor`, `bake tasks`               |
| 교정 기록                   | `/bake-note`                              |
| 교정을 규칙으로             | `/bake-retro`                             |
| 터미널 명령 설정            | `/bake-setup`                             |
| 작업 줄 세우기              | `bake add "<제목>" --prompt "<할 일>"`    |
| inbox 읽고 답하기           | `bake inbox --long`, `bake answer <항목>` |
| 막힌 작업 이어 가기         | `bake open <작업>`                        |
| 설정 확인                   | `bake doctor`                             |
| 전체 명령                   | `bake help`                               |

## 프로젝트 설정

bake는 저장소마다 설정 파일 하나(`~/.bake/adapters/<project>.json`)를 저장소 밖에 둡니다. 여기에는 검증 명령, 기준 branch,
push하면 안 되는 경로, 무인 실행에서 쓸 수 있는 도구, spec 위치가 들어 있습니다. 설정 질문 세 개가 이 파일을 대신 써 주므로
JSON을 직접 고칠 일은 없습니다. 터미널에서 설정하거나 답을 바꾸려면:

```bash
cd ~/work/my-app
bake adapter infer        # 저장소를 보고 설정 초안을 만든다
bake adapter show         # 초안을 확인한다
bake adapter approve --verify --specs user --unattended
```

| 플래그                     | 뜻                                                    |
| -------------------------- | ----------------------------------------------------- |
| `--verify`                 | bake가 찾은 검증 명령이 실제로 테스트를 돌린다        |
| `--verify-command "<cmd>"` | 대신 이 검증 명령을 쓴다                              |
| `--specs user\|project`    | spec 위치. project는 `docs/specs`를 쓴다              |
| `--specs-dir <path>`       | 저장소 안 다른 폴더에 둔다(저장소 루트 기준 경로)     |
| `--unattended`             | 무인 실행도 켠다(`bake agent install`)                |

답을 바꾸려면 다른 플래그로 `bake adapter approve`를 다시 실행합니다.

무인 실행은 승인된 검증 명령이 있을 때만 push하고 pull request를 엽니다. 없으면 commit에서 멈추고 inbox로 묻습니다.
spec은 하나가 폴더 하나(`specs/<YYYY-MM-DD>-<slug>/`)이고, 그 안에 브라우저로 여는 `spec.html`, `research/`, `tasks/`가
있습니다. `bake spec list`가 spec마다 상태를 보여 줍니다.

저장소에 이미 자기 workflow 스킬이 있다면 `bake adapter approve --skill <이름>`으로 등록하고, pane이 따라갈 수 있게 그 스킬의
단계를 adapter의 `stage_map`과 `graph`에 적습니다. 나머지 필드는 [SPEC §4.9](docs/SPEC.md)에 있습니다. 파일을 직접 고쳤다면
`bake adapter validate`로 확인합니다.

## 업데이트와 삭제

| 하려는 일              | 실행                                          |
| ---------------------- | --------------------------------------------- |
| 업데이트               | `claude plugin update bake@bake` 뒤 Claude Code 다시 시작 |
| 잠시 끄기              | `claude plugin disable bake@bake`             |
| 삭제                   | `bake remove`                                 |
| 데이터까지 삭제        | `bake remove --purge`                         |

`bake remove`는 launchd agent, 터미널 명령, 플러그인을 지웁니다. `~/.bake`의 교정 기록과 작업 이력은 `--purge`를 붙여야만
지웁니다. 아무것도 지우지 않고 `--purge`가 지울 내 파일 목록만 보려면 먼저 `bake remove --purge --dry-run`을 실행합니다. 터미널 명령이 없다면 `/bake-setup`을 열고 bake를
삭제해 달라고 하면 됩니다.

## 문제가 생기면

| 이렇게 보이면                              | 이렇게 합니다                                                         |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `/bake`를 모르는 명령이라고 한다           | Claude Code를 다시 시작하거나 `/reload-plugins`를 실행합니다. `claude plugin list`에 `bake@bake`가 켜져 있어야 합니다 |
| 터미널에서 `bake: command not found`       | `/bake-setup`을 실행하고, 위 안내대로 `~/.local/bin`을 PATH에 더합니다 |
| pane이 보이지 않는다                       | `/bake-pane`을 실행합니다                                             |
| `bake doctor`가 `enabled NO`라고 한다      | `fix` 줄의 명령을 실행한 뒤 `/reload-plugins`를 실행합니다            |
| 무인 작업이 멈췄다                         | `bake inbox --long`이 이유를 알려 줍니다. 답하거나 `bake open <작업>`으로 이어 갑니다 |

## 구조

![bake 구조: 나, Claude Code 세션 안의 bake, 무인 실행, ~/.bake 데이터, 프로젝트 저장소](docs/bake-architecture.svg)

세션 안에서는 `/bake` 스킬이 일을 하고, bake의 hook이 도구 호출을 하나씩 읽어 pane에 단계를 그립니다. 무인 실행은 launchd가
시작합니다. 줄 선 작업마다 따로 worktree를 만들고 sandbox 안에서 `claude -p`로 돌립니다. 모든 기록은 `~/.bake`에 남습니다.
저장소에 닿는 것은 branch, pull request, 내가 승인한 규칙의 draft pull request뿐입니다.

![bake workflow: 작업 하나의 시작부터 merge까지, 내가 필요한 때, 교정에서 배우기](docs/bake-flow.svg)

설계와 그 뒤의 결정은 모두 [docs/SPEC.md](docs/SPEC.md)에 있습니다.

## 개발

```bash
npm install
npm run check
```

`check`는 타입 검사, node 테스트, mod 테스트(`claude plugin test`), core 검사와 구조 검사를 돌립니다. 고친 bake를 바로 써 보려면
`bin/bake dev`로 Claude Code를 엽니다. 설치본 대신 이 checkout을 싣습니다. 버전과 배포는 [docs/PUBLISH.md](docs/PUBLISH.md),
작업 규칙은 [CLAUDE.md](CLAUDE.md), 완료 조건 기록은 [docs/acceptance.md](docs/acceptance.md)에 있습니다.
