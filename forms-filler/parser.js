/**
 * 설문지.md → 구조화된 설문 데이터
 *
 * 지원하는 형식 (docs/설문지.md 기준)
 *   # 제목
 *   소개 문장 (첫 --- 또는 ## 앞까지가 폼 설명)
 *   ## 1부. 기본 정보 (2문항)      → 섹션
 *   **Q1. 질문 문장**              → 질문
 *   - [ ] 선택지                   → 객관식 보기 (없으면 장문형 주관식)
 *   - [ ] 기타 (직접 입력: ___)    → "기타" 직접 입력 칸
 *
 * 유형 판정: 보기가 있고 질문에 "모두" 또는 "최대 N개"가 있으면 체크박스, 아니면 객관식.
 */
(function (root) {
  function cleanSection(t) {
    return t.replace(/\s*\(\s*\d+\s*문항\s*\)\s*$/, "").trim();
  }

  function finalizeQuestion(q) {
    const hasOptions = q.options.length > 0 || q.other;
    if (!hasOptions) {
      q.type = "paragraph";
      q.required = false;
    } else {
      const multi = /모두|복수|최대\s*\d+\s*개/.test(q.text);
      q.type = multi ? "checkbox" : "radio";
      const m = q.text.match(/최대\s*(\d+)\s*개/);
      q.max = multi && m ? Number(m[1]) : null;
      q.required = true;
    }
    return q;
  }

  function parseSurvey(md) {
    const lines = String(md).replace(/\r\n?/g, "\n").split("\n");
    const survey = { title: "", description: "", items: [], questionCount: 0 };
    const desc = [];
    let phase = "head";
    let cur = null;

    const pushCur = () => {
      if (cur) {
        survey.items.push(finalizeQuestion(cur));
        survey.questionCount++;
        cur = null;
      }
    };

    for (const raw of lines) {
      const line = raw.trim();

      if (!survey.title) {
        const t = line.match(/^#\s+(.+)$/);
        if (t) { survey.title = t[1].trim(); continue; }
      }

      if (phase === "head") {
        if (/^-{3,}$/.test(line) || /^##\s/.test(line)) {
          phase = "body";
        } else {
          if (line && !line.startsWith(">") && !line.startsWith("#")) desc.push(line);
          continue;
        }
      }

      if (/^-{3,}$/.test(line)) continue;

      const sec = line.match(/^##\s+(.+)$/);
      if (sec) {
        pushCur();
        survey.items.push({ kind: "section", title: cleanSection(sec[1]) });
        continue;
      }

      const q = line.match(/^\*\*Q(\d+)\.\s*(.+?)\*\*$/);
      if (q) {
        pushCur();
        cur = { kind: "question", n: Number(q[1]), text: q[2].trim(), options: [], other: false };
        continue;
      }

      const opt = line.match(/^-\s*\[[ xX]\]\s*(.+)$/);
      if (opt && cur) {
        const text = opt[1].trim();
        if (/^기타(\s|\(|$)/.test(text) && /직접\s*입력|_{2,}/.test(text)) cur.other = true;
        else cur.options.push(text);
      }
    }
    pushCur();

    survey.description = desc.join("\n");
    return survey;
  }

  root.parseSurvey = parseSurvey;
  if (typeof module !== "undefined" && module.exports) module.exports = { parseSurvey };
})(typeof window !== "undefined" ? window : globalThis);
