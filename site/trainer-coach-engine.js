// trainer-coach-engine.js
// 統一教練模型：單一 context / status / resolver。Classic script，全域，
// 載於 trainer.js 前；函式於 call time 才用到 trainer.js 的常數與函式（安全，
// init 在全部載入後才跑）。
// 設計：docs/superpowers/specs/2026-07-19-unified-coach-model-design.md
// 計畫：docs/superpowers/plans/2026-07-19-unified-coach-model.md

// ============================================================
// buildContext：一次組好全部輸入，下游共用（不再各卡各自重抓）
// ============================================================
const COACH_SIGNAL_POLICY = Object.freeze({
  cadence: Object.freeze({
    minPassingSpm: 165,
    sampleRuns: 8,
    minEvidenceRuns: 4,
    minLapKm: 0.5,
    minLapCadence: 150,
    maxRunningPaceSec: 570
  })
});

function coachCadenceAssessment(runs = (typeof coachRunRecords === 'function' ? coachRunRecords() : [])) {
  const policy = COACH_SIGNAL_POLICY.cadence;
  const evidenceFor = (run) => {
    if (run.qualityEligible && Number(run.qualityCadence) > 0) {
      return { ...run, cadence: Number(run.qualityCadence), cadenceWeightKm: Math.max(Number(run.qualityKm) || 0, policy.minLapKm), cadenceSource: 'garmin-workout-steps' };
    }
    const runningLaps = (run.laps || []).filter((lap) => {
      const cadence = Number(lap?.avg_cadence) || 0;
      const pace = typeof paceToSeconds === 'function' ? paceToSeconds(lap?.pace_per_km) : null;
      return Number(lap?.distance_km) >= policy.minLapKm && cadence >= policy.minLapCadence && pace > 0 && pace <= policy.maxRunningPaceSec;
    });
    const totalMinutes = runningLaps.reduce((sum, lap) => sum + (Number(lap.duration_min) || 0), 0);
    if (!runningLaps.length || totalMinutes <= 0) return null;
    const cadence = runningLaps.reduce((sum, lap) => sum + (Number(lap.avg_cadence) || 0) * (Number(lap.duration_min) || 0), 0) / totalMinutes;
    return { ...run, cadence, cadenceWeightKm: runningLaps.reduce((sum, lap) => sum + Number(lap.distance_km || 0), 0), cadenceSource: 'garmin-running-laps' };
  };
  const evidenceRuns = runs.slice(-policy.sampleRuns).map(evidenceFor).filter(Boolean);
  const totalWeight = evidenceRuns.reduce((sum, run) => sum + Math.max(Number(run.cadenceWeightKm) || 0, policy.minLapKm), 0);
  const average = totalWeight > 0
    ? evidenceRuns.reduce((sum, run) => sum + Number(run.cadence) * Math.max(Number(run.cadenceWeightKm) || 0, policy.minLapKm), 0) / totalWeight
    : 0;
  const displayed = Math.round(average);
  return {
    policy,
    evidenceRuns,
    average,
    displayed,
    sufficient: evidenceRuns.length >= policy.minEvidenceRuns,
    passed: evidenceRuns.length >= policy.minEvidenceRuns && displayed >= policy.minPassingSpm
  };
}

function buildContext() {
  const plan = appData.plan || [];
  const summary = trainingCompletionSummary(plan);
  return {
    today: todayStr(),
    todayWeek: (typeof todayWeekNum === 'function' ? todayWeekNum() : currentWeek),
    profile: appData.profile || null,
    plan,
    coachReview: (typeof coachReviewData !== 'undefined' ? coachReviewData : null),
    checkins: appData.checkins || [],
    weather: (typeof trainerWeather !== 'undefined' ? trainerWeather : null),
    safetyHold: appData.safetyHold || null,
    lastDailyAdvisory: appData.lastDailyAdvisory || null,
    garminRuns: (typeof garminActivityRecords === 'function' ? garminActivityRecords() : []),
    activityByDate: summary.activityByDate,
    planDayByDate: summary.planDayByDate,
    completion: summary,
  };
}

