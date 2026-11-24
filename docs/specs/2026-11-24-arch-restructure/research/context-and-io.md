# 실행 맥락 해석, git 호출, mtime 캐시 조사

HEAD 5528956 기준으로 확인한 사실이다.

### X1. node 쪽 `$BAKE_HOME`은 `bakeHome()` 한 곳에서 정하고, 프로젝트 폴더 배치는 `projectDirs()`가 만든다
- source: lib/node/home.ts:8-12@5528956, lib/node/home.ts:42-71@5528956, lib/node/home.ts:81-94@5528956

`bakeHome()`은 `BAKE_HOME`이 공백이 아니면 `path.resolve`로 절대 경로로 바꾸고, 없으면 `os.homedir()/.bake`를 쓴다. 호출할 때마다 env를 다시 읽고 캐시하지 않는다. `projectDirs(key)`는 `<home>/<key>` 아래 경로 25개를 문자열로만 만들고, `BAKE_ROOT`는 이 파일 위치에서 두 단계 위(checkout 루트)다.

### X2. adapter 폴더와 adapter 목록은 `project.ts`가 호출마다 디스크에서 새로 읽는다
- source: lib/node/project.ts:14-30@5528956, lib/node/fsx.ts:76-86@5528956

`adaptersDir()`는 `BAKE_ADAPTERS_DIR`가 있으면 `path.resolve`(기준은 프로세스 cwd), 없으면 `bakeHome()/adapters`다. `loadAdapters()`는 `.json`으로 끝나고 `.tmp`가 아닌 파일을 이름순으로 읽어 `validateAdapter`를 통과한 것만 남긴다. 캐시가 없어서 `resolveProject`를 부를 때마다 adapter 파일 전부를 다시 읽는다.

### X3. `resolveProject(cwd)`는 git을 세 번 실행해 remote, main checkout, toplevel을 구하고 adapter와 key를 정한다
- source: lib/node/project.ts:62-83@5528956, lib/node/git.ts:32-44@5528956

입력은 cwd 하나다. `git remote get-url origin`, `git rev-parse --path-format=absolute --git-common-dir`(결과의 `path.dirname`이 mainWorktree), `git rev-parse --show-toplevel`(repoRoot)을 차례로 실행한다. 선택 맥락은 `{ remote, mainWorktree: main ?? cwd }`이고, 여기에 `selectAdapter`, `projectKey`, `effectiveAdapter`, `projectDirs`를 적용한다. git 밖이면 `mainWorktree`와 `repoRoot`는 null이지만 key는 cwd 폴더 이름으로 정해진다.

### X4. adapter 선택과 key 규칙은 순수 함수 `lib/adapter.ts`에만 있고, node와 mod가 같은 함수를 쓴다
- source: lib/adapter.ts:9-31@5528956, lib/adapter.ts:41-70@5528956, lib/adapter.ts:318-327@5528956

`selectAdapter`는 remote가 있으면 `match.remote` 패턴(정규화한 URL과 원문 둘 다 비교, 대소문자 무시)을 먼저 보고, 없으면 `match.path`를 main checkout 경로와 끝 슬래시만 떼고 비교한다. `projectKey`는 adapter의 `project`, 없으면 remote 저장소 이름, 그것도 없으면 main checkout 폴더 이름을 `sanitizeKey`로 다듬는다. `effectiveAdapter`는 skill adapter면 규칙을 앞뒤로 붙이고, 아니면 내장 /bake adapter와 합친다.

### X5. `resolveProjectByKey(key)`는 git 대신 `project.json`과 `adapter.project`로 맥락을 만든다
- source: lib/node/project.ts:85-104@5528956

adapter는 `match`가 아니라 `adapter.project === key`로 찾는다. `<home>/<key>/project.json`의 `repo`가 디스크에 있으면 그 경로를 `cwd`, `repoRoot`, `mainWorktree` 세 곳에 모두 넣고, 없으면 `cwd`는 `process.cwd()`다. remote는 repo가 있으면 `git remote get-url origin`을 실행하고, 실패하면 기록된 `remote`를 쓴다. adapter, repo, remote가 모두 없으면 null을 돌려준다.

### X6. `project.json`은 `rememberProject`만 쓰고, f1의 `projectFor`와 `bake setup`이 그것을 부른다
- source: lib/node/project.ts:106-114@5528956, lib/node/commands/f1.ts:50-62@5528956, lib/node/commands/setup.ts:100-104@5528956

