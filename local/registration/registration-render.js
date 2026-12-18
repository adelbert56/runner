import {
  state,
  els,
  todayString,
  clampNumber,
  escapeHtml,
  PEOPLE_PAGE_SIZE,
  NOTIFY_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  ENTRY_GROUP_PAGE_SIZE,
  normalizeDistanceValue,
  normalizeArray,
  normalizeMatchValue,
  formatMoney,
} from "./registration.js";
import {
  maskedPhone,
  notifyRaceKey,
  notifyRaceLabel,
  notifyRangeLabel,
  notifyCardMessage,
  personLabel,
  raceId,
  compactRaceOptionLabel,
  raceCounty,
  formatRaceLocation,
  raceDateTag,
  dedupeRaceDistances,
  raceName,
  avatarColor,
} from "./registration-copy.js";
import { saveNotifyPreferences, savePageSizePreferences } from "./registration-data.js";
import {
  syncEntryPersonSelectFromBatch,
  selectedRaceFromDropdown,
  editPerson,
  deletePerson,
  showStatus,
  setWorkspaceView,
  editEntry,
  duplicateEntryToForm,
  deleteEntry,
} from "./registration-actions.js";

import { paymentAmountPresentation } from "./registration-core.js";
import { personArtProfile } from "./registration-illustrations.js";
import { renderWorkbench } from "./registration-workbench.js";

export function entryTimeBucket(entry) {
  const raceDate = String(entry.raceDate || "").slice(0, 10);
  if (raceDate && raceDate < todayString()) {
    return "history";
  }
  return "active";
}

export function paginateItems(items, page, pageSize) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = clampNumber(Number(page) || 1, 1, totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page: safePage,
    total,
    totalPages,
    start: total ? start + 1 : 0,
    end: Math.min(start + pageSize, total),
  };
}

export function paginationPageNumbers(page, totalPages) {
  const pages = new Set([1, totalPages, page, page - 1, page + 1]);
  return [...pages]
    .filter((n) => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b)
    .reduce((list, n) => {
      const prev = list[list.length - 1];
      if (prev !== undefined && n - prev > 1) {
        list.push("…");
      }
      list.push(n);
      return list;
    }, []);
}

export function renderPagination(target, kind, pagination) {
  if (!target) {
    return;
  }
  if (pagination.total <= 0) {
    target.innerHTML = "";
    return;
  }
  const numberButtons = paginationPageNumbers(pagination.page, pagination.totalPages)
    .map((n) => (n === "…"
      ? `<span class="page-ellipsis">…</span>`
      : `<button type="button" class="page-number${n === pagination.page ? " is-current" : ""}" data-page-kind="${escapeHtml(kind)}" data-page-set="${n}"${n === pagination.page ? ' aria-current="page"' : ""}>${n}</button>`))
    .join("");
  const unit = { people: "人", entries: "場", notify: "人" }[kind];
  const pageSize = { people: state.peoplePageSize, entries: state.entriesPageSize, notify: state.notifyPageSize }[kind];
  const pageSizeControl = `<label class="pagination-page-size">每頁顯示<select data-${kind}-page-size aria-label="每頁顯示數量">${PAGE_SIZE_OPTIONS[kind].map((size) => (
    `<option value="${size}"${size === pageSize ? " selected" : ""}>${size === "all" ? "全部" : `${size} ${unit}`}</option>`
  )).join("")}</select></label>`;
  target.innerHTML = `
    <span class="pagination-status">顯示 ${escapeHtml(pagination.start)}–${escapeHtml(pagination.end)}，共 ${escapeHtml(pagination.total)} ${unit}</span>
    <span class="pagination-controls">${pageSizeControl}
      <button type="button" class="page-button page-button-icon" data-page-kind="${escapeHtml(kind)}" data-page-set="1" aria-label="第一頁" ${pagination.page <= 1 ? "disabled" : ""}>«</button>
      <button type="button" class="page-button page-button-icon" data-page-kind="${escapeHtml(kind)}" data-page-direction="-1" aria-label="上一頁" ${pagination.page <= 1 ? "disabled" : ""}>‹</button>
      ${numberButtons}
      <button type="button" class="page-button page-button-icon" data-page-kind="${escapeHtml(kind)}" data-page-direction="1" aria-label="下一頁" ${pagination.page >= pagination.totalPages ? "disabled" : ""}>›</button>
      <button type="button" class="page-button page-button-icon" data-page-kind="${escapeHtml(kind)}" data-page-set="${escapeHtml(pagination.totalPages)}" aria-label="最後一頁" ${pagination.page >= pagination.totalPages ? "disabled" : ""}>»</button>
    </span>
  `;
}

export function personSearchText(person) {
  return [
    person.name,
    person.phone,
    maskedPhone(person.phone),
    String(person.nationalId || "").slice(-4),
    person.defaultShirtSize,
  ].join(" ").toLowerCase();
}

export function entrySearchText(entry) {
  return [
    entry.raceName,
    entry.personName,
    entry.distance,
    entry.county,
    entry.location,
    entry.status,
  ].join(" ").toLowerCase();
}

export function entryYear(entry) {
  return String(entry.raceDate || "").slice(0, 4) || "未定年";
}

export function personStats(personId) {
  const entries = state.entries.filter((entry) => entry.personId === personId);
  const activeEntries = entries.filter((entry) => entryTimeBucket(entry) === "active");
  const historyEntries = entries.filter((entry) => entryTimeBucket(entry) === "history");
  return {
    active: activeEntries.length,
    history: historyEntries.length,
    pending: activeEntries.filter((entry) => !entry.isRegistered || !entry.isPaid).length,
  };
}

export function selectedNotifyRaceKeys() {
  return state.notifySelectedRaceKeys;
}

export function selectedNotifyPersonIds() {
  return state.notifySelectedPersonIds;
}

export function notifySearchText(entry, person) {
  return [
    entry.raceName,
    entry.personName,
    person?.name,
    entry.distance,
    entry.county,
    entry.location,
    entry.status,
    entry.notes,
    entry.shirtSize || person?.defaultShirtSize,
  ].join(" ").toLowerCase();
}

export function notifyEntryMatchesProgress(entry) {
  if (state.notifyProgress === "pending") {
    return !entry.isRegistered || !entry.isPaid;
  }
  if (state.notifyProgress === "unpaid") {
    return entry.isRegistered && !entry.isPaid;
  }
  if (state.notifyProgress === "registered") {
    return entry.isRegistered;
  }
  if (state.notifyProgress === "unregistered") {
    return !entry.isRegistered;
  }
  if (state.notifyProgress === "complete") {
    return entry.isRegistered && entry.isPaid;
  }
  return true;
}

