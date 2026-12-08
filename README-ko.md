# Bake

[English](README.md) · 한국어

A software factory. 내 Claude Code 작업에 붙는 플러그인으로, 세 가지를 한다.

1. **지금 어디인지 보여 준다.** 작업이 workflow의 어느 단계에 있는지, 어느 경로로 가는지, 무엇이 나를 기다리는지 pane에 그린다.
2. **사람 없이 돌린다.** 작업을 대기열에 넣어 두면 bake가 혼자 PR까지 진행하고, 내 판단이 필요한 것만 inbox로 모은다.
3. **고친 것을 규칙으로 만든다.** 내가 에이전트를 고친 일을 기록해 두면, 회고에서 lint·표준·프롬프트로 바꿔 다음 실행부터 반영한다.

팀 저장소의 스킬과 설정은 고치지 않고, 데이터는 `~/.bake`에만 쓴다. 설계와 결정은 [docs/SPEC.md](docs/SPEC.md)에 있다.

## 화면

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/images/pane-waiting.svg" alt="사람 차례의 Desktop pane: spec에 남은 결정 2개에 답하라는 카드, 첫 결정과 추천안, 그 결정 위치에서 HTML spec을 여는 버튼"></td>
    <td width="50%" valign="top"><img src="docs/images/pane-working.svg" alt="implementer가 코드를 쓰는 동안의 Desktop pane: 파란 카드 아래 나를 기다리는 inbox 항목이 버튼으로 보인다"></td>
  </tr>
  <tr>
    <td valign="top"><b>내 차례.</b> 첫 줄이 지금 할 일 하나를 말한다. 이 그림은 spec에 남은 결정이 2개인 경우다. 카드에 첫 결정과 추천안이 나오고, 버튼을 누르면 spec이 그 결정 위치에서 열린다.</td>
    <td valign="top"><b>진행 중.</b> 카드가 누가 무엇을 하는지 말한다. inbox에서 나를 기다리는 항목은 그 아래에 나오고, 그 자리에서 답할 수 있다.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/pane-stopped.svg" alt="handoff가 멈춘 Desktop pane: 카드가 이유를 말하고, 한 줄이 inbox 항목을 가리킨다"></td>
    <td valign="top"><img src="docs/images/pane-done.svg" alt="pull request를 연 뒤의 Desktop pane: 카드가 리뷰하고 merge하라고 말하고, 맥락 줄에 PR opened가 나온다"></td>
  </tr>
  <tr>
    <td valign="top"><b>멈춤.</b> 카드가 무엇이 왜 멈췄는지 말한다. 자세한 내용은 inbox에 있고, 한 번 누르면 열린다.</td>
    <td valign="top"><b>pull request 열림.</b> 검사를 모두 통과했고, 마지막 단계는 내 몫이다. 리뷰하고 merge한다.</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/images/pane-terminal.svg" alt="터미널 pane, 같은 화면을 글자로 그림"></td>
    <td valign="top"><img src="docs/images/pane-floor.svg" alt="factory floor, 모든 작업과 inbox"></td>
  </tr>
  <tr>
    <td valign="top"><b>터미널.</b> 같은 pane을 Claude Code 터미널에서 같은 순서의 글자로 그린다.</td>
    <td valign="top"><b>factory floor</b>(<code>/bake-floor</code>). 무인 작업 전체와 나를 기다리는 inbox 항목.</td>
  </tr>
</table>

pane은 Claude Code 세션에서 저절로 열린다. 다시 열려면 `/bake-pane`. 이미지는 pane의 렌더러로 그렸다
([docs/images/render-pane.ts](docs/images/render-pane.ts)).

## 설치

macOS와 node 24 이상이 필요하다.

1. 플러그인을 설치한다. 모든 프로젝트에서 bake가 켜진다. 한 프로젝트에서만 쓰려면 그 저장소에서 `--scope local`을 붙인다.

   ```bash
   claude plugin install bake --marketplace cutehackers/bake
   ```

2. 저장소 안의 Claude Code 세션에서 `/bake-setup`을 한 번 실행한다. 터미널 명령 `bake`(`~/.local/bin/bake`)를 만들고,
   그 저장소의 무인 실행(launchd)을 준비한다.
