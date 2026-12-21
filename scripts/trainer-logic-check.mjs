import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import vm from "node:vm";

// Real-execution unit checks for a handful of pure trainer pace/time utilities.
// ui-smoke-check.mjs only regex-matches source text; these actually run the
// functions against real inputs, so a broken function body fails here even if
// its signature/keywords are untouched.

const root = resolve(import.meta.dirname, "..");
const checks = [];

function assertEqual(actual, expected, message) {
  const ok = actual === expected;
  checks.push({ ok, message: ok ? message : `${message} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})` });
}

function assertThrows(callback, message) {
  let thrown = false;
  try {
    callback();
  } catch {
    thrown = true;
  }
  checks.push({ ok: thrown, message: thrown ? message : `${message} (did not throw)` });
}

function extractFunction(source, name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`function ${name} not found in source`);
  const braceStart = source.indexOf("{", start);
  let depth = 0;
  for (let i = braceStart; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unbalanced braces for function ${name}`);
}

const [trainerJs, trainerCopyJs, trainerPlanJs, trainerRenderJs, trainerActionsJs, trainerCoachEngineJs, trainerSafetyJs, trainingReviewBuilder] = await Promise.all([
  readFile(resolve(root, "site/trainer.js"), "utf8"),
  readFile(resolve(root, "site/trainer-copy.js"), "utf8"),
  readFile(resolve(root, "site/trainer-plan.js"), "utf8"),
  readFile(resolve(root, "site/trainer-render.js"), "utf8"),
  readFile(resolve(root, "site/trainer-actions.js"), "utf8"),
  readFile(resolve(root, "site/trainer-coach-engine.js"), "utf8"),
  readFile(resolve(root, "site/trainer-safety.js"), "utf8"),
  readFile(resolve(root, "scripts/build-training-review.mjs"), "utf8"),
]);

const sandbox = { TRAINING_TYPE_LABELS: { easy: "輕鬆跑", tempo: "節奏跑", interval: "間歇跑", long: "長跑" } };
vm.createContext(sandbox);
vm.runInContext(
  [
    extractFunction(trainerCopyJs, "secToPace"),
    extractFunction(trainerCopyJs, "coachPlanTrainingType"),
    extractFunction(trainerCopyJs, "coachPlanHeadline"),
    extractFunction(trainerJs, "timeToSec"),
    extractFunction(trainerJs, "targetTimeToSec"),
    extractFunction(trainerJs, "isValidClockInput"),
  ].join("\n\n"),
  sandbox
);
const { secToPace, coachPlanTrainingType, coachPlanHeadline, timeToSec, targetTimeToSec, isValidClockInput } = sandbox;

const garminRunnableSandbox = {
  garminManualBuilderSteps: (day) => day?.testSteps || [],
};
vm.createContext(garminRunnableSandbox);
vm.runInContext(extractFunction(trainerRenderJs, "garminDayHasRunnableWork"), garminRunnableSandbox);
const { garminDayHasRunnableWork } = garminRunnableSandbox;

class GarminStatusDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : ["2026-11-26T10:30:00"]));
  }
}
const garminStatusSandbox = { Date: GarminStatusDate, appData: { profile: {} } };
vm.createContext(garminStatusSandbox);
vm.runInContext(["garminDataUpdatedAt", "coachRunStatus"].map((name) => extractFunction(trainerRenderJs, name)).join("\n"), garminStatusSandbox);
const garminRunStatus = (review) => {
  garminStatusSandbox.coachReviewData = review;
  return garminStatusSandbox.coachRunStatus();
};
assertEqual(garminRunStatus({ updatedAt: "2026-11-26", analyticsUpdatedAt: "2026-11-23" }).level, "failed", "a fresh editorial review cannot mask stale Garmin data");
assertEqual(garminRunStatus({ updatedAt: "2026-11-23", analyticsUpdatedAt: "2026-11-26" }).level, "ok", "fresh Garmin data clears the overdue badge independently of the editorial review");
assertEqual(garminRunStatus({ updatedAt: "2026-11-26", analyticsStatus: "missing" }).level, "failed", "missing Garmin data cannot pass as synced");
assertEqual(garminRunStatus({ syncedAt: "2026-11-26" }).level, "ok", "legacy Garmin sync timestamps are accepted");

const structureSandbox = {};
vm.createContext(structureSandbox);
vm.runInContext(extractFunction(trainerPlanJs, "buildGarminWorkoutStructure"), structureSandbox);
const { buildGarminWorkoutStructure } = structureSandbox;

const coachCopySandbox = { coachPlanTrainingType };
vm.createContext(coachCopySandbox);
vm.runInContext([extractFunction(trainerRenderJs, "coachPlanMainInstruction"), extractFunction(trainerRenderJs, "normalizeCoachWorkoutSteps")].join("\n\n"), coachCopySandbox);
vm.runInContext(['workoutEndFromText', 'coachStructureConfidence', 'coachWorkoutStructure'].map(name => extractFunction(trainerRenderJs, name)).join('\n\n'), coachCopySandbox);
const { coachPlanMainInstruction, normalizeCoachWorkoutSteps, coachWorkoutStructure } = coachCopySandbox;

const racePrescriptionSandbox = {
  coachReviewForWeek: () => null,
  coachDaysForWeek: () => [{ scheduledDow: 0, totalKm: 10, plan: "10K 路跑檢測", steps: [{ kind: "main", end: { type: "distance", value: 10000, label: "10 km" } }] }],
  coachWorkoutStructure: (_plan, _day, steps) => steps,
  coachPlanTrainingType,
  coachPlanHeadline,
  coachPlanMainInstruction,
};
vm.createContext(racePrescriptionSandbox);
vm.runInContext([
  extractFunction(trainerCoachEngineJs, "coachPrescribedKm"),
  extractFunction(trainerCoachEngineJs, "coachPrescribedMainKm"),
  extractFunction(trainerCoachEngineJs, "coachEntryTrainingType"),
  extractFunction(trainerCoachEngineJs, "hasDatedCoachRecovery"),
  extractFunction(trainerCoachEngineJs, "coachPrescription"),
].join("\n\n"), racePrescriptionSandbox);
const { coachPrescription } = racePrescriptionSandbox;
racePrescriptionSandbox.coachReviewForWeek = () => ({ restDates: ['2026-10-03', '2026-10-04'] });
assertEqual(coachPrescription({ dateStr: '2026-10-03', dow: 6, type: 'long', km: 16 }, {}, {}).course.type, 'rest', 'a confirmed pre-race rest date removes the generated Saturday long run');
assertEqual(coachPrescription({ dateStr: '2026-10-04', dow: 0, type: 'race', raceReplacement: 'race' }, {}, {}).course.type, 'race', 'a rest-date constraint never cancels a registered race');
racePrescriptionSandbox.coachReviewForWeek = () => null;

const recoveryMenu = {
  scheduledDow: 4, totalKm: 6,
  plan: '跑步總量 6 km：E 跑 6 km（HR ≤150）。目的：HRV 近兩天失衡，本週撤除節奏感，只保留 E 跑。',
  steps: [{ kind: 'main', title: 'E 跑' }],
};
const originalCoachMenu = racePrescriptionSandbox.coachDaysForWeek;
racePrescriptionSandbox.coachDaysForWeek = () => [recoveryMenu];
const recoveryCourse = coachPrescription({ dateStr: '2026-11-26', dow: 4, type: 'tempo', km: 6 }, {}, {})?.course;
assertEqual(recoveryCourse?.type, 'easy', 'the formal recovery main step sets the course to easy');
assertEqual(recoveryCourse?.task.split('｜')[0], '輕鬆跑', 'the coach headline uses the resolved course type instead of the stated purpose');
assertEqual(coachPlanTrainingType(recoveryMenu.plan), 'easy', 'legacy text-only course classification ignores the stated purpose');
racePrescriptionSandbox.coachDaysForWeek = originalCoachMenu;

const decisionSandbox = {
  currentWeek: 1, coachReviewForWeek: () => null,
  resolveCourse: (day) => ({ course: day, source: 'coach-prescription' }),
  activityCompletesDay: (day, activity) => Number(activity?.actualKm) >= day.km * 0.6,
};
vm.createContext(decisionSandbox);
vm.runInContext(['isTrainingCourseComplete', 'isUpcomingTrainingCourse', 'findNextReleasedCourse', 'resolveWeeklyDecision']
  .map((name) => extractFunction(trainerCoachEngineJs, name)).join('\n'), decisionSandbox);
const recoveryDay = { ...recoveryCourse, dateStr: '2026-11-26', status: 'planned', km: 6 };
const saturdayLongRun = { dateStr: '2026-11-28', status: 'planned', type: 'long', km: 11 };
const decisionWeek = { weekNum: 1, days: [recoveryDay, saturdayLongRun] };
const decisionContext = { today: recoveryDay.dateStr, plan: [decisionWeek], activityByDate: new Map() };
assertEqual(decisionSandbox.resolveWeeklyDecision(decisionContext, decisionWeek).next?.day.dateStr, recoveryDay.dateStr, 'today remains next until its formal course is completed');
decisionContext.activityByDate.set(recoveryDay.dateStr, { actualKm: 8.01, source: 'garmin' });
assertEqual(decisionSandbox.resolveWeeklyDecision(decisionContext, decisionWeek).next?.day.dateStr, saturdayLongRun.dateStr, 'the completed Garmin easy run is no longer the next course');

// 今日摘要：狀態、下一堂與導覽日期必須來自同一套課程判定。
const todaySandbox = {
  resolveCourse: (day) => ({ course: day, source: day.source || 'baseline', rationale: day.rationale || '依課表執行' }),
  activityCompletesDay: decisionSandbox.activityCompletesDay,
  coachWeekMatches: (week) => Boolean(week.formal),
  dayHeadline: (day) => day.task, trainingTypeLabel: (type) => type,
  reviewEscape: (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
  daysSinceDate: () => 0, coachReviewData: { analyticsUpdatedAt: '2026-12-18' }, coachReviewLoadState: 'ready', coachReviewRefreshFailed: false,
};
vm.createContext(todaySandbox);
vm.runInContext(['isTrainingCourseComplete', 'isUpcomingTrainingCourse', 'findNextReleasedCourse']
  .map((name) => extractFunction(trainerCoachEngineJs, name)).join('\n'), todaySandbox);
vm.runInContext(['todayCourseTitle', 'todayGarminStatus', 'renderTodayTraining']
  .map((name) => extractFunction(trainerRenderJs, name)).join('\n'), todaySandbox);
const todayCard = (todayDay, { later = [], nextWeek = [], formal = true, credits, activity, paused = false } = {}) => {
  const context = {
    today: '2026-12-18', profile: { paused },
    plan: [{ formal: true, days: [...(todayDay ? [{ dateStr: '2026-12-18', status: 'planned', km: 6, task: '輕鬆跑', type: 'easy', ...todayDay }] : []), ...later] }, { formal, days: nextWeek }],
    completion: { makeupCredits: new Map(credits || []) }, activityByDate: new Map(activity ? [['2026-12-18', activity]] : []),
  };
  const html = todaySandbox.renderTodayTraining(context, paused ? null : todaySandbox.findNextReleasedCourse(context, context.today));
  return {
    html, state: html.match(/data-today-state="([^"]+)"/)?.[1],
    next: html.match(/data-today-next="([^"]+)"/)?.[1], target: html.match(/data-today-course="([^"]+)"/)?.[1],
  };
};
const todayLater = (dateStr, extra = {}) => ({ dateStr, type: 'long', km: 12, task: '長跑', status: 'planned', ...extra });
const saturday = todayLater('2026-12-19');
for (const [label, day, options, state, target] of [
  ['a ready course opens itself', {}, {}, 'ready', '2026-12-18'],
  ['a rest day opens the next course', { type: 'rest', km: 0 }, {}, 'rest', '2026-12-19'],
  ['a done course opens the next course', { status: 'done' }, {}, 'completed', '2026-12-19'],
  ['a Garmin run completes today', {}, { activity: { actualKm: 6 } }, 'completed', '2026-12-19'],
  ['a makeup run completes today', {}, { credits: [['2026-12-18', { makeupDate: '2026-12-17' }]] }, 'completed', '2026-12-19'],
  ['a skipped course opens the next course', { status: 'missed' }, {}, 'skipped', '2026-12-19'],
  ['a pending course is not offered as runnable', { releaseStatus: 'pending' }, {}, 'pending', '2026-12-19'],
  ['a missing day stays explicit', null, {}, 'empty', '2026-12-19'],
  ['a paused plan offers no course', {}, { paused: true }, 'paused', undefined],
]) {
  const card = todayCard(day, { later: [saturday], ...options });
  assertEqual(card.state, state, `today summary: ${label} (state)`);
  assertEqual(card.target, target, `today summary: ${label} (target)`);
}
assertEqual(todayCard({ type: 'rest' }, { later: [{ ...saturday, releaseStatus: 'pending' }, todayLater('2026-12-20', { status: 'done' })], nextWeek: [todayLater('2026-12-22')] }).next, '2026-12-22', 'today summary skips pending and completed courses across weeks');
assertEqual(todayCard({ type: 'rest' }, { nextWeek: [todayLater('2026-12-22')], formal: false }).html.includes('課表預覽'), true, 'an unpublished next week is labelled as a preview');
assertEqual(todayCard({ type: 'rest' }, { nextWeek: [todayLater('2026-12-22')] }).html.includes('課表預覽'), false, 'a formal next week is not labelled as a preview');
assertEqual(todayCard({ type: 'rest' }).target, undefined, 'the end of the plan offers no dead course button');
assertEqual(todayCard({ task: '<b>輕鬆跑' }).html.includes('<b>'), false, 'today summary escapes course text');

// W16 must keep the dated coach recovery plan even if an older browser plan
// still contains generic post-race replacement cards.
const w16Menu = [
  { date: '2026-10-19', scheduledDow: 1, totalKm: 4, plan: '恢復E跑4 km', steps: [{ kind: 'main', title: '賽後恢復 E 跑' }] },
  { date: '2026-10-20', scheduledDow: 2, totalKm: 7, plan: 'E跑7 km；不做ST、坡跑、節奏或間歇。', steps: [{ kind: 'main', title: '平路 E 跑' }] },
  { date: '2026-10-22', scheduledDow: 4, totalKm: 7, plan: 'E跑7 km', steps: [{ kind: 'main', title: 'E 跑' }] },
  { date: '2026-10-24', scheduledDow: 6, totalKm: 12, plan: '平路長跑12 km', steps: [{ kind: 'main', title: '平路 Z2 長跑' }] },
];
const originalCoachDaysForWeek = racePrescriptionSandbox.coachDaysForWeek;
racePrescriptionSandbox.coachReviewForWeek = () => ({ menu: w16Menu, restDates: [] });
racePrescriptionSandbox.coachDaysForWeek = () => w16Menu;
for (const [dateStr, dow, expectedKm] of [['2026-10-19', 1, 4], ['2026-10-20', 2, 7], ['2026-10-22', 4, 7]]) {
  const oldCard = { dateStr, dow, type: 'rest', km: 0, raceReplacement: 'post-race', postRaceOf: '2026-10-18', status: 'planned' };
  const course = coachPrescription(oldCard, {}, { days: [oldCard] })?.course;
  assertEqual(course?.km, expectedKm, `W16 ${dateStr} dated coach plan replaces stale generic recovery`);
  assertEqual(course?.type, 'easy', `W16 ${dateStr} stays easy despite negative quality wording`);
  assertEqual(course?.raceReplacement, undefined, `W16 ${dateStr} clears stale race metadata`);
}
const saturdayCard = { dateStr: '2026-10-24', dow: 6, type: 'long', km: 10 };
assertEqual(coachPrescription(saturdayCard, {}, { days: [saturdayCard] })?.course?.km, 12, 'W16 Saturday uses the 12 km coach long run');
racePrescriptionSandbox.coachReviewForWeek = () => null;
racePrescriptionSandbox.coachDaysForWeek = originalCoachDaysForWeek;

const w16RaceSandbox = { coachReviewData: { confirmedWeeks: [{ menu: [{ date: '2026-10-18', totalKm: 11, plan: '第三場11K路跑', steps: [{ kind: 'main', end: { type: 'distance', value: 11000 } }] }] }] } };
vm.createContext(w16RaceSandbox);
vm.runInContext(['coachRaceDirective', 'confirmedRaceDistanceKm', 'participantRaceDistanceKm', 'raceMaxKm', 'postRaceRecoveryDayCount'].map((name) => extractFunction(trainerJs, name)).join('\n'), w16RaceSandbox);
assertEqual(w16RaceSandbox.participantRaceDistanceKm({ distances: ['42.195km', '21km', '11km'] }, '2026-10-18'), 11, 'W15 confirmed 11K beats public full-marathon distance');
assertEqual(w16RaceSandbox.postRaceRecoveryDayCount(11), 3, '11K recovery window ends before W16 Thursday and Saturday');

const staleW16Days = [
  ['2026-10-19', 1, 'rest', 0, 'easy', 4],
  ['2026-10-20', 2, 'rest', 0, 'easy', 7],
  ['2026-10-21', 3, 'rest', 0],
  ['2026-10-22', 4, 'easy', 5.4, 'easy', 7],
  ['2026-10-23', 5, 'rest', 0],
  ['2026-10-24', 6, 'easy', 6, 'long', 12],
  ['2026-10-25', 0, 'rest', 0],
].map(([dateStr, dow, type, km, baseType, baseKm]) => {
  const day = { dateStr, dow, type, km, status: 'planned', steps: [] };
  if (baseType) Object.assign(day, { raceReplacement: 'post-race', postRaceOf: '2026-10-18', raceReplacementBase: { ...day, type: baseType, km: baseKm } });
  return day;
});
const staleW16Week = { weekNum: 16, targetKm: 30, days: staleW16Days };
const w16Integration = {
  coachReviewData: { nextWeek: { weekStart: '2026-10-19', menu: w16Menu, restDates: ['2026-10-21', '2026-10-23', '2026-10-25'] },
    confirmedWeeks: w16RaceSandbox.coachReviewData.confirmedWeeks },
  appData: { profile: {}, plan: [{ weekNum: 15, days: [{ dateStr: '2026-10-18', dow: 0, type: 'race', km: 0,
    raceReplacement: 'race', raceName: '臺中國際馬拉松', raceDistanceKm: 42.195, status: 'done', steps: [] }] }, staleW16Week] },
  todayStr: () => '2026-10-18', buildContext: () => ({}), saveData: () => {}, window: {},
  resolveCourse: (day, context, week) => w16Integration.coachPrescription(day, context, week) || { course: day },
  coachWorkoutStructure: (_plan, _day, steps) => steps, coachStructureConfidence: () => 'coach',
  raceDayPackageSteps: () => [], readableRaceInstruction: (_value, fallback) => fallback,
  scheduled10kNeedsStrengthDeload: () => false, goalDistanceKm: () => 21.0975,
};
vm.createContext(w16Integration);
for (const [source, names] of [
  [trainerCopyJs, ['coachPlanTrainingType', 'coachPlanHeadline']],
  [trainerRenderJs, ['coachPlanMainInstruction', 'coachReviewForWeek', 'coachMenuForCurrentSchedule', 'coachDaysForWeek', 'materializeCoachReviewWeek', 'weekPlannedKm']],
  [trainerCoachEngineJs, ['coachPrescribedKm', 'coachPrescribedMainKm', 'coachEntryTrainingType', 'hasDatedCoachRecovery', 'coachPrescription']],
  [trainerJs, ['coachRaceDirective', 'confirmedRaceDistanceKm', 'participantRaceDistanceKm', 'raceMaxKm', 'postRaceRecoveryDayCount',
    'addDaysToDateStr', 'restoreRaceReplacement', 'flattenPlanDays', 'applyRegisteredSundayRaceReplacements']],
]) vm.runInContext(names.map((name) => extractFunction(source, name)).join('\n'), w16Integration);
w16Integration.coachPlanHeadline = (text) => text;
w16Integration.localDateStr = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
w16Integration.materializeCoachReviewWeek();
w16Integration.applyRegisteredSundayRaceReplacements([{ race_date: '2026-10-18', race_name: '臺中國際馬拉松', distances: ['42.195km', '21km', '11km'] }]);
w16Integration.materializeCoachReviewWeek();
assertEqual(staleW16Week.days.filter((day) => day.type !== 'rest').map((day) => day.km).join(','), '4,7,7,12', 'stale browser W16 cards recover exact formal 4/7/7/12K schedule');
assertEqual(w16Integration.weekPlannedKm(staleW16Week), 30, 'W16 daily cards and weekly total both read 30K');
assertEqual(staleW16Week.days[0].steps[0].title, '賽後恢復 E 跑', 'W16 recovered card renders the formal main step instead of an empty course detail');

const sessionStorySandbox = {
  paceToSeconds: (pace) => ({ '7:00': 420, '6:50': 410, '6:40': 400, '6:30': 390 }[pace] || 0),
  formatPaceSeconds: (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
};
vm.createContext(sessionStorySandbox);
vm.runInContext([extractFunction(trainerRenderJs, "sessionCoachStory"), extractFunction(trainerRenderJs, "sessionFollowUpAssessment")].join("\n\n"), sessionStorySandbox);
const { sessionCoachStory, sessionFollowUpAssessment } = sessionStorySandbox;

const companionSandbox = {
  coachPlanTrainingType: (text) => /節奏|閾值|(?:^|\s)T\s*跑/.test(String(text || '')) ? 'tempo' : 'easy',
  isHandwrittenCoachPlan: (day) => Boolean(day?.coachPlan),
};
vm.createContext(companionSandbox);
vm.runInContext([extractFunction(trainerRenderJs, "companionWorkoutType"), extractFunction(trainerRenderJs, "runCompanionRecommendation")].join("\n\n"), companionSandbox);
const { companionWorkoutType, runCompanionRecommendation } = companionSandbox;

const cadenceSandbox = {
  COACH_SIGNAL_POLICY: { cadence: { minPassingSpm: 165, sampleRuns: 8, minEvidenceRuns: 4, minLapKm: 0.5, minLapCadence: 150, maxRunningPaceSec: 570 } },
  paceToSeconds: (value) => ({ '8:00': 480, '9:00': 540 }[value] || 0),
};
vm.createContext(cadenceSandbox);
vm.runInContext(extractFunction(trainerCoachEngineJs, "coachCadenceAssessment"), cadenceSandbox);
const { coachCadenceAssessment } = cadenceSandbox;

const weekFlagSandbox = {};
vm.createContext(weekFlagSandbox);
vm.runInContext(extractFunction(trainerRenderJs, "effectiveWeekIsDeload"), weekFlagSandbox);
const { effectiveWeekIsDeload } = weekFlagSandbox;

const racePhaseSandbox = {};
vm.createContext(racePhaseSandbox);
vm.runInContext(extractFunction(trainerActionsJs, "coachPhaseHasRaceReplacingQuality"), racePhaseSandbox);
const { coachPhaseHasRaceReplacingQuality } = racePhaseSandbox;

const scheduledRaceSandbox = {};
vm.createContext(scheduledRaceSandbox);
vm.runInContext(extractFunction(trainerJs, "scheduled10kNeedsStrengthDeload"), scheduledRaceSandbox);
const { scheduled10kNeedsStrengthDeload } = scheduledRaceSandbox;

const scheduledEntrySandbox = {
  coachReviewData: {
    raceDirectives: [
      { date: '2026-11-08', name: '11/8 10K 路跑', distance: '10km', scheduled: true },
      { date: '2026-10-04', role: '舊賽事判讀', scheduled: false },
    ],
  },
};
vm.createContext(scheduledEntrySandbox);
vm.runInContext(extractFunction(trainerJs, "coachScheduledRaceEntries"), scheduledEntrySandbox);
const { coachScheduledRaceEntries } = scheduledEntrySandbox;

const deferredRacePackageSandbox = {
  goalDistanceKm: () => 21.0975,
  secToPace: (seconds) => `pace-${seconds}`,
  coachRaceDirective: (date) => date === '2026-09-20' ? ({ deferCalibration: true, role: '九月基準檢測' }) : null,
  trainerWeather: {},
  isHotSeasonDate: () => false,
};
vm.createContext(deferredRacePackageSandbox);
vm.runInContext(extractFunction(trainerJs, "raceDayPackageSteps"), deferredRacePackageSandbox);
const { raceDayPackageSteps } = deferredRacePackageSandbox;

const assessmentGateSandbox = {
  coachRaceDirective: (date) => date === '2026-11-15'
    ? { requiresPriorDate: '2026-11-08', role: '半馬前節奏提醒' }
    : date === '2026-09-20'
      ? { deferCalibration: true, role: '九月基準檢測' }
    : null,
  appData: { assessments: [] },
};
vm.createContext(assessmentGateSandbox);
vm.runInContext(extractFunction(trainerActionsJs, "assessmentCalibrationGate"), assessmentGateSandbox);
const { assessmentCalibrationGate } = assessmentGateSandbox;

const coachEngineSandbox = {};
vm.createContext(coachEngineSandbox);
vm.runInContext([extractFunction(trainerCoachEngineJs, "coachPrescribedKm"), extractFunction(trainerCoachEngineJs, "coachPrescribedMainKm")].join("\n\n"), coachEngineSandbox);
const { coachPrescribedKm, coachPrescribedMainKm } = coachEngineSandbox;

const reviewValidationSandbox = {};
vm.createContext(reviewValidationSandbox);
vm.runInContext([
  extractFunction(trainingReviewBuilder, "plannedDistanceKm"),
  extractFunction(trainingReviewBuilder, "targetKmBounds"),
  extractFunction(trainingReviewBuilder, "assertPublishableCoachReview"),
].join("\n\n"), reviewValidationSandbox);
const { assertPublishableCoachReview } = reviewValidationSandbox;

const promotionSandbox = {};
vm.createContext(promotionSandbox);
vm.runInContext(extractFunction(trainerSafetyJs, "coachPromotionGate"), promotionSandbox);
const { coachPromotionGate } = promotionSandbox;

// secToPace
assertEqual(secToPace(330), "5:30", "secToPace formats whole minutes:seconds");
assertEqual(secToPace(305), "5:05", "secToPace zero-pads sub-10 seconds");
assertEqual(secToPace(0), "—", "secToPace shows em-dash for zero/invalid seconds");
assertEqual(secToPace(-5), "—", "secToPace shows em-dash for negative seconds");

// 單堂主課敘事：只依 Garmin 主課步驟、以順序拆前中後段，缺值不臆測。
const story = sessionCoachStory({ laps: [
  { intensity: 'WARMUP', pace_per_km: '7:00', distance_km: 1, duration_min: 7, avg_hr: 120, avg_cadence: 170 },
  { intensity: 'ACTIVE', pace_per_km: '7:00', distance_km: 1, duration_min: 7, avg_hr: 130, avg_cadence: 176 },
  { intensity: 'ACTIVE', pace_per_km: '6:50', distance_km: 1, duration_min: 6.8333, avg_hr: 140, avg_cadence: 178 },
  { intensity: 'ACTIVE', pace_per_km: '6:40', distance_km: 1, duration_min: 6.6667, avg_hr: 150, avg_cadence: 180 },
  { intensity: 'ACTIVE', pace_per_km: '6:30', distance_km: 1, duration_min: 6.5, avg_hr: 160, avg_cadence: 181 },
] });
assertEqual(story?.segments.length, 3, "single-session coach story splits an ACTIVE main workout into ordered front, middle, and finish evidence");
assertEqual(story?.segments[0]?.label, '主課前段', "single-session coach story labels the first main segment without treating warmup as main work");
assertEqual(story?.segments.at(-1)?.hr, 155, "single-session coach story time-weights heart rate across the final main segment");
assertEqual(story?.headline.includes('後段比前段快 25 秒/km'), true, "single-session coach story reports pace change instead of inventing a training upgrade");
const missingMetricStory = sessionCoachStory({ laps: [
  { intensity: 'MAIN', pace_per_km: '7:00', distance_km: 1, duration_min: 7 },
  { intensity: 'MAIN', pace_per_km: '6:50', distance_km: 1, duration_min: 6.8333 },
] });
assertEqual(missingMetricStory?.headline.includes('心率未提供'), true, "single-session coach story explicitly downgrades missing heart-rate evidence");
const followUp = sessionFollowUpAssessment({ date: '2026-09-02' }, {
  status: 'ready', label: '小幅推進', volumeFactor: 1.05, qualityMode: 'keep', headline: '近兩週完成度穩定，可小幅推進。',
  metrics: { latestRunDate: '2026-09-02', qualityComparisonSampleSize: 2, qualityComparisonReady: true, comparisonFamily: 'steady' }
});
assertEqual(followUp.title, '評比完成：小幅推進', "single-session report exposes the completed downstream course assessment instead of only its sample count");
assertEqual(followUp.detail.includes('未來跑量 +5%'), true, "single-session report names the actual future-volume direction when an assessment is ready");
assertEqual(sessionFollowUpAssessment({ date: '2026-09-02' }, { status: 'ready', metrics: { latestRunDate: '2026-09-02', qualityComparisonSampleSize: 1, qualityComparisonReady: false, comparisonFamily: 'steady' } }).title, '評比資料累積中', "single-session report makes insufficient comparison evidence visible");

// timeToSec
assertEqual(timeToSec("2:10:00"), 7800, "timeToSec parses H:MM:SS");
assertEqual(timeToSec("5:30"), 330, "timeToSec parses M:SS");
assertEqual(timeToSec(""), 0, "timeToSec returns 0 for empty input");
assertEqual(timeToSec("abc"), 0, "timeToSec returns 0 for non-numeric input");

// targetTimeToSec: the "2:10" ambiguity bug fixed 2026-07 — a two-segment
// input must be read as H:MM when treating it as M:SS implies a
// world-record-beating pace for the target distance.
assertEqual(targetTimeToSec("2:10", 21.0975), 7800, "targetTimeToSec reads ambiguous '2:10' as 2h10m for a half marathon");
assertEqual(targetTimeToSec("2:10:00", 21.0975), 7800, "targetTimeToSec passes through unambiguous H:MM:SS");
assertEqual(targetTimeToSec("25:00", 5), 1500, "targetTimeToSec keeps a genuine M:SS-as-total-time reading when the implied pace is realistic");

// isValidClockInput
assertEqual(isValidClockInput("2:10", [2, 3]), true, "isValidClockInput accepts H:MM");
assertEqual(isValidClockInput("2:10:00", [2, 3]), true, "isValidClockInput accepts H:MM:SS");
assertEqual(isValidClockInput("2:70", [2, 3]), false, "isValidClockInput rejects out-of-range minutes/seconds");
assertEqual(isValidClockInput("0:30", [2, 3]), false, "isValidClockInput rejects a zero leading unit");
assertEqual(isValidClockInput("7:30", [2]), true, "isValidClockInput accepts M:SS pace input");
assertEqual(coachPlanTrainingType("E 跑 6 km；非間歇、非品質課"), "easy", "negated interval wording stays an easy run");
assertEqual(coachPlanTrainingType("本週不排間歇，只做 E 跑"), "easy", "do-not-schedule interval wording does not relabel the course");
assertEqual(coachPlanTrainingType("平路E跑7 km；不做ST、坡跑、節奏或間歇。目的：恢復有氧連續性。"), "easy", "W16 recovery prescription ignores the full prohibited-workout list");
assertEqual(coachPlanTrainingType("E 跑；不安排節奏或間歇"), "easy", "negated tempo and interval list stays easy");
assertEqual(coachPlanTrainingType("間歇6×2分，恢復慢跑2分；不做ST、坡跑或節奏"), "interval", "real interval work survives a separate prohibited-workout list");
assertEqual(coachPlanTrainingType("節奏跑20分；不做坡跑或間歇"), "tempo", "real tempo work survives prohibited intervals");
assertEqual(coachPlanTrainingType("長跑12 km；不做節奏或間歇"), "long", "long run survives prohibited hard workouts");
assertEqual(garminDayHasRunnableWork({ dateStr: "2026-09-19", type: "easy", km: 0, testSteps: [] }), false, "optional pre-race rest does not become a default Garmin 5 km workout");
assertEqual(garminDayHasRunnableWork({ dateStr: "2026-09-20", type: "race", km: 10, testSteps: [] }), true, "race prescription with explicit distance remains Garmin-syncable");
const recoveryStructure = coachWorkoutStructure("平路E跑7 km；不做ST、坡跑、節奏或間歇。目的：恢復有氧連續性。", { type: 'interval', km: 7 });
assertEqual(recoveryStructure.map(step => step.kind).join(','), 'warmup,main,cooldown', 'Garmin recovery steps ignore prohibited intervals even with a stale interval baseline');
assertEqual(recoveryStructure[1].end.value, 7000, 'Garmin continuous recovery main remains 7 km');
const formalRacePrescription = coachPrescription({ dateStr: "2026-09-20", dow: 0, type: "race", km: 0, raceReplacement: "race", task: "以賽代訓" }, {}, {});
assertEqual(formalRacePrescription.course.type, "race", "formal Garmin steps preserve the race identity");
assertEqual(formalRacePrescription.course.km, 10, "formal race menu owns the Garmin race distance");
assertEqual(formalRacePrescription.course.raceDistanceKm, 10, "formal race menu also owns the weekly-volume distance");

const participantDistanceSandbox = {
  coachReviewData: { raceDirectives: [{ date: '2026-10-18', distance: '11km' }] },
  appData: { profile: {}, plan: [{ days: [{ dateStr: '2026-10-18', type: 'race', raceReplacement: 'race', raceDistanceKm: 42.195, km: 0, status: 'done', actualKm: 11.2 }] }] },
  goalDistanceKm: () => 21.0975,
  todayStr: () => '2026-10-19',
  window: {},
};
vm.createContext(participantDistanceSandbox);
vm.runInContext(['coachRaceDirective', 'confirmedRaceDistanceKm', 'participantRaceDistanceKm', 'raceMaxKm', 'flattenPlanDays', 'applyRegisteredSundayRaceReplacements'].map((name) => extractFunction(trainerJs, name)).join('\n'), participantDistanceSandbox);
const taichungRace = { race_date: '2026-10-18', race_name: '臺中國際馬拉松', distances: ['42.195km', '21km', '11km', '4km'] };
assertEqual(participantDistanceSandbox.participantRaceDistanceKm(taichungRace, '2026-10-18'), 11, 'confirmed 11K registration wins over the public full-marathon category');
assertEqual(participantDistanceSandbox.applyRegisteredSundayRaceReplacements([]), true, 'historical race distance is repaired even without browser registration data');
const repairedRaceDay = participantDistanceSandbox.appData.plan[0].days[0];
assertEqual(repairedRaceDay.raceDistanceKm, 11, 'persisted 42.195K race is corrected to the confirmed 11K');
assertEqual(repairedRaceDay.actualKm, 11.2, 'distance repair preserves Garmin actual distance');
assertEqual(repairedRaceDay.status, 'done', 'distance repair preserves completed status');
assertEqual(participantDistanceSandbox.applyRegisteredSundayRaceReplacements([]), false, 'distance repair is idempotent');
Object.assign(participantDistanceSandbox, {
  todayStr: () => '2026-10-18',
  addDaysToDateStr: (_date, delta) => `2026-10-${18 + delta}`,
  raceDayPackageSteps: (_profile, km) => [{ title: '賽事', km }],
  readableRaceInstruction: (_text, fallback) => fallback,
  scheduled10kNeedsStrengthDeload: () => false,
  postRaceRecoveryDayCount: () => 1,
});
participantDistanceSandbox.applyRegisteredSundayRaceReplacements([taichungRace]);
assertEqual(repairedRaceDay.raceDistanceKm, 11, 'same-day race refresh cannot overwrite 11K with the full-marathon category');
assertEqual(repairedRaceDay.steps[0].km, 11, 'race package uses the confirmed 11K distance');
vm.runInContext(extractFunction(trainerRenderJs, 'weekPlannedKm'), participantDistanceSandbox);
assertEqual(participantDistanceSandbox.weekPlannedKm({ days: [{ type: 'easy', km: 5 }, { type: 'easy', km: 6 }, { type: 'easy', km: 4 }, repairedRaceDay] }), 26, 'W15 formal 5 + 6 + 4 + 11K prescription totals 26K');
assertEqual(formalRacePrescription.course.workoutStructure[0].end.value, 10000, "formal 10K structure replaces informational race-card segments");

const intervalStructure = buildGarminWorkoutStructure("interval", [
  { title: "熱身", dose: "15 分" },
  { title: "主課", dose: "4×400m", detail: "目標配速 4:30/km，每趟之間慢跑 90 秒恢復。" },
  { title: "收操", dose: "10 分" },
], 5.5, "配速 4:30/km · HR 160–170");
assertEqual(intervalStructure[1]?.kind, "repeat", "interval main work is emitted as a Garmin repeat group");
assertEqual(intervalStructure[0]?.end?.type, "time", "warmup remains a time step for in-place preparation");
assertEqual(intervalStructure.at(-1)?.end?.type, "time", "cooldown remains a time step instead of an invented distance");
assertEqual(intervalStructure[1]?.children?.[0]?.end?.value, 400, "interval repeat uses the prescribed fast-segment distance");
assertEqual(intervalStructure[1]?.children?.[1]?.end?.value, 90, "interval repeat uses the prescribed recovery duration");

const tempoStructure = buildGarminWorkoutStructure("tempo", [
  { title: "熱身", dose: "12 分" },
  { title: "主課", dose: "2×2.5 km", detail: "兩段節奏跑，中間慢跑 3 分鐘恢復。" },
  { title: "收操", dose: "8 分" },
], 7, "配速 4:50/km · HR 150–160");
assertEqual(tempoStructure[1]?.children?.[0]?.end?.value, 2500, "tempo cruise repeats use per-block distance, not total workout distance");

const fartlekStructure = buildGarminWorkoutStructure("interval", [
  { title: "熱身", dose: "15 分" },
  { title: "主課", dose: "3–4 組", detail: "每組快跑 3 分 + 慢跑 2 分。" },
  { title: "收操", dose: "10 分" },
], 5, "配速 4:45/km");
assertEqual(fartlekStructure[1]?.children?.[0]?.end?.value, 180, "fartlek fast segments use Garmin time steps");
assertEqual(fartlekStructure[1]?.children?.[1]?.end?.value, 120, "fartlek recovery segments use Garmin time steps");
assertEqual(coachPlanMainInstruction('總 5.5 km（含 ST）：0.8 km 熱身＋E 主課約 3.6 km＋ST 快步 4×20 秒＋0.7 km 收操＋肌力 B。'), 'E 主課約 3.6 km＋ST 快步 4×20 秒。', "coach main-card copy excludes warmup and cooldown distance");
assertEqual(coachPlanMainInstruction('總約 8.0 km：8 分鐘熱身＋6×（2 分 T 體感／2 分 E 慢跑）＋E 補足 4.0 km＋6 分鐘收操；前夜睡眠 <6 小時則改全程 E 8 km。'), '6×（2 分 T 體感／2 分 E 慢跑）＋E 補足 4.0 km；前夜睡眠 <6 小時則改全程 E 8 km。', "coach main-card copy excludes duplicate timed warmup and cooldown");
assertEqual(coachPlanHeadline('總 5.5 km（含 ST）：0.8 km 熱身＋E 主課約 3.6 km＋ST 快步 4×20 秒。'), '輕鬆跑', "coach heading keeps the easy-run title when the prescription uses E main-work notation");
assertEqual(coachPlanTrainingType('跑步總量約 8 km：20 分連續節奏（約 3 km）＋E 跑 5 km（HR≤150）。'), 'tempo', "a tempo test remains tempo when E mileage follows it");
assertEqual(coachPlanHeadline('跑步總量約 8 km：20 分連續節奏（約 3 km）＋E 跑 5 km（HR≤150）。'), '節奏跑', "coach heading labels the quality workout instead of its E completion mileage");
const repairedLegacyCoachStructure = normalizeCoachWorkoutSteps([
  { kind: 'warmup', title: '熱身', end: { type: 'distance', value: 800, label: '0.8 km' } },
  { kind: 'main', title: '主課', end: { type: 'distance', value: 4500, label: '4.5 km' } },
  { kind: 'cooldown', title: '收操', end: { type: 'distance', value: 700, label: '0.7 km' } },
], { type: 'easy', km: 5.5 });
assertEqual(repairedLegacyCoachStructure[0]?.end?.type, 'time', "legacy coach warmup becomes a time step instead of a distance requirement");
assertEqual(repairedLegacyCoachStructure[1]?.end?.value, 5500, "legacy easy-run main distance remains the planned 5.5 km");
assertEqual(repairedLegacyCoachStructure[2]?.end?.type, 'time', "legacy coach cooldown becomes a time step instead of a distance requirement");
assertEqual(coachPrescribedKm({ km: 14 }, { totalKm: 13 }), 13, "confirmed coach totalKm overrides the generator's stale day distance");
assertEqual(coachPrescribedKm({ km: 14 }, {}), 14, "coach distance falls back to the generated day only when no confirmed total exists");
assertEqual(coachPrescribedMainKm({ km: 7 }, { totalKm: 6.5, steps: [{ kind: 'main', end: { type: 'distance', value: 4600 } }, { kind: 'repeat', title: 'ST 快步組', detail: '每趟快步' }] }), 4.6, "stride sessions keep their explicit main-run distance instead of adding strides on top of total mileage");
assertEqual(coachPrescribedMainKm({ km: 8 }, { totalKm: 8, steps: [{ kind: 'repeat', title: 'T 體感組', children: [{ kind: 'interval', end: { type: 'time', value: 120 } }] }, { kind: 'main', end: { type: 'distance', value: 4000 } }] }), 4, "timed quality repeats keep their explicit Z2 completion distance instead of adding the total session distance");
assertEqual(coachPrescribedMainKm({ km: 14 }, { totalKm: 13, steps: [{ kind: 'main', end: { type: 'distance', value: 11500 } }] }), 13, "long-run total remains the main-run target when warmup and cooldown are time-based");
assertEqual(effectiveWeekIsDeload({ isDeload: true }, { phase: "基礎強化", focus: "品質課" }), false, "formal base phase overrides the generator's stale deload flag");
assertEqual(effectiveWeekIsDeload({ isDeload: false }, { phase: "降載", focus: "吸收訓練" }), true, "formal deload phase overrides the generator's non-deload flag");
assertEqual(effectiveWeekIsDeload({ isDeload: true }, null), true, "legacy plans retain their generated deload flag without a formal phase");
assertEqual(coachPhaseHasRaceReplacingQuality({ focus: "11/8、11/15 兩場 10K 賽事取代品質課" }), true, "confirmed 10K race weeks remove an extra quality session");
assertEqual(coachPhaseHasRaceReplacingQuality({ focus: "長跑 16 km @E" }), false, "normal long-run weeks retain their separately planned quality decision");
assertEqual(scheduled10kNeedsStrengthDeload({ scheduled: true, distance: '10km' }), true, "scheduled 10K races deload strength 48 hours before start");
assertEqual(scheduled10kNeedsStrengthDeload({ scheduled: true, distance: '21km' }), false, "half-marathon directives do not use the 10K strength-deload rule");
assertEqual(coachScheduledRaceEntries().length, 1, "only coach-confirmed scheduled races are integrated without registration data");
assertEqual(coachScheduledRaceEntries()[0]?.race_date, '2026-11-08', "scheduled-race integration preserves the confirmed race date");
assertEqual(assessmentCalibrationGate({ date: '2026-09-20' }).allowed, false, "9/20 10K retains evidence for coach review instead of auto-calibrating pace");
assertEqual(raceDayPackageSteps({ goal: 'half', racePaceSec: 384 }, 10, '2026-09-20')[1]?.detail.includes('pace-'), false, "deferred 10K race card never reverse-calculates a pace from the half-marathon target");
assertEqual(raceDayPackageSteps({ goal: 'half', racePaceSec: 364 }, 10, '2026-11-08')[1]?.detail.includes('pace-'), false, "a checkpoint 10K without an evidence-based directive never receives a pace reverse-calculated from the half-marathon goal");
assertEqual(raceDayPackageSteps({ goal: 'half', racePaceSec: 364 }, 10, '2026-11-08')[1]?.detail.includes('RPE 5–6'), true, "a checkpoint 10K without sufficient pace evidence receives a conservative effort prescription");
assertEqual(assessmentCalibrationGate({ date: '2026-11-15' }).allowed, false, "11/15 10K cannot recalibrate the half-marathon before 11/8 evidence exists");
assessmentGateSandbox.appData.assessments.push({ date: '2026-11-08', type: 'race_10k' });
assertEqual(assessmentCalibrationGate({ date: '2026-11-15' }).allowed, true, "11/15 10K may calibrate only after the 11/8 race evidence is retained");
assertThrows(() => assertPublishableCoachReview(JSON.stringify({
  reviewMode: 'final',
  nextWeek: {
    targetKm: '8',
    menu: [{
      day: '二', totalKm: 8,
      steps: [
        { kind: 'main', end: { type: 'time', value: 1200 }, title: '20 分節奏' },
        { kind: 'main', end: { type: 'distance', value: 8000, label: '補至手錶總量 8 km' }, title: 'E 跑補量' },
      ],
    }],
  },
})), "cumulative total cannot be published as a second Garmin distance step");

assertEqual(coachPromotionGate({ qualityPlanned: true, qualityCompleted: true, structuredEvidence: true, rpe: 7, recoveryConfirmed: true }).status, 'pass', "structured quality evidence with controlled RPE and explicit recovery passes the progression gate");
assertEqual(coachPromotionGate({ qualityPlanned: true, qualityCompleted: true, structuredEvidence: false, rpe: 6 }).status, 'conditional', "missing structured Garmin main evidence cannot advance long runs or intervals");
assertEqual(coachPromotionGate({ qualityPlanned: true, qualityCompleted: true, structuredEvidence: true, nextDayPain: true, rpe: 6 }).status, 'blocked', "next-day pain blocks quality progression regardless of pace result");

assertEqual(companionWorkoutType({ type: 'easy', focus: 'recovery', coachPlan: true, task: '節奏跑 20 分鐘後 E 跑補量' }), 'tempo', "coach tempo prescription takes precedence over stale easy/recovery fields for companion selection");
assertEqual(runCompanionRecommendation({ type: 'easy', focus: 'recovery', coachPlan: true, task: '節奏跑 20 分鐘後 E 跑補量' }).title, '節奏跑的陪伴', "tempo companion never falls back to recovery content");
assertEqual(runCompanionRecommendation({ type: 'easy', focus: 'recovery' }).title, '恢復跑的陪伴', "genuine recovery run retains low-stimulation companion content");
const cadenceWeighting = coachCadenceAssessment([
  { qualityEligible: true, qualityCadence: 150, qualityKm: 1 },
  { qualityEligible: true, qualityCadence: 170, qualityKm: 8 },
  { qualityEligible: true, qualityCadence: 170, qualityKm: 8 },
  { qualityEligible: true, qualityCadence: 170, qualityKm: 8 },
]);
assertEqual(cadenceWeighting.displayed, 169, "cadence caution uses distance-weighted effective main work instead of letting a short session dominate");

// A late Garmin sync must update weekly totals without rewriting the saved coaching decision.
const savedFeedback = '我已讀到你的備註。對照你的實跑紀錄：本週實跑 25.3 km／4 次；前一週 36.9 km／4 次（-11.6 km）；同心率配速 6:43 → 6:57/km。正式課表維持原處方。';
const historicalMileageSandbox = {
  appData: { checkins: [{ weekNum: 11, date: '2026-09-20', coachFeedbackResponse: savedFeedback }] },
  currentWeek: 11,
  trainingCompletionSummary: () => ({ completedDays: [], allActivity: [6.50, 6.36, 7.01, 5.41, 9.77].map((actualKm) => ({ actualKm })) }),
  weekPlannedKm: () => 27,
  historicalTrainingFeedback: () => '週回顧',
  coachInsightIcon: () => '',
  splitCoachInsightItems: (items) => items,
  renderCoachInsightHighlights: (text) => text,
  reviewEscape: (text) => text,
};
vm.createContext(historicalMileageSandbox);
vm.runInContext([
  extractFunction(trainerRenderJs, 'historicalWeekCheckin'),
  extractFunction(trainerRenderJs, 'renderHistoricalCourseDecisionPanel'),
].join('\n'), historicalMileageSandbox);
const mileageHistoryHtml = historicalMileageSandbox.renderHistoricalCourseDecisionPanel({ weekNum: 11, days: [] });
assertEqual(mileageHistoryHtml.includes('當週實跑 35 km'), true, 'historical mileage includes the late-synced race with the same rounding as the progress bar');
assertEqual(mileageHistoryHtml.includes('當週實跑 35.0 km／5 次'), true, 'feedback card uses the same current activity total and count as weekly progress');
assertEqual(/25\.3|11\.6|6:43/.test(mileageHistoryHtml), false, 'stale embedded mileage, delta and pace comparison are not presented as current evidence');
assertEqual(mileageHistoryHtml.includes('正式課表維持原處方'), true, 'historical coaching decision is preserved');
assertEqual(mileageHistoryHtml.includes('紀錄日期 2026-09-20'), true, 'saved coaching response exposes its recorded date');
assertEqual(historicalMileageSandbox.appData.checkins[0].coachFeedbackResponse, savedFeedback, 'rendering preserves the original coaching response');
delete historicalMileageSandbox.appData.checkins[0].date;
assertEqual(historicalMileageSandbox.renderHistoricalCourseDecisionPanel({ weekNum: 11, days: [] }).includes('紀錄日期'), false, 'legacy feedback without a date does not invent a timestamp');
historicalMileageSandbox.trainingCompletionSummary = () => ({ completedDays: [], allActivity: [] });
assertEqual(historicalMileageSandbox.renderHistoricalCourseDecisionPanel({ weekNum: 11, days: [] }).includes('最新實跑紀錄'), false, 'missing activity data does not fabricate a current total');

const raceVolumeSandbox = { coachReviewData: { nextWeek: { weekStart: '2026-09-14', targetKm: 27, menu: [{}] } } };
vm.createContext(raceVolumeSandbox);
vm.runInContext(['weekPlannedKm', 'coachReviewForWeek', 'coachWeekMatches', 'effectiveWeekVolumeTarget'].map((name) => extractFunction(trainerRenderJs, name)).join('\n'), raceVolumeSandbox);
const raceWeek = { weekNum: 11, targetKm: 27, days: [
  { dateStr: '2026-09-14', type: 'easy', km: 6 },
  { dateStr: '2026-09-15', type: 'easy', km: 6 },
  { dateStr: '2026-09-17', type: 'easy', km: 5 },
  { dateStr: '2026-09-19', type: 'rest', km: 0 },
  { dateStr: '2026-09-20', type: 'race', raceReplacement: 'race', km: 0, raceDistanceKm: 10, status: 'done' },
] };
assertEqual(raceVolumeSandbox.weekPlannedKm(raceWeek), 27, 'race-week formal volume includes the separately stored race distance');
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(raceWeek).numericKm, 27, 'W11 target matches the active coach review');
raceVolumeSandbox.coachReviewData = { nextWeek: { weekStart: '2026-09-21', targetKm: 36, menu: [{}] } };
const reloadedRaceWeek = JSON.parse(JSON.stringify(raceWeek));
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(reloadedRaceWeek).numericKm, 27, 'W11 remains 27 km after review rolls to W12 and the stored plan reloads');
raceVolumeSandbox.coachReviewData = null;
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(reloadedRaceWeek).numericKm, 27, 'race-week volume does not depend on a decrypted coach review');
reloadedRaceWeek.days.at(-1).km = 10;
assertEqual(raceVolumeSandbox.weekPlannedKm(reloadedRaceWeek), 27, 'materialized race distance is counted once');
delete reloadedRaceWeek.days.at(-1).raceDistanceKm;
assertEqual(raceVolumeSandbox.weekPlannedKm(reloadedRaceWeek), 27, 'legacy race courses retain their stored km');
reloadedRaceWeek.days.at(-1).isMakeup = true;
assertEqual(raceVolumeSandbox.weekPlannedKm(reloadedRaceWeek), 17, 'makeup sessions remain excluded from original weekly prescription');

// Weekly totals must use the same resolved days as the cards, including recovery overrides.
const recoveryWeek = { weekNum: 12, targetKm: 36, days: [
  { dateStr: '2026-09-21', type: 'rest', km: 0, raceReplacement: 'post-race' },
  { dateStr: '2026-09-22', type: 'easy', km: 5, raceReplacement: 'post-race' },
  { dateStr: '2026-09-24', type: 'easy', km: 6, resolvedKm: 8 },
  { dateStr: '2026-09-26', type: 'long', km: 12, resolvedKm: 16 },
] };
raceVolumeSandbox.coachReviewData = { nextWeek: { weekStart: '2026-09-21', targetKm: 36, menu: [{}] } };
raceVolumeSandbox.buildContext = () => ({ plan: [recoveryWeek] });
raceVolumeSandbox.resolveCourse = (day) => ({ course: day.resolvedKm ? { ...day, km: day.resolvedKm } : day });
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(recoveryWeek).numericKm, 29, 'W12 resolved 5 + 8 + 16 km overrides the obsolete 36 km review target');
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(JSON.parse(JSON.stringify(recoveryWeek))).display, '29 km', 'W12 reload keeps the resolved weekly target');
// Exercise the real course resolver and coach adapter: post-race days must keep their overrides.
Object.assign(raceVolumeSandbox, racePrescriptionSandbox, {
  safetyGuard: () => null,
  paceResolver: () => ({}),
  courseRationale: () => '',
  courseResolutionSource: () => 'baseline',
  coachStructureConfidence: () => 'coach',
  coachDaysForWeek: () => [
    { scheduledDow: 1, totalKm: 6, plan: '輕鬆跑 6 km' },
    { scheduledDow: 2, totalKm: 6, plan: '輕鬆跑 6 km' },
    { scheduledDow: 4, totalKm: 8, plan: '輕鬆跑 8 km' },
    { scheduledDow: 6, totalKm: 16, plan: '長跑 16 km' },
  ],
});
recoveryWeek.days.forEach((day, index) => { day.dow = [1, 2, 4, 6][index]; });
vm.runInContext([
  ...['coachPrescribedKm', 'coachPrescribedMainKm', 'coachEntryTrainingType', 'hasDatedCoachRecovery', 'coachPrescription', 'resolveCourse'].map((name) => extractFunction(trainerCoachEngineJs, name)),
].join('\n'), raceVolumeSandbox);
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(recoveryWeek).numericKm, 29, 'real course resolver preserves post-race rest and 5 km while applying 8 km and 16 km coach prescriptions');
// Reproduce the browser's stale generic recovery overrides against a dated W15 menu.
const w15RecoveryWeek = { weekNum: 15, days: [
  { dateStr: '2026-10-12', dow: 1, type: 'rest', km: 0, raceReplacement: 'post-race', postRaceOf: '2026-10-11', status: 'planned' },
  { dateStr: '2026-10-13', dow: 2, type: 'easy', km: 5, raceReplacement: 'post-race', postRaceOf: '2026-10-11', status: 'done', actualKm: 6.1 },
  { dateStr: '2026-10-14', dow: 3, type: 'rest', km: 0 },
  { dateStr: '2026-10-15', dow: 4, type: 'easy', km: 4, status: 'done' },
  { dateStr: '2026-10-16', dow: 5, type: 'rest', km: 0 },
  { dateStr: '2026-10-17', dow: 6, type: 'rest', km: 0 },
  { dateStr: '2026-10-18', dow: 0, type: 'race', raceReplacement: 'race', raceDistanceKm: 11, km: 0, status: 'done' },
] };
const w15Menu = [
  { date: '2026-10-12', day: '一', scheduledDow: 1, totalKm: 5, plan: '恢復 E 跑 5 km' },
  { date: '2026-10-13', day: '二', scheduledDow: 2, totalKm: 6, plan: '輕鬆跑 6 km' },
  { date: '2026-10-15', day: '四', scheduledDow: 4, totalKm: 4, plan: '輕鬆跑 4 km' },
  { date: '2026-10-18', day: '日', scheduledDow: 0, totalKm: 11, plan: '11K 路跑', steps: [{ kind: 'main', end: { type: 'distance', value: 11000 } }] },
];
raceVolumeSandbox.coachReviewData = { nextWeek: { weekStart: '2026-10-12', menu: w15Menu, restDates: ['2026-10-14', '2026-10-16', '2026-10-17'] } };
raceVolumeSandbox.appData = { profile: {}, plan: [w15RecoveryWeek] };
raceVolumeSandbox.buildContext = () => ({ plan: [w15RecoveryWeek] });
raceVolumeSandbox.saveData = () => {};
vm.runInContext(['coachReviewForWeek', 'coachDaysForWeek', 'coachMenuForCurrentSchedule', 'materializeCoachReviewWeek'].map(name => extractFunction(trainerRenderJs, name)).join('\n'), raceVolumeSandbox);
assertEqual(raceVolumeSandbox.weekPlannedKm(w15RecoveryWeek), 20, 'stale generic recovery reproduces the reported 20K browser total');
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(w15RecoveryWeek).numericKm, 26, 'real W15 resolver applies dated recovery prescriptions: 5 + 6 + 4 + 11');
raceVolumeSandbox.materializeCoachReviewWeek();
assertEqual(raceVolumeSandbox.weekPlannedKm(w15RecoveryWeek), 26, 'materialized W15 daily cards and header agree at 26K');
assertEqual(w15RecoveryWeek.days.filter(day => day.type !== 'rest').length, 4, 'formal W15 has four running sessions');
assertEqual(w15RecoveryWeek.days[1].actualKm, 6.1, 'W15 prescription repair preserves actual mileage');
assertEqual(w15RecoveryWeek.days[1].status, 'done', 'W15 prescription repair preserves completion');
const restoredW15 = JSON.parse(JSON.stringify(w15RecoveryWeek));
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(restoredW15).numericKm, 26, 'reloaded W15 retains the 26K target');
const undatedRecoveryEntry = { ...w15Menu[1], date: undefined };
raceVolumeSandbox.coachReviewData.nextWeek.menu[1] = undatedRecoveryEntry;
assertEqual(raceVolumeSandbox.coachPrescription({ ...w15RecoveryWeek.days[1], raceReplacement: 'post-race', postRaceOf: '2026-10-11' }, {}, w15RecoveryWeek), null, 'undated general menus cannot override post-race protection');
raceVolumeSandbox.coachReviewData.nextWeek.menu[1] = { ...w15Menu[1], date: '2026-10-13', plan: '間歇跑 6 km' };
assertEqual(raceVolumeSandbox.coachPrescription({ ...w15RecoveryWeek.days[1], raceReplacement: 'post-race', postRaceOf: '2026-10-11' }, {}, w15RecoveryWeek), null, 'dated hard workouts cannot override post-race protection');
raceVolumeSandbox.coachReviewData.nextWeek.menu[1] = { ...undatedRecoveryEntry, date: '2026-10-13', plan: '輕鬆跑 6 km' };
raceVolumeSandbox.resolveCourse = (day) => ({ course: { ...day, type: 'rest', km: 0 } });
assertEqual(raceVolumeSandbox.effectiveWeekVolumeTarget(recoveryWeek).numericKm, 0, 'a fully rested week never falls back to an obsolete positive target');

const selectedWeekSandbox = {
  resolveCourse: day => ({ course: day }),
  currentWeek: 12,
  trainingDataHealth: () => ({ currentWeekCompleted: Array(5), currentWeekDays: Array(5), syncAge: 0 }),
  trainingAutopilotDecision: () => ({ title: '正式課程已完成' }),
  effectiveWeekVolumeTarget: () => ({ numericKm: 29, display: '29 km', source: '正式課表' }),
  trainingCompletionSummary: (weeks) => {
    assertEqual(weeks[0].weekNum, 12, 'completion calculation receives the selected week only');
    return { completedSessions: 0, elapsedSessions: 0, adherence: 0 };
  },
  buildStatusReminders: () => ({}),
};
vm.createContext(selectedWeekSandbox);
vm.runInContext(extractFunction(trainerCoachEngineJs, 'planStatus'), selectedWeekSandbox);
const selectedStatus = selectedWeekSandbox.planStatus({ todayWeek: 11, today: '2026-09-20', plan: [...Array(11), recoveryWeek], completion: { allActivity: [{ date: '2026-09-20', actualKm: 9.77 }], totalKm: 379.2 } });
assertEqual(selectedStatus.weekDoneKm, 0, 'W12 does not inherit W11 race mileage');
assertEqual(selectedStatus.currentWeekCompleted, 0, 'W12 does not inherit W11 completed sessions');
assertEqual(selectedStatus.currentWeekDays, 3, 'W12 planned session count matches its three running cards');
assertEqual(selectedStatus.adherence, null, 'future W12 shows not started instead of 100 percent adherence');
assertEqual(selectedStatus.decision.title, '課程尚未開始', 'future W12 does not claim the W11 race is completed');
assertEqual(selectedStatus.totalKm, 379.2, 'lifetime mileage remains independent of the selected week');

const confirmedWeekSandbox = {
  appData: { profile: { dayState: [0, 1, 1, 0, 1, 0, 2] } },
  coachReviewData: {
    nextWeek: { weekStart: '2026-09-28', menu: [
      { day: '一', scheduledDow: 1, totalKm: 5 },
      { day: '二', scheduledDow: 2, totalKm: 6 },
      { day: '四', scheduledDow: 4, totalKm: 3 },
      { day: '日', scheduledDow: 0, totalKm: 10 },
    ] },
    confirmedWeeks: [{ weekStart: '2026-09-21', menu: [{ day: '六', totalKm: 16, plan: '長跑16 km' }] }],
  },
};

let mobileViewport = true, pinned = false, anchorTop = 20;
const toolbarCallbacks = {};
const toolbarProbe = {
  offsetHeight: 100,
  querySelector: () => null,
  style: { setProperty() {} },
  classList: { contains: () => pinned, add: () => {pinned = true;}, remove: () => {pinned = false;} },
};
const toolbarAnchor = { style: {height: ''}, getBoundingClientRect: () => ({top: anchorTop}) };
const toolbarSandbox = vm.createContext({ planToolbarPinController: null, AbortController,
  document: {querySelector: selector => selector === '.plan-toolbar' ? toolbarProbe : selector === '.plan-toolbar-anchor' ? toolbarAnchor : {getBoundingClientRect: () => ({bottom: 64})}},
  window: {matchMedia: () => ({matches: mobileViewport}), addEventListener: (type, fn) => {toolbarCallbacks[type] = fn;}} });
vm.runInContext(extractFunction(trainerRenderJs, 'setupPlanToolbarPinning'), toolbarSandbox);
toolbarSandbox.setupPlanToolbarPinning();
toolbarCallbacks.scroll();
assertEqual(pinned, false, 'mobile scrolling leaves the toolbar in normal flow');
assertEqual(toolbarAnchor.style.height, '', 'mobile scrolling does not create a shifting spacer');
mobileViewport = false;
toolbarCallbacks.scroll();
assertEqual(pinned, true, 'desktop scrolling retains pinned toolbar behavior');
mobileViewport = true;
toolbarCallbacks.resize();
assertEqual(pinned, false, 'resizing to mobile clears a previously pinned toolbar');
assertEqual(toolbarAnchor.style.height, '', 'resizing to mobile clears the desktop spacer');
vm.createContext(confirmedWeekSandbox);
vm.runInContext(['coachReviewForWeek', 'coachWeekMatches', 'coachMenuForCurrentSchedule', 'coachDaysForWeek', 'materializeCoachReviewWeek'].map(name => extractFunction(trainerRenderJs, name)).join('\n'), confirmedWeekSandbox);
const preservedW12 = { days: [{ dateStr: '2026-09-21', dow: 1, task: '原課表', km: 5 }] };
const confirmedW13 = { days: [{ dateStr: '2026-09-28', dow: 1, status: 'planned' }] };
assertEqual(confirmedWeekSandbox.coachWeekMatches(preservedW12), true, 'W12 remains a confirmed week after the review advances to W13');
assertEqual(confirmedWeekSandbox.coachReviewForWeek(preservedW12).menu[0].totalKm, 16, 'archived W12 retains its original long-run prescription');
confirmedWeekSandbox.appData.profile.dayState = [2, 1, 1, 0, 1, 0, 0];
assertEqual(confirmedWeekSandbox.coachDaysForWeek(preservedW12)[0].scheduledDow, 6, 'changing future training preferences cannot move the archived W12 Saturday long run');
assertEqual(confirmedWeekSandbox.coachWeekMatches(confirmedW13), true, 'W13 receives its own confirmed menu');
assertEqual(confirmedWeekSandbox.coachWeekMatches({ days: [{ dateStr: '2026-10-05' }] }), false, 'an unconfirmed future week cannot borrow an archived menu');
const fixedRaceMenu = confirmedWeekSandbox.coachDaysForWeek(confirmedW13);
assertEqual(fixedRaceMenu.at(-1).scheduledDow, 0, 'a confirmed Sunday race is never remapped to the Saturday training slot');
assertEqual(fixedRaceMenu.some(entry => entry.scheduledDow === 6), false, 'the confirmed race-week menu leaves Saturday without a running prescription');
confirmedWeekSandbox.appData.plan = [preservedW12, confirmedW13];
confirmedWeekSandbox.buildContext = () => ({});
confirmedWeekSandbox.coachPrescription = day => ({ course: { ...day, km: 5, coachPlan: true } });
confirmedWeekSandbox.resolveCourse = day => ({ course: { ...day, km: 5, coachPlan: true }, source: 'coach-prescription' });
confirmedWeekSandbox.saveData = () => {};
const originalW12 = JSON.stringify(preservedW12);
confirmedWeekSandbox.materializeCoachReviewWeek();
assertEqual(JSON.stringify(preservedW12), originalW12, 'materializing W13 never mutates the archived W12 plan');
assertEqual(confirmedW13.days[0].coachPlan.reviewWeekStart, '2026-09-28', 'materialized W13 is locked to its own review date');

// Background weather/registration refreshes must preserve the unlock form and
// its event handlers, as well as loading/error states owned by loadCoachReview.
const coachHost = { innerHTML: 'unlock form with event handlers' };
const coachRefreshSandbox = vm.createContext({
  appData: { plan: [] },
  coachReviewData: null,
  coachReviewLoadState: 'locked',
  document: { getElementById: id => id === 'coach-review-content' ? coachHost : null },
  renderCoachReviewPanel: () => 'unlocked coaching panel',
});
vm.runInContext(extractFunction(trainerRenderJs, 'refreshCoachReviewPanels'), coachRefreshSandbox);
for (const state of ['locked', 'loading', 'unavailable']) {
  coachRefreshSandbox.coachReviewLoadState = state;
  coachRefreshSandbox.refreshCoachReviewPanels();
  assertEqual(coachHost.innerHTML, 'unlock form with event handlers', `background refresh preserves coach ${state} state`);
}
coachRefreshSandbox.coachReviewData = {};
coachRefreshSandbox.coachReviewLoadState = 'unavailable';
coachRefreshSandbox.refreshCoachReviewPanels();
assertEqual(coachHost.innerHTML, 'unlock form with event handlers', 'background refresh preserves a rendering error even after decryption succeeds');
coachRefreshSandbox.coachReviewLoadState = 'ready';
coachRefreshSandbox.refreshCoachReviewPanels();
assertEqual(coachHost.innerHTML, 'unlocked coaching panel', 'background refresh updates a ready unlocked coach panel');

// Run the full plan renderer: race integration may call it during decryption.
// A decoded review must be reused instead of starting another unlock cycle.
let planRenderReviewLoads = 0;
const planRenderSandbox = vm.createContext({
  appData: { profile: {}, plan: [{ weekNum: 1, days: [] }] },
  coachReviewData: { updatedAt: '2026-10-04' },
  document: { getElementById: () => ({ innerHTML: '' }) },
  window: { location: { hostname: 'example.invalid' }, loadCoachReview: () => { planRenderReviewLoads++; } },
  todayWeekNum: () => 1,
  ...Object.fromEntries(['renderHeroPanel', 'renderWeekWorkspace', 'renderCoachReviewPanel', 'renderCheckinSection', 'renderProgressHub', 'setupPlanToolbarPinning', 'loadGarminActivitySyncStatus'].map(name => [name, () => ''])),
});
vm.runInContext(extractFunction(trainerRenderJs, 'renderPlanView'), planRenderSandbox);
planRenderSandbox.renderPlanView();
planRenderSandbox.renderPlanView();
assertEqual(planRenderReviewLoads, 0, 'repeated plan redraws reuse a decoded review without restarting automatic unlock');
planRenderSandbox.coachReviewData = null;
planRenderSandbox.renderPlanView();
assertEqual(planRenderReviewLoads, 1, 'a plan without decoded review still starts the coach loader');

let arrivalsFetched = 0;
let arrivalRenders = 0;
let arrivalKeyRemoved = false;
let syncNow = 300_000;
let nextReviewCipher = 'fixture-old';
const arrivalSandbox = vm.createContext({
  Date: { now: () => syncNow }, REFRESH_INTERVAL_MS: 300_000,
  DATA_URL: '/synthetic-review', PASSPHRASE_STORAGE_KEY: 'review-key',
  coachReviewData: { analyticsUpdatedAt: '2026-11-16', analyticsRuns: [] },
  coachReviewLoadState: 'ready', coachReviewRefreshFailed: false,
  unlockedPassphrase: 'synthetic', appliedCiphertext: 'fixture-old', loadRequest: 0, nextRefreshAt: 300_000,
  document: { visibilityState: 'hidden' }, window: { crypto: { subtle: {} } },
  localStorage: { getItem: () => 'synthetic', removeItem: () => { arrivalKeyRemoved = true; } },
  fetch: async () => {
    arrivalsFetched++;
    return { ok: Boolean(nextReviewCipher), json: async () => ({ ct: nextReviewCipher, salt: 'fixture', iv: 'fixture' }) };
  },
  decrypt: async (payload) => {
    if (payload.ct === 'fixture-corrupt') throw Error('synthetic decryption error');
    return { analyticsUpdatedAt: '2026-11-17', analyticsRuns: [{ date: '2026-11-17', km: 6.5 }] };
  },
  renderUnlocked(data, ciphertext) {
    arrivalSandbox.coachReviewData = data;
    arrivalSandbox.appliedCiphertext = ciphertext;
    arrivalSandbox.coachReviewRefreshFailed = false;
    arrivalRenders++;
  },
  refreshWeekOverviewCard() {}, reviewEscape: String,
  renderLoading() { throw Error('background refresh must keep the existing review visible'); },
});
const coachLoaderSource = trainerJs.slice(trainerJs.indexOf("const PASSPHRASE_STORAGE_KEY = 'coach-review:passphrase';"));
vm.runInContext(`async ${extractFunction(coachLoaderSource, 'init')}\n${extractFunction(coachLoaderSource, 'refreshWhenVisible')}\n${extractFunction(trainerRenderJs, 'renderCourseSyncNotice')}`, arrivalSandbox);
await arrivalSandbox.refreshWhenVisible();
assertEqual(arrivalsFetched, 0, 'hidden page does not poll the encrypted review');
arrivalSandbox.document.visibilityState = 'visible';
await arrivalSandbox.refreshWhenVisible();
assertEqual(arrivalRenders, 0, 'an unchanged encrypted review does not re-render or rerun coach adaptation');
nextReviewCipher = 'fixture-arrived';
await arrivalSandbox.refreshWhenVisible();
assertEqual(arrivalsFetched, 1, 'background refresh respects the interval');
syncNow += 300_000;
await arrivalSandbox.refreshWhenVisible();
assertEqual(arrivalSandbox.coachReviewData.analyticsRuns[0]?.km, 6.5, 'a new Garmin activity arrives while the page is open');
syncNow += 300_000;
nextReviewCipher = 'fixture-corrupt';
await arrivalSandbox.refreshWhenVisible();
assertEqual(arrivalSandbox.coachReviewData.analyticsRuns[0]?.km, 6.5, 'an invalid new review does not remove the previous run');
assertEqual(arrivalKeyRemoved, false, 'a background decryption error does not discard a known working passphrase');
assertEqual(arrivalSandbox.renderCourseSyncNotice('2026-11-18').includes('暫時無法更新'), true, 'an update error has its own course status');
syncNow += 300_000;
nextReviewCipher = null;
await arrivalSandbox.refreshWhenVisible();
assertEqual(arrivalSandbox.coachReviewRefreshFailed, true, 'failed network refresh stays visible while keeping the previous run');
syncNow += 300_000;
nextReviewCipher = 'fixture-arrived';
await arrivalSandbox.refreshWhenVisible();
assertEqual(arrivalSandbox.coachReviewRefreshFailed, false, 'successful retry clears the status automatically');
assertEqual(arrivalSandbox.renderCourseSyncNotice('2026-11-18').includes('等待 Garmin 紀錄'), true, 'an uncovered activity date is waiting, not recorded as zero');
arrivalSandbox.coachReviewLoadState = 'locked';
assertEqual(arrivalSandbox.renderCourseSyncNotice('2026-11-18').includes('解鎖週報'), true, 'locked review points to the actual unlock action');

const projectionSandbox = vm.createContext({
  appData: { profile: { goal: 'half', racePaceSec: 477 }, plan: [] },
  GOAL_NAME: { half: '半馬 21K' },
  goalDistanceKm: () => 21.0975,
  todayStr: () => '2026-11-17',
  daysUntilTargetDate: () => null,
  coachReviewData: { raceDirectives: [{date:'2026-11-15', name:'受控賽', distance:'10km', scheduled:true}] },
  hrZones: () => ({ easyMax: 150 }),
  coachRunRecords: () => [],
  reviewEscape: (value) => String(value),
  secToTime: (seconds) => String(seconds),
  secToPace: (seconds) => String(seconds),
});
vm.runInContext([extractFunction(trainerPlanJs, 'raceEvidenceProjection'), extractFunction(trainerPlanJs, 'runningEvidence'), extractFunction(trainerPlanJs, 'personalHalfEstimate'), extractFunction(trainerPlanJs, 'fitnessProjection'), extractFunction(trainerPlanJs, 'halfMarathonCoachDirection'), extractFunction(trainerPlanJs, 'renderFitnessProjectionCard')].join('\n'), projectionSandbox);
const projectionCard = projectionSandbox.renderFitnessProjectionCard();
assertEqual(projectionCard.includes('預估完賽'), false, 'unverified training pace must not be presented as a fitness prediction');
assertEqual(projectionCard.includes('資料不足'), true, 'missing race evidence displays no numeric prediction');
const raceFixture = {date:'2026-11-15', km:10, durationMin:65, paceSeconds:240};
projectionSandbox.coachRunRecords = () => [raceFixture];
const evidenceProjection = projectionSandbox.fitnessProjection();
assertEqual(evidenceProjection.predictedFinishSec, 8605, '10 km in 65 minutes converts using full activity time');
assertEqual(projectionSandbox.renderFitnessProjectionCard().includes('受控賽的努力程度'), true, 'controlled event conversion explains its limitation');
projectionSandbox.coachRunRecords = () => [raceFixture, {...raceFixture}];
assertEqual(Boolean(projectionSandbox.fitnessProjection().predictedFinishSec), false, 'ambiguous same-day activities do not produce a race conversion');
projectionSandbox.coachRunRecords = () => [{...raceFixture, date:'2026-11-18'}];
assertEqual(Boolean(projectionSandbox.fitnessProjection().predictedFinishSec), false, 'unmatched or future activities do not produce a race conversion');
assertEqual(projectionSandbox.raceEvidenceProjection({goal:'half'}, [], [raceFixture], projectionSandbox.coachReviewData.raceDirectives, '2027-03-01'), null, 'stale race evidence does not produce a race conversion');
assertEqual(projectionSandbox.raceEvidenceProjection({goal:'half'}, [], [{...raceFixture, km:5}], projectionSandbox.coachReviewData.raceDirectives, '2026-11-17'), null, 'a partial race distance does not produce a race conversion');
const history = projectionSandbox.runningEvidence([raceFixture, {date:'2026-01-11',km:20}, {date:'2026-11-18',km:99}], '2026-11-17');
assertEqual(history.recentKm, 10, 'recent mileage excludes old and future runs');
assertEqual(history.historicalLongest.km, 20, 'long-term evidence includes past distance and excludes future runs');
const twoRaceProjection = projectionSandbox.raceEvidenceProjection({goal:'half'}, [], [raceFixture, {date:'2026-10-18',km:11,durationMin:74}], [{date:'2026-11-15',scheduled:true},{date:'2026-10-18',scheduled:true}], '2026-11-17');
assertEqual(twoRaceProjection.sources.length, 2, 'multiple eligible race results are shown');
assertEqual(twoRaceProjection.predictedFinishSec, 8730, 'two race equivalents use their median');
const personalizedRuns = [
  {date:'2025-11-16',km:21,durationMin:150},
  ...['2025-10-20','2025-10-27','2025-11-03'].map(date => ({date,km:6,durationMin:42.9,hr:142})),
  ...['2026-11-03','2026-11-10','2026-11-16'].map(date => ({date,km:6,durationMin:43.68,hr:139})),
];
const personalEstimate = projectionSandbox.personalHalfEstimate({goal:'half'}, personalizedRuns, '2026-11-17');
assertEqual(personalEstimate.references.length, 1, 'personal forecast uses the long-distance anchor with prior easy runs');
assertEqual(personalEstimate.current.count, 3, 'personal forecast uses the current training cycle');
const outlook = { personal: personalEstimate, paceChange: -10, history: { recentCount: 3, recentLongest: { km: 17 } } };
assertEqual(projectionSandbox.halfMarathonCoachDirection({}, outlook).status, '近期輕鬆跑配速變慢', 'a slower recent trend takes priority over long-run distance');
projectionSandbox.daysUntilTargetDate = () => 10;
assertEqual(projectionSandbox.halfMarathonCoachDirection({}, outlook).status, '賽前重點是留住體力', 'race preparation takes priority close to the target date');
assertEqual(projectionSandbox.personalHalfEstimate({goal:'half'}, personalizedRuns.slice(0, 4), '2026-11-17'), null, 'missing recent comparable runs does not invent a prediction');
assertEqual(projectionSandbox.personalHalfEstimate({goal:'half'}, personalizedRuns, '2026-12-20'), null, 'stale current training cannot produce a current personal estimate');
const duplicateInputs = [...personalizedRuns, personalizedRuns[4]];
assertEqual(projectionSandbox.personalHalfEstimate({goal:'half'}, duplicateInputs, '2026-11-17').current.count, 3, 'duplicate activities do not inflate training samples');

// 免賽日例行維持：純函式單元測試（瀏覽器整合測試在 ui-layout-check 的 assertRoutinePlan）。
function extractConst(source, name) {
  const marker = `const ${name} =`;
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`const ${name} not found in source`);
  let depth = 0;
  for (let i = start + marker.length; i < source.length; i++) {
    const ch = source[i];
    if ("{[(".includes(ch)) depth++;
    else if ("}])".includes(ch)) depth--;
    else if (ch === ";" && depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`unterminated const ${name}`);
}

const routineSandbox = { todayStr: () => "2026-12-21" };
vm.createContext(routineSandbox);
vm.runInContext([
  extractConst(trainerJs, "GOAL_DIST"),
  extractConst(trainerJs, "GOAL_RULES"),
  extractFunction(trainerJs, "goalDistanceKm"),
  extractFunction(trainerJs, "goalRules"),
  extractFunction(trainerJs, "timeToSec"),
  extractFunction(trainerJs, "targetTimeToSec"),
  extractFunction(trainerJs, "isValidClockInput"),
  extractFunction(trainerJs, "applyPlanModeToProfile"),
  extractFunction(trainerJs, "routineReferencePaceSec"),
  extractFunction(trainerJs, "raceFieldsForForm"),
  extractFunction(trainerJs, "trainingProfileValidationErrors"),
  extractFunction(trainerPlanJs, "mondayOfWeek"),
  extractConst(trainerPlanJs, "PLAN_MODE_ROUTINE"),
  extractConst(trainerPlanJs, "ROUTINE_CYCLE_WEEKS"),
  extractConst(trainerPlanJs, "ROUTINE_LOOKAHEAD_WEEKS"),
  extractConst(trainerPlanJs, "ROUTINE_MAX_WEEKS"),
  extractConst(trainerPlanJs, "ROUTINE_CYCLE_FACTORS"),
  extractConst(trainerPlanJs, "ROUTINE_MAX_WEEKLY_GROWTH"),
  extractFunction(trainerPlanJs, "isRoutinePlanMode"),
  extractFunction(trainerPlanJs, "routineCycleWeek"),
  extractFunction(trainerPlanJs, "safeRoutineCycleWeek"),
  extractFunction(trainerPlanJs, "routinePreviousWeekKm"),
  extractFunction(trainerPlanJs, "routineWeekTargetKm"),
  extractFunction(trainerPlanJs, "routineWeekCount"),
  "this.exports = { applyPlanModeToProfile, routineReferencePaceSec, raceFieldsForForm, trainingProfileValidationErrors, isRoutinePlanMode, routineCycleWeek, safeRoutineCycleWeek, routinePreviousWeekKm, routineWeekTargetKm, routineWeekCount };",
].join("\n\n"), routineSandbox);
const routine = routineSandbox.exports;
const routineBase = { goal: "half", dayState: [2, 1, 0, 1, 0, 1, 0], weeklyKm: 30, easyPace: "7:00", injuries: ["none"] };

// (a) 表單驗證放行
assertEqual(routine.trainingProfileValidationErrors({ ...routineBase, planMode: "routine", targetDate: "", targetTime: "" }).length, 0, "routine mode passes validation without race date or target time");
assertEqual(routine.trainingProfileValidationErrors({ ...routineBase, planMode: "routine", routineWeeklyKm: 250 }).length, 1, "routine target weekly km above 200 is rejected");
assertEqual(routine.trainingProfileValidationErrors({ ...routineBase, targetDate: "", targetTime: "" }).length >= 2, true, "legacy profile without planMode still requires race date and time");
assertEqual(routine.trainingProfileValidationErrors({ ...routineBase, targetDate: "2027-03-14", targetTime: "2:05:00" }).length, 0, "legacy race profile still validates as before");

// (b) 滾動 4 週計算
assertEqual([1, 2, 3, 4, 5, 8, 9, 13].map(routine.routineCycleWeek).join(","), "1,2,3,4,1,4,1,1", "routine cycle week rolls 1-4 forever");
assertEqual([0, -3, NaN, undefined, "x"].map(routine.routineCycleWeek).join(","), "1,1,1,1,1", "invalid week numbers fall back to cycle week 1");
const steadyProfile = { ...routineBase, weeklyKm: 40, routineWeeklyKm: 40 };
let previous = null;
const kms = [];
for (let week = 1; week <= 16; week++) {
  const km = routine.routineWeekTargetKm(steadyProfile, routine.routineCycleWeek(week), previous);
  kms.push(km);
  previous = km;
}
assertEqual(kms.every((km) => Number.isFinite(km) && km > 0), true, "routine weekly targets never produce NaN or zero");
assertEqual(kms.every((km, i) => i === 0 || routine.routineCycleWeek(i + 1) === 4 || km <= kms[i - 1] * 1.1 + 0.05), true, "routine build weeks never grow more than 10%");
const deloads = kms.filter((_, i) => routine.routineCycleWeek(i + 1) === 4).map((km, i) => km / kms[(i + 1) * 4 - 2]);
assertEqual(deloads.every((ratio) => ratio >= 0.75 && ratio <= 0.8), true, "routine week 4 drops to 75-80% of week 3");
assertEqual(routine.routineWeekTargetKm({ ...routineBase, weeklyKm: 0, routineWeeklyKm: 0 }, 3, null), 8, "a new runner without mileage uses the safe 8 km floor");
assertEqual(routine.routineWeekTargetKm({ ...routineBase, weeklyKm: 20, routineWeeklyKm: 40 }, 3, undefined), 20, "first routine week never jumps above current mileage");
assertEqual(routine.routineWeekTargetKm({ ...routineBase, routineWeeklyKm: 40 }, 2, 12), 13.2, "routine week after a low coach week is capped at +10%");
assertEqual(routine.routineWeekTargetKm({ ...routineBase, weeklyKm: "abc", routineWeeklyKm: null }, 2, NaN), 4, "garbage previous mileage restarts conservatively with a finite target");
assertEqual(routine.routineWeekCount("2026-12-21T08:00:00", "2026-12-21"), 4, "a new routine plan covers this week plus three weeks");
assertEqual(routine.routineWeekCount("2026-12-01T08:00:00", "2027-01-05"), 9, "routine week count rolls across the year boundary");
assertEqual(routine.routineWeekCount("not-a-date", "2026-12-21"), 4, "invalid generatedAt falls back to one 4-week cycle");

// (d)(e) 舊設定相容與模式切換保留
assertEqual(routine.isRoutinePlanMode({ goal: "half", targetDate: "2027-03-14" }), false, "legacy profile without planMode is treated as race mode");
assertEqual(routine.isRoutinePlanMode(null), false, "missing profile is not routine mode");
const toRoutine = routine.applyPlanModeToProfile({ ...routineBase, targetDate: "2027-03-14", targetTime: "2:05:00", raceDistanceKm: null }, { planMode: "routine", routineWeeklyKm: "28" });
assertEqual(`${toRoutine.planMode}|${toRoutine.targetDate}|${toRoutine.targetTime}|${toRoutine.raceDraft?.targetDate}|${toRoutine.raceDraft?.targetTime}|${toRoutine.routineWeeklyKm}`, "routine|||2027-03-14|2:05:00|28", "switching to routine keeps race date and time in raceDraft");
const formFields = routine.raceFieldsForForm(toRoutine);
assertEqual(`${formFields.targetDate}|${formFields.targetTime}`, "2027-03-14|2:05:00", "routine setup form restores the saved race fields");
const backToRace = routine.applyPlanModeToProfile({ ...toRoutine, targetDate: formFields.targetDate, targetTime: formFields.targetTime }, { planMode: "race", routineWeeklyKm: "28" });
assertEqual(`${backToRace.planMode}|${backToRace.targetDate}|${backToRace.targetTime}|${backToRace.routineWeeklyKm}`, "race|2027-03-14|2:05:00|28", "switching back to race restores the race goal and keeps routine target");
const routineNoGoal = routine.applyPlanModeToProfile({ ...routineBase, goal: null, targetDate: "", targetTime: "" }, { planMode: "routine" });
assertEqual(`${routineNoGoal.goal}|${routineNoGoal.raceDraft === undefined}|${routineNoGoal.routineWeeklyKm}`, "half|true|0", "routine without goal or race draft uses safe defaults");
assertEqual(routine.routineReferencePaceSec(420), 357, "routine reference pace derives from easy pace");
assertEqual(routine.routineReferencePaceSec(0), 0, "missing easy pace gives no reference pace instead of NaN");

// (c) 建置腳本：過期菜單在免賽日時銜接例行課表，有賽事時維持原行為。
const builderSandbox = {};
vm.createContext(builderSandbox);
vm.runInContext([
  ...["ROUTINE_CONTINUATION_NOTE", "ISO_DATE"].map((name) => extractConst(trainingReviewBuilder, name)),
  ...["weekStart", "isoDateOffset", "sumKm", "average", "median", "paceSeconds", "longestKm", "shortRange", "menuPaceDriftNote", "hasUpcomingRace", "reviewUsesRoutinePlan", "refreshReviewFromGarmin"].map((name) => extractFunction(trainingReviewBuilder, name)),
  "this.exports = { refreshReviewFromGarmin, hasUpcomingRace, reviewUsesRoutinePlan };",
].join("\n\n"), builderSandbox);
const builder = builderSandbox.exports;
const autopilotFixture = { label: "維持", headline: "近期穩定。" };
const expiredReview = { nextWeek: { weekStart: "2026-12-21", label: "復跑週", targetKm: "12", menu: [{ day: "一", plan: "復跑 4 km", totalKm: 4 }], coachNote: "復跑" } };
const currentWeekReview = builder.refreshReviewFromGarmin(expiredReview, [], "2026-12-23", autopilotFixture, "", {});
assertEqual(`${currentWeekReview.nextWeek.weekStart}|${currentWeekReview.nextWeek.menu.length}|${currentWeekReview.nextWeek.routine === undefined}`, "2026-12-21|1|true", "the current coach week menu is kept and takes priority");
const expiredRoutine = builder.refreshReviewFromGarmin(expiredReview, [], "2026-12-29", autopilotFixture, "", { raceDirectives: [{ date: "2026-12-13", scheduled: true }] });
assertEqual(`${expiredRoutine.nextWeek.weekStart}|${expiredRoutine.nextWeek.menu.length}|${expiredRoutine.nextWeek.targetKm}|${expiredRoutine.nextWeek.routine?.mode}|${expiredRoutine.planMode}`, "2027-01-04|0|依滾動 4 週例行課表|rolling-4-week|routine", "an expired menu without upcoming races continues into the rolling routine across the year boundary");
assertEqual(expiredRoutine.nextWeek.coachNote.includes("滾動 4 週例行課表") && expiredRoutine.nextWeek.coachNote.includes("近期穩定"), true, "the routine continuation note is never blank");
const expiredRace = builder.refreshReviewFromGarmin(expiredReview, [], "2026-12-29", autopilotFixture, "", { raceDirectives: [{ date: "2027-03-14", scheduled: true }] });
assertEqual(`${expiredRace.nextWeek.targetKm}|${expiredRace.nextWeek.coachNote}|${expiredRace.nextWeek.routine === undefined}|${expiredRace.planMode === undefined}`, "依正式課表安排|近期穩定。|true|true", "an expired menu with an upcoming race keeps the original behaviour");
const explicitRace = builder.refreshReviewFromGarmin({ ...expiredReview, planMode: "race" }, [], "2026-12-29", autopilotFixture);
assertEqual(explicitRace.nextWeek.targetKm, "依正式課表安排", "explicit planMode race never switches to routine output");
const goalRace = builder.refreshReviewFromGarmin({ ...expiredReview, goal: { date: "2027-04-01" } }, [], "2026-12-29", autopilotFixture);
assertEqual(goalRace.nextWeek.routine === undefined, true, "a future goal date in the review counts as an upcoming race");
assertEqual(builder.reviewUsesRoutinePlan({ planMode: "routine", raceDirectives: [{ date: "2027-03-14" }] }, "2026-12-29"), false, "P2-1 an upcoming race is never overridden by a stale routine planMode");
assertEqual(builder.reviewUsesRoutinePlan({ planMode: "routine" }, "2026-12-29"), true, "explicit routine mode applies when no race is upcoming");
assertEqual(["", "not-a-date", undefined, "2026-13-45"].map((asOf) => builder.reviewUsesRoutinePlan({}, asOf)).join(","), "false,false,false,false", "P2-1 an invalid asOf date never produces routine output");
const staleRoutine = builder.refreshReviewFromGarmin({ ...expiredReview, planMode: "routine" }, [], "2026-12-29", autopilotFixture, "", { raceDirectives: [{ date: "2027-03-14", scheduled: true }] });
assertEqual(`${staleRoutine.planMode === undefined}|${staleRoutine.nextWeek.targetKm}|${staleRoutine.nextWeek.routine === undefined}`, "true|依正式課表安排|true", "P2-1 a stale routine planMode is dropped while a future race exists");
const invalidUpdatedAt = builder.refreshReviewFromGarmin(expiredReview, [], "garbage", autopilotFixture, "", {});
assertEqual(/^\d{4}-\d{2}-\d{2}$/.test(invalidUpdatedAt.updatedAt) && /^\d{4}-\d{2}-\d{2}$/.test(invalidUpdatedAt.nextWeek.weekStart), true, "P2-1 an invalid updatedAt falls back to a valid date instead of Invalid Date");

// P1-2：全休 0 km 週與低量復跑都以安全上限優先。
const p12Profile = { ...routineBase, weeklyKm: 30, routineWeeklyKm: 30 };
assertEqual(routine.routineWeekTargetKm(p12Profile, 3, 0) <= 15, true, "P1-2 a week after a full rest week restarts at no more than half the target");
assertEqual(routine.routineWeekTargetKm(p12Profile, 1, null) <= 30 && routine.routineWeekTargetKm(p12Profile, 1, null) > 15, true, "P1-2 a true first week still starts from current mileage");
assertEqual(routine.routineWeekTargetKm(p12Profile, 2, 2), 2.2, "P1-2 a 2 km comeback week grows at most 10% (2 -> 2.2, not 4)");
assertEqual(routine.routineWeekTargetKm(p12Profile, 3, 2.1) <= 2.31, true, "P1-2 low comeback growth is rounded down, never above +10%");
assertEqual(routine.routineWeekTargetKm(p12Profile, 4, 2), 1.6, "P1-2 a deload after a low week stays at 80% of it");
let chainKm = 0;
let chainOk = true;
for (let week = 2; week <= 12; week++) {
  const next = routine.routineWeekTargetKm(p12Profile, routine.routineCycleWeek(week), chainKm);
  if (chainKm > 0 && next > chainKm * 1.1 + 1e-9) chainOk = false;
  if (!Number.isFinite(next) || next <= 0) chainOk = false;
  chainKm = next;
}
assertEqual(chainOk, true, "P1-2 a full-rest restart chain never exceeds +10% and never yields NaN");
assertEqual(`${routine.routinePreviousWeekKm(null)}|${routine.routinePreviousWeekKm({ targetKm: 0 })}|${routine.routinePreviousWeekKm({ days: [{ type: "easy", km: 3 }, { type: "rest", km: 9 }] })}`, "null|0|3", "P1-2 previous-week km distinguishes no week, a full rest week and day-summed weeks");

// P1-4：週次只接受整數 1–4，其餘回退到週次推算值。
assertEqual(['<img src=x onerror=alert(1)>', 0, 5, 2.5, -1, null].map((value) => routine.safeRoutineCycleWeek({ routineCycleWeek: value, weekNum: 6 })).join(","), "2,2,2,2,2,2", "P1-4 invalid stored cycle weeks fall back to the computed 1-4 value");
assertEqual(routine.safeRoutineCycleWeek({ routineCycleWeek: 3, weekNum: 6 }), 3, "P1-4 a valid stored cycle week is kept");

// P3：負數或非數字的目標週跑量明確拒絕，不靜默歸零。
const negativeRoutine = routine.applyPlanModeToProfile({ ...routineBase }, { planMode: "routine", routineWeeklyKm: "-5" });
assertEqual(negativeRoutine.routineWeeklyKm, -5, "P3 a negative routine weekly km is kept for validation instead of zeroed");
assertEqual(routine.trainingProfileValidationErrors(negativeRoutine).some((error) => error.includes("不可為負數")), true, "P3 a negative routine weekly km is rejected with an explicit message");
const textRoutine = routine.applyPlanModeToProfile({ ...routineBase }, { planMode: "routine", routineWeeklyKm: "abc" });
assertEqual(routine.trainingProfileValidationErrors(textRoutine).length, 1, "P3 a non-numeric routine weekly km is rejected");
const blankRoutine = routine.applyPlanModeToProfile({ ...routineBase }, { planMode: "routine", routineWeeklyKm: "" });
assertEqual(`${blankRoutine.routineWeeklyKm}|${routine.trainingProfileValidationErrors(blankRoutine).length}`, "0|0", "P3 a blank routine weekly km means use current mileage");
const negativeHiddenInRace = routine.applyPlanModeToProfile({ ...routineBase, targetDate: "2027-03-14", targetTime: "2:05:00" }, { planMode: "race", routineWeeklyKm: "-5" });
assertEqual(`${negativeHiddenInRace.routineWeeklyKm}|${routine.trainingProfileValidationErrors(negativeHiddenInRace).length}`, "0|0", "P3 the hidden routine field never blocks race mode");
assertEqual(builder.hasUpcomingRace({ raceDirectives: [{ date: "bad" }, null] }, "2026-12-29"), false, "malformed race directives are ignored");

// 第 2 輪：低量週每日里程合計 <= 週上限（2 km→2.2、減量 1.6、全休後 15），單堂下限不可撐破上限。
const capSandbox = {
  todayStr: () => "2026-12-21",
  // 節奏課模擬舊版 2 段四捨五入：Garmin 步驟比當日距離多 100 m；輕鬆跑精確等於當日距離。
  buildDayCard: (dow, dateStr, type, km, profile, isDeload, isTaper, hasInjury, today, weekNum, phaseName, focus, label) => ({ dow, dateStr, type, km, focus, label, workoutStructure: type === "tempo"
    ? [{ kind: "repeat", repetitions: 2, end: { type: "reps", value: 2 }, children: [{ kind: "interval", end: { type: "distance", value: Math.round(km * 500) + 50 } }, { kind: "recovery", end: { type: "time", value: 180 } }] }]
    : [{ kind: "main", end: { type: "distance", value: Math.round(km * 1000) } }] }),
  buildRestDayCard: (dow, dateStr) => ({ dow, dateStr, type: "rest", km: 0 }),
};
vm.createContext(capSandbox);
vm.runInContext([
  extractConst(trainerPlanJs, "ROUTINE_MIN_SESSION_KM"),
  extractFunction(trainerPlanJs, "routineRunDaysKm"),
  extractFunction(trainerPlanJs, "garminStepMeters"),
  extractFunction(trainerPlanJs, "routineGarminMeters"),
  extractFunction(trainerPlanJs, "routineWeekWithinCap"),
  extractFunction(trainerPlanJs, "enforceRoutineGarminCap"),
  extractFunction(trainerPlanJs, "allocateRoutineWeekVolume"),
  extractFunction(trainerPlanJs, "capRoutineWeekVolume"),
  "this.exports = { capRoutineWeekVolume, routineRunDaysKm, routineGarminMeters, routineWeekWithinCap };",
].join("\n\n"), capSandbox);
const capTools = capSandbox.exports;
// 半馬每週 4 跑，套用單堂下限後的實排（審查實測：2.2→3.1、1.6→2.3、15→19.5）。
const fourRunWeek = (kms) => {
  const dows = [1, 2, 3, 4, 5, 6, 0];
  let run = 0;
  return dows.map((dow, index) => {
    const isRun = [0, 1, 3, 5].includes(index);
    const km = isRun ? kms[run++] : 0;
    return { dow, dateStr: `2026-12-${String(21 + index).padStart(2, "0")}`, type: isRun ? (index === 5 ? "long" : index === 3 ? "tempo" : "easy") : "rest", km, focus: "aerobic", label: "" };
  });
};
const capCases = [
  { name: "2 km comeback -> 2.2", cap: 2.2, kms: [0.8, 0.8, 0.8, 0.7] },
  { name: "deload 1.6", cap: 1.6, kms: [0.6, 0.6, 0.6, 0.5] },
  { name: "after full rest -> 15", cap: 15, kms: [5, 5, 5, 4.5] },
];
capCases.forEach(({ name, cap, kms }) => {
  const before = fourRunWeek(kms);
  assertEqual(capTools.routineRunDaysKm(before) > cap, true, `round 2 fixture ${name} reproduces the over-cap daily total`);
  const capped = capTools.capRoutineWeekVolume(before, cap, {}, { weekNum: 2 });
  const runDays = capped.filter((day) => day.type !== "rest");
  const garminKm = runDays.reduce((sum, day) => sum + day.workoutStructure.reduce((acc, step) => acc + (step.end?.type === "distance" ? step.end.value : 0), 0) / 1000, 0);
  assertEqual(capTools.routineRunDaysKm(capped) <= cap + 1e-9 && capTools.routineRunDaysKm(capped) > 0, true, `round 2 ${name}: daily km total stays within the weekly cap`);
  assertEqual(garminKm <= cap + 1e-9, true, `round 2 ${name}: Garmin step distances stay within the weekly cap`);
  assertEqual(runDays.every((day) => Number.isFinite(day.km) && day.km > 0) && capped.length === 7, true, `round 2 ${name}: every kept run has a finite positive distance and the week keeps 7 days`);
});
const tinyWeek = capTools.capRoutineWeekVolume(fourRunWeek([0.6, 0.6, 0.6, 0.5]), 1.6, {}, { weekNum: 4 });
assertEqual(tinyWeek.filter((day) => day.type !== "rest").length, 1, "round 2 a 1.6 km week keeps a single run instead of four tiny ones");
assertEqual(tinyWeek.filter((day) => day.type !== "rest").every((day) => day.type === "easy" && day.label === "低量復跑"), true, "round 2 low-volume kept runs become easy aerobic runs");
const restartWeek = capTools.capRoutineWeekVolume(fourRunWeek([5, 5, 5, 4.5]), 15, {}, { weekNum: 2 });
assertEqual(restartWeek.filter((day) => day.type !== "rest").length, 4, "round 2 a 15 km restart week keeps all four runs, scaled down");
const untouched = fourRunWeek([3, 3, 3, 3]);
assertEqual(capTools.capRoutineWeekVolume(untouched, 30, {}, {}) === untouched, true, "round 2 a week already within the cap is returned unchanged");

// 第 3 輪：每日合計已剛好等於週上限，但節奏分段的 Garmin 步驟多出 100 m，仍要收斂到上限內。
const garminOverWeek = [
  { dow: 1, dateStr: "2026-12-21", type: "easy", km: 20, focus: "aerobic", label: "", workoutStructure: [{ kind: "main", end: { type: "distance", value: 20000 } }] },
  { dow: 2, dateStr: "2026-12-22", type: "tempo", km: 9.5, focus: "cruise", label: "巡航節奏主課", workoutStructure: [{ kind: "repeat", repetitions: 2, end: { type: "reps", value: 2 }, children: [{ kind: "interval", end: { type: "distance", value: 4800 } }, { kind: "recovery", end: { type: "time", value: 180 } }] }] },
  { dow: 6, dateStr: "2026-12-26", type: "long", km: 33.5, focus: "", label: "", workoutStructure: [{ kind: "main", end: { type: "distance", value: 33500 } }] },
];
assertEqual(`${capTools.routineRunDaysKm(garminOverWeek)}|${capTools.routineGarminMeters(garminOverWeek)}`, "63|63100", "round 3 fixture reproduces 63.0 km daily total with 63.1 km Garmin steps");
const garminCapped = capTools.capRoutineWeekVolume(garminOverWeek, 63, {}, { weekNum: 7 });
assertEqual(capTools.routineGarminMeters(garminCapped) <= 63000 && capTools.routineRunDaysKm(garminCapped) <= 63, true, "round 3 Garmin step meters are enforced within the 63.0 km weekly cap");
assertEqual(capTools.routineRunDaysKm(garminCapped) >= 62.9, true, "round 3 Garmin enforcement trims only what is needed");

const markerReview = { nextWeek: { weekStart: "2026-12-21", menu: [{ day: "一", plan: "復跑 4 km", totalKm: 4 }], routine: { mode: "rolling-4-week", since: "2026-12-14" } }, planMode: "routine" };
const manualKeepsNoMarker = builder.refreshReviewFromGarmin(markerReview, [], "2026-12-23", autopilotFixture, "", {});
assertEqual(manualKeepsNoMarker.nextWeek.routine === undefined, true, "round 2 a current manual menu clears a stale nextWeek.routine marker");
const raceClearsMarker = builder.refreshReviewFromGarmin(markerReview, [], "2026-12-29", autopilotFixture, "", { raceDirectives: [{ date: "2027-03-14" }] });
assertEqual(`${raceClearsMarker.nextWeek.routine === undefined}|${raceClearsMarker.planMode === undefined}`, "true|true", "round 2 an upcoming race clears stale routine markers");
const clearSandbox = {};
vm.createContext(clearSandbox);
vm.runInContext([
  extractConst(trainingReviewBuilder, "ISO_DATE"),
  extractFunction(trainingReviewBuilder, "hasUpcomingRace"),
  extractFunction(trainingReviewBuilder, "clearStaleRoutineMarkers"),
  "this.exports = { clearStaleRoutineMarkers };",
].join("\n\n"), clearSandbox);
const backfilled = clearSandbox.exports.clearStaleRoutineMarkers({ updatedAt: "2026-12-29", planMode: "routine", raceDirectives: [{ date: "2027-03-14" }], nextWeek: { routine: { mode: "rolling-4-week" } } });
assertEqual(`${backfilled.planMode === undefined}|${backfilled.nextWeek.routine === undefined}`, "true|true", "round 2 a coach-goal routine backfill never survives an upcoming race");
const keptRoutine = clearSandbox.exports.clearStaleRoutineMarkers({ updatedAt: "2026-12-29", planMode: "routine", raceDirectives: [{ date: "2026-12-13" }], nextWeek: { routine: { mode: "rolling-4-week" } } });
assertEqual(`${keptRoutine.planMode}|${keptRoutine.nextWeek.routine?.mode}`, "routine|rolling-4-week", "round 2 routine markers stay when no race is upcoming");
assertEqual(/coachGoal\.planMode === "routine" && !hasUpcomingRace\(review, reviewAsOf\)/.test(trainingReviewBuilder), true, "round 2 coach goal planMode=routine is only backfilled without an upcoming race");

checks.forEach((check) => {
  console.log(`${check.ok ? "OK" : "FAIL"} ${check.message}`);
});

const failed = checks.filter((check) => !check.ok);
if (failed.length) {
  process.exitCode = 1;
}
