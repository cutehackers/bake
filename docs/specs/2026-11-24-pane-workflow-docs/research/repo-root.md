# 저장소 루트를 CLI와 mod가 다르게 고른다

HEAD 9464cde 기준으로 확인한 사실이다.

### X9. CLI는 지금 worktree를 저장소 루트로 쓴다
- source: lib/node/project.ts:78@9464cde

`resolveProject`는 `repoRoot`를 `topLevel(cwd)`로 정한다. worktree 안에서 부른 `bake spec new`는 그 worktree 아래에 spec 폴더를 만든다(lib/node/commands/f0.ts:215-231@9464cde).

### X10. mod는 main checkout을 저장소 루트로 쓴다
- source: mod/register.ts:136-139@9464cde, mod/register.ts:237-239@9464cde

`loadProject`는 `git rev-parse --git-common-dir`의 부모를 `mainDir`로 두고, `locate`는 `specLocation`에 `repo: mainDir`를 넘긴다. 그래서 worktree에서 만든 spec의 pane 경로는 main checkout 아래의, 아직 없는 파일을 가리킨다.

### X11. spec 줄에는 spec id만 있다
- source: lib/node/commands/f0.ts:232@9464cde, lib/node/commands/task.ts:139@9464cde, lib/taskrecord.ts:87-89@9464cde

두 명령이 쓰는 `spec` 줄은 `type`, `at`, `spec_id`뿐이다. 어느 저장소 루트에서 만들었는지 기록에 없다. `foldRecord`는 모르는 필드를 무시하므로 필드를 더해도 옛 코드가 깨지지 않는다.

### X12. 이번 세션에서 doctor의 specs가 worktree 경로였다
- source: brief 발견4

brief를 쓴 세션이 worktree 안에서 `bake doctor`를 돌렸고, `specs` 줄이 그 worktree 아래 경로였다. 같은 작업의 pane Spec 경로는 main checkout을 가리켰다.
