import {
  normalizeArray,
  normalizeDistanceValue,
  normalizeEntryStatusValue,
  todayString,
  escapeHtml,
  normalizeMatchValue,
  formatMoney,
} from "./registration.js";

export function dedupeRaceDistances(race) {
  const distances = normalizeArray(race.distances).reduce((items, distance) => {
    const normalized = normalizeDistanceValue(distance);
    if (normalized && !items.includes(normalized)) {
      items.push(normalized);
    }
    return items;
  }, []);
  return distances.join(" / ");
}

export function raceId(race) {
  return race.race_id || race.id || race.race_name || race.name || "";
}

export function raceName(race) {
  return race.race_name || race.name || "未命名賽事";
}

export function compactRaceName(race) {
  return raceName(race)
    .replace(/20\d{2}\s*(?:年)?/g, "")
    .replace(/第[一二三四五六七八九十\d]+屆/g, "")
    .replace(/[〈〉《》「」]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 14) || "未命名賽事";
}

export function raceDateTag(race) {
  const date = String(race.race_date || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(5).replace("-", "/") : "日期待補";
}

export function compactRaceOptionLabel(race) {
  return [
    raceDateTag(race),
    compactRaceName(race),
    dedupeRaceDistances(race) || "距離待補",
  ].join("｜");
}

export function raceCounty(race) {
  return race.race_county || race.county || "";
}

export function raceLocation(race) {
  return race.venue || race.start_location || race.location || "";
}

export function formatRaceLocation(race) {
  return [raceCounty(race), raceLocation(race)].filter(Boolean).join(" · ");
}

export function raceDateValue(race) {
  return String(race?.race_date || "").slice(0, 10);
}

export function isClosedRaceStatus(value) {
  return ["已截止", "停辦", "停賽", "取消"].includes(normalizeEntryStatusValue(value));
}

export function hasOpenRegistrationWindow(race) {
  const deadline = String(race?.registration_deadline || "").slice(0, 10);
  return Boolean(deadline && deadline >= todayString());
}

export function workspaceRaceStatus(race) {
  if (normalizeEntryStatusValue(race?.registration_status) === "已截止" && hasOpenRegistrationWindow(race)) {
    return "報名中";
  }
  return race?.registration_status || "狀態待補";
}

export function isSelectableRace(race) {
  const raceDate = raceDateValue(race);
  const status = normalizeEntryStatusValue(race?.registration_status);
  if (["停辦", "停賽", "取消"].includes(status)) {
    return false;
  }
  if (status === "已截止" && !hasOpenRegistrationWindow(race)) {
    return false;
  }
  return !raceDate || raceDate >= todayString();
}

export function personLabel(person) {
  const shirt = person.defaultShirtSize ? ` · ${person.defaultShirtSize}` : "";
  return `${person.name}${shirt}`;
}

export function maskedPhone(value, visibleDigits = 3) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) {
    return "";
  }
  const visible = digits.slice(-Math.max(0, visibleDigits));
  const masked = "*".repeat(Math.max(0, digits.length - visible.length));
  return `${masked}${visible}`;
}

export function overviewStatusTag(label, tone = "neutral") {
  return `<span class="status-tag status-tag-${escapeHtml(tone)}">${escapeHtml(label)}</span>`;
}

export function pendingTone(count) {
  if (count >= 2) {
    return "danger";
  }
  return count ? "pending" : "complete";
}

export function notifyRaceKey(entry) {
  return `${normalizeMatchValue(entry.raceName)}::${String(entry.raceDate || "").slice(0, 10)}`;
}

export function notifyRaceLabel(entry) {
  const raceDate = String(entry.raceDate || "").slice(0, 10);
  return [raceDate || "日期待補", entry.raceName || "未命名賽事"].join("｜");
}

export function notifyCardMessage(group) {
  const lines = group.entries.map((entry, index) => {
    const bits = [
      `${index + 1}. ${entry.raceName || "未命名賽事"}`,
      entry.raceDate ? `日期 ${String(entry.raceDate).slice(0, 10)}` : "",
      entry.distance ? `組別 ${entry.distance}` : "",
      `報名 ${entry.isRegistered ? "已完成" : "未完成"}`,
      `繳費 ${entry.isPaid ? "已完成" : "未完成"}`,
      entry.paidAmount ? `金額 ${formatMoney(entry.paidAmount)}` : "",
      entry.notes ? `備註 ${entry.notes}` : "",
    ].filter(Boolean);
    return bits.join("｜");
  });
  const totals = [
    group.unpaidAmount ? `待收合計：${formatMoney(group.unpaidAmount)}` : "",
    group.pendingCount ? `待處理筆數：${group.pendingCount}` : "目前皆已完成",
  ].filter(Boolean);
  return [
    `${group.name} 您好，`,
    "以下是目前報名狀態整理：",
    ...lines,
    ...totals,
  ].join("\n");
}

export function notifyCardPreviewSummary(group) {
  const previewEntries = group.entries.slice(0, 3).map((entry) => {
    const bits = [
      entry.raceDate ? String(entry.raceDate).slice(0, 10) : "日期待補",
      entry.raceName || "未命名賽事",
      entry.distance || "未填組別",
      entry.isPaid ? "已繳費" : entry.isRegistered ? "待繳費" : "待報名",
    ];
    return `• ${bits.join("｜")}`;
  });
  if (group.entries.length > 3) {
    previewEntries.push(`• 其餘 ${group.entries.length - 3} 場請直接開分頁查看摘要表`);
  }
  return [
    `${group.name} 目前共有 ${group.entries.length} 筆紀錄，待處理 ${group.pendingCount} 筆。`,
    group.unpaidAmount ? `待收總額 ${formatMoney(group.unpaidAmount)}。` : "目前沒有待收金額。",
    ...previewEntries,
  ].join("\n");
}

export function notifyRangeLabel(group) {
  const dated = group.entries
    .map((entry) => String(entry.raceDate || "").slice(0, 10))
    .filter(Boolean)
    .sort();
  if (!dated.length) return "日期待補";
  const first = formatNotifyRangeDate(dated[0]);
  const last = formatNotifyRangeDate(dated[dated.length - 1]);
  if (dated.length === 1 || first === last) return first;
  return `${first} - ${last}`;
}

export function formatNotifyRangeDate(dateText) {
  const [year, month, day] = String(dateText || "").slice(0, 10).split("-");
  if (!year || !month || !day) return String(dateText || "");
  return `${month}/${day}`;
}

export function isSameRaceEntry(entry, race) {
  const sameName = normalizeMatchValue(entry.raceName) === normalizeMatchValue(raceName(race));
  const raceDate = String(race.race_date || "").slice(0, 10);
  const sameDate = !raceDate || !entry.raceDate || String(entry.raceDate).slice(0, 10) === raceDate;
  return sameName && sameDate;
}

export const AVATAR_PALETTE = ["#1b6a4d", "#1c5f8a", "#a3671a", "#6a3f8a", "#3f6a1c", "#2f6f7d"];

export function avatarColor(name) {
  const key = String(name || "?").trim();
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}
