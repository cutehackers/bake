# bake 완료 조건 검증 기록

기준: [SPEC.md](SPEC.md) §10(A1–A19), §8, §8.1, D1–D41. 날짜 2026-10-22, Claude Code 2.1.307, node v26.10.0.

- **자동 테스트**: `npm run check`. node:test 117개, `claude plugin test`(mod) 2개, 타입 검사, core 검사(A7).
- **실제 실행**: 실제 `claude`로 돌렸다. 무인 실행은 scratch 저장소 `calc`에서 했다(로컬 bare remote, `gh` shim). 팀 저장소에는 bake
  파일이 생기지 않았다.
- **독립 리뷰**: SPEC 의도와 맞는지 4번 받았다(general-purpose subagent). 지적 51건을 모두 고치고 각각 테스트를 붙였다. 마지막
  두 번은 무인 실행의 경계(D41)에 집중했다.

## 완료 조건

| 조건 | 상태 | 근거 |
|---|---|---|
| A1 `/bake-note` → §7 파일 하나, 비밀값 가림 | 충족 | `cli.spec` A1. 실제 교정 `~/.bake/sgp-981-app/corrections/2026-10-22-enum-kind.md`. 같은 저장소의 worktree도 같은 키(`hooks.spec`, D30) |
| A2 서브에이전트 종료 → `runs.jsonl` 한 줄 | 충족 | `hooks.spec`. 실제 실행의 `runs.jsonl`. Claude Code 옆 에이전트(빈 `agent_type`)는 건너뜀 |
| A3 bake 없이 연 세션은 흔적 없음 | 충족 | hook은 플러그인이 켜진 세션에서만 돈다. Desktop 설치는 gitignore된 `settings.local.json`만 쓴다. 실제 retro 세션 뒤 sgp-981-app `git status`가 비어 있었다 |
| A4 `$BAKE_HOME` 쓰기 불가·node 없음 → 막지 않음 | 충족 | `hooks.spec`. 무인 guard만 일부러 fail closed |
| A5 `/bake-retro` 지목 → 제안, 내 층만 반영, 프로젝트 층은 draft PR | 일부 | `retro.spec`(지목, D9, 내 층 commit, 프로젝트 층 worktree·push·secret 검사). 실제 retro에서 observer가 제안 3건을 냈다. draft PR은 sgp-981-app 로컬 `sprint`가 origin보다 4커밋 뒤처져 `wt new`가 거부했다. 팀 GitHub에 올리는 일이라 사람이 결정한다 |
| A6 ship 단계가 pane에서 순서대로 | 일부 | `ship-adapter.spec`이 실제 ship 흐름을 재생해 순서·경로·대기 표시를 확인했다. mod는 Desktop·터미널 표면 모두 테스트했고, Desktop에 local scope로 설치한 bake가 실리는 것도 확인했다. 실제 ship 실행은 `wt new`(위와 같은 이유)를 기다린다 |
| A7 core에 프로젝트 이름 없음, adapter 없이도 `/bake-note` | 충족 | `bake check-core`(evals/와 기준 브랜치 이름 포함), `retro.spec`, `cli.spec` |
| A8 지목 안 된 1건 non-blocker에 제안 없음 | 충족 | `retro.spec`, `gate-retro-metrics.spec` |
| A9 push gate 비밀값 → push 안 함, 막는 항목 | 충족 | `cli.spec`: 범위의 모든 커밋, `.gitattributes`로 가린 파일, 옮긴 기준 ref, 꾸민 `.git` 포인터까지 |
| A10 테스트 0개 → 커밋까지만 | 충족 | `cli.spec`. 덮어쓴 검증 명령과 심은 검증 기록은 인정하지 않는다 |
| A11 무인 `/bake` gate → inbox → 답 → 같은 세션 재개 | 충족 | 실제 실행: guard가 돌린 `bake ask` → spec·slice·plan gate → `bake answer` → 같은 session id로 재개. `cli.spec`. gate 기록(`gates.jsonl`)도 남는다 |
| A12 무인 ship 질문 → 대화형으로 넘김 → `bake open` | 충족 | `cli.spec`, `hooks.spec`. 실제로 `bake open`이 넘어간 세션을 기록과 함께 다시 열었다 |
| A13 adapter 없는 저장소에서 `/bake` 직행이 PR까지 | 충족 | sandbox(D41) 안의 실제 무인 실행이 intake부터 handoff까지 가서 push와 PR, `pr-ready` 항목까지 만들었다 |
| A14 무인 실행에서도 단계 기록 | 충족 | 실제 실행의 `stage-log.jsonl`과 `state/` |
| A15 동시 2개 상한, 끝나면 1분 안에 다음, floor 보기, 알림 | 충족(알림 화면 표시는 눈으로 확인하지 않음) | 실제 launchd: `bake add` 뒤 약 10초에 시작했고, `.wake` 뒤 2초에 대기 작업이 시작했다. 상한·토큰 상한 테스트가 있다 |
| A16 허용 목록 밖 도구 → interactive, 세션 멈춤 | 충족 | 실제 실행, `hooks.spec`, `headless.spec`(리뷰가 찾은 우회 수십 개). 경계는 OS sandbox(D41) |
| A17 tick 겹침, 같은 답 두 번 재개 없음, 실행기만/둘 다 죽임, 자기 깨우기 없음 | 충족 | `cli.spec`(늦은 실행기, 실패한 실행 고정, 재실행 이유 유지 포함), `lock.spec`. plist는 `tasks/`·`inbox/`를 보지 않는다 |
| A18 회귀 사례 `claude plugin eval` 통과, observer는 holdout을 못 읽음 | 충족 | 실제 `bake eval`, `bake eval --holdout`, `bake improve evaluate`. observer 도구는 `SendMessage` 하나다. `read.log` |
| A19 gate 자동 승인 제안에 하한 gate 없음 | 충족 | `gate-retro-metrics.spec`, `retro.spec`. 질문 문장 없는 spec gate는 늘 사람에게 묻는다 |

## 남은 위험(SPEC §9, D41)

- 테스트 코드는 프로젝트 코드라 스스로 통과를 꾸밀 수 있다. 검증 기록은 "검증 명령이 돌았다"는 증거일 뿐이다.
- 무인 ship의 push는 sandbox 네트워크에 막혀 사람에게 넘어간다.
- Desktop pane이 사람이 보는 창에서 그려지는 것, 그리고 macOS 알림이 화면에 뜨는 것은 눈으로 확인하지 않았다.

## 사람이 해야 남은 것

1. sgp-981-app 주 checkout의 `sprint`를 `origin/sprint`로 fast-forward(`git merge --ff-only origin/sprint`). 그래야 `wt new`가
   worktree를 만든다.
2. 그다음 `/bake-retro`로 enum `Kind` 제안을 다시 승인하고, `bake retro propose-finish`로 draft PR을 올릴지 정한다(팀 GitHub).
   같은 worktree에서 ship을 돌려 A6를 눈으로 확인한다.
3. Desktop에서 bake가 설치된 프로젝트 세션을 열어 pane이 그려지는지 본다(창에 붙은 세션에서만 그려진다).
