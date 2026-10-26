# 버전 관리와 배포

bake를 고친 뒤 사용자에게 내보내는 방법이다. 이 저장소(`cutehackers/bake`)가 marketplace `bake`이고, `main`에 push하면 배포된다.
사용자는 **`.claude-plugin/plugin.json`의 `version`이 바뀌어야** 새 버전을 받는다. 같은 버전으로 커밋을 더 push해도 이미 설치한
사람에게는 업데이트가 가지 않는다.

## 1. 버전 규칙

버전은 `MAJOR.MINOR.PATCH`(SemVer)다. `plugin.json`의 `version`, git 태그 `vX.Y.Z`, `CHANGELOG.md`의 제목이 늘 같다.

| 올리는 자리 | 언제 | 예 |
|---|---|---|
| MAJOR | 사용자가 손대야 하는 변경. adapter 필드나 `~/.bake` 구조를 바꾸거나, 명령·스킬을 없앨 때 | adapter 필드 이름 변경 |
| MINOR | 새 기능. 명령, 스킬, hook, pane 표시를 더할 때 | `bake version` 추가 |
| PATCH | 동작을 고치는 수정 | 단계 판별 버그 수정 |
| 올리지 않음 | 사용자에게 가는 것이 없는 변경. README, `docs/`, 테스트만 바뀔 때 | README 문구 |

README와 `docs/`는 GitHub에서 바로 보이므로 버전 없이 push해도 된다. 플러그인 동작(`skills/`, `agents/`, `hooks/`, `lib/`, `mod/`, `bin/`)이
바뀌면 버전을 올린다.

## 2. 지금 버전 확인

네 버전을 나란히 본다. marketplace 사본을 먼저 갱신한다.

```bash
claude plugin marketplace update bake
```

```bash
v() { python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['version'])" "$1"; }
echo "checkout     $(v .claude-plugin/plugin.json)  ($(git rev-parse --short HEAD), tag $(git describe --tags --abbrev=0 2>/dev/null || echo none))"
echo "marketplace  $(v ~/.claude/plugins/marketplaces/bake/.claude-plugin/plugin.json)  ($(git -C ~/.claude/plugins/marketplaces/bake rev-parse --short HEAD))"
echo "installed    $(claude plugin list --json | python3 -c "import json,sys; print(next(p['version'] for p in json.load(sys.stdin) if p['id']=='bake@bake'))")"
echo "running      $(basename "$(cat ~/.bake/plugin-root)")"
```

이 저장소의 루트에서 실행한다.

| 줄 | 뜻 |
|---|---|
| `checkout` | 이 저장소의 버전과 커밋, 마지막 태그 |
| `marketplace` | GitHub `main`에 올라간 버전. 사용자가 받을 수 있는 최신 |
| `installed` | 이 PC에 설치된 버전 |
| `running` | 터미널 명령과 launchd가 실행하는 설치본. 세션을 새로 열면 `installed`와 같아진다 |

읽는 법:

- `checkout`의 커밋이 마지막 태그보다 앞서 있고 플러그인 동작이 바뀌었다면, 아직 배포하지 않은 변경이다. 3절로 배포한다.
- `marketplace`가 `installed`보다 높다면 `claude plugin update bake@bake`로 받는다.
- `installed`와 `running`이 다르다면 Claude Code 세션을 새로 연다(`setup.refresh` hook이 맞춘다).

## 3. 배포 순서

`main`에서, 작업 트리가 깨끗한 상태로 시작한다(`git status --short`가 비어 있어야 한다).

**1) 바뀐 것 보기.** 지난 태그 뒤의 커밋을 본다. 태그가 아직 없으면 전체 기록을 본다.

```bash
git log --oneline "$(git describe --tags --abbrev=0 2>/dev/null || git rev-list --max-parents=0 HEAD)"..HEAD
```

1절 규칙으로 MAJOR, MINOR, PATCH 중 무엇을 올릴지 정한다.

**2) 버전과 변경 기록 쓰기.**

