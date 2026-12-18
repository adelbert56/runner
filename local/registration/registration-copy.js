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

// 待處理的排前面並寫清楚差哪一步；已完成的每場只留一行。畫面預覽與複製共用這段文字。
export function notifyCardMessage(group) {
  const line = (entry, index, todo = "") => `${index + 1}. ${[
    entry.raceName || "未命名賽事",
    String(entry.raceDate || "").slice(0, 10) || "日期待補",
    entry.distance,
    entry.paidAmount ? formatMoney(entry.paidAmount) : "",
    todo,
    entry.notes ? `備註 ${entry.notes}` : "",
  ].filter(Boolean).join("｜")}`;
  const pending = group.entries.filter((entry) => !entry.isRegistered || !entry.isPaid);
  const done = group.entries.filter((entry) => entry.isRegistered && entry.isPaid);
  const blocks = [`${group.name} 您好，以下是您的報名狀態：`];
  if (pending.length) {
    blocks.push(["【待處理】", ...pending.map((entry, index) => line(entry, index, entry.isRegistered ? "待繳費" : "待完成報名"))].join("\n"));
  }
  if (done.length) {
    blocks.push(["【已完成報名與繳費】", ...done.map((entry, index) => line(entry, index))].join("\n"));
  }
  if (group.unpaidAmount) blocks.push(`待收合計：${formatMoney(group.unpaidAmount)}`);
  return blocks.join("\n\n");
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
