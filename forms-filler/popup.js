const $ = (id) => document.getElementById(id);
const fileInput = $("file"), runBtn = $("run"), statusEl = $("status");
let survey = null;

const TYPE_NAME = { radio: "객관식", checkbox: "체크박스", paragraph: "장문형" };

function setStatus(text, kind) {
  statusEl.textContent = text;
  statusEl.className = kind || "";
}

function render(s) {
  $("summary").textContent = `「${s.title || "제목 없음"}」 · 질문 ${s.questionCount}개`;
  const list = $("list");
  list.innerHTML = "";
  for (const it of s.items) {
    const li = document.createElement("li");
    if (it.kind === "section") {
      li.className = "sec";
      li.textContent = `■ ${it.title}`;
    } else {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = TYPE_NAME[it.type] + (it.max ? ` 최대${it.max}` : "");
      li.append(tag, `${it.text}  (${it.options.length + (it.other ? 1 : 0)}보기)`);
    }
    list.appendChild(li);
  }
  $("preview").hidden = false;
}

fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file) return;
  $("fileLabel").textContent = file.name;
  try {
    survey = parseSurvey(await file.text());
    if (!survey.questionCount) throw new Error("질문(**Q1. …**)을 찾지 못했습니다. 설문지.md 형식을 확인해 주세요.");
    render(survey);
    runBtn.disabled = false;
    setStatus("");
  } catch (e) {
    survey = null;
    runBtn.disabled = true;
    $("preview").hidden = true;
    setStatus(e.message, "error");
  }
});

chrome.runtime.onMessage.addListener((m) => {
  if (m && m.type === "PROGRESS") setStatus(`입력 중… ${m.done}/${m.total}  ${m.text}`);
});

runBtn.addEventListener("click", async () => {
  if (!survey) return;
  runBtn.disabled = true;
  setStatus("구글 폼 화면을 확인하는 중…");
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/docs\.google\.com\/forms\/d\/[^/]+\/edit/.test(tab.url || "")) {
      throw new Error("구글 폼 편집 화면(docs.google.com/forms/d/…/edit)을 연 탭에서 실행해 주세요.");
    }
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    const res = await chrome.tabs.sendMessage(tab.id, {
      type: "FILL",
      survey,
      opts: { requireChoices: $("requireChoices").checked },
    });
    if (!res || !res.ok) throw new Error((res && res.error) || "알 수 없는 오류로 멈췄습니다.");
    if (res.warnings && res.warnings.length) {
      setStatus(`입력 완료 ${res.done}/${res.total}문항, 확인 필요 ${res.warnings.length}건\n` + res.warnings.join("\n"), "error");
    } else {
      setStatus(`입력 완료! ${res.done}/${res.total}문항 — 폼 화면에서 내용을 확인해 주세요.`, "ok");
    }
  } catch (e) {
    setStatus(e.message, "error");
  } finally {
    runBtn.disabled = !survey;
  }
});