// ============================================================
// buildStatusReminders：資料衛生提醒（原 renderTrainingStatusCard 的組裝邏輯，
// 抽成純資料，供 planStatus 與 renderTrainingStatusCard 共用）
// ============================================================
function buildStatusReminders(health = trainingDataHealth(appData.plan || [])) {
  const { summary, issues, syncAge, missedWithoutReason, missingReasonDate, uncreditedRestRuns, currentWeekDays, currentWeekCompleted } = health;
  const pendingAssignmentReviews = (typeof pendingGarminAssignmentReviews === 'function' ? pendingGarminAssignmentReviews() : []);
  const list = [];
  if (pendingAssignmentReviews.length) list.push(`有 ${pendingAssignmentReviews.length} 趟 Garmin 跑步是依補跑規則低信心對應；請確認一次，避免把實跑歸到錯的課。`);
  if (uncreditedRestRuns) list.push(`有 ${uncreditedRestRuns} 次 Garmin 跑步還沒對應課表。目前會算進本週跑量，但不會算成完成或補跑；如果它其實是補跑，請回原本跳過的課表按「重新安排」。`);
  if (missedWithoutReason) list.push(`${missedWithoutReason} 個跳過課表還沒填原因；補上後，之後回顧調整才看得懂當時為什麼休息。`);
  if (summary.partialDays.length) list.push(`${summary.partialDays.length} 堂跑步距離還沒達到你設定的完成比例，目前先標成部分完成。`);
  if (syncAge !== null && syncAge > 2) list.push(`Garmin 已 ${syncAge} 天沒有新資料，先確認手錶或同步是否正常。`);
  const stateTitle = list.length ? `有 ${list.length} 件訓練事項待確認` : currentWeekDays.length ? '本週進度已更新' : '本週剛開始';
  const stateCopy = list.length
    ? list.join(' ')
    : currentWeekDays.length
      ? `本週目前完成 ${currentWeekCompleted.length}/${currentWeekDays.length} 堂。`
      : `本週還沒有到期的跑課，先照今天的正式課表即可。${syncAge === null ? '' : syncAge === 0 ? ' Garmin 今日已同步。' : ` Garmin ${syncAge} 天前同步。`}`;
  const hasInAppFix = missedWithoutReason || uncreditedRestRuns || summary.partialDays.length;
  const action = pendingAssignmentReviews[0]?.activityId
    ? `<button class="btn btn-secondary" onclick="openActivityAssignment('${pendingAssignmentReviews[0].activityId}')">確認 Garmin 對應</button>`
    : missedWithoutReason && missingReasonDate
    ? `<button class="btn btn-secondary" onclick="editSkipReason('${missingReasonDate}')">補填跳過原因</button>`
    : hasInAppFix
      ? '<button class="btn btn-secondary" onclick="showWeekPlanFromStatus()">查看本週課表</button>'
      : '';
  return { list, issues, stateTitle, stateCopy, action };
}

// ============================================================
// planStatus：單一狀態源。完成度／週量／autopilot 決策／預測 → 驅動所有卡。
// ============================================================
function planStatus(ctx = buildContext()) {
  const plan = ctx.plan.map((week) => week ? { ...week, days: (week.days || []).map((day) => resolveCourse(day, ctx, week).course) } : week);
  const health = trainingDataHealth(plan);
  const decision = currentWeek === ctx.todayWeek ? trainingAutopilotDecision(plan)
    : { title: currentWeek > ctx.todayWeek ? '課程尚未開始' : '課程回顧', next: currentWeek > ctx.todayWeek ? '依本週每日正式課程執行，週跑量已納入恢復與安全調整。' : '查看本週留下的正式課程與完成紀錄。' };
  const projection = (typeof fitnessProjection === 'function' ? fitnessProjection(ctx.profile) : null);
  // 週目標、完成堂數與執行率都屬於目前選取週；累積實跑仍涵蓋整個週期。
  const currWeekPlan = plan[currentWeek - 1] || plan[ctx.todayWeek - 1];
  const selectedCompletion = trainingCompletionSummary(currWeekPlan ? [currWeekPlan] : [], ctx.today);
  const effectiveTarget = effectiveWeekVolumeTarget(currWeekPlan, ctx);
  const weekDates = new Set((currWeekPlan?.days || []).map((d) => d.dateStr));
  const currWeekDone = ctx.completion.allActivity
    .filter((e) => weekDates.has(e.date))
    .reduce((s, e) => s + (e.actualKm || 0), 0);
  const weekTargetKm = effectiveTarget.numericKm || 0;
  const scheduledSessions = (currWeekPlan?.days || []).filter(day => day.type !== 'rest' && !day.isMakeup).length;
  const weekActivities = ctx.completion.allActivity.filter(entry => weekDates.has(entry.date));
  return {
    health,
    decision,
    projection,
    completion: selectedCompletion,
    currentWeekCompleted: selectedCompletion.completedSessions,
    currentWeekDays: scheduledSessions,
    adherence: selectedCompletion.elapsedSessions ? selectedCompletion.adherence : null,
    totalKm: ctx.completion.totalKm,
    syncAge: health.syncAge,
    weekTargetKm,
    weekTargetDisplay: effectiveTarget.display,
    weekTargetSource: effectiveTarget.source,
    weekDoneKm: currWeekDone,
    weekProgressPct: scheduledSessions > 0 ? Math.min(100, Math.round(selectedCompletion.completedSessions / scheduledSessions * 100)) : 0,
    weekTotalMinutes: weekActivities.length && weekActivities.every(entry => Number(entry.actualTimeMins) > 0)
      ? weekActivities.reduce((sum, entry) => sum + Number(entry.actualTimeMins), 0) : null,
    reminders: buildStatusReminders(health),
  };
}