`rememberProject`는 mainWorktree가 있고 기록된 `repo`와 다를 때만 `{ repo, remote }`를 쓴다(임시 파일 rename 없이 `writeFileSync`). launchd가 돌리는 tick은 이 파일로 저장소를 찾는다. setup은 `resolveProject` 뒤에 `git rev-parse --show-toplevel`을 한 번 더 실행해 git 안인지 확인한다.

### X7. hook 7개가 `resolveProject(input.cwd ?? process.cwd())`로 맥락을 구하고, 캐시 없이 매번 git과 adapter를 다시 읽는다
- source: hooks/stage-detect.ts:13-16@5528956, hooks/stage-prompt.ts:14-15@5528956, hooks/candidate-record.ts:91-93@5528956, hooks/read-log.ts:13-13@5528956, hooks/retro-remind.ts:11-11@5528956, hooks/review-record.ts:18-19@5528956, hooks/run-record.ts:13-14@5528956

이 hook들은 Claude Code가 넘긴 `cwd`(없으면 프로세스 cwd)만 입력으로 쓴다. 각 hook은 별도 node 프로세스라서 git 세 번과 adapter 전체 읽기를 실행마다 반복한다. `setup-refresh`는 맥락을 해석하지 않고 `migrateAdapterFiles()`와 `CLAUDE_PLUGIN_ROOT` 비교만 한다(hooks/setup-refresh.ts:10-27).

### X8. 일부 hook은 git을 부르기 전에 입력만으로 일찍 끝낸다
- source: hooks/candidate-record.ts:76-91@5528956, hooks/stage-prompt.ts:8-14@5528956, hooks/stage-detect.ts:10-13@5528956, hooks/retro-remind.ts:9-11@5528956, hooks/hooks.json:16-16@5528956

candidate-record는 `mayGiveCandidate`로 신호 없는 프롬프트와 실패를 거른다. stage-prompt는 `/`로 시작하지 않는 프롬프트를, stage-detect는 tool 이벤트가 아니거나 session_id가 없으면 끝낸다. read-log는 셸에서 입력에 `observer`가 없으면 node를 띄우지 않는다. review-record와 run-record(agent_type만 확인)는 미리 거르지 않고 바로 `resolveProject`를 부른다.

### X9. 한 이벤트에 여러 hook이 걸려 같은 맥락을 따로 해석한다
- source: hooks/hooks.json:12-31@5528956, hooks/run-record.ts:21-21@5528956

Bash PreToolUse에는 headless-guard(무인일 때만), stage-detect, review-record, read-log가 걸린다. 사람 세션에서는 stage-detect와 review-record가 각각 `resolveProject`를 불러 git이 여섯 번 돈다. SubagentStop에는 run-record, review-record, candidate-record가 걸리고, run-record는 `git branch --show-current`를 한 번 더 실행한다.

### X10. headless-guard는 env의 key로 맥락을 구하고, 편집 검사 때 `resolveProjectByKey`를 한 번 더 부른다
- source: hooks/headless-guard.ts:39-51@5528956, hooks/headless-guard.ts:57-63@5528956, hooks/headless-guard.ts:79-96@5528956, hooks/headless-guard.ts:143-149@5528956

입력 env는 `BAKE_HEADLESS`, `BAKE_TASK_ID`, `BAKE_PROJECT`, `BAKE_WORKTREE`다. 맥락은 `resolveProjectByKey(BAKE_PROJECT) ?? resolveProject(cwd)`이고, task worktree는 `BAKE_WORKTREE`가 비면 `tasks/<id>/worktree.json`의 `path`다. 편집 도구일 때 `specRoots()`가 `resolveProjectByKey`를 다시 부르고 `layoutRoots`에 `repoRoot ?? cwd`, 곧 `project.json`의 main checkout을 넘긴다. `runHook`을 쓰지 않고, 오류가 나면 막는 쪽으로 끝난다.

### X11. verify-record는 key로만 맥락을 구하고, git은 신뢰 기록(worktree.json)으로만 읽는다
- source: hooks/verify-record.ts:14-34@5528956

