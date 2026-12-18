// 待辦工作台：篩待辦、看單筆詳情、核對後才寫入。報名資料格式與其他分頁共用。
import { state, escapeHtml, formatMoney } from "./registration.js";
import { entryGroupKey, entryTimeBucket, groupEntriesByRace } from "./registration-render.js";
import { missingPersonFields, persistAndRender } from "./registration-data.js";
import { editEntry, editPerson, openNotifyForEntry, revealPersonRequiredFields, showStatus } from "./registration-actions.js";

export const WORKBENCH_LABELS = { all: "全部待辦", payment: "待核對繳費", registration: "待確認報名", missing: "待補資料" };

const view = { raceKey: "", filter: "all", selectedId: "", checked: new Set(), confirming: null, saving: false };
const $ = (id) => document.querySelector(`#workbench-${id}`);
const personOf = (entry) => state.people.find((person) => person.id === entry.personId) || null;
const personName = (entry) => personOf(entry)?.name || entry.personName || "未指派人員";
const hasAmount = (entry) => entry.paidAmount !== null && entry.paidAmount !== undefined
  && String(entry.paidAmount).trim() !== "" && Number.isFinite(Number(entry.paidAmount));
const amountLabel = (entry) => (hasAmount(entry) ? formatMoney(entry.paidAmount) : "金額未填");

function missingFields(entry) {
  const person = personOf(entry);
  return person ? missingPersonFields({ ...person, nationalId: person.nationalId || person.idSuffix }) : ["參加人員"];
}

export function workbenchTask(entry) {
  if (entry.isRegistered) return entry.isPaid ? "done" : "payment";
  return missingFields(entry).length ? "missing" : "registration";
}

function openTasks() {
  return state.entries
    .filter((entry) => entryTimeBucket(entry) === "active" && workbenchTask(entry) !== "done")
    .sort((a, b) => String(a.raceDate || "9999").localeCompare(String(b.raceDate || "9999")));
}

function raceTasks(tasks = openTasks()) {
  return view.raceKey ? tasks.filter((entry) => entryGroupKey(entry) === view.raceKey) : tasks;
}

function visibleTasks() {
  return raceTasks().filter((entry) => view.filter === "all" || workbenchTask(entry) === view.filter);
}