// ============================================================
// resolveCourse：render-time 的單一課程決策器。
//
// 課表本體仍是 baseline；adapter 只傳回覆蓋結果，不寫 appData、不碰 DOM。
// 持久的課表調整（校準／週評估／當日安全調整）則統一由
// runCoachAdaptation() 觸發，避免誤把 mutation 放進每張卡的 render path。
// ============================================================
function safetyGuard(day, ctx) {
  const safetyHold = ctx.safetyHold?.active ? ctx.safetyHold : null;
  if (safetyHold && day.dateStr >= ctx.today && ['tempo', 'interval', 'long'].includes(day.type)) {
    return {
      type: 'replace',
      course: {
        ...day,
        type: 'easy',
        focus: 'recovery',
        task: '恢復跑或休息（傷痛保護模式）',
        detail: '暫停品質課與長跑；若仍有疼痛、步態異常或不適，改為完全休息。',
        pace: '非常輕鬆／可完整對話；不適即停止',
        coachSafetyOverride: true
      },
      rationale: '安全保護：傷痛保護模式暫停品質課與長跑。',
      source: 'safety-hold'
    };
  }
  if (day.safetyOverride) {
    return {
      type: 'replace',
      course: { ...day, coachSafetyOverride: true },
      rationale: day.recoveryProtection || '安全保護：本週評估已將品質課改為恢復跑。',
      source: 'safety-override'
    };
  }
  // 正式教練處方不是安全豁免：高溫、近期疲勞或相鄰高強度的當日訊號只覆蓋
  // 今天尚未完成的高強度課，且不回寫整週課表，明天會重新以最新資料判讀。
  const isTodayHardSession = day.dateStr === ctx.today && ['tempo', 'interval', 'long'].includes(day.type)
    && day.status !== 'done' && !day.raceReplacement && !day.isMakeup;
  const dailyTriggers = isTodayHardSession && typeof dailyAdvisoryTriggers === 'function'
    ? dailyAdvisoryTriggers(day, ctx)
    : [];
  if (dailyTriggers.length) {
    const easyKm = Math.max(3, Math.round((Number(day.km) || 5) * (day.type === 'long' ? 0.6 : 0.7) * 10) / 10);
    return {
      type: 'replace',
      course: {
        ...day,
        type: 'easy',
        focus: 'recovery',
        km: easyKm,
        task: `輕鬆跑 ${easyKm} km｜出發前調整：${dailyTriggers.join('、')}`,
        pace: '很輕鬆、可完整對話；狀況不佳就再縮短或改休息',
        hrTarget: '',
        steps: [],
        advisoryAdjusted: true
      },
      rationale: `出發前調整：${dailyTriggers.join('、')}；今天已降階為恢復安排。`,
      source: 'daily-safety-guard'
    };
  }
  return null;
}

