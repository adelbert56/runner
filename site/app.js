const DEVICE_KEY = "runner-plaza:device-id";
const LEGACY_FAVORITES_KEY = "runner-plaza:favorites";
const DEVICE_ID = getDeviceId();
const FAVORITES_KEY = `runner-plaza:${DEVICE_ID}:favorites`;
const REGISTERED_RACES_KEY = `runner-plaza:${DEVICE_ID}:registered-races`;
const CONTENT_FAVORITES_KEY = `runner-plaza:${DEVICE_ID}:content-favorites`;
const CONTENT_SETTINGS_KEY = `runner-plaza:${DEVICE_ID}:content-settings`;
const PLAN_KEY = `runner-plaza:${DEVICE_ID}:training-plan`;
const PLAN_PROGRESS_KEY = `runner-plaza:${DEVICE_ID}:training-progress`;
const PLAN_FEEDBACK_KEY = `runner-plaza:${DEVICE_ID}:training-feedback`;
const DATA_VERSION = `${Date.now()}`;
const TODAY = getTodayString();

const LOCAL_REGISTRATION_HREF = "/local/registration/registration.html";

function isLocalHost() {
  return ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
}

function addLocalRegistrationLink() {
  if (!isLocalHost()) {
    return;
  }
  const nav = document.querySelector(".main-nav");
  if (!nav || nav.querySelector(`[href="${LOCAL_REGISTRATION_HREF}"]`)) {
    return;
  }
  const link = document.createElement("a");
  link.href = LOCAL_REGISTRATION_HREF;
  link.innerHTML = '<span class="nav-icon" aria-hidden="true">📝</span><span class="nav-label">報名</span>';
  link.setAttribute("data-local-only", "registration");
  nav.append(link);
}

addLocalRegistrationLink();

const state = {
  races: [],
  county: "all",
  difficulty: "all",
  registration: "all",
  distance: "all",
  month: "all",
  query: "",
  favorites: new Set(),
  registeredRaces: new Set(),
  contentFavorites: new Set(),
  sharedFavorites: { races: null, shoe: null, news: null },
  favoritesOnly: false,
  shoeFavoritesOnly: false,
  newsFavoritesOnly: false,
  shoeCategory: "all",
  newsCategory: "all",
  shoeLimit: "25",
  newsLimit: "25",
  shoePage: 1,
  newsPage: 1,
  trainingRaceKey: "",
  planWeek: 1,
  completedPlanWeeks: new Set(),
  planFeedback: [],
};

const els = {
  raceCount: document.querySelector("#race-count"),
  trackedCount: document.querySelector("#tracked-count"),
  favoriteCount: document.querySelector("#favorite-count"),
  registeredCount: document.querySelector("#registered-count"),
  nextRaceLink: document.querySelector("#next-race-link"),
  nextRace: document.querySelector("#next-race"),
  nextRaceCaption: document.querySelector("#next-race-caption"),
  nextRaceCountdown: document.querySelector("#next-race-countdown"),
  nextRaceName: document.querySelector("#next-race-name"),
  heroNextRace: document.querySelector("#hero-next-race"),
  announcementBoard: document.querySelector("#announcement-board"),
  messageCloud: document.querySelector("#message-cloud"),
  messageCloudUpdated: document.querySelector("#message-cloud-updated"),
  messageList: document.querySelector("#message-list"),
  automationHealth: document.querySelector("#automation-health"),
  search: document.querySelector("#race-search"),
  raceList: document.querySelector("#race-list"),
  monthList: document.querySelector("#month-list"),
  resultCount: document.querySelector("#result-count"),
  resultHint: document.querySelector("#result-hint"),
  raceTodo: document.querySelector("#race-todo"),
  favoriteFilter: document.querySelector("#favorite-filter"),
  clearFilters: document.querySelector("#clear-filters"),
  countyButtons: document.querySelectorAll("[data-county]"),
  difficultyButtons: document.querySelectorAll("[data-difficulty]"),
  registrationButtons: document.querySelectorAll("[data-registration]"),
  distanceButtons: document.querySelectorAll("[data-distance]"),
  planBuilder: document.querySelector("#plan-builder"),
  planAthlete: document.querySelector("#plan-athlete"),
  planExperience: document.querySelector("#plan-experience"),
  planGoal: document.querySelector("#plan-goal"),
  planFinish: document.querySelector("#plan-finish"),
  planFinishHour: document.querySelector("#plan-finish-hour"),
  planFinishMinute: document.querySelector("#plan-finish-minute"),
  planFinishSecond: document.querySelector("#plan-finish-second"),
  planPace: document.querySelector("#plan-pace"),
  planPaceMinute: document.querySelector("#plan-pace-minute"),
  planPaceSecond: document.querySelector("#plan-pace-second"),
  planRaceDate: document.querySelector("#plan-race-date"),
  planLevel: document.querySelector("#plan-level"),
  planInjury: document.querySelector("#plan-injury"),
  planReadiness: document.querySelector("#plan-readiness"),
  planDays: document.querySelector("#plan-days"),
  planWeeks: document.querySelector("#plan-weeks"),
  planWeeklyKm: document.querySelector("#plan-weekly-km"),
  planLongRun: document.querySelector("#plan-long-run"),
  planLongRunDay: document.querySelector("#plan-long-run-day"),
  planPriority: document.querySelector("#plan-priority"),
  planIntensity: document.querySelector("#plan-intensity"),
  planOutput: document.querySelector("#plan-output"),
  planFeedbackWeek: document.querySelector("#plan-feedback-week"),
  planFeedbackKm: document.querySelector("#plan-feedback-km"),
  planFeedbackLongRun: document.querySelector("#plan-feedback-long-run"),
  planFeedbackPain: document.querySelector("#plan-feedback-pain"),
  planFeedbackSleep: document.querySelector("#plan-feedback-sleep"),
  planFeedbackCompletion: document.querySelector("#plan-feedback-completion"),
  planFeedbackSave: document.querySelector("#plan-feedback-save"),
  planFeedbackClear: document.querySelector("#plan-feedback-clear"),
  planFeedbackStatus: document.querySelector("#plan-feedback-status"),
  panelLinks: document.querySelectorAll("[data-panel-link]"),
  panels: document.querySelectorAll("[data-panel]"),
  backTop: document.querySelector("#back-top"),
  shoeCategory: document.querySelector("#shoe-category"),
  newsCategory: document.querySelector("#news-category"),
  shoeSort: document.querySelector("#shoe-sort"),
  newsSort: document.querySelector("#news-sort"),
  shoeLimit: document.querySelector("#shoe-limit"),
  newsLimit: document.querySelector("#news-limit"),
  shoeLimitButtons: document.querySelectorAll("[data-content-limit='shoe']"),
  newsLimitButtons: document.querySelectorAll("[data-content-limit='news']"),
  shoeFavoriteFilter: document.querySelector("#shoe-favorite-filter"),
  newsFavoriteFilter: document.querySelector("#news-favorite-filter"),
  shoePagination: document.querySelector("#shoe-pagination"),
  newsPagination: document.querySelector("#news-pagination"),
  shareRaceFavorites: document.querySelector("#share-race-favorites"),
  shareShoeFavorites: document.querySelector("#share-shoe-favorites"),
  shareNewsFavorites: document.querySelector("#share-news-favorites"),
};

const monthNames = {
  "01": "1月",
  "02": "2月",
  "03": "3月",
  "04": "4月",
  "05": "5月",
  "06": "6月",
  "07": "7月",
  "08": "8月",
  "09": "9月",
  "10": "10月",
  "11": "11月",
  "12": "12月",
};

const weekdays = ["週日", "週一", "週二", "週三", "週四", "週五", "週六"];
const contentTypePrefix = {
  shoe: "s",
  news: "n",
};

const shareKindCode = {
  races: "r",
  shoe: "s",
  news: "n",
  all: "a",
};

const shareCodeKind = {
  r: "races",
  s: "shoe",
  n: "news",
  a: "all",
};

const difficultyClass = {
  "初級": "beginner",
  "中級": "middle",
  "高級": "hard",
};

const planProfiles = {
  "5k": {
    title: "5K 入門",
    distanceKm: 5,
    longRun: "4-7km",
    focus: "建立連續跑能力",
    benchmark: "能舒服完成 30 分鐘慢跑",
    defaultPace: 420,
  },
  "10k": {
    title: "10K 穩定完賽",
    distanceKm: 10,
    longRun: "7-12km",
    focus: "穩定週跑量與節奏感",
    benchmark: "能舒服完成 60 分鐘慢跑",
    defaultPace: 390,
  },
  half: {
    title: "半馬備賽",
    distanceKm: 21.0975,
    longRun: "12-20km",
    focus: "長跑耐力與補給演練",
    benchmark: "長跑能到 18km 且隔天可正常恢復",
    defaultPace: 405,
  },
  marathon: {
    title: "全馬基礎",
    distanceKm: 42.195,
    longRun: "18-30km",
    focus: "耐力、補給、恢復管理",
    benchmark: "連續 8 週穩定跑量後再拉長跑",
    defaultPace: 420,
  },
};

const levelProfiles = {
  beginner: {
    label: "新手",
    easy: "跑走交替",
    quality: "短加速 6 組",
    note: "覺得喘就改成走跑，不追配速。",
  },
  steady: {
    label: "有規律慢跑",
    easy: "輕鬆跑",
    quality: "節奏跑 15-25 分鐘",
    note: "一週只安排一堂有強度的課。",
  },
  advanced: {
    label: "想加強配速",
    easy: "輕鬆跑加加速跑",
    quality: "間歇或節奏跑",
    note: "快課隔天固定輕鬆跑或休息。",
  },
};

const experienceLabels = {
  rookie: "未滿 6 個月",
  regular: "6 個月以上",
  seasoned: "2 年以上",
};

const injuryLabels = {
  none: "目前無傷",
  tight: "偶爾緊繃",
  recovering: "剛恢復訓練",
};

const intensityLabels = {
  safe: "保守穩定",
  balanced: "均衡進步",
  push: "積極突破",
};

const readinessLabels = {
  normal: "正常訓練",
  tired: "疲勞偏高",
  busy: "時間不穩",
  confident: "狀態很好",
};

const weekdayLabels = {
  tue: "週二",
  wed: "週三",
  thu: "週四",
  fri: "週五",
  sat: "週六",
  sun: "週日",
};

const runWalkStages = [
  { title: "步行打底", work: "快走 30 分鐘，能完整說話，不追配速", cue: "先把固定出門變成習慣。" },
  { title: "跑走 1:4", work: "走 4 分鐘 + 跑 1 分鐘，重複 5 回合，共約 25-30 分鐘", cue: "跑段保持舒服，喘就延長走路。" },
  { title: "跑走 2:3", work: "走 3 分鐘 + 跑 2 分鐘，重複 5 回合，共約 25 分鐘", cue: "只有前一階段穩定完成再進階。" },
  { title: "跑走 3:2", work: "走 2 分鐘 + 跑 3 分鐘，重複 5 回合，共約 25 分鐘", cue: "跑姿放鬆，保留餘裕。" },
  { title: "跑走 4:1", work: "走 1 分鐘 + 跑 4 分鐘，重複 5 回合，共約 25 分鐘", cue: "開始建立連續跑感覺。" },
  { title: "連續慢跑", work: "連續慢跑 20-30 分鐘；需要時每 10 分鐘走 1 分鐘", cue: "能穩定完成後再拉長時間。" },
];

const halfMarathonStrategy = {
  title: "半馬 12 週目標策略",
  summary: "半馬不是臨時抱佛腳的距離；建議至少保留 12 週，讓長跑、低強度跑與恢復逐步累積。",
  points: [
    "80% 訓練維持能說話的慢跑強度，20% 才放在節奏、坡跑或目標配速。",
    "每週一次長跑是核心，從目前可承受距離開始，賽前 2-3 週推到約 16km。",
    "每 1-2 週加入 60 秒坡跑或腿力訓練，強化心肺與下肢穩定。",
    "比賽日採負分段：前半比目標配速略慢，後半再逐步加速。",
  ],
};

function getTodayString() {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getDeviceId() {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing) {
      return existing;
    }
    const id = globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : `device-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return "browser";
  }
}

function setActivePanel(panelId, updateHash = true) {
  if (panelId === "training") {
    window.location.href = "trainer.html";
    return;
  }
  const nextPanel = [...els.panels].some((panel) => panel.dataset.panel === panelId)
    ? panelId
    : "races";

  els.panels.forEach((panel) => {
    const active = panel.dataset.panel === nextPanel;
    panel.classList.toggle("active", active);
    panel.toggleAttribute("hidden", !active);
  });

  els.panelLinks.forEach((link) => {
    const active = link.dataset.panelLink === nextPanel;
    link.classList.toggle("active", active);
    link.setAttribute("aria-current", active ? "page" : "false");
  });

  if (updateHash && window.location.hash !== `#${nextPanel}`) {
    history.pushState(null, "", `#${nextPanel}`);
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function keepTitleTerm(term) {
  return term.split("").join("&#8288;");
}

function raceTitleHtml(value) {
  const protectedTerms = [
    "42.195km",
    "21.0975km",
    "馬拉松",
    "半程馬拉松",
    "路跑賽",
    "接力賽",
    "越野賽",
    "觀光賽",
    "全國",
  ];
  let title = escapeHtml(value);
  protectedTerms
    .sort((a, b) => b.length - a.length)
    .forEach((term) => {
      title = title.replaceAll(escapeHtml(term), keepTitleTerm(escapeHtml(term)));
    });

  return title
    .replace(/\s+/g, " <wbr>")
    .replace(/([、，,／/｜|：:－-])/g, "$1<wbr>")
    .replace(/([—×])/g, "<wbr>$1<wbr>");
}

function encodeSharePayload(payload) {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function shortHash(value) {
  let hash = 2166136261;
  const text = String(value || "");
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function encodeCompactShare(payload) {
  const kind = shareKindCode[payload.kind] || "a";
  const races = payload.races.map((key) => key.replace(/^r:/, "")).join(".");
  const content = payload.content.map((key) => key.replace(":", "")).join(".");
  return ["2", kind, races, content].join("~");
}

function decodeCompactShare(value) {
  const [version, kindCode, races = "", content = ""] = String(value || "").split("~");
  if (version !== "2") {
    return null;
  }
  return {
    version: 2,
    kind: shareCodeKind[kindCode] || "all",
    races: races ? races.split(".").filter(Boolean).map((key) => `r:${key}`) : [],
    content: content
      ? content.split(".").filter(Boolean).map((key) => `${key.slice(0, 1)}:${key.slice(1)}`)
      : [],
  };
}

function decodeSharePayload(value) {
  try {
    const padded = String(value || "").replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(String(value || "").length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function readSharedFavorites() {
  const params = new URLSearchParams(window.location.search);
  const payload = decodeCompactShare(params.get("fav")) || decodeSharePayload(params.get("share"));
  if (!payload || (payload.version !== 1 && payload.version !== 2)) {
    return;
  }
  if (Array.isArray(payload.races) && payload.kind !== "shoe" && payload.kind !== "news") {
    state.sharedFavorites.races = new Set(payload.races);
    state.favoritesOnly = true;
  }
  if (Array.isArray(payload.content)) {
    if (payload.kind === "shoe" || payload.kind === "all") {
      state.sharedFavorites.shoe = new Set(payload.content);
      state.shoeFavoritesOnly = true;
    }
    if (payload.kind === "news" || payload.kind === "all") {
      state.sharedFavorites.news = new Set(payload.content);
      state.newsFavoritesOnly = true;
    }
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
}

async function shareFavorites(kind, button) {
  const prefix = contentTypePrefix[kind];
  const content = [...state.contentFavorites].filter((key) => (
    kind === "all"
      ? key.startsWith("s:") || key.startsWith("n:")
      : key.startsWith(`${prefix}:`)
  ));
  const races = kind === "races" || kind === "all"
    ? [...state.favorites].filter((key) => key.startsWith("r:"))
    : [];
  const payload = {
    version: 2,
    kind,
    races,
    content: kind === "races" ? [] : content,
  };
  if (!payload.races.length && !payload.content.length) {
    button.textContent = "尚無收藏";
    setTimeout(() => {
      button.textContent = "分享收藏";
    }, 1400);
    return;
  }
  const panel = kind === "shoe" ? "gear" : kind === "news" ? "news" : "races";
  const url = new URL(window.location.href);
  url.searchParams.delete("share");
  url.searchParams.set("fav", encodeCompactShare(payload));
  url.hash = panel;
  await copyText(url.toString());
  button.textContent = "已複製連結";
  setTimeout(() => {
    button.textContent = "分享收藏";
  }, 1600);
}

function loadFavorites() {
  try {
    const storedValue = localStorage.getItem(FAVORITES_KEY) || localStorage.getItem(LEGACY_FAVORITES_KEY) || "[]";
    const stored = JSON.parse(storedValue);
    state.favorites = new Set(Array.isArray(stored) ? stored : []);
    saveFavorites();
  } catch {
    state.favorites = new Set();
  }
}

function saveFavorites() {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify([...state.favorites]));
}

function loadRegisteredRaces() {
  try {
    const stored = JSON.parse(localStorage.getItem(REGISTERED_RACES_KEY) || "[]");
    state.registeredRaces = new Set(Array.isArray(stored) ? stored : []);
  } catch {
    state.registeredRaces = new Set();
  }
}

function saveRegisteredRaces() {
  localStorage.setItem(REGISTERED_RACES_KEY, JSON.stringify([...state.registeredRaces]));
}

function loadContentFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(CONTENT_FAVORITES_KEY) || "[]");
    state.contentFavorites = new Set(Array.isArray(stored) ? stored : []);
  } catch {
    state.contentFavorites = new Set();
  }
}

function saveContentFavorites() {
  localStorage.setItem(CONTENT_FAVORITES_KEY, JSON.stringify([...state.contentFavorites]));
}

function validContentLimit(value) {
  const normalized = String(value || "").trim();
  return ["10", "25", "50", "60"].includes(normalized) ? normalized : "";
}

function defaultContentLimit() {
  return window.matchMedia?.("(max-width: 680px)").matches ? "10" : "25";
}

function loadContentSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(CONTENT_SETTINGS_KEY) || "{}");
    state.shoeLimit = validContentLimit(stored.shoeLimit) || defaultContentLimit();
    state.newsLimit = validContentLimit(stored.newsLimit) || defaultContentLimit();
  } catch {
    state.shoeLimit = defaultContentLimit();
    state.newsLimit = defaultContentLimit();
  }
  if (els.shoeLimit) {
    els.shoeLimit.value = state.shoeLimit;
  }
  if (els.newsLimit) {
    els.newsLimit.value = state.newsLimit;
  }
}

function saveContentSettings() {
  localStorage.setItem(CONTENT_SETTINGS_KEY, JSON.stringify({
    shoeLimit: state.shoeLimit,
    newsLimit: state.newsLimit,
  }));
}

function getPlanControls() {
  return [
    ["athlete", els.planAthlete],
    ["experience", els.planExperience],
    ["goal", els.planGoal],
    ["finish", els.planFinish],
    ["pace", els.planPace],
    ["raceDate", els.planRaceDate],
    ["level", els.planLevel],
    ["injury", els.planInjury],
    ["readiness", els.planReadiness],
    ["days", els.planDays],
    ["weeks", els.planWeeks],
    ["weeklyKm", els.planWeeklyKm],
    ["longRun", els.planLongRun],
    ["longRunDay", els.planLongRunDay],
    ["priority", els.planPriority],
    ["intensity", els.planIntensity],
  ];
}

function loadPlanSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(PLAN_KEY) || "{}");
    getPlanControls().forEach(([key, control]) => {
      if (control && stored[key]) {
        control.value = normalizeControlValue(control, stored[key]);
      }
    });
    state.trainingRaceKey = stored.trainingRaceKey || "";
    state.planWeek = Number(stored.planWeek) || 1;
  } catch {
    state.trainingRaceKey = "";
    state.planWeek = 1;
  }
}

function savePlanSettings() {
  const payload = getPlanControls().reduce((acc, [key, control]) => {
    if (control) {
      acc[key] = control.value;
    }
    return acc;
  }, {});
  payload.trainingRaceKey = state.trainingRaceKey;
  payload.planWeek = state.planWeek;
  localStorage.setItem(PLAN_KEY, JSON.stringify(payload));
}

function planProgressSignature(plan) {
  return [
    plan.athleteName,
    plan.goalProfile?.key || plan.goalProfile?.title,
    plan.raceDateInput || "no-date",
    plan.weekCount,
    formatDuration(plan.targetFinish),
    formatPace(plan.racePace),
    plan.dayCount,
  ].join("|");
}

function loadPlanProgress(signature) {
  try {
    const stored = JSON.parse(localStorage.getItem(PLAN_PROGRESS_KEY) || "{}");
    if (stored.signature !== signature) {
      state.completedPlanWeeks = new Set();
      return state.completedPlanWeeks;
    }
    state.completedPlanWeeks = new Set((stored.completedWeeks || []).map(Number).filter(Boolean));
  } catch {
    state.completedPlanWeeks = new Set();
  }
  return state.completedPlanWeeks;
}

function savePlanProgress(signature) {
  localStorage.setItem(PLAN_PROGRESS_KEY, JSON.stringify({
    signature,
    completedWeeks: [...state.completedPlanWeeks].sort((a, b) => a - b),
    updatedAt: new Date().toISOString(),
  }));
}

function normalizePlanFeedbackEntry(entry) {
  const week = clampNumber(Number(entry?.week) || 0, 0, 20);
  if (!week) {
    return null;
  }
  return {
    week,
    actualKm: Math.max(0, Number(entry?.actualKm) || 0),
    longRunKm: Math.max(0, Number(entry?.longRunKm) || 0),
    pain: clampNumber(Number(entry?.pain) || 0, 0, 10),
    sleepHours: clampNumber(Number(entry?.sleepHours) || 0, 0, 12),
    completion: ["full", "partial", "missed"].includes(entry?.completion) ? entry.completion : "partial",
    updatedAt: entry?.updatedAt || new Date().toISOString(),
  };
}

function loadPlanFeedback(signature) {
  try {
    const stored = JSON.parse(localStorage.getItem(PLAN_FEEDBACK_KEY) || "{}");
    if (stored.signature !== signature) {
      state.planFeedback = [];
      return state.planFeedback;
    }
    state.planFeedback = (stored.entries || [])
      .map(normalizePlanFeedbackEntry)
      .filter(Boolean)
      .sort((a, b) => a.week - b.week);
  } catch {
    state.planFeedback = [];
  }
  return state.planFeedback;
}