function fact(label, value) {
  return `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function detailMarkup(entry) {
  if (!entry) return '<h2>報名詳情</h2><p class="workbench-muted">從待辦名單選一位參加者。</p>';
  const task = workbenchTask(entry);
  const gaps = missingFields(entry);
  const action = {
    payment: '<button class="primary-action" type="button" data-workbench-confirm="payment">核對這筆繳費</button>',
    registration: '<button class="primary-action" type="button" data-workbench-confirm="registration">確認已完成報名</button>',
    missing: personOf(entry)
      ? '<button class="primary-action" type="button" data-workbench-person>補齊隊員資料</button>'
      : '<button class="primary-action" type="button" data-workbench-edit>指定參加人員</button>',
  }[task];
  const clue = [entry.paymentMethod, entry.transferLastFive && `末五碼 ${entry.transferLastFive}`, entry.orderCode && `訂單 ${entry.orderCode}`]
    .filter(Boolean).join("、");
  return `<h2 id="workbench-detail-title" tabindex="-1">${escapeHtml([personName(entry), entry.distance].filter(Boolean).join(" · "))}</h2>
    <p class="workbench-state">${WORKBENCH_LABELS[task]}</p>
    ${task === "missing" ? `<p class="workbench-note">尚缺：${escapeHtml(gaps.join("、"))}</p>` : ""}
    <dl class="workbench-facts">
      ${fact("賽事", entry.raceName || "未命名賽事")}
      ${fact("賽事日期", entry.raceDate || "未填")}
      ${fact("報名進度", entry.isRegistered ? "已報名" : "尚未確認報名")}
      ${fact("報名截止", entry.registrationDeadline || "未填")}
      ${fact("應繳", amountLabel(entry))}
      ${fact("付款線索", clue || "尚無紀錄")}
    </dl>
    ${entry.notes ? `<p class="workbench-note">備註：${escapeHtml(entry.notes)}</p>` : ""}
    <div class="workbench-actions">${action}
      <button class="secondary-action" type="button" data-workbench-edit>編輯報名</button>
      <button class="secondary-action" type="button" data-workbench-notify>通知</button>
      <button class="ghost-action workbench-back" type="button" data-workbench-back>回待辦名單</button>
    </div>`;
}

export function renderWorkbench() {
  if (!$("list")) return;
  if (state.loadState === "error") {
    $("list").innerHTML = "";
    $("detail").innerHTML = "";
    $("filters").innerHTML = "";
    $("empty").hidden = false;
    $("empty").textContent = `資料讀取失敗：${state.loadError}`;
    return;
  }
  const tasks = openTasks();
  const groups = groupEntriesByRace(tasks);
  if (!groups.some((group) => group.key === view.raceKey)) view.raceKey = "";
  $("race").innerHTML = `<option value="">全部賽事（${tasks.length}）</option>${groups.map((group) => (
    `<option value="${escapeHtml(group.key)}">${escapeHtml(`${group.raceName}（${group.entries.length}）`)}</option>`
  )).join("")}`;
  $("race").value = view.raceKey;

  const scoped = raceTasks(tasks);
  $("filters").innerHTML = Object.entries(WORKBENCH_LABELS).map(([key, label]) => {
    const count = key === "all" ? scoped.length : scoped.filter((entry) => workbenchTask(entry) === key).length;
    return `<button type="button" class="workbench-filter" data-workbench-filter="${key}" aria-pressed="${view.filter === key}"><span>${label}</span><strong>${count}</strong></button>`;
  }).join("");

  const visible = visibleTasks();
  view.checked = new Set([...view.checked].filter((id) => visible.some((entry) => entry.id === id && workbenchTask(entry) === "payment")));
  if (!visible.some((entry) => entry.id === view.selectedId)) view.selectedId = visible[0]?.id || "";
  $("list").innerHTML = visible.map((entry) => {
    const task = workbenchTask(entry);
    const selected = entry.id === view.selectedId;
    const id = escapeHtml(entry.id);
    const meta = [view.raceKey ? "" : entry.raceName, entry.distance, amountLabel(entry)].filter(Boolean).join(" · ");
    return `<li class="workbench-person${selected ? " is-selected" : ""}">
      ${task === "payment"
    ? `<label class="workbench-check"><input type="checkbox" data-workbench-check="${id}" aria-label="勾選 ${escapeHtml(personName(entry))}"${view.checked.has(entry.id) ? " checked" : ""}></label>`
    : '<span class="workbench-check" aria-hidden="true"></span>'}
      <button type="button" class="workbench-open" data-workbench-open="${id}" aria-pressed="${selected}">
        <span><strong>${escapeHtml(personName(entry))}</strong><small>${escapeHtml(meta)}</small></span>
        <span>${WORKBENCH_LABELS[task]}</span>
      </button>
    </li>`;
  }).join("");
  $("empty").hidden = visible.length > 0;
  $("empty").textContent = tasks.length
    ? "目前沒有這類待辦。"
    : "目前沒有待辦。要新增報名，可從「帶入賽事」選一場開始。";
  $("batch").hidden = !scoped.some((entry) => workbenchTask(entry) === "payment");
  $("batch").disabled = view.checked.size === 0;
  $("batch").textContent = view.checked.size ? `核對已選繳費（${view.checked.size} 筆）` : "核對已選繳費";
  $("detail").hidden = visible.length === 0;
  $("detail").innerHTML = detailMarkup(visible.find((entry) => entry.id === view.selectedId));
}

function openConfirm(kind, ids) {
  const entries = state.entries.filter((entry) => ids.includes(entry.id) && workbenchTask(entry) === kind);
  if (!entries.length) return;
  const paying = kind === "payment";
  const missing = entries.filter((entry) => !hasAmount(entry)).length;
  const total = entries.reduce((sum, entry) => sum + (hasAmount(entry) ? Number(entry.paidAmount) : 0), 0);
  view.confirming = { kind, ids: entries.map((entry) => entry.id) };
  $("confirm-title").textContent = paying ? "確認已收到繳費" : "確認已完成報名";
  $("confirm-total").textContent = paying
    ? `${entries.length} 筆將標為已繳費，合計 ${formatMoney(total)}。${missing ? `其中 ${missing} 筆金額未填，沒有計入合計。` : ""}`
    : `${entries.length} 筆將標為已報名，接著會列入待核對繳費。`;
  $("confirm-people").innerHTML = entries.map((entry) => (
    `<li>${escapeHtml([personName(entry), entry.raceName, entry.distance, amountLabel(entry)].filter(Boolean).join(" · "))}</li>`
  )).join("");
  $("confirm").returnValue = "";
  $("confirm").showModal();
}

async function applyConfirm() {
  const pending = view.confirming;
  view.confirming = null;
  if (!pending || view.saving || $("confirm").returnValue !== "approve") return;
  const previous = state.entries;
  const ids = new Set(pending.ids);
  const change = pending.kind === "payment" ? { isPaid: true } : { isRegistered: true };
  view.saving = true;
  state.entries = previous.map((entry) => (
    ids.has(entry.id) && workbenchTask(entry) === pending.kind ? { ...entry, ...change } : entry
  ));
  try {
    await persistAndRender(pending.kind === "payment" ? `已確認 ${ids.size} 筆繳費` : `已確認 ${ids.size} 筆報名`);
  } catch (error) {
    // 寫入失敗時畫面不能停在「已繳費」，否則使用者會以為帳已經對完。
    state.entries = previous;
    renderWorkbench();
    showStatus(`沒有儲存：${error.message}`, "error");
  } finally {
    view.saving = false;
  }
  $("list-title").focus();
}

export function wireWorkbench() {
  const root = document.querySelector("#registration-workbench");
  if (!root) return;
  $("race").addEventListener("change", () => {
    view.raceKey = $("race").value;
    view.filter = "all";
    view.checked.clear();
    renderWorkbench();
  });
  root.addEventListener("change", (event) => {
    const id = event.target.closest("[data-workbench-check]")?.dataset.workbenchCheck;
    if (!id) return;
    if (event.target.checked) view.checked.add(id);
    else view.checked.delete(id);
    renderWorkbench();
    root.querySelector(`[data-workbench-check="${CSS.escape(id)}"]`)?.focus();
  });
  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    const selected = state.entries.find((entry) => entry.id === view.selectedId);
    if (button.dataset.workbenchFilter) {
      view.filter = button.dataset.workbenchFilter;
      view.checked.clear();
      renderWorkbench();
      root.querySelector('.workbench-filter[aria-pressed="true"]')?.focus();
    } else if (button.dataset.workbenchOpen) {
      view.selectedId = button.dataset.workbenchOpen;
      renderWorkbench();
      $("detail-title")?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 760px)").matches) $("detail").scrollIntoView({ block: "start", behavior: "instant" });
    } else if (button === $("batch")) {
      openConfirm("payment", [...view.checked]);
    } else if (!selected) {
      return;
    } else if (button.dataset.workbenchConfirm) {
      openConfirm(button.dataset.workbenchConfirm, [selected.id]);
    } else if ("workbenchPerson" in button.dataset) {
      state.pendingWorkbenchReturn = true;
      editPerson(selected.personId);
      revealPersonRequiredFields({ focus: true });
    } else if ("workbenchEdit" in button.dataset) {
      editEntry(selected.id);
    } else if ("workbenchNotify" in button.dataset) {
      openNotifyForEntry(selected.id);
    } else if ("workbenchBack" in button.dataset) {
      $("list-title").focus({ preventScroll: true });
      $("list-title").scrollIntoView({ block: "center", behavior: "instant" });
    }
  });
  $("confirm").addEventListener("close", applyConfirm);
}