function coachPrescribedKm(day, entry) {
  const prescribedKm = Number(entry?.totalKm);
  return Number.isFinite(prescribedKm) && prescribedKm > 0 ? prescribedKm : (Number(day?.km) || 0);
}

function coachPrescribedMainKm(day, entry) {
  const steps = Array.isArray(entry?.steps) ? entry.steps : [];
  const main = steps.find((step) => step?.kind === 'main' && step?.end?.type === 'distance');
  const hasRepeatedWork = steps.some((step) => step?.kind === 'repeat');
  const explicitMainKm = Number(main?.end?.value) / 1000;
  // 重複快段的距離或時間都屬於整堂總量的一部分；若另有明確 E 主課，
  // 不能再把 totalKm 當成那一段的結束距離，否則 Garmin 會在重複組之外
  // 多加一整段總里程。
  return hasRepeatedWork && Number.isFinite(explicitMainKm) && explicitMainKm > 0
    ? explicitMainKm
    : coachPrescribedKm(day, entry);
}

function coachEntryTrainingType(entry) {
  const steps = Array.isArray(entry?.steps) ? entry.steps : [];
  const main = steps.find((step) => step.kind === 'main');
  if (main && !steps.some((step) => step.kind === 'repeat')) {
    if (/長跑|耐力跑/.test(String(main.title || ''))) return 'long';
    if (/恢復|輕鬆|E\s*跑/.test(String(main.title || ''))) return 'easy';
  }
  return coachPlanTrainingType(entry?.plan);
}

function hasDatedCoachRecovery(day, week) {
  if (day.raceReplacement !== 'post-race' || !day.postRaceOf || day.postRaceOf >= day.dateStr
    || day.safetyOverride || day.recoveryProtection || day.isMakeup) return false;
  const review = coachReviewForWeek(week);
  if (!review || (review.restDates || []).includes(day.dateStr)) return false;
  const entry = (review.menu || []).find((item) => item.date === day.dateStr);
  return Boolean(entry && Number(entry.totalKm) > 0 && coachEntryTrainingType(entry) === 'easy');
}

