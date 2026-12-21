// trainer-plan.js
// Plan generation, rolling recalibration, fitness projection, and cycle apply/restart.
// Extracted from trainer.js (2026-07-19 refactor). Classic script; all
// top-level functions stay global. Loaded before trainer.js so init() can call them.

// ============================================================
// PLAN GENERATION
// ============================================================
function mondayOfWeek(dateInput) {
  const date = new Date(dateInput);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date;
}

function calcWeeks(targetDate, generatedAt = Date.now()) {
  const raceDate = new Date(`${targetDate}T00:00:00`);
  if (Number.isNaN(raceDate.getTime())) return 1;
  // 課表以生成日所在週的週一開始；必須把賽事所在的整週也納入，
  // 否則週日賽事會在「完整週數」計算中被漏掉一週。
  const planStart = mondayOfWeek(generatedAt);
  const raceWeekStart = mondayOfWeek(raceDate);
  return Math.max(Math.round((raceWeekStart - planStart) / (1000 * 86400 * 7)) + 1, 1);
}

function buildPhases(goal, totalWeeks) {
  const configs = {
    '5k10k': [
      { name: 'base', label: '基礎建量', ratio: 0.4 },
      { name: 'build', label: '強化提升', ratio: 0.4 },
      { name: 'taper', label: '賽前減量', ratio: 0.2 }
    ],
    half: [
      { name: 'base', label: '基礎建量', ratio: 0.3 },
      { name: 'build', label: '強化提升', ratio: 0.35 },
      { name: 'peak', label: '高峰週期', ratio: 0.2 },
      { name: 'taper', label: '賽前減量', ratio: 0.15 }
    ],
    full: [
      { name: 'base', label: '基礎建量', ratio: 0.25 },
      { name: 'build1', label: '強化①', ratio: 0.25 },
      { name: 'build2', label: '強化②', ratio: 0.25 },
      { name: 'peak', label: '高峰週期', ratio: 0.15 },
      { name: 'taper', label: '賽前減量', ratio: 0.1 }
    ],
    rehab: [
      { name: 'light', label: '輕量恢復', ratio: 0.25 },
      { name: 'progress', label: '漸進強化', ratio: 0.35 },
      { name: 'solid', label: '鞏固基礎', ratio: 0.25 },
      { name: 'maintain', label: '維持訓練', ratio: 0.15 }
    ]
  };
  const template = configs[goal] || configs.half;
  // 短期備賽不能硬塞完整週期模板，否則會把 1–3 週錯分成多個假 phase。
  if (totalWeeks <= 1) return [{ ...template.at(-1), weeks: 1 }];
  if (totalWeeks === 2) return [{ ...template[0], weeks: 1 }, { ...template.at(-1), weeks: 1 }];
  if (totalWeeks < template.length) {
    return [...template.slice(0, totalWeeks - 1).map((phase) => ({ ...phase, weeks: 1 })), { ...template.at(-1), weeks: 1 }];
  }
  let remaining = totalWeeks;
  return template.map((phase, index) => {
    const weeks = index === template.length - 1 ? remaining : Math.max(1, Math.round(totalWeeks * phase.ratio));
    remaining -= weeks;
    return { ...phase, weeks };
  });
}

function coachPlanningReadiness(profile) {
  const latestCheckin = latestTrainingCheckin();
  const checkinIsRecent = latestCheckin?.date && daysSinceDate(latestCheckin.date) <= 14;
  const fatigue = checkinIsRecent ? Number(latestCheckin.fatigue) || 0 : 0;
  const recoveryRisk = Boolean(checkinIsRecent && (latestCheckin.painConcern || latestCheckin.result === '停止品質課' || latestCheckin.result === '降載恢復' || fatigue >= 4));
  const hasInjury = !(profile.injuries || []).includes('none');
  const availableRuns = (profile.dayState || []).filter((state) => state >= 1).length;
  const recentTrend = weeklyRunTrend(coachRunRecords()).slice(-2);
  const completeRecent = recentTrend.filter((week) => week.week !== weekStartLabel(todayStr()) && Number(week.km) > 0);
  // 單一跑步或不完整的一週不代表目前可承受跑量；至少要有兩個已結束週
  // 才用 Garmin 趨勢下修使用者設定，避免過期／零星資料把整個週期壓到不合理低量。
  const recentKm = completeRecent.length >= 2
    ? completeRecent.reduce((sum, week) => sum + Number(week.km), 0) / completeRecent.length
    : 0;
  const configuredKm = Number(profile.weeklyKm) || 10;
  // 若近期實跑顯著低於設定，先以實跑能力為起點，避免重新排課瞬間跳量。
  const startKm = recentKm ? Math.min(configuredKm, Math.max(8, Math.round(recentKm * 1.05 * 10) / 10)) : configuredKm;
  const allowQuality = availableRuns >= 3 && !hasInjury && !recoveryRisk;
  return {
    startKm: recoveryRisk ? Math.round(startKm * (fatigue >= 5 || latestCheckin?.painConcern ? 0.7 : 0.85) * 10) / 10 : startKm,
    allowQuality,
    forceDeload: recoveryRisk || hasInjury,
    growthMultiplier: recoveryRisk || hasInjury ? 0 : availableRuns <= 2 ? 0.5 : 1,
    reason: recoveryRisk ? '近期疲勞、疼痛或恢復訊號未達標，先以恢復週重建。' : hasInjury ? '目前有傷病風險，先降低衝擊與品質課。' : availableRuns <= 2 ? '可訓練天數偏少，以穩定完成與長跑恢復為主。' : ''
  };
}

function calcLongRunKm(targetKm, numTrain, maxMins, easyPaceSec, isTaper, goal) {
  const rule = GOAL_RULES[goal] || GOAL_RULES.half;
  const share = numTrain <= 2 ? Math.min(rule.longRunShare + 0.08, 0.45) : rule.longRunShare;
  let km = targetKm * share;
  if (easyPaceSec > 0) {
    km = Math.min(km, (maxMins * 60) / easyPaceSec);
  }
  // 固定天花板只防呆一般跑者；高週量跑者（例如全馬菁英）的長跑本來就該跟著
  // 這一週的目標跑量走，不能被砍回這個對他們來說偏低的絕對值。
  km = Math.min(km, Math.max(rule.longRunCapKm, targetKm * share * 1.15));
  if (isTaper) km *= 0.7;
  return Math.round(km * 10) / 10;
}

function calcWorkoutKm(type, targetKm, goal, longKm, focus = '') {
  const sharesByGoal = {
    '5k10k': { interval: 0.13, tempo: 0.17, easy: 0.2 },
    half: { interval: 0.12, tempo: 0.16, easy: 0.2 },
    full: { interval: 0.1, tempo: 0.15, easy: 0.18 },
    rehab: { interval: 0, tempo: 0.12, easy: 0.16 }
  };
  const goalShares = sharesByGoal[goal] || sharesByGoal.half;
  const share = goalShares[type] ?? 0.16;
  const focusFactor = type !== 'easy'
    ? 1
    : focus === 'recovery'
      ? 0.78
      : focus === 'rebuild'
        ? 0.72
        : focus === 'marathon'
          ? 1.08
          : focus === 'fueling'
            ? 0.96
      : focus === 'prelong'
        ? 0.88
        : focus === 'progression'
          ? 0.95
            : focus === 'strides'
            ? 0.9
            : 1;
  const baseKm = targetKm * share * focusFactor;
  const capped = longKm ? Math.min(baseKm, Math.max(longKm - 2, longKm * 0.78)) : baseKm;
  // 4／5km 是為了這個 app 原本鎖定的週跑量（30km 級距）設的最低單堂里程；
  // 真正的 couch-to-5K 初學者週跑量可能才 10-15km，硬套這個下限會讓單堂
  // 課吃掉他整週大半跑量。改成不超過週跑量 35% 的相對下限，一般跑者不受影響。
  const minKm = Math.min(type === 'interval' ? 4 : 5, targetKm * 0.35);
  return Math.max(Math.round(capped * 10) / 10, Math.round(minKm * 10) / 10);
}

function canUseIntervalBySeason(weekStart) {
  // 夏季（6–9 月）高溫不排間歇；涼季（10–5 月）開放。與 isHotSeasonDate 同一定義，避免兩套季節規則。
  return !isHotSeasonDate(weekStart);
}

function buildWorkoutPattern(profile, numTrain, weekNum, phaseName, isDeload, hasInjury, isEarlyBeginner, weekStart, readiness = {}) {
  const rule = GOAL_RULES[profile.goal] || GOAL_RULES.half;
  // 有傷史不整季禁品質課（教練規則：當週不穩才退級）；傷況調整在 buildWeekDays 做降階與提醒
  const qualityReady = weekNum >= rule.qualityAfterWeeks && !isDeload && !isEarlyBeginner && readiness.allowQuality !== false;
  const canUseTempo = qualityReady && profile.goal !== 'rehab';
  const canUseInterval = canUseTempo && canUseIntervalBySeason(weekStart);
  const phaseBucket = ['base', 'light'].includes(phaseName) ? 'base' : ['peak', 'taper'].includes(phaseName) ? phaseName : 'build';
  const rotation = weekNum % 4;
  const easyFocusCycle = ['recovery', 'aerobic', 'prelong', 'progression'];
  const qualityType = !canUseTempo || phaseBucket === 'base'
    ? 'easy'
    : canUseInterval && (phaseBucket === 'peak' || rotation === 2)
      ? 'interval'
      : 'tempo';
  const qualityFocus = qualityType === 'interval'
    ? (phaseBucket === 'peak' ? 'specific' : rotation % 2 === 0 ? 'economy' : 'cruise')
    : qualityType === 'tempo'
      ? (phaseBucket === 'base' ? 'steady' : rotation % 2 === 0 ? 'cruise' : 'progression')
      : 'aerobic';
  // 品質課變化（half / 5k10k 專用）：涼季 build 期挑一個輪替位排坡道課；
  // 熱季間歇被季節擋掉時，原本要排間歇的輪替位改排法特雷克，維持速度刺激但用體感控制。
  const qualityVariant = qualityType === 'tempo'
    ? (rotation === 2 && !canUseIntervalBySeason(weekStart)
        ? { type: 'tempo', focus: 'fartlek', label: '法特雷克變速課' }
        : rotation === 0 && phaseBucket === 'build' && canUseIntervalBySeason(weekStart)
          ? { type: 'tempo', focus: 'hills', label: '坡道強化課' }
          : null)
    : null;

  if (profile.goal === 'rehab') {
    const rehabSessions = [
      { type: 'easy', focus: 'recovery', label: '恢復跑' },
      { type: 'easy', focus: rotation % 2 === 0 ? 'rebuild' : 'aerobic', label: rotation % 2 === 0 ? '跑走重建' : '穩定慢跑' },
      { type: 'easy', focus: 'prelong', label: '輕鬆喚醒' },
      { type: 'easy', focus: 'recovery', label: '恢復跑' }
    ];
    return rehabSessions.slice(0, Math.max(1, numTrain - 1));
  }

  if (profile.goal === 'full') {
    const fullQuality = qualityType === 'interval'
      ? { type: 'tempo', focus: 'marathon', label: '馬拉松穩定主課' }
      : qualityType === 'tempo'
        ? { type: 'tempo', focus: rotation % 2 === 0 ? 'marathon' : 'cruise', label: rotation % 2 === 0 ? '馬拉松穩定主課' : '巡航節奏主課' }
        : { type: 'easy', focus: 'marathon', label: '馬拉松穩定跑' };
    const fullSessions = [
      { type: 'easy', focus: 'recovery', label: '恢復跑' },
      fullQuality,
      { type: 'easy', focus: 'aerobic', label: '補充有氧' },
      { type: 'easy', focus: rotation % 2 === 0 ? 'fueling' : 'prelong', label: rotation % 2 === 0 ? '補給演練跑' : '長跑前喚醒' }
    ];
    return fullSessions.slice(0, Math.max(1, numTrain - 1));
  }

  if (profile.goal === '5k10k') {
    const entryQuality = qualityType === 'interval'
      ? { type: 'interval', focus: rotation % 2 === 0 ? 'economy' : 'cruise', label: '速度感主課' }
      : qualityType === 'tempo'
        ? (qualityVariant || { type: 'tempo', focus: rotation % 2 === 0 ? 'steady' : 'progression', label: rotation % 2 === 0 ? '穩定節奏課' : '漸進節奏課' })
        : { type: 'easy', focus: 'aerobic', label: '穩定慢跑' };
    const entrySessions = [
      { type: 'easy', focus: 'recovery', label: '恢復跑' },
      entryQuality,
      { type: 'easy', focus: canUseInterval ? 'strides' : 'progression', label: canUseInterval ? '輕鬆跑 + 加速跑' : '漸進慢跑' },
      { type: 'easy', focus: 'prelong', label: '週末前喚醒' }
    ];
    return entrySessions.slice(0, Math.max(1, numTrain - 1));
  }

  // half（以及未落入上方專屬分支的目標）共用的品質課輪替：優先套用坡道/法特雷克變體。
  const effectiveQualityFocus = qualityVariant ? qualityVariant.focus : qualityFocus;
  const effectiveQualityLabel = qualityVariant ? qualityVariant.label : (qualityType === 'interval' ? '本週主課' : '本週節奏主課');

  if (numTrain <= 2) {
    return [{ type: 'easy', focus: 'aerobic', label: '單週維持跑' }];
  }

  if (numTrain === 3) {
    if (qualityType === 'easy') {
      return [
        { type: 'easy', focus: 'recovery', label: '恢復跑' },
        { type: 'easy', focus: rotation % 2 === 0 ? 'prelong' : 'aerobic', label: rotation % 2 === 0 ? '長跑前喚醒' : '穩定有氧' }
      ];
    }
    return rotation % 2 === 0
      ? [
          { type: qualityType, focus: effectiveQualityFocus, label: effectiveQualityLabel },
          { type: 'easy', focus: 'prelong', label: '長跑前喚醒' }
        ]
      : [
          { type: 'easy', focus: 'recovery', label: '恢復跑' },
          { type: qualityType, focus: effectiveQualityFocus, label: effectiveQualityLabel }
        ];
  }

  if (numTrain === 4) {
    if (qualityType === 'easy') {
      return [
        { type: 'easy', focus: 'recovery', label: '恢復跑' },
        { type: 'easy', focus: 'aerobic', label: '穩定有氧' },
        { type: 'easy', focus: 'prelong', label: '長跑前喚醒' }
      ];
    }
    return [
      { type: 'easy', focus: 'recovery', label: '恢復跑' },
      { type: qualityType, focus: effectiveQualityFocus, label: effectiveQualityLabel },
      { type: 'easy', focus: rotation % 2 === 0 ? 'prelong' : 'aerobic', label: rotation % 2 === 0 ? '長跑前喚醒' : '穩定有氧' }
    ];
  }

  const sessions = [
    { type: 'easy', focus: 'recovery', label: '恢復跑' },
    qualityType === 'easy'
      ? { type: 'easy', focus: 'aerobic', label: '穩定有氧' }
      : { type: qualityType, focus: effectiveQualityFocus, label: effectiveQualityLabel },
    { type: 'easy', focus: 'aerobic', label: '穩定有氧' },
    { type: 'easy', focus: canUseInterval && phaseBucket !== 'base' ? 'strides' : easyFocusCycle[rotation], label: canUseInterval && phaseBucket !== 'base' ? '輕鬆跑 + 加速跑' : '補充有氧' }
  ];
  return sessions.slice(0, Math.max(0, numTrain - 1));
}