function savePlanFeedback(signature) {
  localStorage.setItem(PLAN_FEEDBACK_KEY, JSON.stringify({
    signature,
    entries: state.planFeedback,
    updatedAt: new Date().toISOString(),
  }));
}

function feedbackEntryForWeek(entries, week) {
  return entries.find((entry) => entry.week === week) || null;
}

function feedbackAdjustmentFor(plan, feedback) {
  if (!feedback) {
    return null;
  }
  const previousWeek = plan.weeklyBlocks[feedback.week - 1];
  const plannedKm = previousWeek?.weeklyKm || 0;
  const plannedLongRun = previousWeek?.longRunKm || 0;
  const kmRatio = plannedKm > 0 ? feedback.actualKm / plannedKm : 1;
  const longRunRatio = plannedLongRun > 0 ? feedback.longRunKm / plannedLongRun : 1;
  let factor = 1;
  let longRunFactor = 1;
  let qualityMode = "keep";
  let status = "依回饋維持";
  let note = "前一週回饋穩定，這週照原結構推進。";

  if (feedback.pain >= 7 || (feedback.completion === "missed" && kmRatio < 0.4)) {
    factor = 0.55;
    longRunFactor = 0.5;
    qualityMode = "remove";
    status = "停跑觀察";
    note = "前一週疼痛或失敗訊號過高，這週移除品質課，長跑與總量大幅下修。";
  } else if (feedback.pain >= 5 || feedback.sleepHours < 6 || kmRatio < 0.65 || feedback.completion === "missed") {
    factor = 0.78;
    longRunFactor = 0.72;
    qualityMode = "remove";
    status = "恢復降載";
    note = "前一週恢復不足或完成度偏低，這週改恢復導向，先把疲勞與疼痛壓下來。";
  } else if (feedback.pain >= 3 || feedback.sleepHours < 6.8 || kmRatio < 0.85 || longRunRatio < 0.8 || feedback.completion === "partial") {
    factor = 0.9;
    longRunFactor = 0.85;
    qualityMode = "reduced";
    status = "保守維持";
    note = "前一週只有部分完成，這週保留課表骨架，但重點課與長跑都會收一點。";
  } else if (feedback.pain <= 2 && feedback.sleepHours >= 7.2 && kmRatio >= 0.95 && longRunRatio >= 0.9 && feedback.completion === "full") {
    factor = plan.intensity === "push" && plan.priority === "pb" ? 1.04 : 1.02;
    longRunFactor = 1.02;
    qualityMode = "keep";
    status = "小幅推進";
    note = "前一週吸收狀況不錯，這週只小幅推進，不會同時暴增總量和刺激。";
  }

  return {
    source: "feedback",
    previousWeek: feedback.week,
    status,
    note,
    factor,
    longRunFactor,
    qualityMode,
    actualKm: feedback.actualKm,
    plannedKm,
    actualLongRunKm: feedback.longRunKm,
    plannedLongRun,
    pain: feedback.pain,
    sleepHours: feedback.sleepHours,
    completion: feedback.completion,
  };
}

function weekAdjustmentFor(plan, completedWeeks, feedbackEntries) {
  if (plan.selectedWeek <= 1) {
    return {
      source: "initial",
      status: "首週建立節奏",
      note: "先把出門頻率與輕鬆跑完成度跑穩，不急著追配速。",
      factor: 1,
      longRunFactor: 1,
      qualityMode: "keep",
    };
  }
  const feedback = feedbackAdjustmentFor(plan, feedbackEntryForWeek(feedbackEntries, plan.selectedWeek - 1));
  if (feedback) {
    return feedback;
  }
  if (completedWeeks.has(plan.selectedWeek - 1)) {
    return {
      source: "completion",
      status: "上週已完成",
      note: "本週可以照原計畫推進；若疲勞偏高，重點課保留但總量降 10%。",
      factor: 1,
      longRunFactor: 1,
      qualityMode: "keep",
    };
  }
  return {
    source: "completion",
    status: "上週未完成",
    note: "本週自動降載約 10%，先補回規律與恢復，不把漏掉的課硬塞回來。",
    factor: 0.9,
    longRunFactor: 0.88,
    qualityMode: "reduced",
  };
}

function adjustedTrainingWeek(week, adjustment) {
  if (!week || adjustment.factor === 1) {
    return week;
  }
  const direction = adjustment.factor < 1 || (adjustment.longRunFactor || adjustment.factor) < 1 ? "恢復調整" : "推進調整";
  return {
    ...week,
    weeklyKm: Math.max(1, Math.round(week.weeklyKm * adjustment.factor)),
    longRunKm: Math.max(1, Math.round(week.longRunKm * (adjustment.longRunFactor || adjustment.factor))),
    focus: `${week.focus}，${direction}`,
  };
}

function updatePlanFeedbackForm(plan, feedbackEntries, adjustment) {
  if (!els.planFeedbackWeek) {
    return;
  }
  const suggestedWeek = clampNumber(plan.selectedWeek <= 1 ? 1 : plan.selectedWeek - 1, 1, plan.weekCount);
  const currentWeek = document.activeElement === els.planFeedbackWeek
    ? clampNumber(Number(els.planFeedbackWeek.value) || suggestedWeek, 1, plan.weekCount)
    : suggestedWeek;
  const activeFeedback = feedbackEntryForWeek(feedbackEntries, currentWeek);

  els.planFeedbackWeek.max = String(plan.weekCount);
  els.planFeedbackWeek.value = String(currentWeek);
  els.planFeedbackKm.value = activeFeedback ? String(activeFeedback.actualKm) : "";
  els.planFeedbackLongRun.value = activeFeedback ? String(activeFeedback.longRunKm) : "";
  els.planFeedbackPain.value = activeFeedback ? String(activeFeedback.pain) : "0";
  els.planFeedbackSleep.value = activeFeedback ? String(activeFeedback.sleepHours) : "";
  els.planFeedbackCompletion.value = activeFeedback?.completion || "full";

  if (!els.planFeedbackStatus) {
    return;
  }
  if (adjustment?.source === "feedback") {
    const completionText = {
      full: "大致完成",
      partial: "完成一部分",
      missed: "明顯沒完成",
    }[adjustment.completion] || "有回饋";
    els.planFeedbackStatus.textContent = `已套用第 ${adjustment.previousWeek} 週回饋：${adjustment.status}。完成度 ${completionText}，疼痛 ${adjustment.pain}/10，睡眠 ${adjustment.sleepHours} 小時；這週會依此自動調整。`;
    return;
  }
  if (activeFeedback) {
    els.planFeedbackStatus.textContent = `已儲存第 ${activeFeedback.week} 週回饋，但目前檢視的不是它的下一週。切到第 ${activeFeedback.week + 1} 週，就會看到自動調整結果。`;
    return;
  }
  els.planFeedbackStatus.textContent = "尚未儲存每週回饋；目前只會用課表完成標記做基本調整。";
}

function readPlanFeedbackForm(plan) {
  const week = clampNumber(Number(els.planFeedbackWeek?.value) || (plan.selectedWeek > 1 ? plan.selectedWeek - 1 : 1), 1, plan.weekCount);
  return normalizePlanFeedbackEntry({
    week,
    actualKm: Number(els.planFeedbackKm?.value) || 0,
    longRunKm: Number(els.planFeedbackLongRun?.value) || 0,
    pain: Number(els.planFeedbackPain?.value) || 0,
    sleepHours: Number(els.planFeedbackSleep?.value) || 0,
    completion: els.planFeedbackCompletion?.value || "partial",
    updatedAt: new Date().toISOString(),
  });
}

function savePlanFeedbackFromForm() {
  const plan = buildPlanSnapshot();
  const signature = planProgressSignature(plan);
  loadPlanFeedback(signature);
  const entry = readPlanFeedbackForm(plan);
  if (!entry || entry.actualKm <= 0 || entry.longRunKm < 0 || entry.sleepHours <= 0) {
    if (els.planFeedbackStatus) {
      els.planFeedbackStatus.textContent = "請先填完整：週次、實際跑量、最長跑與平均睡眠。";
    }
    return;
  }
  state.planFeedback = state.planFeedback.filter((item) => item.week !== entry.week);
  state.planFeedback.push(entry);
  state.planFeedback.sort((a, b) => a.week - b.week);
  savePlanFeedback(signature);

  if (entry.completion === "full") {
    state.completedPlanWeeks.add(entry.week);
  } else if (entry.completion === "missed") {
    state.completedPlanWeeks.delete(entry.week);
  }
  savePlanProgress(signature);
  state.planWeek = Math.min(plan.weekCount, entry.week + 1);
  savePlanSettings();
  renderPlan();
}

function clearPlanFeedbackFromForm() {
  const plan = buildPlanSnapshot();
  const signature = planProgressSignature(plan);
  loadPlanFeedback(signature);
  const week = clampNumber(Number(els.planFeedbackWeek?.value) || (plan.selectedWeek > 1 ? plan.selectedWeek - 1 : 1), 1, plan.weekCount);
  state.planFeedback = state.planFeedback.filter((item) => item.week !== week);
  savePlanFeedback(signature);
  renderPlan();
}

function normalizeControlValue(control, value) {
  return value;
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function optionRange(start, end) {
  return Array.from({ length: end - start + 1 }, (_, index) => {
    const value = start + index;
    return `<option value="${value}">${pad2(value)}</option>`;
  }).join("");
}

function setupDurationPickers() {
  if (!els.planFinishHour || !els.planPaceMinute) {
    return;
  }
  els.planFinishHour.innerHTML = optionRange(0, 12);
  els.planFinishMinute.innerHTML = optionRange(0, 59);
  els.planFinishSecond.innerHTML = optionRange(0, 59);
  els.planPaceMinute.innerHTML = optionRange(3, 12);
  els.planPaceSecond.innerHTML = optionRange(0, 59);
  syncDurationPickersFromInputs();
}

function setupResponsiveDefaults() {
  const raceFilters = document.querySelector(".race-filter-panel");
  const monthIndex = document.querySelector(".month-index-panel");
  if (typeof window.matchMedia !== "function") {
    return;
  }
  const compact = window.matchMedia("(max-width: 680px)").matches;
  if (raceFilters) {
    raceFilters.open = !compact;
  }
  // 月份索引的 summary 在 modern.css 已隱藏（改成橫向／側欄選擇列），收起就無法再展開
  if (monthIndex) {
    monthIndex.open = true;
  }
}

function syncDurationPickersFromInputs() {
  const finish = parseDurationParts(els.planFinish?.value || "1:05:00");
  const pace = parseDurationParts(els.planPace?.value || "6:30");
  if (els.planFinishHour) {
    els.planFinishHour.value = String(finish.hours);
    els.planFinishMinute.value = String(finish.minutes);
    els.planFinishSecond.value = String(finish.seconds);
  }
  if (els.planPaceMinute) {
    const paceMinutes = pace.hours * 60 + pace.minutes;
    els.planPaceMinute.value = String(clampNumber(paceMinutes || 6, 3, 12));
    els.planPaceSecond.value = String(pace.seconds);
  }
}

function updateDurationInputs() {
  if (els.planFinish) {
    els.planFinish.value = `${Number(els.planFinishHour?.value || 0)}:${pad2(els.planFinishMinute?.value || 0)}:${pad2(els.planFinishSecond?.value || 0)}`;
  }
  if (els.planPace) {
    els.planPace.value = `${Number(els.planPaceMinute?.value || 6)}:${pad2(els.planPaceSecond?.value || 0)}`;
  }
}

function getSelectedGoalProfile() {
  return planProfiles[els.planGoal?.value] || planProfiles["10k"];
}

function setFinishFromSeconds(seconds) {
  const safeSeconds = Math.round(clampNumber(Number(seconds) || 1, 1, 12 * 3600 + 59 * 60 + 59));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const rest = safeSeconds % 60;
  if (els.planFinishHour) {
    els.planFinishHour.value = String(hours);
    els.planFinishMinute.value = String(minutes);
    els.planFinishSecond.value = String(rest);
  }
  if (els.planFinish) {
    els.planFinish.value = `${hours}:${pad2(minutes)}:${pad2(rest)}`;
  }
}

function setPaceFromSeconds(seconds) {
  const safeSeconds = Math.round(clampNumber(Number(seconds) || 390, 3 * 60, 12 * 60 + 59));
  const minutes = Math.floor(safeSeconds / 60);
  const rest = safeSeconds % 60;
  if (els.planPaceMinute) {
    els.planPaceMinute.value = String(minutes);
    els.planPaceSecond.value = String(rest);
  }
  if (els.planPace) {
    els.planPace.value = `${minutes}:${pad2(rest)}`;
  }
}

function syncPaceFromFinish() {
  updateDurationInputs();
  const finishSeconds = parseDuration(els.planFinish?.value);
  const goalProfile = getSelectedGoalProfile();
  if (finishSeconds && goalProfile?.distanceKm) {
    setPaceFromSeconds(finishSeconds / goalProfile.distanceKm);
  }
}

function syncFinishFromPace() {
  updateDurationInputs();
  const paceSeconds = parsePace(els.planPace?.value);
  const goalProfile = getSelectedGoalProfile();
  if (paceSeconds && goalProfile?.distanceKm) {
    setFinishFromSeconds(paceSeconds * goalProfile.distanceKm);
  }
}

function parseDurationParts(value) {
  const parts = String(value || "").split(":").map(Number);
  if (parts.length === 3 && parts.every(Number.isFinite)) {
    return { hours: parts[0], minutes: parts[1], seconds: parts[2] };
  }
  if (parts.length === 2 && parts.every(Number.isFinite)) {
    return { hours: 0, minutes: parts[0], seconds: parts[1] };
  }
  return { hours: 0, minutes: 0, seconds: 0 };
}

function formatDateParts(dateText) {
  const [, year = "----", month = "--", day = "--"] =
    /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText) || [];
  const date = new Date(`${year}-${month}-${day}T00:00:00+08:00`);
  const weekday = Number.isNaN(date.getTime()) ? "" : weekdays[date.getDay()];
  return {
    year,
    month,
    monthLabel: monthNames[month] || `${month}月`,
    day,
    weekday,
    full: `${year}/${month}/${day}${weekday ? ` ${weekday}` : ""}`,
  };
}

function monthOf(race) {
  return race.race_date?.slice(5, 7) || "00";
}

function parseDistanceKm(value) {
  const match = String(value || "").match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

function formatDistanceNumber(km) {
  if (!Number.isFinite(km) || km <= 0) {
    return "";
  }
  return Number.isInteger(km) ? `${km}K` : `${km}K`;
}

function canonicalDistanceLabel(value) {
  const text = String(value || "").replace("公里", "K").replace(/km/gi, "K").replace(/\s+/g, "").trim();
  const km = parseDistanceKm(text);
  if (!km) {
    return text;
  }
  const distance = formatDistanceNumber(km);
  if (km > 43) {
    return `超馬（${distance}）`;
  }
  if (km >= 41.5) {
    return "全馬";
  }
  if (km > 21.8) {
    return `超半馬（${distance}）`;
  }
  if (km >= 20.5) {
    return "半馬";
  }
  return distance;
}

function maxDistanceKm(race) {
  return Math.max(0, ...(race.distances || []).map(parseDistanceKm));
}

function distanceBucket(race) {
  const maxDistance = maxDistanceKm(race);
  if (maxDistance > 43) {
    return "ultra";
  }
  if (maxDistance >= 41.5) {
    return "marathon";
  }
  if (maxDistance >= 20.5) {
    return "half";
  }
  if (maxDistance >= 10) {
    return "10k";
  }
  return "short";
}

function dateDiffDays(dateText) {
  if (!dateText) {
    return null;
  }
  const today = new Date(`${TODAY}T00:00:00+08:00`);
  const target = new Date(`${dateText}T00:00:00+08:00`);
  if (Number.isNaN(target.getTime())) {
    return null;
  }
  return Math.ceil((target - today) / 86400000);
}

function sameDate(a, b) {
  return Boolean(a && b && String(a).slice(0, 10) === String(b).slice(0, 10));
}

function hasSuspiciousRegistrationDates(race) {
  const opensAt = race.registration_opens_at || "";
  const deadline = race.registration_deadline || "";
  const note = `${race.registration_note || ""} ${race.verification_note || ""}`;
  if (sameDate(opensAt, deadline) && !/當日報名|現場報名|單日報名/.test(note)) {
    return true;
  }
  return Boolean(opensAt && deadline && String(opensAt).slice(0, 10) > String(deadline).slice(0, 10));
}

function raceDecisionText(race, registrationTarget) {
  const raceDays = dateDiffDays(race.race_date);
  const deadlineDays = dateDiffDays(race.registration_deadline);
  const displayStatus = getRegistrationDisplayStatus(race);
  const parts = [];

  if (raceDays !== null) {
    parts.push(raceDays >= 0 ? `距賽 ${raceDays} 天` : "賽事已過");
  }

  if (isCancelledRace(race)) {
    parts.push(race.registration_status || "活動停辦");
    parts.push(registrationTarget.url ? "查看公告" : "待補公告");
    return parts.join(" · ");
  }

  if (deadlineDays !== null) {
    if ((displayStatus === "報名中" || displayStatus === "即將截止") && deadlineDays > 0) {
      parts.push(`報名剩 ${deadlineDays} 天`);
    } else if ((displayStatus === "報名中" || displayStatus === "即將截止") && deadlineDays === 0) {
      parts.push("今天截止");
    } else if (displayStatus === "尚未開報") {
      parts.push("尚未開報");
    } else {
      parts.push("報名已截止");
    }
  } else {
    parts.push("截止待確認");
  }

  return parts.join(" · ");
}

function registrationBucket(race) {
  const deadlineDays = dateDiffDays(race.registration_deadline);
  const displayStatus = getRegistrationDisplayStatus(race);
  if (isHistoricalRace(race)) {
    return "history";
  }
  if (isCancelledRace(race) || displayStatus === "已截止") {
    return "closed";
  }
  if (displayStatus === "即將截止") {
    return "soon";
  }
  if (displayStatus === "報名中") {
    return "open";
  }
  return "unknown";
}

function getRegistrationDisplayStatus(race) {
  if (isCancelledRace(race)) {
    return race.registration_status || "停辦";
  }

  const opensDays = dateDiffDays(race.registration_opens_at);
  const deadlineDays = dateDiffDays(race.registration_deadline);
  const datesNeedCheck = hasSuspiciousRegistrationDates(race);

  if (deadlineDays !== null && deadlineDays < 0) {
    return "已截止";
  }

  if (opensDays !== null && !datesNeedCheck) {
    if (opensDays > 0) {
      return "尚未開報";
    }
    return deadlineDays !== null && deadlineDays <= 14 ? "即將截止" : "報名中";
  }

  const sourceStatus = race.registration_status || "";
  if (/報名中|開放|開跑|受理/.test(sourceStatus)) {
    return deadlineDays !== null && deadlineDays <= 14 ? "即將截止" : "報名中";
  }
  if (/截止|額滿/.test(sourceStatus)) {
    return deadlineDays !== null && deadlineDays >= 0 ? "即將截止" : "已截止";
  }
  return sourceStatus || "狀態待確認";
}

function getRegistrationStatusClass(race, status) {
  const raceDays = dateDiffDays(race.race_date);
  const deadlineDays = dateDiffDays(race.registration_deadline);

  if (isCancelledRace(race)) {
    return "status-cancelled";
  }
  if (raceDays !== null && raceDays < 0) {
    return "status-expired";
  }
  if (status === "報名中") {
    return deadlineDays !== null && deadlineDays <= 14 ? "status-soon" : "status-open";
  }
  if (status === "即將截止") {
    return "status-soon";
  }
  if (status === "已截止") {
    return "status-closed";
  }
  if (status === "尚未開報") {
    return "status-pending";
  }
  return "status-unknown";
}

function legacyRaceKey(race) {
  return race.race_id || `${race.race_name}|${race.race_date}`;
}

function announcementRaceKey(race) {
  return `${race.race_name || ""}|${race.race_date || ""}|${race.race_county || ""}`;
}

function getRaceKey(race) {
  return `r:${shortHash(legacyRaceKey(race))}`;
}

function raceDomId(race) {
  return `race-${getRaceKey(race).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function matchesAnnouncementRaceKey(race, targetRace) {
  return [
    getRaceKey(race),
    legacyRaceKey(race),
    announcementRaceKey(race),
  ].includes(targetRace);
}

function migrateRaceFavorites() {
  let changed = false;
  state.races.forEach((race) => {
    const legacyKey = legacyRaceKey(race);
    const compactKey = getRaceKey(race);
    if (state.favorites.has(legacyKey)) {
      state.favorites.delete(legacyKey);
      state.favorites.add(compactKey);
      changed = true;
    }
  });
  if (changed) {
    saveFavorites();
  }
}

function sortRaceForBoard(a, b) {
  const aUpcoming = String(a.race_date) >= TODAY;
  const bUpcoming = String(b.race_date) >= TODAY;
  if (aUpcoming !== bUpcoming) {
    return aUpcoming ? -1 : 1;
  }
  return aUpcoming
    ? String(a.race_date).localeCompare(String(b.race_date))
    : String(b.race_date).localeCompare(String(a.race_date));
}

function isHistoricalRace(race) {
  const raceDays = dateDiffDays(race.race_date);
  return raceDays !== null && raceDays < -30;
}

function isFavorite(race, favorites = state.favorites) {
  return favorites.has(getRaceKey(race)) || favorites.has(legacyRaceKey(race));
}

function isRegisteredRace(race) {
  return state.registeredRaces.has(getRaceKey(race));
}

function isTrackedRace(race) {
  return isFavorite(race) || isRegisteredRace(race);
}

function matchesRaceFavoritesFilter(race) {
  if (!state.favoritesOnly) {
    return true;
  }
  const shared = state.sharedFavorites.races;
  return shared ? isFavorite(race, shared) : isTrackedRace(race);
}

function isSourceLink(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.endsWith("running.biji.co");
  } catch {
    return true;
  }
}

function getRegistrationLink(race) {
  for (const value of [race.registration_link, race.official_event_url]) {
    const link = value || "";
    if (link && !isSourceLink(link)) {
      return link;
    }
  }
  return "";
}

function hasLiveRegistrationEvidence(race) {
  if (getRegistrationLink(race)) {
    return true;
  }
  return dateDiffDays(race.registration_opens_at) !== null || dateDiffDays(race.registration_deadline) !== null;
}

function isCancelledRace(race) {
  return Boolean(race.cancellation_notice || race.cancellation_notice_url);
}

function getRegistrationTarget(race) {
  const officialLink = getRegistrationLink(race);
  if (officialLink) {
    return { url: officialLink, label: isCancelledRace(race) ? "停辦公告" : "報名網站", kind: "official" };
  }

  const detailLink = race.detail_url || race.source_url || "";
  if (detailLink) {
    return { url: detailLink, label: isCancelledRace(race) ? "停賽資訊" : "賽事資訊", kind: "detail" };
  }

  return { url: "", label: "待補連結", kind: "missing" };
}

function formatShortDate(dateText) {
  const date = formatDateParts(dateText);
  return date.month !== "--" && date.day !== "--" ? `${date.month}/${date.day}` : "";
}

function addDays(dateText, days) {
  const date = new Date(`${dateText}T00:00:00+08:00`);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatIcsDate(dateText) {
  return dateText.replaceAll("-", "");
}

function escapeIcsText(value) {
  return String(value ?? "")
    .replaceAll("\\", "\\\\")
    .replaceAll("\n", "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
}

function hasText(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

function firstText(...values) {
  return values.find((value) => hasText(value)) || "";
}

function venueForRace(race) {
  return firstText(race.venue, race.start_location, race.location, race.race_location);
}

function mapQueryForRace(race, venue = venueForRace(race)) {
  const query = [venue, race.race_county].filter(hasText).join(" ");
  return query ? `https://maps.google.com/?q=${query.trim().replace(/\s+/g, "+")}` : "";
}

function normalizeStartTimeItems(value) {
  if (!value) {
    return [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (typeof item === "string") {
        return item.trim() ? [item.trim()] : [];
      }
      if (item && typeof item === "object") {
        const distance = firstText(item.distance, item.group, item.name, item.label);
        const time = firstText(item.time, item.start_time, item.starts_at, item.value);
        return distance || time ? [{ distance, time }] : [];
      }
      return [];
    });
  }
  if (typeof value === "object") {
    return Object.entries(value).flatMap(([distance, time]) => {
      if (!hasText(time)) {
        return [];
      }
      return [{ distance: String(distance).trim(), time: String(time).trim() }];
    });
  }
  return String(value)
    .split(/[、；;,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map(parseStartTimeText);
}

function getStartTimeItems(race) {
  return normalizeStartTimeItems(firstText(race.start_times, race.distance_start_times, race.wave_start_times, race.start_time, race.event_time));
}

function parseStartTimeText(text) {
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return { distance: "", time: "" };
  }
  const timeMatch = cleaned.match(/([01]?\d|2[0-3])[:：][0-5]\d/);
  const time = timeMatch ? timeMatch[0].replace("：", ":") : "";
  let distance = time
    ? cleaned
        .slice(0, timeMatch.index)
        .replace(/\s*(?:起跑|鳴槍|出發)\s*$/u, "")
        .trim()
    : cleaned.replace(/[）)]?\s*(?:起跑|鳴槍|出發)\s*$/u, "").trim();
  if (!/[（(]/.test(distance)) {
    distance = distance.replace(/\s*[）)]$/u, "").trim();
  }
  distance = distance
    .replace(/[（(]\s*/g, "（")
    .replace(/\s*[）)]/g, "）")
    .replace(/\s+（/g, "（");
  return { distance: normalizeStartDistanceLabel(distance), time };
}

