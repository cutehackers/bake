# 8. pane 파일은 Open과 Reveal, 폴더는 Show in Finder, 휴대폰은 복사만

## id
8

## title
pane 파일은 Open과 Reveal, 폴더는 Show in Finder, 휴대폰은 복사만

## goal
Open이 기본 앱으로 열리고 Reveal과 다른 일을 하며, 폴더에는 버튼 하나만 있다. Intent의 "Open과 Reveal이 다른 일을 해야 한다"를 맡는다.

## units
D6, I6, F7, F8, A5, A6, A13, A17

## files
- mod/register.ts
- mod/tests/task.test.ts

## blockers
6, 7

## checks
- test/view.spec.ts
- test/draw.spec.ts
- mod/tests/task.test.ts

## done-when
- [ ] mod/tests/task.test.ts를 먼저 쓴다. 파일 항목에 open-<i>와 reveal-<i>가, 폴더 항목에 Show in Finder 하나만 있다
- [ ] 각 버튼이 `open <경로>`, `open -R <경로>`, `open <폴더>`를 실행하고 알림 글이 D6과 같다
- [ ] 실패하면 `Could not open <label> (<오류 첫 줄>)` 알림이 뜨고 pane 상태는 그대로다
- [ ] mobile 화면에는 여는 버튼이 없고 mobile에서 온 누름은 $.process.run을 부르지 않으며 복사는 된다
- [ ] 이름 누름이 파일은 open, 폴더는 Finder, 브랜치는 복사, PR은 링크이고 휴대폰은 복사다. hover 보조 동작에 글자 라벨이 있다
- [ ] 기존 floor, 브랜치 복사, PR Link 테스트가 고치지 않고 통과한다
- [ ] `npm run check`가 통과한다