function buildWorkoutContent(type, km, profile, phaseName, weekNum, isDeload, isTaper, focus = '', label = '') {
  const generatedAtForPace = profile.generatedAt ? new Date(profile.generatedAt) : new Date();
  const paceAnchor = new Date(generatedAtForPace);
  paceAnchor.setDate(generatedAtForPace.getDate() + (weekNum - 1) * 7);
  const easyAdaptive = adaptiveEasyPaceSec(profile, paceAnchor);
  const tempo = secToPace(profile.tempoPaceSec);
  const interval = secToPace(profile.intervalPaceSec);
  const easy = secToPace(easyAdaptive.sec);
  const fastEasy = easyAdaptive.sec > 255 ? secToPace(easyAdaptive.sec - 15) : easy;
  const goal = profile.goal || 'half';
  const phaseBucket = ['base', 'light'].includes(phaseName) ? 'base' : ['peak', 'taper'].includes(phaseName) ? phaseName : 'build';
  const goalBias = { '5k10k': 0, half: 1, full: 2, rehab: 3 }[profile.goal] || 0;
  const rotation = (weekNum + goalBias) % 4;
  const generatedAt = profile.generatedAt ? new Date(profile.generatedAt) : new Date();
  const weekAnchor = new Date(generatedAt);
  weekAnchor.setDate(generatedAt.getDate() + (weekNum - 1) * 7);
  const allowSummerStrides = canUseIntervalBySeason(weekAnchor);

  if (type === 'easy') {
    const variants = [
      {
        task: `${label || '輕鬆跑'} ${km} km`,
        pace: `配速 ${easy}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '5–8 分', detail: focus === 'recovery' ? '先把雙腿走開，不急著進入跑步節奏。' : '步行 + 動態伸展，喚醒髖部與小腿。' },
          { icon: '🏃', title: '主課', dose: `${km} km`, detail: focus === 'recovery' ? `今天是恢復跑，只要順順完成 ${km} km，配速 ${easy}/km 不追快。` : `全程維持輕鬆跑，配速 ${easy}/km，以可對話為原則。` },
          { icon: '🧘', title: '收操', dose: '5–8 分', detail: '慢跑降速 + 靜態伸展，尤其小腿、臀肌與股四頭。' }
        ]
      },
      {
        task: `${label || '輕鬆跑'} ${km} km + 加速跑`,
        pace: `配速 ${easy}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '8–10 分', detail: '慢走、開髖、腿後勾與高抬腿，先把步幅打開。' },
          { icon: '🏃', title: '主課', dose: `${km} km + 4×20 秒`, detail: `先完成 ${km} km 輕鬆跑，再做 4 趟 20 秒放鬆快步，提升步頻但不衝刺。` },
          { icon: '🧘', title: '收操', dose: '5–8 分', detail: '走跑交替降心率，最後做小腿、臀肌與髂脛束伸展。' }
        ]
      },
      {
        task: `${label || '輕鬆漸進跑'} ${km} km`,
        pace: `配速 ${easy} 起，最後收至 ${fastEasy}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '8 分', detail: '先以慢走與動態伸展啟動，再進入很輕鬆的慢跑。' },
          { icon: '🏃', title: '主課', dose: `${km} km`, detail: focus === 'prelong' ? `今天像長跑前喚醒：先輕鬆跑，最後 10–15 分鐘自然收快到 ${fastEasy}/km，不硬頂。` : `前段維持 ${easy}/km，最後 15 分鐘自然收快到 ${fastEasy}/km，不硬頂。` },
          { icon: '🧘', title: '收操', dose: '5–8 分', detail: '慢跑降速後補水，結束前做 2–3 個下肢伸展動作。' }
        ]
      },
      {
        task: `${label || '有氧穩定跑'} ${km} km`,
        pace: `配速 ${easy}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '6–8 分', detail: '先走再跑，把呼吸和步幅順起來。' },
          { icon: '🏃', title: '主課', dose: `${km} km`, detail: focus === 'aerobic' ? `今天是穩定有氧日，整段維持穩定節奏，不追速度，像在「存體能」。` : `整段維持穩定有氧，不追速度，讓今天像在「存體能」。` },
          { icon: '🧘', title: '收操', dose: '5–8 分', detail: '慢走、補水、簡單伸展，留一點餘裕給明後天。' }
        ]
      }
    ];
    const focusMap = {
      recovery: variants[0],
      strides: allowSummerStrides ? variants[1] : variants[3],
      progression: variants[2],
      prelong: variants[2],
      rebuild: variants[0],
      marathon: variants[3],
      fueling: variants[3],
      aerobic: variants[3]
    };
    const variantPool = allowSummerStrides ? variants : [variants[0], variants[2], variants[3]];
    const variant = isDeload || isTaper
      ? variants[0]
      : focusMap[focus] || variantPool[phaseBucket === 'base' ? rotation % Math.min(2, variantPool.length) : rotation % variantPool.length];
    if (focus === 'rebuild') {
      variant.task = `${label || '跑走重建'} ${km} km`;
      variant.pace = `配速 ${easy}/km 或跑走交替`;
      variant.steps[1].detail = `今天重點是重新建立規律，不求整段都跑，必要時可用跑 4–6 分 / 走 1 分完成 ${km} km。`;
    } else if (focus === 'marathon') {
      variant.task = `${label || '馬拉松穩定跑'} ${km} km`;
      variant.steps[1].detail = `今天像全馬教練安排的補充有氧：穩定完成 ${km} km，讓週量和耐力慢慢墊起來。`;
    } else if (focus === 'fueling') {
      variant.task = `${label || '補給演練跑'} ${km} km`;
      variant.steps[1].detail = `今天不是拚速度，而是邊跑邊練喝水、補給和穩定節奏，先把全馬需要的節奏建立起來。`;
    }
    if (focus === 'recovery') {
      const recovery = recoveryRunInstruction(profile);
      variant.pace = recovery.pace;
      variant.steps[1].detail = `今天是恢復跑：${recovery.detail}`;
      variant.paceSource = 'recovery-hr';
      return variant;
    }
    variant.paceSource = easyAdaptive.source;
    return variant;
  }

  if (type === 'tempo') {
    // km 就是這堂要完成的跑步距離。熱身／收操採時間與動作提示，不預扣
    // 公里數；跑者可在原地啟動或靜態收操，不能因此縮短主課與本週跑量。
    const qualityMainKm = km;
    // 分段長度以公尺精度無條件捨去到 100 m，確保 2 段合計不超過這堂課的距離
    // （9.5 km 以前會四捨五入成 2×4.8＝9.6 km，Garmin 步驟就超出週上限）。
    const blockKm = Math.max(0.1, Math.floor((Math.max(0, Number(qualityMainKm) || 0) * 1000) / 2 / 100) * 100 / 1000);
    const variants = [
      {
        task: `${label || '節奏跑'} ${km} km`,
        pace: `配速 ${tempo}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '10 分', detail: `慢跑（${easy}/km）+ 動態伸展 + 2 趟短加速。` },
          { icon: '🔥', title: '主課', dose: `${qualityMainKm} km`, detail: `完成 ${qualityMainKm} km 連續節奏段，配速 ${tempo}/km，維持穩定但可控制的吃力感；熱身與收操依時間／動作自行完成。` },
          { icon: '🧘', title: '收操', dose: '5–10 分', detail: '慢跑降速，收掉心率，再做靜態伸展。' }
        ]
      },
      {
        task: `${label || '節奏分段跑'} ${km} km`,
        pace: `配速 ${tempo}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '12 分', detail: `慢跑 + 動態伸展，最後做 2 趟 80m 加速，準備進入閾值區。` },
          { icon: '🔥', title: '主課', dose: `2×${blockKm} km`, detail: `兩段節奏跑，配速 ${tempo}/km，中間慢跑 3 分鐘恢復，練穩定輸出。` },
          { icon: '🧘', title: '收操', dose: '8–10 分', detail: '慢跑降速，把呼吸和步頻整理回輕鬆區。' }
        ]
      },
      {
        task: `${label || '漸進節奏跑'} ${km} km`,
        pace: `由 ${easy}/km 收至 ${tempo}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '10 分', detail: '慢跑啟動 + 下肢動態伸展，讓步頻先順起來。' },
          { icon: '🔥', title: '主課', dose: `${qualityMainKm} km`, detail: `完成 ${qualityMainKm} km 主課；前半先在輕鬆偏穩定節奏，後半逐步收快到 ${tempo}/km，練配速控制。` },
          { icon: '🧘', title: '收操', dose: '5–8 分', detail: '慢跑降速，再做髖部與小腿伸展。' }
        ]
      },
      {
        task: `${label || '穩定節奏巡航'} ${km} km`,
        pace: `配速 ${tempo}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '10–12 分', detail: '慢跑啟動，加上 2 趟輕快加速，把步頻先喚醒。' },
          { icon: '🔥', title: '主課', dose: `${qualityMainKm} km`, detail: `完成 ${qualityMainKm} km 穩定主課：節奏要平、呼吸要穩，不用硬衝。` },
          { icon: '🧘', title: '收操', dose: '6–8 分', detail: '慢跑降速，再做小腿、臀部和腿後側伸展。' }
        ]
      },
      {
        task: `${label || '坡道強化課'} ${km} km`,
        pace: '看體感 / 心率，不追配速',
        steps: [
          { icon: '🚶', title: '熱身', dose: '10–12 分', detail: `慢跑（${easy}/km）+ 動態伸展，先找一段 60–90 秒的緩上坡當今天的場地。` },
          { icon: '⛰️', title: '主課', dose: '6–8 趟 60–90 秒', detail: '上坡用 RPE 7–8 的努力跑上去，注意抬膝與步頻，不看配速；下坡慢跑回起點當恢復。' },
          { icon: '🧘', title: '收操', dose: '8–10 分', detail: '平地慢跑降速，收操做小腿與臀肌伸展，坡道課隔天肌肉痠痛正常。' }
        ]
      },
      {
        task: `${label || '法特雷克變速課'} ${km} km`,
        pace: '看體感（RPE 7），不看錶配速',
        steps: [
          { icon: '🚶', title: '熱身', dose: '10 分', detail: `慢跑（${easy}/km）+ 動態伸展，天熱時把熱身縮短、留力氣給變速段。` },
          { icon: '💨', title: '主課', dose: '8–10 段 1 分快 / 2 分慢', detail: '快段憑體感跑到 RPE 7 左右（吃力但可控），慢段放鬆恢復，全程不盯配速，用心率或體感控制強度。' },
          { icon: '🧘', title: '收操', dose: '5–8 分', detail: '慢跑降速、補水，天熱時特別注意收操後的補水與降溫。' }
        ]
      }
    ];
    const focusMap = {
      steady: variants[0],
      cruise: variants[1],
      progression: variants[2],
      marathon: variants[3],
      hills: variants[4],
      fartlek: variants[5]
    };
    const variant = isDeload ? variants[0] : focusMap[focus] || variants[phaseBucket === 'peak' ? 1 : rotation % 4];
    if (focus === 'marathon') {
      variant.task = `${label || '馬拉松穩定主課'} ${km} km`;
      variant.pace = `配速 ${tempo}/km 附近`;
      variant.steps[1].detail = `今天不是衝閾值，而是練全馬需要的穩定輸出與呼吸節奏，整體感受要穩而不爆。`;
    }
    return variant;
  }

  if (type === 'interval') {
    // 間歇主課同樣不預扣熱身／收操距離；它們是時間提示，不是固定跑量。
    const qualityMainKm = km;
    const sets400 = Math.max(4, Math.min(8, Math.round(qualityMainKm / 0.4)));
    const sets800 = Math.max(3, Math.min(6, Math.round(qualityMainKm / 0.8)));
    const sets1k = Math.max(3, Math.min(5, Math.round(qualityMainKm)));
    const variants = [
      {
        task: `${label || '間歇跑'} ${sets400}×400m`,
        pace: `配速 ${interval}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '15 分', detail: '慢跑 + 動態伸展 + 3 趟 100m 加速，準備進入較快節奏。' },
          { icon: '⚡', title: '主課', dose: `${sets400}×400m`, detail: `目標配速 ${interval}/km，每趟之間慢跑 90 秒恢復，重點是節奏一致。` },
          { icon: '🧘', title: '收操', dose: '10 分', detail: '慢跑降速，整理步頻與呼吸，再做伸展。' }
        ]
      },
      {
        task: `${label || '間歇跑'} ${sets800}×800m`,
        pace: `配速 ${interval}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '15–18 分', detail: `慢跑、活動度、2 趟短加速，讓身體先進入可提速狀態。` },
          { icon: '⚡', title: '主課', dose: `${sets800}×800m`, detail: `每趟維持 ${interval}/km，趟間慢跑 2 分鐘恢復，練半馬所需的穩定速度。` },
          { icon: '🧘', title: '收操', dose: '10 分', detail: '慢跑回收後補水，最後做臀腿伸展。' }
        ]
      },
      {
        task: `${label || '巡航間歇'} ${sets1k}×1 km`,
        pace: `配速 ${tempo}–${interval}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '15 分', detail: '慢跑、動態伸展、3 趟加速跑，避免一開始就頂強度。' },
          { icon: '⚡', title: '主課', dose: `${sets1k}×1 km`, detail: `每組控制在節奏到間歇之間，配速 ${tempo}–${interval}/km，組間慢跑 2 分鐘。` },
          { icon: '🧘', title: '收操', dose: '10 分', detail: '慢跑降速，把心率拉回來再收操。' }
        ]
      },
      {
        task: `${label || '節奏交替跑'} ${Math.max(4, Math.round(km * 10) / 10)} km`,
        pace: `快段 ${tempo}/km，慢段 ${easy}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '15 分', detail: '先把身體開好，再進入交替變速，避免第一組就太硬。' },
          { icon: '⚡', title: '主課', dose: '3–4 組', detail: `每組快跑 3 分 + 慢跑 2 分，讓速度刺激更像夏季可執行版本。` },
          { icon: '🧘', title: '收操', dose: '10 分', detail: '慢跑回收，最後用步行把呼吸帶回來。' }
        ]
      }
    ];
    const focusMap = {
      economy: variants[0],
      specific: variants[1],
      cruise: variants[2]
    };
    return focusMap[focus] || variants[phaseBucket === 'peak' ? 1 : rotation % variants.length];
  }

  const longVariants = goal === 'full' ? [
    {
      task: `長跑 ${km} km（穩定累積）`,
      pace: `配速 ${easy}/km`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '5–10 分', detail: '先順順起跑，把今天當成全馬基礎耐力課。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `今天的任務是穩定把距離吃下來，不追速度，重點是全程節奏、補給和動作穩定。` },
        { icon: '🧘', title: '收操', dose: '10 分', detail: '補水、補給、步行回收，把疲勞留在可恢復範圍。' }
      ]
    },
    {
      task: `長跑 ${km} km（補給節奏）`,
      pace: `配速 ${easy}/km`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '8 分', detail: '起跑前先把今天預計補給時間想好。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `今天要把喝水、補給與穩定跑感一起練進去，像正式全馬長跑那樣執行。` },
        { icon: '🧘', title: '收操', dose: '10 分', detail: '回收後記一下今天補給和後段疲勞感，方便下週微調。' }
      ]
    },
    {
      task: `長跑 ${km} km（尾段穩住）`,
      pace: `前段 ${easy}/km，後段守住姿勢`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '5–8 分', detail: '前段不要搶快，今天重點是後段也能維持動作。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `前段保守，後段專注在步頻、姿勢和補給節奏，不刻意拉速度。` },
        { icon: '🧘', title: '收操', dose: '10 分', detail: '慢走回收後補充水分與碳水，讓長跑真正被吸收。' }
      ]
    },
    {
      task: `長跑 ${km} km（後段漸進收快）`,
      pace: `前段 ${easy}/km，最後 20–25% 收至 ${tempo}/km`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '5–10 分', detail: '前段完全放鬆起跑，把力氣留給後段收快。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `前 75–80% 維持 ${easy}/km，最後 20–25% 逐步收到接近馬拉松配速 ${tempo}/km，練後段還能加速的節奏感。` },
        { icon: '🧘', title: '收操', dose: '10 分', detail: '慢走回收、補給，記錄收快段的感受供下次微調。' }
      ]
    }
  ] : goal === 'rehab' ? [
    {
      task: `長一點的輕鬆跑 ${km} km`,
      pace: `配速 ${easy}/km`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '5–8 分', detail: '先確認身體狀況，再慢慢進入今天較長一點的課。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `今天不是拼長跑，只是把可恢復的距離再拉長一點，過程有不適就降速或改跑走。` },
        { icon: '🧘', title: '收操', dose: '8–10 分', detail: '跑後記一下疼痛、疲勞與恢復感，作為下週調整依據。' }
      ]
    },
    {
      task: `穩定長一點跑 ${km} km`,
      pace: `配速 ${easy}/km`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '5–8 分', detail: '今天目的是穩定完成，不是突破距離。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `全程保持保守節奏，讓身體學會在無痛範圍內穩定移動更久。` },
        { icon: '🧘', title: '收操', dose: '8–10 分', detail: '步行、補水、伸展，觀察隔天是否恢復正常。' }
      ]
    }
  ] : [
    {
      task: `長跑 ${km} km`,
      pace: `配速 ${easy}–${fastEasy}/km`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '5–10 分', detail: '步行 + 動態伸展，進入穩定長距離前先放鬆關節。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `本週最長距離課，維持 ${easy}–${fastEasy}/km，重點是穩定與耐力。` },
        { icon: '🧘', title: '收操', dose: '10 分', detail: '步行、補水、靜態伸展，讓下肢完整回收。' }
      ]
    },
    {
      task: `長跑 ${km} km（尾段收快）`,
      pace: `前段 ${easy}/km，最後 2–3 km 收至 ${fastEasy}/km`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '8 分', detail: '慢走與動態伸展後，用非常輕鬆的步伐起跑。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `前段穩穩跑，最後 2–3 km 略收快，練長距離後段仍能維持姿勢。` },
        { icon: '🧘', title: '收操', dose: '10 分', detail: '步行回收、補給、下肢伸展，避免累積性緊繃。' }
      ]
    },
      {
        task: `穩定長跑 ${km} km`,
        pace: `配速 ${easy}/km`,
      steps: [
        { icon: '🚶', title: '熱身', dose: '5–8 分', detail: '先把關節與步幅打開，避免一開始就跨太大。' },
        { icon: '🏃', title: '主課', dose: `${km} km`, detail: `全程守在輕鬆配速 ${easy}/km，重點是均速與補給節奏，不追求速度。` },
        { icon: '🧘', title: '收操', dose: '10 分', detail: '慢走、補水、伸展，把疲勞控制在下一課前可恢復的範圍。' }
        ]
      },
      {
        task: `長跑 ${km} km（補給演練）`,
        pace: `配速 ${easy}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '5–8 分', detail: '先順順起跑，不用一開始就卡在目標節奏。' },
          { icon: '🏃', title: '主課', dose: `${km} km`, detail: '今天重點不只是距離，也包含喝水、補給、配速穩定和姿勢維持。' },
          { icon: '🧘', title: '收操', dose: '10 分', detail: '走跑回收後記一下今天補給和疲勞感，方便下次微調。' }
        ]
      },
      {
        task: `長跑 ${km} km（後段漸進收快）`,
        pace: `前段 ${easy}/km，最後 20–25% 收至 ${tempo}/km`,
        steps: [
          { icon: '🚶', title: '熱身', dose: '5–8 分', detail: '前段完全放鬆起跑，把力氣留給後段收快。' },
          { icon: '🏃', title: '主課', dose: `${km} km`, detail: `前 75–80% 維持 ${easy}/km，最後 20–25% 逐步收到接近節奏配速 ${tempo}/km，練後段還能加速的節奏感。` },
          { icon: '🧘', title: '收操', dose: '10 分', detail: '慢走回收、補水，記錄收快段的感受供下次微調。' }
        ]
      }
    ];
  const taperIndex = goal === 'rehab' ? longVariants.length - 1 : Math.min(2, longVariants.length - 1);
  // build/peak 期讓 half / full 的長跑輪替也能排到「後段漸進收快」變體，增加長跑內容多樣性。
  const progressionEligible = (goal === 'half' || goal === 'full') && (phaseBucket === 'build' || phaseBucket === 'peak');
  const longVariant = isDeload || isTaper
    ? longVariants[taperIndex]
    : progressionEligible && rotation === 3
      ? longVariants[longVariants.length - 1]
      : longVariants[phaseBucket === 'peak' ? Math.min(1, longVariants.length - 1) : rotation % longVariants.length];
  longVariant.paceSource = easyAdaptive.source;
  return longVariant;
}

function buildSupportBlocks(kind, hasInjury, profile, weekNum = 1, daySeed = 0) {
  const rotation = (weekNum + daySeed) % 3;
  if (kind === 'strength') {
    const strengthVariants = hasInjury ? [
      {
        icon: '🏋️',
        title: '肌力 / 核心',
        type: '休息日訓練',
        dose: '20–25 分',
        detail: rotation === 0 ? '今天先做保守版，穩定和對稱比做多更重要。' : rotation === 1 ? '今天先做關節友善版，把臀腿啟動與核心撐住。' : '今天先做恢復版，不追求刺激，只把控制找回來。',
        drills: rotation === 0
          ? [
              { icon: '🌉', visual: 'bridge', name: '橋式', dose: '3×15' },
              { icon: '🦪', visual: 'clam', name: '蚌殼式', dose: '3×15' },
              { icon: '🧍', visual: 'single_balance', name: '單腳站立', dose: '3×30 秒' }
            ]
          : rotation === 1
            ? [
                { icon: '🌉', visual: 'bridge', name: '臀橋', dose: '3×12' },
                { icon: '🪵', visual: 'plank', name: '棒式', dose: '3×30 秒' },
                { icon: '🦶', visual: 'single_balance', name: '提踵', dose: '2×15' }
              ]
            : [
                { icon: '🪑', visual: 'squat', name: '椅子坐站', dose: '2×12' },
                { icon: '🦪', visual: 'clam', name: '蚌殼式', dose: '2×12 / 邊' },
                { icon: '🧍', visual: 'single_balance', name: '單腳平衡', dose: '2×30 秒 / 邊' }
              ]
      },
      {
        icon: '🧘',
        title: '活動度 / 收操',
        type: '恢復',
        dose: '10–15 分',
        detail: rotation === 2 ? '今天把足底、小腿、臀部依序放掉，恢復會比較完整。' : '把容易緊的地方先放掉，避免下一個跑課又把疲勞帶進去。',
        drills: rotation === 2
          ? [
              { icon: '🦶', visual: 'calf_foot', name: '足底放鬆', dose: '60 秒×2' },
              { icon: '🦵', visual: 'hip_flexor', name: '小腿伸展', dose: '40 秒×2' },
              { icon: '🍑', visual: 'glute_stretch', name: '臀肌伸展', dose: '40 秒×2' }
            ]
          : [
              { icon: '🦵', visual: 'hip_flexor', name: '髖屈肌', dose: '40 秒×2' },
              { icon: '🍑', visual: 'glute_stretch', name: '臀肌伸展', dose: '40 秒×2' },
              { icon: '🦶', visual: 'calf_foot', name: '足底放鬆', dose: '60 秒' }
            ],
        guideKind: 'cooldown',
        guideCourseIndex: rotation === 2 ? 1 : 0
      }
    ] : [
      {
        icon: '🏋️',
        title: GUIDE_LIBRARY.strength.courses[rotation].title,
        type: `課表指定・第 ${rotation + 1} 套`,
        dose: '25–35 分',
        detail: `${GUIDE_LIBRARY.strength.courses[rotation].caption} 今天的課表與圖解已配對，照這四項完成即可。`,
        drills: GUIDE_LIBRARY.strength.courses[rotation].drills,
        guideCourseIndex: rotation
      },
      {
        icon: '🧘',
        title: '活動度 / 收操',
        type: '恢復',
        dose: '10–15 分',
        detail: rotation === 2 ? '今天偏下肢回收，把足底和小腿的緊繃放掉。' : '這段不是可有可無，是幫你把下次訓練的恢復先做好。',
        drills: rotation === 2
          ? [
              { icon: '🦶', visual: 'calf_foot', name: '足底放鬆', dose: '60 秒×2' },
              { icon: '🦵', visual: 'hip_flexor', name: '小腿伸展', dose: '40 秒×2' },
              { icon: '🍑', visual: 'glute_stretch', name: '臀部伸展', dose: '40 秒×2' }
            ]
          : [
              { icon: '🦵', visual: 'hip_flexor', name: '腿後側', dose: '40 秒×2' },
              { icon: '🍑', visual: 'glute_stretch', name: '臀部伸展', dose: '40 秒×2' },
              { icon: '🦶', visual: 'calf_foot', name: '小腿 / 足底', dose: '60 秒' }
            ],
        guideKind: 'cooldown',
        guideCourseIndex: rotation === 2 ? 1 : 0
      }
    ];
    return strengthVariants;
  }

  return rotation === 0 ? [
    {
      icon: '🫧',
      title: '恢復日',
      type: '主動恢復',
      dose: '10–20 分',
      detail: '今天只做恢復，不再額外堆跑量，讓身體把前幾天的訓練吸收掉。',
      drills: [
        { icon: '🚶', visual: 'walk', name: '輕鬆步行', dose: '10 分' },
        { icon: '🌀', visual: 'mobility', name: '關節活動', dose: '5 分' },
        { icon: '🫧', visual: 'foam_roll', name: '滾筒放鬆', dose: '5 分' }
      ]
    }
  ] : rotation === 1 ? [
    {
      icon: '🫧',
      title: '恢復日',
      type: '主動恢復',
      dose: '10–15 分',
      detail: '今天以走路和伸展為主，不補跑，只做恢復。',
      drills: [
        { icon: '🚶', visual: 'walk', name: '輕鬆步行', dose: '8–10 分' },
        { icon: '🦵', visual: 'hip_flexor', name: '髖屈肌伸展', dose: '40 秒×2' },
        { icon: '🍑', visual: 'glute_stretch', name: '臀肌伸展', dose: '40 秒×2' }
      ]
    }
  ] : [
    {
      icon: '🫧',
      title: '恢復日',
      type: '主動恢復',
      dose: '12–18 分',
      detail: '今天偏足底與小腿回收，把下肢緊繃先降下來。',
      drills: [
        { icon: '🦶', visual: 'calf_foot', name: '足底放鬆', dose: '60 秒×2' },
        { icon: '🦵', visual: 'hip_flexor', name: '小腿伸展', dose: '40 秒×2' },
        { icon: '🌀', visual: 'mobility', name: '關節活動', dose: '5 分' }
      ]
    }
  ];
}

// 休息日居家肌力：基礎 4 招 + 依 profile.injuries 附加對應防護動作。
// 傷別對照設定表單的 pill 值（none/ankle/knee/plantar/other）。
function restDayStrengthSteps(profile) {
  const steps = [
    { icon: '🏋️', title: '深蹲或分腿蹲', dose: '3×12', detail: '雙腳與肩同寬，臀部往後坐，膝蓋對齊腳尖；體力好可改分腿蹲，前後腳蹲低再站起。' },
    { icon: '🦶', title: '單腳提踵', dose: '2×15 / 邊', detail: '單腳站立緩慢墊起腳尖再放下，強化小腿與腳踝穩定，扶牆保持平衡即可。' },
    { icon: '🪵', title: '棒式 / 側棒式', dose: '3×30 秒', detail: '核心收緊，身體維持一直線；側棒式可加強髖外側與臀中肌穩定。' },
    { icon: '🌉', title: '臀橋', dose: '3×15', detail: '躺姿屈膝，臀部夾緊往上頂，頂點停 1 秒再放下，感受臀部而非下背出力。' }
  ];
  const injuries = Array.isArray(profile?.injuries) ? profile.injuries : [];
  if (injuries.includes('knee')) {
    steps.push({ icon: '🦵', title: '臀橋 + 股四頭離心蹲', dose: '2×12', detail: '膝蓋防護重點：放慢下蹲的離心階段，加強股四頭與臀部控制，減少跑者膝壓力。' });
  }
  if (injuries.includes('plantar')) {
    steps.push({ icon: '🦶', title: '小腿離心提踵 + 足底滾筒', dose: '2×12 + 60 秒', detail: '足底筋膜防護重點：單腳緩慢下放做離心提踵，再用網球或滾筒放鬆足底。' });
  }
  if (injuries.includes('ankle')) {
    steps.push({ icon: '🧍', title: '單腳平衡踝穩定', dose: '3×30 秒 / 邊', detail: '腳踝防護重點：單腳站立訓練本體感覺與踝關節穩定，不穩可扶牆輔助。' });
  }
  return steps;
}

function buildRestDayCard(dow, dateStr, profile, today, weekNum = 1) {
  const prevState = profile.dayState[(dow + 6) % 7];
  const nextState = profile.dayState[(dow + 1) % 7];
  const betweenRuns = prevState >= 1 && nextState >= 1;
  const hasInjury = !(profile.injuries || ['none']).includes('none');
  return {
    dow,
    dateStr,
    type: 'rest',
    isToday: dateStr === today,
    status: 'upcoming',
    task: betweenRuns ? '肌力 / 核心 + 恢復' : '主動恢復 / 完全休息',
    supportBlocks: buildSupportBlocks(betweenRuns ? 'strength' : 'recovery', hasInjury, profile, weekNum, dow)
  };
}

function attachCourseGuides(steps, type) {
  const warmupIndex = ['tempo', 'interval'].includes(type) ? 1 : 0;
  const cooldownIndex = type === 'long' ? 1 : 0;
  return (steps || []).map(step => {
    if (step.title === '熱身') return { ...step, guideKind: 'warmup', guideCourseIndex: warmupIndex };
    if (step.title === '收操') return { ...step, guideKind: 'cooldown', guideCourseIndex: cooldownIndex };
    return step;
  });
}

// Garmin 匯入不能只靠畫面文案反推。排課時即把主課拆成可執行的步驟，
// 特別是間歇／巡航／法特雷克的重複組，避免「4×400m」被誤當作單一主課。
function buildGarminWorkoutStructure(type, steps, km, target = '') {
  const sourceSteps = Array.isArray(steps) ? steps : [];
  const byTitle = (title) => sourceSteps.find((step) => step?.title === title) || {};
  const warmup = byTitle('熱身');
  const main = byTitle('主課');
  const cooldown = byTitle('收操');
  const minutes = (text, fallback) => {
    const match = String(text || '').match(/(\d+(?:\.\d+)?)\s*分/);
    return Math.max(60, Math.round(Number(match?.[1] || fallback) * 60));
  };
  const distance = (value, fallbackKm = 0) => {
    const match = String(value || '').match(/(\d+(?:\.\d+)?)\s*(?:km|公里)/i);
    const kmValue = Number(match?.[1] || fallbackKm);
    return Math.max(100, Math.round(kmValue * 1000));
  };
  const timed = (kind, title, text, fallbackMinutes, stepTarget = '') => ({
    kind, title,
    end: { type: 'time', value: minutes(text, fallbackMinutes), label: `${Math.round(minutes(text, fallbackMinutes) / 60)} 分` },
    target: stepTarget,
    detail: text || ''
  });
  const distanceStep = (kind, title, meters, detail, stepTarget = '') => ({
    kind, title,
    end: { type: 'distance', value: meters, label: `${(meters / 1000).toFixed(meters % 1000 ? 1 : 0)} km` },
    target: stepTarget,
    detail: detail || ''
  });
  const structure = [
    timed('warmup', '熱身', warmup.dose || warmup.detail, type === 'interval' ? 15 : 8)
  ];
  const mainDose = String(main.dose || '');
  const mainDetail = String(main.detail || '');
  const repeatMeters = mainDose.match(/(\d+)\s*[×xX]\s*(\d+(?:\.\d+)?)\s*m\b/i);
  const repeatKm = mainDose.match(/(\d+)\s*[×xX]\s*(\d+(?:\.\d+)?)\s*(?:km|公里)/i);
  const recoveryMinutes = mainDetail.match(/(?:組間|趟間|慢跑|恢復)[^。；;]*?(\d+(?:\.\d+)?)\s*分/);
  const recoverySeconds = mainDetail.match(/(?:組間|趟間|慢跑|恢復)[^。；;]*?(\d+)\s*秒/);
  const recoveryValue = recoverySeconds ? Number(recoverySeconds[1]) : Math.round(Number(recoveryMinutes?.[1] || 1.5) * 60);
  const repeat = (title, repetitions, intervalEnd, intervalTitle, recoveryEnd, detail, intervalTarget = target) => {
    structure.push({
      kind: 'repeat', title, repetitions,
      end: { type: 'reps', value: repetitions, label: `${repetitions} 組` },
      detail,
      children: [
        { kind: 'interval', title: intervalTitle, end: intervalEnd, target: intervalTarget, detail },
        { kind: 'recovery', title: '慢跑恢復', end: recoveryEnd, target: '', detail: '放慢並恢復呼吸，再開始下一組。' }
      ]
    });
  };

  if (type === 'interval' && repeatMeters) {
    const repetitions = Number(repeatMeters[1]);
    const meters = Number(repeatMeters[2]);
    repeat('間歇重複組', repetitions,
      { type: 'distance', value: meters, label: `${meters} m` }, '快段',
      { type: 'time', value: recoveryValue, label: `${recoveryValue} 秒` }, mainDetail);
  } else if (type === 'tempo' && repeatKm) {
    const repetitions = Number(repeatKm[1]);
    const meters = Math.round(Number(repeatKm[2]) * 1000);
    repeat('節奏重複組', repetitions,
      { type: 'distance', value: meters, label: `${Number(repeatKm[2])} km` }, '節奏段',
      { type: 'time', value: recoveryValue, label: `${Math.round(recoveryValue / 60)} 分` }, mainDetail);
  } else if (/(?:坡道|趟)/.test(mainDose) && /秒/.test(mainDose)) {
    const hill = mainDose.match(/(\d+)(?:[–-]\d+)?\s*趟\s*(\d+)(?:[–-]\d+)?\s*秒/);
    const repetitions = Number(hill?.[1] || 6);
    const seconds = Number(hill?.[2] || 60);
    repeat('坡道重複組', repetitions,
      { type: 'time', value: seconds, label: `${seconds} 秒` }, '上坡快段',
      { type: 'time', value: 90, label: '90 秒' }, mainDetail, 'RPE 7–8');
  } else if (/快跑\s*\d+\s*分\s*\+\s*慢跑\s*\d+\s*分/.test(mainDetail)
    || /\d+\s*分快\s*\/\s*\d+\s*分慢/.test(mainDose)) {
    const fartlek = mainDetail.match(/快跑\s*(\d+)\s*分\s*\+\s*慢跑\s*(\d+)\s*分/)
      || mainDose.match(/(\d+)\s*分快\s*\/\s*(\d+)\s*分慢/);
    const repetitions = Number(mainDose.match(/(\d+)(?:[–-]\d+)?\s*(?:段|組)/)?.[1] || 3);
    const fastSeconds = Number(fartlek?.[1] || 3) * 60;
    const slowSeconds = Number(fartlek?.[2] || 2) * 60;
    repeat('變速重複組', repetitions,
      { type: 'time', value: fastSeconds, label: `${fastSeconds / 60} 分` }, '快段',
      { type: 'time', value: slowSeconds, label: `${slowSeconds / 60} 分` }, mainDetail);
  } else {
    const mainKm = Number(mainDose.match(/(\d+(?:\.\d+)?)\s*(?:km|公里)/i)?.[1] || km);
    structure.push(distanceStep('main', '主課', distance(`${mainKm} km`, km), mainDetail, target));
    const strides = mainDose.match(/(\d+)\s*[×xX]\s*(\d+)\s*m\b/i);
    if (strides) {
      const repetitions = Number(strides[1]);
      const meters = Number(strides[2]);
      repeat('加速跑重複組', repetitions,
        { type: 'distance', value: meters, label: `${meters} m` }, '加速跑',
        { type: 'time', value: 45, label: '45 秒' }, mainDetail, target);
    }
  }
  structure.push(timed('cooldown', '收操', cooldown.dose || cooldown.detail, type === 'interval' ? 10 : 6));
  return structure;
}

function buildDayCard(dow, dateStr, type, km, profile, isDeload, isTaper, hasInjury, today, weekNum = 1, phaseName = 'build', focus = '', label = '') {
  const card = { dow, dateStr, type, km, isToday: dateStr === today, status: 'upcoming', isDeload, weekNum, phaseName, focus, label };
  const content = buildWorkoutContent(type, km, profile, phaseName, weekNum, isDeload, isTaper, focus, label);
  card.task = content.task;
  card.pace = content.paceSource === 'garmin' ? `${content.pace}（Garmin Z2 校正）` : content.pace;
  card.steps = attachCourseGuides(content.steps, type);

  const zones = hrZones(profile);
  card.hrTarget = type === 'easy'
    ? (focus === 'recovery'
      ? recoveryRunInstruction(profile).hrTarget
      : focus === 'aerobic'
        ? `HR ${zones.steadyLow}–${zones.steadyHigh}（穩定有氧）`
        : `HR ≤${zones.easyMax}（${easyZoneLabel()}）`)
    : type === 'long'
      ? longRunHrTarget(profile)
      : type === 'tempo'
        ? `HR ${zones.tempoLow}–${zones.tempoHigh}`
        : type === 'interval'
          ? `HR ${zones.intervalLow}–${zones.intervalHigh}`
          : '';
  card.workoutStructure = buildGarminWorkoutStructure(type, card.steps, km, [card.pace, card.hrTarget].filter(Boolean).join(' · '));
  if (type === 'long' && km >= 16) {
    card.fuelingNote = '補給演練：使用賽日會吃的早餐與水分策略；60 分鐘後每 35–40 分鐘小口補給，腸胃不適就停止並記錄。';
    card.task = `${card.task}｜補給演練：使用熟悉早餐與水分策略。`;
  }
  if (hasInjury && ['tempo', 'interval'].includes(type)) {
    card.injuryNote = '傷處（左腳等）當天有任何不穩或異樣 → 本課改輕鬆跑，當週退回上一級跑量。';
  } else if (hasInjury && type === 'long') {
    card.injuryNote = '長跑距離已為傷況保護版（下修 20%）；當天有任何不穩或異樣 → 提前結束，不硬撐里程。';
  } else if (profile.cadenceCaution && type === 'long') {
    card.injuryNote = '近期步頻偏低（跨步過大），長跑當天有意識拉高步頻、縮短步幅，降低受傷風險。';
  }
  if (dateStr && isHotSeasonDate(new Date(`${dateStr}T00:00:00`)) && ['easy', 'long', 'tempo', 'interval'].includes(type)) {
    card.heatNote = type === 'tempo' || type === 'interval'
      ? '高溫期：以心率與體感為準，配速 +20–40 秒/km 屬正常；超出心率上限就降速或縮短快段。'
      : focus === 'recovery'
        ? `高溫期：恢復跑守 ${recoveryRunInstruction(profile).hrTarget}，不守配速；超過 ${zones.recoveryMax} 就放慢，仍降不下來就走到 HR ≤${Math.max(0, zones.recoveryMax - 5)} 再跑。`
        : `高溫期：守心率不守配速（+20–40 秒/km 屬正常）；HR 超過 ${zones.easyMax + 5} 就走 1 分鐘再跑，長課帶水。`;
  }

  if (isDeload && type !== 'rest') {
    card.task = `${card.task} · 減量週`;
  } else if (isTaper && type !== 'rest') {
    card.task = `${card.task} · 賽前減量`;
  }
  return card;
}

function applyCourseSpacingGuard(days, profile, isDeload, isTaper, hasInjury, today, weekNum, phaseName) {
  const gapDays = (left, right) => Math.abs(Math.round((new Date(`${left.dateStr}T00:00:00`) - new Date(`${right.dateStr}T00:00:00`)) / 86400000));
  const qualityTypes = new Set(['tempo', 'interval']);
  const longDay = days.find((day) => day.type === 'long');
  let previousQuality = null;
  return days.map((day) => {
    if (!qualityTypes.has(day.type)) return day;
    const tooCloseToLong = longDay && gapDays(day, longDay) <= 1;
    const tooCloseToQuality = previousQuality && gapDays(day, previousQuality) <= 1;
    if (!tooCloseToLong && !tooCloseToQuality) {
      previousQuality = day;
      return day;
    }
    const reason = tooCloseToLong
      ? '品質課與長跑相隔不足一天，已自動改為恢復跑，保留下一次品質課的完成品質。'
      : '兩堂品質課相隔不足一天，後一堂已自動改為恢復跑，避免連續高負荷。';
    const recovery = buildDayCard(day.dow, day.dateStr, 'easy', Math.max(3, Math.round((day.km || 0) * 0.85 * 10) / 10), profile, isDeload, isTaper, hasInjury, today, weekNum, phaseName, 'recovery', '恢復保護');
    recovery.recoveryProtection = reason;
    return recovery;
  });
}

function buildWeekDays(profile, trainDows, longDow, otherDows, targetKm, isDeload, isTaper, hasInjury, weekNum, startDate, phaseName, readiness = {}) {
  const days = [];
  const weekStart = new Date(startDate);
  // 週一為每週第一天
  weekStart.setDate(startDate.getDate() + (weekNum - 1) * 7 - ((startDate.getDay() + 6) % 7));
  const numTrain = trainDows.length;
  const level = profile.fitnessLevel || 'intermediate';
  const isEarlyBeginner = level === 'beginner' && weekNum <= 4;
  let otherTypes = buildWorkoutPattern(profile, numTrain, weekNum, phaseName, isDeload, hasInjury, isEarlyBeginner, weekStart, readiness);
  if (hasInjury) {
    // 傷況保護：間歇（衝擊最大）降成節奏跑，節奏跑保留；卡片會附「當天不穩就改輕鬆跑」提醒
    otherTypes = otherTypes.map(session => session.type === 'interval'
      ? { ...session, type: 'tempo', focus: 'steady', label: '節奏跑（傷況保護版）' }
      : session);
  } else if (readiness.routine) {
    // 免賽日例行維持只保留輕量節奏刺激，不排間歇。
    otherTypes = otherTypes.map(session => session.type === 'interval'
      ? { ...session, type: 'tempo', focus: 'steady', label: '輕量節奏跑' }
      : session);
  }

  let otherIdx = 0;
  const today = todayStr();
  let longKm = profile.dayState.includes(2)
    ? calcLongRunKm(targetKm, numTrain, profile.maxLongRunMins, profile.easyPaceSec, isTaper, profile.goal)
    : 0;
  // 傷況保護：長跑對關節/組織衝擊最大，優先降階，不只降間歇
  if (hasInjury && longKm > 0) longKm = Math.round(longKm * 0.8 * 10) / 10;

  // 休息日居家肌力：一週最多排 2 天（依序取前兩個休息日），減量週維持完全休息。
  let restStrengthCount = 0;
  for (let offset = 0; offset < 7; offset++) {
    const dow = (offset + 1) % 7; // 一、二、三、四、五、六、日
    const date = new Date(weekStart);
    date.setDate(weekStart.getDate() + offset);
    const dateStr = localDateStr(date);
    if (profile.dayState[dow] === 2) {
      days.push(buildDayCard(dow, dateStr, 'long', longKm, profile, isDeload, isTaper, hasInjury, today, weekNum, phaseName));
    } else if (profile.dayState[dow] === 1) {
      const session = otherTypes[otherIdx] || { type: 'easy', focus: 'aerobic', label: '穩定有氧' };
      otherIdx += 1;
      const km = calcWorkoutKm(session.type, targetKm, profile.goal, longKm, session.focus);
      days.push(buildDayCard(dow, dateStr, session.type, km, profile, isDeload, isTaper, hasInjury, today, weekNum, phaseName, session.focus, session.label));
    } else {
      const restDay = buildRestDayCard(dow, dateStr, profile, today, weekNum);
      if (!isTaper && restStrengthCount < 2) {
        restStrengthCount += 1;
        restDay.task = '休息＋居家肌力 15–20 分';
        restDay.steps = restDayStrengthSteps(profile);
      }
      days.push(restDay);
    }
  }

  const guarded = applyCourseSpacingGuard(days, profile, isDeload, isTaper, hasInjury, today, weekNum, phaseName);
  return readiness.routine
    ? capRoutineWeekVolume(guarded, targetKm, profile, { isDeload, hasInjury, today, weekNum, phaseName })
    : guarded;
}

// 例行週的每日里程合計必須 <= 週安全上限。calcWorkoutKm 的單堂下限與恢復保護的
// 3 km 下限在低量週（例如 2.2 km 復跑、1.6 km 減量、全休後 15 km）會讓實排超量，
// 所以在課卡與 Garmin 步驟產生後再依上限重新分配：上限撐不起每堂 2 km 時減少跑步
// 天數（保留長跑日與較長的課），其餘按比例收斂並無條件捨去到 0.1 km；被拿掉的
// 跑步日改為休息。重新分配的課一律重建課卡，Garmin 步驟距離跟著更新。
const ROUTINE_MIN_SESSION_KM = 2;
function routineRunDaysKm(days) {
  return Math.round((days || []).reduce((sum, day) => sum + (day?.type === 'rest' ? 0 : Math.max(0, Number(day?.km) || 0)), 0) * 10) / 10;
}

// Garmin 結構化步驟的距離（公尺）：距離步驟加上重複組 × 組數，時間步驟不計。
function garminStepMeters(steps) {
  return (Array.isArray(steps) ? steps : []).reduce((sum, step) => {
    if (!step || typeof step !== 'object') return sum;
    const own = step.end?.type === 'distance' ? Math.max(0, Number(step.end.value) || 0) : 0;
    const repeats = step.kind === 'repeat' ? Math.max(1, Number(step.repetitions) || 1) : 1;
    return sum + own + garminStepMeters(step.children) * repeats;
  }, 0);
}

function routineGarminMeters(days) {
  return (days || []).reduce((sum, day) => sum + (day?.type === 'rest' ? 0 : garminStepMeters(day?.workoutStructure)), 0);
}

function routineWeekWithinCap(days, capKm) {
  const cap = Math.max(0, Number(capKm) || 0);
  return routineRunDaysKm(days) <= cap + 1e-9 && routineGarminMeters(days) <= Math.round(cap * 1000);
}

// 每日里程合計與 Garmin 步驟總距離（公尺）都必須 <= 週上限。先依日里程分配，
// 再逐日核對 Garmin 距離：步驟超出當日距離的課改成同距離的輕鬆跑，仍超量就從
// 最長的課每次扣 0.1 km，直到兩個合計都落在上限內。
function capRoutineWeekVolume(days, capKm, profile, context) {
  const ctx = context || {};
  const cap = Math.max(0, Number(capKm) || 0);
  if (routineWeekWithinCap(days, cap)) return days;
  const allocated = allocateRoutineWeekVolume(days, cap, profile, ctx);
  return enforceRoutineGarminCap(allocated, cap, profile, ctx);
}

function enforceRoutineGarminCap(days, cap, profile, ctx) {
  const capMeters = Math.round(cap * 1000);
  const today = ctx.today || todayStr();
  const rebuild = (day, type, km, focus, label) => {
    if (!(km > 0)) {
      const rest = buildRestDayCard(day.dow, day.dateStr, profile, today, ctx.weekNum);
      rest.routineVolumeCap = true;
      return rest;
    }
    const card = buildDayCard(day.dow, day.dateStr, type, km, profile, Boolean(ctx.isDeload), false, Boolean(ctx.hasInjury), today, ctx.weekNum, ctx.phaseName, focus, label);
    if (day.recoveryProtection) card.recoveryProtection = day.recoveryProtection;
    card.routineVolumeCap = true;
    return card;
  };
  let result = days;
  for (let attempt = 0; attempt < 200 && !routineWeekWithinCap(result, cap); attempt++) {
    const runs = result.map((day, index) => ({ day, index })).filter(({ day }) => day.type !== 'rest');
    if (!runs.length) break;
    const overshoot = runs
      .map(({ day, index }) => ({ day, index, extra: garminStepMeters(day.workoutStructure) - Math.round((Number(day.km) || 0) * 1000) }))
      .filter((item) => item.extra > 0 && item.day.type !== 'easy')
      .sort((a, b) => b.extra - a.extra)[0];
    result = [...result];
    if (overshoot) {
      result[overshoot.index] = rebuild(overshoot.day, 'easy', Number(overshoot.day.km) || 0, 'aerobic', overshoot.day.label || '穩定有氧');
      continue;
    }
    const longest = runs.sort((a, b) => (Number(b.day.km) || 0) - (Number(a.day.km) || 0))[0];
    const km = Math.floor(((Number(longest.day.km) || 0) - 0.1) * 10 + 1e-9) / 10;
    result[longest.index] = rebuild(longest.day, longest.day.type, km, longest.day.focus, longest.day.label);
    if (routineGarminMeters(result) <= capMeters && routineRunDaysKm(result) <= cap + 1e-9) break;
  }
  return result;
}

function allocateRoutineWeekVolume(days, capKm, profile, context) {
  const ctx = context || {};
  const cap = Math.max(0, Number(capKm) || 0);
  const runIndexes = days.map((day, index) => (day?.type !== 'rest' ? index : -1)).filter((index) => index >= 0);
  if (!runIndexes.length || routineRunDaysKm(days) <= cap + 1e-9) return days;
  const keepCount = Math.min(runIndexes.length, Math.max(1, Math.floor(cap / ROUTINE_MIN_SESSION_KM)));
  const ranked = [...runIndexes].sort((a, b) => (Number(days[b].type === 'long') - Number(days[a].type === 'long'))
    || ((Number(days[b].km) || 0) - (Number(days[a].km) || 0)) || (a - b));
  const kept = new Set(ranked.slice(0, keepCount));
  const keptKm = [...kept].reduce((sum, index) => sum + Math.max(0, Number(days[index].km) || 0), 0);
  const scale = keptKm > 0 ? cap / keptKm : 0;
  // 單堂撐不到一般課表的份量時，一律改成輕鬆有氧，不留長跑或節奏的名目。
  const lowVolume = cap < keepCount * 4;
  const today = ctx.today || todayStr();
  return days.map((day, index) => {
    if (day.type === 'rest') return day;
    const km = kept.has(index) ? Math.floor(Math.max(0, Number(day.km) || 0) * scale * 10 + 1e-9) / 10 : 0;
    if (!(km > 0)) {
      const rest = buildRestDayCard(day.dow, day.dateStr, profile, today, ctx.weekNum);
      rest.routineVolumeCap = true;
      return rest;
    }
    const type = lowVolume ? 'easy' : day.type;
    const focus = lowVolume ? 'aerobic' : day.focus;
    const label = lowVolume ? '低量復跑' : day.label;
    const card = buildDayCard(day.dow, day.dateStr, type, km, profile, Boolean(ctx.isDeload), false, Boolean(ctx.hasInjury), today, ctx.weekNum, ctx.phaseName, focus, label);
    if (day.recoveryProtection) card.recoveryProtection = day.recoveryProtection;
    card.routineVolumeCap = true;
    return card;
  });
}

// ============================================================
// 免賽日例行維持：滾動 4 週循環
// ============================================================
// 沒有目標賽事時，課表不再以賽日倒數切 phase，而是以「生成日所在週」為錨點
// 無限滾動：每 4 週一循環，第 1–3 週有氧維持（85%／93%／100% 目標週量），
// 第 4 週減量（約 78%）。週次與日期沿用 buildWeekDays 的同一套錨點，所以
// 週報（教練）菜單照樣用 weekStart 覆蓋同日期的那一週。
const PLAN_MODE_RACE = 'race';
const PLAN_MODE_ROUTINE = 'routine';
const ROUTINE_CYCLE_WEEKS = 4;
// 今天所在週之後再預排 3 週，讓「本週＋未來 3 週」永遠有課。
const ROUTINE_LOOKAHEAD_WEEKS = 3;
const ROUTINE_MAX_WEEKS = 520;
const ROUTINE_CYCLE_FACTORS = Object.freeze({ 1: 0.85, 2: 0.93, 3: 1, 4: 0.78 });
const ROUTINE_MAX_WEEKLY_GROWTH = 1.1;

function isRoutinePlanMode(profile) {
  return profile?.planMode === PLAN_MODE_ROUTINE;
}

function routineCycleWeek(weekNum) {
  const n = Math.floor(Number(weekNum));
  if (!Number.isFinite(n) || n < 1) return 1;
  return ((n - 1) % ROUTINE_CYCLE_WEEKS) + 1;
}

// 畫面用的循環週次：localStorage／同步來的 routineCycleWeek 只接受整數 1–4，
// 其餘一律以週次重新推算，絕不把未驗證的值帶進 innerHTML。
function safeRoutineCycleWeek(week) {
  const stored = Number(week?.routineCycleWeek);
  if (Number.isInteger(stored) && stored >= 1 && stored <= ROUTINE_CYCLE_WEEKS) return stored;
  return routineCycleWeek(week?.weekNum);
}

// 例行課表的日期錨點；generatedAt 無效時不可讓 buildWeekDays 產出 NaN 日期。
function routineAnchorDate(profile) {
  const anchor = new Date(profile?.generatedAt || '');
  return Number.isNaN(anchor.getTime()) ? null : anchor;
}

// generatedAt 無效時正規化成有效的週一錨點並回寫：既有課表優先沿用第一週的週一
// （週次與日期才接得上），沒有可用日期才用今天所在週的週一。回傳是否有修正。
function normalizeRoutineAnchor(data, today = todayStr()) {
  if (!data?.profile || routineAnchorDate(data.profile)) return false;
  const firstDate = (data.plan || []).flatMap((week) => week?.days || []).map((day) => day?.dateStr).find((dateStr) => /^\d{4}-\d{2}-\d{2}$/.test(dateStr || '') && !Number.isNaN(new Date(`${dateStr}T00:00:00`).getTime()));
  const anchor = mondayOfWeek(`${firstDate || today}T00:00:00`);
  if (Number.isNaN(anchor.getTime())) return false;
  data.profile.generatedAt = `${localDateStr(anchor)}T00:00:00`;
  return true;
}

// 前一週的跑量：沒有前一週回傳 null（首週），有前一週但 0 km 回傳 0（全休週）。
function routinePreviousWeekKm(week) {
  if (!week) return null;
  const target = Number(week.targetKm);
  if (week.targetKm !== undefined && week.targetKm !== null && week.targetKm !== '' && Number.isFinite(target) && target >= 0) return target;
  const planned = (week.days || []).reduce((sum, day) => sum + (day?.type === 'rest' ? 0 : Math.max(0, Number(day?.km) || 0)), 0);
  return Math.round(planned * 10) / 10;
}

// 每週目標跑量：目標週量 × 循環係數。安全上限優先：
// - 首週（previousTargetKm 為 null／undefined）：以目前週跑量起步，不在第一週加量。
// - 前一週全休（0 km）：保守重啟，最多目標週量的一半，不直接跳回滿載。
// - 前一週有量：非減量週不超過前一週 ×1.1，減量週不超過前一週 ×0.8；
//   低量復跑（例如 2 km）也一樣，不會被最低跑量墊高而突破 10%。
function routineWeekTargetKm(profile, cycleWeek, previousTargetKm, startKm) {
  const rule = typeof goalRules === 'function' ? goalRules(profile) : (GOAL_RULES[profile?.goal] || GOAL_RULES.half);
  const currentKm = Math.max(0, Number(profile?.weeklyKm) || 0);
  const desiredKm = Number(profile?.routineWeeklyKm) > 0 ? Number(profile.routineWeeklyKm) : currentKm;
  const floorKm = profile?.goal === 'rehab' ? 4 : 8;
  const targetKm = Math.min(Math.max(desiredKm, floorKm), Number(rule?.maxWeeklyKm) || 200);
  const factor = ROUTINE_CYCLE_FACTORS[routineCycleWeek(cycleWeek)] || 1;
  const hasPrevious = previousTargetKm !== null && previousTargetKm !== undefined && previousTargetKm !== '';
  const previous = hasPrevious ? Number(previousTargetKm) : NaN;
  let km = targetKm * factor;
  if (hasPrevious && Number.isFinite(previous) && previous > 0) {
    const cap = factor < 0.8 ? previous * 0.8 : previous * ROUTINE_MAX_WEEKLY_GROWTH;
    // 無條件捨去到 0.1 km，確保四捨五入不會讓增量超過上限。
    return Math.max(0.1, Math.floor(Math.min(km, cap) * 10 + 1e-9) / 10);
  }
  if (hasPrevious) {
    // 前一週全休（0 km）或資料無法判讀：保守重啟。
    km = Math.min(km, targetKm * 0.5);
  } else {
    const startCap = Math.max(currentKm, floorKm);
    km = Math.min(km, Number(startKm) > 0 ? Math.min(startCap, Number(startKm)) : startCap);
  }
  if (!Number.isFinite(km) || km <= 0) km = floorKm * 0.5;
  return Math.round(Math.max(km, profile?.goal === 'rehab' ? 3 : 4) * 10) / 10;
}

function routineWeekCount(generatedAt, today = todayStr()) {
  const start = mondayOfWeek(generatedAt || Date.now());
  const now = mondayOfWeek(`${today}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(now.getTime())) return ROUTINE_CYCLE_WEEKS;
  const elapsed = Math.max(0, Math.round((now - start) / (7 * 86400000)));
  return Math.min(elapsed + 1 + ROUTINE_LOOKAHEAD_WEEKS, ROUTINE_MAX_WEEKS);
}