function normalizeStartDistanceLabel(value) {
  let label = String(value || "").trim();
  if (!label) {
    return "";
  }
  label = label.replace(/\bKM\b/gi, "K").replace(/\bkm\b/g, "K");

  const duplicate = label.match(/^(.+?)（\s*(\d+(?:\.\d+)?)\s*K\s*）$/i);
  if (duplicate) {
    const outerKm = parseDistanceKm(duplicate[1]);
    const innerKm = Number(duplicate[2]);
    if (outerKm && Math.abs(outerKm - innerKm) < 0.01) {
      return canonicalDistanceLabel(duplicate[1]);
    }
  }

  const semanticLabels = ["全馬", "半馬", "超馬", "超半馬", "挑戰組", "健康組", "健走組", "健跑組", "休閒組", "親子組", "身視障組"];
  if (semanticLabels.some((semantic) => label.includes(semantic))) {
    return label;
  }

  return canonicalDistanceLabel(label);
}

function displayStartGroupLabel(value) {
  const label = normalizeStartDistanceLabel(value);
  const match = label.match(/^(.+?)（\s*(\d+(?:\.\d+)?)\s*K\s*）$/i);
  if (!match) {
    return label;
  }

  const group = match[1].trim();
  const publishedKm = Number(match[2]);
  const standardGroup = [
    [/全(?:程)?馬|馬拉松組/u, 42.195],
    [/半(?:程)?馬/u, 21.0975],
  ].find(([pattern]) => pattern.test(group));
  // 全馬／半馬是跑者已熟悉的標準語意；只有官方距離偏離標準組別時才補回數字。
  return standardGroup && Math.abs(publishedKm - standardGroup[1]) <= 0.25 ? group : label;
}

function startTimeText(item) {
  if (typeof item === "string") {
    const parsed = parseStartTimeText(item);
    return [parsed.distance, parsed.time].filter(Boolean).join(" ");
  }
  return [displayStartGroupLabel(item.distance), item.time].filter(Boolean).join(" ");
}

function formatStartTimes(race, fallback = "官方尚未提供各距離開跑時間") {
  const items = getStartTimeItems(race);
  return items.length ? items.map(startTimeText).join("、") : fallback;
}

function renderStartTimes(race) {
  const items = getStartTimeItems(race);
  if (!items.length) {
    return "";
  }
  const rows = items.map((item) => {
    const parsed = typeof item === "string" ? parseStartTimeText(item) : item;
    const distance = displayStartGroupLabel(parsed.distance) || "賽事";
    const time = parsed.time || "待確認";
    return `<li><span class="start-distance">${escapeHtml(distance)}</span><span class="start-time">${escapeHtml(time)}</span></li>`;
  });
  // Some sources only publish start times for some distance categories.
  // Rather than trying to numerically reconcile against race.distances
  // (semantic labels like "半馬" carry no digit, and near-equal distances
  // like 22.5K/23K are genuinely different course markings — both make
  // false "missing" positives too common), just note it's partial when the
  // published count is clearly short of the offered distance count.
  const distanceCount = (race.distances || []).length;
  const note = distanceCount > items.length
    ? `<li class="start-time-note">其餘距離時間請見官網</li>`
    : "";
  return `<ul class="start-time-list">${rows.join("")}${note}</ul>`;
}

function compactStandardRaceDistance(value) {
  return String(value || "").replace(/(\d+(?:\.\d+)?)\s*(?:km|k)\b/gi, (match, rawDistance) => {
    const distance = Number(rawDistance);
    if (Math.abs(distance - 42.195) <= 0.25) return "全馬";
    if (Math.abs(distance - 21.0975) <= 0.25) return "半馬";
    return `${rawDistance}K`;
  });
}

function normalizedFactBulletItems(value, label = "") {
  const rawItems = String(value || "")
    .split(/[、；]/)
    .map((part) => part.trim())
    .filter(Boolean);
  const items = [];
  const seen = new Set();
  let chipDeposit = "";

  rawItems.forEach((rawItem) => {
    let item = compactStandardRaceDistance(rawItem);
    if (label === "費用") {
      const depositMatch = item.match(/^晶片押金\s*(?:各\s*)?([\d,]+)\s*元$/);
      if (depositMatch) {
        chipDeposit = depositMatch[1];
        item = `晶片押金各${chipDeposit}元`;
      } else if (chipDeposit && new RegExp(`^${chipDeposit.replace(/,/g, "[,]?")}\\s*元$`).test(item)) {
        return;
      }
    }
    const key = item.replace(/\s+/g, "");
    if (key && !seen.has(key)) {
      seen.add(key);
      items.push(item);
    }
  });
  return items;
}

function renderFactBulletList(value, label) {
  const items = normalizedFactBulletItems(value, label);
  if (items.length <= 1) {
    return escapeHtml(items[0] || value || "");
  }
  return `<ul class="fact-bullet-list">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function feeMatrixItems(value) {
  const normalized = normalizedFactBulletItems(value, "費用");
  const matrixItems = [];
  const remainder = [];

  String(value || "").split(/[；;]/u).map((item) => item.trim()).filter(Boolean).forEach((segment) => {
    const sharedPriceMatch = segment.match(/^(.+?)\s*各\s*((?:NT\$?|\$)?[\d,]+(?:[-~～][\d,]+)?元)[。.]?$/iu);
    if (sharedPriceMatch && !isFeeNote(segment)) {
      sharedPriceMatch[1].split(/[、，,]/u).map((group) => group.trim()).filter(Boolean).forEach((group) => {
        matrixItems.push(`${group} ${sharedPriceMatch[2]}`);
      });
      return;
    }
    const schemeMatch = segment.match(/^(.+?)[：:]\s*(.+)$/u);
    if (!schemeMatch) {
      remainder.push(segment);
      return;
    }
    const [, scheme, amountsText] = schemeMatch;
    const amounts = amountsText.split("、").map((item) => item.trim()).filter(Boolean).map((item) => {
      const match = item.match(/^(.+?)\s+((?:NT\$?|\$)?[\d,]+元)$/iu);
      return match ? { group: match[1], amount: match[2] } : null;
    });
    if (amounts.length < 2 || amounts.some((item) => !item)) {
      remainder.push(segment);
      return;
    }
    amounts.forEach(({ group, amount }) => matrixItems.push(`${group}（${scheme}）${amount}`));
  });

  return matrixItems.length ? [...matrixItems, ...normalizedFactBulletItems(remainder.join("；"), "費用")] : normalized;
}

function renderFactDataTable(headers, rows, notes = []) {
  const head = headers.map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join("");
  const body = rows.map((row) => `<tr><th scope="row">${escapeHtml(row[0])}</th>${row.slice(1).map((cell) => `<td>${escapeHtml(cell || "—")}</td>`).join("")}</tr>`).join("");
  const note = notes.length ? `<p class="fee-matrix-note">${escapeHtml(notes.join("、"))}</p>` : "";
  return `<div class="fee-matrix-wrap"><table class="fee-matrix"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${note}</div>`;
}

function isFeeNote(item) {
  return /晶片|押金|行政處理費|運費|接駁|備註|另收|另有調整/u.test(item);
}

function factGroupHeader(rows) {
  return rows.length && rows.every((row) => /^\d+(?:\.\d+)?\s*(?:K|KM|公里)$/iu.test(String(row[0] || "").trim())) ? "距離" : "組別";
}

function renderFees(value) {
  const items = feeMatrixItems(value);
  const ratePattern = /^(.+?)（(.+?)）\s*([^\s]+元)[。.]?$/;
  const simpleRatePattern = /^(.+?)(?<![\d,])\s*((?:NT\$?|\$)?[\d,]+(?:[-~～][\d,]+)?元)[。.]?$/iu;
  const rates = new Map();
  const channels = [];
  const simpleRates = [];
  const notes = [];

  items.forEach((item) => {
    const match = item.match(ratePattern);
    if (!match) {
      const simpleMatch = item.match(simpleRatePattern);
      if (simpleMatch && !isFeeNote(item)) {
        simpleRates.push([simpleMatch[1].trim(), simpleMatch[2]]);
      } else {
        notes.push(item);
      }
      return;
    }
    const [, group, channel, amount] = match;
    if (!rates.has(group)) rates.set(group, {});
    rates.get(group)[channel] = amount;
    if (!channels.includes(channel)) channels.push(channel);
  });

  if (rates.size >= 2 && channels.length >= 2) {
    const headers = channels.map((channel) => ({
      "友善共融／陪跑": "友善",
    }[channel] || channel));
    const rows = [...rates.entries()].map(([group, amounts]) => [group, ...channels.map((channel) => amounts[channel] || "—")]);
    return renderFactDataTable([factGroupHeader(rows), ...headers], rows, notes);
  }
  if (simpleRates.length >= 2) {
    return renderFactDataTable([factGroupHeader(simpleRates), "費用"], simpleRates, notes);
  }
  return renderFactBulletList(value, "費用");
}

function renderQuota(value) {
  const notes = [];
  const rows = [];
  String(value || "").split(/[；;]/u).map((item) => item.trim()).filter(Boolean).forEach((segment) => {
    const totalMatch = segment.match(/^(總名額\s*[\d,]+\s*(?:人|名))\s*[：:]\s*(.+)$/u);
    if (totalMatch) {
      notes.push(totalMatch[1].replace(/\s+/g, ""));
      segment = totalMatch[2];
    }
    const eachMatch = segment.match(/^(.+?)\s*各\s*([\d,]+)\s*(人|名)[。.]?$/u);
    if (eachMatch) {
      eachMatch[1].split(/[、，,]/u).map((group) => group.trim()).filter(Boolean).forEach((group) => rows.push([group, `${eachMatch[2]}${eachMatch[3]}`]));
      return;
    }
    segment.split(/[、，]/u).map((item) => item.trim()).filter(Boolean).forEach((item) => {
      const match = item.match(/^(.+?)(?<![\d,])([\d,]+)\s*(人|名)(.*)$/u);
      if (!match) {
        notes.push(item);
        return;
      }
      rows.push([match[1].trim(), `${match[2]}${match[3]}${String(match[4] || "").replace(/[。.]+$/u, "")}`]);
    });
  });
  return rows.length >= 2 ? renderFactDataTable([factGroupHeader(rows), "名額"], rows, notes) : renderFactBulletList(value, "名額");
}

function factClassFor(label) {
  const classMap = {
    地點: "fact-venue",
    開跑: "fact-start-times",
    費用: "fact-fees",
    名額: "fact-capacity",
    天氣: "fact-weather",
    主辦: "fact-organizer",
    協辦: "fact-coorganizer",
  };
  return classMap[label] || "fact-generic";
}

const ICON_PATHS = {
  pin: '<path d="M12 21s-7-5.686-7-11a7 7 0 1 1 14 0c0 5.314-7 11-7 11z"/><circle cx="12" cy="10" r="2.4"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-2.5 4L16 12H5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5l3 2.5"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="2.5"/><path d="M4 10h16"/><path d="M8 3v4"/><path d="M16 3v4"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M9.3 15.3c.4 1 1.4 1.6 2.6 1.6 1.6 0 2.6-.8 2.6-1.9 0-2.6-5.2-1-5.2-3.7 0-1.1 1-1.9 2.6-1.9 1.1 0 2.1.5 2.6 1.5"/><path d="M12 6.6v10.8"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M2.3 20c0-3.3 3-6 6.7-6s6.7 2.7 6.7 6"/><circle cx="17" cy="9" r="2.3"/><path d="M15.2 14.3c2.7.6 4.6 2.7 4.6 5.7"/>',
  link: '<path d="M9 15l6-6"/><path d="M14 6l1.3-1.3a4 4 0 1 1 5.7 5.7L19.7 12"/><path d="M10 18l-1.3 1.3a4 4 0 1 1-5.7-5.7L4.3 12"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01"/><path d="M11 11.5h1v5h1"/>',
  clipboard: '<rect x="7" y="4" width="10" height="16" rx="2"/><path d="M9.5 4V3.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V4"/><path d="M9.5 10.5h5"/><path d="M9.5 14h5"/>',
  arrow: '<path d="M5 12h13"/><path d="M13 6l6 6-6 6"/>',
};

function icon(name) {
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ""}</svg>`;
}

const FACT_ICONS = {
  地點: "pin",
  開跑: "clock",
  費用: "coin",
  名額: "users",
  主辦: "flag",
  協辦: "users",
  天氣: "info",
};

function sourceLabelForRace(race) {
  return firstText(race.source_platform, race.source, "資料來源待確認");
}

function weatherSummaryForRace(race) {
  const forecast = race.weather_forecast;
  if (!forecast || typeof forecast !== "object") {
    return "";
  }
  if (forecast.forecast_for && race.race_date && forecast.forecast_for !== race.race_date) {
    return "";
  }
  return firstText(forecast.summary, forecast.text);
}

// 收合列上直接看得到的精簡天氣，例：「多雲 21-33°C · 降雨 8%」
function weatherChipForRace(race) {
  if (!weatherSummaryForRace(race)) {
    return "";
  }
  const forecast = race.weather_forecast;
  const min = Number(forecast.temperature_min_c);
  const max = Number(forecast.temperature_max_c);
  const rain = Number(forecast.precipitation_probability_max);
  const condition = String(forecast.summary || "").split("，")[1] || "";
  const parts = [
    [condition, Number.isFinite(min) && Number.isFinite(max) ? `${Math.round(min)}-${Math.round(max)}°C` : ""].filter(Boolean).join(" "),
    Number.isFinite(rain) ? `降雨 ${Math.round(rain)}%` : "",
  ].filter(Boolean);
  return parts.length ? `天氣 ${parts.join(" · ")}` : "";
}

function buildCalendarDetails(race) {
  const registrationTarget = getRegistrationTarget(race);
  const distances = (race.distances || []).join(" / ");
  const venue = venueForRace(race);
  const organizerRaw = race.organizer || race.host || race.organizer_name || "";
  const organizer = /同意|責任|危險性|免責|隱私政策|活動規程|個人資料保護法|隱私權政策|個資法/.test(organizerRaw) ? "" : organizerRaw;
  const fees = race.fees || race.fee || race.registration_fee || "";
  const quota = race.quota || race.participant_limit || "";
  const verifiedAt = race.verified_at || race.last_verified_at || race.data_verified_at || "";
  const startTimes = formatStartTimes(race);
  const mapLink = mapQueryForRace(race, venue);
  const sourceLabel = sourceLabelForRace(race);
  const weather = weatherSummaryForRace(race);
  const description = [
    `縣市：${race.race_county || "待確認"}`,
    venue ? `地點：${venue}` : "",
    mapLink ? `導航：${mapLink}` : "",
    `距離：${distances || "待確認"}`,
    `開跑時間：${startTimes}`,
    `難度：${race.difficulty || "待確認"}`,
    weather ? `賽事天氣：${weather}` : "",
    organizer ? `主辦：${organizer}` : "",
    fees ? `費用：${fees}` : "",
    quota ? `名額：${quota}` : "",
    `報名狀態：${race.registration_status || "待確認"}`,
    `開報：${race.registration_opens_at || "待確認"}`,
    `截止：${race.registration_deadline || "待確認"}`,
    verifiedAt ? `資料查證：${verifiedAt}` : "",
    sourceLabel ? `資料來源：${sourceLabel}` : "",
    registrationTarget.url ? `${registrationTarget.label}：${registrationTarget.url}` : "報名網站：待補連結",
    !registrationTarget.url && race.facebook_search_url ? `臉書搜尋：${race.facebook_search_url}` : "",
  ].filter(Boolean).join("\n");

  return {
    title: race.race_name || "路跑賽事",
    start: race.race_date,
    end: addDays(race.race_date, 1),
    location: venue || race.race_county || "",
    description,
  };
}