function coachPrescription(day, ctx, week) {
  const restDates = coachReviewForWeek(week)?.restDates || [];
  if (restDates.includes(day.dateStr) && day.type !== 'race' && day.raceReplacement !== 'race') {
    return {
      type: 'replace',
      course: { ...day, type: 'rest', km: 0, coachMainKm: 0, task: '教練確認：休息／輕鬆活動度，不補跑。', pace: '', hrTarget: '', steps: [], workoutStructure: null, coachPlan: true },
      rationale: '教練處方：保留已確認的休息日。',
      source: 'coach-prescription'
    };
  }
  const coachDays = coachDaysForWeek(week);
  const entry = coachDays.find((item) => item.scheduledDow === day.dow);
  if (!entry) return null;
  // 通用賽後規則可能早於正式週報套入。具明確日期的恢復／輕鬆跑處方
  // 可以取代那份通用底稿；未定日菜單、硬課與其他賽事保護仍不可覆蓋。
  const datedRecovery = hasDatedCoachRecovery(day, week) && entry.date === day.dateStr;
  if (day.raceReplacement && day.raceReplacement !== 'race' && !datedRecovery) return null;
  // 已確認的教練菜單擁有距離真相；不能讓週期產生器殘留的 day.km
  // 覆蓋它，否則同一張卡會同時出現 13 與 14 km。
  const scheduledKm = coachPrescribedKm(day, entry);
  const mainKm = coachPrescribedMainKm(day, entry);
  const prescribedDay = scheduledKm > 0 ? { ...day, km: scheduledKm, coachMainKm: mainKm } : { ...day };
  if (datedRecovery) {
    delete prescribedDay.raceReplacement;
    delete prescribedDay.raceReplacementBase;
    delete prescribedDay.postRaceOf;
  }
  const suppliedSteps = Array.isArray(entry.steps) ? entry.steps : [];
  // 只有正式菜單附帶可執行步驟時，才允許它補上賽事 Garmin 結構；
  // 純文字一般跑課不可把既有賽事卡改標成 tempo/easy。
  if (day.raceReplacement === 'race' && !suppliedSteps.length) return null;
  // 賽事身份、名稱與卡片說明仍由 race replacement 擁有；但 Garmin 結構必須採用
  // 同週正式教練菜單的主課，不能把賽事資訊卡的前段／中段／收尾誤解成累加距離。
  if (day.raceReplacement === 'race' && suppliedSteps.length) {
    return {
      type: 'replace',
      course: {
        ...prescribedDay,
        type: 'race',
        raceDistanceKm: scheduledKm > 0 ? scheduledKm : day.raceDistanceKm,
        raceDistanceStatus: scheduledKm > 0 ? 'confirmed' : day.raceDistanceStatus,
        workoutStructure: coachWorkoutStructure(entry.plan, prescribedDay, suppliedSteps),
        workoutStructureConfidence: 'coach',
        coachPlan: true
      },
      rationale: typeof appData !== 'undefined' && day.dateStr === appData?.profile?.targetDate
        ? '目標賽：依正式教練賽事處方執行，配速以本卡策略為準。'
        : '賽事調整：保留以賽代訓身份，Garmin 步驟採正式教練賽事處方。',
      source: 'race-adjustment'
    };
  }
  const prescribedType = coachEntryTrainingType(entry);
  const headline = coachPlanHeadline(entry.plan, prescribedType).replace(/((?:E\s*)?主課\s*(?:約)?\s*)\d+(?:\.\d+)?\s*(?:km|公里)/i, `$1${mainKm} km`);
  const mainInstruction = coachPlanMainInstruction(entry.plan).replace(/((?:E\s*)?主課\s*(?:約)?\s*)\d+(?:\.\d+)?\s*(?:km|公里)/i, `$1${mainKm} km`);
  const existingSteps = (day.steps || []).map((step) => step.title === '主課'
    ? { ...step, dose: '', detail: mainInstruction, isCoachMain: true }
    : step);
  const steps = existingSteps.length || !suppliedSteps.length ? existingSteps : suppliedSteps.map((step) => ({
    ...step,
    dose: step.end?.label || '',
    isCoachMain: step.kind === 'main'
  }));
  return {
    type: 'replace',
    course: {
      ...prescribedDay,
      type: prescribedType,
      task: headline,
      pace: '',
      hrTarget: '',
      steps,
      workoutStructure: coachWorkoutStructure(entry.plan, prescribedDay, suppliedSteps),
      workoutStructureConfidence: suppliedSteps.length ? 'coach' : coachStructureConfidence(entry.plan),
      coachPlan: true
    },
    rationale: '教練處方：本週手寫課表覆蓋預設課程。',
    source: 'coach-prescription'
  };
}

function courseRationale(day, ctx) {
  if (day.recoveryProtection) return `安全保護：${day.recoveryProtection}`;
  const advisory = ctx.lastDailyAdvisory?.date === day.dateStr ? ctx.lastDailyAdvisory : null;
  if (day.advisoryAdjusted && advisory?.triggers?.length) {
    return `出發前調整：${advisory.triggers.join('、')}；今天已降階為恢復安排。`;
  }
  if (day.raceReplacement === 'post-race') return '賽事調整：賽後恢復優先，暫不補原本的訓練量。';
  if (day.raceReplacement === 'pre-race-taper') return '賽事調整：保留賽前減壓，避免累積疲勞。';
  if (day.isDeload) return '週期安排：本週降低訓練量，讓身體吸收前一階段的累積。';
  return `正式課表：依${day.phaseName || '目前'}週期、目標與可訓練日安排。`;
}

function courseResolutionSource(day) {
  if (day.advisoryAdjusted) return 'daily-adjust';
  if (day.raceReplacement) return 'race-adjustment';
  return 'baseline';
}

function courseResolutionLabel(source) {
  return {
    'safety-hold': '安全保護',
    'safety-override': '恢復保護',
    'daily-safety-guard': '出發前安全調整',
    'coach-prescription': '教練處方',
    'daily-adjust': '出發前調整',
    'race-adjustment': '賽事調整',
    'release-pending': '待教練放行',
    baseline: '正式課表'
  }[source] || '課表決策';
}