function routineTrainingDays(profile) {
  const dayState = Array.isArray(profile?.dayState) && profile.dayState.length === 7 ? profile.dayState : [0, 0, 0, 0, 0, 0, 0];
  const longDow = dayState.indexOf(2);
  const trainDows = dayState.map((s, i) => (s >= 1 ? i : -1)).filter(i => i >= 0).sort((a, b) => a - b);
  return { longDow, trainDows, otherDows: trainDows.filter(d => d !== longDow) };
}

function buildRoutineWeek(profile, weekNum, previousTargetKm, readiness = {}) {
  const cycleWeek = routineCycleWeek(weekNum);
  const isDeload = cycleWeek === ROUTINE_CYCLE_WEEKS;
  const targetKm = routineWeekTargetKm(profile, cycleWeek, previousTargetKm, readiness.startKm);
  const { longDow, trainDows, otherDows } = routineTrainingDays(profile);
  const hasInjury = !(profile.injuries || ['none']).includes('none');
  const startDate = routineAnchorDate(profile) || mondayOfWeek(`${todayStr()}T00:00:00`);
  // 第 1 週以有氧打底（不排品質課），第 2–3 週保留一堂輕量節奏。
  const phaseName = cycleWeek === 1 ? 'base' : 'maintain';
  return {
    weekNum,
    phase: phaseName,
    phaseLabel: isDeload ? '例行減量週' : cycleWeek === 1 ? '例行有氧打底' : '例行維持',
    isDeload,
    isTaper: false,
    targetKm,
    routine: true,
    routineCycleWeek: cycleWeek,
    planningNote: weekNum === 1 && readiness.reason ? readiness.reason : '',
    days: buildWeekDays(profile, trainDows, longDow, otherDows, targetKm, isDeload, false, hasInjury, weekNum, startDate, phaseName, { ...readiness, routine: true })
  };
}