export function filteredNotifyEntries() {
  const peopleById = new Map(state.people.map((person) => [person.id, person]));
  return state.entries.filter((entry) => {
    if (state.notifyScope !== "all" && entryTimeBucket(entry) !== state.notifyScope) {
      return false;
    }
    if (selectedNotifyPersonIds().size && !selectedNotifyPersonIds().has(entry.personId)) {
      return false;
    }
    if (selectedNotifyRaceKeys().size && !selectedNotifyRaceKeys().has(notifyRaceKey(entry))) {
      return false;
    }
    if (!notifyEntryMatchesProgress(entry)) {
      return false;
    }
    if (state.notifyQuery && !notifySearchText(entry, peopleById.get(entry.personId)).includes(state.notifyQuery)) {
      return false;
    }
    return true;
  });
}

export function buildNotifyGroups(entries) {
  const peopleById = new Map(state.people.map((person) => [person.id, person]));
  const groups = [];
  const groupMap = new Map();
  entries.forEach((entry) => {
    const key = entry.personId || entry.personName || "unknown";
    if (!groupMap.has(key)) {
      const person = peopleById.get(entry.personId) || {};
      const group = {
        key,
        personId: entry.personId || "",
        name: entry.personName || person.name || "未指定",
        phone: person.phone || "",
        defaultShirtSize: person.defaultShirtSize || "",
        artProfile: personArtProfile(person, todayString()),
        entries: [],
        totalAmount: 0,
        unpaidAmount: 0,
        registeredCount: 0,
        pendingCount: 0,
      };
      groupMap.set(key, group);
      groups.push(group);
    }
    const group = groupMap.get(key);
    group.entries.push(entry);
    group.totalAmount += Number(entry.paidAmount || 0);
    if (entry.isRegistered) {
      group.registeredCount += 1;
    }
    if (!entry.isRegistered || !entry.isPaid) {
      group.pendingCount += 1;
    }
    if (entry.isRegistered && !entry.isPaid) {
      group.unpaidAmount += Number(entry.paidAmount || 0);
    }
  });
  return groups
    .map((group) => ({
      ...group,
      raceCount: new Set(group.entries.map((entry) => notifyRaceKey(entry))).size,
      entries: group.entries.slice().sort((a, b) => `${a.raceDate}|${a.raceName}|${a.distance}`.localeCompare(`${b.raceDate}|${b.raceName}|${b.distance}`, "zh-Hant")),
    }))
    .sort((a, b) => {
      if (b.unpaidAmount !== a.unpaidAmount) return b.unpaidAmount - a.unpaidAmount;
      if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount;
      return a.name.localeCompare(b.name, "zh-Hant");
    });
}

export function renderNotifyPickerLists() {
  const picked = state.notifySelectedRaceKeys.size + state.notifySelectedPersonIds.size;
  els.notifyMoreCount.textContent = picked ? `（已選 ${picked}）` : "";
  const raceEntries = state.entries
    .filter((entry) => state.notifyScope === "all" || entryTimeBucket(entry) === state.notifyScope || state.notifySelectedRaceKeys.has(notifyRaceKey(entry)))
    .sort((a, b) => `${a.raceDate}|${a.raceName}`.localeCompare(`${b.raceDate}|${b.raceName}`, "zh-Hant"))
    .reduce((items, entry) => {
      const key = notifyRaceKey(entry);
      if (!items.some((item) => item.key === key)) {
        items.push({ key, label: notifyRaceLabel(entry) });
      }
      return items;
    }, []);
  els.notifyRaceList.innerHTML = raceEntries.length
    ? raceEntries.map((race) => `
      <label class="notify-chip-toggle${state.notifySelectedRaceKeys.has(race.key) ? " active" : ""}">
        <input type="checkbox" value="${escapeHtml(race.key)}" ${state.notifySelectedRaceKeys.has(race.key) ? "checked" : ""}>
        <span>${escapeHtml(race.label)}</span>
      </label>
    `).join("")
    : '<div class="empty-state">尚無賽事資料</div>';
  els.notifyRaceList.querySelectorAll('input[type="checkbox"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) state.notifySelectedRaceKeys.add(input.value);
      else state.notifySelectedRaceKeys.delete(input.value);
      renderNotifyPickerLists();
      renderNotifyWorkspace();
    });
  });

  els.notifyPeopleList.innerHTML = state.people.length
    ? state.people.map((person) => `
      <label class="notify-chip-toggle${state.notifySelectedPersonIds.has(person.id) ? " active" : ""}">
        <input type="checkbox" value="${escapeHtml(person.id)}" ${state.notifySelectedPersonIds.has(person.id) ? "checked" : ""}>
        <span>${escapeHtml(person.name)}</span>
      </label>
    `).join("")
    : '<div class="empty-state">尚未建立人員</div>';
  els.notifyPeopleList.querySelectorAll('input[type="checkbox"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) state.notifySelectedPersonIds.add(input.value);
      else state.notifySelectedPersonIds.delete(input.value);
      renderNotifyPickerLists();
      renderNotifyWorkspace();
    });
  });
}

export function renderNotifyPresetOptions() {
  if (!els.notifyPresetSelect) {
    return;
  }
  const currentValue = els.notifyPresetSelect.value;
  const options = ['<option value="">套用常用篩選…</option>']
    .concat(state.notifyPresets.map((preset) => (
      `<option value="${escapeHtml(preset.id)}">${escapeHtml(preset.name)}</option>`
    )));
  els.notifyPresetSelect.innerHTML = options.join("");
  if (state.notifyPresets.some((preset) => preset.id === currentValue)) {
    els.notifyPresetSelect.value = currentValue;
  }
}

function notifyRowStatus(group) {
  if (group.unpaidAmount) return `待收 ${formatMoney(group.unpaidAmount)}`;
  return group.pendingCount ? `待處理 ${group.pendingCount} 筆` : "已完成";
}

let notifyFilterSignature = "";