// 持久調整的 adapter 只描述「是否需要調整」與依據；實際寫入仍由既有函式處理，
// 讓校準、移課、變更紀錄與 saveData 的成熟行為保持不變。
function dailyAdjust(day, ctx) {
  // 可否改動一律問單一 gate；這裡只保留出發前調整自己的條件（今天、硬課）。
  const isProtectable = day && day.dateStr === ctx.today && ['tempo', 'interval', 'long'].includes(day.type)
    && canMutatePlanDay(day, 'advisory', ctx.today);
  const owningWeek = isProtectable ? ctx.plan.find((week) => (week.days || []).includes(day)) : null;
  if (isProtectable && owningWeek && !canMutatePlanWeek(owningWeek, 'advisory')) return null;
  if (!isProtectable) return null;
  const triggers = dailyAdvisoryTriggers(day, ctx);
  if (!triggers.length) return null;
  return {
    type: 'mutation',
    source: 'daily-adjust',
    triggers,
    rationale: `出發前調整：${triggers.join('、')}。`
  };
}

function progression(ctx, trigger, options = {}) {
  if (trigger === 'weekly-checkin') {
    const { factor = 1, removeQuality = false, qualityMode = 'keep' } = options;
    if (factor === 1 && !removeQuality && qualityMode !== 'reduce') return null;
    return {
      type: 'mutation',
      source: 'weekly-checkin',
      factor,
      removeQuality,
      qualityMode,
      rationale: removeQuality ? '週評估安全保護：下週移除品質課。' : qualityMode === 'reduce' ? 'Garmin 負荷保護：下週品質課降階。' : '週評估：下週跑量已依恢復狀態調整。'
    };
  }
  if (trigger === 'coach-review-ready' && ctx.coachReview?.updatedAt && ctx.profile && ctx.plan.length) {
    return { type: 'mutation', source: 'garmin-recalibration', rationale: 'Garmin 教練資料已到位，重新檢查未來週校準。' };
  }
  return null;
}

function paceResolver(ctx, date = ctx.today) {
  if (!ctx.profile) return null;
  const when = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? new Date(`${date}T00:00:00`) : null;
  const easy = adaptiveEasyPaceSec(ctx.profile, when);
  return {
    easy,
    tempoSec: Number(ctx.profile.tempoPaceSec) || null,
    intervalSec: Number(ctx.profile.intervalPaceSec) || null,
    hrZones: hrZones(ctx.profile),
    source: { easy: easy.source, quality: 'profile' }
  };
}

function resolveCourse(day, ctx = buildContext(), week = null) {
  const resolvedWeek = week || ctx.plan.find((item) => (item.days || []).includes(day)
    || (day.weekNum && item.weekNum === day.weekNum)
    || (day.dateStr && (item.days || []).some((itemDay) => itemDay.dateStr === day.dateStr)));
  const course = day.releaseStatus === 'pending' ? { ...day, workoutStructureConfidence: day.releaseBaseConfidence } : day;
  if (course !== day) { delete course.releaseStatus; delete course.releaseReasons; delete course.releaseBaseConfidence; }
  const originalSafety = safetyGuard(course, ctx);
  const prescription = originalSafety ? null : coachPrescription(course, ctx, resolvedWeek);
  const adapter = originalSafety || (prescription && safetyGuard(prescription.course, ctx)) || prescription;
  const resolvedCourse = adapter?.course || course;
  const release = typeof courseReleaseDecision === 'function' ? courseReleaseDecision(resolvedCourse, ctx, resolvedWeek) : null;
  if (release) return {
    course: { ...resolvedCourse, releaseStatus: 'pending', releaseReasons: release.reasons, releaseBaseConfidence: resolvedCourse.workoutStructureConfidence, workoutStructureConfidence: 'note-only' },
    paces: paceResolver(ctx, day.dateStr), rationale: `尚未放行：${release.reasons.join('；')}。`, source: 'release-pending'
  };
  if (!adapter) return { course, paces: paceResolver(ctx, day.dateStr), rationale: courseRationale(course, ctx), source: courseResolutionSource(course) };
  return { course: adapter.course, paces: paceResolver(ctx, day.dateStr), rationale: adapter.rationale || courseRationale(adapter.course, ctx), source: adapter.source };
}