function buildRoutinePlan(profile, today = todayStr()) {
  normalizeRoutineAnchor({ profile, plan: [] }, today);
  const totalWeeks = routineWeekCount(profile.generatedAt, today);
  const readiness = coachPlanningReadiness(profile);
  const plan = [];
  let previousTargetKm = null;
  for (let weekNum = 1; weekNum <= totalWeeks; weekNum++) {
    const week = buildRoutineWeek(profile, weekNum, previousTargetKm, weekNum === 1 ? readiness : { ...readiness, reason: '' });
    plan.push(week);
    previousTargetKm = week.targetKm;
  }
  return plan;
}

function routineWeekIsUntouched(week, today) {
  const days = week?.days || [];
  if (!days.length || days.some((day) => !day?.dateStr || day.dateStr <= today)) return false;
  if (days.some((day) => day.coachPlan || day.status === 'done' || day.status === 'missed' || day.isMakeup || day.raceReplacement || day.raceReplacementBase || day.safetyOverride || day.recoveryProtection)) return false;
  if (typeof canMutatePlanWeek === 'function') {
    try { if (!canMutatePlanWeek(week, 'align')) return false; } catch { return false; }
  }
  return true;
}

// 例行模式的滾動：補齊到「今天所在週＋3 週」，並把尚未開始、未被週報或賽事
// 鎖定的例行週，依前一週實際目標重新夾 10% 增量（例如週報排了低量復跑週，
// 下一個例行週不能從原本的維持量直接跳回去）。只動未來且未鎖定的週，
// 而且只降不升：週評估或校準已經降過的週不會被調回去，既有標記一律保留。
function extendRoutinePlanHorizon(data, today = todayStr()) {
  if (!data || !isRoutinePlanMode(data.profile) || !Array.isArray(data.plan)) return false;
  let changed = normalizeRoutineAnchor(data, today);
  if (!routineAnchorDate(data.profile)) return changed;
  const profile = data.profile;
  const plan = data.plan;
  const wanted = routineWeekCount(profile.generatedAt, today);
  const readiness = { ...coachPlanningReadiness(profile), reason: '' };
  for (let index = 1; index < plan.length; index++) {
    const week = plan[index];
    if (!week?.routine || !routineWeekIsUntouched(week, today)) continue;
    const previousKm = routinePreviousWeekKm(plan[index - 1]);
    const currentKm = Number(week.targetKm);
    const cappedKm = routineWeekTargetKm(profile, safeRoutineCycleWeek(week), previousKm, readiness.startKm);
    if (!Number.isFinite(currentKm)) continue;
    if (currentKm <= cappedKm + 0.05) {
      // 週目標沒超，但舊版存檔的每日課卡或 Garmin 步驟可能已超過自己的週目標：
      // 只把課卡收斂到週目標（只降不升），週目標、降載旗標與其他週標記都不動。
      if (routineWeekWithinCap(week.days, currentKm)) continue;
      const hasInjury = !(profile.injuries || ['none']).includes('none');
      plan[index] = {
        ...week,
        days: capRoutineWeekVolume(week.days, currentKm, profile, { isDeload: Boolean(week.isDeload), hasInjury, today, weekNum: week.weekNum, phaseName: week.phase })
      };
      changed = true;
      continue;
    }
    const rebuilt = buildRoutineWeek(profile, week.weekNum, previousKm, readiness);
    plan[index] = {
      ...week,
      ...rebuilt,
      isDeload: Boolean(week.isDeload || rebuilt.isDeload),
      planningNote: week.planningNote || rebuilt.planningNote
    };
    changed = true;
  }
  while (plan.length < wanted) {
    const weekNum = plan.length + 1;
    const lastDate = plan.at(-1)?.days?.at(-1)?.dateStr || '';
    const week = buildRoutineWeek(profile, weekNum, routinePreviousWeekKm(plan.at(-1)), readiness);
    // 舊資料的週次與日期若對不上，寧可不補也不要產生重疊或跳週的課表。
    if (lastDate && addDaysToDateStr(lastDate, 1) !== week.days[0]?.dateStr) break;
    plan.push(week);
    changed = true;
  }
  return changed;
}

