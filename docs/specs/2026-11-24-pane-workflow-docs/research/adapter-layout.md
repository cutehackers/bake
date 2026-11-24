# 프로젝트 스킬 adapter의 layout 채우기

HEAD 9464cde 기준으로 확인한 사실이다.

### X16. bake adapter infer는 이미 layout을 추정한다
- source: lib/node/commands/f2.ts:67-133@9464cde

`inferLayout`은 git이 추적하는 markdown 경로만 보고 `layout.spec`을 고른다. 파일 이름이나 `spec.md`의 부모 폴더 이름이 날짜(`YYYY-MM-DD`)로 시작해야 후보가 된다. 후보가 동률이면 쓰지 않는다. task 파일은 spec id 이름의 폴더 아래 `<접두어><n>-<slug>.md`만 본다. 고르지 못한 이유는 `notes` 줄로 나온다.

### X17. infer는 adapter가 있으면 멈추고, --force면 파일 전체를 덮는다
- source: lib/node/commands/f2.ts:279-290@9464cde, lib/node/commands/f2.ts:147-171@9464cde

adapter 파일이 있으면 `--force` 없이는 아무것도 쓰지 않는다. `--force`면 `inferAdapter`가 만든 초안으로 파일 전체를 바꾼다. 초안의 `stage_map`은 빈 배열이고 `skill`이 없다. 그래서 프로젝트 스킬 adapter에 `--force`를 쓰면 사람이 적은 `skill`과 `stage_map`이 사라진다.

### X18. doctor는 layout이 없다고 알리지 않는다
- source: lib/node/commands/f0.ts:452-486@9464cde

`bake doctor`의 adapter 알림은 layout 때문에 무시되는 옛 필드와 검증에 실패한 adapter 파일뿐이다. 프로젝트 스킬인데 `layout`과 `artifacts`가 모두 없는 경우는 알리지 않는다.

### X19. 옮기기 규칙은 프로젝트 스킬의 위치를 짐작하지 않는다
- source: lib/speclayout.ts:188-205@9464cde

`migrateLocation`은 프로젝트 스킬 adapter를 옮기지 않는다. 코드 주석은 그 layout을 사람이 적거나 infer가 정한다고 적는다.