- `.claude-plugin/plugin.json`의 `version`을 새 버전으로 바꾼다.
- `CHANGELOG.md` 맨 위에 새 항목을 쓴다. 사용자 입장에서 무엇이 바뀌었는지를 적는다.

```markdown
## 0.3.0 (2026-10-23)

- 추가: (새 명령이나 스킬, 무엇을 할 수 있게 됐는지)
- 수정: (고친 동작, 사용자가 겪던 증상)
- 바뀜: (사용자가 손대야 하는 것이 있으면 그 방법)
```

**3) 확인.** 모두 통과해야 다음으로 간다.

```bash
npm run check
```

```bash
claude plugin validate .
```

설치, setup, remove를 바꿨다면 임시 `HOME`과 `CLAUDE_CONFIG_DIR`로 설치부터 `bake remove --purge`까지 돌려 본다(CLAUDE.md "확인 방법").
pane을 바꿨다면 scratch 저장소에서 `bin/bake dev`로 열어 화면을 본다.

**4) 커밋과 태그.** 태그는 설명을 담는 annotated 태그로, 릴리스 커밋에 붙인다.

```bash
git add .claude-plugin/plugin.json CHANGELOG.md
```

```bash
git commit -m "chore(release): bake 0.3.0"
```

```bash
git tag -a v0.3.0 -m "bake 0.3.0"
```

태그와 `plugin.json`이 같은지 확인한다.

```bash
test "v$(python3 -c "import json; print(json.load(open('.claude-plugin/plugin.json'))['version'])")" = "$(git describe --tags --exact-match)" && echo ok
```

**5) push.** 커밋과 태그를 함께 올린다. 이 순간 배포된다.

```bash
git push origin main
```

```bash
git push origin v0.3.0
```

**6) 배포 확인.** 2절의 명령으로 네 버전을 본 뒤 설치본을 올린다.

```bash
claude plugin update bake@bake
```

새 Claude Code 세션을 열고 `bake doctor`를 실행한다. 첫 줄이 `bake 0.3.0`이고 `plugin` 줄이 `~/.claude/plugins/cache/bake/bake/0.3.0`이면 끝이다.

## 4. 잘못 배포했을 때

- 이미 push한 버전과 태그는 다시 쓰지 않는다. 사용자가 이미 받았을 수 있다. 문제를 고치거나 되돌리는 커밋(`git revert`)을 만들고
  PATCH를 올려 새로 배포한다.
- 태그만 잘못 붙였고 **아직 push하지 않았다면** 지우고 다시 붙인다.

```bash
git tag -d v0.3.0
```

## 5. 처음 한 번 할 일

- `CHANGELOG.md`가 없으면 만든다. 첫 항목은 다음 배포 버전이다.
- 지금까지(0.2.2까지)는 태그 없이 배포했다. 0.2.2라는 이름 아래 여러 커밋이 나갔으므로 옛 버전에 태그를 소급해 붙이지 않는다.
  다음 배포 버전부터 태그를 붙인다.

## 6. 저장소가 비공개인 동안

이 저장소 자체가 marketplace이므로, 배포는 `main`과 태그를 push하는 것까지다. Anthropic 공식 디렉터리(claude.ai plugin directory)에는
저장소를 공개하기 전에는 제출하지 않는다. 제출에는 LICENSE도 필요하다.

`cutehackers/bake`는 비공개다. README의 한 줄(`claude plugin install bake --marketplace cutehackers/bake`)은 저장소를 공개해야 동작한다.
그전에는 접근 권한이 있는 SSH 주소로 marketplace를 추가한다. 이 PC에서는 cutehackers 키를 쓰는 별칭 `me.github.com`을 쓴다.

```bash
claude plugin marketplace add git@me.github.com:cutehackers/bake.git
```

```bash
claude plugin install bake@bake
```

`git push`도 같은 별칭을 쓰는 `origin`(`git@me.github.com:cutehackers/bake.git`)으로 한다. 기본 SSH 키는 이 저장소에 접근하지 못한다.
