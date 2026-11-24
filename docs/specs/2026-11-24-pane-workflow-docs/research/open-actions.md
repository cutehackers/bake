# pane의 Open과 Reveal

HEAD 9464cde 기준으로 확인한 사실이다.

### X13. Open과 Reveal은 경로 종류를 보지 않는다
- source: mod/register.ts:614-641@9464cde

`openResource`는 `open <경로>` 또는 `open -R <경로>`를 실행한다. `resourceTree`는 `kind: 'path'`인 모든 자료에 두 버튼을 그린다. 파일인지 폴더인지 구분하지 않는다.

### X14. 작업 기록과 Tasks는 폴더다
- source: lib/render.ts:312@9464cde, lib/render.ts:317@9464cde, lib/render.ts:355@9464cde, mod/register.ts:614-615@9464cde, brief 발견6

`Task record`는 `tasks/<task-id>/` 폴더, `Tasks`는 spec의 tasks 폴더다. `resourceChip`도 둘을 `DIR`로 그린다. 폴더에 `open`을 하면 Finder가 그 폴더를 열고, `open -R`은 Finder가 부모 폴더에서 그 폴더를 고른다. 사람은 둘이 거의 같다고 보았다(brief 발견6). 개별 task 파일은 목록에 없어서 `Open`의 목적(mod/register.ts:614 주석의 "default application")인 "파일을 기본 앱으로 열기"가 task 파일에서는 일어나지 않는다.

### X15. 휴대폰 화면은 열기 버튼을 그리지 않는다
- source: mod/register.ts:617@9464cde, mod/register.ts:635-642@9464cde, docs/SPEC.md:642@9464cde
- basis: main:D110

`resourceTree`는 `surface`가 `mobile`이면 열기 버튼을 만들지 않고, `openResource`는 `mobile`에서 온 누름을 무시한다(main:D110).
