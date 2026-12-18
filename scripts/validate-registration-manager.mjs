import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import ExcelJS from "exceljs";
import { entryDuplicateKey, findDuplicateEntry, paymentAmountPresentation } from "../local/registration/registration-core.js";
import { personArtProfile, personStateArt } from "../local/registration/registration-illustrations.js";
import { createRegistrationBatchWorkbook, prepareRegistrationBatchImport } from "../local/registration/registration-batch-xlsx.js";

const root = resolve(import.meta.dirname, "..");
const checks = [];

function assertCheck(condition, message) {
  checks.push({ ok: Boolean(condition), message });
}

const baseEntry = {
  id: "entry_1",
  personId: "person_a",
  raceDate: "2026-09-20",
  raceName: "仁愛長庚合作聯盟醫院2026永慶盃路跑",
  distance: "10K",
};
const sameEntryDifferentSpacing = {
  id: "entry_2",
  personId: "person_a",
  raceDate: "2026-09-20",
  raceName: " 仁愛長庚合作聯盟醫院2026永慶盃路跑 ",
  distance: " 10k ",
};
const differentDistance = {
  ...sameEntryDifferentSpacing,
  id: "entry_3",
  distance: "3K",
};
const sameIdEdit = {
  ...sameEntryDifferentSpacing,
  id: "entry_1",
};
const registrationBatchFixture = {
  people: [{
    id: "person_batch_fixture",
    name: "批次測試人員",
    gender: "女",
    defaultShirtSize: "M",
    phone: "0912345678",
    nationalId: "A123456789",
    birthday: "1990-01-02",
    emergencyName: "測試聯絡人",
    emergencyRelationship: "家人",
    emergencyPhone: "0987654321",
  }],
  entries: [{
    id: "entry_batch_fixture",
    personId: "person_batch_fixture",
    raceName: "批次測試路跑",
    raceDate: "2026-10-10",
    distance: "10K",
    status: "待報名",
    isRegistered: false,
    isPaid: false,
  }],
};

const server = await readFile(resolve(root, "site/server.mjs"), "utf8");
const gitignore = await readFile(resolve(root, ".gitignore"), "utf8");
const indexHtml = await readFile(resolve(root, "site/index.html"), "utf8");
const appJs = await readFile(resolve(root, "site/app.js"), "utf8");
const readme = await readFile(resolve(root, "README.md"), "utf8");
const registrationHtml = await readFile(resolve(root, "local/registration/registration.html"), "utf8");
const registrationJs = await readFile(resolve(root, "local/registration/registration.js"), "utf8");
const registrationActions = await readFile(resolve(root, "local/registration/registration-actions.js"), "utf8");
const registrationRender = await readFile(resolve(root, "local/registration/registration-render.js"), "utf8");
const registrationData = await readFile(resolve(root, "local/registration/registration-data.js"), "utf8");
const registrationCopy = await readFile(resolve(root, "local/registration/registration-copy.js"), "utf8");
const registrationCss = await readFile(resolve(root, "local/registration/registration.css"), "utf8");
const registrationSystemCss = await readFile(resolve(root, "local/registration/registration-system.css"), "utf8");
const registrationSource = [registrationJs, registrationActions, registrationRender, registrationData, registrationCopy].join("\n");

