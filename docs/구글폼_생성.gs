/**
 * 제주 여행 불편 사항 설문 — 구글 폼 자동 생성 스크립트
 * docs/설문지.md의 10문항을 그대로 구글 폼으로 만듭니다.
 *
 * 사용법: script.google.com > 새 프로젝트 > 이 코드를 붙여넣고 createJejuSurveyForm 실행
 * 실행하면 내 구글 드라이브에 새 폼이 생기고, 실행 로그에 링크가 출력됩니다.
 */

// type: single(객관식 1개) / multi(복수 선택) / text(주관식)
// max: 복수 선택 최대 개수, other: "기타" 직접 입력 칸 표시
const SURVEY = [
  { section: "1부. 기본 정보" },
  { type: "single", title: "연령대를 선택해 주세요.",
    choices: ["10~20대", "30대", "40대", "50대", "60대 이상"] },
  { type: "single", title: "주로 누구와 제주를 여행하셨나요?",
    choices: ["혼자", "연인·부부", "친구", "아이를 동반한 가족", "부모님 등 어르신을 동반한 가족"] },

  { section: "2부. 여행 중 경험" },
  { type: "single", title: "제주에서 가장 많이 이용한 교통수단은 무엇인가요?",
    choices: ["렌터카", "버스", "택시", "자전거·전동 킥보드"], other: true },
  { type: "multi", max: 2, title: "이동할 때 불편했던 점을 모두 골라 주세요. (최대 2개)",
    choices: ["버스 노선을 찾기 어려움", "버스 시간표를 알기 어려움", "버스 도착 시간이 정확하지 않음",
      "주차할 공간이 부족함", "주차장 위치를 알기 어려움", "택시를 잡기 어려움", "불편했던 점이 없음"], other: true },
  { type: "multi", max: 2, title: "여행지(관광지·오름·식당 등)를 찾을 때 불편했던 점을 모두 골라 주세요. (최대 2개)",
    choices: ["정보가 너무 많아 고르기 어려움", "후기를 믿어도 될지 판단하기 어려움", "정확한 위치를 알기 어려움",
      "가는 방법을 알기 어려움", "운영 여부·휴무일을 알기 어려움", "유명하지 않은 곳은 정보를 찾기 어려움", "불편했던 점이 없음"], other: true },
  { type: "multi", title: "날씨와 관련해 겪은 일을 모두 골라 주세요.",
    choices: ["비나 강풍 때문에 일정을 바꿨음", "지역별 날씨 차이를 알기 어려웠음", "날씨에 맞는 대체 일정을 정하기 어려웠음",
      "오름·해안 탐방로의 통제 여부를 알기 어려웠음", "해당되는 경험이 없음"] },
  { type: "single", title: "여행 일정은 어떻게 짜셨나요?",
    choices: ["출발 전에 시간 단위까지 촘촘히 계획함", "큰 틀만 정하고 현지에서 정함", "거의 계획 없이 즉흥적으로 다님"] },
  { type: "single", title: "여행 중 정보를 얻기 위해 가장 많이 사용한 방법은 무엇인가요?",
    choices: ["지도 앱", "블로그·SNS 검색", "여행 전문 앱·사이트", "지인 추천", "현지 안내소·현수막·표지판"], other: true },
  { type: "multi", max: 3, title: "여행 앱에 있으면 사용할 것 같은 기능을 모두 골라 주세요. (최대 3개)",
    choices: ["현재 위치 기반 장소 추천", "날씨 기반 장소 추천", "버스 정보 안내", "주차장 정보 안내",
      "오름·트레킹 코스의 난이도와 소요 시간", "탐방로 통제 등 안전 정보", "장소별 운영 여부 확인", "장소별 혼잡도 확인",
      "실제 방문자의 후기", "필요한 기능이 없음"] },

  { section: "3부. 자유 의견" },
  { type: "text", required: false,
    title: "제주 여행 중 불편했거나 아쉬웠던 경험이 있다면 자유롭게 적어 주세요. 없다면 \"없음\"이라고 적어 주세요." }
];

function createJejuSurveyForm() {
  const form = FormApp.create("제주 여행 불편 사항 설문");
  form.setDescription(
    "제주를 여행하며 겪은 경험을 알아보고, 여행자에게 필요한 앱을 만드는 데 참고하려는 설문입니다.\n" +
    "소요 시간은 약 3분이며, 응답은 서비스 개선 목적으로만 사용합니다."
  );
  form.setCollectEmail(false);
  form.setProgressBar(true);          // 진행 표시줄 켜기

  SURVEY.forEach(function (q, i) {
    if (q.section) {
      // 구글 폼은 섹션을 페이지로 나누므로 첫 섹션 외에는 페이지 나누기를 넣습니다.
      if (i === 0) {
        form.addSectionHeaderItem().setTitle(q.section);
      } else {
        form.addPageBreakItem().setTitle(q.section);
      }
      return;
    }

    let item;
    if (q.type === "single") {
      item = form.addMultipleChoiceItem();
      item.setChoiceValues(q.choices);
      if (q.other) item.showOtherOption(true);
      item.setRequired(true);
    } else if (q.type === "multi") {
      item = form.addCheckboxItem();
      item.setChoiceValues(q.choices);
      if (q.other) item.showOtherOption(true);
      if (q.max) {
        item.setValidation(
          FormApp.createCheckboxValidation()
            .setHelpText("최대 " + q.max + "개까지 선택할 수 있어요.")
            .requireSelectAtMost(q.max)
            .build()
        );
      }
      item.setRequired(true);
    } else {
      item = form.addParagraphTextItem();
      item.setRequired(q.required !== false);
    }
    item.setTitle(q.title);
  });

  form.setConfirmationMessage("설문에 응해 주셔서 감사합니다. 더 편한 제주 여행 앱을 만드는 데 큰 도움이 됩니다.");

  Logger.log("편집 링크(내가 수정할 때): " + form.getEditUrl());
  Logger.log("응답 링크(여행자에게 보낼 때): " + form.getPublishedUrl());
}