`BAKE_HEADLESS=1`이고 명령이 정확히 `bake verify`일 때만 동작한다. `resolveProjectByKey(BAKE_PROJECT)`와 `readTrusted`가 모두 있어야 하고, 입력 cwd를 `realish`로 바꿔 기록된 worktree와 같은지 본다. `tgit`으로 `rev-parse HEAD`와 `status --porcelain`을 실행해 출력의 sha와 clean 여부가 맞을 때만 기록을 쓴다.

### X12. review-record와 handoff는 같은 `gitOps`로 신뢰 git과 일반 git을 고른다
- source: hooks/review-record.ts:17-38@5528956, lib/node/trusted.ts:21-64@5528956, lib/node/commands/f1.ts:957-961@5528956

`BAKE_TASK_ID`와 `BAKE_PROJECT`가 있으면 `readTrusted`가 `worktree.json`의 path, gitDir, commonDir, branch, base를 읽고, `tgit`이 `GIT_DIR`, `GIT_COMMON_DIR`, `GIT_WORK_TREE`, `GIT_NO_REPLACE_OBJECTS`, `GIT_GRAFT_FILE` env와 `-c core.fsmonitor=false -c core.hooksPath=/dev/null -c core.untrackedCache=false`로 git을 돌린다. 기록이 없으면 cwd에서 일반 `git`을 실행한다. review-record는 차단 정규식에 쓸 home을 `path.dirname(p.dirs.root)`로 거꾸로 구한다.

### X13. CLI 명령의 맥락은 f1 `projectFor`가 env, 플래그, cwd 순으로 정한다
- source: lib/node/commands/f1.ts:50-62@5528956, lib/node/commands/launchd.ts:34-34@5528956, lib/node/commands/launchd.ts:51-55@5528956

`BAKE_HEADLESS=1`이면 `BAKE_PROJECT`, 아니면 `--project` 값을 key로 써서 `resolveProjectByKey`를 부르고, 없으면 오류다. key가 없으면 `resolveProject(process.cwd())`를 부르고 mainWorktree가 없으면 오류, 있으면 `rememberProject`를 실행한다. launchd plist는 `tick --project <key>`와 `BAKE_HOME` env로 실행하므로 tick은 항상 key 경로를 탄다.

### X14. tick은 key마다 `resolveProjectByKey`를 부르고, PR 조회는 main checkout과 remote 슬러그로 한다
- source: lib/node/commands/f1.ts:328-346@5528956, lib/node/commands/f1.ts:383-430@5528956

`tick`은 `projectFor` 뒤 `tickProject`(tick.lock 보유), `closeStale`, `autoPrune`, `sweepAgentless`를 돈다. `sweepAgentless`는 `bakeHome()` 아래 폴더를 나열해 자기 key, `adapters`, plist가 있는 key를 빼고 각각 `resolveProjectByKey`로 맥락을 만든다. `prLookup`은 `p.mainWorktree`(없으면 `process.cwd()`)와 `repoSlug(p.remote)`로 gh를 부른다.

### X15. run-task는 main checkout에서 claude를 띄우고, 하위 세션의 맥락을 env로 넘긴다
- source: lib/node/commands/f1.ts:477-512@5528956, lib/node/commands/f1.ts:527-536@5528956, lib/node/commands/f1.ts:564-575@5528956

`projectFor`로 맥락을 구하고 mainWorktree가 없으면 실패한다. 자식 env에는 `BAKE_WORKTREE`(worktree.json이 있을 때만 값), `BAKE_HEADLESS=1`, `BAKE_TASK_ID`, `BAKE_PROJECT`, `BAKE_HOME=bakeHome()`, bake bin을 앞에 둔 `PATH`를 넣고, cwd는 `p.mainWorktree`다. worktree는 `createWorktree(p.adapter, p.mainWorktree, …)`로 만들고, sandbox 설정의 spec 폴더는 `layoutRoots`에 `p.repoRoot ?? p.cwd`를 넘겨 구한다.

### X16. mod `loadProject`는 `$.process.run`으로 git을 세 번 실행하고 lib/adapter.ts로 adapter를 고른다
- source: mod/register.ts:100-107@5528956, mod/register.ts:148-177@5528956, mod/register.ts:934-943@5528956, mod/register.ts:385-387@5528956

git 명령은 node와 같은 세 개(`remote get-url origin`, `rev-parse --path-format=absolute --git-common-dir`, `rev-parse --show-toplevel`)다. `$.process.run`에 argv만 넘기고 cwd를 주지 않으므로, git이 어느 폴더에서 도는지는 register.ts만으로 확인되지 않는다(Claude Code 타입 정의는 이 worktree에 없다). env는 `BAKE_HOME`, `HOME`, `BAKE_ADAPTERS_DIR`, `BAKE_TASK_ID`를 읽는다. session.start에서 한 번 부르고, `apply`가 `adapter`가 비었을 때만 다시 부른다.

