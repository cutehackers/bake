## id
3

## title
Reader, MtimeCache, 공유 loader와 node Reader를 만든다

## goal
mod와 node가 같은 방식으로 "바뀐 파일만 읽기"를 쓸 수 있다. 읽기를 한 곳에 모으는 해결6의 중심이다.

## units
- D2
- I8
- F2
- F7
- A5

## files
- lib/io.ts
- lib/node/reader.ts
- test/io.spec.ts

## blockers
- 없음

## checks
- test/io.spec.ts

## done-when
- [ ] `Reader`(async stat, read)와 `MtimeCache`가 있고, 같은 mtime이면 read를 한 번만 한다.
- [ ] stat이 null이면 없음이고, read 예외면 직전 값(없으면 빈 결과)을 내며 mtime이 바뀌면 다시 읽는다.
- [ ] 공유 loader 넷(작업 기록, `specTitle`, adapter 목록, state 파일)이 있다. 검사에 실패한 adapter 파일은 빼고, 폴더가 없으면 빈 목록이다.
- [ ] node Reader는 동기 `fs` 결과를 바로 푼 Promise로 낸다.
- [ ] `lib/io.ts`가 `node:` 모듈을 import하지 않는다.