export function renderNotifyWorkspace() {
  const showEmpty = (message) => {
    els.notifyResults.innerHTML = "";
    els.notifySummary.textContent = "";
    els.notifyEmpty.hidden = false;
    els.notifyEmpty.textContent = message;
    els.notifyDetail.hidden = true;
    els.notifyPagination.innerHTML = "";
    els.notifyCopyBatch.disabled = true;
    els.notifyOpenPreview.disabled = true;
    return [];
  };
  if (state.loadState === "loading") return showEmpty("正在讀取報名與賽事資料…");
  if (state.loadState === "error") return showEmpty(`資料讀取失敗：${state.loadError || "請重新整理後再試一次。"}`);
  const groups = buildNotifyGroups(filteredNotifyEntries());
  saveNotifyPreferences();
  if (!groups.length) {
    return showEmpty(state.entries.length ? "目前沒有符合條件的通知對象。要看已結束的賽事，可把範圍改成「歷史紀錄」。" : "尚未建立報名紀錄");
  }
  const pendingPeople = groups.filter((group) => group.pendingCount).length;
  const unpaidAmount = groups.reduce((sum, group) => sum + group.unpaidAmount, 0);
  els.notifySummary.textContent = [`${groups.length} 人`, pendingPeople ? `${pendingPeople} 人待處理` : "全部完成", unpaidAmount ? `待收 ${formatMoney(unpaidAmount)}` : ""].filter(Boolean).join(" · ");
  els.notifyEmpty.hidden = true;
  els.notifyCopyBatch.disabled = false;
  els.notifyOpenPreview.disabled = false;

  // 換條件就回第一頁；「複製全部」與「全部開分頁」仍涵蓋所有頁。
  const signature = JSON.stringify([state.notifyScope, state.notifyProgress, state.notifyQuery, [...state.notifySelectedRaceKeys], [...state.notifySelectedPersonIds]]);
  if (signature !== notifyFilterSignature) state.notifyPage = 1;
  notifyFilterSignature = signature;
  const pageSize = state.notifyPageSize === "all" ? groups.length : state.notifyPageSize;
  const pagination = paginateItems(groups, state.notifyPage, pageSize);
  state.notifyPage = pagination.page;
  const selected = pagination.items.find((group) => group.key === state.notifySelectedKey) || pagination.items[0];
  state.notifySelectedKey = selected.key;
  els.notifyResults.innerHTML = pagination.items.map((group) => `<li class="workbench-person is-plain${group === selected ? " is-selected" : ""}">
    <button type="button" class="workbench-open" data-notify-open="${escapeHtml(group.key)}" aria-pressed="${group === selected}">
      <span><strong>${escapeHtml(group.name)}</strong><small>${escapeHtml(`${group.entries.length} 場 · ${notifyRangeLabel(group)}`)}</small></span>
      <span class="${group.pendingCount ? "is-open" : ""}">${escapeHtml(notifyRowStatus(group))}</span>
    </button>
  </li>`).join("");
  renderPagination(els.notifyPagination, "notify", pagination);
  els.notifyPagination.querySelector("[data-notify-page-size]").addEventListener("change", (event) => {
    state.notifyPageSize = event.target.value === "all" ? "all" : Number(event.target.value) || NOTIFY_PAGE_SIZE;
    state.notifyPage = 1;
    savePageSizePreferences();
    renderNotifyWorkspace();
    els.notifyPagination.querySelector("[data-notify-page-size]").focus();
  });
  els.notifyDetail.hidden = false;
  els.notifyDetail.innerHTML = `
    <div class="workbench-list-head">
      <h2 id="notify-detail-title" tabindex="-1">給${escapeHtml(selected.name)}的通知</h2>
      <div class="notify-batch-actions">
        <button class="secondary-action" type="button" data-open-notify-person="${escapeHtml(selected.key)}">開分頁</button>
        <button class="primary-action" type="button" data-copy-notify-person="${escapeHtml(selected.key)}">複製通知</button>
      </div>
    </div>
    <pre class="notify-message">${escapeHtml(notifyCardMessage(selected))}</pre>
    <button class="secondary-action workbench-back" type="button" data-notify-back>回通知對象</button>`;
  return groups;
}

export function renderTabCounts() {
  document.querySelector("#tab-count-people").textContent = String(state.people.length);
  document.querySelector("#tab-count-entries").textContent = String(state.entries.length);
}

export function renderPeopleOptions() {
  const options = ['<option value="">請先選擇人員</option>']
    .concat(state.people.map((person) => (
      `<option value="${escapeHtml(person.id)}">${escapeHtml(personLabel(person))}</option>`
    )));
  const selectedPersonId = els.entryPersonId.value;
  els.entryPersonId.innerHTML = options.join("");
  els.entryPersonId.value = state.people.some((person) => person.id === selectedPersonId) ? selectedPersonId : "";
  const filterOptions = ['<option value="">全部人員</option>']
    .concat(state.people.map((person) => (
      `<option value="${escapeHtml(person.id)}">${escapeHtml(person.name)}</option>`
    )));
  els.entriesFilterPerson.innerHTML = filterOptions.join("");
  els.entriesFilterPerson.value = state.entryFilterPersonId;
  const yearOptions = ['<option value="all">全部年份</option>']
    .concat([...new Set(state.entries.map((entry) => entryYear(entry)).filter(Boolean))].sort((a, b) => b.localeCompare(a)).map((year) => (
      `<option value="${escapeHtml(year)}">${escapeHtml(year)}</option>`
    )));
  els.entriesFilterYear.innerHTML = yearOptions.join("");
  els.entriesFilterYear.value = state.entryHistoryYear;
}

export function renderEntryPersonBatch() {
  if (!state.people.length) {
    els.entryPersonBatch.innerHTML = '<div class="empty-state">請先建立人員</div>';
    return;
  }
  const editing = Boolean(els.entryId.value);
  els.entryPersonBatch.innerHTML = state.people.map((person) => {
    const active = state.entryBatchPersonIds.has(person.id);
    const disabled = editing && !active;
    return `
      <label class="batch-check${active ? " active" : ""}">
        <input type="checkbox" value="${escapeHtml(person.id)}" ${active ? "checked" : ""} ${disabled ? "disabled" : ""}>
        <span>${escapeHtml(person.name)}</span>
      </label>
    `;
  }).join("");
  els.entryPersonBatch.querySelectorAll('input[type="checkbox"]').forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) {
        state.entryBatchPersonIds.add(input.value);
      } else {
        state.entryBatchPersonIds.delete(input.value);
      }
      syncEntryPersonSelectFromBatch();
      renderEntryPersonBatch();
    });
  });
}

export function renderRacePicker() {
  const previousValue = els.raceSelect.value;
  els.raceSelect.innerHTML = `<option value="">${state.filteredRaces.length ? "請選擇賽事" : "沒有符合的未開賽賽事"}</option>${state.filteredRaces.map((race) => (
    `<option value="${escapeHtml(raceId(race))}">${escapeHtml(compactRaceOptionLabel(race))}</option>`
  )).join("")}`;
  els.raceSelect.value = state.filteredRaces.some((race) => String(raceId(race)) === previousValue) ? previousValue : "";
  renderRaceSelectHints(selectedRaceFromDropdown());
}

export function renderRaceSelectHints(race) {
  if (!els.raceSelectHints) return;
  if (!race) {
    els.raceSelectHints.innerHTML = "";
    return;
  }
  const location = raceCounty(race) || formatRaceLocation(race);
  const hints = [raceDateTag(race), dedupeRaceDistances(race), location].filter(Boolean);
  els.raceSelectHints.innerHTML = hints.map((hint) => `<span>${escapeHtml(hint)}</span>`).join("");
}