### X17. mod와 node의 맥락 해석은 같은 순수 함수를 쓰지만 입력 처리가 여섯 군데 다르다
- source: mod/register.ts:148-166@5528956, lib/node/home.ts:10-12@5528956, lib/node/project.ts:14-16@5528956, lib/node/project.ts:62-66@5528956, lib/node/git.ts:36-40@5528956

(1) mod는 `BAKE_HOME`을 `path.resolve`하지 않고, 없으면 `os.homedir()` 대신 `HOME` env에 `/.bake`를 붙인다. (2) 상대 `BAKE_ADAPTERS_DIR`의 기준이 mod는 세션 cwd, node는 프로세스 cwd다. (3) main checkout을 node는 `path.dirname`, mod는 마지막 경로 조각을 지우는 정규식으로 구하고, git 밖일 때 mod `mainDir`는 cwd, node `mainWorktree`는 null이다(key 계산 입력은 둘 다 cwd). (4) mod는 `BAKE_PROJECT`를 읽지 않아 무인 세션도 cwd로 해석한다. (5) mod는 adapter를 세션당 한 번, hook은 이벤트마다 읽는다. (6) mod는 `resolveProjectByKey`에 해당하는 함수가 없다.

### X18. floor는 프로젝트마다 adapter를 `adapter.project`로 찾고 저장소를 `project.json`에서 읽어, `resolveProjectByKey`를 mod 안에서 다시 구현한다
- source: mod/register.ts:545-574@5528956, lib/node/project.ts:85-89@5528956, lib/node/commands/f1.ts:416-420@5528956

`loadFloor`는 home 아래 모든 폴더를 프로젝트로 보고(`adapters` 폴더도 빼지 않는다), `adapters.find(a => a.project === project)`로 adapter를 고른다. 이 세션의 프로젝트는 `[기록된 repo, cwdTop, mainDir]`, 다른 프로젝트는 `[기록된 repo, project.json repo]` 순으로 `pickRepo`에 넘긴다. tick의 `sweepAgentless`는 `adapters`를 명시해서 뺀다.

### X19. `pickRepo`는 첫 non-null 값을 고르는 순수 함수이고, 호출부마다 후보 목록과 존재 확인 방법이 다르다
- source: lib/speclayout.ts:211-219@5528956, mod/register.ts:252-266@5528956, mod/register.ts:291-291@5528956, mod/register.ts:314-314@5528956, lib/node/commands/task.ts:134-137@5528956, lib/node/commands/task.ts:191-193@5528956, lib/node/commands/f0.ts:212-215@5528956

mod는 `[기록된 repo, cwdTop, mainDir]`, task.ts `files`와 `docs`는 `[기록된 repo, repoRoot, mainWorktree]`, f0 `spec new`는 `[repoRoot, mainWorktree]`를 넘긴다. 기록된 repo가 있는지 mod `present()`는 stat 오류가 ENOENT일 때만 없다고 보고, task.ts는 `fs.existsSync`를 쓴다. 그래서 권한 오류 같은 경우 둘의 판정이 갈린다.

### X20. `pickRepo`를 거치지 않는 저장소 루트 규칙이 따로 세 가지 있다
- source: lib/node/specs.ts:49-53@5528956, lib/node/specs.ts:214-216@5528956, hooks/headless-guard.ts:79-85@5528956, lib/node/commands/f1.ts:574-574@5528956, lib/node/stagefile.ts:85-87@5528956, lib/node/stagefile.ts:255-255@5528956

specs.ts의 상대 템플릿 해석과 `readSpecs`는 `p.repoRoot ?? p.cwd`를 쓴다. headless-guard와 run-task의 `layoutRoots` 호출도 `repoRoot ?? cwd`다. stagefile.ts는 `repoRoot`가 null이면 상대 경로를 만들지 않고, 브랜치는 `currentBranch(p.cwd)`로 읽는다. 어느 것도 main checkout을 대체 후보로 쓰지 않는다.