function isTrainingCourseComplete(day, ctx) {
  return day.status === 'done' || ctx.completion?.makeupCredits?.has(day.dateStr)
    || activityCompletesDay(day, ctx.activityByDate?.get(day.dateStr));
}

function isUpcomingTrainingCourse(day, ctx) {
  return day.type !== 'rest' && day.dateStr >= ctx.today
    && day.status !== 'missed' && !isTrainingCourseComplete(day, ctx);
}

function findNextReleasedCourse(ctx, afterDate) {
  for (const week of ctx.plan) {
    for (const day of week.days || []) {
      if (day.dateStr <= afterDate) continue;
      const { course } = resolveCourse(day, ctx, week);
      if (isUpcomingTrainingCourse(course, ctx) && course.releaseStatus !== 'pending') return { course, week };
    }
  }
  return null;
}

// 週級決策也只從同一套 resolver 取得資料；顯示層不再各自重算「本週採用哪一版」。
function resolveWeeklyDecision(ctx = buildContext(), week = ctx.plan[currentWeek - 1]) {
  if (!week) return null;
  const rows = (week.days || [])
    .map((day) => { const resolved = resolveCourse(day, ctx, week); return { day: resolved.course, resolved }; })
    .filter(({ day }) => day.type !== 'rest');
  const thisWeekNext = rows.find(({ day }) => isUpcomingTrainingCourse(day, ctx));
  let nextWeekCourse;
  if (!thisWeekNext) {
    for (const candidate of ctx.plan.slice(Number(week.weekNum || currentWeek))) {
      for (const day of candidate.days || []) {
        if (day.dateStr < ctx.today) continue;
        const resolved = resolveCourse(day, ctx, candidate);
        if (isUpcomingTrainingCourse(resolved.course, ctx)) {
          nextWeekCourse = { day: resolved.course, resolved };
          break;
        }
      }
      if (nextWeekCourse) break;
    }
  }
  const next = thisWeekNext || nextWeekCourse || rows.at(-1);
  const sourceCounts = rows.reduce((counts, { resolved }) => ({
    ...counts,
    [resolved.source]: (counts[resolved.source] || 0) + 1
  }), {});
  return {
    week,
    rows,
    sourceCounts,
    next,
    focusLabel: thisWeekNext ? '下一堂' : nextWeekCourse ? '下週第一堂' : '本週最後一堂',
    coachNote: coachReviewForWeek(week)?.coachNote || '',
    planningNote: week.planningNote || ''
  };
}

function runCoachAdaptation(trigger, options = {}) {
  // 所有會寫回 plan 的既有優化器集中在此調度；各函式內部先不重寫，
  // 以守住既有校準與安全邊界的行為 parity。
  const ctx = buildContext();
  const result = { trigger, recalibration: null, dailyAdvisory: null, nextWeekAdjustment: null, decisions: [] };
  if (trigger === 'coach-review-ready') {
    const progressionDecision = progression(ctx, trigger, options);
    if (progressionDecision) result.decisions.push(progressionDecision);
    // 校準本身有資料簽章保護；即使沒有週進階決策，也要重算軟性規則，
    // 才能撤掉已達標後殘留在本機資料中的提醒。
    result.recalibration = autoRecalibratePlan();
    const dailyDecision = dailyAdjust(findRawPlanDay(ctx.today)?.day, ctx);
    if (dailyDecision) result.decisions.push(dailyDecision);
    result.dailyAdvisory = applyDailySessionAdvisory();
  } else if (trigger === 'weather-ready') {
    const dailyDecision = dailyAdjust(findRawPlanDay(ctx.today)?.day, ctx);
    if (dailyDecision) result.decisions.push(dailyDecision);
    result.dailyAdvisory = applyDailySessionAdvisory();
  } else if (trigger === 'weekly-checkin') {
    const progressionDecision = progression(ctx, trigger, options);
    if (progressionDecision) {
      result.decisions.push(progressionDecision);
      // 有待套用的正式週期處方時，週評估只提供限制條件，不能先寫一次課表再被處方覆寫。
      if (!options.formalPrescriptionPending) {
        adjustNextWeek(progressionDecision.factor, progressionDecision.removeQuality, progressionDecision.qualityMode);
        result.nextWeekAdjustment = progressionDecision;
      }
    }
  }
  return result;
}