function buildCalendarEvent(race) {
  const details = buildCalendarDetails(race);
  const start = formatIcsDate(details.start);
  const end = formatIcsDate(details.end);

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Runner Plaza//Race Board//ZH-TW",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(getRaceKey(race))}@runner-plaza`,
    `DTSTAMP:${formatIcsDate(TODAY)}T000000Z`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${escapeIcsText(details.title)}`,
    `LOCATION:${escapeIcsText(details.location)}`,
    `DESCRIPTION:${escapeIcsText(details.description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

function buildGoogleCalendarUrl(race) {
  const details = buildCalendarDetails(race);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: details.title,
    dates: `${formatIcsDate(details.start)}/${formatIcsDate(details.end)}`,
    details: details.description,
    location: details.location,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

async function copyCalendarDetails(race) {
  const details = buildCalendarDetails(race);
  const text = [
    details.title,
    `日期：${details.start}`,
    details.location ? `地點：${details.location}` : "",
    details.description,
  ].filter(Boolean).join("\n");
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
}

function slugifyFileName(value) {
  return String(value || "race")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, "-")
    .slice(0, 80);
}

function downloadCalendarEvent(race) {
  const ics = buildCalendarEvent(race);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${race.race_date}-${slugifyFileName(race.race_name)}.ics`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function downloadTextFile(filename, content, type = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function goalFromRace(race) {
  const maxDistance = maxDistanceKm(race);
  if (maxDistance >= 42) {
    return "marathon";
  }
  if (maxDistance >= 21) {
    return "half";
  }
  if (maxDistance >= 10) {
    return "10k";
  }
  return "5k";
}

function useRaceForTraining(race) {
  const goalMap = { marathon: "full", half: "half", "10k": "5k10k", "5k": "5k10k" };
  const params = new URLSearchParams();
  params.set("goal", goalMap[goalFromRace(race)] || "half");
  if (race.race_date) {
    params.set("date", race.race_date);
  }
  window.location.href = `trainer.html?${params.toString()}`;
}

function getVisibleRaces() {
  return getBoardRaces();
}

function getBoardRaces() {
  const query = state.query.trim().toLowerCase();
  return state.races.filter((race) => {
    const matchesCounty = state.county === "all" || race.race_county === state.county;
    const matchesDifficulty = state.difficulty === "all" || race.difficulty === state.difficulty;
    const matchesRegistration = state.registration === "all" || registrationBucket(race) === state.registration;
    const matchesDistance = state.distance === "all" || distanceBucket(race) === state.distance || (state.distance === "marathon" && ["marathon", "ultra"].includes(distanceBucket(race)));
    const matchesMonth = state.month === "all" || monthOf(race) === state.month;
    const matchesFavorite = matchesRaceFavoritesFilter(race);
    const haystack = [
      race.race_name,
      race.race_county,
      race.difficulty,
      race.registration_status,
      race.race_date,
      ...(race.distances || []),
    ]
      .join(" ")
      .toLowerCase();
    return (
      matchesCounty &&
      matchesDifficulty &&
      matchesRegistration &&
      matchesDistance &&
      matchesMonth &&
      matchesFavorite &&
      (!query || haystack.includes(query))
    );
  }).sort(sortRaceForBoard);
}

function renderRaceCard(race) {
  const key = getRaceKey(race);
  const date = formatDateParts(race.race_date);
  const distances = (race.distances || ["距離待確認"]).join(" / ");
  const status = getRegistrationDisplayStatus(race);
  const statusClass = getRegistrationStatusClass(race, status);
  const difficulty = race.difficulty || "初級";
  const cls = difficultyClass[difficulty] || "";
  const registrationTarget = getRegistrationTarget(race);
  const note = race.registration_note || "未提供官方報名連結，待人工補連結";
  const opensAt = formatShortDate(race.registration_opens_at) || "待確認";
  const deadline = formatShortDate(race.registration_deadline) || "待確認";
  const datesNeedCheck = hasSuspiciousRegistrationDates(race);
  const scheduleOpenText = datesNeedCheck ? "待查證" : opensAt;
  const deadlineDaysNum = dateDiffDays(race.registration_deadline);
  const closingSoon = !isCancelledRace(race) && !datesNeedCheck && deadlineDaysNum !== null && deadlineDaysNum >= 0 && deadlineDaysNum <= 7;
  const favorite = isFavorite(race);
  const registered = isRegisteredRace(race);
  const decision = raceDecisionText(race, registrationTarget);
  const cancelled = isCancelledRace(race);
  const raceDays = dateDiffDays(race.race_date);
  const expired = raceDays !== null && raceDays < 0;
  const registeredRaceSoon = registered && raceDays !== null && raceDays >= 0 && raceDays < 7;
  const registeredRaceToday = registeredRaceSoon && raceDays === 0;
  const canPlanTraining = !cancelled && raceDays !== null && raceDays >= 0;
  const disabledTrainingLabel = cancelled ? "活動停辦" : "賽事已過";
  const venue = venueForRace(race);
  const mapLink = mapQueryForRace(race, venue);
  const startTimes = formatStartTimes(race, "");
  const weather = weatherSummaryForRace(race);
  const disclaimerText = /同意|責任|危險性|免責|隱私政策|活動規程|個人資料保護法|隱私權政策|個資法/;
  const organizerRaw = race.organizer || race.host || race.organizer_name || "";
  let organizer = disclaimerText.test(organizerRaw) ? "" : organizerRaw;
  const coOrganizerRaw = race.co_organizer || race.coorganizer || "";
  let coOrganizer = disclaimerText.test(coOrganizerRaw) ? "" : coOrganizerRaw;
  const organizationKey = (value) => String(value || "")
    .replace(/股份有限公司|有限公司/g, "")
    .replace(/[\s，,。．、/／()（）]/g, "")
    .toLowerCase();
  if (organizer && coOrganizer) {
    const organizerParts = organizer.split(/[、/／]/).map((item) => item.trim()).filter(Boolean);
    const coOrganizerKey = organizationKey(coOrganizer);
    const remainingOrganizerParts = organizerParts.filter((item) => organizationKey(item) !== coOrganizerKey);
    if (remainingOrganizerParts.length === 0) {
      coOrganizer = "";
    } else if (remainingOrganizerParts.length !== organizerParts.length) {
      organizer = remainingOrganizerParts.join("、");
    }
  }
  const fees = race.fees || race.registration_fee || "";
  const quota = race.quota || race.registration_quota || "";
  const verifiedAt = race.verified_at || race.last_verified_at || race.data_verified_at || "";
  const disappeared = Boolean(race.disappeared_at);
  const factItems = [
    startTimes ? { label: "開跑", value: startTimes } : null,
    fees ? { label: "費用", value: fees } : null,
    quota ? { label: "名額", value: quota } : null,
    weather ? { label: "天氣", value: weather } : null,
    organizer ? { label: "主辦", value: organizer } : null,
    coOrganizer ? { label: "協辦", value: coOrganizer } : null,
  ].filter(Boolean);
  const sourcePlatform = race.source_platform || race.source || "";
  const trustItems = [
    registrationTarget.kind === "official"
      ? ["官方直連", "trusted"]
      : registrationTarget.url
        ? ["公開資訊", "neutral"]
        : ["連結待補", "warning"],
    verifiedAt ? [`${formatShortDate(verifiedAt) || verifiedAt} 查證`, "verified"] : ["待查證", "warning"],
    sourcePlatform ? [`來源 ${sourcePlatform}`, "source"] : null,
  ].filter(Boolean);
  const detailLinks = [
    !registrationTarget.url && race.facebook_search_url
      ? `<a class="sub-link" href="${escapeHtml(race.facebook_search_url)}" target="_blank" rel="noreferrer">臉書</a>`
      : "",
    race.detail_url && registrationTarget.url !== race.detail_url
      ? `<a class="sub-link" href="${escapeHtml(race.detail_url)}" target="_blank" rel="noreferrer">活動詳情</a>`
      : "",
  ].filter(Boolean);

  // 版面 A（2026-11-17）：收合時一行摘要，報名按鈕與完整資訊收進「報名與詳細資訊」。
  const rowTags = [
    cancelled ? ["活動停辦", "warn"] : null,
    registered ? ["已報名", "ok"] : null,
    registered && raceDays !== null && raceDays >= 0 ? [raceDays === 0 ? "今天比賽" : `${raceDays} 天後比賽`, "ok"] : null,
    !registered && closingSoon ? [deadlineDaysNum === 0 ? "今天截止" : `${deadlineDaysNum} 天後截止`, "warn"] : null,
    !registered && !closingSoon && !cancelled ? [status, statusClass === "status-open" ? "ok" : statusClass === "status-soon" ? "warn" : ""] : null,
    datesNeedCheck ? ["日期待查證", "warn"] : null,
    disappeared ? ["來源已下架", "warn"] : null,
    !expired && weatherChipForRace(race) ? [weatherChipForRace(race), "weather"] : null,
  ].filter(Boolean);
  const rowTone = cancelled || expired
    ? ""
    : registeredRaceToday
      ? "tone-race-today"
      : registeredRaceSoon
        ? "tone-race-soon"
        : registered
          ? "tone-registered"
          : closingSoon
            ? "tone-closing"
            : favorite
              ? "tone-favorite"
              : "";
  return `
    <article id="${escapeHtml(raceDomId(race))}" class="race-card race-row ${expired ? "race-expired" : ""} ${status === "已截止" ? "registration-closed" : ""} ${registeredRaceSoon ? "race-registered-soon" : ""} ${registeredRaceToday ? "race-registered-today" : ""} ${rowTone}">
      <div class="race-row-head">
        <div class="race-row-date" aria-label="${escapeHtml(date.full)}"><b>${escapeHtml(date.day)}</b><small>${escapeHtml(date.weekday)}</small></div>
        <div class="race-row-body">
          <h3>${raceTitleHtml(race.race_name)}</h3>
          <p class="race-row-meta">${escapeHtml(race.race_county)} · ${escapeHtml(distances)}</p>
          <div class="race-row-tags">${rowTags.map(([label, tone]) => `<span class="race-tag ${escapeHtml(tone)}">${escapeHtml(label)}</span>`).join("")}</div>
        </div>
        <button
          class="favorite-button icon-button race-favorite race-row-star ${favorite ? "active" : ""}"
          type="button"
          data-favorite="${escapeHtml(key)}"
          aria-pressed="${favorite ? "true" : "false"}"
          aria-label="${favorite ? "取消收藏" : "加入收藏"}"
          title="${favorite ? "取消收藏" : "加入收藏"}"
        ><span aria-hidden="true">${favorite ? "★" : "☆"}</span></button>
      </div>
      <details class="race-more">
        <summary>報名與詳細資訊</summary>
      <div class="race-main">
        <div class="race-header-row">
          <div class="race-identity">
            <div class="race-summary-line">
              <span class="${cls}">${icon("flag")}${escapeHtml(difficulty)}</span>
              <span class="race-status ${statusClass}">${icon("clock")}${escapeHtml(status)}</span>
            </div>
            <div class="race-schedule" aria-label="報名時間">
              <span class="${datesNeedCheck ? "schedule-warning" : ""}">${icon("calendar")}<strong>開報</strong>${escapeHtml(scheduleOpenText)}</span>
              <span${closingSoon ? ' class="schedule-urgent"' : ""}>${icon("calendar")}<strong>截止</strong>${escapeHtml(deadline)}${closingSoon ? `<em class="deadline-count">${deadlineDaysNum === 0 ? "今天！" : `${deadlineDaysNum}天`}</em>` : ""}</span>
            </div>
            ${datesNeedCheck ? `<p class="race-data-warning">報名起訖日期邏輯待查證</p>` : ""}
            ${disappeared ? `<p class="race-data-warning race-disappeared-warning">⚠ 此賽事近期從資料來源消失，請自行確認是否仍舉辦</p>` : ""}
            <div class="race-insight">${escapeHtml(decision)}</div>
            ${trustItems.length ? `<div class="race-trust-line" aria-label="資料可信度">${trustItems.map(([label, type], i) => `<span class="trust-pill ${escapeHtml(type)}">${icon(i === 0 ? "link" : i === 1 ? "shield" : "info")}${escapeHtml(label)}</span>`).join("")}</div>` : ""}
          </div>
          ${venue ? `<div class="race-hero-facts"><div class="race-venue-box"><dl><div><dt><span class="fact-label">${icon("pin")}活動地點</span></dt><dd>${escapeHtml(venue)}</dd></div></dl>${mapLink ? `<a class="fact-action" href="${escapeHtml(mapLink)}" target="_blank" rel="noreferrer">查看地點與交通資訊 ${icon("arrow")}</a>` : ""}</div></div>` : ""}
          <div class="race-header-action">
            ${
              canPlanTraining
                ? `<button class="train-button" type="button" data-train-race="${escapeHtml(key)}">${icon("clipboard")}用這場排課</button>`
                : `<button class="train-button" type="button" disabled>${icon("clipboard")}${escapeHtml(disabledTrainingLabel)}</button>`
            }
            <div class="race-actions">
            ${
              registrationTarget.url
                ? `<a class="register-link ${registrationTarget.kind !== "official" ? "fallback" : ""}" href="${escapeHtml(registrationTarget.url)}" target="_blank" rel="noreferrer">${icon("link")}${escapeHtml(registrationTarget.label)}</a>`
                : `<span class="register-link disabled" title="${escapeHtml(note)}">${icon("link")}${escapeHtml(registrationTarget.label)}</span>`
            }
            <div class="secondary-action-row">
              <div class="calendar-menu">
                <button class="calendar-button" type="button" data-calendar-menu="${escapeHtml(key)}" aria-expanded="false">${icon("calendar")}加入行事曆</button>
                <div class="calendar-options" data-calendar-options="${escapeHtml(key)}" hidden>
                  <a href="${escapeHtml(buildGoogleCalendarUrl(race))}" target="_blank" rel="noreferrer">Google Calendar</a>
                  <button type="button" data-calendar-download="${escapeHtml(key)}">下載 ICS</button>
                  <button type="button" data-calendar-copy="${escapeHtml(key)}">複製資訊</button>
                </div>
              </div>
            </div>
        <button
          class="registration-toggle race-registered ${registered ? "active" : ""}"
          type="button"
          data-registered="${escapeHtml(key)}"
          aria-pressed="${registered ? "true" : "false"}"
          aria-label="${registered ? "取消已報名" : "標記已報名"}"
          title="${registered ? "取消已報名" : "標記已報名"}"
        ><span class="registration-toggle__icon" aria-hidden="true">${registered ? "✓" : ""}</span><span class="registration-toggle__label">已報名</span></button>
            ${detailLinks.length ? `<div class="detail-actions">${detailLinks.join("")}</div>` : ""}
          </div>
          </div>
        </div>
        ${factItems.length ? `<details class="race-fact-details"><summary><span class="fact-summary-open">查看組別開跑時間、費用與名額</span><span class="fact-summary-close">收合賽事資訊</span></summary><dl class="race-fact-grid" aria-label="賽事完整資訊">${factItems.map((item) => `<div class="${escapeHtml(factClassFor(item.label))}"><dt><span class="fact-label">${icon(FACT_ICONS[item.label] || "info")}${escapeHtml(item.label)}</span>${item.action ? `<a class="fact-action" href="${escapeHtml(item.action.href)}" target="_blank" rel="noreferrer">${escapeHtml(item.action.label)}</a>` : ""}</dt><dd>${item.label === "開跑" ? renderStartTimes(race) : item.label === "費用" ? renderFees(item.value) : item.label === "名額" ? renderQuota(item.value) : escapeHtml(item.value)}</dd></div>`).join("")}</dl></details>` : ""}
      </div>
      </details>
    </article>
  `;
}

function renderStats() {
  els.raceCount.textContent = String(state.races.length);
  if (els.trackedCount) {
    els.trackedCount.textContent = String(state.races.filter((race) => isTrackedRace(race)).length);
  }
  els.favoriteCount.textContent = String(state.favorites.size);
  if (els.registeredCount) {
    els.registeredCount.textContent = String(state.registeredRaces.size);
  }
  const trackedUpcoming = state.races
    .filter((race) => isTrackedRace(race) && race.race_date >= TODAY && !isCancelledRace(race))
    .sort((a, b) => String(a.race_date).localeCompare(String(b.race_date)));
  const upcoming = trackedUpcoming[0];
  if (!upcoming) {
    els.nextRace.textContent = "--";
    if (els.nextRaceCaption) {
      els.nextRaceCaption.textContent = "追蹤賽事";
    }
    if (els.nextRaceCountdown) {
      els.nextRaceCountdown.textContent = "未追蹤";
    }
    if (els.nextRaceName) {
      els.nextRaceName.textContent = "先收藏賽事";
    }
    if (els.nextRaceLink) {
      els.nextRaceLink.removeAttribute("data-next-race");
      els.nextRaceLink.setAttribute("aria-label", "目前沒有追蹤賽事");
    }
    if (els.heroNextRace) {
      els.heroNextRace.textContent = "暫無追蹤";
    }
    return;
  }
  const date = formatDateParts(upcoming.race_date);
  const days = dateDiffDays(upcoming.race_date);
  const countdown = days === 0 ? "今天開跑" : days > 0 ? `倒數 ${days} 天` : "賽事已過";
  els.nextRace.textContent = `${date.month}/${date.day}`;
  if (els.nextRaceCaption) {
    els.nextRaceCaption.textContent = "追蹤賽事";
  }
  if (els.nextRaceCountdown) {
    els.nextRaceCountdown.textContent = countdown;
  }
  if (els.nextRaceName) {
    els.nextRaceName.textContent = upcoming.race_name || "路跑賽事";
  }
  if (els.nextRaceLink) {
    els.nextRaceLink.dataset.nextRace = getRaceKey(upcoming);
    els.nextRaceLink.setAttribute("aria-label", `查看${upcoming.race_name || "下一場賽事"}，${countdown}`);
  }
  if (els.heroNextRace) {
    els.heroNextRace.textContent = date.full.replaceAll("/", ".");
  }
}

function taipeiDateKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dailyRunnerQuips(pool, count = 2, now = new Date()) {
  const items = [...new Set((Array.isArray(pool) ? pool : []).map((item) => String(item || "").trim()).filter(Boolean))];
  if (!items.length) return [];
  const dateKey = taipeiDateKey(now);
  const dayIndex = Math.floor((Date.parse(`${dateKey}T00:00:00Z`) - Date.parse("2026-01-01T00:00:00Z")) / 86400000);
  const start = ((dayIndex % items.length) + items.length) % items.length;
  return Array.from({ length: Math.min(count, items.length) }, (_, index) => ({
    id: `quip-${dateKey}-${index}`,
    title: items[(start + index) % items.length],
    types: ["talk"],
    details: ["今日輪替"],
  }));
}

function renderAnnouncementBoard(data = { items: [], type_meta: {} }) {
  if (!els.announcementBoard) {
    return;
  }

  const sourceItems = Array.isArray(data.items) ? data.items : [];
  const dailyQuips = dailyRunnerQuips(data.quip_pool, data.retention?.daily_quips || 2);
  const items = dailyQuips.length
    ? [...sourceItems.filter((item) => !(item.types || []).includes("talk")), ...dailyQuips]
    : sourceItems;
  const typeMeta = data.type_meta || {};
  els.announcementBoard.innerHTML = items
    .map((item) => {
      const tags = (item.types || ["notice"])
        .map((type) => {
          const meta = typeMeta[type] || { label: "公告", tone: "muted" };
          return `<span class="announcement-tag announcement-tag-${escapeHtml(meta.tone)}">${escapeHtml(meta.label)}</span>`;
        })
        .join("");
      const details = item.details?.length
        ? `<span class="announcement-detail">${escapeHtml(item.details.join("　"))}</span>`
        : "";
      const content = `
        <span class="announcement-tags">${tags}</span>
        <span class="announcement-content">
          <strong class="announcement-title">${escapeHtml(item.title)}</strong>
          ${details}
        </span>
      `;
      return item.race_key
        ? `<button class="announcement-card" type="button" data-announcement-race="${escapeHtml(item.race_key)}">${content}</button>`
        : `<div class="announcement-card announcement-card-static">${content}</div>`;
    })
    .join("") || `<div class="empty-state">目前沒有新的公告。</div>`;
}

function renderMessageCloud(data = { messages: [] }) {
  if (!els.messageCloud) {
    return;
  }

  const messages = Array.isArray(data.messages) ? data.messages : [];
  const visibleMessages = messages
    .filter((item) => String(item.text || "").trim())
    .slice(0, 48);

  if (els.messageCloudUpdated) {
    const updated = data.generated_at ? `更新 ${escapeHtml(data.generated_at)}` : "等待留言";
    const nextUpdate = data.next_update_at ? `<span class="message-cloud-next">下次 ${escapeHtml(data.next_update_at.replace(" Asia/Taipei", ""))}</span>` : "";
    els.messageCloudUpdated.innerHTML = data.source_url
      ? `${updated}${nextUpdate}<a href="${escapeHtml(data.source_url)}" target="_blank" rel="noreferrer">我要留言</a>`
      : `${updated}${nextUpdate}`;
  }

  els.messageCloud.innerHTML = visibleMessages.length
    ? visibleMessages
        .map((item, index) => {
          const weight = Number(item.weight || 1);
          const size = weight >= 5 ? "xl" : weight >= 3 ? "lg" : weight >= 2 ? "md" : "sm";
          const tone = ["primary", "blue", "warning", "muted"][index % 4];
          const tilt = ["left", "right", "flat", "left-soft", "right-soft"][index % 5];
          const depth = ["front", "middle", "back"][index % 3];
          const shape = ["hero", "wide", "compact", "lift", "drop", "quiet"][index % 6];
          const originLabel = item.origin === "issue" ? "跑者留言" : "跑者碎念底稿";
          return `
            <span class="message-cloud-item message-cloud-${size} message-cloud-${tone} message-cloud-${tilt} message-cloud-${depth} message-cloud-${shape}" style="--cloud-order: ${index};" title="${escapeHtml(originLabel)}">
              ${escapeHtml(item.text)}
            </span>
          `;
        })
        .join("")
    : `<div class="empty-state">目前沒有留言。</div>`;

  if (els.messageList) {
    const comments = Array.isArray(data.comments) ? data.comments : [];
    if (comments.length === 0) {
      els.messageList.innerHTML = `<div class="message-list-empty">還沒有留言，<a href="${escapeHtml(data.source_url || "")}" target="_blank" rel="noreferrer">來留下第一則</a>！</div>`;
    } else {
      els.messageList.innerHTML = `
        <div class="message-list-header">最新留言</div>
        <div class="message-list-items">
          ${comments.map((c) => {
            const ago = relativeTime(c.created_at);
            const avatarHtml = c.avatar_url
              ? `<img class="message-list-avatar" src="${escapeHtml(c.avatar_url)}" alt="${escapeHtml(c.author)}" loading="lazy" width="36" height="36">`
              : `<span class="message-list-avatar message-list-avatar-fallback">${escapeHtml((c.author || "?")[0].toUpperCase())}</span>`;
            const bodyLines = escapeHtml(c.body || "").replace(/\n/g, "<br>");
            return `
              <article class="message-list-item">
                ${avatarHtml}
                <div class="message-list-content">
                  <div class="message-list-meta">
                    <span class="message-list-author">${escapeHtml(c.author || "匿名")}</span>
                    <span class="message-list-time">${escapeHtml(ago)}</span>
                  </div>
                  <p class="message-list-body">${bodyLines}</p>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      `;
    }
  }
}

function relativeTime(isoString) {
  if (!isoString) return "";
  const diff = Date.now() - new Date(isoString).getTime();
  if (!Number.isFinite(diff)) return "";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 2) return "剛剛";
  if (minutes < 60) return `${minutes} 分鐘前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小時前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} 個月前`;
  return `${Math.floor(months / 12)} 年前`;
}

function renderAutomationHealth(data = { workflows: [] }) {
  if (!els.automationHealth) {
    return;
  }

  const workflows = Array.isArray(data.workflows) ? data.workflows : [];
  const generated = data.generated_at ? `更新 ${escapeHtml(data.generated_at)}` : "等待排程回報";
  const workflowCount = workflows.length;
  els.automationHealth.innerHTML = `
    <div class="automation-health-heading">
      <div>
        <p class="eyebrow">資料更新狀態</p>
        <h3>賽事與內容持續整理中</h3>
      </div>
      <span>${generated}</span>
    </div>
    <p class="automation-health-summary">本頁資料由 ${escapeHtml(workflowCount || "多個")} 個背景更新流程維護；遇到報名資訊變動，仍請以主辦單位公告為準。</p>
    <details class="automation-health-details">
      <summary>查看背景更新項目</summary>
      <div class="automation-health-grid">
        ${
          workflows
            .map(
              (workflow) => `
                <article class="automation-health-card">
                  <strong>${escapeHtml(workflow.name || "未命名排程")}</strong>
                  <span>${escapeHtml(workflow.schedule || "未設定時間")}</span>
                  <p>${escapeHtml(workflow.purpose || "等待補充說明")}</p>
                </article>
              `,
            )
            .join("") || `<div class="empty-state">目前沒有排程資料。</div>`
        }
      </div>
    </details>
  `;
}

function renderMonths() {
  const source = state.races.filter((race) => {
    const historical = isHistoricalRace(race);
    const matchesHistoryScope = state.registration === "history" ? historical : !historical;
    return matchesHistoryScope && matchesRaceFavoritesFilter(race);
  });
  const counts = source.reduce((acc, race) => {
    const month = monthOf(race);
    acc[month] = (acc[month] || 0) + 1;
    return acc;
  }, {});

  const total = source.length;
  const buttons = [
    `<button type="button" class="${state.month === "all" ? "active" : ""}" data-month="all" aria-label="全部賽事，共 ${total} 場"><span class="month-label" data-short="全">全部</span><span class="month-count"><strong>${total}</strong><small>場</small></span></button>`,
    ...Object.keys(counts)
      .sort()
      .map((month) => {
        const active = state.month === month ? "active" : "";
        const label = monthNames[month] || `${month}月`;
        return `<button type="button" class="${active}" data-month="${month}" aria-label="${escapeHtml(label)}賽事，共 ${counts[month]} 場"><span class="month-label" data-short="${escapeHtml(label)}">${escapeHtml(label)}</span><span class="month-count"><strong>${counts[month]}</strong><small>場</small></span></button>`;
      }),
  ];

  els.monthList.innerHTML = buttons.join("");
  els.monthList.querySelectorAll("[data-month]").forEach((button) => {
    button.addEventListener("click", () => {
      state.month = button.dataset.month;
      render();
    });
  });
}

function getRaceAssistantHint(races) {
  const parts = [];

  if (state.favoritesOnly) {
    parts.push("只看我的賽事");
  } else if (state.registration === "history") {
    parts.push("正在查看歷史賽事");
  } else if (state.registration !== "all") {
    parts.push(`報名狀態：${state.registration === "open" ? "可報名" : state.registration === "soon" ? "即將截止" : state.registration === "closed" ? "已截止" : "全部"}`);
  }

  if (state.county !== "all") {
    parts.push(state.county.replace("市", "").replace("縣", ""));
  }
  if (state.month !== "all") {
    parts.push(`${monthNames[state.month] || state.month}檔`);
  }
  if (state.query) {
    parts.push(`關鍵字「${state.query}」`);
  }

  const scope = parts.length ? parts.join("・") : "全部賽事";
  const favoriteCount = state.races.filter((race) => isFavorite(race)).length;
  const registeredCount = state.races.filter((race) => isRegisteredRace(race)).length;

  if (state.favoritesOnly) {
    return `我先幫你把 ${races.length} 場我的賽事整理好，收藏與已報名會優先顯示。`;
  }

  if (state.registration === "history") {
    return `歷史清單共有 ${races.length} 場，適合拿來查資料或回看舊紀錄。`;
  }

  if (state.query || state.county !== "all" || state.month !== "all" || state.registration !== "all") {
    return `目前聚焦 ${scope}，共 ${races.length} 場。收藏 ${favoriteCount} 場，已報名 ${registeredCount} 場。`;
  }

  return "我會先把即將截止、可報名和我的賽事排在前面。";
}

function getRaceTodoItems() {
  const horizonDays = 30;
  return state.races
    .filter((race) => isRegisteredRace(race) && !isCancelledRace(race))
    .map((race) => ({ race, days: dateDiffDays(race.race_date) }))
    .filter(({ days }) => days !== null && days >= 0 && days <= horizonDays)
    .sort((a, b) => a.days - b.days)
    .slice(0, 4);
}

function renderRaceTodo() {
  if (!els.raceTodo) {
    return;
  }
  const todos = getRaceTodoItems();
  const registeredCount = state.races.filter((race) => isRegisteredRace(race)).length;
  const favoriteRegistered = state.races.filter((race) => isTrackedRace(race) && isRegisteredRace(race)).length;

  if (!todos.length) {
    els.raceTodo.innerHTML = `
      <article class="race-todo-card race-todo-empty">
        <div class="race-todo-head">
          <div>
            <p class="race-todo-kicker">我的賽事待辦</p>
            <h3>目前沒有快開跑的已報名賽事</h3>
            <p>已報名 ${registeredCount} 場，收藏且已報名 ${favoriteRegistered} 場。等有接近開跑的場次，我會自動幫你提到最前面。</p>
          </div>
        </div>
      </article>
    `;
    return;
  }

  const groups = [
    { key: "today", title: "今天要處理", items: todos.filter(({ days }) => days === 0) },
    { key: "week", title: "7 天內", items: todos.filter(({ days }) => days > 0 && days <= 7) },
    { key: "month", title: "30 天內", items: todos.filter(({ days }) => days > 7 && days <= 30) },
  ].filter((group) => group.items.length > 0);

  els.raceTodo.innerHTML = `
    <article class="race-todo-card">
      <div class="race-todo-head">
        <div>
          <p class="race-todo-kicker">我的賽事待辦</p>
          <h3>${todos.length} 場已報名賽事快開跑</h3>
          <p>未來 30 天，已依開跑時間整理。</p>
        </div>
        <span class="race-todo-meta">收藏＋已報名 ${favoriteRegistered} 場</span>
      </div>
      ${groups.map((group) => `
        <div class="race-todo-section">
          <div class="race-todo-section-head">
            <span>${escapeHtml(group.title)}</span>
            <em>${escapeHtml(String(group.items.length))} 場</em>
          </div>
          <div class="race-todo-list">
            ${group.items.map(({ race, days }) => todoItemHtml(race, days)).join("")}
          </div>
        </div>
      `).join("")}
    </article>
  `;

  els.raceTodo.querySelectorAll("[data-race-todo]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.raceTodo;
      const race = state.races.find((item) => getRaceKey(item) === key);
      if (!race) {
        return;
      }
      state.county = "all";
      state.difficulty = "all";
      state.registration = "all";
      state.distance = "all";
      state.month = "all";
      state.query = "";
      state.favoritesOnly = false;
      els.search.value = "";
      setActivePanel("races");
      render();
      requestAnimationFrame(() => {
        const card = document.getElementById(raceDomId(race));
        card?.scrollIntoView({ behavior: "smooth", block: "center" });
        card?.querySelector("details")?.setAttribute("open", "");
      });
    });
  });
}