export function distanceOptions(values, selectedValue = "", emptyLabel = "請選擇組別") {
  const normalizedSelected = normalizeDistanceValue(selectedValue);
  const items = normalizeArray(values).map((value) => normalizeDistanceValue(value)).filter(Boolean);
  if (normalizedSelected && !items.includes(normalizedSelected)) {
    items.push(normalizedSelected);
  }
  const firstOption = `<option value="">${escapeHtml(emptyLabel)}</option>`;
  return firstOption + items.map((value) => (
    `<option value="${escapeHtml(value)}" ${value === normalizedSelected ? "selected" : ""}>${escapeHtml(value)}</option>`
  )).join("");
}

export function setEntryDistanceOptions(race, selectedValue = "") {
  const distances = race ? normalizeArray(race.distances) : [];
  const hasRaceOptions = distances.some((value) => normalizeDistanceValue(value));
  const normalizedSelected = normalizeDistanceValue(selectedValue);
  els.entryDistance.innerHTML = distanceOptions(
    distances,
    selectedValue,
    hasRaceOptions ? "請選擇組別" : normalizedSelected ? "無組別資料" : "請先帶入賽事"
  );
  els.entryDistance.disabled = !hasRaceOptions && !normalizedSelected;
}

export function personBasicDataRows(person) {
  return [
    ["姓名", person.name],
    ["性別", person.gender],
    ["衣服尺寸", person.defaultShirtSize],
    ["手機", person.phone],
    ["身分證號碼", person.nationalId],
    ["出生年月日", person.birthday],
    ["緊急聯絡人", person.emergencyName],
    ["關係", person.emergencyRelationship],
    ["緊急聯絡人手機", person.emergencyPhone],
  ];
}

export function personBasicDataText(person) {
  return personBasicDataRows(person)
    .map(([label, value]) => `${label}：${String(value || "").trim() || "未填"}`)
    .join("\n");
}

export function renderPersonBasicDetails(person) {
  const details = personBasicDataRows(person).map(([label, value]) => `
    <div class="person-basic-detail-item">
      <dt>${escapeHtml(label)}</dt>
      <dd>${escapeHtml(String(value || "").trim() || "未填")}</dd>
    </div>
  `).join("");
  return `
    <section class="person-basic-details" aria-label="${escapeHtml(person.name)} 的基本資料">
      <div class="person-basic-details-head">
        <div>
          <strong>基本資料</strong>
          <span>完整資料僅在本機報名管理中顯示</span>
        </div>
        <button class="secondary-action person-basic-copy" type="button" data-copy-person-details="${escapeHtml(person.id)}">複製基本資料</button>
      </div>
      <dl class="person-basic-details-grid">${details}</dl>
    </section>
  `;
}

export function renderEntryPersonDetails(person) {
  const details = personBasicDataRows(person).map(([label, value]) => `
    <div class="entry-person-detail-item">
      <dt>${escapeHtml(label)}</dt>
      <dd>${escapeHtml(String(value || "").trim() || "未填")}</dd>
    </div>
  `).join("");
  return `
    <section class="entry-person-details" aria-label="${escapeHtml(person.name)} 的基本資料">
      <div class="entry-person-details-head">
        <div>
          <strong>${escapeHtml(person.name)} 的基本資料</strong>
          <span>與人員名單即時連動，完整資料只在本機顯示</span>
        </div>
        <button class="secondary-action entry-person-details-copy" type="button" data-copy-person-details="${escapeHtml(person.id)}">複製基本資料</button>
      </div>
      <dl class="entry-person-details-grid">${details}</dl>
    </section>
  `;
}

export function updatePeopleBulkToolbar() {
  if (!els.peopleBulkToolbar) {
    return;
  }
  const count = state.selectedPersonIds.size;
  els.peopleBulkToolbar.hidden = count === 0;
  const countEl = els.peopleBulkToolbar.querySelector(".bulk-toolbar-count");
  if (countEl) {
    countEl.textContent = `已選 ${count} 筆`;
  }
}

export function isPeopleFilterActive() {
  return state.peopleFilters.gender !== "all"
    || state.peopleFilters.size !== "all"
    || state.peopleFilters.pending !== "all";
}

