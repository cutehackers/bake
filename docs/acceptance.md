# bake 완료 조건 검증 기록

기준: [SPEC.md](SPEC.md) §10(A1–A19), §8, §8.1. 날짜 2026-10-22, Claude Code 2.1.307, node v26.10.0.
"자동 테스트"는 `npm run check`(node:test, `claude plugin test`, 타입 검사, core 검사)에 들어 있는 것이다.
"실제 실행"은 실제 `claude`로 돌린 것이다. 무인 실행은 scratch 저장소(`calc`, 로컬 bare remote와 `gh` shim)에서
돌렸고, 팀 저장소에는 bake 파일이 생기지 않았다.

| 조건 | 상태 | 근거 |
|---|---|---|
| A1 `/bake-note` → §7 파일 하나, 비밀값 가림 | 충족 | 자동 테스트 `cli.spec` A1. 실제 교정 `~/.bake/sgp-981-app/corrections/2026-10-22-enum-kind.md`(sgp-981-app 주 checkout에서 기록, worktree도 같은 키: `hooks.spec` D30) |
| A2 서브에이전트 종료 → `runs.jsonl` 한 줄 | 충족 | `hooks.spec`. 빈 `agent_type`(Claude Code 옆 에이전트)은 건너뜀. 실제 실행의 `runs.jsonl`에 `bake:bake-reviewer` 등 기록 |
| A3 bake 없이 연 세션은 흔적 없음 | 충족 | hook은 플러그인이 켜진 세션에서만 돈다. Desktop 설치는 gitignore된 `settings.local.json`만 쓴다(`bake install`이 확인). 실제 retro 세션 뒤 sgp-981-app `git status` 비어 있음 |
| A4 `$BAKE_HOME` 쓰기 불가·node 없음 → 막지 않음 | 충족 | `hooks.spec` A4(무인 guard만 의도적으로 fail closed) |
| A5 `/bake-retro` 지목 → 제안, 내 층만 반영, 프로젝트 층은 draft PR | 일부 | 자동 테스트 `retro.spec`(지목, D9, 내 층 commit, 프로젝트 층 worktree·push). 실제 retro: observer가 제안 3건을 냈다. draft PR 단계는 sgp-981-app 로컬 `sprint`가 origin보다 뒤처져 `wt new`가 거부했고, 팀 GitHub에 올리는 일이라 사람의 실행을 기다린다 |
| A6 ship 단계가 pane에서 순서대로 | 일부 | `ship-adapter.spec`이 실제 ship 흐름(specifier → spec gate → implementer → verify.sh → reviewer)을 재생해 순서·경로·대기 표시를 확인. mod는 Desktop·터미널 표면 모두 테스트. 실제 ship 실행은 `wt new`(위와 같은 이유)를 기다린다 |
| A7 core에 프로젝트 이름 없음, adapter 없이도 `/bake-note` | 충족 | `bake check-core`(evals/ 포함, 기준 브랜치 이름 포함), `retro.spec`, `cli.spec` A7 |
| A8 지목 안 된 1건 non-blocker에 제안 없음 | 충족 | `retro.spec`, `gate-retro-metrics.spec` (D9를 코드로 검사) |
| A9 push gate 비밀값 → push 안 함, 막는 항목, 나머지 계속 | 충족 | `cli.spec` A9(범위 안 모든 커밋 검사, 일치 문자열은 남기지 않음) |
| A10 테스트 0개 → 커밋까지만 | 충족 | `cli.spec` A10(덮어쓴 검증 명령은 인정하지 않음) |
| A11 무인 `/bake` gate → inbox → 답 → 같은 세션 재개 | 충족 | 실제 실행: `bake ask` → `asked` → `bake answer` → 같은 session id로 `--resume`, PR까지. `cli.spec` A11 |
| A12 무인 ship 질문 → 대화형으로 넘김 → `bake open` | 충족 | `cli.spec`, `hooks.spec`. 실제 `bake open`이 넘어간 세션을 기록과 함께 다시 열었다 |
| A13 adapter 없는 저장소에서 `/bake` 직행이 PR까지 | 충족 | 실제 실행(abs, power, one, two, three 작업): intake → triage → implement → accept → verify → review → handoff, push, PR, `pr-ready` 항목 |
| A14 무인 실행에서도 단계 기록 | 충족 | 실제 실행의 `stage-log.jsonl`, `state/<session>.json` |
| A15 동시 2개 상한, 끝나면 1분 안에 다음, floor 보기, 알림 | 충족(알림 화면 표시는 눈으로 미확인) | 실제 launchd: `bake add` 뒤 약 10초에 시작, `.wake` 뒤 2초에 대기 작업 시작. `cli.spec` A15/D28. floor 보기는 mod 테스트 |
| A16 허용 목록 밖 도구 → interactive, 세션 멈춤 | 충족 | 실제 실행(초기 허용 목록에서 여러 번), `hooks.spec`, `headless.spec`(우회 시도 포함) |
| A17 tick 겹침, 같은 답 두 번 재개 없음, 실행기만/둘 다 죽임, 자기 깨우기 없음 | 충족 | `cli.spec` A17, `lock.spec`, plist가 `tasks/`·`inbox/`를 보지 않음 |
| A18 회귀 사례가 `claude plugin eval`로 통과, observer는 holdout을 못 읽음 | 충족 | 실제 `bake eval`, `bake eval --holdout`, `bake improve evaluate`. observer 도구는 `SendMessage` 하나, `read.log`가 holdout을 막고 기록(`hooks.spec`) |
| A19 gate 자동 승인 제안에 하한 gate 없음 | 충족 | `gate-retro-metrics.spec`, `retro.spec`(push-gate 등은 accept 거부, 경계 spec gate는 늘 묻기) |

## 사람이 해야 남은 것

1. sgp-981-app 주 checkout의 `sprint`를 `origin/sprint`로 fast-forward(`git merge --ff-only origin/sprint`). 그래야 `wt new`가
   worktree를 만든다.
2. 그다음 `/bake-retro`로 enum `Kind` 제안을 다시 승인하고, `bake retro propose-finish`로 draft PR을 올릴지 정한다(팀 GitHub).
3. Desktop에서 bake가 설치된 프로젝트 세션을 열어 pane이 그려지는지 눈으로 본다(창에 붙은 세션에서만 그려진다).