function todoItemHtml(race, days) {
  const key = getRaceKey(race);
  const date = formatDateParts(race.race_date);
  const status = getRegistrationDisplayStatus(race);
  const distanceText = (race.distances || []).slice(0, 2).join(" / ") || "距離待確認";
  const countdown = days === 0 ? "今天開跑" : `倒數 ${days} 天`;
  const isPriority = isFavorite(race) && isRegisteredRace(race);
  return `
    <button type="button" class="race-todo-item ${isPriority ? "race-todo-priority" : ""}" data-race-todo="${escapeHtml(key)}">
      <span class="race-todo-date">${escapeHtml(date.month)}/${escapeHtml(date.day)}</span>
      <span class="race-todo-name">${raceTitleHtml(race.race_name)}</span>
      <span class="race-todo-meta">${isPriority ? "優先" : ""}${isPriority ? " · " : ""}${escapeHtml(distanceText)} · ${escapeHtml(status)} · ${escapeHtml(countdown)}</span>
    </button>
  `;
}

function getTodaySuggestion(currentRaces, historyRaces, todoItems) {
  if (state.favoritesOnly && state.sharedFavorites.races) {
    return "點星號可加入或移出自己的收藏。";
  }
  const prioritySoon = todoItems.find(({ race, days }) => isFavorite(race) && isRegisteredRace(race) && days <= 7);
  if (prioritySoon) {
    return "今天建議：先處理已報名快開跑";
  }
  const urgentOpen = currentRaces.find((race) => registrationBucket(race) === "soon");
  if (urgentOpen) {
    return "今天建議：先看即將截止";
  }
  const todayRace = todoItems.find(({ days }) => days === 0);
  if (todayRace) {
    return "今天建議：先確認今天開跑";
  }
  if (currentRaces.length) {
    return `今天建議：先看 ${currentRaces.length} 場現在賽事`;
  }
  if (historyRaces.length) {
    return "今天建議：歷史賽事已收起";
  }
  return "今天建議：先看我的賽事待辦";
}

function renderRaces() {
  const boardRaces = getBoardRaces();
  const currentRaces = state.registration === "history"
    ? []
    : boardRaces.filter((race) => !isHistoricalRace(race));
  const historyRaces = state.registration === "history"
    ? boardRaces
    : boardRaces.filter((race) => isHistoricalRace(race));
  const todoItems = getRaceTodoItems();
  const visibleCount = state.registration === "history" ? historyRaces.length : currentRaces.length;
  const favoriteLabel = state.sharedFavorites.races ? "分享賽事" : "我的賽事";

  els.resultCount.textContent = state.favoritesOnly
    ? `${favoriteLabel} ${visibleCount} 場`
    : state.registration === "history"
      ? `歷史賽事 ${visibleCount} 場`
      : `目前顯示 ${visibleCount} 場`;
  if (els.resultHint) {
    els.resultHint.textContent = getTodaySuggestion(currentRaces, historyRaces, todoItems);
  }
  renderRaceTodo();


  if (!currentRaces.length && !historyRaces.length) {
    els.raceList.innerHTML = `<div class="empty-state">${state.favoritesOnly ? `沒有符合條件的${favoriteLabel}。` : "沒有符合條件的賽事。"}</div>`;
    return;
  }

  // 版面 A：清單依日期排序，在月份切換處插入分隔標題，取代會蓋住內容的側邊月份欄。
  const withMonthHeadings = (races) => {
    let lastMonth = "";
    return races.map((race) => {
      const month = String(race.race_date || "").slice(0, 7);
      const heading = month && month !== lastMonth
        ? `<div class="race-month-heading">${escapeHtml(month.slice(0, 4))} 年 ${escapeHtml(String(Number(month.slice(5, 7))))} 月</div>`
        : "";
      lastMonth = month;
      return heading + renderRaceCard(race);
    }).join("");
  };
  const currentHtml = withMonthHeadings(currentRaces);
  const historyHtml = historyRaces.length && state.registration !== "history"
    ? `
      <details class="history-races">
        <summary>歷史賽事已收起 · ${escapeHtml(String(historyRaces.length))} 場</summary>
        <p class="history-races-note">預設收起舊賽事，只有需要回查時再展開。</p>
        <div class="history-race-list">
          ${withMonthHeadings(historyRaces)}
        </div>
      </details>
    `
    : withMonthHeadings(historyRaces);

  els.raceList.innerHTML = `${currentHtml}${historyHtml}`;

  els.raceList.querySelectorAll("[data-favorite]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.favorite;
      if (state.favorites.has(key)) {
        state.favorites.delete(key);
      } else {
        state.favorites.add(key);
      }
      saveFavorites();
      renderStats();
      render();
    });
  });

  els.raceList.querySelectorAll("[data-registered]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.registered;
      if (state.registeredRaces.has(key)) {
        state.registeredRaces.delete(key);
      } else {
        state.registeredRaces.add(key);
      }
      saveRegisteredRaces();
      render();
      renderPlan();
    });
  });

  els.raceList.querySelectorAll("[data-calendar-menu]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.calendarMenu;
      const options = [...els.raceList.querySelectorAll("[data-calendar-options]")]
        .find((menu) => menu.dataset.calendarOptions === key);
      const expanded = button.getAttribute("aria-expanded") === "true";
      els.raceList.querySelectorAll("[data-calendar-options]").forEach((menu) => {
        menu.hidden = true;
      });
      els.raceList.querySelectorAll("[data-calendar-menu]").forEach((control) => {
        control.setAttribute("aria-expanded", "false");
      });
      els.raceList.querySelectorAll(".race-card.calendar-open").forEach((card) => {
        card.classList.remove("calendar-open");
      });
      if (options) {
        options.hidden = expanded;
        button.setAttribute("aria-expanded", expanded ? "false" : "true");
        if (!expanded) {
          button.closest(".race-card")?.classList.add("calendar-open");
        }
      }
    });
  });

  els.raceList.querySelectorAll("[data-calendar-download]").forEach((button) => {
    button.addEventListener("click", () => {
      const race = state.races.find((item) => getRaceKey(item) === button.dataset.calendarDownload);
      if (race) {
        downloadCalendarEvent(race);
      }
    });
  });

  els.raceList.querySelectorAll("[data-calendar-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      const race = state.races.find((item) => getRaceKey(item) === button.dataset.calendarCopy);
      if (race) {
        await copyCalendarDetails(race);
        button.textContent = "已複製";
      }
    });
  });

  els.raceList.querySelectorAll("[data-train-race]").forEach((button) => {
    button.addEventListener("click", () => {
      const race = state.races.find((item) => getRaceKey(item) === button.dataset.trainRace);
      if (race) {
        useRaceForTraining(race);
      }
    });
  });
}

function parsePace(value) {
  const parts = String(value || "").trim().split(":").map(Number);
  if (parts.length === 2 && parts.every(Number.isFinite)) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3 && parts.every(Number.isFinite)) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (!String(value || "").trim()) {
    return 0;
  }
  return 0;
}