assertCheck(
  entryDuplicateKey(baseEntry) === entryDuplicateKey(sameEntryDifferentSpacing),
  "registration duplicate key ignores case and surrounding spaces"
);
assertCheck(
  entryDuplicateKey(baseEntry) !== entryDuplicateKey(differentDistance),
  "registration duplicate key allows the same person to run a different distance"
);
assertCheck(
  findDuplicateEntry([baseEntry], sameEntryDifferentSpacing)?.id === "entry_1",
  "registration manager blocks same person, race date, race name, and distance duplicates"
);
assertCheck(
  findDuplicateEntry([baseEntry], sameIdEdit) === null,
  "registration manager allows editing the same entry"
);
assertCheck(
  paymentAmountPresentation(null).label === "金額未填" &&
    paymentAmountPresentation(0).hint === "金額為 0" &&
    paymentAmountPresentation(120000).label === "NT$ 120,000",
  "payment preview distinguishes missing, zero, and large amounts"
);
const registrationBatchDistanceOptions = ["3km", "5km", "10km", "21km"];
const registrationBatchWorkbook = await createRegistrationBatchWorkbook(registrationBatchFixture, { distanceOptions: registrationBatchDistanceOptions });
const registrationBatchPreview = await prepareRegistrationBatchImport(Buffer.from(registrationBatchWorkbook), registrationBatchFixture, { distanceOptions: registrationBatchDistanceOptions });
assertCheck(
  registrationBatchPreview.errors.length === 0 &&
    registrationBatchPreview.summary.people.update === 1 &&
    registrationBatchPreview.summary.entries.update === 1,
  "registration batch Excel round-trips existing people and entries through preview validation"
);
const registrationBatchWorkbookModel = new ExcelJS.Workbook();
await registrationBatchWorkbookModel.xlsx.load(Buffer.from(registrationBatchWorkbook));
const registrationBatchEntriesSheet = registrationBatchWorkbookModel.getWorksheet("報名紀錄");
assertCheck(
  ["F5", "L5", "M5", "N5", "O5", "S5"].every((address) => registrationBatchEntriesSheet.getCell(address).dataValidation?.formulae?.length) &&
    registrationBatchEntriesSheet.getCell("F5").dataValidation.formulae[0].includes("下拉選單"),
  "registration batch Excel provides dropdowns for distance, shirt size, status, registration, payment, and payment method"
);
assertCheck(
  /allowedLocalHosts/.test(server) && /Registration data is only available/.test(server),
  "registration API is restricted to local host requests"
);
assertCheck(
  /registrationPayloadLimit/.test(server) && /Payload too large/.test(server),
  "registration API rejects oversized payloads"
);
assertCheck(
  gitignore.includes("runner/報名管理/報名管理資料.json"),
  "private registration data file is ignored by git"
);
assertCheck(
  !indexHtml.includes("registration.html"),
  "public site HTML does not hard-link to the local-only registration manager"
);
assertCheck(
  appJs.includes("LOCAL_REGISTRATION_HREF") &&
    appJs.includes("isLocalHost") &&
    appJs.includes("data-local-only"),
  "public app only injects the registration manager entry on local hosts"
);
assertCheck(
  readme.includes("http://localhost:4173/local/registration/registration.html"),
  "README points registration manager users to the local-only URL"
);
assertCheck(
  registrationHtml.includes("/site/styles.css") &&
    registrationSource.includes("/site/data/races.json") &&
    registrationSource.includes("/api/registration-data"),
  "local registration manager stays outside the public site path while using local server data"
);
assertCheck(
  registrationHtml.includes('id="export-batch-data"') &&
    registrationHtml.includes('id="import-batch-data"') &&
    registrationHtml.includes('id="batch-import-preview"') &&
    registrationSource.includes("downloadBatchWorkbook") &&
    registrationSource.includes("previewBatchImport") &&
    registrationSource.includes("applyBatchImport") &&
    server.includes("/api/registration-batch.xlsx") &&
    server.includes("/api/registration-batch/preview") &&
    server.includes("registrationBatchPreviews"),
  "registration manager exports editable Excel and requires a validated preview before batch apply"
);
assertCheck(
  registrationHtml.includes('id="race-select"') &&
    registrationHtml.includes('id="entry-race-source"') &&
    registrationSource.includes("selectedRaceFromDropdown") &&
    !registrationSource.includes("data-use-race"),
  "registration manager uses a dropdown race picker instead of a long card list"
);
assertCheck(
    registrationSource.includes("hasOpenRegistrationWindow") &&
    registrationSource.includes("workspaceRaceStatus") &&
    registrationSource.includes('status === "已截止" && !hasOpenRegistrationWindow(race)'),
  "registration manager keeps a future-deadline race selectable when its source status is stale"
);
assertCheck(
  [
    "person-name",
    "person-gender",
    "person-shirt-size",
    "person-phone",
    "person-national-id",
    "person-birthday",
    "person-emergency-name",
    "person-emergency-relationship",
    "person-emergency-phone",
  ].every((id) => registrationHtml.includes(`id="${id}"`)) &&
    registrationSource.includes("missingPersonFields"),
  "registration person profile includes required identity and emergency-contact fields"
);
assertCheck(
  registrationHtml.includes('id="people-search"') &&
    registrationHtml.includes('id="people-pagination"') &&
    registrationHtml.includes('id="workspace-view-tabs"') &&
    registrationHtml.includes('id="workspace-overview"') &&
    registrationHtml.includes('id="workspace-people"') &&
    registrationHtml.includes('id="workspace-entries"') &&
    registrationHtml.includes('id="overview-active-groups"') &&
    registrationHtml.includes('id="entries-scope"') &&
    registrationHtml.includes('id="entries-races"') &&
    registrationHtml.includes('id="entries-pagination"') &&
    registrationHtml.includes('id="entries-search"') &&
    registrationHtml.includes('id="entries-filter-year"') &&
    registrationHtml.includes('id="entries-filter-person"') &&
    registrationHtml.includes('id="entries-filter-progress"') &&
    registrationHtml.includes('id="entries-filter-status"') &&
    registrationSource.includes("personSearchText") &&
    registrationSource.includes("entrySearchText") &&
    registrationSource.includes("entryYear") &&
    registrationSource.includes("data-entry-race-open") &&
    registrationSource.includes("entryTimeBucket") &&
    registrationSource.includes("paginateItems") &&
    registrationSource.includes("renderPagination") &&
    registrationSource.includes("renderEntriesList") &&
    registrationSource.includes("setWorkspaceView") &&
    registrationSource.includes("renderOverview"),
  "registration manager includes workspace views, overview summary, people search, entry filters, history tabs, history summary, and pagination"
);
assertCheck(
  registrationHtml.includes('id="entry-person-batch"') &&
    registrationHtml.includes("多人快速建立") &&
    registrationSource.includes("renderEntryPersonBatch") &&
    registrationSource.includes("selectedEntryPersonIds"),
  "registration manager supports batch person selection for new entries"
);
assertCheck(
    registrationSource.includes("maskedPhone") &&
    registrationSource.includes("person-row") &&
    registrationSource.includes("目前賽事") &&
    registrationSource.includes("personBasicDataText") &&
    registrationSource.includes("data-copy-person-details") &&
    registrationSource.includes("data-show-person-details") &&
    registrationSource.includes("data-view-scope=\"history\"") &&
    registrationSource.includes("focusRenderedCard"),
  "registration manager masks list contacts, shows and copies full local basic details on demand, keeps history shortcuts, and returns focus after save"
);
assertCheck(
  registrationHtml.includes('id="people-add"') &&
    registrationSource.includes("people-select-all-page") &&
    registrationSource.includes("els.peopleAdd") &&
    registrationSource.includes("AVATAR_PALETTE") &&
    registrationSource.includes("page-number") &&
    registrationSystemCss.includes(".person-row { display: grid") &&
    registrationSystemCss.includes(".person-row-pending.has-pending") &&
    registrationCss.includes(".pagination-controls"),
  "registration people directory keeps its compact table hierarchy, visual status badges, numeric pagination, and direct new-person entry"
);
assertCheck(
  registrationHtml.includes('id="workbench-filters"') &&
    registrationHtml.includes('id="people-filter-menu"') &&
    registrationHtml.includes('id="people-filter-gender"') &&
    registrationHtml.includes('id="people-filter-size"') &&
    registrationHtml.includes('id="people-filter-pending"') &&
    registrationSource.includes("workspaceViewFromHash") &&
    registrationSource.includes("PAGE_SIZE_OPTIONS") &&
    registrationSource.includes("data-people-page-size") &&
    registrationSource.includes("notify: [5, 10, 30, 50, \"all\"]") &&
    registrationSource.includes("data-entries-page-size") &&
    registrationSource.includes("entriesPageSize") &&
    registrationSource.includes("PAGE_SIZE_PREFS_STORAGE_KEY") &&
    registrationSource.includes("savePageSizePreferences") &&
    registrationSource.includes("restorePageSizePreferences") &&
    registrationSource.includes("selectAll.indeterminate") &&
    registrationSystemCss.includes(".workbench-filter") &&
    registrationSystemCss.includes(".people-filter-popover"),
  "registration pending queue and team directory retain their B2B UI controls, direct workspace hashes, and selection state"
);
assertCheck(
  registrationSource.includes("data-payment-csv") &&
    registrationSource.includes("downloadGroupPaymentCsv") &&
    registrationSource.includes("paymentExportRows") &&
    registrationSource.includes("繳費狀態") &&
    registrationSource.includes("phoneLastThree") &&
    registrationSource.includes("text/csv;charset=utf-8") &&
    registrationSource.includes("\\uFEFF"),
  "registration manager exports a payment confirmation CSV for each race"
);
assertCheck(
  registrationSource.includes("data-payment-sheet") &&
    registrationSource.includes("openGroupPaymentSheet") &&
    registrationSource.includes("buildPaymentReminderHtml") &&
    registrationSource.includes("Registration Payment Check") &&
    registrationSource.includes("報名繳費確認表") &&
    registrationSource.includes("text/html;charset=utf-8") &&
    registrationSource.includes("繳費確認截圖") &&
    !registrationSource.includes("催款"),
  "registration manager opens a payment confirmation sheet for each race"
);
assertCheck(
  registrationSource.includes("participant-summary-card") &&
    registrationSource.includes("preview-entry-status") &&
    registrationSource.includes("paymentAmountPresentation") &&
    registrationSource.includes("正在讀取報名與賽事資料") &&
    registrationSource.includes("資料讀取失敗：") &&
    registrationSource.includes("@media (max-width: 767px)") &&
    registrationSource.includes("safe-area-inset-bottom"),
  "notification preview keeps responsive participant, status, and amount presentation"
);
assertCheck(
  !registrationSource.includes("selectedRaceId") &&
    registrationSource.includes("請選擇賽事") &&
    registrationSource.includes("distances.length === 1"),
  "new entries start without a preselected race, and a distance is only prefilled when there is one"
);
assertCheck(
  registrationHtml.includes('id="registration-workbench"') &&
    registrationHtml.includes('id="entry-drawer"') &&
    registrationHtml.includes('id="person-drawer"') &&
    !registrationHtml.includes("workspace-sidebar") &&
    registrationSource.includes("openEntriesForWork") &&
    registrationSource.includes("openNotifyForEntry"),
  "registration workbench keeps forms in drawers and routes tasks into entries and notifications"
);
assertCheck(
  registrationHtml.includes("workspace-form-details") &&
    registrationHtml.includes("entry-advanced-fields") &&
    registrationHtml.includes("notify-race-picker") &&
    registrationHtml.includes("notify-people-picker") &&
    registrationSystemCss.includes(".filter-bar") &&
    registrationSource.includes("data-notify-open"),
  "registration workspace layers optional form fields and keeps notification filters integrated horizontally"
);
assertCheck(
  registrationHtml.includes('id="person-profile-progress"') &&
    registrationHtml.includes('id="person-required-details"') &&
    registrationHtml.includes('id="entry-workflow"') &&
    registrationSource.includes("updatePersonProfileProgress") &&
    registrationSource.includes("revealPersonRequiredFields") &&
    registrationSource.includes("updateEntryWorkflow") &&
    registrationSource.includes("draft.isPaid && !draft.isRegistered") &&
    registrationSource.includes("els.bulkStatusPaid.checked && !els.bulkStatusRegistered.checked"),
  "registration workflow guides required profile fields and rejects contradictory payment states"
);
assertCheck(
  registrationHtml.includes('id="entries-bulk-mark-registered"') &&
    registrationHtml.includes('id="entries-bulk-mark-paid"') &&
    registrationJs.includes("entriesBulkMarkRegistered") &&
    registrationActions.includes("markSelectedEntriesProgress") &&
    registrationActions.includes("isRegistered: true") &&
    registrationActions.includes("isPaid: true"),
  "registration manager provides safe one-click bulk registration and payment progress actions"
);
assertCheck(
  registrationHtml.includes('registration-system.css') &&
    registrationHtml.includes('role="tablist"') &&
    registrationHtml.includes('role="tab"') &&
    registrationHtml.includes('role="tabpanel"') &&
    registrationSource.includes("aria-selected") &&
    registrationSource.includes("ArrowRight") &&
    registrationSystemCss.includes("Registration workspace system") &&
    registrationSystemCss.includes("--rm-primary"),
  "registration workspace keeps the shared UI system and keyboard-accessible tab semantics"
);

