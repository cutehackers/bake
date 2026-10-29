# 외부 사례: 명령 없이 스스로 개선하는 방법 (2026-10-29 조사)

질문: 사람이 `/bake-note`, `/bake-retro`를 치지 않아도 교정을 모으고 개선안을 내는 방법은 무엇인가. 사람 승인(D10)은 유지한다.

## 1. 교정을 자동으로 모으기

- Claude Code auto memory: 모델이 `feedback` 유형으로 교정과 확인된 방식을 스스로 저장한다. 승인 단계는 없다. https://code.claude.com/docs/en/memory
- Claude Code hook 신호: `UserPromptSubmit`의 `prompt`, `PostToolUseFailure`의 `error`, `is_interrupt`. 권한 대화상자에서 사람이 거절한 호출은 hook이 없어 transcript로만 보인다. https://code.claude.com/docs/en/hooks
- Devin Knowledge suggestions: 대화 속 지적에서 지식 항목 초안을 만들고, 사람이 고치거나 버린 뒤에야 저장한다. https://docs.devin.ai/product-guides/knowledge
- Windsurf Cascade memories: 자동 메모리는 로컬에만 두고, 팀 규칙은 사람이 요청할 때 rules 파일로 쓴다. https://docs.windsurf.com/windsurf/cascade/memories
- GitHub Copilot Memory(2026-01 preview): 메모리마다 근거 코드 인용을 두고 쓰기 전에 현재 브랜치와 대조한다. 28일 동안 안 쓰면 지운다. https://docs.github.com/en/copilot/concepts/agents/copilot-memory

## 2. 자동 회고와 교훈 추출

- Reflexion(2023-03): 실패 뒤 짧은 반성 문장을 다음 시도 맥락에 넣는다. https://arxiv.org/abs/2303.11366
- ExpeL(2023-08): 성공과 실패 실행을 비교해 교훈 목록을 ADD/EDIT/UPVOTE/DOWNVOTE로 고친다. https://arxiv.org/abs/2308.10144
- Agent Workflow Memory(2024-09): 평가기가 맞다고 본 실행에서만 배운다. https://arxiv.org/abs/2409.07429
- ACE(2025-10): Reflector와 Curator가 playbook을 항목 단위 추가·수정으로만 고친다. 통째로 다시 쓰면 세부가 사라진다(context collapse). https://arxiv.org/abs/2510.04618
- SICA(2025-04): 자기 코드를 고치고 벤치마크로 점수를 매긴다. 점수 조작 위험이 있다. https://arxiv.org/abs/2504.15228

## 3. 평가 관문이 있는 최적화

- DSPy MIPROv2(2024-06), GEPA(2025-07): 후보 프롬프트를 만들고 따로 떼어 둔 검증 사례로 고른다. https://arxiv.org/abs/2406.11695, https://arxiv.org/abs/2507.19457
- promptfoo: 평가를 CI에서 돌려 회귀면 실패시킨다. https://www.promptfoo.dev/docs/integrations/ci-cd/

## 4. 언제 돌리고 어떻게 보여 주나

실패 직후(Reflexion), 작업 중 상시(auto memory), 개수·시간 기준 묶음(N개 쌓이면), 여러 실행을 모아 오프라인(ExpeL, GEPA). 사람에게는 제안 카드(Devin), 설정 화면(Copilot), rules 파일 PR(Windsurf)로 보인다.

## 5. 위험

통째 재작성으로 세부 손실(ACE), 메모리 비대(로드 상한, 만료), 낡거나 충돌하는 규칙(인용 대조), 점수 조작(holdout, 사람 승인), CLAUDE.md 규칙은 지켜지지 않을 때가 있음(hook은 결정적), 비밀값(bake는 가림과 참조로 이미 처리, D32).

## bake에 맞는 방향

hook이 교정 후보를 자동으로 기록하고(사람 프롬프트의 부정·방향 전환, 중단, gate 거절, rework, reviewer 지적), launchd가 후보가 일정 수 쌓이면 회고를 돌려 항목 단위 제안을 inbox에 쓰고 알린다. 승인은 사람이 한다(Devin식 초안 + ACE식 항목 수정).