function parseDuration(value) {
  const parts = String(value || "")
    .trim()
    .split(":")
    .map((part) => Number(part));
  if (parts.some((part) => Number.isNaN(part))) {
    return 0;
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

function formatPace(seconds) {
  const safeSeconds = Math.max(1, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const rest = String(safeSeconds % 60).padStart(2, "0");
  return `${minutes}:${rest}/km`;
}

function formatDuration(seconds) {
  const safeSeconds = Math.max(1, Math.round(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const rest = safeSeconds % 60;
  if (hours) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  }
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function paceRange(baseSeconds, slowerFrom, slowerTo) {
  return `${formatPace(baseSeconds + slowerFrom)} - ${formatPace(baseSeconds + slowerTo)}`;
}

function paceRangeFrom(fromSeconds, toSeconds) {
  return `${formatPace(fromSeconds)} - ${formatPace(toSeconds)}`;
}

function weeksUntilRace(dateText) {
  if (!dateText) {
    return null;
  }
  const today = new Date(`${TODAY}T00:00:00+08:00`);
  const raceDate = new Date(`${dateText}T00:00:00+08:00`);
  if (Number.isNaN(raceDate.getTime()) || raceDate <= today) {
    return null;
  }
  const days = Math.ceil((raceDate - today) / 86400000);
  return {
    days,
    weeks: Math.max(1, Math.ceil(days / 7)),
    label: dateText.replaceAll("-", "/"),
  };
}

function buildProgression(weekCount, raceWindow) {
  if (raceWindow) {
    if (weekCount <= 4) {
      return `距離賽事還有 ${raceWindow.days} 天，採短週期調整，最後 5-7 天降低跑量。`;
    }
    if (weekCount <= 8) {
      return `距離賽事還有 ${raceWindow.days} 天，每 3 週加量後降載 1 週，最後 1 週減量。`;
    }
    return `距離賽事還有 ${raceWindow.days} 天，前段建立跑量，中段進入專項，最後 2 週減量。`;
  }
  if (weekCount === 4) {
    return "前 3 週逐步加量，第 4 週降載 20%。";
  }
  if (weekCount === 8) {
    return "每 3 週加量後 1 週降載，最後一週保留體力。";
  }
  return "前 8 週建立跑量，第 9-10 週高峰，第 11-12 週逐步減量。";
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function goalTrainingTargets(goalProfile, level, weeklyKm, longRunKm, priority, experience, intensity, injury, readiness, weekCount) {
  const distance = goalProfile.distanceKm;
  const levelBoost = level === "advanced" ? 1.25 : level === "beginner" ? 0.85 : 1;
  const priorityBoost = priority === "pb" ? 1.1 : priority === "habit" ? 0.86 : 1;
  const experienceBoost = experience === "seasoned" ? 1.08 : experience === "rookie" ? 0.88 : 1;
  const intensityBoost = intensity === "push" ? 1.05 : intensity === "safe" ? 0.93 : 1;
  const injuryBoost = injury === "recovering" ? 0.8 : injury === "tight" ? 0.9 : 1;
  const readinessBoost = readiness === "confident" ? 1.03 : readiness === "busy" ? 0.94 : readiness === "tired" ? 0.88 : 1;
  const baseKm = clampNumber(weeklyKm, 6, 80);
  const growthCap = weekCount <= 4 ? 1.08 : weekCount <= 8 ? 1.22 : weekCount <= 12 ? 1.34 : 1.42;
  const raceDemand = distance * (distance >= 42 ? 1.08 : distance >= 21 ? 0.98 : distance >= 10 ? 0.84 : 0.7);
  const rawPeak = Math.max(
    baseKm * growthCap,
    raceDemand * levelBoost * priorityBoost * experienceBoost * intensityBoost * injuryBoost * readinessBoost,
  );
  const maxPeak = distance >= 42 ? 58 : distance >= 21 ? 42 : distance >= 10 ? 30 : 22;
  const peakKm = Math.round(clampNumber(rawPeak, baseKm, maxPeak));
  const longRunCap = distance >= 42 ? 30 : distance >= 21 ? 20 : distance >= 10 ? 13 : 8;
  const longRunGrowth = weekCount <= 4 ? 1.1 : weekCount <= 8 ? 1.22 : 1.32;
  const peakLongRun = Math.round(clampNumber(
    Math.max(longRunKm * longRunGrowth, distance * (distance >= 42 ? 0.6 : distance >= 21 ? 0.76 : 0.72)),
    longRunKm,
    longRunCap,
  ));

  return {
    baseKm: Math.round(baseKm),
    peakKm,
    baseLongRun: Math.round(clampNumber(longRunKm, 3, longRunCap)),
    peakLongRun,
  };
}

function phaseForWeek(weekIndex, weekCount, goalProfile) {
  const taperWeeks = goalProfile.distanceKm >= 21 ? 2 : 1;
  if (weekIndex > weekCount - taperWeeks) {
    return "減量";
  }
  if (weekIndex <= Math.max(2, Math.floor(weekCount * 0.35))) {
    return "打底";
  }
  if (weekIndex <= Math.max(3, Math.floor(weekCount * 0.72))) {
    return "加量";
  }
  return "專項";
}

function qualityFocusForWeek(week, phase, goalProfile) {
  const cycle = (week - 1) % 3;
  if (phase === "打底") {
    return [
      { type: "節奏", label: "短節奏跑", focus: "建立穩定輸出，不追極限配速" },
      { type: "技巧", label: "坡跑與跑姿", focus: "用短坡提升力量與跑姿效率" },
      { type: "間歇", label: "短間歇", focus: "用短組數建立速度感，總量保持克制" },
    ][cycle];
  }
  if (phase === "加量") {
    return [
      { type: "節奏", label: "乳酸閾值節奏", focus: "累積可持續的節奏跑時間" },
      { type: "間歇", label: "巡航間歇", focus: "以可控組數提升有氧上限" },
      { type: "技巧", label: "坡跑與加速跑", focus: "用低衝擊速度刺激銜接下一週" },
    ][cycle];
  }
  if (phase === "專項") {
    if (goalProfile.distanceKm >= 21) {
      return [
        { type: "專項", label: "目標配速段", focus: "把比賽配速放進可恢復的分段" },
        { type: "節奏", label: "乳酸閾值節奏", focus: "維持專項耐力，不在每週都硬做間歇" },
        { type: "間歇", label: "短間歇喚醒", focus: "以短刺激保留步頻與跑感" },
      ][cycle];
    }
    return [
      { type: "節奏", label: "節奏跑", focus: "拉長可持續的穩定輸出" },
      { type: "間歇", label: "間歇跑", focus: "用可控組數提升速度耐力" },
      { type: "專項", label: "目標配速段", focus: "練習目標距離所需的配速感" },
    ][cycle];
  }
  return { type: "喚醒", label: "配速喚醒", focus: "減量期保留跑感，讓疲勞下降" };
}

function seasonalTrainingContext(dateInput) {
  const month = parseDateAsUtc(dateInput || TODAY).getUTCMonth() + 1;
  if (month >= 6 && month <= 9) {
    return { label: "夏季高溫", paceNote: "炎熱時以體感與心率為主，品質課縮短 10-15%，安排在清晨或傍晚並補水。", qualityFactor: 0.88 };
  }
  if (month >= 10 && month <= 12) {
    return { label: "秋冬適訓", paceNote: "氣溫較適合品質課，但仍以恢復與完成度決定是否推進。", qualityFactor: 1 };
  }
  if (month >= 3 && month <= 5) {
    return { label: "春季多變", paceNote: "天候與濕度變化大，雨天改跑步機或把間歇換成節奏跑。", qualityFactor: 0.94 };
  }
  return { label: "冬季保暖", paceNote: "先充分熱身；低溫或下雨時，品質課以完成動作品質為優先。", qualityFactor: 0.96 };
}

function buildWeeklyBlocks(weekCount, targets, goalProfile, raceDateInput) {
  const safeWeekCount = clampNumber(weekCount, 1, 20);
  const raceDate = parseDateAsUtc(raceDateInput || TODAY);
  return Array.from({ length: safeWeekCount }, (_, index) => {
    const week = index + 1;
    const phase = phaseForWeek(week, safeWeekCount, goalProfile);
    const progress = safeWeekCount === 1 ? 1 : index / (safeWeekCount - 1);
    const recoveryFactor = week % 4 === 0 && phase !== "減量" ? 0.82 : 1;
    const taperFactor = phase === "減量" ? (week === safeWeekCount ? 0.55 : 0.75) : 1;
    const weeklyKm = Math.round((targets.baseKm + (targets.peakKm - targets.baseKm) * progress) * recoveryFactor * taperFactor);
    const longRunKm = Math.round(clampNumber(
      (targets.baseLongRun + (targets.peakLongRun - targets.baseLongRun) * progress) * recoveryFactor * taperFactor,
      3,
      Math.min(targets.peakLongRun, weeklyKm * 0.42),
    ));
    const weekDate = new Date(raceDate.getTime() - (safeWeekCount - week) * 7 * 86400000);
    const qualityFocus = qualityFocusForWeek(week, phase, goalProfile);

    return {
      week,
      weekCount: safeWeekCount,
      phase,
      weeklyKm,
      longRunKm,
      weekEndDate: weekDate.toISOString().slice(0, 10),
      qualityFocus,
      season: seasonalTrainingContext(weekDate.toISOString().slice(0, 10)),
      focus: phase === "打底"
        ? `穩定頻率與有氧｜${qualityFocus.label}`
        : phase === "加量"
          ? `提高總量與中長跑｜${qualityFocus.label}`
          : phase === "專項"
            ? `專項配速與長跑尾段｜${qualityFocus.label}`
            : `保留速度與恢復｜${qualityFocus.label}`,
    };
  });
}

function sundayForTrainingWeek(dateText) {
  const date = parseDateAsUtc(dateText);
  date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7));
  return date.toISOString().slice(0, 10);
}

function registeredSundayRaceForWeek(week) {
  const sunday = sundayForTrainingWeek(week?.weekEndDate || TODAY);
  return state.races.find((race) => (
    isRegisteredRace(race)
    && String(race.race_date || "") === sunday
  )) || null;
}

function attachRegisteredRacesToWeeks(weeks) {
  return weeks.map((week) => ({
    ...week,
    trainingRace: registeredSundayRaceForWeek(week),
  }));
}

function buildPaceProfile(goalProfile, targetRacePace, weeklyKm, longRunKm, level, experience, readiness, injury, priority, intensity) {
  const lowVolumePenalty = goalProfile.distanceKm >= 42
    ? weeklyKm < 30 ? 22 : weeklyKm < 40 ? 12 : 0
    : goalProfile.distanceKm >= 21
      ? weeklyKm < 18 ? 18 : weeklyKm < 28 ? 10 : 0
      : weeklyKm < 12 ? 10 : 0;
  const longRunPenalty = goalProfile.distanceKm >= 21 && longRunKm < goalProfile.distanceKm * 0.35
    ? 8
    : longRunKm < 6
      ? 5
      : 0;
  const readinessPenalty = readiness === "tired" ? 15 : readiness === "busy" ? 8 : readiness === "confident" ? -4 : 0;
  const injuryPenalty = injury === "recovering" ? 18 : injury === "tight" ? 8 : 0;
  const levelPenalty = level === "beginner" ? 8 : level === "advanced" ? -4 : 0;
  const experiencePenalty = experience === "rookie" ? 8 : experience === "seasoned" ? -3 : 0;
  const priorityPenalty = priority === "pb" && intensity === "push" ? -4 : priority === "habit" ? 10 : 0;
  const conservativeOffset = clampNumber(
    lowVolumePenalty + longRunPenalty + readinessPenalty + injuryPenalty + levelPenalty + experiencePenalty + priorityPenalty,
    -8,
    40,
  );
  const trainingRacePace = targetRacePace + conservativeOffset;
  const cautious = injury !== "none" || readiness === "tired" || intensity === "safe";
  const recoveryFrom = trainingRacePace + (cautious ? 85 : 75);
  const recoveryTo = trainingRacePace + (cautious ? 115 : 100);
  const easyFrom = trainingRacePace + (cautious ? 65 : 55);
  const easyTo = trainingRacePace + (cautious ? 95 : 82);
  const steadyFrom = trainingRacePace + 25;
  const steadyTo = trainingRacePace + (cautious ? 42 : 35);
  const tempoFrom = trainingRacePace + (goalProfile.distanceKm >= 21 ? 2 : 0);
  const tempoTo = trainingRacePace + (cautious ? 16 : 10);
  const intervalFrom = trainingRacePace - (cautious ? 12 : 20);
  const intervalTo = trainingRacePace + (cautious ? 4 : 0);
  const longFrom = trainingRacePace + (cautious ? 50 : 42);
  const longTo = trainingRacePace + (cautious ? 82 : 68);
  const marathonFrom = trainingRacePace + 12;
  const marathonTo = trainingRacePace + 26;
  const source = conservativeOffset >= 18
    ? "訓練配速已依目前跑量、長跑距離與恢復狀態自動放保守。"
    : conservativeOffset >= 8
      ? "訓練配速以目標配速為基礎，並做小幅保守校正。"
      : "訓練配速與目標能力接近，可直接做專項安排。";

  return {
    targetRacePace,
    trainingRacePace,
    conservativeOffset,
    recoveryRange: paceRangeFrom(recoveryFrom, recoveryTo),
    easyRange: paceRangeFrom(easyFrom, easyTo),
    steadyRange: paceRangeFrom(steadyFrom, steadyTo),
    tempoRange: paceRangeFrom(tempoFrom, tempoTo),
    intervalRange: paceRangeFrom(intervalFrom, intervalTo),
    longRange: paceRangeFrom(longFrom, longTo),
    marathonRange: paceRangeFrom(marathonFrom, marathonTo),
    source,
  };
}

function buildRiskNotes(goalProfile, level, dayCount, weekCount, weeklyKm, longRunKm, priority, experience, injury, intensity) {
  const notes = [];
  if (weekCount < 4) {
    notes.push("距離目標賽事太近，這份菜單以維持狀態與安全完賽為主，不硬做高強度。");
  }
  if (goalProfile.distanceKm >= 42 && dayCount <= 3) {
    notes.push("全馬只跑 3 天風險偏高，長跑壓力會集中，建議至少加入 1 天短恢復跑。");
  }
  if (goalProfile.distanceKm >= 21 && dayCount <= 3 && weeklyKm >= 18) {
    notes.push("半馬以上若已經有一定跑量，建議加入一堂中長跑，避免所有耐力都壓在週末長跑。");
  }
  if (goalProfile.distanceKm >= 21 && weeklyKm < 18) {
    notes.push("目前週跑量偏低，半馬以上目標先求穩定累積，不建議每週都做間歇。");
  }
  if (isHalfMarathonGoal(goalProfile) && weekCount < 12) {
    notes.push("半馬建議保留至少 12 週準備；若週期不足，請把目標調成穩定完賽，避免臨時暴增長跑。");
  }
  if (isHalfMarathonGoal(goalProfile) && longRunKm < 5) {
    notes.push("第一次半馬建議先能連續完成約 5km，再進入 12 週半馬週期。");
  }
  if (longRunKm < goalProfile.distanceKm * 0.35 && goalProfile.distanceKm >= 21) {
    notes.push("目前最長跑距離偏短，長跑要逐步增加，避免單週暴增。");
  }
  if (level === "beginner" && priority === "pb") {
    notes.push("新手挑戰 PB 前，先確認連續 4 週無傷穩定訓練。");
  }
  if (experience === "rookie" && goalProfile.distanceKm >= 21) {
    notes.push("跑齡未滿 6 個月就準備半馬以上，長跑距離要保守增加，先以完賽和無傷為主。");
  }
  if (injury === "tight") {
    notes.push("目前偶爾緊繃，強度課後 24 小時內若不適感上升，下一課直接改輕鬆跑。");
  }
  if (injury === "recovering") {
    notes.push("剛恢復訓練，這份菜單會降低高峰跑量與快課刺激，任何疼痛回來都先休息。");
  }
  if (intensity === "push" && weeklyKm < 18) {
    notes.push("週跑量還不高時選積極突破，容易把壓力集中在單次課表，請優先把頻率跑穩。");
  }
  return notes.length ? notes : ["強度日之間至少隔 48 小時；若疼痛改成休息或步行，菜單要讓身體吸收而不是硬撐。"];
}

function shouldUseRunWalk(level, experience, priority, injury) {
  return level === "beginner" || experience === "rookie" || priority === "habit" || injury === "recovering";
}

function runWalkStageForWeek(week, weekCount, injury) {
  const stageCount = injury === "recovering" ? 4 : runWalkStages.length;
  const step = Math.max(1, Math.ceil(weekCount / stageCount));
  const stageIndex = clampNumber(Math.ceil(week / step), 1, stageCount) - 1;
  return runWalkStages[stageIndex];
}

function supportWorkoutFor(priority, injury) {
  if (injury === "recovering") {
    return "徒手肌力 15-20 分鐘：臀橋、鳥狗、側棒式、提踵；全程無痛才做。";
  }
  if (priority === "pb") {
    return "徒手肌力 25 分鐘：深蹲、弓箭步、核心棒式、提踵，幫助跑姿穩定。";
  }
  return "徒手肌力 20-25 分鐘：深蹲、臀橋、棒式、髖部活動，讓跑步更輕鬆。";
}

function isHalfMarathonGoal(goalProfile) {
  return goalProfile?.distanceKm >= 20.5 && goalProfile?.distanceKm < 22;
}

function buildTrainingSchedule(dayCount, level, priority, currentWeek, paceProfile, longRunDay, intensity, injury, experience, readiness, goalProfile, adjustment = null) {
  const isCautious = intensity === "safe" || injury === "recovering";
  const isHalf = isHalfMarathonGoal(goalProfile);
  const longRunLabel = weekdayLabels[longRunDay] || "週日";
  const trainingRace = currentWeek.trainingRace || null;
  const hasSundayTrainingRace = Boolean(trainingRace);
  const raceTitle = trainingRace?.race_name || "已報名賽事";
  const raceWork = `${raceTitle}｜以賽代訓；依賽程距離與身體狀態調整配速，賽後以恢復為優先`;
  const preRaceWork = `賽前休息或 20-30 分鐘輕鬆跑，保持放鬆；週日 ${raceTitle} 以賽代訓，不安排長跑`;
  const useRunWalk = shouldUseRunWalk(level, experience, priority, injury);
  const runWalk = runWalkStageForWeek(currentWeek.week, currentWeek.weekCount || 12, injury);
  const { recoveryRange, easyRange, steadyRange, tempoRange, intervalRange, longRange, marathonRange } = paceProfile;
  const qualityMode = adjustment?.qualityMode || "keep";
  const qualityFocus = currentWeek.qualityFocus || qualityFocusForWeek(currentWeek.week, currentWeek.phase, goalProfile);
  const season = currentWeek.season || seasonalTrainingContext(TODAY);
  const recovery = "伸展、活動度或完整休息";
  const support = isHalf
    ? `${supportWorkoutFor(priority, injury)} 可用騎車、游泳或快走替代一堂恢復跑，降低衝擊。`
    : supportWorkoutFor(priority, injury);
  const easyKm = Math.max(3, Math.round((currentWeek.weeklyKm - currentWeek.longRunKm) / Math.max(2, dayCount - 1)));
  const mediumKm = clampNumber(Math.round(currentWeek.longRunKm * 0.7), 5, Math.max(6, currentWeek.longRunKm - 2));
  const shortTempoMinutes = isCautious || readiness === "busy" ? "12-18" : season.qualityFactor < 1 ? "18-25" : "20-30";
  const intervalSets = season.qualityFactor < 1 ? "4-5" : "5-6";
  const hillSets = season.qualityFactor < 1 ? "5-6" : "6-8";
  const specificSets = season.qualityFactor < 1 ? "2" : "2-3";
  const longProgression = goalProfile.distanceKm >= 21 && currentWeek.phase === "專項" && injury === "none" && readiness !== "tired"
    ? `${currentWeek.longRunKm}km，前段 ${longRange}，最後 20-30 分鐘逐步收到 ${steadyRange}`
    : `${currentWeek.longRunKm}km，${longRange}`;
  const qualityByFocus = qualityFocus.type === "技巧"
    ? `坡跑 ${hillSets} 組 × 45-60 秒，上坡穩定出力；前後各慢跑 10 分鐘，恢復段維持 ${recoveryRange}`
    : qualityFocus.type === "間歇"
      ? `間歇 ${intervalSets} 組 × 3 分鐘，控制在 ${intervalRange}；每組慢跑 2 分鐘恢復`
      : qualityFocus.type === "專項"
        ? goalProfile.distanceKm >= 21
          ? `目標配速 ${specificSets} 組 × 10 分鐘，控制在 ${marathonRange}；組間慢跑 3 分鐘`
          : `目標配速 3 組 × 6-8 分鐘，控制在 ${tempoRange}；組間慢跑 2 分鐘`
        : qualityFocus.type === "喚醒"
          ? `配速喚醒 6 組 × 1 分鐘，控制在 ${tempoRange}；每組慢跑 90 秒，不累積疲勞`
          : `節奏跑 ${shortTempoMinutes} 分鐘，控制在 ${tempoRange}`;
  const baseQuality = useRunWalk
    ? `${runWalk.title}：${runWalk.work}`
    : injury === "recovering"
      ? `有氧穩定跑 20-30 分鐘，${easyRange}`
      : goalProfile.distanceKm >= 42 && currentWeek.phase === "專項" && qualityFocus.type === "專項"
            ? `全馬配速段 2 × 15 分鐘，控制在 ${marathonRange}；組間慢跑 5 分鐘`
            : level === "advanced" && priority === "pb" && intensity === "push" && readiness !== "busy" && qualityFocus.type === "間歇"
              ? `Cruise intervals 4-5 × 1km，控制在 ${intervalRange}；每趟慢跑 90 秒恢復`
              : priority === "habit"
                ? `漸進跑 20 分鐘，最後 5-8 分鐘收進 ${steadyRange}`
                : qualityByFocus;
  const quality = useRunWalk
    ? baseQuality
    : qualityMode === "remove"
      ? `改恢復跑 25-40 分鐘，控制在 ${easyRange}；若腿部仍不舒服就改休息`
      : qualityMode === "reduced"
        ? `縮短版重點課：15-20 分鐘穩定跑，控制在 ${steadyRange}，全程保留餘裕`
        : baseQuality;

  if (dayCount <= 3) {
    const compactSchedule = [
      { day: "第 1 跑", type: useRunWalk ? "跑走" : "輕鬆", work: useRunWalk ? quality : `${easyKm}km，${easyRange}` },
      { day: "第 2 跑", type: useRunWalk ? "輕鬆" : qualityFocus.label, work: useRunWalk ? `${Math.max(20, easyKm * 7)} 分鐘輕鬆跑走，${runWalk.cue}` : quality },
      { day: longRunLabel, type: hasSundayTrainingRace ? "賽前恢復" : "長跑", work: hasSundayTrainingRace ? preRaceWork : (useRunWalk ? `跑走長課 ${Math.max(30, currentWeek.longRunKm * 7)} 分鐘，跑段全程可聊天` : longProgression) },
      ...(hasSundayTrainingRace ? [{ day: "週日", type: "以賽代訓", work: raceWork }] : []),
      { day: "支援日", type: "徒手", work: support },
    ];
    return compactSchedule;
  }

  const schedule = [
    { day: "週二", type: useRunWalk ? "跑走" : "恢復", work: useRunWalk ? quality : `恢復跑 ${Math.max(4, easyKm - 1)}km，${recoveryRange}` },
    { day: "週四", type: useRunWalk ? "輕鬆" : (qualityMode === "remove" ? "恢復" : qualityFocus.label), work: useRunWalk ? `${Math.max(20, easyKm * 7)} 分鐘輕鬆跑走，${runWalk.cue}` : quality },
    { day: "週五", type: goalProfile.distanceKm >= 21 ? "中長跑" : "恢復", work: dayCount >= 4 ? (goalProfile.distanceKm >= 21 ? `${mediumKm}-${mediumKm + 2}km 穩定跑，控制在 ${qualityMode === "remove" ? easyRange : steadyRange}` : `短恢復跑 25-35 分鐘，${easyRange}`) : recovery },
    { day: longRunLabel, type: hasSundayTrainingRace ? "賽前恢復" : "長跑", work: hasSundayTrainingRace ? preRaceWork : longProgression },
    ...(hasSundayTrainingRace ? [{ day: "週日", type: "以賽代訓", work: raceWork }] : []),
    { day: "支援日", type: "徒手", work: support },
  ];

  if (dayCount >= 5) {
    schedule.splice(1, 0, { day: "週三", type: "補量", work: `${Math.max(4, easyKm)}km 輕鬆跑或跑走，${easyRange}` });
  }

  return schedule;
}

function buildPlanSnapshot() {
  return buildPlan({
    athlete: els.planAthlete?.value,
    experience: els.planExperience?.value,
    goal: els.planGoal?.value,
    level: els.planLevel?.value,
    injury: els.planInjury?.value,
    readiness: els.planReadiness?.value,
    days: els.planDays?.value,
    weeks: els.planWeeks?.value,
    finishInput: els.planFinish?.value,
    paceInput: els.planPace?.value,
    raceDateInput: els.planRaceDate?.value,
    weeklyKmInput: els.planWeeklyKm?.value,
    longRunInput: els.planLongRun?.value,
    longRunDay: els.planLongRunDay?.value,
    priorityInput: els.planPriority?.value,
    intensity: els.planIntensity?.value,
    selectedWeekInput: state.planWeek,
  });
}

function buildPlan(profileInput) {
  const {
    athlete,
    experience,
    goal,
    level,
    injury,
    readiness,
    days,
    weeks,
    finishInput,
    paceInput,
    raceDateInput,
    weeklyKmInput,
    longRunInput,
    longRunDay,
    priorityInput,
    intensity,
    selectedWeekInput,
  } = profileInput;
  const goalProfile = planProfiles[goal] || planProfiles["10k"];
  const levelProfile = levelProfiles[level] || levelProfiles.steady;
  const dayCount = Number(days);
  const raceWindow = weeksUntilRace(raceDateInput);
  const weekCount = clampNumber(raceWindow ? raceWindow.weeks : Number(weeks), 1, 20);
  const weeklyKm = Number(weeklyKmInput) || 18;
  const longRunKm = Number(longRunInput) || 8;
  const priority = priorityInput || "finish";
  const athleteName = String(athlete || "").trim() || "自訂選手";
  const safeExperience = experience || "regular";
  const safeInjury = injury || "none";
  const safeReadiness = readiness || "normal";
  const safeIntensity = intensity || "safe";
  const safeLongRunDay = longRunDay || "sun";
  const finishSeconds = parseDuration(finishInput);
  const inputPace = parsePace(paceInput);
  const racePace = finishSeconds
    ? finishSeconds / goalProfile.distanceKm
    : inputPace || goalProfile.defaultPace;
  const targetFinish = finishSeconds || racePace * goalProfile.distanceKm;
  const paceProfile = buildPaceProfile(
    goalProfile,
    racePace,
    weeklyKm,
    longRunKm,
    level,
    safeExperience,
    safeReadiness,
    safeInjury,
    priority,
    safeIntensity,
  );
  const targets = goalTrainingTargets(goalProfile, level, weeklyKm, longRunKm, priority, safeExperience, safeIntensity, safeInjury, safeReadiness, weekCount);
  const weeklyBlocks = attachRegisteredRacesToWeeks(buildWeeklyBlocks(weekCount, targets, goalProfile, raceDateInput));
  const selectedWeek = clampNumber(Number(selectedWeekInput) || 1, 1, weekCount);
  const currentWeek = weeklyBlocks[selectedWeek - 1];
  const usesRunWalk = shouldUseRunWalk(level, safeExperience, priority, safeInjury);
  const runWalkStage = runWalkStageForWeek(selectedWeek, weekCount, safeInjury);
  const usesHalfStrategy = isHalfMarathonGoal(goalProfile);
  const schedule = buildTrainingSchedule(dayCount, level, priority, currentWeek, paceProfile, safeLongRunDay, safeIntensity, safeInjury, safeExperience, safeReadiness, goalProfile);
  const riskNotes = buildRiskNotes(goalProfile, level, dayCount, weekCount, weeklyKm, longRunKm, priority, safeExperience, safeInjury, safeIntensity);
  const progression = buildProgression(weekCount, raceWindow);

  return {
    athleteName,
    experience: safeExperience,
    goalProfile,
    levelProfile,
    injury: safeInjury,
    readiness: safeReadiness,
    schedule,
    progression,
    weekCount,
    racePace,
    trainingRacePace: paceProfile.trainingRacePace,
    targetFinish,
    recoveryRange: paceProfile.recoveryRange,
    easyRange: paceProfile.easyRange,
    steadyRange: paceProfile.steadyRange,
    longRange: paceProfile.longRange,
    tempoRange: paceProfile.tempoRange,
    intervalRange: paceProfile.intervalRange,
    marathonRange: paceProfile.marathonRange,
    paceProfile,
    raceWindow,
    raceDateInput,
    dayCount,
    longRunDay: safeLongRunDay,
    priority,
    intensity: safeIntensity,
    weeklyBlocks,
    currentWeek,
    selectedWeek,
    targets,
    riskNotes,
    usesRunWalk,
    runWalkStage,
    usesHalfStrategy,
  };
}

function buildCoachInsights(plan, adjustment, displayWeek, displaySchedule) {
  const risks = [];
  const strengths = [];
  const nextActions = [];
  let score = 82;
  const distance = plan.goalProfile.distanceKm;
  const longRunRatio = plan.targets.baseKm > 0 ? plan.targets.baseLongRun / plan.targets.baseKm : 0;

  if (plan.dayCount >= 4) {
    strengths.push("每週頻率足夠，比只靠週末長跑更容易穩定進步。");
    score += 4;
  } else {
    risks.push("每週 3 天可完賽，但進步空間有限，長跑與重點課之間要留足恢復。");
    score -= distance >= 21 ? 8 : 4;
  }

  if (distance >= 21 && plan.targets.baseKm < 18) {
    risks.push("半馬以上目標目前週跑量偏低，前 2-3 週先補有氧底，不急著加速。");
    score -= 10;
  }
  if (distance >= 42 && plan.targets.baseKm < 30) {
    risks.push("全馬目標需要更長時間堆跑量，這份課表應先當基礎期，不建議直接挑戰 PB。");
    score -= 12;
  }
  if (longRunRatio > 0.45) {
    risks.push("長跑占週跑量比例偏高，容易週末練太重，建議平日補一趟輕鬆跑。");
    score -= 8;
  } else {
    strengths.push("長跑比例尚可，課表壓力不會全部集中在單日。");
  }
  if (plan.goalProfile.distanceKm >= 21 && plan.dayCount >= 4) {
    strengths.push("課表已保留中長跑位置，耐力不會只靠單次長跑硬撐。");
  }

  if (plan.injury === "recovering") {
    risks.push("剛恢復訓練時先取消間歇，連續兩週無痛再恢復節奏跑。");
    score -= 14;
  } else if (plan.injury === "tight") {
    risks.push("偶爾緊繃代表恢復訊號要盯緊，快課後 24 小時若仍不舒服就降載。");
    score -= 6;
  }

  if (plan.readiness === "tired") {
    risks.push("近期疲勞偏高，本週先降 15-25% 跑量，保留一趟輕鬆跑和長跑即可。");
    score -= 12;
  }
  if (plan.readiness === "busy") {
    risks.push("時間不穩時不要硬補課，優先保留長跑與一堂重點課，其餘用短恢復跑補足。");
    score -= 5;
  }
  if (plan.readiness === "confident") {
    strengths.push("近期狀態好，可以小幅推進，但同一週不要同時加跑量又加強度。");
    score += 4;
  }

  if (plan.priority === "pb" && plan.intensity !== "push") {
    nextActions.push("若目標是 PB，先把強度偏好調到均衡或積極，再看身體反應微調。");
  }
  if (plan.priority === "habit") {
    nextActions.push("把完成率放在第一順位，連續 3 週有跑比單週跑很猛更重要。");
  }
  if (plan.usesRunWalk) {
    strengths.push("目前課表採跑走交替，會先建立頻率與耐受度，再逐步增加連續跑時間。");
    nextActions.push(`本週跑走階段是「${plan.runWalkStage.title}」，能穩定完成再進下一階段。`);
  }
  if (plan.usesHalfStrategy) {
    strengths.push("半馬課表已把長跑、慢跑比例、坡跑與賽前減量拆開，不只看單次配速。");
    nextActions.push("半馬長跑不要每週硬衝；賽前 2-3 週到高峰後就開始保留體力。");
  }
  if (plan.paceProfile.conservativeOffset >= 12) {
    risks.push("目前訓練配速已刻意放保守，代表目標能力和現在可吸收的刺激還有落差。");
    nextActions.push("先把恢復跑與中長跑完成度拉穩，再逐步把節奏跑收進目標配速附近。");
    score -= 6;
  } else {
    strengths.push("訓練配速和目標能力差距不大，適合加入更明確的專項課。");
  }
  if (plan.raceWindow && plan.raceWindow.days <= 21) {
    risks.push("距離目標賽事很近，現在重點是維持手感與恢復，不適合大幅增加跑量。");
    score -= 6;
  }

  const qualityWorkout = displaySchedule.find((item) => !["跑走", "輕鬆", "恢復", "中長跑", "長跑", "徒手", "補量"].includes(item.type));
  if (adjustment.source === "feedback" && adjustment.qualityMode === "remove") {
    risks.unshift(`第 ${adjustment.previousWeek} 週的完成度與恢復訊號不足；本週已取消品質課，總量調整為 ${Math.round(adjustment.factor * 100)}%。`);
    nextActions.unshift("這週只完成恢復跑與保守長跑，不補做漏掉的品質課；疼痛持續或加劇就停止跑步並尋求專業評估。");
    score -= 12;
  } else if (adjustment.source === "feedback" && adjustment.qualityMode === "reduced") {
    risks.unshift(`第 ${adjustment.previousWeek} 週只部分吸收訓練；本週品質課已縮短、長跑調整為 ${Math.round(adjustment.longRunFactor * 100)}%。`);
    nextActions.unshift("先把恢復跑、縮短版品質課與長跑完成；下週是否推進，交給新的完成度與恢復紀錄決定。");
    score -= 5;
  } else if (adjustment.source === "feedback" && adjustment.factor > 1) {
    strengths.unshift(`第 ${adjustment.previousWeek} 週回饋顯示吸收穩定，本週僅小幅推進到 ${Math.round(adjustment.factor * 100)}% 跑量。`);
    nextActions.unshift("狀態好也只照既定課表完成，不額外加第二堂品質課或拉長長跑。");
    score += 2;
  }
  if (displayWeek.season?.qualityFactor < 1) {
    nextActions.push(`${displayWeek.season.label}：${displayWeek.season.paceNote}`);
  }
  nextActions.push(`本週先完成第 ${plan.selectedWeek} 週課表，重點是 ${displayWeek.focus}。${qualityWorkout ? `品質課為「${qualityWorkout.type}」。` : "本週以恢復為主。"}`);
  nextActions.push(`長跑控制在 ${plan.longRange}，跑完隔天若疲勞超過 24 小時，下週先降 10-15% 跑量。`);

  const finalScore = clampNumber(Math.round(score), 35, 96);
  const status = adjustment.qualityMode === "remove"
    ? "恢復降載"
    : adjustment.qualityMode === "reduced"
      ? "保守調整"
      : adjustment.factor > 1
        ? "小幅推進"
        : finalScore >= 82 ? "穩定推進" : finalScore >= 65 ? "保守調整" : "先降載";
  const mainAdvice = adjustment.qualityMode === "remove"
    ? "本週的任務是恢復，不是補課。先讓疼痛與疲勞下降，再用下一週紀錄決定何時恢復品質課。"
    : adjustment.qualityMode === "reduced"
      ? "本週維持訓練節奏但不追配速；縮短品質課已是計畫的一部分，不需要額外補量。"
      : adjustment.factor > 1
        ? "這週可以依計畫小幅推進，但只增加一個變因：既不額外加快，也不額外拉長。"
        : finalScore >= 82
          ? "目前設定合理，可以照課表推進。重點是穩定完成，不要因為狀態好就臨時多加一堂快課。"
          : finalScore >= 65
            ? "這份課表可用，但需要保守執行。先讓身體吸收訓練，再逐步把配速和跑量拉上來。"
            : "目前風險偏高，建議先把課表當恢復與打底，不要急著追目標配速。";
  const tiredReply = adjustment.qualityMode === "remove"
    ? "課表已進入恢復降載，今天不需要補任何課；以休息、步行或無痛活動度訓練為主。"
    : adjustment.qualityMode === "reduced"
      ? "課表已縮短品質課；今天仍覺得沉重就直接改恢復跑，並把這個狀態留給下週調整。"
      : "今天很累就改 20-30 分鐘輕鬆跑或休息。疲勞是資料，不是失敗；連續兩天沉重就把本週重點課取消。";

  return {
    score: finalScore,
    status,
    mainAdvice,
    strengths: strengths.slice(0, 3),
    risks: risks.slice(0, 4),
    nextActions: nextActions.slice(0, 3),
    encouragement: `${plan.athleteName}，你現在最該追的是可持續的完成率。每週穩穩完成 80% 課表，會比偶爾爆量更接近目標。`,
    replies: {
      tired: tiredReply,
      pain: "如果是尖銳痛、跛行或越跑越痛，今天不要跑。若只是輕微緊繃，改步行、伸展與睡眠，隔天再評估。",
      faster: "想跑快先不要每趟都加速。保留一堂節奏或間歇，其餘維持輕鬆跑，讓快課真的有品質。",
      taper: "賽前一週跑量降到平常 50-60%，保留短暫配速感，不做新的長跑、新鞋或新補給測試。",
    },
  };
}

function buildPlanCalendar(plan) {
  const anchor = parseDateAsUtc(plan.raceDateInput || TODAY);
  const start = new Date(anchor.getTime() - (plan.raceWindow ? (plan.weekCount - 1) * 7 * 86400000 : 0));
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Runner Plaza//Training Plan//ZH-TW",
    "CALSCALE:GREGORIAN",
  ];

  plan.weeklyBlocks.forEach((week, weekIndex) => {
    const weekStart = new Date(start.getTime() + weekIndex * 7 * 86400000);
    const schedule = buildTrainingSchedule(
      plan.dayCount,
      els.planLevel?.value,
      plan.priority,
      week,
      plan.paceProfile,
      plan.longRunDay,
      plan.intensity,
      plan.injury,
      plan.experience,
      plan.readiness,
      plan.goalProfile,
      null,
    );
    schedule.forEach((item, itemIndex) => {
      const date = new Date(weekStart.getTime() + itemIndex * 86400000);
      const day = formatUtcIcsDate(date);
      const uid = `${slugifyFileName(plan.athleteName)}-${week.week}-${itemIndex}@runner-plaza`;
      lines.push(
        "BEGIN:VEVENT",
        `UID:${escapeIcsText(uid)}`,
        `DTSTAMP:${day}T000000Z`,
        `DTSTART;VALUE=DATE:${day}`,
        `SUMMARY:${escapeIcsText(`第 ${week.week} 週 ${item.type}`)}`,
        `DESCRIPTION:${escapeIcsText(`${item.day}｜${item.work}`)}`,
        "END:VEVENT",
      );
    });
  });

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

function buildGarminGuide(plan) {
  const rows = [
    `${plan.athleteName} - ${plan.goalProfile.title}`,
    `完賽目標：${formatDuration(plan.targetFinish)}｜比賽配速：${formatPace(plan.racePace)}｜週數：${plan.weekCount}`,
    "",
    "Garmin Connect 建課摘要",
    "說明：Garmin 手錶要吃到結構化課表，通常需在 Garmin Connect 建立訓練並同步到裝置，或使用 Garmin Training API/第三方平台。這份檔案提供手動建立每週課表的內容。",
    "",
  ];
  plan.weeklyBlocks.forEach((week) => {
    const schedule = buildTrainingSchedule(
      plan.dayCount,
      els.planLevel?.value,
      plan.priority,
      week,
      plan.paceProfile,
      plan.longRunDay,
      plan.intensity,
      plan.injury,
      plan.experience,
      plan.readiness,
      plan.goalProfile,
      null,
    );
    rows.push(`第 ${week.week} 週｜${week.phase}｜${week.weeklyKm} km｜長跑 ${week.longRunKm} km`);
    schedule.forEach((item) => rows.push(`- ${item.day} ${item.type}：${item.work}`));
    rows.push("");
  });
  return rows.join("\n");
}

function parseDateAsUtc(dateText) {
  const [year, month, day] = String(dateText || TODAY).split("-").map(Number);
  return new Date(Date.UTC(year || 2026, (month || 1) - 1, day || 1));
}

function formatUtcIcsDate(date) {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("");
}

function downloadPlanCalendar() {
  const plan = buildPlanSnapshot();
  downloadTextFile(`${slugifyFileName(plan.athleteName)}-training-plan.ics`, buildPlanCalendar(plan), "text/calendar;charset=utf-8");
}

function downloadGarminGuide() {
  const plan = buildPlanSnapshot();
  downloadTextFile(`${slugifyFileName(plan.athleteName)}-garmin-workouts.txt`, buildGarminGuide(plan));
}

function renderPlan() {
  if (!els.planOutput) {
    return;
  }
  const plan = buildPlanSnapshot();
  const {
    athleteName,
    experience,
    goalProfile,
    levelProfile,
    injury,
    readiness,
    schedule,
    progression,
    weekCount,
    racePace,
    trainingRacePace,
    targetFinish,
    recoveryRange,
    easyRange,
    steadyRange,
    longRange,
    tempoRange,
    intervalRange,
    marathonRange,
    paceProfile,
    raceWindow,
    dayCount,
    longRunDay,
    priority,
    intensity,
    weeklyBlocks,
    currentWeek,
    selectedWeek,
    targets,
    riskNotes,
    usesRunWalk,
    runWalkStage,
    usesHalfStrategy,
  } = plan;

  state.planWeek = selectedWeek;
  const progressSignature = planProgressSignature(plan);
  const completedWeeks = loadPlanProgress(progressSignature);
  const feedbackEntries = loadPlanFeedback(progressSignature);
  const selectedWeekDone = completedWeeks.has(selectedWeek);
  const completedCount = completedWeeks.size;
  const completionPercent = Math.round((completedCount / Math.max(weekCount, 1)) * 100);
  const adjustment = weekAdjustmentFor(plan, completedWeeks, feedbackEntries);
  const displayWeek = adjustedTrainingWeek(currentWeek, adjustment);
  const displaySchedule = buildTrainingSchedule(dayCount, els.planLevel?.value, priority, displayWeek, paceProfile, longRunDay, intensity, injury, experience, readiness, goalProfile, adjustment);

  const priorityLabel = {
    finish: "穩定完賽",
    pb: "挑戰 PB",
    habit: "建立習慣",
  }[priority] || "穩定完賽";

  const experienceLabel = experienceLabels[experience] || experienceLabels.regular;
  const injuryLabel = injuryLabels[injury] || injuryLabels.none;
  const readinessLabel = readinessLabels[readiness] || readinessLabels.normal;
  const intensityLabel = intensityLabels[intensity] || intensityLabels.safe;
  const longRunDayLabel = weekdayLabels[longRunDay] || "週日";
  const coach = buildCoachInsights(plan, adjustment, displayWeek, displaySchedule);

  els.planOutput.innerHTML = `
    <div class="plan-hero">
      <div>
        <span>${escapeHtml(athleteName)} · ${escapeHtml(weekCount)} 週自訂菜單</span>
        <strong>${escapeHtml(goalProfile.title)}</strong>
        <p>${escapeHtml(raceWindow ? `賽事 ${raceWindow.label}，剩 ${raceWindow.days} 天` : `目標完賽 ${formatDuration(targetFinish)}`)}</p>
      </div>
      <dl>
        <div><dt>完賽</dt><dd>${escapeHtml(formatDuration(targetFinish))}</dd></div>
        <div><dt>目標配速</dt><dd>${escapeHtml(formatPace(racePace))}</dd></div>
        <div><dt>訓練基準</dt><dd>${escapeHtml(formatPace(trainingRacePace))}</dd></div>
        <div><dt>目標</dt><dd>${escapeHtml(priorityLabel)}</dd></div>
      </dl>
    </div>
    <div class="training-summary training-summary-hero">
      <div><span>目前週跑量</span><strong>${escapeHtml(targets.baseKm)} km</strong></div>
      <div><span>高峰週跑量</span><strong>${escapeHtml(targets.peakKm)} km</strong></div>
      <div><span>目前長跑</span><strong>${escapeHtml(targets.baseLongRun)} km</strong></div>
      <div><span>高峰長跑</span><strong>${escapeHtml(targets.peakLongRun)} km</strong></div>
      <div><span>每週頻率</span><strong>${escapeHtml(dayCount)} 天</strong></div>
      <div><span>長跑日</span><strong>${escapeHtml(longRunDayLabel)}</strong></div>
    </div>
    <details class="training-accordion training-accordion-primary" open>
      <summary>
        <div class="training-accordion-summary">
          <span>本週課表</span>
          <strong>第 ${escapeHtml(selectedWeek)} 週 · ${escapeHtml(displayWeek.weeklyKm)} km / 長跑 ${escapeHtml(displayWeek.longRunKm)} km</strong>
          <p>${escapeHtml(adjustment.status)} · ${escapeHtml(adjustment.note)}</p>
        </div>
      </summary>
      <div class="training-accordion-body">
        <div class="plan-note">
          <strong>${escapeHtml(goalProfile.focus)}</strong>
          <p>${escapeHtml(progression)} 依照 ${escapeHtml(experienceLabel)}、${escapeHtml(injuryLabel)}、${escapeHtml(intensityLabel)} 調整跑量與強度。${escapeHtml(paceProfile.source)}${escapeHtml(levelProfile.note)}檢查點：${escapeHtml(goalProfile.benchmark)}。</p>
          <p>本週品質主題：${escapeHtml(displayWeek.qualityFocus.label)}，${escapeHtml(displayWeek.qualityFocus.focus)}。${escapeHtml(displayWeek.season.paceNote)}</p>
        </div>
        <div class="plan-export-actions" aria-label="課表匯出">
          <button class="export-button" type="button" data-export-plan="calendar">匯出行事曆</button>
          <button class="export-button" type="button" data-export-plan="garmin">Garmin 建課摘要</button>
        </div>
        <div class="plan-progress-panel">
          <div>
            <span>完成進度</span>
            <strong>${escapeHtml(completedCount)} / ${escapeHtml(weekCount)} 週</strong>
            <p>${escapeHtml(completionPercent)}% · ${escapeHtml(adjustment.status)}。${escapeHtml(adjustment.note)}</p>
          </div>
          <button class="${selectedWeekDone ? "active" : ""}" type="button" data-toggle-week-complete>
            ${selectedWeekDone ? "取消本週完成" : "標記本週完成"}
          </button>
        </div>
        <div class="plan-week-title">
          <span>第 ${escapeHtml(selectedWeek)} 週執行課表</span>
          <strong>${escapeHtml(displayWeek.weeklyKm)} km / 長跑 ${escapeHtml(displayWeek.longRunKm)} km</strong>
        </div>
        <div class="plan-table" role="table" aria-label="每週課表">
          ${displaySchedule.map((item) => `
            <div class="plan-row" role="row">
              <span>${escapeHtml(item.day)}</span>
              <strong>${escapeHtml(item.type)}</strong>
              <p>${escapeHtml(item.work)}</p>
            </div>
          `).join("")}
        </div>
      </div>
    </details>
    <details class="training-accordion">
      <summary>
        <div class="training-accordion-summary">
          <span>配速與策略</span>
          <strong>${escapeHtml(goalProfile.title)} · ${escapeHtml(priorityLabel)}</strong>
          <p>${escapeHtml(experienceLabel)} / ${escapeHtml(injuryLabel)} / ${escapeHtml(intensityLabel)}</p>
        </div>
      </summary>
      <div class="training-accordion-body">
        <div class="profile-summary">
          <div><span>選手</span><strong>${escapeHtml(athleteName)}</strong></div>
          <div><span>跑齡</span><strong>${escapeHtml(experienceLabel)}</strong></div>
          <div><span>傷痛</span><strong>${escapeHtml(injuryLabel)}</strong></div>
          <div><span>狀態</span><strong>${escapeHtml(readinessLabel)}</strong></div>
          <div><span>強度</span><strong>${escapeHtml(intensityLabel)}</strong></div>
        </div>
        <div class="pace-zones">
          <div><span>恢復跑</span><strong>${escapeHtml(recoveryRange)}</strong></div>
          <div><span>輕鬆跑</span><strong>${escapeHtml(easyRange)}</strong></div>
          <div><span>穩定跑</span><strong>${escapeHtml(steadyRange)}</strong></div>
          <div><span>節奏跑</span><strong>${escapeHtml(tempoRange)}</strong></div>
          <div><span>間歇</span><strong>${escapeHtml(intervalRange)}</strong></div>
          <div><span>長跑</span><strong>${escapeHtml(longRange)}</strong></div>
          ${goalProfile.distanceKm >= 21 ? `<div><span>目標配速段</span><strong>${escapeHtml(marathonRange)}</strong></div>` : ""}
        </div>
        ${usesRunWalk ? `
          <div class="plan-method-card">
            <span>新手跑走進階</span>
            <strong>${escapeHtml(runWalkStage.title)}</strong>
            <p>${escapeHtml(runWalkStage.work)}。完成這一階段覺得穩、隔天恢復正常，再進入下一階段。</p>
          </div>
        ` : usesHalfStrategy ? `
          <div class="plan-method-card half-plan-card">
            <span>${escapeHtml(halfMarathonStrategy.title)}</span>
            <strong>${escapeHtml(halfMarathonStrategy.summary)}</strong>
            <ul>
              ${halfMarathonStrategy.points.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}
            </ul>
          </div>
        ` : `
          <div class="plan-method-card">
            <span>訓練結構</span>
            <strong>輕鬆、恢復、品質與長跑會隨週期輪替</strong>
            <p>品質課會在節奏、間歇、坡跑與目標配速間輪替；完成度、疼痛、睡眠與季節條件會決定是否保留、縮短或換成恢復跑。</p>
          </div>
        `}
        <div class="risk-panel">
          <strong>調整提醒</strong>
          <ul>
            ${riskNotes.map((note) => `<li>${escapeHtml(note)}</li>`).join("")}
          </ul>
        </div>
        <div class="plan-adjustment-panel">
          <strong>這週自動調整</strong>
          <p>${escapeHtml(adjustment.note)}</p>
          <div class="plan-adjustment-metrics">
            <div><span>調整來源</span><strong>${escapeHtml(adjustment.source === "feedback" ? `第 ${adjustment.previousWeek} 週回饋` : adjustment.source === "completion" ? "完成標記" : "初始週" )}</strong></div>
            <div><span>總量倍率</span><strong>${escapeHtml(`${Math.round((adjustment.factor || 1) * 100)}%`)}</strong></div>
            <div><span>長跑倍率</span><strong>${escapeHtml(`${Math.round((adjustment.longRunFactor || adjustment.factor || 1) * 100)}%`)}</strong></div>
            <div><span>品質課</span><strong>${escapeHtml(adjustment.qualityMode === "remove" ? "取消改恢復" : adjustment.qualityMode === "reduced" ? "保留但縮短" : "照常保留")}</strong></div>
          </div>
        </div>
      </div>
    </details>
    <details class="training-accordion">
      <summary>
        <div class="training-accordion-summary">
          <span>週數切換</span>
          <strong>${escapeHtml(weekCount)} 週週期總覽</strong>
          <p>切換不同週次，查看該週跑量、長跑與重點。</p>
        </div>
      </summary>
      <div class="training-accordion-body">
        <div class="phase-table" aria-label="週數切換">
          ${weeklyBlocks.map((week) => `
            <button class="${week.week === selectedWeek ? "active" : ""} ${completedWeeks.has(week.week) ? "completed" : ""}" type="button" data-plan-week="${escapeHtml(week.week)}">
              <span>第 ${escapeHtml(week.week)} 週 · ${escapeHtml(week.phase)}</span>
              <strong>${escapeHtml(week.weeklyKm)} km</strong>
              <p>長跑 ${escapeHtml(week.longRunKm)} km · ${escapeHtml(week.focus)}</p>
            </button>
          `).join("")}
        </div>
      </div>
    </details>
    <details class="training-accordion">
      <summary>
        <div class="training-accordion-summary">
          <span>教練分析</span>
          <strong>${escapeHtml(coach.status)} · 評分 ${escapeHtml(coach.score)}</strong>
          <p>${escapeHtml(coach.mainAdvice)}</p>
        </div>
      </summary>
      <div class="training-accordion-body">
        <div class="coach-panel">
          <div class="coach-header">
            <div>
              <span>Personal Coach</span>
              <strong>教練分析 · ${escapeHtml(coach.status)}</strong>
              <p>${escapeHtml(coach.mainAdvice)}</p>
            </div>
            <div class="coach-score" aria-label="教練評分">${escapeHtml(coach.score)}</div>
          </div>
          <div class="coach-grid">
            <section>
              <h3>做得好的地方</h3>
              <ul>${coach.strengths.map((item) => `<li>${escapeHtml(item)}</li>`).join("") || "<li>先把資料填完整，系統會更準確判斷訓練狀態。</li>"}</ul>
            </section>
            <section>
              <h3>需要留意</h3>
              <ul>${coach.risks.map((item) => `<li>${escapeHtml(item)}</li>`).join("") || "<li>目前沒有明顯高風險設定，照課表跑並觀察恢復即可。</li>"}</ul>
            </section>
            <section>
              <h3>下一步</h3>
              <ul>${coach.nextActions.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
            </section>
          </div>
          <div class="coach-chat">
            <div>
              <strong>問教練</strong>
              <p id="coach-response">${escapeHtml(coach.encouragement)}</p>
            </div>
            <div class="coach-questions" aria-label="教練問答">
              <button type="button" data-coach-question="tired">今天很累</button>
              <button type="button" data-coach-question="pain">有點痛</button>
              <button type="button" data-coach-question="faster">想跑快</button>
              <button type="button" data-coach-question="taper">賽前一週</button>
            </div>
          </div>
        </div>
      </div>
    </details>
  `;

  els.planOutput.querySelectorAll("[data-plan-week]").forEach((button) => {
    button.addEventListener("click", () => {
      state.planWeek = Number(button.dataset.planWeek) || 1;
      savePlanSettings();
      renderPlan();
    });
  });
  els.planOutput.querySelector("[data-toggle-week-complete]")?.addEventListener("click", () => {
    if (state.completedPlanWeeks.has(selectedWeek)) {
      state.completedPlanWeeks.delete(selectedWeek);
    } else {
      state.completedPlanWeeks.add(selectedWeek);
    }
    savePlanProgress(progressSignature);
    renderPlan();
  });
  els.planOutput.querySelector("[data-export-plan='calendar']")?.addEventListener("click", downloadPlanCalendar);
  els.planOutput.querySelector("[data-export-plan='garmin']")?.addEventListener("click", downloadGarminGuide);
  els.planOutput.querySelectorAll("[data-coach-question]").forEach((button) => {
    button.addEventListener("click", () => {
      const response = els.planOutput.querySelector("#coach-response");
      if (response) {
        response.textContent = coach.replies[button.dataset.coachQuestion] || coach.encouragement;
      }
    });
  });
  updatePlanFeedbackForm(plan, feedbackEntries, adjustment);
}

function setActiveButtons(buttons, dataKey, value) {
  buttons.forEach((button) => {
    button.classList.toggle("active", button.dataset[dataKey] === value);
  });
}

function sortContentCards(containerSelector, itemSelector, mode) {
  const container = document.querySelector(containerSelector);
  if (!container) {
    return;
  }

  const originRank = {
    candidate: 3,
    editorial: 2,
    previous_published: 1,
  };
  const cards = [...container.querySelectorAll(itemSelector)];
  const sorted = cards.sort((a, b) => {
    if (mode === "oldest") {
      return String(a.dataset.date || "").localeCompare(String(b.dataset.date || ""));
    }
    if (mode === "category") {
      return String(a.dataset.category || "").localeCompare(String(b.dataset.category || ""))
        || String(a.dataset.title || a.textContent || "").localeCompare(String(b.dataset.title || b.textContent || ""));
    }
    const dateDiff = String(b.dataset.date || "").localeCompare(String(a.dataset.date || ""));
    if (dateDiff !== 0) return dateDiff;
    const originDiff = (originRank[b.dataset.sourceOrigin] || 0) - (originRank[a.dataset.sourceOrigin] || 0);
    if (originDiff !== 0) return originDiff;
    return String(a.dataset.title || a.textContent || "").localeCompare(String(b.dataset.title || b.textContent || ""));
  });

  sorted.forEach((card) => container.appendChild(card));
}

function contentFavoriteKey(type, card) {
  const prefix = contentTypePrefix[type] || type.slice(0, 1);
  const explicitId = String(card.dataset.contentId || "").trim();
  if (explicitId) {
    return `${prefix}:${shortHash(explicitId)}`;
  }
  const title = String(card.dataset.title || "").replace(/\s+/g, " ").trim()
    || String(card.querySelector("h3")?.textContent || card.textContent || "").replace(/\s+/g, " ").trim();
  return `${prefix}:${shortHash(`${type}|${card.dataset.date || ""}|${title}`)}`;
}

function legacyContentFavoriteKey(type, card) {
  const title = String(card.dataset.title || "").replace(/\s+/g, " ").trim()
    || String(card.querySelector("h3")?.textContent || card.textContent || "").replace(/\s+/g, " ").trim();
  return `${type}:${card.dataset.date || ""}:${title}`;
}

function formatContentDate(date) {
  return String(date || TODAY).replaceAll("-", ".");
}

function formatContentOriginDate(date) {
  const value = String(date || "").slice(0, 10);
  if (!value) {
    return "";
  }
  const [, month = "", day = ""] = value.split("-");
  return month && day ? `${month}/${day}` : value.replaceAll("-", "/");
}

function contentOriginLabel(sourceOrigin, publishedAt, date, dateSource) {
  if (sourceOrigin === "editorial") {
    return "精選";
  }
  if (sourceOrigin === "previous_published") {
    return "庫存";
  }
  const sourceDate = date || publishedAt;
  const ageDays = dateDiffDays(sourceDate);
  const sourceDateLabel = formatContentOriginDate(sourceDate);
  const dateLabel = dateSource === "source" ? "發布" : "收錄";
  if (ageDays === 0) {
    return sourceDateLabel ? `${dateLabel} · ${sourceDateLabel}` : dateLabel;
  }
  return sourceDateLabel ? `${dateLabel} · ${sourceDateLabel}` : dateLabel;
}

function contentArticleHtml(item) {
  const type = item.type === "shoe" ? "shoe" : "news";
  const attr = type === "shoe" ? "data-shoe-card" : "data-news-card";
  const category = item.category || (type === "shoe" ? "跑鞋新品" : "跑步新聞");
  const sourceText = item.source ? `${item.source} 來源` : "閱讀來源";
  const sourceOrigin = item.source_origin || "candidate";
  const originLabel = contentOriginLabel(sourceOrigin, item.published_at, item.date, item.date_source);
  const decisionLabel = type === "shoe" ? "跑鞋定位" : "給跑者的重點";
  return `
    <article ${attr} data-auto-content="true" data-content-id="${escapeHtml(item.id || item.url || item.title)}" data-date="${escapeHtml(item.date || TODAY)}" data-published-at="${escapeHtml(item.published_at || item.date || TODAY)}" data-category="${escapeHtml(category)}" data-title="${escapeHtml(item.title)}" data-source-origin="${escapeHtml(sourceOrigin)}" data-source-date="${escapeHtml(item.date || item.published_at || TODAY)}">
      <time datetime="${escapeHtml(item.date || TODAY)}">${escapeHtml(formatContentDate(item.date))}</time>
      <div class="content-tag-row">
        <span class="content-tag">${escapeHtml(category)}</span>
        <span class="content-origin-tag" data-origin="${escapeHtml(sourceOrigin)}">${escapeHtml(originLabel)}</span>
      </div>
      <h3>${escapeHtml(item.title)}</h3>
      <p class="content-decision"><span>${decisionLabel}</span>${escapeHtml(item.summary)}</p>
      <a class="sub-link" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(sourceText)}</a>
    </article>
  `;
}

function renderAutoContent(items) {
  const shoes = items.filter((item) => item.type === "shoe");
  const news = items.filter((item) => item.type === "news");
  const shoeContainer = document.querySelector(".shoe-release-list");
  const newsContainer = document.querySelector(".news-list");

  if (shoeContainer && shoes.length) {
    shoeContainer.innerHTML = shoes.map(contentArticleHtml).join("");
  }

  if (newsContainer && news.length) {
    newsContainer.innerHTML = news.map(contentArticleHtml).join("");
  }
}

async function loadPublishedContent() {
  try {
    const response = await fetch(`./data/content.json?v=${DATA_VERSION}`, { cache: "no-cache" });
    if (!response.ok) {
      return;
    }
    const data = await response.json();
    renderAutoContent(Array.isArray(data.items) ? data.items : []);
  } catch (error) {
    console.info("Published content data not available", error);
  }
}

async function loadAnnouncements() {
  try {
    const response = await fetch(`./data/announcements.json?v=${DATA_VERSION}`, { cache: "no-cache" });
    if (!response.ok) {
      return;
    }
    const data = await response.json();
    renderAnnouncementBoard(data);
  } catch (error) {
    console.info("Announcement data not available", error);
  }
}

async function loadMessageCloud() {
  try {
    const response = await fetch(`./data/message-cloud.json?v=${DATA_VERSION}`, { cache: "no-cache" });
    if (!response.ok) {
      return;
    }
    const data = await response.json();
    renderMessageCloud(data);
  } catch (error) {
    console.info("Message cloud data not available", error);
  }
}

async function loadAutomationHealth() {
  try {
    const response = await fetch(`./data/automation-health.json?v=${DATA_VERSION}`, { cache: "no-cache" });
    if (!response.ok) {
      return;
    }
    const data = await response.json();
    renderAutomationHealth(data);
  } catch (error) {
    console.info("Automation health data not available", error);
  }
}

function isContentFavorite(type, card) {
  const key = card.dataset.favoriteKey || contentFavoriteKey(type, card);
  const favorites = state.sharedFavorites[type] ?? state.contentFavorites;
  return favorites.has(key) || favorites.has(legacyContentFavoriteKey(type, card));
}

function decorateContentFavorites(type, containerSelector, itemSelector) {
  document.querySelectorAll(`${containerSelector} ${itemSelector}`).forEach((card) => {
    const key = contentFavoriteKey(type, card);
    const legacyKey = legacyContentFavoriteKey(type, card);
    if (state.contentFavorites.has(legacyKey) && !state.contentFavorites.has(key)) {
      state.contentFavorites.delete(legacyKey);
      state.contentFavorites.add(key);
      saveContentFavorites();
    }
    card.dataset.favoriteKey = key;
    if (card.querySelector("[data-content-favorite]")) {
      card.querySelector("[data-content-favorite]").dataset.contentFavorite = key;
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "favorite-button icon-button content-favorite";
    button.dataset.contentFavorite = key;
    button.dataset.contentType = type;
    button.innerHTML = `<span aria-hidden="true">☆</span>`;
    card.appendChild(button);
  });
}

function updateContentFavoriteButtons() {
  document.querySelectorAll("[data-content-favorite]").forEach((button) => {
    const active = state.contentFavorites.has(button.dataset.contentFavorite);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    button.setAttribute("aria-label", active ? "取消收藏文章" : "收藏文章");
    button.setAttribute("title", active ? "取消收藏" : "收藏");
    button.querySelector("span").textContent = active ? "★" : "☆";
  });
}

function applyContentLimit(containerSelector, itemSelector, limitValue, favoritesOnly = false, type = "", page = 1, category = "all") {
  const cards = [...document.querySelectorAll(`${containerSelector} ${itemSelector}`)];
  const limit = Number(limitValue) || Number(defaultContentLimit());
  const eligible = cards.filter((card) => {
    const categoryMatch = category === "all" || card.dataset.category === category;
    const favoriteMatch = !favoritesOnly || isContentFavorite(type, card);
    return categoryMatch && favoriteMatch;
  });
  const totalPages = Math.max(1, Math.ceil(eligible.length / limit));
  const safePage = clampNumber(Number(page) || 1, 1, totalPages);
  const start = (safePage - 1) * limit;
  const end = start + limit;

  cards.forEach((card) => {
    const index = eligible.indexOf(card);
    const shouldHide = index < start || index >= end;
    card.hidden = shouldHide;
    card.classList.toggle("content-card-hidden", shouldHide);
  });

  return {
    page: safePage,
    totalPages,
    total: eligible.length,
    limit,
  };
}

function renderContentPagination(type, pagination) {
  const target = type === "shoe" ? els.shoePagination : els.newsPagination;
  if (!target) {
    return;
  }
  target.innerHTML = `
    <button type="button" data-content-page="${escapeHtml(type)}" data-direction="prev" ${pagination.page <= 1 ? "disabled" : ""}>上一頁</button>
    <span>${state.sharedFavorites[type] ? "分享收藏 · " : ""}第 ${escapeHtml(pagination.page)} / ${escapeHtml(pagination.totalPages)} 頁 · 共 ${escapeHtml(pagination.total)} 筆</span>
    <button type="button" data-content-page="${escapeHtml(type)}" data-direction="next" ${pagination.page >= pagination.totalPages ? "disabled" : ""}>下一頁</button>
  `;
}

function updateContentList(type) {
  const config = type === "shoe"
    ? {
      container: ".shoe-release-list",
      item: "[data-shoe-card]",
      sort: els.shoeSort?.value || "newest",
      limit: validContentLimit(els.shoeLimit?.value || state.shoeLimit),
      favoritesOnly: state.shoeFavoritesOnly,
      category: els.shoeCategory?.value || state.shoeCategory,
      filter: els.shoeFavoriteFilter,
      label: "跑鞋",
      page: state.shoePage,
    }
    : {
      container: ".news-list",
      item: "[data-news-card]",
      sort: els.newsSort?.value || "newest",
      limit: validContentLimit(els.newsLimit?.value || state.newsLimit),
      favoritesOnly: state.newsFavoritesOnly,
      category: els.newsCategory?.value || state.newsCategory,
      filter: els.newsFavoriteFilter,
      label: "新聞",
      page: state.newsPage,
    };

  sortContentCards(config.container, config.item, config.sort);
  const pagination = applyContentLimit(config.container, config.item, config.limit, config.favoritesOnly, type, config.page, config.category);
  if (type === "shoe") {
    state.shoePage = pagination.page;
    state.shoeCategory = config.category;
    state.shoeLimit = String(config.limit);
  } else {
    state.newsPage = pagination.page;
    state.newsCategory = config.category;
    state.newsLimit = String(config.limit);
  }
  renderContentPagination(type, pagination);
  config.filter?.classList.toggle("active", config.favoritesOnly);
  if (config.filter) {
    config.filter.textContent = config.favoritesOnly ? "全部" : "收藏";
  }
  const limitButtons = type === "shoe" ? els.shoeLimitButtons : els.newsLimitButtons;
  limitButtons.forEach((button) => {
    const active = button.dataset.limitValue === String(config.limit);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
  updateContentFavoriteButtons();
}

function initContentSorting() {
  decorateContentFavorites("shoe", ".shoe-release-list", "[data-shoe-card]");
  decorateContentFavorites("news", ".news-list", "[data-news-card]");
  updateContentList("shoe");
  updateContentList("news");
}

function render() {
  setActiveButtons(els.countyButtons, "county", state.county);
  setActiveButtons(els.difficultyButtons, "difficulty", state.difficulty);
  setActiveButtons(els.registrationButtons, "registration", state.registration);
  setActiveButtons(els.distanceButtons, "distance", state.distance);
  els.favoriteFilter.classList.toggle("active", state.favoritesOnly);
  els.favoriteFilter.textContent = state.favoritesOnly ? "顯示全部" : "我的賽事";
  renderMonths();
  renderRaces();
}

function bindEvents() {
  els.panelLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      setActivePanel(link.dataset.panelLink);
      document.getElementById(link.dataset.panelLink)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  window.addEventListener("hashchange", () => {
    setActivePanel(window.location.hash.replace("#", ""), false);
  });
  if (els.backTop) {
    window.addEventListener("scroll", () => {
      els.backTop.classList.toggle("visible", window.scrollY > 420);
    });
    els.backTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  els.shoeSort?.addEventListener("change", () => {
    state.shoePage = 1;
    updateContentList("shoe");
  });

  els.newsSort?.addEventListener("change", () => {
    state.newsPage = 1;
    updateContentList("news");
  });

  els.shoeCategory?.addEventListener("change", () => {
    state.shoePage = 1;
    updateContentList("shoe");
  });

  els.newsCategory?.addEventListener("change", () => {
    state.newsPage = 1;
    updateContentList("news");
  });

  els.shoeLimit?.addEventListener("change", () => {
    state.shoeLimit = validContentLimit(els.shoeLimit.value);
    els.shoeLimit.value = state.shoeLimit;
    saveContentSettings();
    state.shoePage = 1;
    updateContentList("shoe");
  });

  els.newsLimit?.addEventListener("change", () => {
    state.newsLimit = validContentLimit(els.newsLimit.value);
    els.newsLimit.value = state.newsLimit;
    saveContentSettings();
    state.newsPage = 1;
    updateContentList("news");
  });

  els.shoeLimitButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.shoeLimit = validContentLimit(button.dataset.limitValue || "10");
      if (els.shoeLimit) {
        els.shoeLimit.value = state.shoeLimit;
      }
      saveContentSettings();
      state.shoePage = 1;
      updateContentList("shoe");
    });
  });

  els.newsLimitButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.newsLimit = validContentLimit(button.dataset.limitValue || "10");
      if (els.newsLimit) {
        els.newsLimit.value = state.newsLimit;
      }
      saveContentSettings();
      state.newsPage = 1;
      updateContentList("news");
    });
  });

  els.shoeFavoriteFilter?.addEventListener("click", () => {
    state.sharedFavorites.shoe = null;
    state.shoeFavoritesOnly = !state.shoeFavoritesOnly;
    state.shoePage = 1;
    updateContentList("shoe");
  });

  els.newsFavoriteFilter?.addEventListener("click", () => {
    state.sharedFavorites.news = null;
    state.newsFavoritesOnly = !state.newsFavoritesOnly;
    state.newsPage = 1;
    updateContentList("news");
  });

  els.shareRaceFavorites?.addEventListener("click", () => {
    shareFavorites("races", els.shareRaceFavorites);
  });

  els.shareShoeFavorites?.addEventListener("click", () => {
    shareFavorites("shoe", els.shareShoeFavorites);
  });

  els.shareNewsFavorites?.addEventListener("click", () => {
    shareFavorites("news", els.shareNewsFavorites);
  });

  document.addEventListener("click", (event) => {
    const pageButton = event.target.closest("[data-content-page]");
    if (pageButton) {
      const type = pageButton.dataset.contentPage;
      const direction = pageButton.dataset.direction === "next" ? 1 : -1;
      if (type === "shoe") {
        state.shoePage += direction;
      } else {
        state.newsPage += direction;
      }
      updateContentList(type);
      return;
    }

    const button = event.target.closest("[data-content-favorite]");
    if (!button) {
      const announcementRace = event.target.closest("[data-announcement-race]");
      if (announcementRace) {
        event.preventDefault();
        state.county = "all";
        state.difficulty = "all";
        state.registration = "all";
        state.distance = "all";
        state.month = "all";
        state.query = "";
        state.favoritesOnly = false;
        els.search.value = "";
        setActivePanel("races");
        render();
        requestAnimationFrame(() => {
          const targetRace = announcementRace.dataset.announcementRace;
          const race = state.races.find((item) => matchesAnnouncementRaceKey(item, targetRace));
          const card = race ? document.getElementById(raceDomId(race)) : null;
          card?.scrollIntoView({ behavior: "smooth", block: "center" });
          card?.querySelector("details")?.setAttribute("open", "");
        });
        return;
      }
      return;
    }
    const key = button.dataset.contentFavorite;
    if (state.contentFavorites.has(key)) {
      state.contentFavorites.delete(key);
    } else {
      state.contentFavorites.add(key);
    }
    saveContentFavorites();
    updateContentList(button.dataset.contentType);
  });

  els.search.addEventListener("input", (event) => {
    state.query = event.target.value;
    renderRaces();
  });

  els.countyButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.county = button.dataset.county;
      render();
    });
  });

  els.difficultyButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.difficulty = button.dataset.difficulty;
      render();
    });
  });

  els.registrationButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.registration = button.dataset.registration;
      render();
    });
  });

  els.distanceButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.distance = button.dataset.distance;
      render();
    });
  });

  els.favoriteFilter.addEventListener("click", () => {
    state.sharedFavorites.races = null;
    state.favoritesOnly = !state.favoritesOnly;
    state.month = "all";
    render();
  });

  els.nextRaceLink?.addEventListener("click", (event) => {
    const key = els.nextRaceLink.dataset.nextRace;
    if (!key) {
      return;
    }
    event.preventDefault();
    state.county = "all";
    state.difficulty = "all";
    state.registration = "all";
    state.distance = "all";
    state.month = "all";
    state.query = "";
    state.favoritesOnly = false;
    els.search.value = "";
    setActivePanel("races");
    render();
    requestAnimationFrame(() => {
      const race = state.races.find((item) => getRaceKey(item) === key);
      const card = race ? document.getElementById(raceDomId(race)) : null;
      card?.scrollIntoView({ behavior: "smooth", block: "center" });
      card?.querySelector("details")?.setAttribute("open", "");
    });
  });

  els.clearFilters.addEventListener("click", () => {
    state.county = "all";
    state.difficulty = "all";
    state.registration = "all";
    state.distance = "all";
    state.month = "all";
    state.query = "";
    state.favoritesOnly = false;
    els.search.value = "";
    render();
  });

  if (els.planBuilder) {
    els.planBuilder.addEventListener("submit", (event) => {
      event.preventDefault();
      updateDurationInputs();
      savePlanSettings();
      renderPlan();
    });
    getPlanControls().forEach(([, control]) => {
      control?.addEventListener("input", () => {
        state.planWeek = 1;
        savePlanSettings();
        renderPlan();
      });
      control?.addEventListener("change", () => {
        state.planWeek = 1;
        if (control === els.planGoal) {
          syncFinishFromPace();
        }
        savePlanSettings();
        renderPlan();
      });
    });
    [els.planFinishHour, els.planFinishMinute, els.planFinishSecond].forEach((control) => {
      control?.addEventListener("change", () => {
        state.planWeek = 1;
        syncPaceFromFinish();
        savePlanSettings();
        renderPlan();
      });
    });
    [els.planPaceMinute, els.planPaceSecond].forEach((control) => {
      control?.addEventListener("change", () => {
        state.planWeek = 1;
        syncFinishFromPace();
        savePlanSettings();
        renderPlan();
      });
    });
  }
  els.planFeedbackSave?.addEventListener("click", savePlanFeedbackFromForm);
  els.planFeedbackClear?.addEventListener("click", clearPlanFeedbackFromForm);
  els.planFeedbackWeek?.addEventListener("change", () => {
    renderPlan();
  });
}

