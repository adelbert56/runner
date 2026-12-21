// Encrypt the local coach weekly review (runner/訓練/週報.json) into
// site/data/training-review.enc.json for publishing on GitHub Pages.
//
// Only the ciphertext is committed; the plaintext source and the passphrase
// stay local. The trainer page decrypts in-browser with the same passphrase
// (PBKDF2-SHA256 + AES-256-GCM, compatible with WebCrypto).
//
// Passphrase resolution order: TRAINING_REVIEW_KEY env var, local ignored key
// file, then .env file.
// Usage: node scripts/build-training-review.mjs

import { webcrypto } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { subtle } = webcrypto;
const getRandomValues = (arr) => webcrypto.getRandomValues(arr);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = process.env.TRAINING_REVIEW_SOURCE || path.join(root, "runner", "訓練", "週報.json");
const ACTIVITY_SOURCE = process.env.TRAINING_ACTIVITY_SOURCE || path.join(root, "runner", "訓練", "訓練紀錄.json");
// 機器可讀的教練真相源：存在時 zones/periodization 以此檔為準，避免與 週報.json 漂移。
const COACH_GOAL_SOURCE = process.env.TRAINING_COACH_GOAL_SOURCE || path.join(root, "runner", "訓練", "教練目標.json");
const TARGET = process.env.TRAINING_REVIEW_TARGET || path.join(root, "site", "data", "training-review.enc.json");
const LOCAL_KEY = path.join(root, "runner", "訓練", ".review-key");
const PBKDF2_ITERATIONS = 310000;

const COACH_STEP_KINDS = new Set(["warmup", "main", "interval", "recovery", "cooldown", "repeat"]);
const COACH_END_TYPES = new Set(["distance", "time", "reps", "open"]);

function normalizeCoachSteps(steps, totalKm = 0) {
  if (!Array.isArray(steps)) return [];
  const hasDistanceBasedPrep = steps.some((step) => ["warmup", "cooldown"].includes(step?.kind) && step?.end?.type === "distance");
  const hasRepeatedWork = steps.some((step) => step?.kind === "repeat");
  return steps.filter((step) => step && COACH_STEP_KINDS.has(step.kind) && step.end && COACH_END_TYPES.has(step.end.type))
    .slice(0, 12).map((step) => {
      const isPrep = ["warmup", "cooldown"].includes(step.kind);
      const isLegacyMain = hasDistanceBasedPrep && !hasRepeatedWork && step.kind === "main" && Number(totalKm) > 0;
      const fallbackMinutes = step.kind === "warmup" ? 8 : 6;
      const minutes = String(step.detail || step.end?.label || "").match(/(\d+(?:\.\d+)?)\s*分/);
      const end = isPrep
        ? { type: "time", value: Math.round(Number(minutes?.[1] || fallbackMinutes) * 60), label: `${Number(minutes?.[1] || fallbackMinutes)} 分` }
        : isLegacyMain
          ? { type: "distance", value: Math.round(Number(totalKm) * 1000), label: `${Number(totalKm)} km` }
          : { type: step.end.type, value: Math.max(0, Number(step.end.value) || 0), label: String(step.end.label || "").slice(0, 40) };
      return {
      kind: step.kind,
      title: String(step.title || "").slice(0, 60),
      end,
      target: String(step.target || "").slice(0, 120),
      detail: String(step.detail || "").slice(0, 240),
      repetitions: Math.max(0, Number(step.repetitions) || 0),
      children: normalizeCoachSteps(step.children),
    };
  });
}

function preserveCoachWorkoutSteps(review) {
  const menu = review?.nextWeek?.menu;
  if (!Array.isArray(menu)) return review;
  return { ...review, nextWeek: { ...review.nextWeek, menu: menu.map((entry) => ({ ...entry, steps: normalizeCoachSteps(entry?.steps, entry?.totalKm) })) } };
}