// 人物插圖：角色分類、檔名對應與通用圖退回。
const artName = (html) => /illustrations\/([\w-]+)\.webp/.exec(html)?.[1];
const artStages = ["register", "pay", "done"];
const artPeople = {
  "adult-male": { gender: "男", birthday: "1990-01-01" },
  "adult-female": { gender: "女", birthday: "1990-01-01" },
  "child-male": { gender: "男", birthday: "2016-01-01" },
  "child-female": { gender: "女", birthday: "2016-01-01" },
};
const artToday = "2026-06-15";
for (const [profile, person] of Object.entries(artPeople)) {
  for (const stage of artStages) {
    const html = personStateArt(stage, 1, personArtProfile(person, artToday));
    const file = await readFile(resolve(root, `local/registration/illustrations/${profile}-${stage}.webp`)).catch(() => null);
    assertCheck(
      artName(html) === `${profile}-${stage}` && file?.toString("latin1", 0, 4) === "RIFF" && file.toString("latin1", 8, 12) === "WEBP",
      `person art maps ${profile} + ${stage} to an existing WebP`
    );
  }
}
for (const [label, birthday, referenceDate, expected] of [
  ["the day before turning 18", "2008-06-16", artToday, "child-male"],
  ["the 18th birthday", "2008-06-15", artToday, "adult-male"],
  ["a leap-day birthday on Feb 28", "2008-02-29", "2026-02-28", "child-male"],
  ["a leap-day birthday on Mar 1", "2008-02-29", "2026-03-01", "adult-male"],
  ["a birth date of today", artToday, artToday, "child-male"],
  ["a Date reference", "2008-06-15", new Date(2026, 5, 15), "adult-male"],
  ["a future birthday", "2026-06-16", artToday, null],
  ["an impossible date", "2026-02-31", "2026-12-31", null],
  ["Feb 29 in a common year", "2007-02-29", artToday, null],
  ["month 13", "1990-13-01", artToday, null],
  ["a non ISO format", "1990/01/01", artToday, null],
  ["a date with trailing text", "1990-01-01T00:00", artToday, null],
  ["an empty birthday", "", artToday, null],
  ["a missing birthday", undefined, artToday, null],
]) {
  assertCheck(personArtProfile({ gender: "男", birthday }, referenceDate) === expected, `person art age group handles ${label}`);
}
for (const gender of ["其他", "", undefined, null, "male", "toString"]) {
  assertCheck(personArtProfile({ gender, birthday: "1990-01-01" }, artToday) === null, `person art ignores gender ${JSON.stringify(gender)}`);
}
// 髒資料不能讓整批通知中斷，也不能被轉成字串後誤判為有效。
const noThrow = (run) => {
  try {
    return run();
  } catch (error) {
    return `threw ${error.name}`;
  }
};
const malformedArtValues = [{ toString: null }, Object.create(null), {}, [], ["男"], ["2000-01-01"], 0, 20000101, true, false, "", "   ", null, undefined];
assertCheck(
  malformedArtValues.every((gender) => noThrow(() => personArtProfile({ gender, birthday: "2000-01-01" }, artToday)) === null),
  "person art rejects malformed gender values without throwing"
);
assertCheck(
  malformedArtValues.every((birthday) => noThrow(() => personArtProfile({ gender: "男", birthday }, artToday)) === null),
  "person art rejects malformed birthday values without throwing"
);
assertCheck(
  [undefined, null, {}].every((person) => personArtProfile(person, artToday) === null),
  "person art tolerates entries without a linked person"
);
assertCheck(
  artStages.every((stage) => [1, 2, 3].every((turn) => artName(personStateArt(stage, turn)) === `${stage}-${((turn - 1) % 2) + 1}`)) &&
    artName(personStateArt("pay", 2, "elder-male")) === "pay-2" &&
    artName(personStateArt("", 1, "adult-male")) === "race-road" &&
    artName(personStateArt("")) === "race-road",
  "person art keeps the generic fallback for existing calls and unknown profiles or stages"
);