### X21. git 호출 목록 1: lib/node/git.ts와 trusted.ts
- source: lib/node/git.ts:13-30@5528956, lib/node/git.ts:32-83@5528956, lib/node/git.ts:156-158@5528956, lib/node/trusted.ts:40-63@5528956

모든 node git 호출은 `run()`(`spawnSync`, 기본 60초)을 거친다. git.ts: 33 `remote get-url`, 37 `rev-parse --git-common-dir`, 43 `rev-parse --show-toplevel`, 47 `rev-parse HEAD`, 51 `branch --show-current`, 56 `status --porcelain -z --untracked-files=all`, 72 `status --porcelain`, 77 `symbolic-ref refs/remotes/origin/HEAD`, 80과 158 `rev-parse --verify --quiet refs/heads/<b>`. trusted.ts: 41 `tgitRun`(SAFE_GIT과 신뢰 env), 59와 62 `gitOps`의 일반 git.

### X22. git 호출 목록 2: worktree, reviews, stagefile, hook, setup
- source: lib/node/worktree.ts:21-30@5528956, lib/node/worktree.ts:44-48@5528956, lib/node/worktree.ts:58-85@5528956, lib/node/reviews.ts:25-68@5528956, lib/node/stagefile.ts:255-255@5528956, hooks/run-record.ts:21-21@5528956, hooks/verify-record.ts:28-30@5528956, lib/node/commands/setup.ts:102-102@5528956

worktree.ts: 22 `worktree list --porcelain`, 46 `rev-parse --absolute-git-dir`, 47 `rev-parse --git-common-dir`, 48과 61 `rev-parse --verify`, 71 `worktree add -b`, 67과 85는 `/bin/sh -c`로 adapter 템플릿 또는 기본 `git worktree remove`를 실행한다. reviews.ts는 `GitOps`로 27 `rev-parse HEAD`, 30 `status --porcelain`, 41 `branch --show-current`, 61 `rev-list --parents`, 64 `diff --raw`, 67 `cat-file blob`을 실행한다. stagefile 255와 run-record 21은 `branch --show-current`, verify-record는 `tgit`, setup 102는 `rev-parse --show-toplevel`이다.

### X23. git 호출 목록 3: 명령 구현 f0–f4
- source: lib/node/commands/f0.ts:350-350@5528956, lib/node/commands/f1.ts:351-361@5528956, lib/node/commands/f1.ts:862-906@5528956, lib/node/commands/f1.ts:953-1064@5528956, lib/node/commands/f2.ts:137-160@5528956, lib/node/commands/f2.ts:360-360@5528956, lib/node/commands/f2.ts:499-615@5528956, lib/node/commands/f3.ts:362-444@5528956, lib/node/commands/f4.ts:47-47@5528956

f0 350 `rev-parse HEAD`. f1: 353 `rev-parse --git-dir`, 356 `rev-parse --verify`, 360 `evidenceParent`, 862 toplevel, 868–869 HEAD와 status, 881 `--absolute-git-dir`, 897과 1005 `log -p`, 905–906 기본 브랜치와 `rev-parse --verify`, 953과 961–969 `branch`, `status`, `rev-parse`, 1003과 1016 `merge-base --is-ancestor`, 1012–1013 `remote get-url`, 1015와 1023 `ls-remote --heads`, 1021 `push --no-verify`, 1026 `log -1`, 1036 `show`, 1064 `diff --shortstat`. f2: `ls-files`, `log`, `add`, `commit`, `push -u`, `defaultBranch`. f3: BAKE_ROOT에서 `worktree add/remove`, `add`, `commit`, `revert`. f4 47 `defaultBranch`.

### X24. git 호출 목록 4: mod는 세 번만, 나머지 `$.process.run`은 git이 아니다
- source: mod/register.ts:149-154@5528956, mod/register.ts:700-700@5528956, mod/register.ts:810-810@5528956

mod의 git 호출은 `loadProject`의 세 줄(149, 150, 154)뿐이다. 700은 macOS `open`과 `open -R`, 810은 `node <plugin root>/bin/bake.ts <인자>`(타임아웃 120초)다. 이 셋 모두 `sh()` 또는 직접 `$.process.run`을 쓰고 cwd 인자를 넘기지 않는다.

### X25. mod에서 "mtime이 바뀌었을 때만 읽기" 규칙은 여섯 곳이다
- source: mod/register.ts:209-223@5528956, mod/register.ts:227-249@5528956, mod/register.ts:296-302@5528956, mod/register.ts:312-337@5528956, mod/register.ts:448-470@5528956, mod/register.ts:528-543@5528956