export function renderPeopleList() {
  if (els.peopleFilterReset) {
    els.peopleFilterReset.hidden = !isPeopleFilterActive();
  }
  state.selectedPersonIds.forEach((id) => {
    if (!state.people.some((person) => person.id === id)) {
      state.selectedPersonIds.delete(id);
    }
  });
  const filteredPeople = state.people.filter((person) => {
    const stats = personStats(person.id);
    return (!state.peopleQuery || personSearchText(person).includes(state.peopleQuery))
      && (state.peopleFilters.gender === "all" || person.gender === state.peopleFilters.gender)
      && (state.peopleFilters.size === "all" || person.defaultShirtSize === state.peopleFilters.size)
      && (state.peopleFilters.pending === "all"
        || (state.peopleFilters.pending === "pending" && stats.pending > 0)
        || (state.peopleFilters.pending === "completed" && stats.pending === 0));
  });
  const sortedPeople = [...filteredPeople].sort((left, right) => {
    const byName = () => String(left.name || "").localeCompare(String(right.name || ""), "zh-Hant");
    if (state.peopleSort === "name") return byName();
    if (state.peopleSort === "name-desc") return byName() * -1;
    if (state.peopleSort === "active-desc") return personStats(right.id).active - personStats(left.id).active || byName();
    if (state.peopleSort === "active-asc") return personStats(left.id).active - personStats(right.id).active || byName();
    if (state.peopleSort === "pending-desc") return personStats(right.id).pending - personStats(left.id).pending || byName();
    if (state.peopleSort === "pending-asc") return personStats(left.id).pending - personStats(right.id).pending || byName();
    return 0;
  });
  if (!sortedPeople.length) {
    els.peopleList.innerHTML = `<div class="empty-state">${state.people.length ? "查無符合的人員" : "尚未建立人員"}</div>`;
    renderPagination(els.peoplePagination, "people", { total: 0 });
    updatePeopleBulkToolbar();
    return;
  }

  const peoplePageSize = state.peoplePageSize === "all"
    ? Math.max(1, sortedPeople.length)
    : Number(state.peoplePageSize) || PEOPLE_PAGE_SIZE;
  if (state.focusPersonId) {
    const focusIndex = sortedPeople.findIndex((person) => person.id === state.focusPersonId);
    if (focusIndex >= 0) {
      state.peoplePage = Math.floor(focusIndex / peoplePageSize) + 1;
    }
  }
  const pagination = paginateItems(sortedPeople, state.peoplePage, peoplePageSize);
  state.peoplePage = pagination.page;

  const pageIds = pagination.items.map((person) => person.id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => state.selectedPersonIds.has(id));

  const sortHeaderCell = (label, ascValue, descValue) => {
    const direction = state.peopleSort === ascValue ? "asc" : state.peopleSort === descValue ? "desc" : "";
    const sortHint = direction === "asc" ? "目前升冪，點擊改為降冪" : direction === "desc" ? "目前降冪，點擊取消排序" : "點擊排序";
    return `<button type="button" class="person-sort-button${direction ? ` is-${direction}` : ""}" data-people-sort-asc="${escapeHtml(ascValue)}" data-people-sort-desc="${escapeHtml(descValue)}" aria-label="${escapeHtml(`${label}：${sortHint}`)}" title="${escapeHtml(sortHint)}">
        <span>${escapeHtml(label)}</span>
        <svg class="person-sort-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path class="sort-up-path" d="M4.8 6.4 8 3.2l3.2 3.2" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/>
          <path class="sort-down-path" d="M4.8 9.6 8 12.8l3.2-3.2" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"/>
        </svg>
      </button>`;
  };
  els.peopleList.innerHTML = `<div class="person-row person-row-head">
      <span class="person-row-check"><input type="checkbox" id="people-select-all-page" aria-label="全選本頁隊員"${allPageSelected ? " checked" : ""}></span>
      ${sortHeaderCell("隊員資訊", "name", "name-desc")}
      ${sortHeaderCell("目前賽事", "active-asc", "active-desc")}
      ${sortHeaderCell("待處理", "pending-asc", "pending-desc")}
      <span>聯絡資訊</span><span class="person-head-actions">操作</span>
    </div>${pagination.items.map((person) => {
    const stats = personStats(person.id);
    const isShowingDetails = state.personDetailsId === person.id;
    return `
    <article class="person-card person-row${state.focusPersonId === person.id ? " is-focused" : ""}${state.selectedPersonIds.has(person.id) ? " is-selected" : ""}" id="person-card-${escapeHtml(person.id)}">
      <div class="person-row-check">
        <input type="checkbox" class="person-select" value="${escapeHtml(person.id)}" aria-label="選取 ${escapeHtml(person.name)}"${state.selectedPersonIds.has(person.id) ? " checked" : ""}>
      </div>
      <div class="person-row-identity">
        <span class="person-avatar" aria-hidden="true" style="background:${avatarColor(person.name)}">${escapeHtml((person.name || "?").trim().slice(0, 1))}</span>
        <div class="person-identity-text">
          <strong>${escapeHtml(person.name)}</strong>
          <span>${escapeHtml([person.gender, person.defaultShirtSize].filter(Boolean).join(" · ") || "資料待補")}</span>
        </div>
      </div>
      <div class="person-row-stat"><strong>${escapeHtml(stats.active)}</strong><small>場賽事</small></div>
      <div class="person-row-stat person-row-pending${stats.pending ? " has-pending" : " is-clear"}"><strong>${escapeHtml(stats.pending)}</strong><small>${stats.pending ? "筆待處理" : "已全部完成"}</small></div>
      <div class="person-row-contact">
        <span class="person-contact-line"><span class="contact-label">手機</span><span class="contact-value">${escapeHtml(person.phone ? maskedPhone(person.phone) : "未填")}</span></span>
        <span class="person-contact-line"><span class="contact-label">身分證</span><span class="contact-value">${escapeHtml(person.nationalId ? String(person.nationalId).slice(-4).padStart(String(person.nationalId).length, "*") : "未填")}</span></span>
      </div>
      <div class="card-actions person-row-actions">
        <button class="mini-action person-row-icon-action${isShowingDetails ? " is-active" : ""}" type="button" data-show-person-details="${escapeHtml(person.id)}" aria-label="${isShowingDetails ? "收合" : "查看"} ${escapeHtml(person.name)} 的基本資料" title="${isShowingDetails ? "收合基本資料" : "查看基本資料"}"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M2.5 10s2.7-4.5 7.5-4.5S17.5 10 17.5 10s-2.7 4.5-7.5 4.5S2.5 10 2.5 10Z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="10" cy="10" r="2.1" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
        <button class="mini-action person-row-icon-action" type="button" data-edit-person="${escapeHtml(person.id)}" aria-label="編輯 ${escapeHtml(person.name)}" title="編輯"><svg aria-hidden="true" viewBox="0 0 20 20"><path d="m4 14.8.8-3.3L12.7 3.6a1.7 1.7 0 0 1 2.4 2.4l-7.9 7.9-3.2.9Z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"/><path d="m11.5 4.8 3.7 3.7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>
        <details class="person-more-actions"><summary aria-label="更多操作" title="更多操作"><svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="4.5" cy="10" r="1.6" fill="currentColor"/><circle cx="10" cy="10" r="1.6" fill="currentColor"/><circle cx="15.5" cy="10" r="1.6" fill="currentColor"/></svg></summary><div class="person-more-menu"><button class="mini-action" type="button" data-view-person="${escapeHtml(person.id)}" data-view-scope="history">歷史紀錄</button><button class="mini-action danger-action" type="button" data-delete-person="${escapeHtml(person.id)}">刪除人員</button></div></details>
      </div>
      ${isShowingDetails ? renderPersonBasicDetails(person) : ""}
    </article>
  `;
  }).join("")}`;

  els.peopleList.querySelectorAll("[data-people-sort-asc]").forEach((button) => {
    button.addEventListener("click", () => {
      const { peopleSortAsc, peopleSortDesc } = button.dataset;
      state.peopleSort = state.peopleSort === peopleSortAsc
        ? peopleSortDesc
        : state.peopleSort === peopleSortDesc ? "" : peopleSortAsc;
      state.peoplePage = 1;
      renderPeopleList();
    });
  });
  els.peopleList.querySelectorAll(".person-select").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        state.selectedPersonIds.add(checkbox.value);
      } else {
        state.selectedPersonIds.delete(checkbox.value);
      }
      checkbox.closest(".person-row")?.classList.toggle("is-selected", checkbox.checked);
      updatePeopleBulkToolbar();
    });
  });
  const selectAll = els.peopleList.querySelector("#people-select-all-page");
  if (selectAll) {
    selectAll.indeterminate = !allPageSelected && pageIds.some((id) => state.selectedPersonIds.has(id));
  }
  selectAll?.addEventListener("change", (event) => {
    if (event.target.checked) {
      pageIds.forEach((id) => state.selectedPersonIds.add(id));
    } else {
      pageIds.forEach((id) => state.selectedPersonIds.delete(id));
    }
    renderPeopleList();
  });
  els.peopleList.querySelectorAll("[data-edit-person]").forEach((button) => {
    button.addEventListener("click", () => editPerson(button.dataset.editPerson));
  });
  els.peopleList.querySelectorAll("[data-delete-person]").forEach((button) => {
    button.addEventListener("click", () => {
      const personId = button.dataset.deletePerson;
      const person = state.people.find((item) => item.id === personId);
      if (!window.confirm(`確定刪除人員「${person?.name || ""}」？此動作無法復原。`)) {
        return;
      }
      deletePerson(personId).catch((error) => showStatus(error.message || "刪除失敗", "error"));
    });
  });
  els.peopleList.querySelectorAll("[data-show-person-details]").forEach((button) => {
    button.addEventListener("click", () => {
      const personId = button.dataset.showPersonDetails || "";
      state.personDetailsId = state.personDetailsId === personId ? "" : personId;
      renderPeopleList();
    });
  });
  els.peopleList.querySelectorAll("[data-copy-person-details]").forEach((button) => {
    button.addEventListener("click", () => {
      const person = state.people.find((item) => item.id === button.dataset.copyPersonDetails);
      if (!person) {
        showStatus("找不到這位人員的基本資料。", "error");
        return;
      }
      navigator.clipboard.writeText(personBasicDataText(person))
        .then(() => showStatus(`已複製 ${person.name} 的基本資料`, "success"))
        .catch((error) => showStatus(error.message || "複製基本資料失敗", "error"));
    });
  });
  els.peopleList.querySelectorAll("[data-view-person]").forEach((button) => {
    button.addEventListener("click", () => {
      state.entryFilterPersonId = button.dataset.viewPerson || "";
      state.entryScope = button.dataset.viewScope || "active";
      state.entryFilterProgress = "all";
      state.entryFilterStatus = "";
      state.entryQuery = "";
      state.entryHistoryYear = "all";
      state.entriesPage = 1;
      els.entriesFilterPerson.value = state.entryFilterPersonId;
      els.entriesFilterProgress.value = "all";
      els.entriesFilterStatus.value = "";
      els.entriesSearch.value = "";
      els.entriesFilterYear.value = "all";
      setWorkspaceView("entries");
      renderEntriesList();
      document.querySelector("#entries-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
  renderPagination(els.peoplePagination, "people", pagination);
  els.peoplePagination.querySelector("[data-people-page-size]")?.addEventListener("change", (event) => {
    state.peoplePageSize = event.target.value === "all" ? "all" : Number(event.target.value) || PEOPLE_PAGE_SIZE;
    state.peoplePage = 1;
    state.focusPersonId = "";
    savePageSizePreferences();
    renderPeopleList();
  });
  updatePeopleBulkToolbar();
}

export function statusClass(entry) {
  return entry.isRegistered && entry.isPaid ? "is-complete" : "is-pending";
}

export function entryGroupKey(entry) {
  return [
    normalizeMatchValue(entry.raceName),
    String(entry.raceDate || "").slice(0, 10),
  ].join("::");
}

export function groupEntriesByRace(entries) {
  const groups = [];
  const groupMap = new Map();
  entries.forEach((entry) => {
    const key = entryGroupKey(entry);
    if (!groupMap.has(key)) {
      const group = {
        key,
        raceName: entry.raceName || "未命名賽事",
        raceDate: entry.raceDate || "",
        county: entry.county || "",
        location: entry.location || "",
        entries: [],
      };
      groupMap.set(key, group);
      groups.push(group);
    }
    groupMap.get(key).entries.push(entry);
  });
  return groups;
}

export function uniqueGroupDistances(group) {
  return group.entries.reduce((distances, entry) => {
    const distance = normalizeDistanceValue(entry.distance);
    if (distance && !distances.includes(distance)) {
      distances.push(distance);
    }
    return distances;
  }, []);
}

export function groupDistanceLabel(group) {
  const distances = uniqueGroupDistances(group);
  if (!distances.length) {
    return "";
  }
  if (distances.length <= 3) {
    return distances.join(" / ");
  }
  return `${distances.slice(0, 2).join(" / ")} 等 ${distances.length} 組`;
}

export function renderOverview() {
  renderWorkbench();
  const groups = groupEntriesByRace(state.entries);
  const byDate = (a, b) => String(a.raceDate || "9999").localeCompare(String(b.raceDate || "9999"));
  const active = groups.filter((group) => entryTimeBucket(group.entries[0]) === "active").sort(byDate);
  const shown = active.length ? active : groups.sort((a, b) => byDate(b, a)).slice(0, 5);
  document.querySelector("#overview-races-title").textContent = active.length || !groups.length ? "賽事進度" : "最近完成的賽事";
  els.overviewActiveGroups.innerHTML = shown.length ? shown.map((group) => {
    const total = group.entries.length;
    const registered = group.entries.filter((entry) => entry.isRegistered).length;
    const paid = group.entries.filter((entry) => entry.isPaid).length;
    return `<li class="race-progress">
      <time>${escapeHtml(group.raceDate || "日期未填")}</time>
      <div class="race-progress-name"><strong>${escapeHtml(group.raceName)}</strong><small>${escapeHtml([group.county, groupDistanceLabel(group)].filter(Boolean).join(" · "))}</small></div>
      <span class="${registered < total ? "is-open" : ""}">已報名 ${registered}/${total}</span>
      <span class="${paid < total ? "is-open" : ""}">已繳費 ${paid}/${total}</span>
      <button class="secondary-action" type="button" data-open-group="${escapeHtml(group.key)}">查看</button>
    </li>`;
  }).join("") : '<li class="workbench-muted">還沒有報名紀錄。按「新增報名」選一場賽事開始。</li>';
}

export function updateEntriesBulkToolbar() {
  if (!els.entriesBulkToolbar) {
    return;
  }
  const count = state.selectedEntryIds.size;
  els.entriesBulkToolbar.hidden = count === 0;
  if (count === 0 && els.entriesBulkStatusPanel) {
    els.entriesBulkStatusPanel.hidden = true;
  }
  const countEl = els.entriesBulkToolbar.querySelector(".bulk-toolbar-count");
  if (countEl) {
    countEl.textContent = `已選 ${count} 筆`;
  }
}

function entryMatchesFilters(entry) {
  const complete = entry.isRegistered && entry.isPaid;
  return (state.entryScope === "all" || entryTimeBucket(entry) === state.entryScope)
    && (state.entryHistoryYear === "all" || entryYear(entry) === state.entryHistoryYear)
    && (!state.entryFilterPersonId || entry.personId === state.entryFilterPersonId)
    && (state.entryFilterProgress === "all" || complete === (state.entryFilterProgress === "complete"))
    && (!state.entryFilterStatus || normalizeEntryStatusValue(entry.status) === state.entryFilterStatus)
    && (!state.entryQuery || entrySearchText(entry).includes(state.entryQuery));
}

// 篩選欄一律由狀態回填，從其他分頁跳過來時才不會顯示舊值。
function syncEntryFilters() {
  els.entriesScope.value = state.entryScope;
  els.entriesFilterProgress.value = state.entryFilterProgress;
  els.entriesFilterPerson.value = state.entryFilterPersonId;
  els.entriesFilterYear.value = state.entryHistoryYear;
  els.entriesFilterStatus.value = state.entryFilterStatus;
  const extra = [state.entryFilterPersonId, state.entryHistoryYear !== "all", state.entryFilterStatus].filter(Boolean).length;
  els.entriesMoreCount.textContent = extra ? `（已選 ${extra}）` : "";
}

function entryStatus(entry) {
  if (!entry.isRegistered) return "待報名";
  return entry.isPaid ? "已完成" : "待繳費";
}

function raceRowMarkup(group, selected) {
  const pending = group.entries.filter((entry) => !entry.isRegistered || !entry.isPaid).length;
  const meta = [group.raceDate || "日期未填", groupDistanceLabel(group)].filter(Boolean).join(" · ");
  return `<li class="workbench-person is-plain${selected ? " is-selected" : ""}">
    <button type="button" class="workbench-open" data-entry-race-open="${escapeHtml(group.key)}" aria-pressed="${selected}">
      <span><strong>${escapeHtml(group.raceName)}</strong><small>${escapeHtml(meta)}</small></span>
      <span class="${pending ? "is-open" : ""}">${group.entries.length} 人 · ${pending ? `待處理 ${pending}` : "已完成"}</span>
    </button>
  </li>`;
}

function entryRowMarkup(entry, person) {
  const name = person?.name || entry.personName || "未指定";
  const id = escapeHtml(entry.id);
  const showing = person && state.entryPersonDetailsEntryId === entry.id;
  return `<tr>
      <td class="entry-table-check"><input type="checkbox" class="entry-select" value="${id}" aria-label="選取 ${escapeHtml(name)}"${state.selectedEntryIds.has(entry.id) ? " checked" : ""}></td>
      <td><strong>${escapeHtml(name)}</strong><small>${escapeHtml([entry.distance || "組別未填", entry.shirtSize && `衣服 ${entry.shirtSize}`].filter(Boolean).join(" · "))}</small></td>
      <td class="entry-flag${entry.isRegistered && entry.isPaid ? "" : " is-open"}">${entryStatus(entry)}<small>${escapeHtml(paymentAmountPresentation(entry.paidAmount).label)}</small></td>
      <td class="entry-table-actions"><div>
        <button class="secondary-action" type="button" data-edit-entry="${id}" aria-label="編輯 ${escapeHtml(name)} 的報名">編輯</button>
        <details class="person-more-actions"><summary aria-label="${escapeHtml(name)} 的更多操作" title="更多操作"><svg aria-hidden="true" viewBox="0 0 20 20"><circle cx="4.5" cy="10" r="1.6" fill="currentColor"/><circle cx="10" cy="10" r="1.6" fill="currentColor"/><circle cx="15.5" cy="10" r="1.6" fill="currentColor"/></svg></summary>
          <div class="person-more-menu">
            ${person ? `<button class="mini-action" type="button" data-show-entry-person-details="${id}">${showing ? "收起資料" : "基本資料"}</button>` : ""}
            <button class="mini-action" type="button" data-duplicate-entry="${id}">複製報名</button>
            <button class="mini-action danger-action" type="button" data-delete-entry="${id}">刪除</button>
          </div>
        </details>
      </div></td>
    </tr>${showing ? `<tr class="entry-person-details-row"><td colspan="4">${renderEntryPersonDetails(person)}</td></tr>` : ""}`;
}

let entryFilterSignature = "";

export function renderEntriesList() {
  syncEntryFilters();
  const groups = groupEntriesByRace(state.entries.filter(entryMatchesFilters)).sort((a, b) => {
    const order = String(a.raceDate || "9999").localeCompare(String(b.raceDate || "9999"));
    return state.entryScope === "active" ? order : -order;
  });
  const person = state.people.find((item) => item.id === state.entryFilterPersonId);
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);
  els.entriesSummary.textContent = groups.length ? [person?.name, `${groups.length} 場`, `${total} 筆報名`].filter(Boolean).join(" · ") : "";
  els.entriesEmpty.hidden = groups.length > 0;
  els.entriesDetail.hidden = groups.length === 0;
  if (!groups.length) {
    els.entriesEmpty.textContent = state.entries.length
      ? "沒有符合條件的報名紀錄。已結束的賽事在「歷史紀錄」。"
      : "還沒有報名紀錄。按右上角「新增報名」開始。";
    els.entriesRaces.innerHTML = "";
    els.entriesList.innerHTML = "";
    els.entriesPagination.innerHTML = "";
    state.selectedEntryIds.clear();
    updateEntriesBulkToolbar();
    return;
  }

  const signature = JSON.stringify([state.entryScope, state.entryHistoryYear, state.entryFilterPersonId, state.entryFilterProgress, state.entryFilterStatus, state.entryQuery]);
  if (signature !== entryFilterSignature) state.entriesPage = 1;
  entryFilterSignature = signature;
  const pageSize = state.entriesPageSize === "all" ? groups.length : state.entriesPageSize;
  const focusIndex = state.focusEntryId ? groups.findIndex((group) => group.entries.some((entry) => entry.id === state.focusEntryId)) : -1;
  if (focusIndex >= 0) {
    state.entriesPage = Math.floor(focusIndex / pageSize) + 1;
    state.entrySelectedKey = groups[focusIndex].key;
  }
  state.focusEntryId = "";
  const pagination = paginateItems(groups, state.entriesPage, pageSize);
  state.entriesPage = pagination.page;
  const selected = pagination.items.find((group) => group.key === state.entrySelectedKey) || pagination.items[0];
  state.entrySelectedKey = selected.key;
  els.entriesRaces.innerHTML = pagination.items.map((group) => raceRowMarkup(group, group === selected)).join("");
  renderPagination(els.entriesPagination, "entries", pagination);
  els.entriesPagination.querySelector("[data-entries-page-size]").addEventListener("change", (event) => {
    state.entriesPageSize = event.target.value === "all" ? "all" : Number(event.target.value) || ENTRY_GROUP_PAGE_SIZE;
    state.entriesPage = 1;
    savePageSizePreferences();
    renderEntriesList();
    els.entriesPagination.querySelector("[data-entries-page-size]").focus();
  });

  // 批次動作只作用在眼前這場賽事，看不到的項目不能留在選取裡。
  const visibleIds = new Set(selected.entries.map((entry) => entry.id));
  state.selectedEntryIds.forEach((id) => { if (!visibleIds.has(id)) state.selectedEntryIds.delete(id); });

  const key = escapeHtml(selected.key);
  const registered = selected.entries.filter((entry) => entry.isRegistered).length;
  const paid = selected.entries.filter((entry) => entry.isPaid).length;
  els.entriesDetailHead.innerHTML = `<div class="workbench-list-head">
      <div>
        <h2 id="entries-detail-title" tabindex="-1">${escapeHtml(selected.raceName)}</h2>
        <p class="workbench-muted">${escapeHtml([selected.raceDate || "日期未填", selected.location || selected.county].filter(Boolean).join(" · "))}</p>
        <p class="workbench-muted">已報名 ${registered}/${selected.entries.length} · 已繳費 ${paid}/${selected.entries.length}</p>
      </div>
      <div class="notify-batch-actions">
        <button class="secondary-action" type="button" data-payment-csv="${key}">匯出 CSV</button>
        <button class="secondary-action" type="button" data-payment-sheet="${key}">繳費確認表</button>
      </div>
    </div>`;
  const peopleById = new Map(state.people.map((item) => [item.id, item]));
  els.entriesList.innerHTML = `<table class="entry-table">
      <thead><tr>
        <th class="entry-table-check"><input type="checkbox" id="entries-select-all" aria-label="全選這場賽事的報名"></th>
        <th>隊員</th><th>狀態</th><th class="entry-table-actions"><span class="visually-hidden">操作</span></th>
      </tr></thead>
      <tbody>${selected.entries.map((entry) => entryRowMarkup(entry, peopleById.get(entry.personId))).join("")}</tbody>
    </table>`;
  wireEntryRows(selected);
  updateEntriesBulkToolbar();
}

function wireEntryRows(group) {
  const on = (selector, handler) => els.entriesList.querySelectorAll(selector).forEach((button) => button.addEventListener("click", () => handler(button)));
  const selectAll = els.entriesList.querySelector("#entries-select-all");
  const boxes = [...els.entriesList.querySelectorAll(".entry-select")];
  const sync = () => {
    const count = state.selectedEntryIds.size;
    selectAll.checked = count === boxes.length;
    selectAll.indeterminate = count > 0 && count < boxes.length;
    updateEntriesBulkToolbar();
  };
  boxes.forEach((box) => box.addEventListener("change", () => {
    if (box.checked) state.selectedEntryIds.add(box.value);
    else state.selectedEntryIds.delete(box.value);
    sync();
  }));
  selectAll.addEventListener("change", () => {
    state.selectedEntryIds = new Set(selectAll.checked ? group.entries.map((entry) => entry.id) : []);
    boxes.forEach((box) => { box.checked = selectAll.checked; });
    sync();
  });
  sync();
  on("[data-edit-entry]", (button) => editEntry(button.dataset.editEntry));
  on("[data-duplicate-entry]", (button) => duplicateEntryToForm(button.dataset.duplicateEntry));
  on("[data-show-entry-person-details]", (button) => {
    const entryId = button.dataset.showEntryPersonDetails;
    state.entryPersonDetailsEntryId = state.entryPersonDetailsEntryId === entryId ? "" : entryId;
    renderEntriesList();
  });
  on("[data-copy-person-details]", (button) => {
    const person = state.people.find((item) => item.id === button.dataset.copyPersonDetails);
    navigator.clipboard.writeText(personBasicDataText(person))
      .then(() => showStatus(`已複製 ${person.name} 的基本資料`, "success"))
      .catch((error) => showStatus(error.message || "複製基本資料失敗", "error"));
  });
  on("[data-delete-entry]", (button) => {
    const entry = state.entries.find((item) => item.id === button.dataset.deleteEntry);
    const name = state.people.find((item) => item.id === entry.personId)?.name || entry.personName || "未指定";
    if (!window.confirm(`確定刪除 ${name} 在「${entry.raceName}」的報名紀錄？此動作無法復原。`)) return;
    deleteEntry(entry.id).catch((error) => showStatus(error.message || "刪除失敗", "error"));
  });
}

export function renderAll() {
  renderTabCounts();
  renderPeopleOptions();
  renderEntryPersonBatch();
  renderRacePicker();
  renderOverview();
  renderPeopleList();
  renderEntriesList();
  renderNotifyPickerLists();
  renderNotifyWorkspace();
  renderNotifyPresetOptions();
  setWorkspaceView(state.workspaceView);
  focusRenderedCard();
}

export function focusRenderedCard() {
  const personTarget = state.focusPersonId ? document.getElementById(`person-card-${state.focusPersonId}`) : null;
  const target = personTarget;
  if (!target) {
    state.focusPersonId = "";
    return;
  }
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => {
    target.classList.remove("is-focused");
  }, 1800);
  state.focusPersonId = "";
}

export function renderBatchImportPreview() {
  if (!els.batchImportPreview) return;
  const batchImport = state.batchImport;
  if (!batchImport) {
    els.batchImportPreview.hidden = true;
    els.batchImportPreview.innerHTML = "";
    return;
  }
  if (batchImport.errors?.length) {
    els.batchImportPreview.hidden = false;
    els.batchImportPreview.className = "batch-import-preview is-error";
    els.batchImportPreview.innerHTML = `
      <strong>Excel 尚未匯入：請先修正 ${escapeHtml(batchImport.errors.length)} 個問題</strong>
      <ul>${batchImport.errors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul>
      <button type="button" class="ghost-action" data-dismiss-batch-preview>關閉</button>
    `;
    return;
  }
  const { people, entries } = batchImport.summary;
  els.batchImportPreview.hidden = false;
  els.batchImportPreview.className = "batch-import-preview";
  els.batchImportPreview.innerHTML = `
    <div class="batch-import-preview-copy">
      <strong>Excel 已完成預檢，尚未寫入資料</strong>
      <span>確認後會一次套用，並自動備份目前資料。</span>
    </div>
    <div class="batch-import-summary">
      <span>團員：新增 ${escapeHtml(people.create)}／更新 ${escapeHtml(people.update)}／刪除 ${escapeHtml(people.delete)}</span>
      <span>報名：新增 ${escapeHtml(entries.create)}／更新 ${escapeHtml(entries.update)}／刪除 ${escapeHtml(entries.delete)}</span>
    </div>
    <div class="batch-import-actions">
      <button type="button" class="primary-action" data-apply-batch-import>確認套用 Excel</button>
      <button type="button" class="ghost-action" data-dismiss-batch-preview>取消</button>
    </div>
  `;
}