async function loadRaces() {
  const dataPaths = [`./data/races.json?v=${DATA_VERSION}`, "../runner/賽事/賽事資料庫.json"];
  let lastError;

  for (const path of dataPaths) {
    try {
      const response = await fetch(path, { cache: "no-cache" });
      if (!response.ok) {
        throw new Error(`Race data request failed: ${response.status}`);
      }
      const races = await response.json();
      state.races = races.sort((a, b) => String(a.race_date).localeCompare(String(b.race_date)));
      migrateRaceFavorites();
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Race data request failed");
}

async function init() {
  loadFavorites();
  loadRegisteredRaces();
  loadContentFavorites();
  loadContentSettings();
  readSharedFavorites();
  setupResponsiveDefaults();
  setupDurationPickers();
  bindEvents();
  await Promise.allSettled([
    loadPublishedContent(),
    loadAnnouncements(),
    loadMessageCloud(),
    loadAutomationHealth(),
  ]);
  initContentSorting();
  loadPlanSettings();
  syncDurationPickersFromInputs();
  setActivePanel(window.location.hash.replace("#", "") || "races", false);
  try {
    await loadRaces();
    renderStats();
    render();
    renderPlan();
  } catch (error) {
    console.error(error);
    els.resultCount.textContent = "資料載入失敗";
    els.raceList.innerHTML = `<div class="empty-state">賽事資料無法載入，請確認 site/data/races.json 已部署。</div>`;
  }
}

init();