// 從人員資料走完整條路：state.people → buildNotifyGroups → buildNotifyPreviewHtml。
// 頁面模組載入時會抓 DOM 並呼叫 init()，這裡給空殼 DOM，並讓 fetch 停住，不讀任何真實資料。
const domStub = new Proxy(function () {}, {
  get: (target, key) => (key === Symbol.toPrimitive ? () => "" : key === Symbol.iterator ? () => [][Symbol.iterator]() : key === "then" ? undefined : domStub),
  set: () => true,
  apply: () => domStub,
});
const storageStub = { getItem: () => null, setItem() {}, removeItem() {} };
for (const [key, value] of Object.entries({
  document: domStub,
  window: { location: { search: "", hash: "", origin: "http://localhost" }, localStorage: storageStub, addEventListener() {} },
  localStorage: storageStub,
  fetch: () => new Promise(() => {}),
})) {
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
const { state: registrationState, todayString } = await import("../local/registration/registration.js");
const { buildNotifyGroups } = await import("../local/registration/registration-render.js");
const { buildNotifyPreviewHtml } = await import("../local/registration/registration-actions.js");
const childBirthday = `${Number(todayString().slice(0, 4)) - 10}-01-01`;
const stageFlags = {
  register: { isRegistered: false, isPaid: false },
  pay: { isRegistered: true, isPaid: false },
  done: { isRegistered: true, isPaid: true },
};
const previewPerson = (id, gender, birthday) => ({ id, name: id, gender, birthday, nationalId: "A123456789", phone: "0912345678", defaultShirtSize: "M" });
const previewEntry = (personId, stage) => ({
  id: `${personId}-${stage}`, personId, personName: personId || "未關聯", raceName: "測試路跑", raceDate: "2026-10-10", distance: "10K", status: "可報名", paidAmount: 500, ...stageFlags[stage],
});
// 回傳「人名 → 插圖檔名」，依每張卡片自己的標題對應，不受排序影響。
const previewArtByName = (html) => Object.fromEntries(html.split('<section class="notice-card').slice(1).map((card) => [
  /<h2>([^<]*)<\/h2>/.exec(card)?.[1],
  artName(/<img class="person-art"[^>]* alt="" data-notice-art>/.exec(card)?.[0] || ""),
]));
registrationState.people = [
  previewPerson("adult-male", "男", "1990-01-01"),
  previewPerson("adult-female", "女", "1990-01-01"),
  previewPerson("child-male", "男", childBirthday),
  previewPerson("child-female", "女", childBirthday),
  previewPerson("generic-a", "其他", "1990-01-01"),
  previewPerson("generic-b", "女", ""),
];
for (const stage of artStages) {
  const groups = buildNotifyGroups([...registrationState.people.map((person) => person.id), ""].map((id) => previewEntry(id, stage)));
  const batchHtml = buildNotifyPreviewHtml(groups);
  const batchArt = previewArtByName(batchHtml);
  assertCheck(
    Object.keys(artPeople).every((profile) => batchArt[profile] === `${profile}-${stage}`),
    `batch notice preview shows each runner's own ${stage} art with the export marker`
  );
  assertCheck(
    [batchArt["generic-a"], batchArt["generic-b"], batchArt["未關聯"]].sort().join() === `${stage}-1,${stage}-1,${stage}-2`,
    `batch notice preview alternates generic ${stage} art for incomplete or unlinked runners`
  );
  assertCheck(
    groups.every((group) => previewArtByName(buildNotifyPreviewHtml([group]))[group.name]?.endsWith(group.artProfile ? `${group.artProfile}-${stage}` : `${stage}-1`)),
    `single notice preview picks the same ${stage} art rules`
  );
  assertCheck(
    !batchHtml.includes("A123456789") && !batchHtml.includes(childBirthday) && groups.every((group) => !("nationalId" in group) && !("birthday" in group)),
    `notice preview keeps ID numbers and birthdays out of the ${stage} cards`
  );
}

// 每筆異常資料各成一組，與正常人員同批預覽；另含查無對應人員的 personId。
const malformedPeople = malformedArtValues.flatMap((value, index) => [
  previewPerson(`bad-gender-${index}`, value, "2000-01-01"),
  previewPerson(`bad-birthday-${index}`, "男", value),
]);
registrationState.people = [previewPerson("adult-male", "男", "1990-01-01"), ...malformedPeople];
for (const stage of artStages) {
  const result = noThrow(() => {
    const ids = [...registrationState.people.map((person) => person.id), "deleted-person"];
    return previewArtByName(buildNotifyPreviewHtml(buildNotifyGroups(ids.map((id) => previewEntry(id, stage)))));
  });
  assertCheck(
    result["adult-male"] === `adult-male-${stage}` &&
      malformedPeople.every((person) => [`${stage}-1`, `${stage}-2`].includes(result[person.name])),
    `batch notice preview survives malformed people and keeps generic ${stage} art for them`
  );
  assertCheck(
    [`${stage}-1`, `${stage}-2`].includes(result["deleted-person"]),
    `batch notice preview uses generic ${stage} art when personId matches nobody`
  );
}

const failed = checks.filter((check) => !check.ok);
checks.forEach((check) => {
  console.log(`${check.ok ? "OK" : "FAIL"} ${check.message}`);
});

if (failed.length) {
  process.exitCode = 1;
}