3. 첫 작업을 시작한다: `/bake <할 일>`. 저장소에서 처음 실행하면 그 저장소의 설정을 승인하라고 묻는다
   ([프로젝트 설정](#프로젝트-설정-project-configuration)).

| 할 일         | 명령                              |
| ------------- | --------------------------------- |
| 업데이트      | `claude plugin update bake@bake`  |
| 잠시 끄기     | `claude plugin disable bake@bake` |
| 삭제          | `bake remove`                     |
| 기록까지 삭제 | `bake remove --purge`             |

`bake remove`는 launchd 에이전트, 터미널 명령, 플러그인을 모두 지운다. 교정과 작업 기록(`~/.bake`)은 `--purge`를 붙여야 지운다. `--purge`는 지우기 전에 그 안의 내 파일(adapter, spec, 교정 등)의 경로와 개수를 보여 준다.

### 프로젝트 설정 (Project Configuration)

bake는 저장소마다 adapter 파일 하나(`~/.bake/adapters/<project>.json`)로 그 프로젝트를 다룬다. 이 파일에는 검증 명령, 기준
브랜치, push gate가 막을 경로, 무인 실행 허용 도구, spec 위치가 들어간다. 저장소 안에는 아무것도 쓰지 않는다.

1. 저장소에서 처음 `/bake`를 실행하면(또는 저장소 안에서 `/bake-setup`을 실행하면) bake가 adapter 초안을 만들고 세 가지를 묻는다.

   | 질문      | 답                                                                                                   |
   | --------- | ---------------------------------------------------------------------------------------------------- |
   | 검증 명령 | 감지한 명령이 맞음, 또는 테스트를 돌리는 명령을 직접 입력                                             |
   | spec 위치 | **user**(기본): `~/.bake/<project>/specs/`, 커밋되지 않음. **project**: 저장소의 `docs/specs/`, spec이 변경과 함께 PR에 들어감. 팀 저장소라면 팀과 먼저 합의한다 |
   | 무인 실행 | 켬(launchd가 이 저장소의 대기 작업을 돌림), 또는 나중에                                              |

   bake가 답을 adapter에 적고, 무인 실행을 켜면 launchd 에이전트까지 설치한다. JSON을 직접 고칠 필요가 없다.
   검증 명령이 승인되어야 무인 실행이 push와 PR까지 간다. 승인되지 않았으면 커밋까지만 하고 inbox에 묻는다.

2. 터미널에서 같은 일을 하려면:

   ```bash
   cd ~/work/my-app
   bake adapter infer        # 초안을 ~/.bake/adapters/my-app.json에 쓴다
   bake adapter show         # 초안 확인
   bake adapter approve --verify --specs user --unattended
   ```

   | 플래그                     | 뜻                                                  |
   | -------------------------- | --------------------------------------------------- |
   | `--verify`                 | 감지한 검증 명령이 실제로 테스트를 돌린다           |
   | `--verify-command "<cmd>"` | 이 명령을 검증 명령으로 쓰고 승인한다               |
   | `--specs user\|project`    | spec 위치. project는 `docs/specs`                   |
   | `--specs-dir <path>`       | 다른 폴더를 쓰는 project scope. 저장소 최상위 기준 경로 |
   | `--unattended`             | `bake agent install`까지 한다                       |

   답을 바꾸려면 다른 답으로 `bake adapter approve`를 다시 실행한다.

3. spec 하나는 폴더 하나(`specs/<YYYY-MM-DD>-<slug>/`)이고 `spec.html`(브라우저로 여는 HTML 한 장, 예전 spec은 `spec.md`), `research/`, `tasks/`가 들어간다. `bake spec list`가 spec마다
   상태(draft, approved, implemented, abandoned)를 보여 준다. 상태는 project scope에서도 늘 `~/.bake`에 둔다.

4. 설정 상태는 `bake doctor`로, 실제로 쓰는 폴더는 `bake paths`로 확인한다.

adapter는 플러그인 밖에 있으므로 업데이트해도 남는다. adapter가 없어도 교정 기록과 pane은 동작한다. 나머지 필드는
[SPEC §4.9](docs/SPEC.md)에 있고, 파일을 직접 고쳤다면 `bake adapter validate`로 형식을 확인한다.
고급: 프로젝트에 이미 자기 workflow 스킬이 있다면 `bake adapter approve --skill <name>`으로 등록한다. 이름을 바꿀 때도 같다.
이 명령은 시작 규칙과 검증 단계 규칙, 기본 graph만 쓴다. 그 스킬의 다른 단계는 adapter의 `stage_map`, `graph`에 직접 써서
pane이 따라가게 한다. bake는 다른 스킬의 흐름을 스스로 알아내지 않는다.

## 사용 시나리오

처음이라면 1번부터 해 본다. 요청에는 할 일, 완료 기준, 정해야 할 것, 범위 밖을 적는다.

### 1. 작은 기능 하나를 맡긴다

```text
/bake CSV 내보내기 추가. 완료: 목록 화면 버튼, UTF-8 BOM, 단위 테스트
```

- bake가 요청과 저장소 규칙을 읽고 경로를 고른다. 기존 패턴을 따르는 변경이면 직행(direct)이다.
- 테스트를 먼저 쓰고 구현한 뒤 검증 명령과 리뷰를 거쳐 PR을 연다.
- **내가 할 일**: 그 저장소에서 처음이면 설정 질문 세 개에 답한다. 마지막에 PR을 검토하고 merge한다.

### 2. 설계가 필요한 기능을 만든다

```text
/bake 셀에 즐겨찾기 표시 추가. 상태는 서버에 저장, 오프라인 처리는 정해야 해. 완료: 길게 눌러 토글, 새로고침 후 유지, 테스트
```

- 새 경계나 계약이 생기면 설계 먼저(design-first)로 간다. spec을 쓰고, 정할 것을 질문으로 모아 묻는다.
- 설계가 갈리지만 해 보면 알 수 있으면 해 보고 먼저(spike-first)로 간다. 버릴 코드를 짧게 돌려 보고 지운 뒤, 알게 된 것을
  짧은 spec에 남긴다. 짧은 spec은 일반 spec과 형식이 같고, 구현물의 미니맵(개념과 관계, 코드 자리)을 담는다.
  해 보고도 남은 결정이 있을 때만 그 spec으로 질문한다. 없으면 계획 질문 하나로 보인다.
  작업 트리가 깨끗할 때만 시작하고, commit하지 않은 내 파일은 commit하지도 지우지도 않는다(`bake spike`).
  질문 하나를 해 볼 때마다 `시험 1/3: <질문> → 답: <결과>. 계속` 같은 판정 한 줄을 보인다. 답하려면 공개 계약, 모듈
  경계, 보안, 기존 의존성을 바꿔야 하거나, 시험 코드가 모듈 하나를 넘거나, 두 번 해도 답이 없으면 시험 코드를 지우고
  묻지 않고 설계 먼저로 바꾼다.
- **내가 할 일**: spec을 읽고 질문에 답한다. 작업 나누기를 승인한다. 그 뒤 구현은 bake가 작업 단위로 진행한다.

### 3. 기술부터 골라야 한다

```text
/bake 영수증 PDF 생성. 라이브러리 후보를 라이선스, 크기, 한글 폰트로 비교해 먼저 보여 줘
```

- 조사 먼저(research-first)로 간다. 후보를 조사한 결과를 spec 옆에 남기고, 어떤 기술을 쓸지는 spec 질문에서 정한다.
- **내가 할 일**: 비교 결과를 보고 고른다. 나머지는 2번과 같다.

### 4. 맡겨 두고 다른 일을 한다

```bash
bake add "버튼 문구" --prompt "로그인 버튼 문구를 '시작하기'로. 다른 화면은 건드리지 마. 테스트 기대값도 고쳐 줘"
```

- 무인 실행을 켠 저장소라면 bake가 작업마다 worktree를 만들어 혼자 PR까지 간다. 여러 개를 넣어도 된다.
- 내 판단이 필요하면 macOS 알림이 온다. `bake inbox --long`으로 보고 `bake answer <item>`으로 답하면 멈춘 작업이 이어 간다.
- 무인으로 할 수 없는 일을 만나면 `bake open <task>`로 대화형 세션에서 이어 간다. 전체 진행은 `/bake-floor`에서 본다.
- **내가 할 일**: 알림에 답하고 PR을 merge한다.

### 5. 에이전트가 틀린 것을 고쳤다

```text
/bake-note
```

- 고친 그 자리에서 실행한다. 한 번에 한 건, 이유를 한 줄 넣는다.
- 교정이 5건 쌓이면 bake가 회고를 알린다. `/bake-retro`에서 제안을 하나씩 승인하면 다음 작업부터 반영된다.
  특정 건을 꼭 보게 하려면 `/bake-retro 이번 주 enum 이름 건은 꼭 봐 줘`처럼 적는다.

### 6. /bake 작업을 다른 세션에서 이어 간다

```text
bake task: <task-id>
Run `bake task bind <task-id>` first, then announce each stage with `bake stage <id>`.
```

- 이전 세션에 작업을 넘겨 달라고 하면, 첫 줄에 작업 id가 있는 이런 브리프를 써 준다.
- 새 세션에 붙여 넣는다. `bake task bind`를 부르면 새 세션이 같은 작업 기록에 마지막 단계부터 이어 쓴다.
- 이전 세션의 pane에는 `Continued in session <id>`가 뜬다. 어느 세션에서든 `/bake-floor`로 모든 작업과 잡은 세션을 본다.
- **내가 할 일**: 브리프를 붙여 넣고, 새 세션에서 질문에 답한다.

## 구조

![bake 구조: 사람, Claude Code 세션 안의 bake, 무인 실행, ~/.bake 데이터, 프로젝트 저장소](docs/bake-architecture.svg)

대화형 세션에서는 `/bake`가 일하고, bake의 hook이 도구 호출마다 단계를 읽어 pane에 그린다. 무인 실행은
`bake add`로 넣은 작업을 launchd가 깨워 작업마다 worktree 하나에서 sandbox 안의 `claude -p`로 돌린다. 기록은 모두 `~/.bake`에 남고,
프로젝트 저장소에는 브랜치와 PR, 승인한 규칙의 draft PR만 나간다.

## 작업 흐름

![bake 작업 흐름: 한 작업의 단계, 내가 필요할 때, 교정에서 배우기](docs/bake-flow.svg)

1. **한 작업의 흐름.** `/bake`가 단계를 진행하고, bake는 단계를 pane에 표시하고 기록한다. triage가 경로를 고른다. 직행(direct)은
   기존 패턴을 따르는 한 영역의 변경이라 DESIGN을 건너뛴다. 해 보고 먼저(spike-first)는 버릴 코드로 먼저 해 보고 결과를 짧은 spec으로 남기며, 결정이 남을 때만 spec으로 묻는다.
   설계 먼저(design-first)는 새 경계나 계약이 생기는 변경, 조사 먼저(research-first)는
   외부 기술을 골라야 하는 변경이다.
2. **내가 필요할 때.** gate는 대화형 세션에서는 그 자리에서 묻고, 무인 실행에서는 inbox와 알림으로 온다. 답하면 멈춘 세션이 이어서 진행한다.
3. **교정에서 배우기.** 에이전트를 고친 일을 `/bake-note`로 남기면, `/bake-retro`에서 규칙으로 바꿔 다음 작업부터 반영한다.

### 스킬별 흐름

![bake 스킬별 흐름: /bake, /bake-note, /bake-retro, /bake-setup, bake remove](docs/bake-skills.svg)

### 단계마다 할 일

| 단계                      | 진행하는 쪽            | 사람이 할 일                                                                                             |
| ------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| intake, triage            | 에이전트               | 없음. pane에 고른 경로가 표시된다                                                                        |
| interview                 | 에이전트               | **[개입] 질문에 답한다.** 목적, 한계, 성공 기준이 정해지지 않았을 때만 묻는다                            |
| research                  | 조사 에이전트          | 없음                                                                                                     |
| spec → spec-review        | specifier              | **[개입] spec을 읽고 답한다.** 새 경계나 공개 계약을 정하는 질문은 늘 사람에게 온다                      |
| slice                     | tasker                 | **[개입] 작업 나누기를 승인하거나 합치거나 쪼갠다**                                                      |
| plan                      | 에이전트               | **[개입] 바꿀 파일과 연결 지점을 확인한다.** 공개 계약, 모듈 경계, 보안, 의존성을 건드릴 때만 묻는다     |
| implement, accept, verify | implementer, 검증 명령 | 없음. 검증이 실패하면 에이전트가 고치고 다시 돌린다                                                      |
| review                    | reviewer               | 지적을 기각하거나 보탤 때 `/bake-note`로 남긴다. 3회 고쳐도 통과하지 못하면 **[개입]** inbox 항목이 된다 |
| handoff                   | 에이전트               | **[개입] PR을 검토하고 merge한다**                                                                       |

**개입 지점을 알리는 방법**

- 대화형 세션: 채팅에 질문이 뜨고, pane의 첫 줄이 `⏸ Your turn:`과 할 일로 바뀐다. 답하면 원래대로 돌아간다.
- 무인 실행: 질문과 막힌 일은 inbox 항목이 되고 macOS 알림이 온다. PR이 열려도 알림이 온다. `bake inbox --long`으로 보고
  `bake answer <item>`으로 답하면 멈춘 세션이 이어서 진행한다. 무인으로 못 하는 일은 `bake open <task>`로 이어서 연다.

**pane 표시**: 제목 아래 첫 줄이 지금 할 일 하나를 말한다. agent 차례면 누가 무엇을 하는지(`● Implementer is writing code, tests first`),
내 차례면 내가 할 일(`⏸ Your turn: Answer 2 open decisions in the spec`)이다. 노란색은 내 차례에만 쓴다. spec이 HTML이고 남은 결정이
있으면, 카드가 첫 결정과 추천안을 보이고 그 결정 위치에서 spec을 여는 버튼을 단다. 카드 아래 한 줄은 작업 제목, `step 5 of 12`, 경로다.
그 아래에 나를 기다리는 inbox 항목이 나오고, 그 자리에서 답할 수 있다. 그 아래 다섯 묶음(Understand, Design, Build, Check, Deliver)이
나오고 지금 묶음만 펼쳐진다. `✓` 끝남, `●` 지금, `⏸` 나를 기다림, `○` 아직 또는 건너뜀이고, 사람이 나서는 단계에는 `you`가 미리 붙는다.
단계를 확신하지 못하면 `?`가 붙는다.

Desktop의 pane은 같은 말을 그림으로 그린다. 카드 색이 누구 차례인지 알려 준다. 내 차례는 주황, agent가 일하는 동안은 파랑, 작업을
시작하기 전은 회색이다. 카드 첫 줄 앞에는 같은 색의 표시가 있다. 단계 표시는 끝남이 초록 체크, 지금이 파란 고리, 나를 기다림이
주황 일시정지, 아직이 회색 고리다. 색은 이 표시에만 칠하고 글자는 테마 글자색을 그대로 쓴다. 그래서 밝은 테마와 어두운 테마 모두에서
글자가 잘 읽힌다. inbox 항목은 제목이 적힌 보통 버튼이다. 긴 줄은 자르지 않고 다음 줄로 넘기며, 한글도 카드 안에서 줄을 바꾼다.

## 기능

| 기능              | 쓰는 법                                     | 하는 일                                                                                                                        |
| ----------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 진행 pane         | 자동(`/bake-pane`으로 다시 열기)            | 지금 하는 일, 고른 경로와 몇 번째 단계인지, 답을 기다리는 gate를 보여 준다                                                     |
| workflow          | `/bake`                                     | 요청을 받아 spec, 작업 나누기, 구현, 검증, 리뷰, PR까지 진행한다                                                               |
| 교정 기록         | `/bake-note`                                | 방금 고친 것을 한 건으로 남긴다. 비밀값은 가리고, 코드는 참조로만 남긴다                                                       |
| 회고와 승격       | `/bake-retro`                               | 쌓인 교정에서 개선 제안을 받아 하나씩 승인한다. 내 층(bake)은 바로 반영하고, 프로젝트 규칙은 그 저장소에 draft PR로 낸다       |
| 무인 실행         | `bake add "<제목>" --prompt "<할 일>"`      | 작업마다 worktree를 하나 만들어 sandbox 안에서 돌린다. 검증과 비밀값 검사를 통과해야 push하고 PR을 연다. 동시에 2개까지 돌린다 |
| inbox             | `bake inbox --long`, `bake answer <item>`   | 답할 gate, 막힌 작업, 병합 대기 PR, 승격 제안을 한곳에 모은다. 답하면 멈춘 세션이 이어서 진행한다. 막히면 macOS 알림이 온다    |
| factory floor     | `/bake-floor`, `bake tasks`                 | 모든 프로젝트의 작업 위치와 inbox를 한 화면에 보여 준다                                                                        |
| 대화형으로 넘기기 | `bake open <task>`                          | 무인으로 못 하는 일(허용 밖 도구, 사람에게 묻기)을 만난 작업을 대화형 세션으로 이어서 연다                                     |
| 개선 증명         | `bake eval`, `bake metrics`, `bake improve` | 승격한 변경마다 회귀 사례로 확인하고, 지표로 bake 자체의 개선 후보와 줄일 gate를 찾는다                                        |
| 운영 신호         | `bake collect`, `bake monitor`              | CI 실패, revert, 출시 뒤 재발을 교정이나 작업으로 바꾼다                                                                       |

모든 명령은 `bin/bake help`로 볼 수 있다. 이 PC에서 bake가 무엇을 보고 있는지는 `bin/bake doctor`로 확인한다.

## 개발

```bash
npm install
```

```bash
npm run check
```

`check`는 타입 검사, node 테스트, mod 테스트(`claude plugin test`), core 검사(core에 프로젝트 이름이 없는지)를 돌린다.
고친 bake를 바로 써 보려면 `bin/bake dev`로 Claude Code를 연다. 설치본 대신 이 checkout이 실린다.
버전 규칙, git 태그, 배포와 배포 확인 순서는 [docs/PUBLISH.md](docs/PUBLISH.md)에 있다.

작업 규칙은 [CLAUDE.md](CLAUDE.md), 완료 조건 검증 기록은 [docs/acceptance.md](docs/acceptance.md), 지난 기록은
[docs/history/](docs/history/)에 있다.