(1) `awaitAutoTask`: 자기 `state/<session>.json`, `ownStateMtime`. (2) `refreshTask`: 묶인 작업의 `tasks/<id>/events.jsonl`, `taskMtime`. (3) `refreshOwnDocs`: `taskId@taskMtime` key가 바뀔 때만 Files 목록과 경로 stat을 다시 만든다. (4) `refreshSpec`: spec.md 제목, `specPath`와 `specMtime`. (5) `refreshPicked`: 고른 작업의 events.jsonl, `picked.mtime`, 바뀌면 `pickedDocs`와 spec 제목도 다시 만든다. (6) `floorSpecTitle`: floor의 spec.md 제목, 경로별 `floorTitles` Map. 모두 stat 실패를 -1, 처음을 -2로 둔다.

### X26. floor의 mtime 서명은 다시 그릴지만 정하고, 읽기는 10초마다 전부 한다
- source: mod/register.ts:545-639@5528956, mod/register.ts:417-444@5528956, mod/register.ts:148-166@5528956

`loadFloor`는 프로젝트마다 `queue`, `tasks`, `inbox`, `state`, `answers` 폴더와 작업 폴더, events.jsonl의 mtime을 서명에 넣지만, 같은 라운드에서 queue, status.json, events.jsonl, state 파일, inbox 항목을 mtime과 무관하게 모두 읽는다. 서명이 같으면 `invalidate`만 건너뛴다. `loadPickList`와 `readSpecTitle`은 mtime 규칙 없이 매번 읽고, adapter는 `loadProject`에서 세션당 한 번만 읽는다.

### X27. lib/node에는 mtime으로 읽기를 거르는 곳이 없고, 프로세스 안 캐시는 두 개다
- source: lib/node/fsx.ts:109-115@5528956, lib/node/prune.ts:40-53@5528956, lib/node/git.ts:91-133@5528956, lib/node/commands/f1.ts:143-169@5528956

`fsx.mtimeMs`는 export만 되어 있고 lib, hooks, bin 어디에서도 부르지 않는다. prune.ts의 mtime은 오래된 파일을 지우는 나이 계산이다. 모듈 수준 상태는 git.ts의 `ghAccount` Map(저장소별로 통한 gh 계정, 프로세스 동안)과 f1.ts의 `lastHold`(마지막 launch가 막힌 이유)뿐이다. hook은 프로세스마다 새로 떠서 캐시가 이어지지 않는다.

### X28. mod/register.ts의 모듈 수준 `let`은 36개이고, 관심사로 나누면 여덟 묶음이다
- source: mod/register.ts:32-98@5528956

맥락 10개(`adapter`, `adapters`, `skillName`, `home`, `userHome`, `mainDir`, `cwdTop`, `sessionId`, `unattended`, `renderLog`), 세션 단계 1개(`state`), 작업 묶기 8개(`taskId`, `taskMtime`, `task`, `taskArchived`, `seed`, `awaitTask`, `ownStateMtime`, `ownAfterEnd`), spec 제목 3개(`specPath`, `specMtime`, `specText`), Files 2개(`ownDocs`, `pickedDocs`), 고르기 3개(`pickList`, `pickReadAt`, `picked`), floor 7개(`view`, `floor`, `floorSig`, `stopFloor`, `floorOpen`, `floorChoices`, `floorConfirm`), 그리기 2개(`placed`, `drawnSig`)다. 이와 별도로 `const floorTitles` Map이 바뀌는 상태를 가진다.

### X29. lib/*.ts는 node 내장 모듈을 import하지 않고, mod는 그중 여덟 파일을 직접 import한다
- source: mod/register.ts:16-27@5528956, lib/render.ts:1-20@5528956, lib/docs.ts:1-20@5528956, lib/inboxplan.ts:1-10@5528956

`lib/*.ts`에서 `node:` 또는 `require(`를 찾으면 render.ts의 변수 이름 `node`만 걸리고 실제 import는 없다. mod가 직접 import하는 파일은 stage, adapter, render, status, taskrecord, types, speclayout, inboxplan(값 import)과 타입만 쓰는 같은 파일들이다. 이들을 거쳐 headless, docs, inboxclose도 함께 실린다. lib/node의 파일은 mod가 하나도 import하지 않는다.
