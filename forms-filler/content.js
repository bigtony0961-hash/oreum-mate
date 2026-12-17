/**
 * 구글 폼 편집 화면에 설문 데이터를 자동으로 입력하는 스크립트.
 * 팝업에서 [입력하기]를 누르면 현재 탭에 주입되어 실행됩니다.
 *
 * 구글 폼은 공개 API가 없는 화면이라 화면의 요소(역할·라벨·data-value)를 찾아 사람이 하듯 입력합니다.
 * 구글이 화면 구조를 바꾸면 아래 LABEL 상수나 찾는 방식을 손봐야 할 수 있습니다.
 */
(() => {
  if (window.__jejuFormFillerLoaded) return;
  window.__jejuFormFillerLoaded = true;

  // 한국어/영어 화면 라벨 (그 외 언어는 구조 기반 대체 로직 사용)
  const LABEL = {
    addQuestion: ["질문 추가", "Add question"],
    addSection: ["섹션 추가", "Add section"],
    optionValue: ["옵션 값", "Option value"],
    optionAdd: ["옵션 추가", "Add option"],
    required: ["필수", "Required"],
    more: ["옵션 더보기", "More options"],
    number: ["숫자", "Number"],
    errorText: ["맞춤 오류 텍스트", "Custom error text"],
    docTitle: ["문서 제목", "Form title", "Document title"],
  };
  const MENU_VALIDATION = /응답 확인|Response validation/i;
  const OTHER_BTN = /기타|Other/i;

  // 구글 폼 질문 유형 data-value
  const TYPE = { radio: "2", checkbox: "4", paragraph: "1" };
  const VALIDATION_AT_MOST = "201";

  let cancelled = false;
  let warnings = [];

  // ---------- 공통 도구 ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = (e) => !!e && e.offsetParent !== null;
  const all = (sel) => [...document.querySelectorAll(sel)].filter(vis);
  const labelOf = (e) => e.getAttribute("aria-label") || "";
  const hasLabel = (e, list) => list.includes(labelOf(e));
  const isAfter = (ref, el) => !!(ref.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
  const isBefore = (ref, el) => !!(ref.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING);

  function click(el) {
    const r = el.getBoundingClientRect();
    const init = {
      bubbles: true, cancelable: true, view: window, button: 0, buttons: 1,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
      pointerId: 1, pointerType: "mouse", isPrimary: true,
    };
    el.dispatchEvent(new PointerEvent("pointerdown", init));
    el.dispatchEvent(new MouseEvent("mousedown", init));
    el.dispatchEvent(new PointerEvent("pointerup", init));
    el.dispatchEvent(new MouseEvent("mouseup", init));
    el.dispatchEvent(new MouseEvent("click", init));
  }

  async function typeInto(el, text) {
    el.focus();
    await sleep(60);
    if (typeof el.select === "function") el.select();
    else document.execCommand("selectAll", false, null);
    document.execCommand("insertText", false, text);
    await sleep(150);
    // 입력칸을 벗어나야 구글 폼이 값을 확정하고 카드를 다시 그립니다.
    // 다시 그리는 동안 다음 칸에 입력하면 값이 사라지므로, 포커스를 풀고 충분히 기다립니다.
    el.blur();
    await sleep(el.tagName === "INPUT" ? 250 : 600);
  }

  // 질문 유형 목록이 열린 채 남아 있으면 닫습니다.
  async function closePopups() {
    for (let i = 0; i < 3; i++) {
      if (!all('[role="listbox"][aria-expanded="true"]').length) return;
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true }));
      await sleep(300);
    }
  }

  async function waitFor(fn, what, timeout = 5000) {
    const t0 = Date.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() - t0 > timeout) throw new Error(`화면에서 "${what}"을(를) 찾지 못했습니다.`);
      await sleep(100);
    }
  }

  function checkCancel() {
    if (cancelled) throw new Error("사용자가 중단했습니다.");
  }

  // ---------- 화면 요소 찾기 ----------
  const richBoxes = () => all('[role="textbox"][contenteditable="true"]');
  const isTypeBox = (l) => l.querySelector('[data-value="2"]') && l.querySelector('[data-value="4"]');
  const typeBoxes = () => all('[role="listbox"]').filter(isTypeBox);
  // 선택되지 않은 질문 카드는 접혀서 화면에서 사라지므로, 카드 개수는 숨겨진 것까지 셉니다.
  const cardCount = () => [...document.querySelectorAll('[role="listbox"]')].filter(isTypeBox).length;
  const lastTypeBox = () => { const l = typeBoxes(); return l[l.length - 1]; };
  const findBtn = (labels) => all('[role="button"]').find((b) => hasLabel(b, labels));

  const titleBoxOf = (lb) => richBoxes().filter((t) => isBefore(lb, t)).pop();
  const textInputsAfter = (lb) => all('input[type="text"]').filter((i) => isAfter(lb, i));

  function optionInputs(lb) {
    const inputs = textInputsAfter(lb);
    let values = inputs.filter((i) => hasLabel(i, LABEL.optionValue));
    let add = inputs.find((i) => hasLabel(i, LABEL.optionAdd));
    if (!values.length || !add) {            // 다른 언어 화면: 마지막 입력칸을 "옵션 추가"로 간주
      add = inputs[inputs.length - 1];
      values = inputs.slice(0, -1);
    }
    return { values, add };
  }

  // ---------- 오버레이 ----------
  let overlay;
  function showStatus(text, kind) {
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.style.cssText =
        "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:320px;padding:12px 16px;" +
        "border-radius:12px;font:600 14px/1.45 system-ui,'Malgun Gothic',sans-serif;color:#fff;" +
        "box-shadow:0 6px 20px rgba(0,0,0,.3);pointer-events:none;white-space:pre-line";
      document.documentElement.appendChild(overlay);
    }
    overlay.style.background = kind === "error" ? "#c0392b" : kind === "done" ? "#1f7f86" : "#f28a1d";
    overlay.textContent = text;
  }

  function progress(done, total, text) {
    showStatus(`자동 입력 중 (${done}/${total})\n${text}`);
    try { chrome.runtime.sendMessage({ type: "PROGRESS", done, total, text }); } catch (e) { /* 팝업이 닫힌 경우 */ }
  }

  // ---------- 동작 단위 ----------
  // 드롭다운 목록에서 값을 고릅니다. 목록을 연 직후에는 클릭이 먹히지 않는 경우가 있어
  // 충분히 기다린 뒤 누르고, 실제로 선택됐는지(aria-selected) 확인해 안 됐으면 다시 시도합니다.
  async function chooseFromListbox(getBox, value, what) {
    // 목록 안에는 같은 항목의 사본이 여러 개 있어 첫 번째 것만 보면 낡은 값을 읽을 수 있으므로 전부 확인합니다.
    const isSelected = () => {
      const box = getBox();
      return !!box && [...box.querySelectorAll('[role="option"][aria-selected="true"]')]
        .some((o) => o.getAttribute("data-value") === value);
    };
    const closeBox = async (box) => {
      if (box && box.getAttribute("aria-expanded") === "true") {
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true }));
        await sleep(500);
      }
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      if (isSelected()) { await closeBox(getBox()); return; }
      const box = getBox();
      if (!box) throw new Error(`화면에서 "${what}"을(를) 찾지 못했습니다.`);
      if (box.getAttribute("aria-expanded") !== "true") { click(box); await sleep(900); }
      const opt = all(`[role="option"][data-value="${value}"]`).find((o) => o.getBoundingClientRect().height > 0);
      if (opt) click(opt);
      await sleep(1000);
      if (isSelected()) { await closeBox(getBox()); return; }
      await closeBox(getBox());
    }
    throw new Error(`"${what}" 선택이 반영되지 않았습니다.`);
  }

  async function setType(kind) {
    if (kind === "radio") return;
    await chooseFromListbox(lastTypeBox, TYPE[kind], "질문 유형");
    await closePopups();
  }

  async function setRequired(lb, want) {
    const boxes = all('[role="checkbox"]').filter((c) => isAfter(lb, c));
    const toggle = boxes.find((c) => hasLabel(c, LABEL.required)) || boxes[boxes.length - 1];
    if (!toggle) throw new Error('"필수" 스위치를 찾지 못했습니다.');
    if ((toggle.getAttribute("aria-checked") === "true") !== want) {
      click(toggle);
      await sleep(250);
    }
  }

  async function setMaxSelect(lb, max) {
    await closePopups();
    const more = all('[role="button"]').filter((b) => isAfter(lb, b) && hasLabel(b, LABEL.more)).pop();
    if (!more) throw new Error('"옵션 더보기" 메뉴를 찾지 못했습니다.');
    click(more);
    await sleep(800);

    // 메뉴 항목 클릭이 한 번에 먹히지 않는 경우가 있어, 응답 확인 목록이 나타날 때까지 몇 번 다시 누릅니다.
    const findValidationBox = () =>
      all('[role="listbox"]').find((l) => l.querySelector(`[data-value="${VALIDATION_AT_MOST}"]`));
    let vlb = findValidationBox();
    for (let k = 0; k < 4 && !vlb; k++) {
      const items = all('[role^="menuitem"]');
      if (!items.length) {                      // 메뉴가 닫혔다면 다시 엽니다.
        click(more);
        await sleep(800);
        continue;
      }
      const item = items.find((m) => MENU_VALIDATION.test(m.textContent)) || items[1];
      click(item);
      await sleep(800);
      vlb = findValidationBox();
    }
    if (!vlb) throw new Error('"응답 확인" 설정을 열지 못했습니다.');
    await chooseFromListbox(findValidationBox, VALIDATION_AT_MOST, "최대 선택 개수");

    const inputs = all('input[type="text"]').filter((i) => isAfter(vlb, i));
    const num = inputs.find((i) => hasLabel(i, LABEL.number)) || inputs[0];
    if (!num) throw new Error("개수 입력칸을 찾지 못했습니다.");
    await typeInto(num, String(max));
    const err = inputs.find((i) => hasLabel(i, LABEL.errorText));
    if (err) await typeInto(err, `최대 ${max}개까지 선택할 수 있어요.`);
  }

  // "최대 선택 개수" 자동 설정이 실패했을 때, 반쯤 켜진 "응답 확인"을 꺼서 폼이 깨끗한 상태로 남게 합니다.
  async function disableValidation(lb) {
    try {
      for (const b of all('[role="listbox"][aria-expanded="true"]')) {
        b.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true }));
      }
      await sleep(500);
      const hasRow = () => all('[role="listbox"]').some((l) => l.querySelector(`[data-value="${VALIDATION_AT_MOST}"]`));
      if (!hasRow()) return;
      const more = all('[role="button"]').filter((b) => isAfter(lb, b) && hasLabel(b, LABEL.more)).pop();
      if (!more) return;
      click(more);
      await sleep(800);
      const items = all('[role^="menuitem"]');
      const item = items.find((m) => MENU_VALIDATION.test(m.textContent)) || items[1];
      if (item) { click(item); await sleep(800); }
    } catch (e) { /* 정리 실패는 무시: 경고로 안내합니다. */ }
  }

  async function addQuestionCard() {
    const before = cardCount();
    const btn = await waitFor(() => findBtn(LABEL.addQuestion), '"질문 추가" 버튼');
    click(btn);
    await waitFor(() => cardCount() > before, "새 질문 카드");
    await sleep(600);
  }

  async function addSectionCard(title) {
    const countAll = () => document.querySelectorAll('[role="textbox"][contenteditable="true"]').length;
    const before = countAll();
    const btn = await waitFor(() => findBtn(LABEL.addSection), '"섹션 추가" 버튼');
    click(btn);
    await waitFor(() => countAll() > before, "새 섹션 카드");
    await sleep(600);
    const boxes = richBoxes();
    // 새 섹션은 [제목, 설명] 두 입력칸이 끝에 생깁니다.
    await typeInto(boxes[boxes.length - 2], title);
  }

  async function fillQuestion(q, opts, isFirstCard) {
    if (!isFirstCard) await addQuestionCard();
    let lb = lastTypeBox();
    if (!lb) throw new Error("질문 카드를 찾지 못했습니다.");

    await typeInto(titleBoxOf(lb), q.text);
    await setType(q.type);
    lb = lastTypeBox();

    if (q.type !== "paragraph") {
      const list = q.options;
      if (list.length) {
        // 새 질문에는 기본 보기 "옵션 1"이 있습니다. 나머지 보기를 먼저 추가한 뒤 마지막에 첫 보기를 바꿉니다.
        // (첫 보기를 먼저 바꾸면 보기 목록이 다시 그려질 때 "옵션 1"로 되돌아가는 현상이 있습니다.)
        for (let i = 1; i < list.length; i++) {
          checkCancel();
          const { add } = optionInputs(lb);
          if (!add) throw new Error('"옵션 추가" 입력칸을 찾지 못했습니다.');
          await typeInto(add, list[i]);
        }
        for (let attempt = 0; attempt < 2; attempt++) {
          const first = optionInputs(lb).values[0];
          if (!first) throw new Error("보기 입력칸을 찾지 못했습니다.");
          if (first.value === list[0]) break;
          await typeInto(first, list[0]);
        }
      }
      if (q.other) {
        const btn = all('[role="button"]').find((b) => isAfter(lb, b) && OTHER_BTN.test(labelOf(b)));
        if (btn) { click(btn); await sleep(350); }
      }
      if (q.type === "checkbox" && q.max) {
        // 이 단계는 화면 반응이 불안정할 수 있어, 실패해도 전체 입력은 계속하고 경고로 알려 줍니다.
        try {
          await setMaxSelect(lb, q.max);
        } catch (e) {
          await disableValidation(lb);
          warnings.push(`Q${q.n}: "최대 ${q.max}개" 제한을 자동으로 설정하지 못했습니다. 문항의 ⋮ > 응답 확인 > 최대 선택 개수 ${q.max}로 직접 설정해 주세요.`);
        }
      }
    }

    const wantRequired = q.type === "paragraph" ? false : !!opts.requireChoices;
    await setRequired(lb, wantRequired);
  }

  // ---------- 전체 실행 ----------
  async function fillForm(survey, opts) {
    cancelled = false;
    warnings = [];
    if (!/\/forms\/d\/[^/]+\/edit/.test(location.pathname)) {
      throw new Error("구글 폼 편집 화면(…/forms/d/…/edit)에서 실행해 주세요.");
    }
    if (cardCount() > 1) {
      throw new Error("이미 질문이 들어 있는 폼입니다. 새 빈 폼에서 실행해 주세요.");
    }

    const questions = survey.items.filter((i) => i.kind === "question");
    const total = questions.length;
    let done = 0;

    progress(0, total, "폼 제목과 설명을 입력하는 중");
    const header = richBoxes();
    if (header[0]) await typeInto(header[0], survey.title || "제목 없는 설문지");
    if (header[1] && survey.description) await typeInto(header[1], survey.description);
    const docTitle = all('input[type="text"]').find((i) => hasLabel(i, LABEL.docTitle));
    if (docTitle && survey.title) { await typeInto(docTitle, survey.title); docTitle.blur(); await sleep(200); }

    let firstCard = true;
    let sawQuestion = false;
    for (const item of survey.items) {
      checkCancel();
      if (item.kind === "section") {
        // 폼 첫 페이지는 폼 제목 영역이 이미 있으므로 첫 섹션은 만들지 않습니다.
        if (!sawQuestion) continue;
        progress(done, total, `섹션: ${item.title}`);
        await addSectionCard(item.title);
        continue;
      }
      progress(done, total, `Q${item.n}. ${item.text.slice(0, 24)}`);
      try {
        await fillQuestion(item, opts, firstCard);
      } catch (e) {
        throw new Error(`Q${item.n} 입력 중 멈췄습니다: ${e.message}`);
      }
      firstCard = false;
      sawQuestion = true;
      done++;
    }

    const warnText = warnings.length ? `\n\n확인 필요 ${warnings.length}건:\n${warnings.join("\n")}` : "";
    showStatus(`입력 완료 (${done}/${total}문항)\n화면에서 내용을 확인해 주세요.${warnText}`, warnings.length ? "error" : "done");
    setTimeout(() => overlay && overlay.remove(), warnings.length ? 30000 : 8000);
    return { done, total, warnings };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "FILL") {
      fillForm(msg.survey, msg.opts || {})
        .then((r) => sendResponse({ ok: true, ...r }))
        .catch((e) => {
          showStatus(e.message, "error");
          sendResponse({ ok: false, error: e.message });
        });
      return true; // 비동기 응답
    }
    if (msg && msg.type === "CANCEL") {
      cancelled = true;
      sendResponse({ ok: true });
    }
    return false;
  });
})();
