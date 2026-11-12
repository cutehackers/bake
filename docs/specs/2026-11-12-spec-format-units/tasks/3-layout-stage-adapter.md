# 3. layout을 stage.detect와 adapter infer·approve·검증에 반영

## id
3

## title
layout을 stage.detect와 adapter infer·approve·검증에 반영

## goal
layout 하나로 산출물 인식, 옛 필드 무시와 경고, 기존 파일에서 layout 초안 작성이 되게 한다. 사람이 JSON을 고치지 않고도 다른 프로젝트가 adapter로 bake 형식을 채택하게 하는 Intent를 맡는다.

## files
- `lib/node/stagefile.ts` (`linkArtifacts`, 259행 부근)
- `lib/node/commands/f2.ts` (`inferAdapter`, `approvedAdapter`)
- `test/stagefile-layout.spec.ts`
- `test/adapter-layout.spec.ts`

## blockers
1

## units
D12, F10, F11, A16, A17, A19

## checks
- `test/stagefile-layout.spec.ts`
- `test/adapter-layout.spec.ts`

## done-when
- [ ] 평평한 틀의 `templateRegex`가 맞는 경로에만 맞고, `/`가 든 경로, 앞뒤에 마디가 붙은 경로, `.`을 바꾼 경로에는 맞지 않는다.
- [ ] `layout` adapter로 돈 `stage.detect`가 spec은 파일, task는 폴더로 `artifact` 줄을 남기고, slice 이후 메인 세션의 spec 쓰기를 승인된 spec 수정으로 판정한다.
- [ ] `layout`과 `specs_dir`, `artifacts.spec`, `artifacts.tasks`를 하나씩 함께 가진 adapter가 검증 오류 없이 읽히고, `skill`·`verify`·`stage_map`을 쓰고, 옛 값에만 맞는 경로에는 `artifact` 줄이 없고, hook 출력이 없다.
- [ ] `bake adapter validate`의 경고는 `adapter: layout이 있어 무시함: <필드 목록>`과 exit 0이다. `bake doctor` 쪽 경고는 T4가 맡는다.
- [ ] `bake adapter approve`가 확인된 초안을 쓰고, `--specs project`·`--specs-dir <path>`는 `layout.spec: <path>/{id}/spec.md`를 쓴다. 지운 `specs_dir`, `artifacts.spec`, `artifacts.tasks`를 출력한다.
- [ ] 임시 git 저장소 셋의 infer 결과가 A19의 (1)(2)(3)과 같다.
- [ ] F11대로 후보 틀마다 맞는 파일 수와 고르지 않은 이유를 출력하고, task 후보의 경로나 접두어가 다르면 `layout.tasks`만 뺀다.
- [ ] core 코드에 fixture 폴더 이름이 없다. `bake check-core`가 통과한다.
