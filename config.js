/*
 * 오름 메이트 설정 — AI 연결에 관한 설정은 모두 이 파일 한 곳에서 바꿉니다.
 *
 * 지금은 '연결 안 함'(enabled: false) 상태라서, 결과 화면은 규칙 추천만 보여 줍니다.
 *
 * ⚠ API 키는 여기에 적지 마세요. 이 파일은 브라우저에 그대로 내려가므로 누구나 볼 수 있어요.
 *   키는 아래 endpoint가 가리키는 서버(중계 서버)에만 두고, 이 페이지는 그 서버만 부릅니다.
 *   구조는 docs/AI연결구조.md를 보세요.
 */
window.OREUM_CONFIG = {
  /* 오름 도우미 대화창: 서버가 준비되면 enabled와 endpoint를 채워요. 키는 여기에 쓰지 않아요. */
  chat: { enabled: false, endpoint: "", timeoutMs: 30000 },
  // '결과 복사하기'로 복사되는 글의 마지막 줄에 들어가는 서비스 이름과 인터넷 주소.
  // url을 비워 두면, 배포된 주소(http/https, localhost 제외)에서 열었을 때만 그 주소를 쓰고 아니면 주소를 빼요.
  share: {
    serviceName: "오름 메이트",
    url: ""
  },

  ai: {
    // 연결 스위치. true로 바꾸고 endpoint를 채워야 'AI에게 추천 받기' 버튼이 동작해요.
    enabled: false,

    // 중계 서버 주소 (POST, JSON). 예: "https://example.com/api/recommend"
    endpoint: "",

    // 중계 서버가 쓸 모델 이름. 서버가 무시해도 되는 힌트이며 비워 두어도 돼요.
    model: "",

    // 이 시간(밀리초) 안에 답이 없으면 규칙 추천으로 돌아가요.
    timeoutMs: 15000,

    // 매번 똑같이 보낼 고정 지시(시스템 프롬프트) 파일. http(s)로 열었을 때만 읽을 수 있어요.
    // 읽지 못하면 요청에 넣지 않고, 중계 서버가 같은 파일을 직접 읽도록 해도 돼요.
    systemPromptPath: "prompts/system-prompt.md"
  }
};