function buildPlan(profile) {
  if (isRoutinePlanMode(profile)) return buildRoutinePlan(profile);
  const totalWeeks = calcWeeks(profile.targetDate, profile.generatedAt);
  const phases = buildPhases(profile.goal, totalWeeks);
  const rule = goalRules(profile);
  const plan = [];
  const hasInjury = !(profile.injuries || ['none']).includes('none');
  // Anchor every generated week to the same saved plan date. Using a fresh
  // clock value here caused stale/corrupt saved plans to retain overlapping
  // week cards after a rebuild.
  const startDate = new Date(profile.generatedAt || Date.now());
  const longDow = profile.dayState.indexOf(2);
  const trainDows = profile.dayState.map((s, i) => (s >= 1 ? i : -1)).filter(i => i >= 0).sort((a, b) => a - b);
  const otherDows = trainDows.filter(d => d !== longDow);
  const readiness = coachPlanningReadiness(profile);
  // 新手與恢復中的跑者不應因為共用的 8 km 下限而被迫跳量。
  const configuredStartKm = Number(profile.weeklyKm) || 8;
  const minimumStartKm = profile.goal === 'rehab' ? 4 : Math.min(8, configuredStartKm);
  let baseKm = Math.min(Math.max(readiness.startKm, minimumStartKm), rule.maxWeeklyKm);
  let previousTargetKm = 0;

  phases.forEach(phase => {
    for (let wi = 0; wi < phase.weeks; wi++) {
      const weekNum = plan.length + 1;
      const weeksToRace = totalWeeks - weekNum + 1;
      const isTaper = weeksToRace <= rule.taperWeeks;
      const isDeload = !isTaper && ((weekNum % 4 === 0 && weekNum < totalWeeks) || (weekNum === 1 && readiness.forceDeload));

      let targetKm = baseKm;
      if (isDeload) targetKm = baseKm * 0.8;
      else if (isTaper) {
        if (weeksToRace === 1) targetKm = Math.max(baseKm * 0.2, 8);
        else if (weeksToRace === 2) targetKm = baseKm * 0.5;
        else targetKm = baseKm * 0.7;
      }
      targetKm = Math.min(targetKm, rule.maxWeeklyKm);
      if (previousTargetKm && !isTaper) targetKm = Math.min(targetKm, previousTargetKm * 1.1);
      targetKm = Math.round(targetKm * 10) / 10;

      plan.push({
        weekNum,
        phase: phase.name,
        phaseLabel: phase.label,
        isDeload,
        isTaper,
        targetKm,
        planningNote: weekNum === 1 && readiness.reason ? readiness.reason : '',
        days: buildWeekDays(profile, trainDows, longDow, otherDows, targetKm, isDeload, isTaper, hasInjury, weekNum, startDate, phase.name, readiness)
      });
      previousTargetKm = targetKm;

      if (!isDeload && !isTaper) {
        baseKm = Math.min(baseKm * (1 + rule.weeklyGrowth * readiness.growthMultiplier), rule.maxWeeklyKm);
      }
    }
  });

  return plan;
}

// ============================================================
// 滾動校準：每次教練資料更新，用 Garmin 實跑重排未來週
// ============================================================
// 爬升明顯的跑步，同樣心率下配速本來就會變慢，不是體能退步——
// 拿這種跑步去跟平地配速比較會誤判，校準前先濾掉。
// ============================================================
// 週期自適應：教練寫的是形狀，數字由實跑決定
// ============================================================
// 教練目標.json 的 22 週週期是開課時一次寫死的，跑者實際跑成什麼樣不會回饋到
// 後面的階段——練得比預期好只能靠 ±25% 微調，練得差則整份表都偏高。這裡保留
// 教練的階段名稱、順序與形狀（成長率、降載位置、長跑佔比），只重算數字，並且
// 只動「還沒開始」的階段。所有調整都夾在安全上限內，資料不足就原封不動。
const ADAPTIVE_PERIODIZATION = Object.freeze({
  maxWeeklyGrowth: 0.1,      // 單週增幅上限
  maxPeakOverrun: 1.1,       // 不得超過教練原訂尖峰的 110%
  minOfPlanned: 0.7,         // 也不得把整份計畫縮到原訂的 70% 以下
  maxLongRunShare: 0.4,      // 長跑不超過週量 40%
  minBaselineWeeks: 3        // 少於 3 週實跑資料就不重算
});