function weekStart(dateText) {
  const date = new Date(`${dateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function buildAnalyticsRuns(activities) {
  return activities.map((activity) => {
    const main = activity.main_segment;
    const qualityEligible = Boolean(main?.source === 'garmin-workout-steps' && main?.pace_per_km && main?.distance_km > 0);
    const laps = Array.isArray(activity.lap_summary) ? activity.lap_summary : [];
    const intensities = new Set(laps.map((lap) => String(lap?.intensity || '').toUpperCase()));
    // A bare INTERVAL lap may simply be an automatic/manual kilometre lap.
    // Only structured Garmin workout steps can define a quality-session family.
    // ACTIVE + RECOVERY is also used by Garmin for a tempo course with a
    // recovery block; it is not evidence of a dedicated strides prescription.
    // A strides family therefore requires the formal course name to say so.
    const courseName = String(activity.name || '');
    const explicitStrides = /(?:加速跑|ST\s*快步)/i.test(courseName);
    const sessionFamily = qualityEligible
      ? (intensities.has('INTERVAL') ? 'interval' : explicitStrides ? 'strides' : 'steady')
      : 'easy';
    return {
      activityId: activity.activityId,
      date: activity.date,
      startTime: activity.startTime,
      name: activity.name,
      // Full activity stays authoritative for volume and training load.
      km: activity.distance_km,
      durationMin: activity.duration_min,
      pace: activity.pace_per_km,
      hr: activity.avg_hr,
      maxHr: activity.max_hr,
      cadence: activity.avg_cadence,
      elevationGainM: activity.elevation_gain_m,
      temperatureC: activity.avg_temperature_c,
      temperatureSource: activity.temperature_source || null,
      calories: activity.calories,
      aerobicTe: activity.aerobic_te,
      anaerobicTe: activity.anaerobic_te,
      vo2max: activity.vo2max,
      power: activity.avg_power,
      trainingLoad: activity.training_load,
      terrainSummary: activity.terrain_summary || null,
      terrainDetailStatus: activity.terrain_detail_status || (activity.terrain_summary ? 'available' : activity.activityId ? 'not-requested' : 'missing-activity-id'),
      // Course-quality metrics are populated only from explicit Garmin steps;
      // never infer them from automatic kilometre laps.
      qualityEligible,
      qualitySource: qualityEligible ? main.source : 'full-activity-only',
      qualityKm: qualityEligible ? main.distance_km : null,
      qualityPace: qualityEligible ? main.pace_per_km : null,
      qualityHr: qualityEligible ? main.avg_hr : null,
      qualityMaxHr: qualityEligible ? main.max_hr : null,
      qualityCadence: qualityEligible ? main.avg_cadence : null,
      // A compact Garmin lap summary powers the per-session report. It never
      // contains GPS coordinates or per-second activity streams.
      laps,
      sessionFamily,
      selfEvaluation: activity.self_evaluation || null,
    };
  }).filter((activity) => activity.date && activity.km > 0);
}

function mergeAnalyticsRuns(published, fetched) {
  const activityKey = (run) => run.activityId != null && String(run.activityId) !== ''
    ? `id:${run.activityId}`
    : `legacy:${JSON.stringify([run.date, run.startTime, run.name, run.km, run.durationMin])}`;
  const runs = new Map();
  for (const run of [...(Array.isArray(published) ? published : []), ...fetched]) {
    if (typeof run?.date !== 'string' || !run.date || !(run.km > 0)) continue;
    const key = activityKey(run);
    const previous = runs.get(key);
    if (!previous) {
      runs.set(key, run);
      continue;
    }
    const refreshed = { ...run };
    // A fetch without detail must not discard earlier Garmin workout evidence.
    if (!run.qualityEligible && previous.qualityEligible && previous.qualitySource === 'garmin-workout-steps') {
      for (const field of ['qualityEligible', 'qualitySource', 'qualityKm', 'qualityPace', 'qualityHr', 'qualityMaxHr', 'qualityCadence', 'sessionFamily']) {
        refreshed[field] = previous[field];
      }
    }
    if (!run.laps?.length && previous.laps?.length) refreshed.laps = previous.laps;
    if (!run.selfEvaluation && previous.selfEvaluation) refreshed.selfEvaluation = previous.selfEvaluation;
    if (!run.terrainSummary && previous.terrainSummary) {
      refreshed.terrainSummary = previous.terrainSummary;
      refreshed.terrainDetailStatus = previous.terrainDetailStatus;
    }
    if (run.temperatureC == null && previous.temperatureC != null) {
      refreshed.temperatureC = previous.temperatureC;
      refreshed.temperatureSource = previous.temperatureSource;
    }
    runs.set(key, refreshed);
  }
  return [...runs.values()].sort((a, b) =>
    a.date.localeCompare(b.date) || String(a.startTime || '').localeCompare(String(b.startTime || '')));
}

// Publish slimming: per-session evidence only powers recent-run reports. Keep
// laps and privacy-safe terrain summaries for recent runs; older history still
// retains volume/trend fields but never route-like detail.
function slimAnalyticsLaps(runs, keepRecent = 20) {
  const keep = new Set(runs.slice(Math.max(0, runs.length - keepRecent)));
  return runs.map((run) => (keep.has(run) ? run : { ...run, laps: [], terrainSummary: null }));
}

function buildWeeklyTrend(runs) {
  const weeks = new Map();
  runs.forEach((run) => {
    const week = weekStart(run.date);
    const entry = weeks.get(week) || { week, km: 0, runs: 0, longKm: 0, hrTotal: 0, hrCount: 0 };
    entry.km += Number(run.km) || 0;
    entry.runs += 1;
    entry.longKm = Math.max(entry.longKm, Number(run.km) || 0);
    if (Number(run.hr) > 0) {
      entry.hrTotal += Number(run.hr);
      entry.hrCount += 1;
    }
    weeks.set(week, entry);
  });
  return [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week)).slice(-8).map((entry) => ({
    week: entry.week,
    km: Math.round(entry.km * 10) / 10,
    runs: entry.runs,
    longKm: Math.round(entry.longKm * 10) / 10,
    avgHr: entry.hrCount ? Math.round(entry.hrTotal / entry.hrCount) : null,
  }));
}

function isoDateOffset(dateText, offsetDays) {
  const date = new Date(`${dateText}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function daysBetween(start, end) {
  return Math.max(0, Math.round((new Date(`${end}T00:00:00Z`) - new Date(`${start}T00:00:00Z`)) / 86400000));
}

function sumKm(runs) {
  return Math.round(runs.reduce((sum, run) => sum + (Number(run.km) || 0), 0) * 10) / 10;
}

function average(values) {
  const usable = values.filter((value) => Number.isFinite(value) && value > 0);
  return usable.length ? Math.round((usable.reduce((sum, value) => sum + value, 0) / usable.length) * 10) / 10 : null;
}

function median(values) {
  const usable = values.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (!usable.length) return null;
  const middle = Math.floor(usable.length / 2);
  return usable.length % 2 ? usable[middle] : Math.round((usable[middle - 1] + usable[middle]) / 2);
}

function paceSeconds(pace) {
  const match = String(pace || '').match(/^(\d+):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function longestKm(runs) {
  return Math.round(Math.max(0, ...runs.map((run) => Number(run.km) || 0)) * 10) / 10;
}

function buildGarminAutopilot(analyticsRuns, updatedAt) {
  const asOf = /^\d{4}-\d{2}-\d{2}$/.test(updatedAt || '')
    ? updatedAt
    : new Date().toISOString().slice(0, 10);
  const recentStart = isoDateOffset(asOf, -13);
  const previousStart = isoDateOffset(asOf, -27);
  const previousEnd = isoDateOffset(asOf, -14);
  const recent = analyticsRuns.filter((run) => run.date >= recentStart && run.date <= asOf);
  const previous = analyticsRuns.filter((run) => run.date >= previousStart && run.date <= previousEnd);
  const latestDate = analyticsRuns.map((run) => run.date).filter(Boolean).sort().at(-1) || null;
  const recentKm = sumKm(recent);
  const previousKm = sumKm(previous);
  const latestRunDaysAgo = latestDate ? daysBetween(latestDate, asOf) : null;
  const rampPct = previousKm > 0 ? Math.round(((recentKm - previousKm) / previousKm) * 100) : null;
  const structuredRuns = analyticsRuns.filter((run) => run.qualityEligible);
  const comparisonFamily = structuredRuns.at(-1)?.sessionFamily || null;
  const matchedQuality = structuredRuns
    .filter((run) => run.sessionFamily === comparisonFamily)
    .sort((a, b) => a.date.localeCompare(b.date));
  // Compare the latest matched pair instead of waiting for two 14-day windows.
  // This makes the signal available after two same-family main sessions, while
  // still excluding warmup/cooldown data and unrelated workout types.
  const recentQuality = matchedQuality.slice(-1);
  const previousQuality = matchedQuality.slice(-2, -1);
  const hasComparableQuality = recentQuality.length >= 1 && previousQuality.length >= 1;
  const recentPace = hasComparableQuality ? median(recentQuality.map((run) => paceSeconds(run.qualityPace))) : null;
  const previousPace = hasComparableQuality ? median(previousQuality.map((run) => paceSeconds(run.qualityPace))) : null;
  const recentHr = hasComparableQuality ? average(recentQuality.map((run) => Number(run.qualityHr))) : null;
  const previousHr = hasComparableQuality ? average(previousQuality.map((run) => Number(run.qualityHr))) : null;
  const recentLoad = average(recent.map((run) => Number(run.trainingLoad)));
  const previousLoad = average(previous.map((run) => Number(run.trainingLoad)));
  // 跑量看的是距離，訓練負荷是 Garmin 算的強度×時長綜合值：
  // 距離沒明顯增加、但強度拉高（例如加了間歇/爬升）時，只看 rampPct 會漏掉這種過度堆疊。
  const loadRampPct = previousLoad > 0 ? Math.round(((recentLoad - previousLoad) / previousLoad) * 100) : null;
  const paceDeltaSeconds = recentPace && previousPace ? recentPace - previousPace : null;
  const hrDelta = recentHr && previousHr ? Math.round(recentHr - previousHr) : null;
  // A two-session comparison is intentionally more conservative than a
  // multi-session median: do not reduce a course unless both changes are clear.
  const fatigueSignal = paceDeltaSeconds !== null && hrDelta !== null && paceDeltaSeconds >= 12 && hrDelta >= 7;

  let decision = 'maintain';
  let volumeFactor = 1;
  let qualityMode = 'keep';
  let label = '維持節奏';
  let headline = '近期訓練吸收平穩，照目前課表完成即可。';
  const reasons = [];

  if (!latestDate || latestRunDaysAgo >= 8) {
    decision = 'rebuild';
    volumeFactor = 0.75;
    qualityMode = 'skip';
    label = '重建週';
    headline = '近期跑步中斷較久，先回到低壓力的重建菜單。';
    reasons.push(latestDate ? `距離最近一次 Garmin 跑步已 ${latestRunDaysAgo} 天。` : '尚無可用 Garmin 跑步紀錄。');
  } else if (recent.length < 3) {
    decision = 'rebuild';
    volumeFactor = 0.85;
    qualityMode = 'skip';
    label = '保守重建';
    headline = '近 14 天有效跑步不足 3 次，先把頻率建立回來。';
    reasons.push(`近 14 天僅 ${recent.length} 次 Garmin 跑步。`);
  } else if ((rampPct !== null && rampPct > 15) || (loadRampPct !== null && loadRampPct > 25)) {
    decision = 'deload';
    volumeFactor = 0.85;
    qualityMode = 'reduce';
    label = '自動降量';
    headline = rampPct !== null && rampPct > 15
      ? '近期跑量拉升偏快，下週先收量，避免連續堆疲勞。'
      : '近期距離沒有明顯增加，但 Garmin 訓練負荷拉升偏快（強度堆疊過快），下週先收量。';
    reasons.push(rampPct !== null && rampPct > 15
      ? `近 14 天跑量比前 14 天增加 ${rampPct}%。`
      : `近 14 天平均訓練負荷比前 14 天增加 ${loadRampPct}%。`);
  } else if (fatigueSignal) {
    decision = 'maintain';
    volumeFactor = 0.9;
    qualityMode = 'reduce';
    label = '恢復優先';
    headline = '近期配速變慢且平均心率上升，先下修品質課與總量。';
    reasons.push(`主課中位配速慢 ${paceDeltaSeconds} 秒 / km，主課平均心率高 ${hrDelta} bpm。`);
  } else if (rampPct !== null && rampPct < -30) {
    decision = 'maintain';
    volumeFactor = 0.9;
    qualityMode = 'reduce';
    label = '保守銜接';
    headline = '近期跑量明顯下降，下週先保守銜接，不直接跳回原本強度。';
    reasons.push(`近 14 天跑量比前 14 天減少 ${Math.abs(rampPct)}%。`);
  } else if (previousKm > 0 && recentKm >= previousKm * 0.9) {
    decision = 'progress';
    volumeFactor = 1.05;
    qualityMode = 'keep';
    label = '小幅推進';
    headline = '近兩週完成度穩定，可小幅推進，但只增加一個變因。';
    reasons.push(`近 14 天 ${recentKm} km，前 14 天 ${previousKm} km。`);
  } else {
    reasons.push(`近 14 天 ${recentKm} km，共 ${recent.length} 次跑步。`);
  }

  return {
    version: 1,
    asOf,
    status: latestDate ? 'ready' : 'insufficient',
    label,
    decision,
    volumeFactor,
    qualityMode,
    headline,
    reasons,
    metrics: {
      recentKm,
      previousKm,
      recentRuns: recent.length,
      latestRunDate: latestDate,
      latestRunDaysAgo,
      rampPct,
      recentPace,
      previousPace,
      paceDeltaSeconds,
      recentHr,
      previousHr,
      hrDelta,
      recentLoad,
      previousLoad,
      recentQualityRuns: recentQuality.length,
      previousQualityRuns: previousQuality.length,
      qualityComparisonSampleSize: recentQuality.length + previousQuality.length,
      comparisonFamily,
      qualityComparisonReady: hasComparableQuality,
      recentLongKm: longestKm(recent),
      previousLongKm: longestKm(previous),
    },
    guardrail: 'Garmin 不包含疼痛、生病與睡眠判讀；身體不適時請優先休息或下修。',
  };
}

function buildGarminOnlyReview(analyticsRuns, updatedAt) {
  const trend = buildWeeklyTrend(analyticsRuns);
  const latest = trend.at(-1) || { week: updatedAt || "尚無資料", km: 0, runs: 0, longKm: 0, avgHr: null };
  return {
    updatedAt: updatedAt || new Date().toISOString().slice(0, 10),
    sourceMode: "garmin-only",
    periodization: [],
    history: [],
    week: {
      label: `${latest.week} Garmin 同步週`,
      range: latest.week,
      runs: latest.runs,
      km: latest.km,
      longKm: latest.longKm,
      avgHr: latest.avgHr ?? "—",
      verdict: "資料同步完成",
      notes: "尚未建立人工教練週報；正式課表維持跑者設定，系統只依實跑資料校正未來週。",
    },
    nextWeek: {
      label: "Garmin 輔助菜單",
      targetKm: "依近期實跑判讀",
      menu: [],
      coachNote: "課表頁會依 Garmin 近期跑量與頻率生成下一段輔助菜單；正式課表維持原樣。",
    },
    trend,
  };
}

// 菜單裡的配速是人工寫的，不會自動回校；跑者變快後很容易留著過時的數字。
// 這裡拿最近同心率（Z2）實跑的中位配速去對，差太多就在 coachNote 標出來，
// 讓下一份週報知道要更新——顯示端本來就以心率為主控，不會被舊配速帶偏。
function menuPaceDriftNote(review, analyticsRuns) {
  const easyMax = Number(review?.zones?.easyMax) || 0;
  const menu = Array.isArray(review?.nextWeek?.menu) ? review.nextWeek.menu : [];
  if (!easyMax || !menu.length) return '';
  const prescribed = menu
    .map((entry) => /(\d{1,2}:\d{2})\s*[–—~-]\s*(\d{1,2}:\d{2})/.exec(String(entry?.plan || '')))
    .filter(Boolean)
    .map((match) => paceSeconds(match[1]))
    .filter((seconds) => Number.isFinite(seconds));
  if (!prescribed.length) return '';
  // 取最近 6 筆 Z2 實跑而非固定天數窗口：跑量週期起伏時，天數窗口會把幾週前
  // 的慢跑一起算進中位，反而看不出跑者現在的水準。
  const easyRuns = analyticsRuns
    .filter((run) => {
      const hr = Number(run.hr);
      return hr > 0 && hr <= easyMax && paceSeconds(run.pace) > 0;
    })
    .slice(-6);
  if (easyRuns.length < 3) return '';
  const actual = median(easyRuns.map((run) => paceSeconds(run.pace)));
  // 取最慢的那筆處方：菜單可能一部分已更新、一部分還留著舊數字，
  // 只要有任何一筆明顯慢於實跑就值得提醒。
  const slowestPrescribed = Math.max(...prescribed);
  const drift = slowestPrescribed - actual;
  if (!Number.isFinite(drift) || drift < 30) return '';
  const asPace = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
  return `⚠️ 處方參考配速最慢到 ${asPace(slowestPrescribed)}，比最近 ${easyRuns.length} 筆同心率實跑中位（${asPace(actual)}）慢 ${Math.round(drift)} 秒／km，數字可能已過時；課表以心率為主控。`;
}

function shortRange(start, end) {
  return `${start.slice(5)} ~ ${end.slice(5)}`;
}

const ROUTINE_CONTINUATION_NOTE = "目前沒有即將到來的賽事，週報菜單已到期；課表頁自動銜接免賽日滾動 4 週例行課表（第 1–3 週有氧維持、第 4 週減量）。";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// 有沒有還沒到的比賽：教練賽事指令或目標賽日任一個在 asOf 當天或之後就算。
function hasUpcomingRace(context, asOf) {
  const directives = Array.isArray(context?.raceDirectives) ? context.raceDirectives : [];
  const goal = context?.goal && typeof context.goal === "object" ? context.goal : {};
  const dates = [
    ...directives.map((item) => item?.date),
    goal.date, goal.raceDate, goal.targetDate,
  ].filter((date) => typeof date === "string" && ISO_DATE.test(date));
  return dates.some((date) => date >= asOf);
}

// 免賽日例行維持：只有在沒有任何未過期賽事時才成立。還有未來賽事（教練賽事指令
// 或目標賽日）時，即使舊資料殘留 planMode=routine 也不能把賽事行為壓掉；
// planMode=race 一律維持舊行為。asOf 不是有效日期時保守視為非例行。
function reviewUsesRoutinePlan(context, asOf) {
  if (typeof asOf !== "string" || !ISO_DATE.test(asOf) || Number.isNaN(new Date(`${asOf}T00:00:00Z`).getTime())) return false;
  if (context?.planMode === "race") return false;
  if (hasUpcomingRace(context, asOf)) return false;
  return true;
}

function refreshReviewFromGarmin(review, analyticsRuns, updatedAt, autopilot, missingStepsNote = '', context) {
  const asOf = /^\d{4}-\d{2}-\d{2}$/.test(updatedAt || '')
    ? updatedAt
    : new Date().toISOString().slice(0, 10);
  const currentStart = weekStart(asOf);
  const currentEnd = isoDateOffset(currentStart, 6);
  const nextStart = isoDateOffset(currentStart, 7);
  const currentRuns = analyticsRuns.filter((run) => run.date >= currentStart && run.date <= currentEnd);
  const currentKm = sumKm(currentRuns);
  const currentHr = average(currentRuns.map((run) => Number(run.hr)));
  const previousMenuStart = review?.nextWeek?.weekStart || '';
  // 人工菜單在「還沒跑完」之前都要保留：菜單週開始日 >= 本週一即有效（本週要
  // 照做的那份，以及提早寫好的下週那份）。只有真的過期（上一週以前）才清空，
  // 讓前端讀跑者本機的正式課表，而不是把已完成的舊週課表當成教練建議。
  const hasCurrentManualMenu = Boolean(previousMenuStart) && previousMenuStart >= currentStart;
  // 菜單過期且沒有未來賽事：不輸出空白的「依正式課表安排」，而是明確告訴前端與跑者
  // 本週起銜接滾動 4 週例行課表。有未來賽事時維持原本行為。
  const routineContext = {
    raceDirectives: context?.raceDirectives ?? review?.raceDirectives,
    goal: context?.goal ?? review?.goal,
    planMode: context?.planMode ?? review?.planMode,
  };
  const routineContinuation = !hasCurrentManualMenu && reviewUsesRoutinePlan(routineContext, asOf);
  const nextRange = shortRange(nextStart, isoDateOffset(nextStart, 6));
  const refreshed = {
    ...review,
    ...(routineContinuation ? { planMode: "routine" } : {}),
    updatedAt: asOf,
    week: {
      ...(review?.week || {}),
      label: `本週回顧（${shortRange(currentStart, currentEnd)}）`,
      range: shortRange(currentStart, currentEnd),
      runs: currentRuns.length,
      km: currentKm,
      longKm: longestKm(currentRuns),
      avgHr: currentHr ?? '—',
      verdict: autopilot.label,
      notes: `Garmin 已同步至 ${asOf}：本週 ${currentRuns.length} 次、${currentKm} km；${autopilot.headline}`,
    },
    nextWeek: {
      ...(review?.nextWeek || {}),
      label: hasCurrentManualMenu ? review.nextWeek.label : routineContinuation ? `下週（${nextRange}）· 免賽日例行維持` : `下週（${nextRange}）`,
      weekStart: hasCurrentManualMenu ? previousMenuStart : nextStart,
      targetKm: hasCurrentManualMenu ? review.nextWeek.targetKm : routineContinuation ? '依滾動 4 週例行課表' : '依正式課表安排',
      menu: hasCurrentManualMenu ? review.nextWeek.menu : [],
      coachNote: hasCurrentManualMenu
        ? [review.nextWeek.coachNote, menuPaceDriftNote(review, analyticsRuns), missingStepsNote].filter(Boolean).join(' ')
        : routineContinuation
          ? [ROUTINE_CONTINUATION_NOTE, autopilot.headline].filter(Boolean).join(' ')
          : autopilot.headline,
      weatherPlan: hasCurrentManualMenu ? review.nextWeek.weatherPlan : '',
      ...(routineContinuation ? { routine: { mode: "rolling-4-week", since: nextStart } } : {}),
    },
  };
  // 還有未過期賽事時，舊輸出殘留的 planMode=routine 不可沿用；不是例行銜接週時，
  // 舊的 nextWeek.routine 標記也要清掉。
  if (refreshed.planMode === "routine" && hasUpcomingRace(routineContext, asOf)) delete refreshed.planMode;
  if (!routineContinuation) delete refreshed.nextWeek.routine;
  return refreshed;
}

async function resolvePassphrase() {
  if (process.env.TRAINING_REVIEW_KEY) return process.env.TRAINING_REVIEW_KEY;
  try {
    const localKey = (await readFile(LOCAL_KEY, "utf8")).trim();
    if (localKey) return localKey;
  } catch {
    // local key has not been configured yet
  }
  try {
    const env = await readFile(path.join(root, ".env"), "utf8");
    const match = env.match(/^TRAINING_REVIEW_KEY=(.+)$/m);
    if (match) return match[1].trim();
  } catch {
    // no .env — fall through
  }
  return null;
}

async function encrypt(plaintext, passphrase) {
  const salt = getRandomValues(new Uint8Array(16));
  const iv = getRandomValues(new Uint8Array(12));
  const keyMaterial = await subtle.importKey(
    "raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]
  );
  const key = await subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const ciphertext = await subtle.encrypt(
    { name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext)
  );
  const b64 = (buf) => Buffer.from(buf).toString("base64");
  return {
    v: 1,
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations: PBKDF2_ITERATIONS },
    salt: b64(salt),
    iv: b64(iv),
    ct: b64(ciphertext),
  };
}

async function decrypt(payload, passphrase) {
  if (!payload?.salt || !payload?.iv || !payload?.ct || !payload?.kdf) {
    throw new Error("Encrypted training review payload is incomplete");
  }
  const keyMaterial = await subtle.importKey(
    "raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]
  );
  const key = await subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: Buffer.from(payload.salt, "base64"),
      iterations: Number(payload.kdf.iterations),
      hash: payload.kdf.hash,
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const plaintext = await subtle.decrypt(
    { name: "AES-GCM", iv: Buffer.from(payload.iv, "base64") },
    key,
    Buffer.from(payload.ct, "base64")
  );
  return new TextDecoder().decode(plaintext);
}

// 跑步課一定要帶 steps：Garmin 同步是逐步讀 steps 的，只有敘述文字時前端得靠
// 正則猜結構，猜不出來的那天會被 skippedDays 丟掉。這裡在發布前先喊出來——
// 回傳文字讓呼叫端決定要不要寫進 coachNote／CI summary，而不是只印在 console
// （排程跑的時候沒人在看 Action log，之前這條警告等於白喊）。
function warnMenuWithoutSteps(review) {
  const menu = Array.isArray(review?.nextWeek?.menu) ? review.nextWeek.menu : [];
  const missing = menu.filter((entry) => /(?:E\s*跑|長跑|慢跑|節奏跑|間歇)/i.test(String(entry?.plan || ''))
    && !(Array.isArray(entry?.steps) && entry.steps.length));
  if (!missing.length) return '';
  const note = `⚠️ 教練菜單有 ${missing.length} 天是跑步課但沒有 steps（${missing.map((entry) => entry.day || '?').join('、')}）；Garmin 同步只能靠文字推測結構，這幾天可能被排除。`;
  console.warn(note);
  return note;
}

function plannedDistanceKm(steps) {
  if (!Array.isArray(steps)) return 0;
  return steps.reduce((sum, step) => {
    if (!step || typeof step !== "object") return sum;
    const repeats = step.kind === "repeat" ? Math.max(1, Number(step.repetitions) || 1) : 1;
    const ownKm = step.end?.type === "distance" ? Math.max(0, Number(step.end.value) || 0) / 1000 : 0;
    return sum + ownKm + plannedDistanceKm(step.children) * repeats;
  }, 0);
}

function targetKmBounds(value) {
  const matches = String(value || "").match(/\d+(?:\.\d+)?/g)?.map(Number) || [];
  if (!matches.length) return null;
  return { min: matches[0], max: matches[1] ?? matches[0] };
}

// 正式週報的總跑量必須包含熱身、主課與收操；過去只把 main distance 相加，
// 會使標示為降載的週實際多出數公里。時間型 ST 的距離無法精確相加，保留
// 0.6 km 容差，但仍要求每一天明確聲明 totalKm。
function assertPublishableCoachReview(plaintext) {
  const review = JSON.parse(plaintext);
  if (review?.reviewMode !== "final") {
    throw new Error(`Training review is ${review?.reviewMode || "unclassified"}; only final reviews may be published.`);
  }
  const menu = Array.isArray(review?.nextWeek?.menu) ? review.nextWeek.menu : [];
  if (!menu.length) return;
  const missingTotal = menu.filter((entry) => !Number.isFinite(Number(entry?.totalKm)) || Number(entry.totalKm) <= 0);
  if (missingTotal.length) {
    throw new Error(`Coach menu is missing totalKm for: ${missingTotal.map((entry) => entry.day || "?").join(", ")}.`);
  }
  const prescribedKm = menu.reduce((sum, entry) => sum + Number(entry.totalKm), 0);
  const bounds = targetKmBounds(review?.nextWeek?.targetKm);
  if (bounds && (prescribedKm < bounds.min - 0.5 || prescribedKm > bounds.max + 0.5)) {
    throw new Error(`Coach menu total ${prescribedKm.toFixed(1)} km is outside target ${review.nextWeek.targetKm}.`);
  }
  menu.forEach((entry) => {
    const steps = Array.isArray(entry.steps) ? entry.steps : [];
    const hasTimedRepeat = steps.some((step) => step?.kind === "repeat" && (step.children || []).some((child) => child?.end?.type === "time"));
    const hasTimedPrimaryWork = steps.some((step) => ["main", "interval"].includes(step?.kind) && step?.end?.type === "time");
    const stepKm = plannedDistanceKm(entry.steps);
    if (stepKm > Number(entry.totalKm) + 0.01 || (!hasTimedRepeat && !hasTimedPrimaryWork && Number(entry.totalKm) - stepKm > 0.6)) {
      throw new Error(`Coach menu distance mismatch on ${entry.day || "?"}: totalKm=${entry.totalKm}, structured=${stepKm.toFixed(1)}.`);
    }
    const distancePrep = steps.find((step) => ["warmup", "cooldown"].includes(step?.kind) && step?.end?.type === "distance");
    if (distancePrep) {
      throw new Error(`Coach menu uses distance-based ${distancePrep.kind} on ${entry.day || "?"}; warmup and cooldown must be time-based.`);
    }
    const completionIndex = steps.findIndex((step) => step?.kind === "main" && step?.end?.type === "distance"
      && /補\s*(?:至|足).{0,16}(?:手錶\s*)?總(?:距離|量|里程)?|(?:手錶\s*)?總(?:距離|量|里程).{0,16}補/.test([
        step?.title,
        step?.end?.label,
        step?.detail,
      ].filter(Boolean).join(" ")));
    const hasPriorRunWork = completionIndex > 0 && steps.slice(0, completionIndex).some((step) => ["main", "interval", "repeat"].includes(step?.kind));
    if (hasPriorRunWork) {
      throw new Error(`Coach menu uses a cumulative total as a second Garmin distance step on ${entry.day || "?"}; prescribe only the remaining distance instead.`);
    }
    const repeatIndex = steps.findIndex((step) => step?.kind === "repeat" && (step.children || []).some((child) => child?.end?.type === "time"));
    const mainIndex = steps.findIndex((step) => step?.kind === "main" && step?.end?.type === "distance");
    if (repeatIndex >= 0 && mainIndex >= 0 && mainIndex < repeatIndex) {
      throw new Error(`Coach menu puts a distance main course before timed repeats on ${entry.day || "?"}; this would add the full distance after the interval work in Garmin.`);
    }
  });
}

// 發布檔只帶前端判讀真的會用到的欄位，且限制天數：這是加密後公開發佈的檔案，
// 每日生理資料沒必要整份上網。
function buildRecoverySignals(rows, days = 28) {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => row && /^\d{4}-\d{2}-\d{2}$/.test(row.date))
    .slice(-days)
    .map((row) => ({
      date: row.date,
      sleepHours: Number(row.sleep_hours) || null,
      sleepScore: Number(row.sleep_score) || null,
      hrvOvernight: Number(row.hrv_overnight_avg) || null,
      hrvWeekly: Number(row.hrv_weekly_avg) || null,
      hrvStatus: typeof row.hrv_status === "string" ? row.hrv_status : null,
      restingHr: Number(row.resting_hr) || null,
      bodyBatteryLow: Number(row.body_battery_low) || null,
      bodyBatteryHigh: Number(row.body_battery_high) || null
    }))
    .filter((row) => Object.entries(row).some(([key, value]) => key !== "date" && value !== null));
}

// 發布前最後把關：明確為賽事模式或仍有未來賽事時，不留任何例行模式殘留。
function clearStaleRoutineMarkers(review) {
  if (!review || typeof review !== "object") return review;
  const asOf = ISO_DATE.test(review.updatedAt || "") ? review.updatedAt : new Date().toISOString().slice(0, 10);
  if (review.planMode === "race" || hasUpcomingRace(review, asOf)) {
    if (review.planMode === "routine") delete review.planMode;
    if (review.nextWeek && typeof review.nextWeek === "object") delete review.nextWeek.routine;
  }
  return review;
}

async function readCoachGoal() {
  try {
    const coachGoal = JSON.parse(await readFile(COACH_GOAL_SOURCE, "utf8"));
    return coachGoal && typeof coachGoal === "object" ? coachGoal : null;
  } catch {
    return null;
  }
}

async function buildPublishedReview(plaintext) {
  let review = plaintext ? preserveCoachWorkoutSteps(JSON.parse(plaintext)) : null;
  const coachGoalForMode = await readCoachGoal();
  const planContext = {
    raceDirectives: Array.isArray(coachGoalForMode?.raceDirectives) ? coachGoalForMode.raceDirectives : undefined,
    goal: coachGoalForMode?.goal && typeof coachGoalForMode.goal === "object" ? coachGoalForMode.goal : undefined,
    planMode: ["race", "routine"].includes(coachGoalForMode?.planMode) ? coachGoalForMode.planMode : undefined,
  };
  const missingStepsNote = warnMenuWithoutSteps(review);
  await appendJobSummary(missingStepsNote);
  try {
    const activityFeed = JSON.parse(await readFile(ACTIVITY_SOURCE, "utf8"));
    if (!Array.isArray(activityFeed.activities)) throw new Error('Invalid Garmin activity feed');
    // GitHub runners fetch a rolling window with no previous local activity file.
    const analyticsRuns = mergeAnalyticsRuns(review?.analyticsRuns, buildAnalyticsRuns(activityFeed.activities));
    review = review || buildGarminOnlyReview(analyticsRuns, activityFeed.updatedAt);
    const autopilot = buildGarminAutopilot(analyticsRuns, activityFeed.updatedAt);
    review = refreshReviewFromGarmin(review, analyticsRuns, activityFeed.updatedAt, autopilot, missingStepsNote, planContext);
    review.analyticsUpdatedAt = activityFeed.updatedAt || null;
    review.analyticsStatus = "synced";
    review.analyticsRuns = slimAnalyticsLaps(analyticsRuns);
    // 手錶估的乳酸閾值心率：前端訓練區間優先用它，比 %maxHr 推算準
    review.lactateThresholdHr = Number(activityFeed.lactateThreshold?.heartRate) || null;
    // 睡眠／HRV／body battery：恢復判讀原本只能靠跑者每週自評，客觀那一半是空的。
    review.recovery = buildRecoverySignals(activityFeed.recovery);
    review.autopilot = autopilot;
  } catch {
    if (process.env.GITHUB_ACTIONS === 'true') {
      throw new Error('Cannot refresh Garmin analytics; the existing encrypted review was kept.');
    }
    review = review || buildGarminOnlyReview([], null);
    if (!review.analyticsRuns?.length) {
      review.analyticsRuns = [];
      review.analyticsUpdatedAt = null;
      review.analyticsStatus = "missing";
      review.lactateThresholdHr = null;
      review.recovery = [];
      review.autopilot = buildGarminAutopilot([], null);
    }
    // Garmin 實跑讀不到時 refreshReviewFromGarmin 不會跑，missingStepsNote 就沒機會
    // 併進 coachNote——這裡補上，避免這條警告只在沒有 Garmin 資料的那次靜靜消失。
    if (missingStepsNote && review.nextWeek) {
      review.nextWeek.coachNote = [review.nextWeek.coachNote, missingStepsNote].filter(Boolean).join(' ');
    }
  }
  // 教練目標.json 為單一真相：存在且結構有效時，覆蓋教練維護的
  // zones/periodization 與能力快照。這讓 Markdown 教練檔同步出的最新
  // 配速、步頻判讀不會在加密發布時悄悄退回週報的舊敘事。
  // 找不到或格式不符則沿用 週報.json 既有值（向後相容，不會清空）。
  try {
    const coachGoal = JSON.parse(await readFile(COACH_GOAL_SOURCE, "utf8"));
    if (review && coachGoal && typeof coachGoal === "object") {
      if (coachGoal.zones && typeof coachGoal.zones === "object") review.zones = coachGoal.zones;
      if (Array.isArray(coachGoal.periodization) && coachGoal.periodization.length) review.periodization = coachGoal.periodization;
      if (coachGoal.goal && typeof coachGoal.goal === "object") review.goal = coachGoal.goal;
      if (coachGoal.paceGuidance && typeof coachGoal.paceGuidance === "object") review.paceGuidance = coachGoal.paceGuidance;
      if (coachGoal.currentMetrics && typeof coachGoal.currentMetrics === "object") review.currentMetrics = coachGoal.currentMetrics;
      if (coachGoal.coachRules && typeof coachGoal.coachRules === "object") review.coachRules = coachGoal.coachRules;
      if (Array.isArray(coachGoal.raceDirectives)) review.raceDirectives = coachGoal.raceDirectives;
      // 教練目標的 planMode=routine 不可在已有未來賽事時回填，否則會蓋過賽事判斷。
      const reviewAsOf = ISO_DATE.test(review.updatedAt || "") ? review.updatedAt : new Date().toISOString().slice(0, 10);
      if (coachGoal.planMode === "race") review.planMode = "race";
      else if (coachGoal.planMode === "routine" && !hasUpcomingRace(review, reviewAsOf)) review.planMode = "routine";
    }
  } catch { /* 沒有 教練目標.json 就沿用週報值 */ }
  clearStaleRoutineMarkers(review);
  return JSON.stringify(review);
}

async function appendJobSummary(text) {
  if (!text || !process.env.GITHUB_STEP_SUMMARY) return;
  try {
    await writeFile(process.env.GITHUB_STEP_SUMMARY, `${text}\n`, { flag: "a" });
  } catch {
    // best-effort only; never block the run over a summary write failure
  }
}

async function main() {
  const passphrase = await resolvePassphrase();
  if (!passphrase) {
    const message = "⚠️ training-review sync aborted: TRAINING_REVIEW_KEY not set (env var or .env).";
    console.error(message);
    await appendJobSummary(message);
    process.exit(1);
  }

  let plaintext = null;
  try {
    plaintext = await readFile(SOURCE, "utf8");
    JSON.parse(plaintext); // validate before publishing garbage
  } catch (err) {
    if (err?.code !== "ENOENT") {
      console.error(`Cannot read valid JSON from ${SOURCE}: ${err.message}`);
      process.exit(1);
    }
    try {
      const existingPayload = JSON.parse(await readFile(TARGET, "utf8"));
      plaintext = await decrypt(existingPayload, passphrase);
      JSON.parse(plaintext); // validate before retaining the existing coach plan
      console.warn(`No local coach review found at ${SOURCE}; preserving the existing encrypted coach plan and refreshing Garmin analytics.`);
    } catch (existingErr) {
      if (process.env.TRAINING_REVIEW_ALLOW_GARMIN_ONLY !== "1") {
        const message = `⚠️ training-review sync skipped: no local coach review at ${SOURCE} and the existing encrypted fallback at ${TARGET} could not be read (${existingErr.message}). Training review has not been updated this run.`;
        console.warn(message);
        await appendJobSummary(message);
        return;
      }
      console.warn(`No local coach review found at ${SOURCE}; publishing Garmin-only training data by explicit opt-in.`);
    }
  }

  try {
    plaintext = JSON.stringify(preserveCoachWorkoutSteps(JSON.parse(plaintext)));
    assertPublishableCoachReview(plaintext);
  } catch (error) {
    const message = `⚠️ training-review publish blocked: ${error instanceof Error ? error.message : "invalid coach review"}`;
    console.error(message);
    await appendJobSummary(message);
    process.exit(1);
  }

  const payload = await encrypt(await buildPublishedReview(plaintext), passphrase);
  payload.updatedAt = new Date().toISOString().slice(0, 10);
  await writeFile(TARGET, JSON.stringify(payload) + "\n", "utf8");
  console.log(`Encrypted review written to ${TARGET} (${payload.ct.length} b64 chars)`);
}

main();