function parsePhaseVolume(km) {
  const raw = String(km || '');
  const values = (raw.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(Number.isFinite);
  if (!values.length) return null;
  const separator = raw.includes('→') ? '→' : raw.includes('–') ? '–' : raw.includes('-') ? '-' : '';
  return { values, separator, peak: Math.max(...values) };
}

function formatPhaseVolume(values, separator) {
  const rounded = values.map((value) => Math.round(value));
  // 起訖被夾到同一個數字時就不要再寫成「28–28」，那看起來像壞掉的區間。
  if (!separator || rounded.length < 2 || rounded[0] === rounded[1]) return String(rounded.at(-1));
  return rounded.slice(0, 2).join(separator);
}

function phaseLongRunKm(focus) {
  const match = String(focus || '').match(/長跑\s*(\d+(?:\.\d+)?)(?:\s*[→–-]\s*(\d+(?:\.\d+)?))?/);
  if (!match) return 0;
  return Math.max(Number(match[1]) || 0, Number(match[2]) || 0);
}

// 長跑數字寫在 focus 敘述裡（「長跑 10→14 km @E…」）。只換數字，其餘教練文字
// 一字不動——那是教練要跑者注意的重點，不是我們可以改寫的東西。
function rewritePhaseLongRun(focus, factor) {
  const text = String(focus || '');
  return text.replace(/長跑\s*(\d+(?:\.\d+)?)(\s*[→–-]\s*(\d+(?:\.\d+)?))?/, (match, first, rangePart, second) => {
    // 無條件捨去：長跑佔週量的上限是硬性安全條件，四捨五入會讓它剛好超出。
    const scale = (value) => Math.max(1, Math.floor(Number(value) * factor));
    return second ? `長跑 ${scale(first)}${rangePart.replace(/\d+(?:\.\d+)?/, '')}${scale(second)}` : `長跑 ${scale(first)}`;
  });
}

// 基準是「最近幾週真的跑了多少」的中位數，不是課表目標。用中位數是因為單週
// 出差或生病造成的凹陷不該把整個後段計畫拉低。
function adaptiveVolumeBaseline() {
  const trend = Array.isArray(coachReviewData?.trend) ? coachReviewData.trend : [];
  const today = todayStr();
  const completed = trend.filter((entry) => entry.week < today && Number(entry.km) > 0).slice(-4);
  if (completed.length < ADAPTIVE_PERIODIZATION.minBaselineWeeks) return null;
  const values = completed.map((entry) => Number(entry.km)).sort((left, right) => left - right);
  const median = values[Math.floor(values.length / 2)];
  return { median: Math.round(median * 10) / 10, weeks: completed.length };
}

function adaptCoachPeriodization(phases) {
  if (!Array.isArray(phases) || !phases.length) return phases || [];
  const baseline = adaptiveVolumeBaseline();
  if (!baseline) return phases;
  const today = todayStr();
  const rule = goalRules(appData?.profile);
  // 用「目前階段的計畫水準」和實跑基準比，得到一個落差比，再把這個比例平移到
  // 所有未來階段。逐階段各自重算會複利：起點稍高就一路頂到天花板，連降載都
  // 被抬起來，教練原本設計的節奏（低點、尖峰位置）就消失了。
  const currentPhase = [...phases].reverse().find((phase) => phase.start <= today);
  const currentPlanned = parsePhaseVolume(currentPhase?.km)?.values.at(-1);
  if (!currentPlanned) return phases;
  // 恢復訊號或主觀體感亮紅燈時只能下修、不能上調：這時候照實跑往上帶，等於
  // 把「跑者硬撐出來的里程」誤讀成「跑者可以再加更多」。
  const recoveryStrained = typeof recoverySignalStatus === 'function' ? recoverySignalStatus()?.strained : false;
  const effortStrained = typeof recentEasyRunStrain === 'function' ? recentEasyRunStrain()?.overreaching : false;
  const growthAllowed = !recoveryStrained && !effortStrained;
  const rawRatio = baseline.median / currentPlanned;
  const growthCeiling = growthAllowed ? ADAPTIVE_PERIODIZATION.maxPeakOverrun : 1;
  const ratio = Math.min(growthCeiling, Math.max(ADAPTIVE_PERIODIZATION.minOfPlanned, rawRatio));
  // 差距在 3% 以內就不要動課表：那是量測噪音，不是趨勢。
  if (Math.abs(ratio - 1) < 0.03) return phases;
  const shiftLabel = `${ratio > 1 ? '上調' : '下修'} ${Math.abs(Math.round((ratio - 1) * 100))}%`;
  return phases.map((phase) => {
    const parsed = parsePhaseVolume(phase.km);
    // 過去與進行中的階段是既成事實；賽前減量與比賽週由教練依賽事決定，不平移。
    if (!parsed || phase.start <= today || /減量|比賽|taper/i.test(`${phase.phase} ${phase.focus || ''}`)) return phase;
    const nextValues = parsed.values.map((value) => Math.min(rule.maxWeeklyKm, value * ratio));
    const weeklyKm = nextValues.at(-1);
    // 長跑同比平移，再夾一次「不得超過週量 40%」——週量下修時長跑也要跟著下修，
    // 否則單日負荷佔比會被動變高，那是最容易受傷的組合。
    const plannedLongKm = phaseLongRunKm(phase.focus);
    const longRunFactor = plannedLongKm > 0
      ? Math.min(ratio, (weeklyKm * ADAPTIVE_PERIODIZATION.maxLongRunShare) / plannedLongKm)
      : ratio;
    const adapted = {
      ...phase,
      km: formatPhaseVolume(nextValues, parsed.separator),
      focus: rewritePhaseLongRun(phase.focus, longRunFactor),
      adaptiveNote: `最近 ${baseline.weeks} 週實跑中位 ${baseline.median} km，對照目前階段計畫 ${currentPlanned} km，整份後續課表${shiftLabel}（教練原訂 ${phase.km} km）${growthAllowed ? '' : '；恢復訊號未達標，只還原基準不加量'}`
    };
    return adapted.km === String(phase.km) && adapted.focus === phase.focus ? phase : adapted;
  });
}

// ============================================================
// 課表變更的單一權威
// ============================================================
// 「誰可以改哪一週、哪一天」原本散在滾動校準、課表對齊、提前排課、出發前調整
// 各自的 if 條件裡，實際勝負靠 init／render 的呼叫順序決定——改一處就可能讓另一
// 處把課表洗掉（2026-07-26 的提前排課被校準覆蓋就是這樣來的）。所有寫入端一律
// 先問這裡，規則只有這一份。
//
// 來源優先序（高→低）：safety > race > coach > calibration / align / advisory
function planDayLockReason(day, source, today = todayStr()) {
  if (!day) return '沒有可變更的課程';
  if (source === 'safety') return '';
  if (day.status === 'done') return '課程已完成';
  if (day.dateStr && day.dateStr < today) return '過去的課表不再回寫';
  if (day.isMakeup) return '補跑安排由完成紀錄決定';
  const recoveryWeek = source === 'coach' && typeof hasDatedCoachRecovery === 'function'
    ? (appData.plan || []).find((week) => (week.days || []).some((item) => item.dateStr === day.dateStr)) : null;
  const confirmedRecovery = recoveryWeek && hasDatedCoachRecovery(day, recoveryWeek);
  if ((day.raceReplacement || day.raceReplacementBase) && source !== 'race' && !confirmedRecovery) return '已報名賽事與賽前後安排是硬約束';
  if (day.status === 'missed' && source !== 'coach') return '課程已標記跳過';
  if ((day.safetyOverride || day.recoveryProtection) && source !== 'coach') return '恢復保護中';
  return '';
}

function canMutatePlanDay(day, source, today = todayStr()) {
  return !planDayLockReason(day, source, today);
}

// 回傳鎖定代碼而非句子：呼叫端要能分辨「過去週」與「教練處方週」，因為後者
// 仍要以處方管線承接降量，前者則是完全不動。
function planWeekLockCode(week, source) {
  if (!week) return 'missing-week';
  if (source === 'safety' || source === 'coach') return '';
  if (source === 'calibration' && Number(week.weekNum) <= currentWeek) return 'past-week';
  if (coachPrescriptionLocksWeek(week)) return 'coach-prescription';
  return '';
}

function canMutatePlanWeek(week, source) {
  return !planWeekLockCode(week, source);
}

// 提前排課寫入的是教練週期處方，沒有週報手動菜單（nextWeek.menu）。只認菜單的話，
// 滾動校準會把已排定的教練週整個重建掉，跑者隔天一開啟就看到非教練版課表。
function weekHasCoachPeriodization(week) {
  return (week?.days || []).some((day) => day?.coachPlan?.source === 'coach-periodization');
}

// `coachPlan: true` 是早期真人手寫教練課表的持久標記；之後才新增
// `coach-periodization` 與 `garmin-autopilot` 物件來源。三者都是已寫入的
// 決策，不能在計畫重建時被當成一般課表洗掉。
function weekHasStoredCoachPlan(week) {
  return (week?.days || []).some((day) => Boolean(day?.coachPlan));
}

function coachPrescriptionLocksWeek(week) {
  return (coachWeekMatches(week) && coachDaysForWeek(week).length > 0) || weekHasStoredCoachPlan(week);
}

// 降載仍要生效，但必須走教練處方管線當成限制條件，不能退回一般課表產生器。
function garminCalibrationConstraints(factor) {
  const autopilot = coachReviewData?.autopilot?.status === 'ready' ? coachReviewData.autopilot : null;
  const qualityMode = autopilot?.decision === 'deload' ? (autopilot.qualityMode || 'keep') : 'keep';
  return { factor, qualityMode: qualityMode === 'skip' ? 'keep' : qualityMode, removeQuality: qualityMode === 'skip' };
}

// Garmin 的訓練負荷沒有跨使用者可共用的絕對門檻，因此只和自己的近期基準比較。
// 單趟高 TE 不會擅自降載；必須同時看見負荷連續上升與高強度效果，才下修未來週。
function garminLoadDecision(runs = []) {
  const validRuns = runs.filter((run) => Number(run.trainingLoad) > 0).slice(-6);
  if (validRuns.length < 3) {
    return { factor: 1, status: 'insufficient', message: 'Garmin 訓練負荷資料未滿 3 趟，暫不以單次數值調整課表。' };
  }
  const average = (items, field) => {
    const values = items.map((item) => Number(item[field])).filter((value) => Number.isFinite(value) && value > 0);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  };
  const recent = validRuns.slice(-3);
  const previous = validRuns.slice(-6, -3);
  const recentLoad = average(recent, 'trainingLoad');
  const previousLoad = average(previous, 'trainingLoad');
  const aerobicTe = average(recent, 'aerobicTe');
  const anaerobicTe = average(recent, 'anaerobicTe');
  if (!previousLoad) {
    return { factor: 1, status: 'baseline', recentLoad, aerobicTe, anaerobicTe, message: `已建立近 3 趟平均負荷 ${Math.round(recentLoad)} 的個人基準；累積到前後兩組資料後才會判定是否降載。` };
  }
  const loadRatio = recentLoad / previousLoad;
  const highEffect = (aerobicTe || 0) >= 3.8 || (anaerobicTe || 0) >= 2.5;
  if (loadRatio >= 1.2 && highEffect) {
    const factor = loadRatio >= 1.4 || (aerobicTe || 0) >= 4.5 || (anaerobicTe || 0) >= 3.5 ? 0.8 : 0.9;
    return {
      factor,
      status: 'reduce',
      recentLoad,
      previousLoad,
      aerobicTe,
      anaerobicTe,
      message: `近 3 趟平均負荷 ${Math.round(recentLoad)} 較前 3 趟增加 ${Math.round((loadRatio - 1) * 100)}%，且訓練效果偏高；下週跑量下修 ${Math.round((1 - factor) * 100)}%。`
    };
  }
  return { factor: 1, status: 'steady', recentLoad, previousLoad, aerobicTe, anaerobicTe, message: `近 3 趟平均負荷 ${Math.round(recentLoad)}（前 3 趟 ${Math.round(previousLoad)}），未達降載條件；下週維持原課表。` };
}

function recordGarminAnalysisSnapshot(signature, reasons) {
  const history = Array.isArray(appData.garminAnalysisHistory) ? appData.garminAnalysisHistory : [];
  const summary = reasons.join('；');
  if (!summary) return;
  // 校準每天都會重跑一次，signature 含當天日期所以永遠是新的；只比對 signature
  // 會讓教練面板堆出一整排一字不差的判讀。結論沒變就不留新快照——真人教練
  // 不會每天把同一句話再講一遍。
  if (history.some((item) => item?.signature === signature) || history.at(-1)?.summary === summary) return;
  history.push({ date: todayStr(), signature, summary });
  appData.garminAnalysisHistory = history.slice(-20);
}

function autoRecalibratePlan() {
  if (!coachReviewData?.updatedAt || !appData.profile || !Array.isArray(appData.plan) || !appData.plan.length) return null;
  const cadencePolicy = COACH_SIGNAL_POLICY.cadence;
  const today = todayStr();
  const reviewWeek = appData.plan.find((week) => week.weekNum === currentWeek) || [...appData.plan]
    .filter((week) => (week.days || []).every((day) => !day.dateStr || day.dateStr < today))
    .sort((a, b) => b.weekNum - a.weekNum)[0];
  if (!reviewWeek) return null;
  const calibrationRuns = Array.isArray(coachReviewData.analyticsRuns) && coachReviewData.analyticsRuns.length ? coachReviewData.analyticsRuns : (coachReviewData.runs || []);
  const completedRuns = calibrationRuns.filter((run) => run.date <= today).slice(-14);
  const calibrationSignature = [
    `week:${reviewWeek.weekNum}:as-of:${today}:cadence-policy:${cadencePolicy.minPassingSpm}`,
    ...completedRuns.map((run) => [run.activityId || '', run.date || '', run.km || '', run.qualityPace || run.pace || '', run.qualityHr || run.hr || '', run.temperatureC || '', run.trainingLoad || '', run.aerobicTe || '', run.anaerobicTe || '', run.cadence || '', run.vo2max || ''].join(':'))
  ].join('|');
  if (appData.recalibratedFor === calibrationSignature) return null;
  const profile = appData.profile;
  const plan = appData.plan;
  const beforePlan = futurePlanSnapshot();
  const rule = goalRules(profile);

  // 1. 跑量校準：最近完整週實跑 vs 課表目標
  const trend = Array.isArray(coachReviewData.trend) ? coachReviewData.trend.slice(-3) : [];
  // 全程實跑與主課處方範圍不同；不可因熱身收操里程較多就自動加量或降量。
  let volumeFactor = 1;

  const reasons = [];
  const loadDecision = garminLoadDecision(completedRuns);
  if (loadDecision.factor < 1) {
    volumeFactor = Math.min(volumeFactor, loadDecision.factor);
    reasons.push(loadDecision.message);
  }

  // 1b. 疲勞徵兆提前恢復週：deload 原本只按 weekNum % 4 排，週數沒到就算 Garmin
  // 已經偵測到跑量拉升過快也不會提前休息。用 autopilot 的 ramp 判斷提前插一週恢復。
  const nextWeek = plan.find((w) => w.weekNum === currentWeek + 1);
  let forcedDeload = false;
  if (nextWeek && !nextWeek.isTaper && !nextWeek.isDeload && !coachPrescriptionLocksWeek(nextWeek) && coachReviewData.autopilot?.decision === 'deload') {
    nextWeek.isDeload = true;
    nextWeek.targetKm = Math.round(nextWeek.targetKm * 0.8 * 10) / 10;
    forcedDeload = true;
    reasons.push('Garmin 偵測近期跑量拉升過快，下週提前排入恢復週（未到原定第 4 週排程）');
  }

  // 2. 質量配速校準：最近 T 區實跑中位 vs 課表節奏配速
  let tempoDelta = 0;
  try {
    const zones = hrZones(profile);
    const qualityRuns = (typeof coachRunRecords === 'function' ? coachRunRecords() : [])
      .slice(-14)
      .filter((run) => run.hr >= zones.tempoLow - 2 && run.hr <= zones.tempoHigh + 2 && run.paceSeconds > 0 && isCalibrationSafeRun(run));
    if (qualityRuns.length >= 2) {
      const paces = qualityRuns.map((run) => heatAdjustedPaceSec(run)).sort((a, b) => a - b);
      const median = paces[Math.floor(paces.length / 2)];
      const diff = profile.tempoPaceSec - median; // 正值＝實跑比課表快
      if (diff > 8) tempoDelta = -Math.min(Math.round(diff / 2), 10);       // 穩定偏快 → 下修（半步、封頂 10 秒）
      else if (diff < -15) tempoDelta = Math.min(Math.round(-diff / 2), 15); // 穩定偏慢 → 上修
      if (tempoDelta) {
        profile.tempoPaceSec += tempoDelta;
        // interval/tempo 維持跟 deriveQualityPaces 一致的比例關係（0.975/1.03），
        // 不用固定 22 秒間隔加 180 秒地板——那對配速差很多的跑者會失真。
        profile.intervalPaceSec = Math.round(profile.tempoPaceSec * (0.975 / 1.03));
        reasons.push(`節奏跑配速${tempoDelta < 0 ? '提升' : '放鬆'} → ${secToPace(profile.tempoPaceSec)}/km`);
      }
    }
  } catch (err) { /* 資料不足時跳過 */ }

  // 2b. 輕鬆跑(Z2)配速校準：最近 Z2 心率區間實跑中位 vs 課表輕鬆配速
  // 同一個心率上限跑得比課表配速快，代表有氧效率真的提升了，不是硬撐（硬撐由 autoPaceCalibration() 的 RPE 邏輯處理）
  let easyDelta = 0;
  try {
    const zones = hrZones(profile);
    const easyRuns = (typeof coachRunRecords === 'function' ? coachRunRecords() : [])
      .slice(-14)
      .filter((run) => run.hr > 0 && run.hr <= zones.easyMax && run.paceSeconds > 0 && isCalibrationSafeRun(run));
    if (easyRuns.length >= 3) {
      const paces = easyRuns.map((run) => heatAdjustedPaceSec(run)).sort((a, b) => a - b);
      const median = paces[Math.floor(paces.length / 2)];
      const diff = profile.easyPaceSec - median; // 正值＝實跑比課表快
      if (diff > 10) easyDelta = -Math.min(Math.round(diff / 2), 15);        // 穩定偏快(同心率) → 下修（進步）
      else if (diff < -20) easyDelta = Math.min(Math.round(-diff / 2), 15); // 穩定偏慢 → 上修
      if (easyDelta) {
        profile.easyPaceSec += easyDelta;
        profile.easyPace = secToPace(profile.easyPaceSec);
        // VO2max 趨勢上升可以佐證「配速變快是真的變強」，不是巧合或量測誤差
        let vo2Note = '';
        if (easyDelta < 0) {
          const avg = (values) => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
          const withVo2 = (typeof coachRunRecords === 'function' ? coachRunRecords() : [])
            .filter((run) => Number(run.vo2max) > 0)
            .map((run) => Number(run.vo2max));
          if (withVo2.length >= 6) {
            const recentVo2 = avg(withVo2.slice(-3));
            const priorVo2 = avg(withVo2.slice(-6, -3));
            if (recentVo2 && priorVo2 && recentVo2 - priorVo2 >= 1) {
              vo2Note = `（VO₂ Max 同步從 ${priorVo2.toFixed(1)} 升到 ${recentVo2.toFixed(1)}，佐證是真的變強）`;
            }
          }
        }
        reasons.push(`輕鬆跑(Z2)配速${easyDelta < 0 ? '提升' : '放鬆'} → ${secToPace(profile.easyPaceSec)}/km${vo2Note}`);
      }
    }
  } catch (err) { /* 資料不足時跳過 */ }

  // 2c. 心率上限自動校正：Garmin 每筆跑步都有測到的當次最高心率，
  // 比目前設定的 maxHr 高就代表原本設定偏低——只上修，不因為「最近沒再測到更高」就往下調。
  let maxHrDelta = 0;
  try {
    const allRuns = typeof coachRunRecords === 'function' ? coachRunRecords() : [];
    const observedMaxHr = Math.round(Math.max(0, ...allRuns.map((run) => Number(run.maxHr) || 0)));
    const currentMaxHr = Number(profile.maxHr) || 0;
    if (observedMaxHr > 0 && observedMaxHr > currentMaxHr) {
      maxHrDelta = observedMaxHr - currentMaxHr;
      profile.maxHr = observedMaxHr;
      reasons.push(`心率上限依 Garmin 實測更新 → ${observedMaxHr} bpm（原設定 ${currentMaxHr || '預設值'}）`);
    }
  } catch (err) { /* 資料不足時跳過 */ }

  // 2d. 步頻風險提示：長期步頻偏低（跨步過大）是常見的受傷風險因子。
  // 只採 Garmin 明確標記的主課段（qualityCadence），不以整筆活動平均步頻
  // 判讀，避免走路、熱身、收操或補給段把跑步步頻拉低。
  // 步頻是軟訊號，不像心率/配速那麼確定，所以只加提醒、不直接砍跑量。
  let cadenceCautionChanged = false;
  let cadenceEvidenceRuns = [];
  let cadenceAssessment = null;
  try {
    cadenceAssessment = coachCadenceAssessment();
    cadenceEvidenceRuns = cadenceAssessment.evidenceRuns;
    if (cadenceAssessment.sufficient) {
      const wasCaution = !!profile.cadenceCaution;
      const displayedCadence = cadenceAssessment.displayed;
      const isCaution = !cadenceAssessment.passed;
      profile.cadenceCaution = isCaution;
      if (isCaution !== wasCaution) {
        cadenceCautionChanged = true;
        reasons.push(isCaution
          ? `近 ${cadencePolicy.sampleRuns} 次有效跑步分圈平均步頻 ${displayedCadence} spm，未達 ${cadencePolicy.minPassingSpm} spm；長跑日保留步頻提醒`
          : `近 ${cadencePolicy.sampleRuns} 次有效跑步分圈平均步頻 ${displayedCadence} spm，已達 ${cadencePolicy.minPassingSpm} spm；取消步頻提醒`);
      }
    }
  } catch (err) { /* 資料不足時跳過 */ }

  // 2e. 賽事成績回饋校準：比賽是最準的體能測驗。找最近 21 天內「以賽代訓」日的
  // 同日 Garmin 實跑，用 Riegel 換算成目標距離等效配速。明顯變快 → 整組配速上修；
  // 明顯變慢 → 只小幅放鬆節奏配速（比賽受天氣與配速策略影響大，不激進下修）。
  let raceCalibrated = false;
  try {
    const raceDay = plan.flatMap((week) => week.days || [])
      .filter((day) => day.raceReplacement === 'race' && day.dateStr < today && daysSinceDate(day.dateStr) <= 21)
      // 受控階段檢測先留給教練綜合近期課表、心率、RPE 與恢復資料判讀，
      // 不讓單一賽果在背景自動改寫後續配速。
      .filter((day) => !coachRaceDirective(day.dateStr)?.deferCalibration)
      .sort((a, b) => b.dateStr.localeCompare(a.dateStr))[0];
    if (raceDay && appData.raceCalibratedFor !== raceDay.dateStr) {
      const raceRun = (typeof coachRunRecords === 'function' ? coachRunRecords() : [])
        .filter((run) => run.date === raceDay.dateStr && Number(run.km) >= 5 && run.paceSeconds > 0)
        .sort((a, b) => Number(b.km) - Number(a.km))[0];
      if (raceRun) {
        const goalDist = goalDistanceKm(profile);
        const impliedRacePace = raceRun.paceSeconds * Math.pow(goalDist / Number(raceRun.km), 0.07);
        const diff = profile.racePaceSec - impliedRacePace; // 正值＝實賽比目前基準快
        if (diff > 5) {
          profile.racePaceSec = Math.round(impliedRacePace);
          Object.assign(profile, deriveQualityPaces(profile.racePaceSec));
          raceCalibrated = true;
          // 賽果是比訓練中位數更強的訊號：同一輪若步驟 2 已調過節奏配速，以賽果為準，
          // 撤掉中間值的歷程訊息避免前後矛盾。
          if (tempoDelta) {
            const staleIndex = reasons.findIndex((text) => text.startsWith('節奏跑配速'));
            if (staleIndex >= 0) reasons.splice(staleIndex, 1);
            tempoDelta = 0;
          }
          reasons.push(`「${raceDay.raceName || '賽事'}」完賽 ${Number(raceRun.km).toFixed(1)} km @ ${secToPace(raceRun.paceSeconds)}/km，依實賽成績整組上修 → 比賽配速 ${secToPace(profile.racePaceSec)}、節奏 ${secToPace(profile.tempoPaceSec)}/km`);
        } else if (diff < -15 && !tempoDelta) {
          // tempoDelta 已於同輪調整時不再疊加，避免一次雙重放鬆
          const relax = Math.min(Math.round(-diff / 2), 12);
          profile.tempoPaceSec += relax;
          raceCalibrated = true;
          reasons.push(`「${raceDay.raceName || '賽事'}」成績低於目前基準（可能受天氣或配速策略影響），節奏配速先放鬆 ${relax} 秒觀察 → ${secToPace(profile.tempoPaceSec)}/km`);
        }
        appData.raceCalibratedFor = raceDay.dateStr;
      }
    }
  } catch (err) { /* 資料不足時跳過 */ }

  appData.recalibratedFor = calibrationSignature;
  const nextLongRun = plan.find((week) => week.weekNum === currentWeek + 1)?.days?.find((day) => day.type === 'long');
  if (profile.cadenceCaution && nextLongRun && cadenceAssessment?.displayed > 0) reasons.push(`近 ${cadencePolicy.sampleRuns} 次有效跑步分圈平均步頻 ${cadenceAssessment.displayed} spm 未達 ${cadencePolicy.minPassingSpm} spm，已套用到 ${nextLongRun.dateStr.slice(5).replace('-', '/')} 長跑的步頻提醒`);
  if (!reasons.length) reasons.push('本週 Garmin 實績已分析，未達需調整課表的門檻，未來週維持原安排');
  if (volumeFactor !== 1) reasons.unshift(`未來週跑量依實跑校準 → 目標量 ×${volumeFactor.toFixed(2)}`);

  // 3. 只重排未來週；過去週與本週不動（本週由教練課表覆蓋）
  const hasInjury = !profile.injuries.includes('none');
  const startDate = new Date(profile.generatedAt || Date.now());
  const longDow = profile.dayState.indexOf(2);
  const trainDows = profile.dayState.map((s, i) => (s >= 1 ? i : -1)).filter((i) => i >= 0).sort((a, b) => a - b);
  const otherDows = trainDows.filter((d) => d !== longDow);
  let coachLockedWeeks = 0;
  plan.forEach((week) => {
    const weekLock = planWeekLockCode(week, 'calibration');
    if (weekLock === 'past-week' || weekLock === 'missing-week') return;
    if (weekLock) {
      coachLockedWeeks += 1;
      // 教練週期處方週不重建課表；降量／品質降階改由同一份處方承接，
      // 這樣重新整理不會把提前排定的下一週洗回一般課表產生器的版本。
      if (weekHasCoachPeriodization(week) && volumeFactor !== 1 && typeof applyCoachPhaseScheduleForWeek === 'function') {
        applyCoachPhaseScheduleForWeek(week.weekNum, { record: false, constraints: garminCalibrationConstraints(volumeFactor) });
      }
      return;
    }
    const newTarget = Math.min(Math.round(week.targetKm * volumeFactor * 10) / 10, rule.maxWeeklyKm);
    week.targetKm = newTarget;
    // 保留賽事整合、完成狀態與恢復保護；哪些天不能被校準覆蓋一律由 gate 決定。
    const preserved = week.days.filter((day) => !canMutatePlanDay(day, 'calibration', today));
    const newDays = buildWeekDays(profile, trainDows, longDow, otherDows, newTarget, week.isDeload, week.isTaper, hasInjury, week.weekNum, startDate, week.phase, week.routine ? { routine: true } : {});
    newDays.forEach((day) => {
      const old = preserved.find((item) => item.dateStr === day.dateStr);
      if (old) Object.assign(day, old);
    });
    week.days = newDays;
  });
  if (!profile.cadenceCaution) {
    plan.flatMap((week) => week.days || []).forEach((day) => {
      if (String(day.injuryNote || '').startsWith('近期步頻偏低')) delete day.injuryNote;
    });
  }
  if (coachLockedWeeks) reasons.push(`${coachLockedWeeks} 個教練明確處方週維持原樣；自動校準只套用在未鎖定的後續課表`);
  const summary = { date: today, volumePct: Math.round(volumeFactor * 100), tempoDelta, easyDelta, forcedDeload, maxHrDelta, cadenceCautionChanged, raceCalibrated, reasons };
  appData.lastRecalibration = summary;
  recordGarminAnalysisSnapshot(calibrationSignature, reasons);
  if (volumeFactor !== 1 || tempoDelta || easyDelta || forcedDeload || maxHrDelta || cadenceCautionChanged || raceCalibrated) recordPlanChange(beforePlan, 'garmin', 'Garmin 實跑自動校準');
  saveData(appData);
  return summary;
}

// ============================================================
// PHASE 4：體能推估 + 目標週期銜接
// ============================================================
// A distance-equivalent reference requires a dated race entry and the full
// activity duration. Controlled events are not all-out race predictions.
function raceEvidenceProjection(profile, plan, runs, directives, today) {
  const targetKm = goalDistanceKm(profile);
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  if (!(targetKm > 0) || !Number.isFinite(todayMs)) return null;
  const raceDates = new Map();
  (directives || []).filter(item => item?.scheduled === true && item.date).forEach(item => raceDates.set(item.date, item));
  (plan || []).flatMap(week => week?.days || []).filter(day => day.raceReplacement === 'race' && day.dateStr).forEach(day => {
    if (!raceDates.has(day.dateStr)) raceDates.set(day.dateStr, { date: day.dateStr, name: day.raceName });
  });
  const candidates = (runs || []).filter(run => {
    const race = raceDates.get(run.date);
    const age = (todayMs - Date.parse(`${run.date}T00:00:00Z`)) / 86400000;
    const km = Number(run.km), minutes = Number(run.durationMin);
    const declaredKm = Number.parseFloat(String(race?.distance || ''));
    return race && !/恢復|休閒|陪跑/.test(String(race.role || '')) && Number.isFinite(age) && age >= 0 && age <= 90 && km >= 5 && km / targetKm >= 0.35 && km / targetKm <= 1.15
      && minutes > 0 && minutes * 60 / km >= 150 && minutes * 60 / km <= 1200
      && (!(declaredKm > 0) || Math.abs(km - declaredKm) / declaredKm <= 0.2);
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const sources = candidates.filter(run => candidates.filter(item => item.date === run.date).length === 1).slice(0, 5).map(run => {
    const seconds = Number(run.durationMin) * 60;
    return { date: run.date, km: Number(run.km), durationSec: seconds, name: raceDates.get(run.date)?.name || '已排定賽事',
      equivalentSec: Math.round(seconds * Math.pow(targetKm / Number(run.km), 1.06)) };
  });
  if (!sources.length) return null;
  const values = sources.map(source => source.equivalentSec).sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  const predictedFinishSec = Math.round(values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2);
  return { predictedFinishSec, predictedPace: predictedFinishSec / targetKm, sources };
}

function runningEvidence(runs, today) {
  const now = Date.parse(`${today}T00:00:00Z`);
  const valid = (runs || []).map(run => ({ ...run, age: (now - Date.parse(`${run.date}T00:00:00Z`)) / 86400000 }))
    .filter(run => Number.isFinite(run.age) && run.age >= 0 && run.age <= 365 && Number(run.km) > 0);
  const recent = valid.filter(run => run.age < 28);
  const previous = valid.filter(run => run.age >= 28 && run.age < 56);
  const longRecent = valid.filter(run => run.age < 56);
  const longest = list => list.reduce((best, run) => Number(run.km) > Number(best?.km || 0) ? run : best, null);
  const totalKm = list => list.reduce((sum, run) => sum + Number(run.km), 0);
  return { latestDate: valid.map(run => run.date).sort().at(-1) || null,
    recentCount: recent.length, recentKm: totalKm(recent), previousKm: previous.length ? totalKm(previous) : null,
    latestBlockLongest: longest(recent), previousBlockLongest: longest(previous),
    recentLongest: longest(longRecent), historicalLongest: longest(valid) };
}

// Experimental personal estimate: compare like-for-like easy-run pace before
// past long efforts and now. This is not a calibrated confidence interval.
function personalHalfEstimate(profile, runs, today) {
  const target = goalDistanceKm(profile);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (profile?.goal !== 'half' || target < 20 || target > 22 || !Number.isFinite(now)) return null;
  const seen = new Set();
  const valid = (runs || []).filter(run => {
    const km = Number(run.km), minutes = Number(run.durationMin);
    if (!run.date || !(km > 0) || !(minutes > 0) || minutes * 60 / km < 150 || minutes * 60 / km > 1200) return false;
    const key = run.activityId ? `id:${run.activityId}` : `${run.date}:${km}:${minutes}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const easyMax = Number(hrZones(profile)?.easyMax);
  if (!(easyMax >= 120)) return null;
  const median = values => { const s = [...values].sort((a, b) => a - b); const i = Math.floor(s.length / 2); return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
  const easyWindow = (date, includeDay) => {
    const end = Date.parse(`${date}T00:00:00Z`);
    const items = valid.filter(run => {
      const age = (end - Date.parse(`${run.date}T00:00:00Z`)) / 86400000;
      return age >= (includeDay ? 0 : 1) && age <= 56 && run.km >= 3 && run.km <= 12
        && Number(run.hr) >= easyMax - 20 && Number(run.hr) <= easyMax
        && (typeof isCalibrationSafeRun !== 'function' || isCalibrationSafeRun(run));
    });
    const latestDate = items.map(run => run.date).sort().at(-1);
    if (includeDay && (!latestDate || (end - Date.parse(`${latestDate}T00:00:00Z`)) / 86400000 > 14)) return null;
    return items.length >= 3 ? { count: items.length, pace: median(items.map(run => Number(run.durationMin) * 60 / Number(run.km))), hr: median(items.map(run => Number(run.hr))), latestDate } : null;
  };
  const current = easyWindow(today, true);
  if (!current) return null;
  const anchors = valid.filter(run => {
    const age = (now - Date.parse(`${run.date}T00:00:00Z`)) / 86400000;
    return age > 0 && age <= 730 && Number(run.km) >= target * 0.9 && Number(run.km) <= target * 1.1;
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const references = anchors.flatMap(run => {
    const baseline = easyWindow(run.date, false);
    if (!baseline || Math.abs(current.hr - baseline.hr) > 5) return [];
    const equivalent = Number(run.durationMin) * 60 * Math.pow(target / Number(run.km), 1.06);
    return [{ date: run.date, km: Number(run.km), durationSec: Number(run.durationMin) * 60,
      baselineCount: baseline.count, baselinePace: baseline.pace, baselineHr: baseline.hr,
      estimateSec: Math.round(equivalent * current.pace / baseline.pace) }];
  }).slice(0, 3);
  if (!references.length) return null;
  const estimateSec = Math.round(median(references.map(item => item.estimateSec)) / 60) * 60;
  return { estimateSec, pace: estimateSec / target, current, references };
}

function fitnessProjection(profile = appData.profile) {
  if (!profile) return null;
  const runs = typeof coachRunRecords === 'function' ? coachRunRecords() : [];
  const evidence = raceEvidenceProjection(profile, appData.plan, runs, typeof coachReviewData === 'undefined' ? [] : coachReviewData?.raceDirectives, todayStr());
  const history = runningEvidence(runs, todayStr());
  const personal = personalHalfEstimate(profile, runs, todayStr());
  let trendNote = '';
  let paceChange = null;
  let deltaNote = '';
  try {
    const zones = hrZones(profile);
    const easyRuns = runs
      .filter((run) => run.hr > 0 && run.hr <= zones.easyMax && Number(run.durationMin) > 0 && isCalibrationSafeRun(run) && run.date <= todayStr() && daysSinceDate(run.date) <= 56)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (easyRuns.length >= 10) {
      const median = (values) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; };
      const recentPaces = easyRuns.slice(-5).map(run => heatAdjustedPaceSec({ ...run, paceSeconds: Number(run.durationMin) * 60 / Number(run.km) }));
      // 只跟「緊接在前的 5 筆」比，不摻更早的歷史，趨勢才反映近期變化
      const priorPaces = easyRuns.slice(-10, -5).map(run => heatAdjustedPaceSec({ ...run, paceSeconds: Number(run.durationMin) * 60 / Number(run.km) }));
      if (priorPaces.length) {
        const diff = median(priorPaces) - median(recentPaces); // 正值＝變快
        paceChange = diff;
        if (diff >= 5) {
          trendNote = `近期輕鬆跑(Z2)等效配速比先前快 ${Math.round(diff)} 秒/km`;
        }
        else if (diff <= -5) trendNote = `近期輕鬆跑(Z2)等效配速比先前慢 ${Math.round(-diff)} 秒/km，留意恢復與量能`;
        else trendNote = '近期輕鬆跑配速與先前相比大致持平';
      }
    }
    const withVo2 = runs.filter((run) => Number(run.vo2max) > 0).map((run) => Number(run.vo2max));
    if (withVo2.length >= 6) {
      const avg = (values) => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
      const recentVo2 = avg(withVo2.slice(-3));
      const priorVo2 = avg(withVo2.slice(-6, -3));
      if (recentVo2 && priorVo2 && Math.abs(recentVo2 - priorVo2) >= 0.5) {
        deltaNote = `VO₂ Max ${priorVo2.toFixed(1)} → ${recentVo2.toFixed(1)}`;
      }
    }
  } catch (err) { /* 資料不足時跳過趨勢 */ }
  return { ...evidence, personal, history, paceChange, trendNote, deltaNote };
}


function halfMarathonCoachDirection(profile, projection) {
  if (!projection.personal) {
    return projection.history.recentCount
      ? { status: '半馬估計資料不足', next: '照本週課表跑，持續保留輕鬆跑的心率與配速紀錄。' }
      : { status: '等待近期實跑', next: '確認 Garmin 已同步，並解鎖教練週報。' };
  }
  const { latestBlockLongest, previousBlockLongest, historicalLongest } = projection.history;
  const formatKm = run => Number(run.km).toFixed(1);
  const endurance = latestBlockLongest && previousBlockLongest && latestBlockLongest.km < previousBlockLongest.km
    ? `近 4 週最長 ${formatKm(latestBlockLongest)} km，前 4 週曾跑到 ${formatKm(previousBlockLongest)} km，近期長距離累積減少。`
    : latestBlockLongest && historicalLongest
      ? `近 4 週最長 ${formatKm(latestBlockLongest)} km，近一年最長 ${formatKm(historicalLongest)} km。`
      : '';
  const daysLeft = daysUntilTargetDate(profile.targetDate);
  if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 14) {
    return { status: '賽前重點是留住體力', reason: `距目標賽 ${daysLeft} 天。${endurance}`, next: '照賽前課表收量，練熟比賽補給。' };
  }
  if (projection.paceChange !== null && projection.paceChange <= -5) {
    return { status: '近期輕鬆跑配速變慢', reason: `最近 5 次輕鬆跑比前 5 次慢約 ${Math.round(-projection.paceChange)} 秒/km。${endurance}`, next: '維持輕鬆跑與休息，觀察接下來幾次同等強度的配速。' };
  }
  const longestKm = Number(projection.history.recentLongest?.km) || 0;
  if (longestKm < goalDistanceKm(profile) * 0.75) {
    return { status: '本週重點是長跑耐力', reason: endurance, next: '依課表完成長跑，守住輕鬆強度。' };
  }
  return { status: '近期已有長距離實跑', reason: endurance, next: '維持本週課表節奏，在長跑練習補給。' };
}

function renderFitnessProjectionCard() {
  const profile = appData.profile;
  if (!profile) return '';
  const projection = fitnessProjection(profile);
  const { personal, history } = projection;
  const isHalf = profile.goal === 'half';
  const direction = isHalf ? halfMarathonCoachDirection(profile, projection) : null;
  const latestDate = history.latestDate;
  const longest = history.recentLongest;
  const sources = projection.sources || [];
  const hours = personal ? Math.floor(personal.estimateSec / 3600) : 0;
  const minutes = personal ? Math.floor(personal.estimateSec % 3600 / 60) : 0;
  return `<section class="card fitness-projection-card">
    <div class="fitness-projection-main">
      <div><h2>${isHalf ? '半馬完賽估計' : '賽事實跑參考'}</h2><p>${personal ? `參考估計 · 低信心 · 截至 ${reviewEscape(latestDate)}` : isHalf ? '資料不足' : reviewEscape(GOAL_NAME[profile.goal] || '目標賽事')}</p></div>
      ${personal ? `<strong><span aria-label="約 ${hours} 小時 ${minutes} 分">約 ${hours}:${String(minutes).padStart(2, '0')}</span><small>${secToPace(personal.pace)}/km</small></strong>` : ''}
    </div>
    ${history.recentCount ? `<dl class="fitness-projection-metrics">
      <div><dt>近 4 週跑量</dt><dd>${history.recentKm.toFixed(1)} <small>km</small></dd>${history.previousKm !== null ? `<dd class="fitness-projection-context">前 4 週 ${history.previousKm.toFixed(1)} km</dd>` : ''}</div>
      ${longest ? `<div><dt>近 8 週最長</dt><dd>${Number(longest.km).toFixed(1)} <small>km</small></dd><dd class="fitness-projection-context">${reviewEscape(longest.date)}</dd></div>` : ''}
    </dl>` : ''}
    ${direction ? `<div class="fitness-projection-coach">
      <h3>${direction.status}</h3>
      ${direction.reason ? `<p>${reviewEscape(direction.reason)}</p>` : ''}
      ${personal ? `<p class="fitness-projection-aerobic">輕鬆跑基準 ${secToPace(personal.current.pace)}/km · 中位心率 ${personal.current.hr}</p>` : ''}
      <p class="fitness-projection-next"><b>下一步</b> ${direction.next}</p>
    </div>` : ''}
    <details class="session-report-details">
      <summary>查看估計依據</summary>
      ${isHalf ? `<p class="fitness-projection-copy">${personal ? `近 8 週 ${personal.current.count} 次相近心率跑步，中位配速 ${secToPace(personal.current.pace)}/km，平均心率中位數 ${personal.current.hr}。以配速變化調整下列歷史實跑時間。` : '需要近期可比較的跑步與歷史半馬距離紀錄。'}</p>` : ''}
      ${personal ? `<ul>${personal.references.map(item => `<li>${reviewEscape(item.date)} · ${item.km.toFixed(2)} km · ${secToTime(item.durationSec)}（賽前比較 ${item.baselineCount} 次）</li>`).join('')}</ul>` : ''}
      ${sources.length ? `<p class="fitness-projection-copy">近 90 天賽事換算中位數 ${secToTime(projection.predictedFinishSec)}。受控賽的努力程度會影響換算結果。</p><ul>${sources.map(item => `<li>${reviewEscape(item.date)} · ${reviewEscape(item.name)} · ${item.km.toFixed(2)} km · ${secToTime(item.durationSec)}</li>`).join('')}</ul>` : '<p class="fitness-projection-copy">近 90 天缺少可確認的賽事實跑。</p>'}
      ${projection.trendNote ? `<p class="fitness-projection-copy">${reviewEscape(projection.trendNote)}${projection.deltaNote ? `（${reviewEscape(projection.deltaNote)}）` : ''}</p>` : ''}
    </details>
  </section>`;
}

// 目標賽事日期已過：對照 Garmin 實跑（同日、或最近的「以賽代訓」日）判斷達標與否，
// 提出下一輪循環方向。找不到對應實跑時只給維持模式建議，不亂猜結果。
function goalCycleProposal(profile = appData.profile) {
  if (!profile || !profile.targetDate) return null;
  const daysUntil = daysUntilTargetDate(profile.targetDate);
  if (daysUntil === null || daysUntil >= 0) return null;
  const runs = typeof coachRunRecords === 'function' ? coachRunRecords() : [];
  const largest = (list) => [...list].sort((a, b) => (Number(b.km) || 0) - (Number(a.km) || 0))[0] || null;
  let raceRun = largest(runs.filter((run) => run.date === profile.targetDate));
  let raceDayUsed = profile.targetDate;
  if (!raceRun) {
    const targetTime = new Date(`${profile.targetDate}T00:00:00`).getTime();
    const raceDay = (appData.plan || []).flatMap((week) => week.days || [])
      .filter((day) => day.raceReplacement === 'race' && Math.abs((new Date(`${day.dateStr}T00:00:00`).getTime() - targetTime) / 86400000) <= 3)
      .sort((a, b) => Math.abs(new Date(`${a.dateStr}T00:00:00`).getTime() - targetTime) - Math.abs(new Date(`${b.dateStr}T00:00:00`).getTime() - targetTime))[0];
    if (raceDay) {
      raceRun = largest(runs.filter((run) => run.date === raceDay.dateStr));
      raceDayUsed = raceDay.dateStr;
    }
  }
  if (!raceRun || !(Number(raceRun.km) > 0) || !raceRun.paceSeconds) {
    return {
      mode: 'maintain',
      title: '維持模式',
      summary: `目標賽事日期（${profile.targetDate}）已過，但尚未在 Garmin 資料中找到對應的比賽紀錄。`,
      causes: [],
      suggestion: '建議每週維持目前跑量的 70–80%，保留一堂輕鬆長跑，確認實際比賽結果或設定下一個目標後再重新規劃課表。'
    };
  }
  const goalDist = goalDistanceKm(profile);
  const goalLabel = GOAL_NAME[profile.goal] || '目標賽事';
  const impliedRacePaceSec = raceRun.paceSeconds * Math.pow(goalDist / Number(raceRun.km), 0.07);
  const targetFinishSec = Math.round((profile.racePaceSec || impliedRacePaceSec) * goalDist);
  const actualFinishSec = Math.round(impliedRacePaceSec * goalDist);
  const diff = targetFinishSec - actualFinishSec; // 正值＝實際比目標快
  const verdict = diff > 60 ? '超越' : diff >= 0 ? '達標' : '未達';
  const summary = `「${raceDayUsed}」實賽 ${Number(raceRun.km).toFixed(1)} km @ ${secToPace(raceRun.paceSeconds)}/km，換算${reviewEscape(goalLabel)}等效完賽約 ${secToTime(actualFinishSec)}（目標 ${secToTime(targetFinishSec)}）。`;
  if (verdict === '未達') {
    const causes = [];
    const completion = trainingCompletionSummary();
    if (completion.adherence < 80) causes.push(`訓練完成率僅 ${completion.adherence}%，訓練量未完全落實`);
    if (isHotSeasonDate(new Date(`${raceDayUsed}T00:00:00`))) causes.push('比賽日落在夏季高溫月份，體感配速容易被氣溫拖慢');
    const longRunThreshold = goalRules(profile).longRunCapKm * 0.6;
    const longRunCount = runs.filter((run) => Number(run.km) >= longRunThreshold).length;
    if (longRunCount < 4) causes.push(`長跑訓練次數偏少（僅 ${longRunCount} 次達長跑距離門檻），耐力儲備可能不足`);
    return { mode: 'review', verdict, title: '檢討循環', summary, causes: causes.slice(0, 3), suggestion: '先檢討本輪訓練，抓出主要落差原因，再重新排定下一輪課表。' };
  }
  return { mode: 'progress', verdict, title: '進步循環', summary, causes: [], suggestion: `目標配速已依實賽成績上修，建議重新排課並選定下一場目標賽事，延續這輪的${verdict === '超越' ? '突破' : '進步'}。` };
}

function renderGoalCycleCard() {
  const proposal = goalCycleProposal();
  if (!proposal) return '';
  const icon = proposal.mode === 'progress' ? '📈' : proposal.mode === 'review' ? '🔁' : '⏸️';
  const causesHtml = proposal.causes?.length ? `<ul style="margin:8px 0 0;padding-left:18px;color:var(--c-text-muted)">${proposal.causes.map((cause) => `<li>${reviewEscape(cause)}</li>`).join('')}</ul>` : '';
  return `<div class="card"><div class="card-title">${icon} 目標週期 · ${reviewEscape(proposal.title)}</div>
    <p style="margin:0 0 6px;color:var(--c-text-muted)">${reviewEscape(proposal.summary)}</p>
    ${causesHtml}
    <p style="margin:8px 0 0">${reviewEscape(proposal.suggestion)}</p>
    <div class="training-status-actions" style="margin-top:12px"><button class="btn btn-primary" onclick="editSetup()">重新規劃下一輪課表</button><button class="btn btn-secondary" onclick="startRoutineModeSetup()">改用免賽日例行維持</button></div>
  </div>`;
}

// 賽後沒有下一場比賽時的捷徑：開設定頁並預選例行維持模式，其餘欄位沿用。
function startRoutineModeSetup() {
  editSetup();
  setPlanMode('routine');
}

// 設定更新走「調整」而非「砍掉重建」：沿用原計畫起點（週次與進度延續）、
// 凍結今天以前的歷史課表、保留完成／跳過／補跑／賽事整合標記，只用新設定重排未來的課。
// 已發生或被鎖定的課程：重排時必須原樣保留。
function planDayHasRecord(day, today = todayStr()) {
  if (!day?.dateStr) return false;
  return day.dateStr <= today || Boolean(day.coachPlan || day.raceReplacement || day.raceReplacementBase || day.isMakeup || day.safetyOverride)
    || day.status === 'done' || day.status === 'missed';
}

// 以同一個 generatedAt 錨點接續補週，直到涵蓋 untilDate；日期接不上就停止，
// 不產生重疊或跳週的課表。
function extendPlanThroughDate(profile, plan, untilDate) {
  if (!untilDate || !Array.isArray(plan) || !plan.length) return plan;
  const routine = isRoutinePlanMode(profile);
  const anchor = routine ? routineAnchorDate(profile) : new Date(profile.generatedAt || '');
  if (!anchor || Number.isNaN(anchor.getTime())) return plan;
  const readiness = routine ? { ...coachPlanningReadiness(profile), reason: '' } : null;
  const { longDow, trainDows, otherDows } = routineTrainingDays(profile);
  const hasInjury = !(profile.injuries || ['none']).includes('none');
  while (plan.length < ROUTINE_MAX_WEEKS && (plan.at(-1)?.days?.at(-1)?.dateStr || '') < untilDate) {
    const weekNum = plan.length + 1;
    const lastDate = plan.at(-1)?.days?.at(-1)?.dateStr || '';
    const week = routine
      ? buildRoutineWeek(profile, weekNum, routinePreviousWeekKm(plan.at(-1)), readiness)
      : (() => {
        const targetKm = Number(plan.at(-1)?.targetKm) || 30;
        return { weekNum, phase: 'maintain', phaseLabel: '延長期', isDeload: false, isTaper: false, targetKm, days: buildWeekDays(profile, trainDows, longDow, otherDows, targetKm, false, false, hasInjury, weekNum, anchor, 'maintain') };
      })();
    if (!lastDate || addDaysToDateStr(lastDate, 1) !== week.days[0]?.dateStr) break;
    plan.push(week);
  }
  return plan;
}

function updatePlanInPlace(profile) {
  const oldPlan = appData.plan;
  const oldProfile = appData.profile || {};
  profile.generatedAt = oldProfile.generatedAt || profile.generatedAt;
  const before = futurePlanSnapshot();
  const newPlan = buildPlan(profile);
  const today = todayStr();
  const oldDays = (oldPlan || []).flatMap((week) => week.days || []).filter((day) => day?.dateStr);
  const oldByDate = new Map(oldDays.map((day) => [day.dateStr, day]));
  // 新視窗（例如賽事改例行、或賽日提前）可能比舊課表短；視窗外仍有紀錄或
  // 鎖定的課程不可靜默丟掉，先把新課表接續延伸到涵蓋最後一個鎖定日。
  const lastLockedDate = oldDays.filter((day) => planDayHasRecord(day, today)).map((day) => day.dateStr).sort().at(-1);
  extendPlanThroughDate(profile, newPlan, lastLockedDate);
  newPlan.forEach((week) => {
    (week.days || []).forEach((day, index) => {
      const old = oldByDate.get(day.dateStr);
      if (!old) return;
      if (planDayHasRecord(old, today)) week.days[index] = old;
    });
  });
  appData.profile = profile;
  appData.plan = newPlan;
  recordPlanChange(before, 'settings', '訓練設定更新，未執行課表已重排');
}

function generateAndShowPlan() {
  const hasExistingPlan = Boolean(appData.plan && appData.plan.length > 0);
  const profile = {
    goal: formState.goal,
    raceDistanceKm: formState.goal === '5k10k' ? (formState.raceDistanceKm || 10) : null,
    targetDate: document.getElementById('f-date').value,
    targetTime: document.getElementById('f-target-time').value,
    dayState: [...formState.dayState],
    maxLongRunMins: parseInt(document.getElementById('f-long-max').value, 10),
    weeklyKm: parseFloat(document.getElementById('f-weekly-km').value) || 0,
    easyPace: document.getElementById('f-easy-pace').value,
    heightCm: parseFloat(document.getElementById('f-height')?.value) || 0,
    weightKg: parseFloat(document.getElementById('f-weight')?.value) || 0,
    maxHr: parseInt(document.getElementById('f-max-hr')?.value, 10) || 0,
    garminCompletionPct: Number(document.getElementById('f-garmin-completion')?.value) || 60,
    recentResult: document.getElementById('f-recent').value,
    injuries: [...formState.injuries],
    coachSync: {
      frequency: document.getElementById('f-coach-sync').value,
      time: document.getElementById('f-coach-time').value,
      day: parseInt(document.getElementById('f-coach-day').value, 10)
    },
    historyContext: appData.nextCycleCoachContext || appData.profile?.historyContext || null,
    generatedAt: new Date().toISOString()
  };
  applyPlanModeToProfile(profile, {
    planMode: formState.planMode,
    routineWeeklyKm: document.getElementById('f-routine-km')?.value
  });
  const validationErrors = trainingProfileValidationErrors(profile);
  if (validationErrors.length) {
    showModal('先確認訓練設定', `<p style="margin:0 0 10px;line-height:1.65">為避免不完整或不合理的資料直接進入課表，請先修正以下項目：</p><ul style="margin:0;padding-left:20px;line-height:1.8">${validationErrors.map((error) => `<li>${reviewEscape(error)}</li>`).join('')}</ul>`, [
      { label: '返回設定', primary: true, action: closeModal }
    ]);
    return;
  }
  const dist = goalDistanceKm(profile);
  profile.easyPaceSec = timeToSec(profile.easyPace);
  profile.racePaceSec = isRoutinePlanMode(profile)
    ? routineReferencePaceSec(profile.easyPaceSec)
    : targetTimeToSec(profile.targetTime, dist) / dist;
  Object.assign(profile, deriveQualityPaces(profile.racePaceSec));
  profile.fitnessLevel = fitnessLevel(profile);
  profile.planVersion = PLAN_SCHEMA_VERSION;
  adjustPaceByRecentResult(profile);

  if (hasExistingPlan) {
    const futureCourses = appData.plan.flatMap((week) => week.days || []).filter((day) => day.dateStr >= todayStr() && day.type !== 'rest' && day.status !== 'done' && day.status !== 'missed').length;
    showModal('預覽訓練設定更新', `<p style="margin:0 0 10px;line-height:1.7">這次會依新設定重排 <b>${futureCourses} 堂尚未執行的課程</b>；過去課表、完成／跳過紀錄、補跑與已整合的賽事都會保留。</p><p style="margin:0;color:var(--c-text-muted);line-height:1.65">新目標：${reviewEscape(cycleGoalName(profile.goal))} · ${isRoutinePlanMode(profile) ? '免賽日例行維持（滾動 4 週循環）' : `目標日 ${reviewEscape(profile.targetDate || '未設定')}`}。確認後可在教練建議的「課表變更紀錄」查看前後差異。</p>`, [
      { label: '套用並重排未來課表', primary: true, action: () => applyGeneratedPlan(profile, true) },
      { label: '返回設定', action: closeModal }
    ]);
    return;
  }
  applyGeneratedPlan(profile, false);
}

function applyGeneratedPlan(profile, hasExistingPlan) {
  if (hasExistingPlan) closeModal();
  if (hasExistingPlan) {
    updatePlanInPlace(profile);
  } else {
    appData.profile = profile;
    appData.plan = buildPlan(profile);
  }
  appData.log = appData.log || [];
  appData.checkins = appData.checkins || [];
  appData.assessments = appData.assessments || [];
  appData.adaptationPrompts = {};
  appData.nextCycleDraft = null;
  appData.nextCycleCoachContext = null;
  // 設定變了，舊的教練資料快取不該再拿來擋下一次滾動校準
  appData.recalibratedFor = null;
  appData.lastRecalibration = null;
  saveData(appData);
  renderPlanView();
  showView('plan');
}

function confirmRestartTrainingCycle() {
  const archive = archiveCurrentCycle('restart');
  if (!archive) return;
  showModal('結束本輪並建立新週期', `<p style="margin:0 0 10px;line-height:1.7">目前的 <b>${reviewEscape(archive.title)}</b> 會完整封存：課表、完成／跳過、手動紀錄、週評估與檢測都會保留。</p><p style="margin:0;color:var(--c-text-muted);line-height:1.65">新週期會帶入精煉教練摘要，但不會自動覆寫你的新設定；這不是刪除操作。</p>`, [
    { label: '封存本輪並進入新設定', primary: true, action: restartTrainingCycle },
    { label: '取消', action: closeModal }
  ]);
}

function restartTrainingCycle() {
  const archive = archiveCurrentCycle('restart');
  if (!archive) return;
  const previousHistory = normalizeCycleHistory([...(appData.cycleHistory || []), archive]);
  const draft = { ...archive.profile, targetDate: '', targetTime: '', recentResult: '', generatedAt: '' };
  appData = {
    ...createEmptyData(),
    cycleHistory: previousHistory,
    nextCycleDraft: draft,
    nextCycleCoachContext: archive.coachSummary,
    lastBackupAt: appData.lastBackupAt
  };
  saveData(appData);
  closeModal();
  renderSetupView();
  showView('setup');
}
