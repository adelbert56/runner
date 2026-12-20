// trainer-render.js
// Plan-view rendering: cards, coach panels, periodization, week/day cards, companion, modal.
// Extracted from trainer.js (2026-07-19 refactor). Classic script; all
// top-level functions stay global. Loaded before trainer.js so init() can call them.

function renderPlanView() {
  const el = document.getElementById('view-plan');
  const profile = appData.profile;
  const plan = appData.plan || [];
  if (!profile || !plan.length) {
    renderHeroPanel();
    showView('setup');
    return;
  }
  currentWeek = Math.min(todayWeekNum(), plan.length);
  const garminActivitySyncControl = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)
    ? `<div class="garmin-activity-sync-control" data-local-only="garmin-activity-sync">
      <button class="btn btn-secondary" id="garmin-activity-sync-button" type="button" onclick="startGarminActivitySync()">⌚ 讀取 Garmin 實跑</button>
      <span id="garmin-activity-sync-status" role="status" aria-live="polite">讀取同步狀態中…</span>
    </div>`
    : '';
  const trainingSyncControl = window.TrainerSync?.renderControl?.() || '';
  renderHeroPanel();
  el.innerHTML = `
<div class="plan-toolbar-anchor" aria-hidden="true"></div>
<nav class="plan-toolbar" aria-label="訓練工作區導覽">
  <div class="plan-tab-list" role="tablist" aria-label="訓練功能">
    <button id="plan-tab-button-week" class="tab active" role="tab" aria-controls="plan-tab-week" aria-selected="true" tabindex="0" onclick="switchPlanTab('week')">課表</button>
    <button id="plan-tab-button-coach" class="tab" role="tab" aria-controls="plan-tab-coach" aria-selected="false" tabindex="-1" onclick="switchPlanTab('coach')">教練建議</button>
    <button id="plan-tab-button-checkin" class="tab" role="tab" aria-controls="plan-tab-checkin" aria-selected="false" tabindex="-1" onclick="switchPlanTab('checkin')">週評估</button>
    <button id="plan-tab-button-progress" class="tab" role="tab" aria-controls="plan-tab-progress" aria-selected="false" tabindex="-1" onclick="switchPlanTab('progress')">紀錄</button>
  </div>
  <details class="plan-management">
    <summary>管理${window.TrainerSync?.renderBadge?.() || ''}</summary>
    <div class="plan-workspace-tools" aria-label="訓練管理工具">
      <div class="plan-toolbar-sync">
        ${garminActivitySyncControl}
        ${trainingSyncControl}
      </div>
      <div class="plan-toolbar-utilities">
        <button class="btn btn-secondary" onclick="openCycleManagement()">🗂 週期管理</button>
        <button class="btn btn-secondary" onclick="editSetup()">⚙️ 修改設定</button>
      </div>
    </div>
  </details>
</nav>
<div id="plan-tab-week" class="container" role="tabpanel" aria-labelledby="plan-tab-button-week">
  ${renderWeekWorkspace(profile, plan)}
</div>
<div id="plan-tab-coach" class="container" role="tabpanel" aria-labelledby="plan-tab-button-coach" style="display:none">
  <div id="coach-review-content">${renderCoachReviewPanel()}</div>
</div>
<div id="plan-tab-checkin" class="container" role="tabpanel" aria-labelledby="plan-tab-button-checkin" style="display:none">
  ${renderCheckinSection()}
</div>
<div id="plan-tab-progress" class="container" role="tabpanel" aria-labelledby="plan-tab-button-progress" style="display:none">
  ${renderProgressHub(plan)}
</div>
`;
  setupPlanToolbarPinning();
  // 解鎖後套用賽事可能重繪整頁；已解密資料直接沿用，不能再觸發
  // fetch → decrypt → 套用賽事 → 重繪 → fetch 的自動解鎖循環。
  if (!coachReviewData) window.loadCoachReview?.();
  loadGarminActivitySyncStatus();
  window.TrainerSync?.refreshControl?.();
}

function renderWeekWorkspace(profile, plan) {
  const onboarding = renderRunnerOnboardingCard() + renderTabIntroCard();
  const raceWeek = renderRaceWeekCard(profile);
  const paused = profile?.paused
    ? `<section class="card week-pause-notice"><strong>計畫已暫停${profile.pausedAt ? `（${reviewEscape(profile.pausedAt)}）` : ''}</strong><button class="btn btn-secondary" type="button" onclick="resumePlan()">繼續計畫</button></section>`
    : '';
  const context = buildContext();
  const next = profile?.paused ? null : findNextReleasedCourse(context, context.today);
  return `${renderSafetyHoldCard()}${paused}${renderTodayTraining(context, next)}
    <div class="week-workspace">${renderWeekSection(plan, context, next?.course)}${renderWeekOverviewCard(profile, plan)}</div>
    ${raceWeek ? `<details class="week-disclosure"><summary>比賽週手冊</summary>${raceWeek}</details>` : ''}
    ${onboarding ? `<details class="week-disclosure"><summary>練跑使用說明</summary>${onboarding}</details>` : ''}`;
}

function todayCourseTitle(course) {
  const title = dayHeadline(course) || trainingTypeLabel(course.type, course.focus, course.dateStr);
  return Number(course.km) > 0 && !/\d\s*km\s*$/i.test(title) ? `${title} ${course.km} km` : title;
}

function todayGarminStatus() {
  const date = coachReviewData?.analyticsUpdatedAt;
  const activityDate = date ? `資料截至 ${date}` : '';
  if (coachReviewLoadState === 'locked') return 'Garmin 實跑尚未解鎖';
  if (coachReviewLoadState === 'loading') return '正在讀取 Garmin 實跑';
  if (coachReviewLoadState === 'unavailable' || coachReviewRefreshFailed) {
    return `Garmin 實跑暫時無法更新${activityDate ? ` · ${activityDate}` : ''}`;
  }
  const age = daysSinceDate(date);
  return activityDate ? `Garmin 實跑 · ${activityDate}${age > 2 ? `（${age} 天前）` : ''}` : '尚無 Garmin 實跑更新日期';
}

function renderTodayTraining(context, next) {
  const { today, plan, profile } = context;
  const week = plan.find((entry) => entry.days?.some((day) => day.dateStr === today));
  const day = week?.days.find((entry) => entry.dateStr === today);
  const resolved = day ? resolveCourse(day, context, week) : null;
  const course = resolved?.course;
  let state = 'empty';
  let title = '今天沒有排定課程';
  let reason = '';
  if (profile?.paused) {
    state = 'paused';
    title = '訓練計畫已暫停';
    reason = '可從下方繼續計畫。';
  } else if (course?.type === 'rest') {
    state = 'rest';
    title = '休息日';
    reason = resolved.source === 'baseline' || resolved.source === 'coach-prescription'
      ? (course.task || '今天的課表安排休息。') : resolved.rationale;
  } else if (course) {
    const courseTitle = todayCourseTitle(course);
    const credit = context.completion?.makeupCredits?.get(today);
    if (isTrainingCourseComplete(course, context)) {
      state = 'completed';
      title = '今天這堂已完成';
      reason = credit?.makeupDate ? `${courseTitle} · 已認列 ${credit.makeupDate} 的實跑。` : courseTitle;
    } else if (course.status === 'missed') {
      state = 'skipped';
      title = '今天這堂已跳過';
      reason = courseTitle;
    } else if (course.releaseStatus === 'pending') {
      state = 'pending';
      title = '今天課程待放行';
      reason = resolved.rationale;
    } else {
      state = 'ready';
      title = courseTitle;
      reason = [resolved.rationale, course.hrTarget || course.pace].filter(Boolean).join(' · ');
    }
  }
  const upcoming = next?.course;
  const futurePreview = upcoming && next.week !== week && !coachWeekMatches(next.week);
  const target = state === 'ready' ? course : upcoming;
  const action = state === 'ready' ? '看今天課程' : futurePreview ? '看預覽課程' : '看下一堂課程';
  const showNext = state !== 'paused';
  return `<section class="card today-training" id="today-training" data-today-state="${state}" aria-labelledby="today-training-title">
    <p class="today-training-label">今天怎麼跑 · <time datetime="${reviewEscape(today)}">${reviewEscape(today.slice(5).replace('-', '/'))}</time></p>
    <h2 id="today-training-title">${reviewEscape(title)}</h2>
    ${reason ? `<p class="today-training-reason">${reviewEscape(reason)}</p>` : ''}
    ${upcoming ? `<div class="today-training-next" data-today-next="${reviewEscape(upcoming.dateStr)}">
      <span>下一堂 · ${reviewEscape(upcoming.dateStr.slice(5).replace('-', '/'))}${futurePreview ? ' · 課表預覽' : ''}</span>
      <strong>${reviewEscape(todayCourseTitle(upcoming))}</strong>
    </div>` : showNext ? '<p class="today-training-next">目前沒有可查看的下一堂課程。</p>' : ''}
    ${target ? `<button class="btn btn-primary" type="button" data-today-course="${reviewEscape(target.dateStr)}" onclick="openTrainingDay(this.dataset.todayCourse)">${action}</button>` : ''}
    <p class="today-training-status" data-today-garmin role="status">${reviewEscape(todayGarminStatus())}</p>
  </section>`;
}

let planToolbarPinController;

function setupPlanToolbarPinning() {
  planToolbarPinController?.abort();
  const toolbar = document.querySelector('.plan-toolbar');
  const anchor = document.querySelector('.plan-toolbar-anchor');
  if (!toolbar || !anchor) return;
  const controller = new AbortController();
  planToolbarPinController = controller;
  const management = toolbar.querySelector('.plan-management');
  if (management) {
    document.addEventListener('click', (event) => {
      if (management.open && !management.contains(event.target)) management.open = false;
    }, { signal: controller.signal });
    management.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !management.open) return;
      management.open = false;
      management.querySelector('summary')?.focus();
    }, { signal: controller.signal });
  }
  const updatePinTop = () => {
    const headerBottom = document.querySelector('.site-header')?.getBoundingClientRect().bottom || 72;
    const pinTop = Math.ceil(headerBottom + 10);
    toolbar.style.setProperty('--plan-toolbar-pin-top', `${pinTop}px`);
    return pinTop;
  };
  const sync = () => {
    // Fixed pinning changes document flow at the threshold and can cause
    // visible jumps on touch devices. Keep the toolbar in flow on phones.
    if (window.matchMedia?.('(max-width: 720px)').matches) {
      toolbar.classList.remove('is-pinned');
      anchor.style.height = '';
      return;
    }
    const pinTop = updatePinTop();
    const shouldPin = anchor.getBoundingClientRect().top <= pinTop;
    if (shouldPin === toolbar.classList.contains('is-pinned')) return;
    if (shouldPin) {
      anchor.style.height = `${toolbar.offsetHeight + 10}px`;
      toolbar.classList.add('is-pinned');
    } else {
      toolbar.classList.remove('is-pinned');
      anchor.style.height = '';
    }
  };
  // 重新整理會先還原舊捲動位置；此時若立刻固定工具列，新的 Hero 會被覆蓋。
  // 初始渲染一律維持文件流，下一次使用者捲動才接回置頂行為。
  toolbar.classList.remove('is-pinned');
  anchor.style.height = '';
  updatePinTop();
  window.addEventListener('scroll', sync, { passive: true, signal: controller.signal });
  window.addEventListener('resize', sync, { passive: true, signal: controller.signal });
}

function switchPlanTab(tab) {
  const tabs = ['week', 'coach', 'checkin', 'progress'];
  if (!tabs.includes(tab)) tab = 'week';
  tabs.forEach((name, index) => {
    const section = document.getElementById(`plan-tab-${name}`);
    if (section) section.style.display = name === tab ? 'block' : 'none';
    const btn = document.querySelectorAll('.plan-toolbar .tab')[index];
    if (btn) {
      btn.classList.toggle('active', name === tab);
      btn.setAttribute('aria-selected', String(name === tab));
      btn.tabIndex = name === tab ? 0 : -1;
    }
  });
  saveUiState({ planTab: tab });
}

function editSetup() {
  const tabs = ['week', 'coach', 'checkin', 'progress'];
  const activeIndex = [...document.querySelectorAll('.plan-toolbar .tab')].findIndex(btn => btn.classList.contains('active'));
  setupReturnTab = tabs[Math.max(0, activeIndex)] || 'week';
  renderSetupView();
  showView('setup');
}

function returnToPlan() {
  renderPlanView();
  showView('plan');
  switchPlanTab(setupReturnTab || 'week');
}

function renderRaceWeekCard(profile) {
  const daysToRace = daysUntilTargetDate(profile?.targetDate);
  if (daysToRace === null || daysToRace < 0 || daysToRace > 7) return '';
  const goal = profile.goal || 'half';
  const pace = profile.racePaceSec || 0;
  const p = (offset) => pace ? `${secToPace(pace + offset)}/km` : '目標配速';
  const pacingByGoal = {
    '5k10k': [
      ['起跑–2K', `${p(5)}，壓住不衝`, '前段被人群帶快是最常見的爆掉原因。'],
      ['中段', `${p(0)} 穩住`, '呼吸急但可控；專注跟自己的節奏。'],
      ['最後 1–2K', '看狀態放', '還有餘力再加速，沒有就守住。']
    ],
    half: [
      ['0–5K', `${p(5)}，刻意偏慢`, '感覺「太輕鬆」才是對的，存後半的腿。'],
      ['5–16K', `${p(0)} 巡航`, '鎖定目標配速，逢站補水，專心維持節奏。'],
      ['16–21K', `守住 ${p(0)}，行有餘力再收快`, '最後 5K 靠的是前面存下來的，不是意志力。']
    ],
    full: [
      ['0–10K', `${p(10)}，比目標慢 10 秒`, '全馬前 10K 的任何激進都會在 32K 後加倍奉還。'],
      ['10–32K', `${p(0)} 巡航`, '固定節奏、固定補給，把注意力放在姿勢與補水。'],
      ['32–42K', '能守就守，掉速不慌', '撞牆時改小步幅高步頻，逢站走站補給再啟動。']
    ],
    rehab: [
      ['全程', '無配速目標', '完賽即勝利；任何不適立即降速或走，不硬撐。']
    ]
  };
  const fuelingByGoal = {
    '5k10k': '起跑前 90 分鐘吃完早餐；10K 中段逢水站喝一兩口即可，不需要 gel。',
    half: '起跑前 2 小時吃完早餐；約 40–50 分鐘吃第一包 gel、之後每 40 分鐘一包，每站補水兩三口。',
    full: '起跑前 2.5–3 小時吃完早餐；45 分鐘起每 40–45 分鐘一包 gel（共 4–6 包），水與運動飲料交替，後段可加鹽錠。',
    rehab: '照長跑練習時的補給習慣執行，不做任何新嘗試。'
  };
  const pacing = pacingByGoal[goal] || pacingByGoal.half;
  return `
<div class="card race-week-card">
  <div class="race-week-head">
    <div>
      <div class="plan-overview-kicker">Race Week</div>
      <h2 class="plan-overview-title">🏁 比賽週手冊 · 還有 ${daysToRace === 0 ? '0 天，就是今天' : `${daysToRace} 天`}</h2>
    </div>
    <div class="plan-overview-meta">${profile.targetDate} · 目標 ${profile.targetTime || '完賽'}</div>
  </div>
  <div class="race-week-grid">
    <section>
      <b>📐 分段配速策略</b>
      ${pacing.map(([seg, paceText, note]) => `<div class="race-week-item"><span class="race-week-seg">${seg}</span><strong>${paceText}</strong><p>${note}</p></div>`).join('')}
    </section>
    <section>
      <b>⛽ 補給計畫</b>
      <p class="race-week-copy">${fuelingByGoal[goal] || fuelingByGoal.half}</p>
      <b style="display:block;margin-top:12px">🛏 賽前 3 天</b>
      <ul class="race-week-list">
        <li>睡眠優先，賽前兩晚睡好比前一晚更重要</li>
        <li>碳水比例拉高、總量不暴增；不吃沒吃過的東西</li>
        <li>不做新嘗試：鞋、襪、補給、衣著全用練過的</li>
        <li>腿癢想跑就 20–30 分鐘很輕鬆的跑，不做品質課</li>
      </ul>
      <b style="display:block;margin-top:12px">🌅 比賽日早上</b>
      <ul class="race-week-list">
        <li>起跑前 2–3 小時起床，吃熟悉的早餐</li>
        <li>提早到場：寄物、廁所、15 分鐘動態熱身</li>
        <li>起跑區站對配速區間，前 1K 寧慢勿快</li>
      </ul>
    </section>
  </div>
</div>`;
}

function renderGarminProgressPanel(plan) {
  const health = trainingDataHealth(plan);
  const trust = `<section class="garmin-sync-card" aria-label="同步可信度"><div class="garmin-sync-icon" aria-hidden="true">✓</div><div><span>同步可信度</span><b>${health.syncAge !== null && health.syncAge <= 2 ? 'Garmin 資料仍在可信範圍' : '需要確認 Garmin 同步'}</b><p>${health.issues.length ? reviewEscape(health.issues.join('；')) : '完成認列、補跑與課程對應均依同一個距離門檻自動處理。'}</p></div><time>${health.syncAge === null ? '—' : health.syncAge === 0 ? '今天' : `${health.syncAge} 天前`}</time></section>`;
  const report = renderLatestTrainingReport(coachRunRecords());
  const reportOpen = document.getElementById('training-report-disclosure')?.open;
  return `<div class="garmin-records-view">
    ${renderGarminActualCard()}
    ${report ? `<details class="week-disclosure" id="training-report-disclosure"${reportOpen ? ' open' : ''}>
      <summary>單趟報告與分圈</summary><div id="training-report-content">${report}</div>
    </details>` : ''}
    ${trust}
  </div>`;
}

function renderProgressHub(plan) {
  const panels = ['garmin', 'cycle', 'analysis'];
  const selected = panels.includes(loadUiState().progressPanel) ? loadUiState().progressPanel : 'garmin';
  const raceCheckpoints = renderRaceCheckpointPanel();
  const periodization = renderCoachPeriodizationTimeline()
    || '<div class="card"><div class="card-title">🗓️ 訓練週期總覽</div><p style="color:var(--c-text-muted);margin:0">解鎖加密週報後，這裡會顯示整個週期的階段規劃。</p></div>';
  return `<h2 class="plan-panel-title">進度與紀錄</h2>
  <div class="progress-hub-tabs" role="tablist" aria-label="進度分析分類">
    <button id="progress-tab-garmin" class="progress-hub-tab ${selected === 'garmin' ? 'active' : ''}" role="tab" aria-controls="progress-panel-garmin" aria-selected="${selected === 'garmin'}" tabindex="${selected === 'garmin' ? '0' : '-1'}" onclick="switchProgressPanel('garmin')">Garmin 實跑</button>
    <button id="progress-tab-cycle" class="progress-hub-tab ${selected === 'cycle' ? 'active' : ''}" role="tab" aria-controls="progress-panel-cycle" aria-selected="${selected === 'cycle'}" tabindex="${selected === 'cycle' ? '0' : '-1'}" onclick="switchProgressPanel('cycle')">訓練週期</button>
    <button id="progress-tab-analysis" class="progress-hub-tab ${selected === 'analysis' ? 'active' : ''}" role="tab" aria-controls="progress-panel-analysis" aria-selected="${selected === 'analysis'}" tabindex="${selected === 'analysis' ? '0' : '-1'}" onclick="switchProgressPanel('analysis')">趨勢分析</button>
  </div>
  <div id="progress-panel-garmin" class="progress-hub-panel" role="tabpanel" aria-labelledby="progress-tab-garmin" ${selected === 'garmin' ? '' : 'hidden'}>${renderGarminProgressPanel(plan)}</div>
  <div id="progress-panel-cycle" class="progress-hub-panel" role="tabpanel" aria-labelledby="progress-tab-cycle" ${selected === 'cycle' ? '' : 'hidden'}>${periodization}${raceCheckpoints}${renderGoalCycleCard()}</div>
  <div id="progress-panel-analysis" class="progress-hub-panel" role="tabpanel" aria-labelledby="progress-tab-analysis" ${selected === 'analysis' ? '' : 'hidden'}>${renderTrainingAnalysis()}</div>`;
}

function switchProgressPanel(panel) {
  const panels = ['garmin', 'cycle', 'analysis'];
  if (!panels.includes(panel)) return;
  panels.forEach((name) => {
    const host = document.getElementById(`progress-panel-${name}`);
    if (host) host.hidden = name !== panel;
    const button = document.querySelector(`.progress-hub-tab[onclick="switchProgressPanel('${name}')"]`);
    if (button) {
      button.classList.toggle('active', name === panel);
      button.setAttribute('aria-selected', String(name === panel));
      button.tabIndex = name === panel ? 0 : -1;
    }
  });
  saveUiState({ progressPanel: panel });
}

function garminCompletionPercent(profile = appData.profile) {
  const configured = Number(profile?.garminCompletionPct);
  return Number.isFinite(configured) && configured >= 40 && configured <= 90 ? Math.round(configured) : 60;
}

function garminCompletionRuleLabel(profile = appData.profile) {
  return `Garmin 跑量達課表 ${garminCompletionPercent(profile)}%（至少 1 km）才自動認列完成`;
}

function activityForDate(activityIndex, dateStr) {
  if (activityIndex instanceof Map) return activityIndex.get(dateStr) || null;
  return activityIndex?.has?.(dateStr) ? { actualKm: Number.POSITIVE_INFINITY, source: 'legacy' } : null;
}

function plannedCompletionTargetKm(day) {
  if (['tempo', 'interval'].includes(day?.type)) return plannedMainTargetKm(day) || Number(day.km) || 0;
  return Number(day?.km) || 0;
}

function plannedTimedQualitySeconds(day) {
  // 舊版課表卡的 steps 只有顯示文案；實際上傳 Garmin 的細分節奏段在
  // workoutStructure。認列時必須優先用正式結構，否則 5/10/5 分鐘會被誤判為
  // 沒有可驗證的時間主課。
  const savedStructure = Array.isArray(day?.workoutStructure) && day.workoutStructure.length
    ? day.workoutStructure
    : null;
  const structuredSteps = Array.isArray(day?.steps) && day.steps.some((step) => step?.kind && step?.end)
    ? day.steps
    : null;
  const sourceSteps = savedStructure || structuredSteps || (typeof workoutStructureForDay === 'function'
    ? workoutStructureForDay(day)
    : day?.steps);
  const collect = (steps) => (steps || []).reduce((total, step) => {
    const ownSeconds = step?.kind === 'interval' && step?.end?.type === 'time'
      ? Math.max(0, Number(step.end.value) || 0)
      : 0;
    return total + ownSeconds + collect(step?.children);
  }, 0);
  return collect(sourceSteps);
}

function completedTimedQualitySeconds(activity) {
  return (activity?.laps || []).reduce((total, lap) => {
    const intensity = String(lap?.intensity || '').toUpperCase();
    return ['ACTIVE', 'MAIN', 'INTERVAL'].includes(intensity)
      ? total + Math.max(0, Number(lap?.duration_min) || 0) * 60
      : total;
  }, 0);
}

function hasRecoveredGarminStepLabels(day, activity) {
  if (!['tempo', 'interval'].includes(day?.type) || !activity?.qualityEligible) return false;
  const prescribedSeconds = plannedTimedQualitySeconds(day);
  const completedSeconds = completedTimedQualitySeconds(activity);
  const targetKm = plannedCompletionTargetKm(day);
  const minimumVolumeKm = targetKm * (garminCompletionPercent() / 100);
  // Garmin preserves the selected step label. Credit later labels only if the
  // prescribed timed quality work and the usual whole-session volume are both present.
  return prescribedSeconds > 0
    && completedSeconds >= prescribedSeconds * 0.9
    && Number(activity?.actualKm) >= minimumVolumeKm;
}

function activityCompletionKm(day, activity) {
  if (hasRecoveredGarminStepLabels(day, activity)) return plannedCompletionTargetKm(day);
  if (['tempo', 'interval'].includes(day?.type) && activity?.qualityEligible) return Number(activity.qualityKm) || 0;
  return Number(activity?.actualKm) || 0;
}

function activityCompletesDay(day, activity) {
  if (!activity) return false;
  if (activity.source !== 'garmin') return true;
  const minimumKm = Math.max(1, plannedCompletionTargetKm(day) * (garminCompletionPercent() / 100));
  return activityCompletionKm(day, activity) >= minimumKm;
}

function makeupCompletionCredits(planDays, activityIndex, today = todayStr()) {
  const sortedDays = [...(planDays || [])].filter((day) => day?.dateStr).sort((a, b) => a.dateStr.localeCompare(b.dateStr));
  const credits = new Map();

  // A deliberately scheduled makeup always takes priority over inferred credit.
  sortedDays.filter((day) => day.isMakeup && day.makeupOf && day.dateStr <= today && activityCompletesDay(day, activityForDate(activityIndex, day.dateStr))).forEach((day) => {
    credits.set(day.makeupOf, { makeupDate: day.dateStr, source: 'scheduled' });
  });

  // Garmin runs on a recovery day can close one recent missed session even when
  // the runner could not schedule the makeup beforehand.
  sortedDays.filter((day) => day.type === 'rest' && day.dateStr <= today && activityForDate(activityIndex, day.dateStr)).forEach((restDay) => {
    const missedDay = sortedDays.filter((day) => {
      const daysApart = Math.round((new Date(`${restDay.dateStr}T00:00:00`) - new Date(`${day.dateStr}T00:00:00`)) / 86400000);
      return day.type !== 'rest' && !day.isMakeup && day.status === 'missed' && !credits.has(day.dateStr) && daysApart >= 1 && daysApart <= 3;
    }).pop();
    if (missedDay && activityCompletesDay(missedDay, activityForDate(activityIndex, restDay.dateStr))) {
      credits.set(missedDay.dateStr, { makeupDate: restDay.dateStr, source: 'garmin-auto' });
    }
  });

  return credits;
}

function trainingCompletionSummary(plan = appData.plan || [], today = todayStr()) {
  const planDays = (plan || []).flatMap((week) => week.days || []);
  const planDayByDate = new Map(planDays.map((day) => [day.dateStr, day]));
  const garminActivity = garminActivityRecords().map((run) => ({
    activityId: run.activityId,
    date: run.date,
    actualKm: Number(run.km) || 0,
    qualityEligible: Boolean(run.qualityEligible),
    qualityKm: Number(run.qualityKm) || 0,
    laps: run.laps || [],
    actualTimeMins: Number(run.durationMin) > 0 ? Number(run.durationMin) : null,
    source: 'garmin'
  }));
  const garminDates = new Set(garminActivity.map((entry) => entry.date));
  const allActivity = [...(appData.log || []).filter((entry) => !garminDates.has(entry.date)), ...garminActivity]
    .filter((entry) => Boolean(planDayByDate.get(entry.date) && entry.date <= today));
  const movedRuns = new Map();
  const activityByDate = new Map();
  for (const entry of allActivity) {
    const assignment = entry.activityId && appData.activityAssignments?.[String(entry.activityId)];
    const target = assignment?.mode === 'makeup' && planDayByDate.get(assignment.targetDate);
    if (target && target.type !== 'rest' && target.dateStr <= today && target.dateStr !== entry.date) {
      movedRuns.set(entry, target);
    } else {
      activityByDate.set(entry.date, entry);
    }
  }
  for (const [entry, target] of movedRuns) {
    if (!activityByDate.has(target.dateStr)) activityByDate.set(target.dateStr, entry);
  }
  const activityDates = new Set(activityByDate.keys());
  const makeupCredits = makeupCompletionCredits(planDays, activityByDate, today);
  for (const [entry, target] of movedRuns) {
    if (activityCompletesDay(target, entry)) makeupCredits.set(target.dateStr, { makeupDate: entry.date, source: 'runner' });
  }
  const elapsedDays = planDays.filter((day) => day.type !== 'rest' && !day.isMakeup && day.dateStr <= today);
  const completedDays = elapsedDays.filter((day) => {
    const activity = activityByDate.get(day.dateStr);
    // Explicit runner confirmation is authoritative. A later short Garmin
    // activity must not turn a manually completed session back into partial.
    return day.status === 'done' || activityCompletesDay(day, activity) || makeupCredits.has(day.dateStr);
  });
  const partialDays = elapsedDays.filter((day) => {
    const activity = activityByDate.get(day.dateStr);
    return activity && day.status !== 'done' && !activityCompletesDay(day, activity) && !makeupCredits.has(day.dateStr);
  });
  const creditedMakeupDates = new Set([...makeupCredits.values()].map((credit) => credit.makeupDate));

  return {
    today,
    planDays,
    planDayByDate,
    allActivity,
    activityByDate,
    activityDates,
    makeupCredits,
    creditedMakeupDates,
    elapsedDays,
    completedDays,
    partialDays,
    elapsedSessions: elapsedDays.length,
    completedSessions: completedDays.length,
    adherence: elapsedDays.length ? Math.round((completedDays.length / elapsedDays.length) * 100) : 0,
    totalKm: allActivity.reduce((sum, entry) => sum + (entry.actualKm || 0), 0)
  };
}

function daysSinceDate(value) {
  if (!value) return null;
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return Math.max(0, Math.round((new Date(`${todayStr()}T00:00:00`) - date) / 86400000));
}

function trainingDataHealth(plan = appData.plan || []) {
  const summary = trainingCompletionSummary(plan);
  const currentWeekStart = weekStartLabel(todayStr());
  const currentWeekDays = summary.elapsedDays.filter((day) => day.dateStr >= currentWeekStart);
  const currentWeekCompleted = currentWeekDays.filter((day) => summary.completedDays.some((completed) => completed.dateStr === day.dateStr));
  const missingReasonDay = summary.elapsedDays.find((day) => day.status === 'missed' && !formatSkipReason(appData.skipReasons?.[day.dateStr]));
  const missedWithoutReason = summary.elapsedDays.filter((day) => day.status === 'missed' && !formatSkipReason(appData.skipReasons?.[day.dateStr])).length;
  const uncreditedRestRuns = summary.allActivity.filter((entry) => {
    const day = summary.planDayByDate.get(entry.date);
    // Extra runs remain in the history, but they are only actionable during
    // the current week. Do not keep an old Sunday run as a permanent alert.
    return entry.date >= currentWeekStart && day?.type === 'rest' && !summary.creditedMakeupDates.has(entry.date);
  }).length;
  const asOf = garminDataUpdatedAt(coachReviewData);
  const syncAge = daysSinceDate(asOf);
  const issues = [];
  if (missedWithoutReason) issues.push(`${missedWithoutReason} 筆跳過尚未記錄原因`);
  if (uncreditedRestRuns) issues.push(`${uncreditedRestRuns} 筆休息日跑步未認列補跑`);
  if (syncAge !== null && syncAge > 2) issues.push(`Garmin 資料已 ${syncAge} 天未更新`);
  if (summary.partialDays.length) issues.push(`${summary.partialDays.length} 堂只有部分跑量，尚未達自動完成門檻`);
  return { summary, issues, missedWithoutReason, missingReasonDate: missingReasonDay?.dateStr || null, uncreditedRestRuns, syncAge, asOf, currentWeekDays, currentWeekCompleted };
}

function latestTrainingCheckin() {
  return [...(appData.checkins || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.weekNum || 0) - Number(a.weekNum || 0))[0] || null;
}

// ============================================================
// 當日出發前調整：模擬真人教練在課前的最後一眼。
// 高溫預報、近期疼痛/疲勞回報、昨日高強度實跑 → 自動把今天的品質課/長跑
// 降階成輕鬆課，並嘗試把原課移到本週稍後仍符合間隔的空檔（找不到就不硬塞）。
// ============================================================
function findRawPlanDay(dateStr) {
  for (const week of appData.plan || []) {
    const day = (week.days || []).find((item) => item.dateStr === dateStr);
    if (day) return { week, day };
  }
  return null;
}

function dailyAdvisoryTriggers(day, ctx = buildContext()) {
  const triggers = [];
  const wx = ctx.weather?.[day.dateStr];
  if (Number(wx?.tmax) >= 34) triggers.push(`預報高溫 ${Math.round(wx.tmax)}°C`);
  const checkin = [...(ctx.checkins || [])].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.weekNum || 0) - Number(a.weekNum || 0))[0] || null;
  if (checkin?.date && daysSinceDate(checkin.date) <= 7) {
    if (checkin.painConcern) triggers.push('近期回報疼痛疑慮');
    else if (Number(checkin.fatigue) >= 4) triggers.push(`疲勞自評 ${checkin.fatigue}/5`);
  }
  try {
    const zones = hrZones(ctx.profile);
    const yesterday = addDaysToDateStr(day.dateStr, -1);
    const hardYesterday = (ctx.garminRuns || [])
      .some((run) => run.date === yesterday && Number(run.km) >= 5 && Number(run.hr) >= zones.tempoLow);
    if (hardYesterday) triggers.push('昨天已有高強度跑，距離品質課不足 48 小時');
  } catch (err) { /* 心率區間資料不足時跳過 */ }
  return triggers;
}

// 把整堂課搬到本週稍後的輕鬆日：前後一天都不能是高強度課，目的日預報不能一樣熱。
function tryMoveSessionWithinWeek(week, fromDay, original) {
  const hardTypes = ['tempo', 'interval', 'long', 'race'];
  const days = week.days || [];
  const candidates = days.filter((item) => item.dateStr > fromDay.dateStr && item.type === 'easy'
    && !item.raceReplacement && item.status !== 'done' && !item.isMakeup);
  for (const candidate of candidates) {
    // 用全計畫找前後日，跨週交界（本週最後一天 vs 下週第一天）也能檢查強度間隔
    const prevDay = findRawPlanDay(addDaysToDateStr(candidate.dateStr, -1))?.day;
    const nextDay = findRawPlanDay(addDaysToDateStr(candidate.dateStr, 1))?.day;
    // fromDay（今天）即將被降階成輕鬆課，不算高強度鄰日
    if (prevDay && prevDay !== fromDay && hardTypes.includes(prevDay.type)) continue;
    if (nextDay && nextDay !== fromDay && hardTypes.includes(nextDay.type)) continue;
    if (Number(trainerWeather?.[candidate.dateStr]?.tmax) >= 34) continue;
    ['type', 'focus', 'km', 'task', 'pace', 'hrTarget', 'steps'].forEach((key) => { candidate[key] = original[key]; });
    candidate.movedFrom = fromDay.dateStr;
    return candidate;
  }
  return null;
}

function applyDailySessionAdvisory() {
  if (!appData?.profile || !Array.isArray(appData.plan) || !appData.plan.length) return null;
  const today = todayStr();
  // 已經調整過今天就不重複。天氣或 Garmin 教練資料是非同步載入的：
  // 同一天內，只要這次可用的資料比上次評估時多（score 變大），就允許重新評估一次，
  // 否則高溫以外的觸發（疼痛回報、昨日高強度）會因為評估時資料還沒到而永遠失效。
  if (appData.lastDailyAdvisory?.date === today) return appData.lastDailyAdvisory;
  const readinessScore = (trainerWeather ? 1 : 0) + (coachReviewData ? 2 : 0);
  const guard = appData.dailyAdvisoryGuard;
  if (guard?.date === today && Number(guard.score) >= readinessScore) return null;
  appData.dailyAdvisoryGuard = { date: today, score: readinessScore };
  const found = findRawPlanDay(today);
  appData.lastDailyAdvisory = null;
  const day = found?.day;
  const isProtectable = day && ['tempo', 'interval', 'long'].includes(day.type)
    && day.status !== 'done' && !day.raceReplacement && !day.isMakeup
    && !coachPrescriptionLocksWeek(found.week);
  if (isProtectable) {
    const triggers = dailyAdvisoryTriggers(day);
    if (triggers.length) {
      const original = { type: day.type, focus: day.focus, km: day.km, task: day.task, pace: day.pace, hrTarget: day.hrTarget, steps: day.steps };
      const originalLabel = trainingTypeLabel(day.type, day.focus, day.dateStr);
      const easyKm = Math.max(3, Math.round((Number(day.km) || 5) * (day.type === 'long' ? 0.6 : 0.7) * 10) / 10);
      const moved = tryMoveSessionWithinWeek(found.week, day, original);
      day.type = 'easy';
      day.focus = 'recovery';
      day.km = easyKm;
      day.task = `輕鬆跑 ${easyKm} km｜出發前調整：${triggers.join('、')}`;
      day.pace = '很輕鬆、可完整對話；狀況不佳就再縮短或改休息';
      day.hrTarget = '';
      day.steps = [];
      day.advisoryAdjusted = true;
      appData.lastDailyAdvisory = { date: today, triggers, originalLabel, movedTo: moved ? moved.dateStr : null };
      recordTrainingEvent('daily-advisory', appData.lastDailyAdvisory);
    }
  }
  saveData(appData);
  return appData.lastDailyAdvisory;
}

// 找最近 60 天內同課型（type 相同、或同 focus 家族）的前一趟實跑，用熱調整配速比較才公平。
// 差距太小（<3 秒/km）視為雜訊，不特別提，避免每趟都念一次數字。
function historyComparisonNote(run, planned) {
  if (!planned) return '';
  try {
    const cutoff = addDaysToDateStr(run.date, -60);
    const prev = (typeof coachRunRecords === 'function' ? coachRunRecords() : [])
      .filter((item) => item.date && item.date < run.date && item.date >= cutoff && item.paceSeconds > 0)
      .map((item) => ({ item, itemPlanned: plannedSessionFor(item) }))
      .filter(({ itemPlanned }) => itemPlanned && (itemPlanned.type === planned.type || (planned.focus && itemPlanned.focus === planned.focus)))
      .sort((a, b) => String(b.item.date).localeCompare(String(a.item.date)))[0];
    if (!prev) return '';
    const currentPace = heatAdjustedPaceSec(run);
    const prevPace = heatAdjustedPaceSec(prev.item);
    if (!currentPace || !prevPace) return '';
    const diff = Math.round(prevPace - currentPace); // 正值＝這次比較快
    if (Math.abs(diff) < 3) return '';
    const typeLabel = trainingTypeLabel(planned.type, planned.focus);
    return `比上次同課型（${prev.item.date.slice(5).replace('-', '/')}）${diff > 0 ? '快' : '慢'} ${Math.abs(diff)} 秒/km`;
  } catch (err) {
    return '';
  }
}

// 里程碑：單次最遠、當月累積跑量新高。資料稀疏（沒有先前紀錄可比）時不誤判成新高，直接跳過。
function runMilestones(run) {
  const milestones = [];
  try {
    if (!run || !run.date || !(Number(run.km) > 0)) return milestones;
    const allRuns = typeof coachRunRecords === 'function' ? coachRunRecords() : [];
    const priorRuns = allRuns.filter((item) => item.date && item.date < run.date && Number(item.km) > 0);
    if (priorRuns.length && Number(run.km) > Math.max(...priorRuns.map((item) => Number(item.km) || 0))) {
      milestones.push(`單次最遠 ${Number(run.km).toFixed(1)} km，刷新個人紀錄`);
    }
    const runMonth = String(run.date).slice(0, 7);
    const monthTotals = new Map();
    allRuns.forEach((item) => {
      // 只累計到這筆跑步當下為止，函數重用在歷史跑步時不會被之後的里程灌水
      if (!item.date || item.date > run.date) return;
      const month = String(item.date).slice(0, 7);
      monthTotals.set(month, (monthTotals.get(month) || 0) + (Number(item.km) || 0));
    });
    const currentTotal = monthTotals.get(runMonth) || 0;
    const priorMonthTotals = [...monthTotals.entries()].filter(([month]) => month !== runMonth).map(([, km]) => km);
    if (priorMonthTotals.length && currentTotal > Math.max(...priorMonthTotals)) {
      milestones.push(`當月累積跑量 ${currentTotal.toFixed(1)} km，創單月新高`);
    }
  } catch (err) { /* 資料不足時跳過 */ }
  return milestones;
}

function postRunVerdict(run, planned = plannedSessionFor(run)) {
  const assignment = activityAssignmentFor(run);
  if (!planned || assignment?.mode === 'extra') {
    return { level: 'neutral', label: '額外跑步已保留', summary: '這趟已記入長期跑量，但不會被誤算為正式課程完成，也不會因此加量。', next: '下一堂仍照正式課表執行。' };
  }
  const targetKm = plannedCompletionTargetKm(planned);
  const activity = { actualKm: run.km, qualityEligible: run.qualityEligible, qualityKm: run.qualityKm, laps: run.laps || [] };
  const recoveredStepLabels = hasRecoveredGarminStepLabels(planned, activity);
  const actualKm = activityCompletionKm(planned, activity);
  const completionPct = targetKm ? Math.round((actualKm / targetKm) * 100) : null;
  if (completionPct !== null && completionPct < garminCompletionPercent()) {
    return { level: 'caution', label: '部分完成', summary: `主課完成 ${completionPct}%（${actualKm.toFixed(1)} / ${targetKm.toFixed(1)} km），我先保留原課表，缺口不會硬塞到明天。`, next: '先把身體養回來；想補跑的話，我只在安全的 3 天內幫你認列。' };
  }
  const milestoneNote = runMilestones(run).map((text) => `🎉 ${text}`).join('；');
  if (assignment?.mode === 'makeup') {
    return { level: 'good', label: '補跑已認列', summary: `我已經把這趟安全地補回你原本漏掉的那堂課，不會重複算跑量，也不會再排一次。${milestoneNote ? ` ${milestoneNote}。` : ''}`, next: '回到原本排程，下一堂照表執行。' };
  }
  const historyNote = historyComparisonNote(run, planned);
  const baseSummary = recoveredStepLabels
    ? `節奏段已完成，且全程 ${Number(run.km).toFixed(1)} km 已達課表跑量；Garmin 誤跳後標成收操的後段已補正認列。`
    : targetKm ? `主課完成 ${completionPct ?? '—'}%，已與當日課表自動對應。` : '已與當日課表自動對應；課表沒有可量化主課距離，因此只保留完成紀錄。';
  const summary = `${baseSummary}${historyNote ? `${historyNote}。` : ''}${milestoneNote ? ` ${milestoneNote}。` : ''}`;
  return { level: 'good', label: '正式課程已完成', summary, next: '先依原定安排恢復；下一週的配速與跑量需綜合主課證據、RPE 與恢復確認，不因單場較快自動上修。' };
}

function trainingAutopilotDecision(plan = appData.plan || []) {
  const health = trainingDataHealth(plan);
  const latestCheckin = latestTrainingCheckin();
  if (latestCheckin?.result === '停止品質課' || latestCheckin?.result === '降載恢復') {
    return { tone: 'danger', title: latestCheckin.result, reason: latestCheckin.safetyNote || latestCheckin.adjustment, next: '下週已套用保護規則；只保留恢復跑或休息，不需要再手動刪課。' };
  }
  if (health.syncAge !== null && health.syncAge > 2) {
    return { tone: 'caution', title: '等待 Garmin 資料確認', reason: `最近一次 Garmin 資料已是 ${health.syncAge} 天前。資料太舊，我不會拿來亂改你的課表。`, next: '先完成正常同步；新資料回來後會自動更新完成度與跑後判讀。' };
  }
  if (health.missedWithoutReason) {
    return { tone: 'caution', title: '先釐清未完成課程', reason: `有 ${health.missedWithoutReason} 堂已過期課程沒有原因；我先按住所有加量建議，免得把補跑誤當成在加量。`, next: '只需補填一次原因，後續的補跑與下週建議會自動處理。' };
  }
  // 排在同步過期與未完成釐清之後：資料健康問題優先於例行的當日降階說明
  const advisory = appData.lastDailyAdvisory;
  if (advisory?.date === todayStr()) {
    return { tone: 'caution', title: '今天已出發前調整', reason: `原定「${advisory.originalLabel}」因${advisory.triggers.join('、')}自動降階為輕鬆跑${advisory.movedTo ? `；原課已移到 ${advisory.movedTo}（本週仍符合強度間隔）` : '；本週找不到安全空檔，原課不硬塞'}。`, next: '照調整後課表執行即可；明天出發前會重新評估。' };
  }
  const latestRun = [...garminActivityRecords()].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  const todayWeek = plan.find(week => (week.days || []).some(day => day.dateStr === todayStr()));
  const todayDay = todayWeek?.days?.find(day => day.dateStr === todayStr());
  const todayCourse = todayDay ? resolveCourse(todayDay, buildContext(), todayWeek).course : null;
  if (todayCourse?.releaseStatus === 'pending') return { tone: 'caution', title: '今天課程尚未放行', reason: (todayCourse.releaseReasons || []).join('；'), next: '先完成恢復與教練確認，不執行或同步這堂預覽課，也不補做其他硬課。' };
  if (latestRun && daysSinceDate(latestRun.date) <= 3) {
    const verdict = postRunVerdict(latestRun);
    return { tone: verdict.level, title: verdict.label, reason: verdict.summary, next: verdict.next };
  }
  const today = findTodayPlanDay()?.day;
  return { tone: 'good', title: today ? '今天照表執行' : '今天安排恢復', reason: today ? `${trainingTypeLabel(today.type, today.focus)} 已排好了；等 Garmin 資料回來，我會自動幫你比對。` : '今天沒有正式跑課；我不會為了湊里程臨時塞課給你。', next: today ? '跑完先讀取 Garmin 實跑；未使用同步或資料未回來時，再用「手動補登」。' : '把睡眠、補水與恢復做好，下一個正式跑課會自動出現在這裡。' };
}

function renderAutopilotDecisionCard(plan = appData.plan || []) {
  const decision = trainingAutopilotDecision(plan);
  const icon = decision.tone === 'danger' ? '🛑' : decision.tone === 'caution' ? '🟡' : '🟢';
  return `<section class="training-status-card ${decision.tone === 'good' ? '' : 'is-attention'}" aria-label="自動訓練決策"><div><div class="training-status-kicker">自動訓練決策</div><div class="training-status-title">${icon} ${reviewEscape(decision.title)}</div><div class="training-status-copy">${reviewEscape(decision.reason)}<br><b>下一步：</b>${reviewEscape(decision.next)}</div></div></section>`;
}

function pendingGarminAssignmentReviews() {
  const earliestDate = addDaysToDateStr(todayStr(), -14);
  return garminActivityRecords().filter((run) => {
    const assignment = activityAssignmentFor(run);
    return run.date >= earliestDate && assignment?.source === 'auto' && assignment.confidence === 'medium';
  });
}

function renderTrainingStatusCard(plan = appData.plan || []) {
  // 提醒資料由 buildStatusReminders（trainer-coach-engine）統一組裝，避免與 planStatus 各算一份。
  const health = trainingDataHealth(plan);
  const { issues, stateTitle, stateCopy, action } = buildStatusReminders(health);
  return `<section class="training-status-card ${issues.length ? 'is-attention' : ''}" aria-label="訓練資料狀態">
    <div><div class="training-status-kicker">本週提醒</div><div class="training-status-title">${reviewEscape(stateTitle)}</div><div class="training-status-copy">${reviewEscape(stateCopy)}</div></div>
    ${action ? `<div class="training-status-actions">${action}</div>` : ''}
  </section>`;
}

// 本週總覽只擁有進度與當前任務；週級規則由 renderCourseDecisionPanel 唯一呈現。
function renderWeekOverviewCard(profile, plan = appData.plan || []) {
  const context = buildContext();
  const status = planStatus(context);
  const pace = heroEasyPaceInfo(profile);
  const goalPace = String(coachReviewData?.goal?.targetPace || '').match(/\d{1,2}:\d{2}/)?.[0]
    || (profile?.racePaceSec ? secToPace(profile.racePaceSec) : '');
  const assessmentHint = getAssessmentCycleHint(plan);
  const recordDate = coachReviewData?.analyticsUpdatedAt || status.health.asOf;
  const recordAge = daysSinceDate(recordDate);
  const targetParts = /^(.*?)\s*（(.+)）$/.exec(status.weekTargetDisplay);
  const week = plan[currentWeek - 1];
  const firstDate = week?.days?.[0]?.dateStr;
  const longKm = Math.max(0, ...(week?.days || []).map((day) => {
    const course = resolveCourse(day, context, week).course;
    return course.type === 'long' ? Number(course.km) || 0 : 0;
  }));
  const hasMileage = status.weekDoneKm > 0 || (coachReviewLoadState === 'ready' && firstDate && recordDate >= firstDate);
  const reviewStatus = coachReviewLoadState === 'locked' ? 'Garmin 資料尚未解鎖'
    : coachReviewLoadState === 'unavailable' ? '目前無法讀取 Garmin 資料'
      : coachReviewLoadState === 'loading' ? '正在讀取 Garmin 資料'
        : recordDate ? `Garmin 資料至 ${recordDate}${coachReviewRefreshFailed ? ' · 暫時無法更新' : ''}` : '尚無 Garmin 更新日期';
  return `<aside class="card automation-brief week-summary" aria-labelledby="week-summary-title">
    <h2 id="week-summary-title">本週進度</h2>
    <dl class="week-summary-km">
      <div><dt>全程實跑</dt><dd>${hasMileage ? `${Number(status.weekDoneKm.toFixed(2))} km` : '尚無實跑資料'}</dd></div>
      <div><dt>主課處方</dt><dd>${reviewEscape(targetParts?.[1] ?? status.weekTargetDisplay)}${targetParts ? `<small>${reviewEscape(targetParts[2])}</small>` : ''}</dd></div>
    </dl>
    <div class="plan-progress-track">
      <div class="plan-progress-line"><span>課程完成</span><strong>${status.currentWeekCompleted}/${status.currentWeekDays} 堂 · ${status.weekProgressPct}%</strong></div>
      <div class="progress-bar-wrap" role="progressbar" aria-label="課程完成進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${status.weekProgressPct}"><div class="progress-bar-fill" style="width:${status.weekProgressPct}%"></div></div>
    </div>
    <p class="week-data-status" role="status">${reviewEscape(reviewStatus)}${recordAge > 2 ? ` · ${recordAge} 天前` : ''}</p>
    <div class="week-summary-actions">
      <button type="button" class="btn btn-secondary" onclick="switchPlanTab('progress')">查看紀錄</button>
      ${coachReviewLoadState === 'locked' || coachReviewLoadState === 'unavailable' || status.health.issues.length ? '<button type="button" class="btn btn-secondary" onclick="switchPlanTab(\'coach\')">查看資料狀態</button>' : ''}
    </div>
    <details class="week-disclosure week-progress-details">
      <summary>配速與進度詳情</summary>
      <dl class="week-summary-facts">
        <div><dt>目標配速</dt><dd>${goalPace ? `${goalPace}/km` : '尚未設定'}</dd></div>
        <div><dt>${reviewEscape(pace.label)}</dt><dd>${reviewEscape(pace.value)}</dd></div>
        ${longKm ? `<div><dt>本週長跑</dt><dd>${longKm} km</dd></div>` : ''}
        <div><dt>全程跑步時間</dt><dd>${status.weekTotalMinutes === null ? '尚缺完整時間' : `${Math.round(status.weekTotalMinutes)} 分鐘`}</dd></div>
      </dl>
      <p class="week-summary-note">${reviewEscape(pace.sub)}</p>
      <p class="week-summary-note">主課處方與全程實跑分開記錄；全程實跑包含熱身與收操。</p>
      ${assessmentHint ? `<p class="week-summary-note">${assessmentHint}</p>` : ''}
      <p class="week-summary-note"><strong>${reviewEscape(status.decision.title)}</strong> · ${reviewEscape(status.decision.next)}</p>
    </details>
  </aside>`;
}

function refreshWeekOverviewCard() {
  const todayStatus = document.querySelector('[data-today-garmin]');
  if (todayStatus) todayStatus.textContent = todayGarminStatus();
  const summary = document.querySelector('#plan-tab-week .week-summary');
  if (!summary) return;
  const expanded = summary.querySelector('details')?.open;
  summary.outerHTML = renderWeekOverviewCard(appData.profile);
  const details = document.querySelector('#plan-tab-week .week-summary details');
  if (expanded && details) details.open = true;
  document.querySelectorAll('[data-course-sync-date]').forEach((notice) => {
    notice.innerHTML = renderCourseSyncNotice(notice.dataset.courseSyncDate);
  });
}

function coachInsightIcon(type) {
  const icons = {
    conclusion: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 12l2 2 4-4"/><path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z"/></svg>',
    evidence: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h3l2-5 4 10 2-5h7"/></svg>',
    execution: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="m17.7 6.3 2-2"/></svg>'
  };
  return icons[type] || icons.evidence;
}

function renderCoachInsightHighlights(content) {
  const text = String(content || '');
  const pattern = /(\d+(?:\.\d+)?\s*km|HR\s*\d+(?:[–-]\d+)?|\d+\s*步／分|\d{1,2}:\d{2}\s*[–-]\s*\d{1,2}:\d{2}(?:\s*@\s*HR\s*\d+(?:[–-]\d+)?)?|A／B)/g;
  let output = '';
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index || 0;
    output += reviewEscape(text.slice(cursor, index));
    output += `<strong class="coach-insight-highlight">${reviewEscape(match[0])}</strong>`;
    cursor = index + match[0].length;
  }
  return `${output}${reviewEscape(text.slice(cursor))}`;
}

function splitCoachInsightItems(items) {
  return (items || []).flatMap((item) => String(item || '')
    .replace(/；/g, '。')
    .split(/。/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `${part.replace(/[。；]+$/, '')}。`));
}

function coachEvidenceMetricLabel(text, index) {
  if (/^本週實跑/.test(text)) return '本週完成';
  if (/^前一週/.test(text)) return '週比變化';
  if (/同心率|輕鬆跑.*配速/.test(text)) return '有氧效率';
  if (/RPE/.test(text)) return '主觀感受';
  if (/恢復訊號|睡眠|HRV|body battery|靜止心率/.test(text)) return '恢復狀態';
  return `觀測 ${index + 1}`;
}

function renderCoachEvidenceMetrics(summary) {
  const metrics = String(summary || '').split(/[；。]/).map((item) => item.trim()).filter(Boolean).slice(0, 5);
  if (!metrics.length) return '';
  return `<dl class="coach-evidence-metrics">${metrics.map((metric, index) => `<div class="coach-evidence-metric"><dt>${coachEvidenceMetricLabel(metric, index)}</dt><dd>${renderCoachInsightHighlights(metric)}</dd></div>`).join('')}</dl>`;
}

function coachActionSteps(response) {
  return String(response || '').split(/[。；]/).map((item) => item.trim()).filter(Boolean)
    .filter((item) => /^(本次|第\s*\d+\s*週|下次|完成這週|再用)/.test(item))
    .slice(0, 3)
    .map((item) => `${item}。`);
}

function earlyFeedbackForCoachBrief(weekNum = currentWeek) {
  return [...(appData.checkins || [])]
    .filter((item) => String(item.note || '').trim() && (item.weekNum === weekNum || item.weekNum === weekNum - 1))
    .sort((left, right) => Math.abs(left.weekNum - weekNum) - Math.abs(right.weekNum - weekNum) || right.weekNum - left.weekNum)[0] || null;
}

function scheduledStrengthRotation(week) {
  return (week?.days || []).flatMap((day) => (day.supportBlocks || []).map((block) => String(block?.title || '')))
    .map((title) => title.match(/肌力\s*([ABC])\b/i)?.[1]?.toUpperCase() || '')
    .filter(Boolean)
    .join(' → ');
}

function alignCoachStrengthAdvice(items, strengthRotation) {
  if (!strengthRotation) return items;
  return items.map((item) => /肌力(?:輪替|安排)/.test(item)
    ? `肌力安排依正式課表：${strengthRotation}。`
    : item);
}

function uniqueCoachItems(groups) {
  const seen = new Set();
  return groups.map((items) => items.filter((item) => {
    const key = String(item || '').replace(/[。；，、,.!?！？\s]/g, '');
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }));
}

function renderCoachAdviceNote(note, { weeksRemaining = null, earlyFeedback = null, planningNote = '', week = null } = {}) {
  // 教練週報常以分號串接多個判讀；顯示時以完整語意片段分欄，避免整段擠進單一卡片。
  const sentences = String(note || '').split(/[；。]/).map((sentence) => sentence.trim()).filter(Boolean).map((sentence) => `${sentence}。`);
  if (!sentences.length) return '';
  let conclusion = sentences.slice(0, 1);
  const remaining = sentences.slice(1);
  // 週報原始資料仍是一段完整教練敘述；顯示層只依可辨識的執行語句分組，
  // 不重寫或改變判定內容。
  const earlyTerrainEvidence = earlyFeedback ? (earlyFeedback.feedbackTerrainEvidence || (typeof coachTerrainEvidence === 'function' ? coachTerrainEvidence(earlyFeedback.weekNum) : null)) : null;
  const earlyResponse = earlyFeedback
    ? String(earlyFeedback.coachFeedbackResponse || (typeof coachResponseToEarlyFeedback === 'function'
      ? coachResponseToEarlyFeedback(earlyFeedback.note, { result: earlyFeedback.result }, Boolean(earlyFeedback.feedbackSafetyConcern), { coachScheduleApplied: earlyFeedback.coachScheduleApplied === true, targetWeek: earlyFeedback.weekNum + 1, terrainEvidence: earlyTerrainEvidence, evidenceWeek: earlyFeedback.weekNum })
      : '')).replace(/^(我讀到你提到：[^。]*。|我已讀到你的備註[^。]*。)\s*/, '')
    : '';
  const actionSignatures = new Set(coachActionSteps(earlyResponse).map((item) => item.replace(/[。；\s]/g, '')));
  const responseAlreadyInNote = earlyFeedback ? remaining.filter((sentence) => /^回饋的實際處置/.test(sentence)) : [];
  const filteredRemaining = remaining.filter((sentence) => !responseAlreadyInNote.includes(sentence) && !actionSignatures.has(sentence.replace(/[。；\s]/g, '')));
  let execution = filteredRemaining.filter((sentence) => /^(本週|下週|今天|仍|肌力|長跑|體感|課表)/.test(sentence));
  let evidence = filteredRemaining.filter((sentence) => !execution.includes(sentence));
  // 判讀依據要看得到真正的實跑數字，否則跑者只會看到一段結論式評語，
  // 無從判斷教練是不是真的讀了這週的紀錄。
  const runnerEvidence = typeof runnerEvidenceSummary === 'function' ? runnerEvidenceSummary() : '';
  const evidenceMetrics = renderCoachEvidenceMetrics(runnerEvidence);
  // 逐週判讀如果彼此不相干，跑者就只能一直看當下這一格。把過去相近條件下的
  // 判定與後續結果放進依據，教練才有「我記得你上次怎麼樣」的連續性。
  const recalled = typeof buildEvidenceSnapshot === 'function' && typeof recallSimilarWeeks === 'function'
    ? recallSimilarWeeks(buildEvidenceSnapshot())
    : [];
  recalled.forEach((line) => evidence.push(`過去相近狀況：${line}。`));
  if (earlyFeedback) {
    const terrainEvidence = earlyTerrainEvidence;
    const signals = Array.isArray(earlyFeedback.feedbackSignals) && earlyFeedback.feedbackSignals.length
      ? earlyFeedback.feedbackSignals
      : (typeof classifyEarlyFeedback === 'function' ? classifyEarlyFeedback(earlyFeedback.note, terrainEvidence) : []);
    const signalText = signals.length ? signals.join('、') : '未偵測到可自動改課的安全或負荷訊號';
    conclusion.push(`已納入跑者回饋；本次判定為「${earlyFeedback.result || '維持'}」。`);
    evidence.push(`跑者回饋重點：${signals.length ? signals.join('、') : '已讀取，未偵測到可自動改課的安全或負荷訊號'}。`);
    // 原始回饋完整保留在歷史紀錄；摘要卡只留可驗證的訊號，避免把跑者原話與
    // 教練處置重複塞進兩張卡片。
    if (earlyFeedback.rejectedOption) evidence.push(`沒有採用的選項：${earlyFeedback.rejectedOption}`);
    execution.push(...coachActionSteps(earlyResponse));
  }
  if (planningNote) execution.push(...String(planningNote).split(/[；。]/).map((item) => item.trim()).filter(Boolean).map((item) => `${item}。`));
  execution = alignCoachStrengthAdvice(execution, scheduledStrengthRotation(week));
  [conclusion, evidence, execution] = uniqueCoachItems([conclusion, evidence, execution]);
  const coachInsightCards = [
    { id: 'conclusion', title: '本週判定', subtitle: '先照這個方向執行', items: conclusion },
    { id: 'evidence', title: '判讀依據', subtitle: '哪些實跑訊號影響了安排', items: evidence },
    { id: 'execution', title: '接下來這樣做', subtitle: '把注意力放在可執行的事', items: execution }
  ];
  const renderCard = (card) => {
    const items = splitCoachInsightItems(card.items.length ? card.items : ['目前沒有需要特別處理的訊號。']);
    return `<article class="coach-insight-card coach-insight-card--${card.id}"><div class="coach-insight-card__header"><span class="coach-insight-card__icon" aria-hidden="true">${coachInsightIcon(card.id)}</span><div><h3 class="coach-insight-card__title">${card.title}</h3><p class="coach-insight-card__subtitle">${card.subtitle}</p></div></div>${card.id === 'evidence' ? evidenceMetrics : ''}<ul class="coach-insight-list coach-insight-list--${card.id}">${items.map((item, index) => `<li class="coach-insight-list__item"><span class="coach-insight-list__bullet" aria-hidden="true">${card.id === 'execution' ? index + 1 : ''}</span><p>${renderCoachInsightHighlights(item)}</p></li>`).join('')}</ul></article>`;
  };
  const status = Number.isFinite(weeksRemaining) ? `距離目標 ${weeksRemaining} 週` : '本週行動指南';
  return `<details class="coach-insight-details" open><summary><span><small>COACHING BRIEF</small><b>本週判讀與執行</b></span><span class="coach-insight-status">${status}</span></summary><section class="weekly-coach-insight" aria-label="教練判讀與執行依據"><div class="coach-insight-grid">${coachInsightCards.map(renderCard).join('')}</div></section></details>`;
}

function historicalWeekCheckin(weekNum) {
  return [...(appData.checkins || [])]
    .filter((item) => Number(item?.weekNum) === Number(weekNum))
    .sort((left, right) => String(right?.date || '').localeCompare(String(left?.date || '')))[0] || null;
}

// 一週不必等到隔週一才可回顧：最後一堂正式課到期且全部完成後，該週的
// 處方已沒有任何可被即時教練調整的空間，必須立刻改讀凍結的當週資料。
function isHistoricalCourseWeek(week, weekNum = currentWeek, today = todayStr()) {
  if (Number(weekNum) < todayWeekNum()) return true;
  if (Number(weekNum) !== todayWeekNum()) return false;
  const scheduledDays = (week?.days || []).filter((day) => day.type !== 'rest' && !day.isMakeup);
  if (!scheduledDays.length || scheduledDays.some((day) => day.dateStr > today)) return false;
  const completedDates = new Set(trainingCompletionSummary([week], today).completedDays.map((day) => day.dateStr));
  return scheduledDays.every((day) => completedDates.has(day.dateStr));
}

function historicalTrainingFeedback({ week, checkin, snapshot, recordedKm, scheduledDays, completedDays }) {
  const plannedKm = Number(weekPlannedKm(week)) || 0;
  const completionRate = scheduledDays.length ? completedDays.length / scheduledDays.length : 0;
  const avgRpe = Number(snapshot?.avgRpe) || 0;
  const sleepHours = Number(snapshot?.sleepHours) || 0;
  const decisionText = `${checkin?.result || ''} ${checkin?.adjustment || ''} ${checkin?.safetyNote || ''}`;
  const performance = [];

  if (completionRate === 1) performance.push('本週正式跑課完整執行');
  else if (completionRate >= 0.75) performance.push('本週大部分正式跑課已完成');
  else if (scheduledDays.length) performance.push('本週課表完成度不足，回顧時應先找出中斷原因');
  else performance.push('本週沒有可判讀的正式跑課');

  if (plannedKm > 0 && recordedKm > 0) {
    const ratio = recordedKm / plannedKm;
    if (ratio > 1.1) performance.push('實跑量高於原定安排，負荷增幅需要留意');
    else if (ratio >= 0.9) performance.push('總跑量大致符合安排');
    else performance.push('實跑量低於原定安排，訓練刺激未完全累積');
  }
  if (avgRpe > 0) {
    if (avgRpe >= 7) performance.push('主觀負荷偏高');
    else if (avgRpe <= 4) performance.push('主觀負荷維持可控');
  }
  if (sleepHours > 0 && sleepHours < 6.5) performance.push('睡眠恢復偏少');

  let takeaway = '當週沒有留下完整評估，因此只保留完成狀況，不推論後續進階。';
  if (/停止品質課|降載恢復|禁止進/.test(decisionText)) takeaway = '當時訊號顯示恢復或品質課尚未穩定，下一步以降載與避免進階為主。';
  else if (/不升級|維持|下修/.test(decisionText)) takeaway = '本週完成度可接受，但尚不足以支持進階；下一步先維持或下修，再用後續課表確認適應。';
  else if (/小幅推進|進階|增加/.test(decisionText)) takeaway = '本週完成與恢復訊號支持小幅推進，但仍應維持原有安全上限。';
  else if (checkin?.result) takeaway = '本週已有正式評估；後續安排以當時留下的判定為準。';

  return `${performance.join('，')}。${takeaway}`;
}

function renderHistoricalCourseDecisionPanel(week) {
  const checkin = historicalWeekCheckin(week?.weekNum);
  const snapshot = checkin?.evidenceSnapshot || null;
  const completion = trainingCompletionSummary([week]);
  const scheduledDays = (week?.days || []).filter((day) => day.type !== 'rest' && !day.isMakeup);
  const completedDays = completion.completedDays.filter((day) => scheduledDays.some((scheduled) => scheduled.dateStr === day.dateStr));
  const actualKm = Number(completion.allActivity.reduce((sum, activity) => sum + (Number(activity.actualKm) || 0), 0).toFixed(1));
  const recordedKm = actualKm || Number(snapshot?.weeklyKm) || 0;
  // 舊回覆混存了活動統計與教練處置；統計由同一份週活動重算，處置仍保留原文。
  const feedbackActions = String(checkin?.coachFeedbackResponse || '')
    .replace(/對照你的實跑紀錄：[^。]*(?:。|$)/g, '').trim();
  const latestRunEvidence = completion.allActivity.length
    ? `對照該週最新實跑紀錄：當週實跑 ${actualKm.toFixed(1)} km／${completion.allActivity.length} 次。`
    : '';
  const result = checkin?.result ? `當週評估為「${checkin.result}」。` : '未留下週評估；保留已排定的正式課程與完成狀態。';
  const trainingFeedback = historicalTrainingFeedback({ week, checkin, snapshot, recordedKm, scheduledDays, completedDays });
  const cards = [
    {
      id: 'conclusion',
      title: '當週判定',
      subtitle: '完成後留下的結論',
      items: [result, checkin?.adjustment || checkin?.safetyNote || '沒有額外的週調整紀錄。']
    },
    {
      id: 'evidence',
      title: '當週實跑依據',
      subtitle: '只讀取該週已留存資料',
      items: [
        recordedKm ? `當週實跑 ${recordedKm} km。` : `當週課表目標 ${weekPlannedKm(week)} km；沒有留存實跑距離。`,
        scheduledDays.length ? `正式跑課完成 ${completedDays.length}/${scheduledDays.length} 堂。` : '',
        snapshot?.priorWeeklyKm ? `前一週實跑 ${snapshot.priorWeeklyKm} km。` : '',
        snapshot?.avgRpe ? `當週平均 RPE ${snapshot.avgRpe}/10。` : '',
        snapshot?.sleepHours ? `當週平均睡眠 ${snapshot.sleepHours} 小時。` : ''
      ].filter(Boolean)
    },
    {
      id: 'execution',
      title: '當時安排與備註',
      subtitle: '保留回顧，不改寫舊課表',
      items: [
        checkin?.note ? `跑者週記：${checkin.note}` : '當週沒有留下跑者週記。',
        latestRunEvidence,
        feedbackActions ? `當時教練處置${checkin.date ? `（紀錄日期 ${checkin.date}）` : ''}：${feedbackActions}` : ''
      ].filter(Boolean)
    }
  ];
  const renderCard = (card) => `<article class="coach-insight-card coach-insight-card--${card.id}"><div class="coach-insight-card__header"><span class="coach-insight-card__icon" aria-hidden="true">${coachInsightIcon(card.id)}</span><div><h3 class="coach-insight-card__title">${card.title}</h3><p class="coach-insight-card__subtitle">${card.subtitle}</p></div></div><ul class="coach-insight-list coach-insight-list--${card.id}">${splitCoachInsightItems(card.items).map((item, index) => `<li class="coach-insight-list__item"><span class="coach-insight-list__bullet" aria-hidden="true">${card.id === 'execution' ? index + 1 : ''}</span><p>${renderCoachInsightHighlights(item)}</p></li>`).join('')}</ul></article>`;
  return `<section class="course-decision-panel course-decision-panel--history" aria-label="歷史週課程摘要"><details class="coach-insight-details" open><summary><span><small>HISTORICAL REVIEW</small><b>第 ${week?.weekNum || currentWeek} 週課程回顧</b></span><span class="coach-insight-status">已凍結</span></summary><section class="weekly-coach-insight" aria-label="歷史週判定與完成紀錄"><div class="coach-insight-overview"><div class="coach-insight-summary"><span class="coach-insight-kicker">本週練跑總結</span><p class="coach-insight-description">${reviewEscape(trainingFeedback)}</p></div></div><div class="coach-insight-grid">${cards.map(renderCard).join('')}</div></section></details></section>`;
}

function renderCourseDecisionPanel(plan = appData.plan || [], phaseRuleText = '') {
  const week = plan[currentWeek - 1];
  if (!week) return '';
  // 歷史週只能使用該週留下的課程與評估快照；即時恢復、近期 RPE、下週處方
  // 都是「現在」的資料，放在舊週會讓同一份教練判讀看似被套用到所有歷史週。
  if (isHistoricalCourseWeek(week)) return renderHistoricalCourseDecisionPanel(week);
  const context = buildContext();
  const decision = resolveWeeklyDecision(context, week);
  if (!decision?.rows.length) return '';
  const weeksRemaining = Math.max(0, plan.length - (week?.weekNum || currentWeek) + 1);
  const focusSummary = String(phaseRuleText || '').replace(/\s*距離目標日還有\s*\d+\s*週。?\s*$/, '');
  const sourceOrder = ['safety-hold', 'safety-override', 'daily-adjust', 'race-adjustment', 'coach-prescription', 'baseline'];
  const overrides = sourceOrder.filter((source) => source !== 'baseline' && decision.sourceCounts[source])
    .map((source) => `${courseResolutionLabel(source)} ${decision.sourceCounts[source]} 堂`);
  // 教練週報一旦要出現，本週執行重點就由它負責；否則同一段焦點文字會上下各印一次。
  const showsCoachBrief = Boolean(decision.coachNote || earlyFeedbackForCoachBrief(week?.weekNum));
  // 週次切換只重繪週區塊；不能沿用前一次頁面渲染的去重記憶，否則沒有週報時
  // 唯一的本週摘要會被誤當成重複內容而整塊消失。
  const showsFocusContext = Boolean(focusSummary) && !showsCoachBrief;
  return `<section class="course-decision-panel" aria-label="課表決策總覽">
    ${showsFocusContext ? `<div class="course-decision-context"><div class="course-focus-icon">🎯</div><div><b>本週執行重點</b><p>${reviewEscape(focusSummary)}</p></div><div class="course-focus-metric"><span>距離目標賽事</span><strong>${weeksRemaining}<small>週</small></strong></div></div>` : ''}
    ${!showsCoachBrief && decision.planningNote ? `<div class="course-decision-note"><div class="course-note-head"><b>本週排課調整</b><span>WEEKLY PLAN UPDATE</span></div><p>${reviewEscape(decision.planningNote)}</p></div>` : ''}
    ${showsCoachBrief ? renderCoachAdviceNote(decision.coachNote || '本週回饋已完成判讀。', { weeksRemaining, earlyFeedback: earlyFeedbackForCoachBrief(week?.weekNum), planningNote: decision.planningNote, week }) : ''}
    ${overrides.some((item) => item.startsWith('教練處方')) ? '<div class="training-status-actions" style="margin-top:10px;justify-content:flex-start"><button class="btn btn-secondary" onclick="switchPlanTab(\'coach\')">查看教練完整依據</button></div>' : ''}
  </section>`;
}


// 同一天同一種調整只留最新一筆：自動校準一天可能跑好幾次，逐筆列出會讓
// 同樣的差異重複出現，看起來像課表被改了很多次。
function dedupePlanChangeItems(history) {
  const latest = new Map();
  for (const item of history) {
    const key = `${item?.date || ''}::${item?.title || ''}`;
    latest.set(key, item); // 後寫入的是較新的一筆
  }
  return [...latest.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

// 差異太多時只先秀前三條，其餘收在展開區，避免一次噴出十幾個週次。
function planChangeSummary(changes) {
  const list = (changes || []).map((change) => reviewEscape(change));
  if (list.length <= 3) return list.join('；');
  return `${list.slice(0, 3).join('；')}<details class="plan-change-more"><summary>其餘 ${list.length - 3} 項調整</summary>${list.slice(3).join('；')}</details>`;
}

function renderPlanChangeTimeline() {
  const items = dedupePlanChangeItems(appData.planChangeHistory || []).slice(0, 4);
  if (!items.length) return '<div class="automation-timeline"><div class="automation-timeline-title">課表變更紀錄</div><p style="margin:7px 0 0;color:var(--c-text-muted);font-size:12px;line-height:1.55">還沒有任何自動調整。等 Garmin 校準、週評估保護或套用檢測之後，我會把前後的差異留在這裡給你看。</p></div>';
  return `<div class="automation-timeline"><div class="automation-timeline-title">課表變更紀錄</div><div class="automation-timeline-list">${items.map((item) => `<div class="automation-timeline-item"><time>${reviewEscape(item.date)}</time><div><b>${reviewEscape(item.title)}</b><br>${planChangeSummary(item.changes)}</div></div>`).join('')}</div></div>`;
}

// 逐週教練決定索引：把「本週有 2 則筆記、上週沒動靜」這種每週決策攤開成
// 可選的週次清單，而不是只能靠日期去對照最近 8 則筆記／4 次排課變更。
let coachWeekIndexSelectedWeek = null;
let coachReviewEvidenceSection = 'current';

const COACH_REVIEW_EVIDENCE_SECTIONS = ['current', 'history', 'signals'];

function selectCoachEvidenceSection(section) {
  if (!COACH_REVIEW_EVIDENCE_SECTIONS.includes(section)) return;
  coachReviewEvidenceSection = section;
  const host = document.getElementById('coach-review-content');
  if (host) host.innerHTML = renderCoachReviewPanel();
  requestAnimationFrame(() => document.querySelector(`[data-coach-evidence-section="${section}"]`)?.focus());
}

function moveCoachEvidenceSection(event) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const currentIndex = COACH_REVIEW_EVIDENCE_SECTIONS.indexOf(coachReviewEvidenceSection);
  const nextIndex = event.key === 'Home'
    ? 0
    : event.key === 'End'
      ? COACH_REVIEW_EVIDENCE_SECTIONS.length - 1
      : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + COACH_REVIEW_EVIDENCE_SECTIONS.length) % COACH_REVIEW_EVIDENCE_SECTIONS.length;
  selectCoachEvidenceSection(COACH_REVIEW_EVIDENCE_SECTIONS[nextIndex]);
}

function coachWeekIndexEntries(plan = appData.plan || []) {
  const notes = [...(coachReviewData?.history || []), ...(appData.garminAnalysisHistory || [])]
    .filter((item) => item?.summary && item?.date);
  const changes = dedupePlanChangeItems(appData.planChangeHistory || []);
  return plan.map((week) => {
    const dates = (week.days || []).map((day) => day.dateStr).filter(Boolean);
    const start = dates[0] || '';
    const end = dates[dates.length - 1] || start;
    return {
      weekNum: week.weekNum,
      notes: start ? notes.filter((item) => item.date >= start && item.date <= end) : [],
      changes: start ? changes.filter((item) => item.date >= start && item.date <= end) : []
    };
  });
}

function renderCoachWeekIndex(plan = appData.plan || []) {
  const entries = coachWeekIndexEntries(plan);
  if (!entries.length || !entries.some((entry) => entry.notes.length || entry.changes.length)) return '';
  const todayWeek = todayWeekNum();
  const selected = entries.some((entry) => entry.weekNum === coachWeekIndexSelectedWeek) ? coachWeekIndexSelectedWeek : todayWeek;
  const options = entries.map((entry) => {
    const count = entry.notes.length + entry.changes.length;
    const label = entry.weekNum === todayWeek
      ? `第 ${entry.weekNum} 週（本週${count ? `・${count} 則` : ''}）`
      : `第 ${entry.weekNum} 週・${count ? `${count} 則` : '無記錄'}`;
    return `<option value="${entry.weekNum}" ${entry.weekNum === selected ? 'selected' : ''}>${reviewEscape(label)}</option>`;
  }).join('');
  return `<section class="coach-history" aria-label="逐週教練決定">
    <div class="week-index-head">
      <div><div class="coach-history-head" style="margin:0"><b>逐週教練決定</b><span>WEEK INDEX</span></div></div>
      <select class="week-index-select" aria-label="選擇週次" onchange="setCoachWeekIndexSelection(this.value)">${options}</select>
    </div>
    <div id="coach-week-index-body">${renderCoachWeekIndexBody(entries.find((entry) => entry.weekNum === selected), todayWeek)}</div>
  </section>`;
}

function renderCoachWeekIndexBody(entry, todayWeek = todayWeekNum()) {
  if (!entry) return '';
  const items = [
    ...entry.notes.map(renderCoachHistoryItem),
    ...entry.changes.map((change) => `<li class="coach-history-item"><time>${reviewEscape(change.date)}</time><div><div class="coach-history-points"><span>${reviewEscape(change.title)}</span></div></div></li>`)
  ].join('');
  const jumpBtn = entry.weekNum < todayWeek
    ? `<div class="training-status-actions" style="margin-top:12px;justify-content:flex-start"><button class="week-index-jump" type="button" onclick="jumpToWeekCoachReview(${entry.weekNum})">查看第 ${entry.weekNum} 週課表回顧 →</button></div>`
    : '';
  if (!items) {
    const emptyCopy = entry.weekNum === todayWeek ? '本週進行中，尚未產生教練回顧紀錄。' : `第 ${entry.weekNum} 週沒有留下教練筆記或排課變更。`;
    return `<div class="week-index-empty">${emptyCopy}</div>${jumpBtn}`;
  }
  return `<ul>${items}</ul>${jumpBtn}`;
}

function setCoachWeekIndexSelection(value) {
  coachWeekIndexSelectedWeek = Number(value);
  const host = document.getElementById('coach-week-index-body');
  if (!host) return;
  const entries = coachWeekIndexEntries(appData.plan || []);
  host.innerHTML = renderCoachWeekIndexBody(entries.find((entry) => entry.weekNum === coachWeekIndexSelectedWeek), todayWeekNum());
}

function renderCoachEvidencePanel({ rawCoachNotes = '', reviewNotice = '', weekIndex = '', checkinHistory = '', dataSignals = '', notes = '' } = {}) {
  const selected = COACH_REVIEW_EVIDENCE_SECTIONS.includes(coachReviewEvidenceSection) ? coachReviewEvidenceSection : 'current';
  const sections = {
    current: {
      label: '本週判讀',
      title: '判讀補充與套用範圍',
      content: `${rawCoachNotes || '<p class="coach-evidence-empty">本週的結論、下一步與 Garmin 關鍵依據已整合在上方；目前沒有額外判讀文字。</p>'}${reviewNotice || ''}`
    },
    history: {
      label: '逐週回顧',
      title: '逐週判讀與課表變更',
      // 逐週索引本身已整合週評估與變更紀錄；不再額外輸出第二條重複的變更時間軸。
      content: `${weekIndex || '<p class="coach-evidence-empty">目前沒有可回顧的逐週判讀。</p>'}${checkinHistory ? `<div class="coach-evidence-subsection">${checkinHistory}</div>` : ''}`
    },
    signals: {
      label: '資料訊號',
      title: 'Garmin 訊號與分析快照',
      content: `${dataSignals || '<p class="coach-evidence-empty">尚無足夠 Garmin 進階訊號；完成同步後會在這裡顯示。</p>'}${notes ? `<section class="coach-history"><div class="coach-history-head"><b>分析快照歷史</b><span>不覆蓋目前訓練設定</span></div><ul>${notes}</ul></section>` : ''}`
    }
  };
  const active = sections[selected];
  return `<section class="coach-evidence" aria-labelledby="coach-evidence-title">
    <div class="coach-evidence-head"><div><div class="coach-evidence-kicker">COACHING RECORD</div><h2 id="coach-evidence-title">需要時再查看完整依據</h2><p>本週結論已在上方；這裡只保留追溯資料，避免重複閱讀。</p></div><span>已整合</span></div>
    <div class="coach-evidence-tablist" role="tablist" aria-label="教練資料閱讀">
      ${Object.entries(sections).map(([id, section]) => `<button type="button" class="coach-evidence-tab ${id === selected ? 'active' : ''}" role="tab" id="coach-evidence-tab-${id}" aria-selected="${id === selected}" aria-controls="coach-evidence-panel-${id}" tabindex="${id === selected ? '0' : '-1'}" data-coach-evidence-section="${id}" onclick="selectCoachEvidenceSection('${id}')" onkeydown="moveCoachEvidenceSection(event)">${section.label}</button>`).join('')}
    </div>
    <div class="coach-evidence-body" id="coach-evidence-panel-${selected}" role="tabpanel" aria-labelledby="coach-evidence-tab-${selected}">
      <div class="coach-evidence-group coach-evidence-group--active"><div class="coach-evidence-group-title">${active.title}</div>${active.content}</div>
    </div>
  </section>`;
}

function coachMemorySummary(item) {
  const text = `${item.title || ''} ${item.action || ''}`;
  if (/Garmin.*(?:校準|調整)|實跑調整/.test(text)) return '依近期實跑資料，已保守調整未來跑量與品質課頻率。';
  if (/行程協商/.test(text)) return '已改排至安全空檔，保留品質課與長跑間隔。';
  if (/不補跑|跳過/.test(text)) return '本週不硬補，直接銜接下一堂正式課表。';
  const firstSentence = String(item.action || '').split(/[。；]/).map((part) => part.trim()).find(Boolean) || '已記錄本次課表判斷。';
  return firstSentence.length > 56 ? `${firstSentence.slice(0, 56)}…` : firstSentence;
}

function renderCoachMemoryCard() {
  const memory = (appData.coachMemory || []).filter((item) => item && item.title).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  // 沒有事件就不占畫面。教練記憶不是要跑者額外管理的工具，只在能解釋目前安排時出現。
  if (!memory.length) return '';
  const renderItem = (item) => `<li class="coach-memory-item"><time>${reviewEscape(item.date || String(item.at || '').slice(0, 10))}</time><div><b>${reviewEscape(item.title)}</b><p class="coach-memory-summary">${reviewEscape(coachMemorySummary(item))}</p>${item.next ? `<small>下一步：${reviewEscape(item.next)}</small>` : ''}<details class="coach-memory-detail"><summary>查看完整變更</summary><p>${reviewEscape(item.action || '沒有額外變更說明。')}</p>${item.rejected ? `<p>未採用：${reviewEscape(item.rejected)}</p>` : ''}</details></div></li>`;
  const recent = memory.slice(0, 3);
  const older = memory.slice(3);
  return `<section class="coach-memory" aria-label="近期教練記憶"><div class="coach-memory-head"><div><div class="coach-evidence-kicker">COACH MEMORY</div><b>近期教練記憶</b><p>只記錄影響課表的判斷，不重複 Garmin 資料。</p></div><span>${memory.length} 筆</span></div><ul>${recent.map(renderItem).join('')}</ul>${older.length ? `<details class="coach-memory-more"><summary>查看其餘 ${older.length} 筆教練記憶</summary><ul>${older.map(renderItem).join('')}</ul></details>` : ''}</section>`;
}

function jumpToWeekCoachReview(weekNum) {
  jumpToPhaseWeek(weekNum);
  switchPlanTab('week');
  document.getElementById('plan-tab-week')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showWeekPlanFromStatus() {
  switchPlanTab('week');
  document.getElementById('plan-tab-week')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function configureGarminCompletionRule() {
  const current = garminCompletionPercent();
  showModal('設定 Garmin 自動完成門檻', `<p style="margin:0 0 14px;line-height:1.65;color:var(--c-text-muted)">同步跑步達到課表距離的指定比例（且至少 1 km）時，我才會自動幫你標完成或認列補跑。手動完成不受這個門檻影響。</p><label class="form-label" for="garmin-completion-pct">課表距離完成比例</label><select id="garmin-completion-pct" class="form-input"><option value="50" ${current === 50 ? 'selected' : ''}>50%｜寬鬆，適合恢復期</option><option value="60" ${current === 60 ? 'selected' : ''}>60%｜建議預設</option><option value="70" ${current === 70 ? 'selected' : ''}>70%｜較嚴謹</option><option value="80" ${current === 80 ? 'selected' : ''}>80%｜接近完整課表</option></select>`, [
    { label: '儲存設定', primary: true, action: () => setGarminCompletionRule() },
    { label: '取消', action: closeModal }
  ]);
}

function setGarminCompletionRule() {
  const value = Number(document.getElementById('garmin-completion-pct')?.value);
  if (![50, 60, 70, 80].includes(value)) return;
  appData.profile = { ...(appData.profile || {}), garminCompletionPct: value };
  recordTrainingEvent('garmin_completion_rule_updated', { detail: `${value}%` });
  saveData(appData);
  closeModal();
  const activeTab = ['week', 'coach', 'checkin', 'progress'].find((tab) => document.getElementById(`plan-tab-${tab}`)?.style.display !== 'none') || 'week';
  renderPlanView();
  showView('plan');
  switchPlanTab(activeTab);
}

function garminDataUpdatedAt(review) {
  if (review?.analyticsStatus === 'missing') return null;
  const date = review?.analyticsUpdatedAt || review?.syncedAt;
  return /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : null;
}

function coachRunStatus() {
  const sync = appData.profile?.coachSync || {};
  if (sync.frequency === 'manual') return { level: 'ok', text: '手動更新排程，無自動時間可比對' };
  const isWeekly = sync.frequency === 'weekly';
  const [hourStr, minuteStr] = String(sync.time || '20:30').split(':');
  const hour = Number.isFinite(Number(hourStr)) ? Number(hourStr) : 20;
  const minute = Number.isFinite(Number(minuteStr)) ? Number(minuteStr) : 30;
  const scheduledDow = isWeekly && Number.isInteger(sync.day) ? sync.day : null;

  const now = new Date();
  const scheduled = new Date(now);
  scheduled.setHours(hour, minute, 0, 0);
  if (scheduledDow !== null) {
    const diff = (scheduled.getDay() - scheduledDow + 7) % 7;
    scheduled.setDate(scheduled.getDate() - diff);
  }
  if (scheduled > now) scheduled.setDate(scheduled.getDate() - (scheduledDow !== null ? 7 : 1));
  const updatedAt = garminDataUpdatedAt(coachReviewData);
  const scheduledDay = new Date(scheduled);
  scheduledDay.setHours(0, 0, 0, 0);
  const isFresh = updatedAt && new Date(`${updatedAt}T00:00:00`) >= scheduledDay;
  if (isFresh) return { level: 'ok', text: '✅ Garmin 實跑資料已更新' };
  const minsSince = Math.round((now - scheduled) / 60000);
  if (minsSince <= 20) return { level: 'running', text: `⏳ 產生中（通常 5–20 分鐘，已 ${Math.max(minsSince, 0)} 分）` };
  if (minsSince <= 45) return { level: 'delayed', text: `⏳ 延遲中（已超過預計時間 ${minsSince} 分）` };
  if (!updatedAt) {
    return { level: 'failed', text: '⚠️ 尚無 Garmin 更新紀錄，請確認帳號授權或手動同步', actionUrl: 'https://github.com/adelbert56/runner/actions/workflows/garmin-sync.yml', actionLabel: '手動補跑 Garmin 同步' };
  }
  return { level: 'failed', text: `⚠️ Garmin 已逾預定檢查時間 ${minsSince} 分鐘（上次更新：${updatedAt}）`, actionUrl: 'https://github.com/adelbert56/runner/actions/workflows/garmin-sync.yml', actionLabel: '手動補跑 Garmin 同步' };
}

function currentTrainingGoalLabel() {
  const profile = appData.profile || {};
  const targetTime = profile.targetTime || '未設定';
  const targetPace = profile.racePaceSec ? `${secToPace(profile.racePaceSec)}/km` : '配速待設定';
  return `${profile.targetDate || '未設定目標日'} · ${targetTime}（${targetPace}）`;
}

function garminActivityRecords() {
  const rawRuns = coachReviewData?.analyticsRuns?.length ? coachReviewData.analyticsRuns : (coachReviewData?.runs || []);
  return rawRuns.map((run) => ({
    activityId: run.activityId || null,
    date: run.date,
    startTime: run.startTime || null,
    name: run.name || 'Garmin 跑步',
    km: Number(run.km) || 0,
    durationMin: Number(run.durationMin) || null,
    pace: run.pace,
    fullPace: run.pace,
    qualityPace: run.qualityPace || null,
    qualityKm: Number(run.qualityKm) || null,
    qualityEligible: Boolean(run.qualityEligible),
    qualitySource: run.qualitySource || 'full-activity-only',
    paceSeconds: paceToSeconds(run.qualityPace || run.pace),
    hr: Number(run.hr) || null,
    qualityHr: Number(run.qualityHr) || null,
    qualityMaxHr: Number(run.qualityMaxHr) || null,
    qualityCadence: Number(run.qualityCadence) || null,
    maxHr: Number(run.maxHr) || null,
    cadence: Number(run.cadence) || null,
    elevationGainM: Number.isFinite(Number(run.elevationGainM)) ? Number(run.elevationGainM) : null,
    temperatureC: Number.isFinite(Number(run.temperatureC)) ? Number(run.temperatureC) : null,
    temperatureSource: run.temperatureSource || null,
    aerobicTe: Number(run.aerobicTe) || null,
    anaerobicTe: Number(run.anaerobicTe) || null,
    vo2max: Number(run.vo2max) || null,
    power: Number(run.power) || null,
    trainingLoad: Number(run.trainingLoad) || null,
    laps: Array.isArray(run.laps) ? run.laps : [],
    terrainSummary: run.terrainSummary && typeof run.terrainSummary === 'object' ? run.terrainSummary : null,
    sessionFamily: run.sessionFamily || 'easy',
    selfEvaluation: run.selfEvaluation || null
  })).filter((run) => run.date && run.km > 0);
}

function coachRunRecords() {
  return garminActivityRecords();
}

function weeklyRunTrend(runs) {
  const groups = new Map();
  runs.forEach((run) => {
    const week = weekStartLabel(run.date);
    const item = groups.get(week) || { week, km: 0, runs: 0 };
    item.km += run.km;
    item.runs += 1;
    groups.set(week, item);
  });
  return [...groups.values()].sort((a, b) => a.week.localeCompare(b.week)).slice(-8).map((item) => ({ ...item, km: Math.round(item.km * 10) / 10 }));
}

function monthlyRunTrend(runs) {
  const groups = new Map();
  runs.forEach((run) => {
    const month = run.date.slice(0, 7);
    const item = groups.get(month) || { month, km: 0, runs: 0 };
    item.km += run.km;
    item.runs += 1;
    groups.set(month, item);
  });
  return [...groups.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-6).map((item) => ({ ...item, km: Math.round(item.km * 10) / 10 }));
}

function renderVolumeBars(trend, { periodKey = 'week', emptyText = '尚無可用的週跑量資料。', label = (period) => period.slice(5), chartClass = '', barMaxHeight = 150 } = {}) {
  if (!trend.length) return `<p style="color:var(--c-text-muted);margin:0">${emptyText}</p>`;
  const max = Math.max(...trend.map((item) => item.km), 1);
  const min = Math.min(...trend.map((item) => item.km));
  return `<div class="trend-bar-chart ${chartClass}">${trend.map((item) => {
    const tone = item.km === max ? ' is-highest' : item.km === min ? ' is-lowest' : '';
    const rank = item.km === max ? '（最高）' : item.km === min ? '（最低）' : '';
    return `<div class="trend-bar-col${tone}"><b class="trend-bar-value">${item.km}</b><div class="trend-bar-fill" title="${reviewEscape(item[periodKey])}：${item.km} km / ${item.runs} 次${rank}" style="height:${Math.max(5, (item.km / max) * barMaxHeight)}px"></div><span class="trend-bar-week">${reviewEscape(label(item[periodKey]))}</span></div>`;
  }).join('')}</div>`;
}

function isStructuredIntervalBlock(laps) {
  const intensities = laps.map((lap) => String(lap?.intensity || '').toUpperCase());
  return intensities.filter((intensity) => intensity === 'ACTIVE').length >= 2
    && intensities.filter((intensity) => intensity === 'RECOVERY').length >= 2;
}

function summarizeSessionLaps(laps, hasStructuredMain, isIntervalBlock = false) {
  const groups = new Map();
  laps.forEach((lap) => {
    const intensity = hasStructuredMain ? String(lap?.intensity || '').toUpperCase() : 'LAP';
    const label = hasStructuredMain ? sessionIntensityLabel(intensity, null, isIntervalBlock) : 'Garmin 計圈';
    const group = groups.get(intensity) || { label, intensity, count: 0, distanceKm: 0, durationMin: 0 };
    group.count += 1;
    group.distanceKm += Number(lap?.distance_km) || 0;
    group.durationMin += Number(lap?.duration_min) || 0;
    groups.set(intensity, group);
  });
  return [...groups.values()].map((group) => ({
    ...group,
    paceSeconds: group.distanceKm > 0 && group.durationMin > 0 ? (group.durationMin * 60) / group.distanceKm : null,
    className: hasStructuredMain ? sessionIntensityClass(group.intensity) : 'neutral'
  }));
}

function summarizeVisibleLapMetrics(laps) {
  const totalDistanceKm = laps.reduce((sum, lap) => sum + (Number(lap?.distance_km) || 0), 0);
  const totalDurationMin = laps.reduce((sum, lap) => sum + (Number(lap?.duration_min) || 0), 0);
  const durationWeightedAverage = (field) => {
    const values = laps.map((lap) => ({ value: Number(lap?.[field]), weight: Number(lap?.duration_min) || 0 }))
      .filter((item) => Number.isFinite(item.value) && item.value > 0 && item.weight > 0);
    const totalWeight = values.reduce((sum, item) => sum + item.weight, 0);
    return totalWeight ? Math.round(values.reduce((sum, item) => sum + item.value * item.weight, 0) / totalWeight) : null;
  };
  return {
    totalDistanceKm,
    averagePace: totalDistanceKm > 0 && totalDurationMin > 0 ? formatPaceSeconds(totalDurationMin * 60 / totalDistanceKm) : '—',
    averageCadence: durationWeightedAverage('avg_cadence'),
    averageHr: durationWeightedAverage('avg_hr')
  };
}

function plannedSessionFor(run) {
  const assignment = activityAssignmentFor(run);
  const targetDate = assignment?.mode === 'extra' ? '' : (assignment?.targetDate || run.date);
  for (const week of appData.plan || []) {
    const day = (week.days || []).find((item) => item.dateStr === targetDate || item.date === targetDate);
    if (day) {
      const extra = assignment?.targetSessionId ? day.extraSessions?.find((session) => session.id === assignment.targetSessionId) : null;
      return extra || resolveCourse(day, buildContext(), week).course;
    }
  }
  return null;
}

function futurePlanSnapshot(fromWeek = currentWeek + 1) {
  return (appData.plan || []).filter((week) => week.weekNum >= fromWeek).map((week) => ({ weekNum: week.weekNum, plannedKm: weekPlannedKm(week), quality: (week.days || []).filter((day) => ['tempo', 'interval'].includes(day.type)).length, deload: Boolean(week.isDeload) }));
}

function recordPlanChange(before, source, title) {
  const after = futurePlanSnapshot();
  const changes = after.map((week) => {
    const previous = before.find((item) => item.weekNum === week.weekNum);
    if (!previous) return '';
    const parts = [];
    if (previous.plannedKm !== week.plannedKm) parts.push(`${previous.plannedKm} → ${week.plannedKm} km`);
    if (previous.quality !== week.quality) parts.push(`品質課 ${previous.quality} → ${week.quality} 堂`);
    if (!previous.deload && week.deload) parts.push('改為恢復週');
    return parts.length ? `第 ${week.weekNum} 週：${parts.join('、')}` : '';
  }).filter(Boolean);
  if (!changes.length) return;
  appData.planChangeHistory = normalizePlanChangeHistory(appData.planChangeHistory);
  const today = todayStr();
  // 同一天同一種調整（例如同天跑了兩次滾動校準）合併成一筆，而不是各自留存——
  // 顯示層原本要在讀取時去重，但寫入端一直重複塞資料，陣列會無止盡變大。
  const existing = appData.planChangeHistory.find((item) => item.date === today && item.title === title);
  if (existing) {
    existing.changes = [...new Set([...existing.changes, ...changes])];
  } else {
    appData.planChangeHistory.push({ date: today, source, title, changes });
  }
  appData.planChangeHistory = appData.planChangeHistory.slice(-30);
  if (typeof recordCoachMemory === 'function') {
    const sourceLabels = { garmin: 'Garmin 實跑調整', checkin: '週評估調整', coach: '教練處方', settings: '訓練設定調整', assessment: '檢測結果調整' };
    const rejected = source === 'garmin' ? '不把單趟實跑直接當成加量依據。' : source === 'checkin' ? '不在恢復證據不足時推進下一週。' : '不改動已完成或歷史課程。';
    recordCoachMemory({ source, title: sourceLabels[source] || '課表調整', action: `${title}：${changes.join('；')}`, rejected, next: '後續依正式課表與下一次 Garmin 實跑持續判讀。' });
  }
}

function sessionQualitySignals(run) {
  const usableLaps = run.laps.filter((lap) => paceToSeconds(lap.pace_per_km));
  const intensity = ['MAIN', 'ACTIVE', 'INTERVAL'].find((item) => usableLaps.some((lap) => String(lap?.intensity || '').toUpperCase() === item));
  const mainLaps = intensity ? usableLaps.filter((lap) => String(lap?.intensity || '').toUpperCase() === intensity) : [];
  if (mainLaps.length < 2) return null;
  const midpoint = Math.ceil(mainLaps.length / 2);
  const average = (items, field) => items.reduce((sum, item) => sum + (Number(item[field]) || 0), 0) / items.length;
  const first = mainLaps.slice(0, midpoint), last = mainLaps.slice(midpoint);
  const paceDelta = Math.round(average(last, 'duration_min') / average(last, 'distance_km') * 60 - average(first, 'duration_min') / average(first, 'distance_km') * 60);
  const hrDelta = first.some((lap) => lap.avg_hr) && last.some((lap) => lap.avg_hr) ? Math.round(average(last, 'avg_hr') - average(first, 'avg_hr')) : null;
  return { paceDelta, hrDelta, label: paceDelta <= 5 ? '主課節奏穩定' : `後半慢 ${paceDelta} 秒/km` };
}

function sessionCoachStory(run) {
  const usableLaps = (run?.laps || []).filter((lap) => paceToSeconds(lap?.pace_per_km) > 0);
  const intensity = ['MAIN', 'ACTIVE', 'INTERVAL'].find((item) => usableLaps.some((lap) => String(lap?.intensity || '').toUpperCase() === item));
  const mainLaps = intensity ? usableLaps.filter((lap) => String(lap?.intensity || '').toUpperCase() === intensity) : [];
  if (mainLaps.length < 2) return null;
  const segmentCount = Math.min(3, mainLaps.length);
  const segments = Array.from({ length: segmentCount }, (_, index) => {
    const laps = mainLaps.slice(Math.floor(index * mainLaps.length / segmentCount), Math.floor((index + 1) * mainLaps.length / segmentCount));
    const distanceKm = laps.reduce((sum, lap) => sum + (Number(lap?.distance_km) || 0), 0);
    const durationMin = laps.reduce((sum, lap) => sum + (Number(lap?.duration_min) || 0), 0);
    const weightedAverage = (field) => {
      const values = laps.map((lap) => ({ value: Number(lap?.[field]), weight: Number(lap?.duration_min) || 0 })).filter((item) => Number.isFinite(item.value) && item.value > 0 && item.weight > 0);
      const weight = values.reduce((sum, item) => sum + item.weight, 0);
      return weight ? Math.round(values.reduce((sum, item) => sum + item.value * item.weight, 0) / weight) : null;
    };
    const paceSeconds = distanceKm > 0 && durationMin > 0 ? Math.round(durationMin * 60 / distanceKm) : null;
    return { label: ['主課前段', '主課中段', '主課後段'][index] || `主課第 ${index + 1} 段`, paceSeconds, pace: paceSeconds ? formatPaceSeconds(paceSeconds) : '—', hr: weightedAverage('avg_hr'), cadence: weightedAverage('avg_cadence') };
  });
  const first = segments[0], last = segments.at(-1);
  const paceDelta = first.paceSeconds && last.paceSeconds ? last.paceSeconds - first.paceSeconds : null;
  const hrDelta = first.hr && last.hr ? last.hr - first.hr : null;
  const paceSummary = paceDelta === null ? '主課配速資料不足，僅保留分段紀錄。' : Math.abs(paceDelta) <= 5 ? '主課前後配速大致穩定。' : paceDelta < 0 ? `後段比前段快 ${Math.abs(paceDelta)} 秒/km。` : `後段比前段慢 ${paceDelta} 秒/km。`;
  const hrSummary = hrDelta === null ? '心率未提供，不判斷心率代價。' : `前後段心率 ${hrDelta >= 0 ? '+' : ''}${hrDelta} bpm。`;
  return { segments, headline: `${paceSummary}${hrSummary}` };
}

function sessionFollowUpAssessment(run, autopilot) {
  const metrics = autopilot?.metrics || {};
  const sampleSize = Math.min(2, Math.max(0, Number(metrics.qualityComparisonSampleSize) || 0));
  const family = { easy: '輕鬆跑', steady: '穩定跑', interval: '間歇', strides: '快段＋恢復' }[metrics.comparisonFamily] || '同課型主課';
  if (!autopilot || autopilot.status !== 'ready') return { title: '等待教練評比', detail: '這堂已保留為訓練紀錄；待 Garmin 教練資料完成後，才會評比未來處方。' };
  if (String(metrics.latestRunDate || '') !== String(run?.date || '')) return { title: '等待本堂納入評比', detail: `目前最新評比截至 ${metrics.latestRunDate || '最近一次同步'}；這堂不會被拿去覆寫歷史課表。` };
  if (!metrics.qualityComparisonReady) return { title: '評比資料累積中', detail: `已收 ${sampleSize}/2 筆${family}主課；完成第二筆可比主課前，後續課表維持原安排。` };
  const volumeFactor = Number(autopilot.volumeFactor) || 1;
  const qualityAction = autopilot.qualityMode === 'skip' ? '品質課暫停' : autopilot.qualityMode === 'reduce' ? '品質課降階' : '品質課維持';
  const volumeAction = volumeFactor === 1 ? '跑量維持' : `未來跑量 ${volumeFactor > 1 ? '+' : ''}${Math.round((volumeFactor - 1) * 100)}%`;
  return { title: `評比完成：${autopilot.label || '維持節奏'}`, detail: `${qualityAction}、${volumeAction}。${autopilot.headline || '近期實跑已納入後續課表判讀。'}` };
}

function plannedMainTargetKm(day) {
  if (!day) return null;
  const structuredSteps = garminManualBuilderSteps(day);
  const mainStep = structuredSteps.find((step) => step.title === '主課' || ['main', 'interval'].includes(step.kind));
  const plannedMainStep = (day.steps || []).find((step) => step?.title === '主課');
  const repeatMeters = [plannedMainStep?.dose, mainStep?.dose, mainStep?.detail, day.task].join(' ').match(/(\d+)\s*[×x]\s*(\d+(?:\.\d+)?)\s*m\b/i);
  if (repeatMeters) return Math.round(Number(repeatMeters[1]) * Number(repeatMeters[2]) / 100) / 10;
  const repeatedInterval = structuredSteps.find((step) => step.kind === 'repeat' && step.children?.some((child) => child.kind === 'interval'));
  const intervalChild = repeatedInterval?.children?.find((child) => child.kind === 'interval');
  if (intervalChild?.end?.type === 'distance' && repeatedInterval?.repetitions) {
    return Math.round(Number(intervalChild.end.value) * Number(repeatedInterval.repetitions) / 100) / 10;
  }
  const text = [mainStep?.dose, mainStep?.detail, day.task, day.detail, day.pace].filter(Boolean).join(' ');
  const match = text.match(/(?:E\s*跑|恢復跑|長跑|慢跑)\s*(\d+(?:\.\d+)?)\s*(?:km|公里)/i) || text.match(/(\d+(?:\.\d+)?)\s*(?:km|公里)/i);
  return match ? Number(match[1]) : garminMainDistanceKm(day);
}

function selectTrainingReport(activityId) {
  selectedTrainingReportActivityId = Number(activityId) || null;
  selectedTrainingReportLapCategory = null;
  refreshTrainingReport();
}

function selectTrainingReportLapCategory(category) {
  selectedTrainingReportLapCategory = category || null;
  refreshTrainingReport();
}

function refreshTrainingReport() {
  const host = document.getElementById('training-report-content');
  if (host) host.innerHTML = renderLatestTrainingReport(coachRunRecords());
}

function openGarminTrainingReport(activityId) {
  const disclosure = document.getElementById('training-report-disclosure');
  if (!disclosure) return;
  switchPlanTab('progress');
  switchProgressPanel('garmin');
  selectTrainingReport(activityId);
  disclosure.open = true;
  disclosure.querySelector('summary')?.focus();
}

function renderLatestTrainingReport(runs) {
  const run = runs.find((item) => item.activityId === selectedTrainingReportActivityId) || runs.at(-1);
  if (!run) return '';
  const assignment = activityAssignmentFor(run);
  const planned = plannedSessionFor(run);
  const mainScope = run.qualityEligible;
  const recoveredStepLabels = planned && hasRecoveredGarminStepLabels(planned, {
    actualKm: run.km,
    qualityEligible: run.qualityEligible,
    qualityKm: run.qualityKm,
    laps: run.laps || []
  });
  // 補正後，三格摘要必須與「完整課程」範圍一致。節奏段仍保留為品質判讀，
  // 但不能再拿來冒充整趟 8.9 km 的全程數字。
  const fullCourseMetrics = Boolean(recoveredStepLabels);
  const courseKm = fullCourseMetrics ? run.km : mainScope ? run.qualityKm : run.km;
  const coursePace = fullCourseMetrics ? (run.fullPace || run.pace) : mainScope ? run.qualityPace : (run.fullPace || run.pace);
  const courseHr = fullCourseMetrics ? run.hr : mainScope ? run.qualityHr : run.hr;
  const courseCadence = fullCourseMetrics ? run.cadence : mainScope ? run.qualityCadence || run.cadence : run.cadence;
  const laps = run.laps.filter((lap) => Number(lap?.distance_km) > 0);
  const status = recoveredStepLabels ? '已補正步驟標籤' : mainScope ? '已辨識主課' : '全程紀錄';
  const statusClass = mainScope ? '' : ' neutral';
  const plannedType = planned ? trainingTypeLabel(planned.type, planned.focus) : '未找到同日課表';
  const goal = planned ? trainingTaskTitle(planned) : '這筆實跑未對應到正式課表';
  const target = [planned?.pace, planned?.hrTarget].filter(Boolean).join(' · ') || '以教練指示與舒適度完成';
  const scopeText = recoveredStepLabels ? `完整課程 ${plannedCompletionTargetKm(planned).toFixed(1)} km` : mainScope ? `主課 ${courseKm?.toFixed(1)} km` : `全程 ${run.km.toFixed(1)} km`;
  const paceMetricLabel = fullCourseMetrics ? '全程配速' : '配速';
  const hrMetricLabel = fullCourseMetrics ? '全程平均心率' : '平均心率';
  const cadenceMetricLabel = fullCourseMetrics ? '全程平均步頻' : '平均步頻';
  const qualityMetricNote = fullCourseMetrics && mainScope
    ? `<span>節奏段品質 <b>${run.qualityPace ? `${reviewEscape(run.qualityPace)}/km` : '—'}${run.qualityHr ? ` · HR ${Math.round(run.qualityHr)}` : ''}${run.qualityCadence ? ` · ${Math.round(run.qualityCadence)} spm` : ''}</b></span>`
    : '';
  const evidence = recoveredStepLabels
    ? 'Garmin 保留原始主課、恢復與收操標籤；因時間型節奏段完整且全程跑量達標，誤跳後的後段僅作標籤補正，不會影響配速與心率品質判讀。'
    : mainScope
    ? '品質判讀只使用 Garmin 明確標記的主課；熱身、恢復與收操仍保留在總負荷，不會拖慢主課成績。'
    : '本次僅用全程呈現，尚不會以此作為主課配速／心率的課表升降依據。';
  const intervalBlock = mainScope && isStructuredIntervalBlock(laps);
  const lapGroups = summarizeSessionLaps(laps, mainScope, intervalBlock);
  const defaultLapCategory = mainScope && lapGroups.some((group) => group.intensity === 'MAIN') ? 'MAIN' : 'ALL';
  const selectedLapCategory = selectedTrainingReportLapCategory === 'ALL' || lapGroups.some((group) => group.intensity === selectedTrainingReportLapCategory)
    ? selectedTrainingReportLapCategory
    : defaultLapCategory;
  const visibleLaps = selectedLapCategory === 'ALL'
    ? laps
    : laps.filter((lap) => (mainScope ? String(lap?.intensity || '').toUpperCase() : 'LAP') === selectedLapCategory);
  const visibleLapMetrics = summarizeVisibleLapMetrics(visibleLaps);
  const visiblePaces = visibleLaps.map((lap) => paceToSeconds(lap.pace_per_km)).filter((pace) => pace > 0);
  const fastestLapPace = visiblePaces.length ? Math.min(...visiblePaces) : 0;
  const slowestLapPace = visiblePaces.length ? Math.max(...visiblePaces) : 0;
  const lapRows = visibleLaps.length
    ? visibleLaps.map((lap, index) => {
      const paceSeconds = paceToSeconds(lap.pace_per_km);
      const relativePace = fastestLapPace && slowestLapPace > fastestLapPace && paceSeconds
        ? 54 + ((slowestLapPace - paceSeconds) / (slowestLapPace - fastestLapPace)) * 46
        : 76;
      const paceGap = paceSeconds && fastestLapPace ? paceSeconds - fastestLapPace : 0;
      const paceRange = slowestLapPace - fastestLapPace;
      const speedHeat = !paceRange || !paceSeconds
        ? 'steady'
        : paceGap <= Math.max(8, paceRange * .25)
          ? 'fast'
          : paceGap <= paceRange * .65
            ? 'steady'
            : 'easy';
      const speedLabel = paceSeconds && fastestLapPace
        ? (paceGap <= 1 ? '最快' : `慢 ${Math.round(paceGap)} 秒`)
        : '配速未提供';
      const label = selectedLapCategory === 'MAIN'
        ? sessionLapDistanceRangeLabel(visibleLaps, index)
        : mainScope ? sessionLapLabel(lap, lap.index || index + 1, true, intervalBlock) : `第 ${index + 1} 圈`;
      return `<div class="session-lap ${mainScope ? sessionIntensityClass(lap.intensity) : 'neutral'}"><span class="col-segment">${reviewEscape(label)}</span><span class="col-rhythm"><span class="session-lap-bar heat-${speedHeat}" title="${reviewEscape(`${lap.pace_per_km || '配速未提供'} · ${speedLabel}/km`)}" aria-label="${reviewEscape(`相對本組最快配速：${speedLabel}/km`)}"><i style="width:${relativePace.toFixed(0)}%"></i>${paceGap <= 1 && paceSeconds ? '<b>最快</b>' : ''}</span></span><span class="col-distance">${Number(lap.distance_km).toFixed(2)} km</span><span class="col-pace">${reviewEscape(lap.pace_per_km || '—')}</span><span class="col-cadence">${Number(lap.avg_cadence) > 0 ? `${Math.round(lap.avg_cadence)} spm` : '—'}</span><span class="col-hr">${Number(lap.avg_hr) > 0 ? `HR ${Math.round(lap.avg_hr)}` : '—'}</span></div>`;
    }).join('')
    : '<p class="session-breakdown-copy">這筆舊資料尚未同步計圈摘要；下次 Garmin 同步後會補上，不影響既有總量與主課判讀。</p>';
  const lapFilters = laps.length ? `<div class="session-lap-filters" role="group" aria-label="篩選課程分段"><button type="button" class="session-lap-filter ${selectedLapCategory === 'ALL' ? 'active' : ''}" onclick="selectTrainingReportLapCategory('ALL')">全部 <small>${laps.length}</small></button>${lapGroups.map((group) => `<button type="button" class="session-lap-filter ${selectedLapCategory === group.intensity ? 'active' : ''}" onclick="selectTrainingReportLapCategory('${group.intensity}')">${reviewEscape(group.label)} <small>${group.count}</small></button>`).join('')}</div>` : '';
  const selectedGroup = lapGroups.find((group) => group.intensity === selectedLapCategory);
  const lapFilterNote = selectedLapCategory === 'ALL'
    ? `顯示全部 ${laps.length} 段 Garmin 分段。`
    : `顯示${selectedGroup?.label || '所選類別'} ${visibleLaps.length} 段；可切換其他類別，不會重複堆疊摘要。`;
  const lapTotalLabel = selectedLapCategory === 'ALL' ? '全部分段合計' : `${selectedGroup?.label || '所選分段'}合計`;
  const lapTotal = visibleLaps.length ? `<div class="session-lap-total" aria-label="${reviewEscape(lapTotalLabel)}"><strong>${reviewEscape(lapTotalLabel)}</strong> <div class="session-lap-total-metrics"><span>總距離 <b>${visibleLapMetrics.totalDistanceKm.toFixed(2)} km</b></span> <span>平均配速 <b>${visibleLapMetrics.averagePace}</b></span> <span>平均步頻 <b>${visibleLapMetrics.averageCadence ? `${visibleLapMetrics.averageCadence} spm` : '—'}</b></span> <span>平均心率 <b>${visibleLapMetrics.averageHr ? `HR ${visibleLapMetrics.averageHr}` : '—'}</b></span></div></div>` : '';
  const autopilot = coachReviewData?.autopilot?.metrics || {};
  const comparisonLabel = { easy: '輕鬆跑', steady: '穩定跑', interval: '間歇', strides: '快段＋恢復' }[autopilot.comparisonFamily] || '主課';
  const confidence = mainScope
    ? `${comparisonLabel}比較資料：最近兩次同課型主課（${autopilot.qualityComparisonSampleSize || 0}/2 筆）；兩筆比較會採較嚴格門檻才下修課表。`
    : '本次尚無主課段別，教練維持保守判讀。';
  const postRun = postRunVerdict(run, planned);
  const signals = sessionQualitySignals(run);
  const coachStory = mainScope ? sessionCoachStory(run) : null;
  const dataQuality = typeof calibrationDataQuality === 'function' ? calibrationDataQuality(run) : null;
  const followUp = sessionFollowUpAssessment(run, coachReviewData?.autopilot);
  const dataLimit = !mainScope
    ? '沒有 Garmin 明確主課標籤；本次只保留紀錄，不作配速調整。'
    : dataQuality?.usable
      ? '路線與環境未觸發校正排除；仍僅作趨勢參考，不因單趟表現調速。'
      : dataQuality
        ? `這趟不作配速調整：${dataQuality.reasons.join('、')}。`
        : '活動條件資料未齊；本次不以環境條件推論能力變化。';
  const feel = run.selfEvaluation;
  const signalText = signals
    ? `${signals.label}${signals.hrDelta !== null ? `；後半心率 ${signals.hrDelta >= 0 ? '+' : ''}${signals.hrDelta} bpm。` : ''}`
    : '';
  const storyRows = coachStory?.segments.map((segment) => `<div class="session-coach-story-row"><b>${reviewEscape(segment.label)}</b><span>${reviewEscape(segment.pace)}/km · ${segment.hr ? `HR ${segment.hr}` : '心率未提供'} · ${segment.cadence ? `${segment.cadence} spm` : '步頻未提供'}</span></div>`).join('') || '';
  const history = runs.slice(-8).reverse().map((item) => `<button class="session-report-history ${item.activityId === run.activityId ? 'active' : ''}" onclick="selectTrainingReport('${item.activityId || ''}')">${reviewEscape(item.date.slice(5))}<small>${item.qualityPace || item.pace || '—'}/km</small></button>`).join('');
  const nextAction = postRun.next;
  const reportTitle = planned ? `${plannedType}完成報告` : `${reviewEscape(run.name)}｜實跑報告`;
  // makeup 的目標日期是唯一資訊（postRun 只講「已認列」不講哪天）；其他模式跟 postRun 完全重複，不重講一次。
  const assignmentDateNote = assignment.mode === 'makeup'
    ? `${assignment.source === 'runner' ? '依你的修正' : '自動'}對應成 ${assignment.targetDate} 的補跑。`
    : '';
  const assignmentConfidenceNote = assignment.confidence === 'medium' ? '低信心，建議確認一次。' : '';
  const assignmentAction = run.activityId ? `<button type="button" class="btn btn-secondary" onclick="openActivityAssignment('${run.activityId}')">這次對應不對？</button>` : '';
  return `<section class="session-report" aria-label="最新訓練報告">
    <div class="session-report-head"><div><div class="session-report-kicker">Training report · Garmin</div><h2 class="session-report-title">${reportTitle}</h2><div class="session-report-meta">${reviewEscape(run.date)} · 全程 ${run.km.toFixed(2)} km · ${formatSessionDuration(run.durationMin)}</div></div><span class="session-report-status${statusClass}">${status}</span></div>
    <div class="session-report-body"><div class="session-report-grid"><div class="session-report-verdict"><div class="session-report-label">這次該怎麼看</div><p class="session-report-summary"><b>${reviewEscape(postRun.label)}</b>　${reviewEscape(postRun.summary)}</p><p class="session-report-note">${evidence}</p><div class="session-next-action"><b>下一步</b><span>${reviewEscape(nextAction)}</span></div></div><aside class="session-report-target"><div class="session-report-label">正式課表對照</div><div class="session-plan-row"><span>課表內容</span><b>${reviewEscape(goal)}</b></div><div class="session-plan-row"><span>目標提示</span><b>${reviewEscape(target)}</b></div>${assignmentDateNote ? `<div class="session-plan-row"><span>對應日期</span><b>${reviewEscape(assignmentDateNote)}</b></div>` : ''}${assignmentConfidenceNote ? `<div class="session-plan-row"><span>可信度</span><b>${assignmentConfidenceNote}</b></div>` : ''}<div class="training-status-actions" style="margin-top:10px;justify-content:flex-start">${assignmentAction}</div></aside></div>
    <div class="session-report-metrics"><div class="session-report-metric"><span>判讀範圍</span><strong>${scopeText}</strong></div><div class="session-report-metric"><span>${paceMetricLabel}</span><strong>${coursePace ? `${reviewEscape(coursePace)}/km` : '—'}</strong></div><div class="session-report-metric"><span>${hrMetricLabel}</span><strong>${courseHr ? `HR ${Math.round(courseHr)}` : '—'}</strong></div></div><div class="session-secondary-metrics"><span>${cadenceMetricLabel} <b>${courseCadence ? `${Math.round(courseCadence)} spm` : '—'}</b></span>${qualityMetricNote}${feel ? `<span>Garmin 自我評量 <b>${garminFeelLabel(feel.feel)} · RPE ${feel.rpe}/10</b></span>` : '<span>Garmin 自我評量 <b>尚未填寫</b></span>'}</div>
    <details class="session-report-details" open><summary>查看分圈配速與教練判讀</summary><div class="session-breakdown"><div class="session-breakdown-card"><h3 class="session-breakdown-title">${mainScope ? '課程分段與配速' : 'Garmin 計圈與配速'}</h3><p class="session-breakdown-copy">${mainScope ? '預設聚焦主課；需要時可切換熱身、活動、恢復、收操或全部。' : '本次沒有可安全判讀的課程段別；以下僅顯示 Garmin 計圈，不會覆寫正式課表。'}</p>${lapFilters}<p class="session-lap-filter-note">${lapFilterNote}</p><div class="session-speed-legend" aria-label="速度熱度說明"><span class="easy">較慢</span><i></i><span class="steady">穩定</span><i></i><span class="fast">較快</span><b>以目前篩選分段的最快配速為基準</b></div><div class="session-lap-table">${visibleLaps.length ? `<div class="session-lap-head"><span class="col-segment">${selectedLapCategory === 'MAIN' ? '公里段' : '分段'}</span><span class="col-rhythm">速度</span><span class="col-distance">距離</span><span class="col-pace">配速</span><span class="col-cadence">步頻</span><span class="col-hr">心率</span></div>` : ''}<div class="session-lap-list">${lapRows}</div>${lapTotal}</div></div><div class="session-coach-callout"><div class="session-report-label">教練判讀</div><strong>${coachStory ? reviewEscape(coachStory.headline) : mainScope ? '主課成績已單獨入帳，不會被熱身與收操稀釋。' : '這筆資料保留為趨勢參考，不會改寫正式課表。'}</strong>${storyRows ? `<div class="session-coach-story" aria-label="依主課進程的判讀">${storyRows}</div>` : ''}<p>${signalText}${confidence}</p><p class="session-coach-limit"><b>資料限制</b>${reviewEscape(dataLimit)}</p><div class="session-follow-up" aria-label="後續課表評比"><b>${reviewEscape(followUp.title)}</b><p>${reviewEscape(followUp.detail)}</p></div></div></div></details><div class="session-report-history-wrap"><div class="session-report-history-label">最近訓練</div><div class="session-report-history" aria-label="近期單堂課報告">${history}</div></div></div>
  </section>`;
}

function renderPaceTrend(runs) {
  const points = runs.filter((run) => run.paceSeconds).slice(-12);
  if (points.length < 2) return '<p style="color:var(--c-text-muted);margin:0">至少需要兩筆含配速的跑步紀錄。</p>';
  const width = 620, height = 218, padX = 42, padTop = 28, padBottom = 34;
  const values = points.map((item) => item.paceSeconds);
  const min = Math.min(...values), max = Math.max(...values);
  const range = Math.max(max - min, 20);
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const latest = points.at(-1);
  const latestDiff = Math.round(latest.paceSeconds - average);
  const x = (index) => padX + (index * (width - padX * 2)) / (points.length - 1);
  const y = (value) => padTop + ((value - min) / range) * (height - padTop - padBottom);
  const coords = points.map((item, index) => `${x(index).toFixed(1)},${y(item.paceSeconds).toFixed(1)}`).join(' ');
  const areaPath = `M ${x(0).toFixed(1)} ${height - padBottom} L ${coords.split(' ').map((pair) => pair.replace(',', ' ')).join(' L ')} L ${x(points.length - 1).toFixed(1)} ${height - padBottom} Z`;
  const gridValues = [min, Math.round((min + max) / 2), max];
  const grid = gridValues.map((value) => `<g><line class="pace-trend-grid" x1="${padX}" x2="${width - padX}" y1="${y(value).toFixed(1)}" y2="${y(value).toFixed(1)}"/><text class="pace-trend-axis-label" x="0" y="${(y(value) + 4).toFixed(1)}">${formatPaceSeconds(value)}</text></g>`).join('');
  const averageY = y(average).toFixed(1);
  const dots = points.map((item, index) => {
    const scope = item.qualityEligible ? `主課 ${item.qualityKm?.toFixed(1) || ''} km` : '全程（未辨識主課）';
    const hr = item.qualityEligible ? item.qualityHr : item.hr;
    return `<circle class="${index === points.length - 1 ? 'pace-trend-latest' : 'pace-trend-dot'}" cx="${x(index).toFixed(1)}" cy="${y(item.paceSeconds).toFixed(1)}" r="${index === points.length - 1 ? 5 : 4}"><title>${reviewEscape(item.date)} · ${scope} · ${formatPaceSeconds(item.paceSeconds)}${hr ? ` · HR ${hr}` : ''}</title></circle>`;
  }).join('');
  const dateLabels = points.map((item, index) => index === 0 || index === points.length - 1 || index % Math.ceil(points.length / 4) === 0 ? `<text class="pace-trend-axis-label" text-anchor="middle" x="${x(index).toFixed(1)}" y="${height - 8}">${reviewEscape(item.date.slice(5))}</text>` : '').join('');
  const latestLabel = latestDiff === 0 ? '持平' : latestDiff < 0 ? `快 ${Math.abs(latestDiff)} 秒/km` : `慢 ${latestDiff} 秒/km`;
  const latestTone = latestDiff <= 0 ? 'positive' : 'caution';
  const activityRows = points.slice(-3).map((item) => {
    const scope = item.qualityEligible ? `主課 ${item.qualityKm?.toFixed(1) || ''} km` : '全程（未辨識主課）';
    const hr = item.qualityEligible ? item.qualityHr : item.hr;
    return `<div class="pace-trend-activity"><span>${reviewEscape(item.date)}</span><b>${formatPaceSeconds(item.paceSeconds)}</b><small>${scope}${hr ? ` · HR ${hr}` : ''}</small></div>`;
  }).join('');
  return `<div class="pace-trend-panel"><div class="pace-trend-summary"><div class="pace-trend-metric"><span>近 ${points.length} 趟配速</span><strong>${formatPaceSeconds(average)}</strong></div><div class="pace-trend-metric"><span>最快紀錄</span><strong>${formatPaceSeconds(min)}</strong></div><div class="pace-trend-metric"><span>最新相較均速</span><strong class="${latestTone}">${latestLabel}</strong></div></div><svg class="pace-trend-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="最近跑步配速趨勢；最新 ${formatPaceSeconds(latest.paceSeconds)}，近 ${points.length} 趟平均 ${formatPaceSeconds(average)}"><defs><linearGradient id="pace-trend-fill" x1="0" x2="0" y1="0"><stop offset="0%" stop-color="#5fae79" stop-opacity=".34"/><stop offset="100%" stop-color="#5fae79" stop-opacity="0"/></linearGradient></defs>${grid}<line x1="${padX}" x2="${width - padX}" y1="${averageY}" y2="${averageY}" stroke="#9aa79f" stroke-width="1.5" stroke-dasharray="5 5"/><path d="${areaPath}" fill="url(#pace-trend-fill)"/><polyline points="${coords}" fill="none" stroke="#24724f" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>${dots}${dateLabels}</svg><div class="pace-trend-legend"><span>主課優先；未辨識時只顯示全程</span><span class="average">近 ${points.length} 趟平均 ${formatPaceSeconds(average)}</span></div><div class="pace-trend-activities">${activityRows}</div></div>`;
}

function weeklyRampInfo(trend) {
  const currentWeekKey = weekStartLabel(todayStr());
  const completeWeeks = trend.filter((item) => item.week !== currentWeekKey);
  if (completeWeeks.length < 2) return null;
  const [prev, last] = completeWeeks.slice(-2);
  if (prev.km < 5) return null;
  const ramp = Math.round(((last.km - prev.km) / prev.km) * 100);
  return { prev, last, ramp };
}

function weekVolumeRecommendation(trend, adherence) {
  const autopilot = coachReviewData?.autopilot;
  if (autopilot && autopilot.status === 'ready') {
    const factor = Number(autopilot.volumeFactor) || 1;
    const tone = factor > 1 ? 'good' : factor < 1 ? 'caution' : 'good';
    const icon = tone === 'good' ? '🟢' : '🟡';
    const verdict = autopilot.label || (factor > 1 ? '可加量' : factor < 1 ? '持平或減量' : '持平');
    const reasonDetail = autopilot.reasons?.[0] ? `（${autopilot.reasons[0]}）` : '';
    return { verdict, tone, icon, reason: `${autopilot.headline || '依 Garmin 近況判讀。'}${reasonDetail}` };
  }
  const info = weeklyRampInfo(trend);
  if (!info) return null;
  const { ramp } = info;
  if (adherence < 70) {
    return { verdict: '持平或減量', tone: 'caution', icon: '🟡', reason: `近期執行率僅 ${adherence}%，低於 70%；這週先把課表完成度補起來，暫不加量。` };
  }
  if (ramp > 15) {
    return { verdict: '減量', tone: 'danger', icon: '🔴', reason: `上週跑量比前週增加 ${ramp}%，超過安全增幅上限（10–15%）；這週建議下修，避免受傷。` };
  }
  if (ramp > 10) {
    return { verdict: '持平', tone: 'caution', icon: '🟡', reason: `上週跑量比前週增加 ${ramp}%，已達安全增幅上限；這週不要再加量。` };
  }
  if (ramp < -30) {
    return { verdict: '持平', tone: 'caution', icon: '🟡', reason: `上週跑量比前週大減 ${Math.abs(ramp)}%；這週先從保守量恢復，不要直接跳回原量。` };
  }
  return { verdict: '可加量', tone: 'good', icon: '🟢', reason: `執行率 ${adherence}%、上週增幅 ${ramp >= 0 ? '+' : ''}${ramp}% 都在安全範圍；這週可小幅加量（建議 +5–10%）。` };
}

function liveCoachPlan() {
  const runs = coachRunRecords();
  const summary = trainingCompletionSummary(appData.plan || []);
  const trend = weeklyRunTrend(runs);
  const recommendation = weekVolumeRecommendation(trend, summary.adherence);
  const reviewedWeek = coachReviewData?.week || {};
  const reviewedPlanStart = coachReviewData?.nextWeek?.weekStart || '';
  // 人工週報描述的是 nextWeek 開始前的那週。只要該週已有 Garmin 實跑，
  // 就不能再用前一週的摘要冒充目前狀況，必須改讀本週的實跑紀錄。
  const hasNewerGarminRuns = Boolean(reviewedPlanStart) && runs.some((run) => run.date >= reviewedPlanStart);
  const hasReviewedWeek = Boolean(reviewedWeek.range || reviewedWeek.label) && !hasNewerGarminRuns;
  const recent = runs.slice(-4);
  const latest = recent.at(-1);
  const averagePace = recent.filter((run) => run.paceSeconds).reduce((sum, run, _, list) => sum + run.paceSeconds / list.length, 0);
  const averageHr = recent.filter((run) => run.hr).reduce((sum, run, _, list) => sum + run.hr / list.length, 0);
  const autopilot = coachReviewData?.autopilot || {};
  const qualityMode = autopilot.qualityMode || '';
  const dataLabel = hasReviewedWeek
    ? `上週回顧 · ${reviewedWeek.range || reviewedWeek.label}`
    : runs.length ? `最近 ${Math.min(runs.length, 4)} 趟 Garmin 跑步` : '尚未有 Garmin 跑步資料';
  const observation = hasReviewedWeek
    ? [
      `上週跑了 ${reviewedWeek.runs ?? '—'} 次、${reviewedWeek.km ?? '—'} km`,
      reviewedWeek.longKm ? `最長 ${reviewedWeek.longKm} km` : '',
      reviewedWeek.avgHr && reviewedWeek.avgHr !== '—' ? `平均心率 HR ${reviewedWeek.avgHr}` : ''
    ].filter(Boolean).join('；')
    : !runs.length
    ? '還沒有足夠的實跑資料，所以先不替你增加強度。'
    : [
      `近期 ${recent.length} 趟平均 ${formatPaceSeconds(averagePace)}${averageHr ? `、HR ${Math.round(averageHr)}` : ''}`,
      latest?.paceSeconds && averagePace ? `最新一趟 ${latest.paceSeconds <= averagePace ? '較近期均速快' : '較近期均速慢'} ${Math.abs(Math.round(latest.paceSeconds - averagePace))} 秒/km` : '',
      `已完成 ${summary.completedSessions}/${summary.elapsedSessions || 0} 堂（${summary.adherence}%）`
    ].filter(Boolean).join('；');
  if (!runs.length) {
    return {
      dataLabel,
      observation,
      verdict: '先維持正式課表',
      tone: 'caution',
      menuTitle: '本週活用菜單：不額外加課',
      steps: ['照正式課表完成輕鬆跑與長跑。', '至少累積 3 次 Garmin 跑步後，再開始用實跑配速、心率與跑量調整。'],
      guardrail: '目前資料不足，先建立規律比加強更重要。'
    };
  }
  if (qualityMode === 'skip' || recommendation?.tone === 'danger' || summary.adherence < 60) {
    return {
      dataLabel,
      observation,
      verdict: recommendation?.verdict || '本週優先恢復',
      tone: 'danger',
      menuTitle: '本週活用菜單：恢復版',
      steps: ['本週品質課改成 30–40 分鐘可對話的輕鬆跑，心率守在輕鬆跑區間。', '跑後做 10 分鐘小腿、臀部與髖部活動度；不加間歇、不補強度。'],
      guardrail: '這是降低負荷，不是偷懶；下週恢復穩定後再把品質課放回來。'
    };
  }
  if (qualityMode === 'reduce' || recommendation?.tone === 'caution') {
    return {
      dataLabel,
      observation,
      verdict: recommendation?.verdict || '維持，品質課降階',
      tone: 'caution',
      menuTitle: '本週活用菜單：保守加強版',
      steps: ['正式品質課保留，但主課只做原本的前 2/3；任何一組開始失控就改回輕鬆跑。', '本週總跑量不再增加，把長跑與收操完整做完。'],
      guardrail: '先把可控的品質做漂亮，不用靠硬撐完成所有組數。'
    };
  }
  return {
    dataLabel,
    observation,
    verdict: recommendation?.verdict || '可維持並小幅加強',
    tone: 'good',
    menuTitle: '本週活用菜單：微量加強',
    steps: ['選一堂輕鬆跑結束後，加 4 × 20 秒放鬆快步；每趟走或慢跑到呼吸恢復再開始。', '總跑量維持原課表，不額外加長跑或再加一堂品質課。'],
    guardrail: '快步是練跑姿與步頻，不是衝刺；腿沉、心率偏高或睡眠差就直接略過。'
  };
}

function renderGarminDecisionSummary() {
  const autopilot = coachReviewData?.autopilot;
  if (!autopilot) return '';
  const metrics = autopilot.metrics || {};
  const volumeFactor = Number(autopilot.volumeFactor) || 1;
  const factorText = volumeFactor === 1 ? '維持原量' : `${volumeFactor > 1 ? '+' : ''}${Math.round((volumeFactor - 1) * 100)}%`;
  const familyLabel = { easy: '輕鬆跑', steady: '穩定跑', interval: '間歇', strides: '快段＋恢復' }[metrics.comparisonFamily] || '主課';
  const comparisonSampleSize = Math.min(2, Math.max(0, Number(metrics.qualityComparisonSampleSize) || 0));
  const qualityMetric = metrics.recentPace
    ? `${formatPaceSeconds(metrics.recentPace)}${metrics.paceDeltaSeconds !== null && metrics.paceDeltaSeconds !== undefined ? ` · ${metrics.paceDeltaSeconds > 0 ? '+' : ''}${metrics.paceDeltaSeconds}s` : ''}${metrics.recentHr ? ` · HR ${Math.round(metrics.recentHr)}` : ''}`
    : comparisonSampleSize
      ? `已收 ${comparisonSampleSize}/2 筆${familyLabel}主課；再完成 ${2 - comparisonSampleSize} 筆才比較`
      : `尚無可比較的${familyLabel}主課；完成 2 筆才比較`;
  const qualityMode = autopilot.qualityMode === 'skip' ? '取消品質課' : autopilot.qualityMode === 'reduce' ? '品質課降階' : '保留品質課';
  return `<div class="coach-decision-garmin" aria-label="Garmin 實跑判讀">
    <div><b>Garmin 實跑判讀</b><span class="coach-pill">${reviewEscape(autopilot.label || '資料判讀中')}</span></div>
    <p>${reviewEscape(autopilot.headline || '近期實跑資料已納入正式課表決策。')}</p>
    <div class="plan-metric-grid">
      <div class="plan-metric"><span class="plan-metric-label">近 14 天</span><strong class="plan-metric-value">${Number(metrics.recentKm || 0).toFixed(1)} km · ${metrics.recentRuns || 0} 次</strong></div>
      <div class="plan-metric"><span class="plan-metric-label">同課型主課觀測</span><strong class="plan-metric-value">${reviewEscape(qualityMetric)}</strong></div>
      <div class="plan-metric"><span class="plan-metric-label">品質／跑量判讀</span><strong class="plan-metric-value">${qualityMode} · ${factorText}</strong></div>
    </div>
  </div>`;
}

function coachNarrativeHighlights(text, limit = 3) {
  const source = String(text || '').replace(/\s+/g, ' ').trim();
  if (!source) return [];
  const highlights = [];
  const add = (value) => {
    const item = String(value || '').trim();
    if (item && !highlights.includes(item)) highlights.push(item);
  };
  if (/全數完成|全部完成|皆完成/.test(source)) add('排定課已全數完成');
  if (/無未排定硬練|沒有額外硬練/.test(source)) add('沒有額外硬練');
  const longRun = source.match(/長跑\s*(?:達到|進到|拉到)?\s*(\d+(?:\.\d+)?)\s*km/i);
  if (longRun) add(`長跑 ${longRun[1]} km 已完成`);
  const volume = source.match(/(?:週跑量|跑量)\s*(?:拉到|調整至|維持)?\s*(\d+(?:\.\d+)?)\s*km/i);
  if (volume) add(`本週跑量以 ${volume[1]} km 為目標`);
  const nextLongRun = source.match(/長跑(?:進到|拉到|維持)\s*(\d+(?:\.\d+)?)\s*km/i);
  if (nextLongRun) add(`下次長跑安排 ${nextLongRun[1]} km`);
  const cadence = source.match(/步頻\s*(\d+(?:\.\d+)?)\s*spm/i);
  if (cadence) {
    add(/已套用|已更新|提醒/.test(source) && !appData.profile?.cadenceCaution
      ? '步頻提醒已解除（目前有效分圈已達標）'
      : /已套用|已更新|提醒/.test(source)
      ? `步頻 ${cadence[1]} spm 的提醒已套用`
      : `步頻 ${cadence[1]} spm（單次觀測）`);
  }
  if (/不(?:再)?排(?:任何)?品質課|品質課.*(?:不排|降階|取消)/.test(source)) add('本週不額外安排品質課');
  if (/恢復|高溫|心率.*(?:偏高|限制)|HR\s*\d+.*(?:限制|偏高)/i.test(source)) add('以恢復與心率反應為優先');
  if (!highlights.length) {
    const fallback = source.split(/[；。]/).map((part) => part.trim()).filter(Boolean)[0] || source;
    add(fallback.length > 36 ? `${fallback.slice(0, 36)}…` : fallback);
  }
  return highlights.slice(0, limit);
}

function renderCoachNarrativeDetail(title, text) {
  const highlights = coachNarrativeHighlights(text);
  return `<section class="coach-narrative"><b>${reviewEscape(title)}</b><ul>${highlights.map((item) => `<li>${reviewEscape(item)}</li>`).join('')}</ul><details class="coach-raw-note"><summary>查看原始紀錄</summary><p>${reviewEscape(text)}</p></details></section>`;
}

function renderCoachHistoryItem(item) {
  const highlights = coachNarrativeHighlights(item.summary, 2);
  const handled = /已套用|已更新|已處理/.test(String(item.summary || ''));
  return `<li class="coach-history-item"><time>${reviewEscape(item.date)}</time><div><div class="coach-history-points">${handled ? '<span class="is-handled">已處理</span>' : ''}${highlights.map((point) => `<span>${reviewEscape(point)}</span>`).join('')}</div><details class="coach-raw-note"><summary>查看原始分析</summary><p>${reviewEscape(item.summary)}</p></details></div></li>`;
}

function renderCoachDecisionWorkspace(plan = appData.plan || []) {
  const context = buildContext();
  const currentPlanWeek = plan[currentWeek - 1];
  const upcomingPlanWeek = plan[currentWeek];
  // 提前安排並不另建一份教練摘要：既有決策區塊直接切到已寫入的下週正式課表。
  const upcomingCoachPrescription = (upcomingPlanWeek?.days || [])
    .some((day) => day.type !== 'rest' && day.coachPlan?.source === 'coach-periodization');
  const displayWeek = upcomingCoachPrescription ? upcomingPlanWeek : currentPlanWeek;
  const decision = resolveWeeklyDecision(context, displayWeek);
  if (!decision?.next) return '';
  const source = decision.next.resolved.source;
  const focus = decision.next.resolved.course;
  const appliedPhase = (displayWeek?.days || []).find((day) => day.type !== 'rest' && day.coachPlan?.phase)?.coachPlan?.phase || displayWeek?.phaseLabel || '';
  const sourceSummary = Object.entries(decision.sourceCounts || {})
    .filter(([key, count]) => key !== 'baseline' && count)
    .map(([key, count]) => `${courseResolutionLabel(key)} ${count} 堂`);
  const riskText = upcomingCoachPrescription
    ? `已依第 ${currentPlanWeek?.weekNum || currentWeek} 週完成紀錄，將${appliedPhase ? `「${appliedPhase}」` : ''}教練處方寫入第 ${displayWeek?.weekNum || currentWeek + 1} 週正式課表。`
    : sourceSummary.length
    ? `本週決策已納入 ${sourceSummary.join('、')}。`
    : '目前沒有需要覆蓋正式課表的風險或教練處方。';
  const nextLabel = `${DOW_NAMES[decision.next.day.dow]} ${decision.next.day.dateStr?.slice(5) || ''}｜${trainingTaskTitle(focus)}`;
  const verdict = upcomingCoachPrescription
    ? '教練處方已套用'
    : source === 'baseline'
    ? '照正式課表穩定執行'
    : `${courseResolutionLabel(source)}已套用`;
  return `<section class="coach-decision-workspace" aria-label="本週教練判讀">
    <div class="coach-decision-hero">
      <div class="coach-decision-summary">
        <div>
          <div class="coach-decision-kicker">本週教練判讀</div>
          <h2 class="coach-decision-headline">${reviewEscape(verdict)}</h2>
          <p class="coach-decision-copy">${reviewEscape(riskText)}</p>
        </div>
        <span class="coach-decision-status">以正式課表為準</span>
      </div>
      <div class="coach-decision-next"><span>${reviewEscape(decision.focusLabel)}</span><div><b>${reviewEscape(nextLabel)}</b><p>${reviewEscape(decision.next.resolved.rationale || '這堂課照正式課表執行。')}</p></div></div>
    </div>
    <div class="training-status-actions coach-decision-actions"><button class="btn btn-primary" onclick="showWeekPlanFromStatus()">查看${upcomingCoachPrescription ? `第 ${displayWeek?.weekNum || currentWeek + 1} 週` : '本週'}正式課表</button><span>訓練安排只以這份正式課表為準。</span></div>
    <details class="coach-decision-evidence"><summary>查看 Garmin 實跑判讀與決策依據</summary>${renderGarminDecisionSummary()}</details>
    ${renderCoachMemoryCard()}
  </section>`;
}

function registrationDistanceKm(value) {
  const match = String(value || '').match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 0;
}

function selectedRegistrationRaceEntries() {
  const personId = appData.profile?.registrationPersonId;
  const entries = registrationRaceData?.entries;
  if (!personId || !Array.isArray(entries)) return [];
  const configuredDates = new Set(Array.isArray(appData.profile?.raceCheckpointDates) ? appData.profile.raceCheckpointDates : []);
  return entries
    .filter((entry) => entry?.personId === personId && configuredDates.has(String(entry.raceDate || '').slice(0, 10)))
    .map((entry) => ({ ...entry, date: String(entry.raceDate || '').slice(0, 10), distanceKm: registrationDistanceKm(entry.distance) }))
    .filter((entry) => entry.date && entry.distanceKm > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function raceCheckpointCandidate(entry) {
  if (!entry?.date || !entry.distanceKm) return null;
  const lower = Math.max(1, entry.distanceKm * 0.75);
  const upper = entry.distanceKm * 1.25;
  return garminActivityRecords()
    .filter((run) => run.date === entry.date && run.km >= lower && run.km <= upper && run.paceSeconds)
    .sort((a, b) => Math.abs(a.km - entry.distanceKm) - Math.abs(b.km - entry.distanceKm))[0] || null;
}

function raceCheckpointType(distanceKm) {
  if (Math.abs(distanceKm - 5) <= 0.6) return 'race_5k';
  if (Math.abs(distanceKm - 10) <= 1) return 'race_10k';
  if (Math.abs(distanceKm - 21.0975) <= 1.5) return 'race_half';
  return 'custom_race';
}

function formatRaceCheckpointResult(run) {
  const seconds = Math.round((run?.paceSeconds || 0) * (run?.km || 0));
  return seconds > 0 ? secToTime(seconds) : '—';
}

function selectRegistrationRunner(personId) {
  const person = (registrationRaceData?.people || []).find((item) => item.id === personId);
  if (!person || !appData.profile) return;
  const targetYear = String(appData.profile.targetDate || todayStr()).slice(0, 4);
  const checkpointDates = (registrationRaceData?.entries || [])
    .filter((entry) => entry?.personId === personId)
    .filter((entry) => String(entry.raceDate || '').startsWith(`${targetYear}-10-`))
    .filter((entry) => {
      const distanceKm = registrationDistanceKm(entry.distance);
      return distanceKm >= 8 && distanceKm <= 12;
    })
    .map((entry) => String(entry.raceDate).slice(0, 10))
    .filter((date, index, dates) => dates.indexOf(date) === index)
    .sort();
  appData.profile.registrationPersonId = personId;
  appData.profile.raceCheckpointDates = checkpointDates;
  saveData(appData);
  refreshCoachReviewPanels();
}

function recordRaceCheckpointResult(entryId) {
  const entry = selectedRegistrationRaceEntries().find((item) => item.id === entryId);
  const run = raceCheckpointCandidate(entry);
  if (!entry || !run) return;
  const assessment = {
    date: entry.date,
    type: raceCheckpointType(entry.distanceKm),
    result: formatRaceCheckpointResult(run),
    distanceKm: entry.distanceKm,
    rpe: 0,
    notes: `Garmin 賽事對照｜${entry.raceName || '十月檢查賽'}｜${run.km.toFixed(2)} km · ${run.pace || '配速未回傳'}${run.hr ? ` · HR ${run.hr}` : ''}`
  };
  saveAssessmentEntry(assessment);
  const assessmentIndex = (appData.assessments || []).findIndex((item) => item.date === assessment.date && item.type === assessment.type);
  const analysisHost = document.getElementById('progress-panel-analysis') || document.getElementById('training-analysis-content');
  if (analysisHost) analysisHost.innerHTML = renderTrainingAnalysis();
  showModal(
    '確認這場比賽成績？',
    `<p style="margin:0 0 10px;line-height:1.7"><b>${reviewEscape(entry.raceName || '十月檢查賽')}</b><br>${reviewEscape(entry.date)} · ${entry.distanceKm} km<br>Garmin 偵測：${run.km.toFixed(2)} km · ${reviewEscape(assessment.result)} · ${reviewEscape(run.pace || '配速未回傳')}${run.hr ? ` · HR ${run.hr}` : ''}</p><p style="margin:0;color:var(--c-text-muted);line-height:1.65">套用後才會以這場成績重算後續週的配速；已完成的課表與紀錄不會被覆寫。</p>`,
    [
      { label: '套用並調整後續課表', primary: true, action: () => applyAssessmentToPlan(assessmentIndex) },
      { label: '只保留成績', action: closeModal }
    ]
  );
}

function renderRaceCheckpointPanel() {
  if (registrationRaceLoadState === 'loading') {
    return '<div class="card" style="border-left:4px solid var(--c-primary)"><div class="card-title">🏁 十月實戰檢查</div><p style="margin:0;color:var(--c-text-muted)">正在讀取本機報名管理的賽事安排…</p></div>';
  }
  if (!registrationRaceData) return '';
  const people = Array.isArray(registrationRaceData.people) ? registrationRaceData.people : [];
  if (!appData.profile?.registrationPersonId) {
    const options = people.map((person) => `<option value="${reviewEscape(person.id)}">${reviewEscape(person.name || '未命名跑者')}</option>`).join('');
    return `<div class="card" style="border-left:4px solid var(--c-primary)"><div class="card-title">🏁 十月實戰檢查</div><p style="margin:4px 0 12px;color:var(--c-text-muted);line-height:1.65">10 月安排的 10K 賽事會作為連續三週的實戰檢查：第一場看速度基準、第二場看恢復與穩定、第三場再決定十一月如何調整。先選擇你的報名資料；此設定只保存在這台裝置。</p><select class="form-input" onchange="selectRegistrationRunner(this.value)"><option value="">選擇你的報名資料</option>${options}</select></div>`;
  }
  const entries = selectedRegistrationRaceEntries();
  if (!entries.length) {
    return '<div class="card" style="border-left:4px solid var(--c-orange)"><div class="card-title">🏁 十月實戰檢查</div><p style="margin:0;color:var(--c-text-muted)">目前選定的跑者沒有 10 月 8–12 km 賽事。可重新選擇報名資料，或在報名管理補上賽事。</p></div>';
  }
  const rows = entries.map((entry, index) => {
    const run = raceCheckpointCandidate(entry);
    const status = entry.date > todayStr()
      ? `尚未舉行 · 第 ${index + 1} 場檢查`
      : run
        ? `已偵測 Garmin 成績 · ${run.km.toFixed(2)} km · ${formatRaceCheckpointResult(run)}${run.hr ? ` · HR ${run.hr}` : ''}`
        : '尚未找到符合距離的 Garmin 跑步';
    const plan = index === 0 ? '看目前速度基準' : index === 1 ? '確認恢復與穩定性' : '依累積成果調整十一月';
    return `<div style="display:flex;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--c-border);align-items:center"><div><b>${reviewEscape(entry.date)} · ${reviewEscape(entry.raceName || '10K 賽事')}</b><div style="font-size:13px;color:var(--c-text-muted);margin-top:3px">${entry.distanceKm} km · ${plan}<br>${reviewEscape(status)}${entry.isRegistered ? '' : ' · 報名尚未完成'}</div></div>${run ? `<button class="btn btn-primary" style="white-space:nowrap;font-size:12px;padding:7px 10px" data-entry-id="${reviewEscape(entry.id)}" onclick="recordRaceCheckpointResult(this.dataset.entryId)">確認成績</button>` : ''}</div>`;
  }).join('');
  return `<div class="card" style="border-left:4px solid var(--c-primary)"><div style="display:flex;justify-content:space-between;gap:12px;align-items:start"><div><div class="card-title">🏁 十月實戰檢查</div><p style="margin:4px 0 10px;color:var(--c-text-muted);line-height:1.65">賽後我只會先幫你配對 Garmin；等你按「確認成績」，才會用結果去調整未來課表。三場會一起看，不會只憑單場就大幅改動。</p></div><button class="btn btn-secondary" style="font-size:12px;padding:6px 10px;white-space:nowrap" onclick="appData.profile.registrationPersonId=''; appData.profile.raceCheckpointDates=[]; saveData(appData); refreshCoachReviewPanels()">更換跑者</button></div>${rows}</div>`;
}

async function loadRegistrationRaceCheckpoints() {
  registrationRaceLoadState = 'loading';
  refreshCoachReviewPanels();
  try {
    const response = await fetch('/api/registration-data', { cache: 'no-cache' });
    if (!response.ok) throw new Error('registration data unavailable');
    const data = await response.json();
    registrationRaceData = {
      people: Array.isArray(data?.people) ? data.people : [],
      entries: Array.isArray(data?.entries) ? data.entries : []
    };
    registrationRaceLoadState = 'ready';
  } catch {
    // 報名資料只在本機伺服器提供；公開網站不顯示此私人區塊。
    registrationRaceData = null;
    registrationRaceLoadState = 'unavailable';
  }
  refreshCoachReviewPanels();
}

function renderCoachDecisionCard(runs) {
  const latest = runs.at(-1);
  const recovery = typeof recoverySignalStatus === 'function' ? recoverySignalStatus() : null;
  const quality = latest && typeof calibrationDataQuality === 'function' ? calibrationDataQuality(latest) : null;
  const latestTerrain = latest?.terrainSummary;
  const scheduledRaces = (appData.plan || []).flatMap((week) => week.days || []).filter((day) => day.type === 'race' && day.dateStr <= todayStr()).sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  const race = scheduledRaces[0];
  const raceCheck = race ? appData.raceRecoveryChecks?.[race.dateStr] : null;
  const recoveryBlocked = raceCheck && (raceCheck.pain !== 'none' || raceCheck.gait !== 'normal' || Number(raceCheck.fatigue) >= 4);
  const recoveryMetrics = [
    recovery?.sleepHours ? `近 ${recovery.samples} 天平均睡眠 ${recovery.sleepHours} 小時` : null,
    recovery?.hrvOvernight && recovery?.hrvWeekly ? `HRV ${recovery.hrvOvernight}（個人週基準 ${recovery.hrvWeekly}）` : recovery?.hrvStatus ? `Garmin HRV 狀態 ${recovery.hrvStatus}` : null,
    recovery?.bodyBatteryHigh ? `Body Battery 高點平均 ${recovery.bodyBatteryHigh}` : null,
  ].filter(Boolean).join('；');
  const recoveryDetail = recovery?.strained
    ? `目前先暫緩：${recovery.concerns.join('、')}。至少兩項同時警示才會暫緩。`
    : recovery
      ? `${recoveryMetrics || `近 ${recovery.samples} 天已有恢復資料`}；目前未同時出現兩項警示。`
      : '尚未取得睡眠、HRV 或 Body Battery；不以恢復資料推進課表。';
  const totalClimb = Number(latest?.elevationGainM);
  const rawTemperature = latest?.temperatureC;
  const activityTemperature = rawTemperature === null || rawTemperature === undefined || rawTemperature === ''
    ? null
    : Number(rawTemperature);
  const hasActivityTemperature = Number.isFinite(activityTemperature);
  const activityTemperatureLabel = hasActivityTemperature
    ? `活動平均溫度 ${activityTemperature.toFixed(1)}°C（Garmin）`
    : '本次同步未回傳活動溫度';
  const activityHumidity = typeof activityForecastHumidity === 'function' ? activityForecastHumidity(latest) : null;
  const activityHumidityLabel = Number.isFinite(activityHumidity)
    ? `活動時段濕度 ${Math.round(activityHumidity)}%（Open-Meteo 預報）`
    : '活動時段濕度尚無對應的氣象預報';
  const latestRunFacts = [
    latest?.date ? `${latest.date}${Number.isFinite(Number(latest?.km)) ? `・${Number(latest.km).toFixed(1)} km` : ''}` : null,
    Number.isFinite(totalClimb) ? `總爬升 ${totalClimb}m` : null,
    activityTemperatureLabel,
    activityHumidityLabel,
  ].filter(Boolean).join('；');
  const runConditionDetail = quality?.usable
    ? `${latestRunFacts || '最近一趟活動'}。未偵測到跑步機或陡坡限制${hasActivityTemperature ? '；活動溫度已納入熱度校正，未達 35°C 的排除門檻' : '；本次未以活動溫度校正'}，可作趨勢參考；不會直接改寫你的配速。`
    : quality
      ? `${latestRunFacts || '最近一趟活動'}。本次不拿來校正配速：${quality.reasons.join('、')}。`
      : '尚無可用跑步資料，無法判斷是否適合用來調整課表。';
  const terrainDetail = latestTerrain?.segments?.length
    ? `已按每 ${latestTerrain.segment_m}m 分段；最高坡度 ${latestTerrain.max_abs_grade_pct}%。上／下坡會與配速、心率、步頻一起保留。`
    : latest?.terrainDetailStatus === 'missing-activity-id'
      ? `這筆本機快照缺少 Garmin 活動連結${Number.isFinite(totalClimb) ? `；目前只知道總爬升 ${totalClimb}m` : ''}。按「同步 Garmin」後，系統會自動嘗試建立逐段坡度摘要；不需要重跑或手動補登。`
      : latest?.terrainDetailStatus === 'detail-unavailable'
        ? `Garmin 此次未提供可讀的詳細高度資料${Number.isFinite(totalClimb) ? `；目前只知道總爬升 ${totalClimb}m` : ''}。系統會保留總爬升判讀，不需要重跑或手動補登。`
        : `這筆活動沒有每段坡度資料${Number.isFinite(totalClimb) ? `；目前只知道總爬升 ${totalClimb}m` : ''}。它只影響這趟能否作平路趨勢參考，不需要你重跑或手動補登。`;
  const rows = [
    { label: '身體恢復（睡眠／HRV／Body Battery）', state: recovery?.strained ? '先暫緩' : recovery?.concerns?.length ? '需留意' : recovery ? '無雙重警示' : '尚無資料', detail: recoveryDetail },
    { label: '最新一趟是否可用來調整課表', state: quality?.usable ? '可作趨勢參考' : quality ? '不拿來調速' : '尚無跑步資料', detail: runConditionDetail },
    { label: '路線坡度細節（選填）', state: latestTerrain?.segments?.length ? '有分段細節' : '未提供', detail: terrainDetail },
    { label: '賽後恢復回報（比賽後才需要）', state: !race ? '目前不用填' : recoveryBlocked ? '先暫緩' : raceCheck ? '已回報' : '待回報', detail: !race ? '下一場賽事後 48 小時內，再填疲勞、疼痛與步態；現在不需要做任何事。' : raceCheck ? `${race.dateStr} 已記錄：疲勞 ${raceCheck.fatigue || '—'}/5、${raceCheck.pain === 'none' ? '無疼痛' : '有疼痛'}、${raceCheck.gait === 'normal' ? '步態正常' : '步態改變'}` : `${race.dateStr} 賽後請在 48 小時內填寫，未齊前不進階速度與長跑` },
  ];
  const allow = !recovery?.strained && quality?.usable && !recoveryBlocked && (!race || Boolean(raceCheck));
  const nextLong = (appData.plan || []).flatMap((week) => week.days || []).find((day) => day.type === 'long' && Number(day.km) >= 16 && day.dateStr <= todayStr());
  return `<section class="coach-decision-card ${allow ? 'is-ready' : 'is-hold'}" aria-label="本週放行判讀"><div class="coach-decision-head"><div><div class="training-status-kicker">COACH READINESS</div><h2>本週放行判讀</h2><p>${allow ? '證據完整，僅依正式課表保守前進；不會因單趟跑得快而跳級。' : '目前不以資料推進配速或長跑；先補齊或排除下列訊號。'}</p></div><span class="coach-decision-status">${allow ? '可維持／保守前進' : '暫緩進階'}</span></div><div class="coach-evidence-list">${rows.map((row) => `<div class="coach-evidence-row"><b>${reviewEscape(row.label)}</b><span class="coach-evidence-state">${reviewEscape(row.state)}</span><p>${reviewEscape(row.detail)}</p></div>`).join('')}</div><div class="coach-decision-actions">${race && !raceCheck ? `<button class="btn btn-primary" onclick="openRaceRecoveryCheckin('${race.dateStr}')">填寫賽後恢復</button>` : ''}${nextLong ? `<button class="btn btn-secondary" onclick="openFuelingLog('${nextLong.dateStr}')">${appData.fuelingLogs?.[nextLong.dateStr] ? '查看／更新長跑補給' : '記錄長跑補給'}</button>` : ''}<span>賽事角色：9/20 為基準檢測；11/8 與 11/15 需連同恢復資料判讀。</span></div></section>`;
}

function renderCoachDecisionFlowCard(runs) {
  const hasEvidence = runs.length > 0;
  const evidenceDetail = hasEvidence
    ? '已有實跑資料可供比對；同步只刷新證據，不會自行改寫課表。'
    : '尚無可用實跑；先同步 Garmin 或手動補登，再開始比對。';
  const qualityDetail = hasEvidence
    ? '品質課還會比對主課完成度；總公里數不是唯一答案。'
    : '取得實跑後，才會依課表結構檢查主課品質。';
  return `<section class="coach-flow-card" aria-label="教練判讀順序">
    <div class="coach-flow-head"><div><div class="training-status-kicker">HOW RUNNER DECIDES</div><h2>先知道判讀順序，再看本週結論</h2><p>Garmin 提供實跑證據；教練邏輯才負責決定下週是否維持、調整或降載。</p></div><span class="coach-flow-status">${hasEvidence ? '已有實跑證據' : '等待實跑證據'}</span></div>
    <ol class="coach-flow-grid">
      <li class="coach-flow-step"><span class="coach-flow-index">1</span><div><b>取得實跑與回饋</b><p>${evidenceDetail}</p></div></li>
      <li class="coach-flow-step coach-flow-step--quality"><span class="coach-flow-index">2</span><div><b>確認主課品質</b><p>${qualityDetail}</p></div></li>
      <li class="coach-flow-step"><span class="coach-flow-index">3</span><div><b>形成教練建議</b><p>把完成狀態、恢復與風險一起看，不因單趟跑得快就跳級。</p></div></li>
      <li class="coach-flow-step"><span class="coach-flow-index">4</span><div><b>保留歷史週判讀</b><p>已結束週維持當時快照；新資料不回頭覆寫原本決策。</p></div></li>
    </ol>
  </section>`;
}

function renderTrainingAnalysis() {
  const runs = coachRunRecords();
  // 完成度／提醒／自動決策已各自固定在本週總覽與教練建議；進度分頁只保留
  // 趨勢和預測；單堂分析由 Garmin 紀錄開啟。
  if (!runs.length) return `<div class="card"><div class="card-title">📈 訓練分析</div><p style="color:var(--c-text-muted);margin:0">尚無 Garmin 資料；目前課表採「設定基準」模式。完成至少 3 筆有效跑步同步後，才會顯示趨勢並校正未來週課表。</p></div>${renderFitnessProjectionCard()}${renderCoachDecisionFlowCard(runs)}`;
  const trend = weeklyRunTrend(runs);
  const monthlyTrend = monthlyRunTrend(runs);
  const latestMonth = monthlyTrend.at(-1);
  const averageMonthlyKm = monthlyTrend.reduce((sum, item) => sum + item.km, 0) / monthlyTrend.length;
  const peakMonth = monthlyTrend.reduce((peak, item) => item.km > peak.km ? item : peak, monthlyTrend[0]);
  const recent = runs.slice(-4);
  const averagePace = recent.filter((run) => run.paceSeconds).reduce((sum, run, _, list) => sum + run.paceSeconds / list.length, 0);
  const averageHr = recent.filter((run) => run.hr).reduce((sum, run, _, list) => sum + run.hr / list.length, 0);
  const lastFourKm = trend.slice(-4).reduce((sum, item) => sum + item.km, 0);
  const averageCadence = recent.filter((run) => run.cadence).reduce((sum, run, _, list) => sum + run.cadence / list.length, 0);
  const elevation = recent.reduce((sum, run) => sum + (run.elevationGainM || 0), 0);
  const averageLoad = recent.filter((run) => run.trainingLoad).reduce((sum, run, _, list) => sum + run.trainingLoad / list.length, 0);
  const latestVo2Run = [...runs].reverse().find((run) => run.vo2max);
  const latestVo2 = latestVo2Run?.vo2max;
  const latestVo2Label = latestVo2Run?.date ? `活動回傳 VO₂ Max · ${latestVo2Run.date.slice(5).replace('-', '/')}` : '活動回傳 VO₂ Max';
  const longestRun = runs.filter((run) => run.date >= addDaysToDateStr(todayStr(), -27)).reduce((max, run) => Math.max(max, Number(run.km) || 0), 0);
  const rampNote = (() => {
    const info = weeklyRampInfo(trend);
    if (!info) return '';
    const { prev, last, ramp } = info;
    const [tone, text] = ramp > 15
      ? ['bad', `上週跑量比前週增加 ${ramp}%，超過安全增幅（10–15%），受傷風險升高；這週建議持平或下修。`]
      : ramp > 10
        ? ['warn', `上週跑量比前週增加 ${ramp}%，已達安全增幅上限（10–15%）；這週不要再加量。`]
        : ramp < -30
          ? ['warn', `上週跑量比前週大減 ${Math.abs(ramp)}%；若非減量週，這週從保守量恢復，不要直接跳回原量。`]
          : ['good', `上週跑量增幅 ${ramp >= 0 ? '+' : ''}${ramp}%，在安全範圍（≤10%）內。`];
    return `<div class="trend-ramp trend-ramp-${tone}"><i class="trend-ramp-dot" aria-hidden="true"></i><div><b>週增幅監控</b><p>${text}（${prev.km} → ${last.km} km）</p></div></div>`;
  })();
  const analyticsDate = reviewEscape(coachReviewData.analyticsUpdatedAt || coachReviewData.updatedAt);
  // 版面現代化：先給總覽數字與趨勢圖，再看最近一次報告與放行判讀；判讀流程說明收合在最後。
  return `<div class="card trend-card analysis-layout-a"><div class="trend-card-head"><div class="trend-card-icon" aria-hidden="true">📈</div><div><h2 class="trend-card-title">訓練摘要與趨勢</h2><span class="trend-card-badge">Garmin 最近 ${runs.length} 筆</span></div><span class="trend-card-updated">📅 Garmin 資料匯至 <b>${analyticsDate}</b></span></div>
    <div class="trend-hero-row"><div class="trend-hero-item trend-hero-primary"><span class="trend-hero-label"><i aria-hidden="true">🛣️</i>近四週全程實跑</span><strong class="trend-hero-value">${lastFourKm.toFixed(1)}<small>km</small></strong></div><div class="trend-hero-item"><span class="trend-hero-label"><i aria-hidden="true">👟</i>近四週最長跑</span><strong class="trend-hero-value">${longestRun ? `${longestRun.toFixed(1)}<small>km</small>` : '—'}</strong></div><div class="trend-hero-item"><span class="trend-hero-label"><i aria-hidden="true">⏱️</i>最近四趟平均配速</span><strong class="trend-hero-value">${formatPaceSeconds(averagePace)}</strong></div><div class="trend-hero-item"><span class="trend-hero-label"><i aria-hidden="true">❤️</i>最近四趟平均心率</span><strong class="trend-hero-value">${averageHr ? `HR ${Math.round(averageHr)}` : '—'}</strong></div></div>

    <p class="analysis-scope-note">里程為全程實跑，包含熱身與收操；主課處方另行記錄，不以兩者相除判定完成度。</p>
    <div class="analysis-chart-grid"><section class="analysis-chart-card analysis-volume-card"><div class="analysis-chart-heading"><div><b>跑量趨勢</b><p>依 Garmin 實跑加總，包含額外跑步。</p></div><span class="pace-trend-badge">距離</span></div><div class="volume-trend-stack"><section class="volume-trend-section volume-trend-section--weekly"><div class="volume-trend-subhead"><b><i aria-hidden="true"></i>週跑量</b><span>短週期 · 最近 8 週</span></div>${renderVolumeBars(trend, { chartClass: 'trend-bar-chart--weekly', barMaxHeight: 86 })}</section><section class="volume-trend-section volume-trend-section--monthly"><div class="volume-trend-subhead"><b><i aria-hidden="true"></i>月跑量</b><span>長週期 · 最近 6 個月份</span></div>${renderVolumeBars(monthlyTrend, { periodKey: 'month', emptyText: '尚無可用的月跑量資料。', label: (month) => month.slice(5), chartClass: 'trend-bar-chart--monthly', barMaxHeight: 86 })}</section></div><div class="volume-trend-insights"><div class="volume-insight-head"><b>跑量摘要</b><span>Garmin 實跑</span></div><div class="volume-insight-grid"><div class="volume-insight"><span>${reviewEscape(latestMonth.month)} 累積</span><strong>${latestMonth.km}<small> km</small></strong></div><div class="volume-insight"><span>本月跑步次數</span><strong>${latestMonth.runs}<small> 次</small></strong></div><div class="volume-insight"><span>近六個月平均</span><strong>${averageMonthlyKm.toFixed(1)}<small> km</small></strong></div><div class="volume-insight"><span>單月最高</span><strong>${peakMonth.km}<small> km</small></strong><em>${reviewEscape(peakMonth.month)}</em></div></div></div></section><section class="analysis-chart-card analysis-chart-card--pace"><div class="analysis-chart-heading"><div><b>最近跑步配速</b><p>最新 12 趟；以每公里配速呈現，數字越小越快。</p></div><span class="pace-trend-badge">Garmin 實跑</span></div>${renderPaceTrend(runs)}</section></div>
    <div class="trend-monitor"><div class="trend-monitor-top"><div class="trend-monitor-col">${rampNote || '<div class="trend-ramp trend-ramp-good"><i class="trend-ramp-dot" aria-hidden="true"></i><div><b>週增幅監控</b><p>資料不足，暫無法評估增幅。</p></div></div>'}</div><div class="trend-monitor-divider"></div><div class="trend-monitor-col trend-advanced-head"><b>進階訓練指標</b><p>只顯示 Garmin 有回傳的數值；這些資料會提供教練建議作為恢復與負荷判讀的依據。</p></div></div><div class="trend-tile-grid"><div class="trend-tile"><span class="trend-tile-label">最近四趟平均步頻</span><strong class="trend-tile-value">${averageCadence ? `${Math.round(averageCadence)} spm` : '—'}</strong></div><div class="trend-tile"><span class="trend-tile-label">最近四趟累積爬升</span><strong class="trend-tile-value">${elevation ? `${Math.round(elevation)} m` : '—'}</strong></div><div class="trend-tile"><span class="trend-tile-label">最近四趟平均負荷</span><strong class="trend-tile-value">${averageLoad ? Math.round(averageLoad) : '—'}</strong></div><div class="trend-tile"><span class="trend-tile-label">${latestVo2Label}</span><strong class="trend-tile-value">${latestVo2 || '—'}</strong></div></div></div>
    <details class="analysis-fold"><summary><span>查看完整跑步紀錄</span><b>${runs.length} 筆</b></summary>${renderAnalysisRunTable(runs)}</details>
  </div>${renderFitnessProjectionCard()}${renderCoachDecisionCard(runs)}<details class="analysis-fold analysis-flow-fold"><summary><span>教練怎麼判讀：先看什麼、再看什麼</span></summary>${renderCoachDecisionFlowCard(runs)}</details>`;
}

function renderAnalysisRunTable(runs) {
  const recent = runs.slice(-12).reverse();
  const rows = recent.map((run) => `<tr><td>${reviewEscape(run.date)}</td><td class="run-name">${reviewEscape(run.name || 'Garmin 跑步')}</td><td>${Number.isFinite(run.km) && run.km > 0 ? run.km.toFixed(2) : '—'}</td><td>${reviewEscape(run.fullPace || run.pace || '—')}</td><td>${run.hr > 0 ? reviewEscape(run.hr) : '—'}</td></tr>`).join('');
  return `<section class="analysis-run-records" aria-label="最近跑步明細"><div class="analysis-chart-heading"><div><h3>跑步紀錄</h3><p>最近 12 趟 · 全程實跑資料</p></div><span class="pace-trend-badge">${recent.length} 筆</span></div><div class="table-scroll" tabindex="0" role="region" aria-label="跑步紀錄，窄螢幕可左右滑動"><table class="log-table analysis-log-table"><caption>全程配速與心率；主課品質請查看單堂分析。</caption><thead><tr><th scope="col">日期</th><th scope="col">活動名稱</th><th scope="col">全程 km</th><th scope="col">配速 /km</th><th scope="col">心率 bpm</th></tr></thead><tbody>${rows || '<tr><td colspan="5">尚無可顯示紀錄</td></tr>'}</tbody></table></div><p class="analysis-scope-note">缺值顯示「—」。手機可左右滑動表格查看完整欄位。</p></section>`;
}

function coachGoalGapDiffMin() {
  const coachTarget = coachReviewData?.goal?.target;
  const myTime = appData.profile?.targetTime;
  if (!coachTarget || !myTime) return null;
  const coachMatch = String(coachTarget).match(/(\d+):(\d{2})/);
  if (!coachMatch) return null;
  const coachSec = parseInt(coachMatch[1], 10) * 3600 + parseInt(coachMatch[2], 10) * 60;
  const mySec = timeToSec(myTime);
  if (!mySec || !coachSec) return null;
  const diffMin = Math.round((coachSec - mySec) / 60);
  return Math.abs(diffMin) < 6 ? null : diffMin;
}

function coachGoalGapNote(compact = false) {
  // 教練評估在檢測日之前只是持續滾動的推測，不是實測結果；
  // 沒有實際做過檢測（appData.assessments）就不該拿這個推測去說「目標需要校準」。
  if (!appData.assessments?.length) return '';
  const coachTarget = coachReviewData?.goal?.target;
  const myTime = appData.profile?.targetTime;
  if (!coachTarget || !myTime) return '';
  const coachMatch = String(coachTarget).match(/(\d+):(\d{2})/);
  if (!coachMatch) return '';
  const coachSec = parseInt(coachMatch[1], 10) * 3600 + parseInt(coachMatch[2], 10) * 60;
  const mySec = timeToSec(myTime);
  if (!mySec || !coachSec) return '';
  const diffMin = Math.round((coachSec - mySec) / 60);
  if (Math.abs(diffMin) < 6) return '';
  const dist = goalDistanceKm(appData.profile);
  const paceGapSec = Math.round((coachSec - mySec) / dist);
  if (diffMin > 0) {
    const body = `你的訓練設定目標 <b>${reviewEscape(myTime)}</b> 比教練評估（${reviewEscape(coachTarget)}）快 ${diffMin} 分鐘（每公里快約 ${paceGapSec} 秒）。課表配速是照 ${reviewEscape(myTime)} 生成的，恐超出目前能力，練了容易受傷或爆掉。建議到「⚙️ 修改設定」把目標時間改成教練評估值，或先照教練當週課表執行。`;
    return compact
      ? `<div class="week-goal-alert caution"><span aria-hidden="true">⚠️</span><span><strong>目標需要校準</strong><br>${body}</span></div>`
      : `<p style="margin:8px 0 0;font-size:13px;line-height:1.6;color:var(--c-orange)">⚠️ ${body}</p>`;
  }
  const body = `你的訓練設定目標 ${reviewEscape(myTime)} 比教練評估（${reviewEscape(coachTarget)}）保守 ${Math.abs(diffMin)} 分鐘，課表強度會偏低；若想跟上教練進度，可把目標時間調快。`;
  return compact
    ? `<div class="week-goal-alert info"><span aria-hidden="true">ℹ️</span><span><strong>目標設定較保守</strong><br>${body}</span></div>`
    : `<p style="margin:8px 0 0;font-size:13px;line-height:1.6;color:var(--c-text-muted)">ℹ️ ${body}</p>`;
}

// 週期只有這一個讀取入口，自適應就掛在這裡：時間軸、提前排課、處方寫入全部
// 共用同一份數字，不會出現「畫面顯示一套、實際排課另一套」。
function coachPeriodization() {
  const raw = Array.isArray(coachReviewData?.periodization) ? coachReviewData.periodization : [];
  return typeof adaptCoachPeriodization === 'function' ? adaptCoachPeriodization(raw) : raw;
}

function coachPhaseForDate(dateStr) {
  if (!dateStr) return null;
  const t = new Date(`${dateStr}T00:00:00`).getTime();
  if (Number.isNaN(t)) return null;
  for (const phase of coachPeriodization()) {
    const start = new Date(`${phase.start}T00:00:00`).getTime();
    if (Number.isNaN(start)) continue;
    const end = start + (phase.weeks || 1) * 7 * 86400000;
    if (t >= start && t < end) return phase;
  }
  return null;
}

function coachPhaseForWeek(week) {
  if (!Array.isArray(week?.days)) return null;
  // 計畫週與教練階段的週界不同（週日 vs 週一起算），用多數決：
  // 一週七天各自判定階段，取涵蓋天數最多者，避免跨界那 1–2 天拉錯階段。
  const counts = new Map();
  for (const day of week.days) {
    const phase = coachPhaseForDate(day.dateStr);
    if (!phase) continue;
    const key = `${phase.phase}:${phase.start}`;
    const entry = counts.get(key) || { phase, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  let best = null;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  return best ? best.phase : null;
}

function coachReviewForWeek(week) {
  if (!Array.isArray(week?.days)) return null;
  const reviews = [coachReviewData?.nextWeek, ...(coachReviewData?.confirmedWeeks || [])];
  if (week.coachContinuation && Array.isArray(coachReviewData?.history)) {
    reviews.push(...coachReviewData.history.slice().reverse().map(entry => entry?.planSnapshot));
  }
  return reviews.find((review) => review?.weekStart && week.days.some((day) => day.dateStr === review.weekStart)) || null;
}

function coachWeekMatches(week) {
  return Boolean(coachReviewForWeek(week));
}

// week.targetKm 是課表產生器分配每日課表前的參考目標，calcWorkoutKm/
// calcLongRunKm 依課型權重分天配額後，加總本來就會小於這個目標（權重
// 設計上就留了緩衝，不是要湊滿）。凡是要顯示「這週排了多少 km」的地方，
// 一律用這個函式加總實際排定課表，不要直接讀 week.targetKm——不然這裡
// 跟每日卡片、跟本週跑量進度條會各講各的數字。
function weekPlannedKm(week) {
  return Math.round((week?.days || []).reduce((sum, day) => {
    if (day.type === 'rest' || day.isMakeup) return sum;
    if (day.raceDistanceStatus === 'unconfirmed') return sum;
    // 以賽代訓的 km 可以是 0；比賽距離另存於 raceDistanceKm，仍是正式週負荷。
    const km = day.type === 'race' || day.raceReplacement === 'race'
      ? Number(day.raceDistanceKm) || Number(day.km) || 0
      : Number(day.km) || 0;
    return sum + km;
  }, 0) * 10) / 10;
}

function effectiveWeekVolumeTarget(week, context = null) {
  // 與每日卡片共用最終處方；週報原始目標尚未扣除賽後恢復／安全覆寫。
  context = context || (typeof buildContext === 'function' ? buildContext() : null);
  const days = (week?.days || []).map((day) => context && typeof resolveCourse === 'function'
    ? resolveCourse(day, context, week).course : day);
  const numericKm = weekPlannedKm({ days });
  const unknownRaces = days.filter((day) => day.raceDistanceStatus === 'unconfirmed').length;
  const pendingCourses = days.filter(day => day.releaseStatus === 'pending').length;
  return { numericKm, display: `${numericKm} km${unknownRaces ? `＋${unknownRaces} 場距離待確認` : ''}${pendingCourses ? `（${pendingCourses} 堂待放行）` : ''}`, source: '正式課表', unknownRaces, pendingCourses };
}

function coachMenuForCurrentSchedule(menu) {
  // 已確認日期的課程包含休息日以外的賽事，不可再依固定練跑日搬移。
  if (Array.isArray(menu) && menu.length && menu.every((entry) => Number.isInteger(entry.scheduledDow) && entry.scheduledDow >= 0 && entry.scheduledDow <= 6)) {
    return menu.map((entry) => ({ ...entry }));
  }
  const profile = appData.profile || {};
  const dayState = Array.isArray(profile.dayState) ? profile.dayState : [];
  const trainingDows = dayState.map((state, dow) => state >= 1 ? dow : -1).filter((dow) => dow >= 0);
  const longDow = dayState.indexOf(2);
  const entries = Array.isArray(menu) ? menu : [];
  if (!trainingDows.length || !entries.length) return entries.map((entry) => ({ ...entry, scheduledDow: null }));

  const longIndex = entries.findIndex((entry) => /長跑|long/i.test(String(entry.plan || '')));
  const longEntry = longIndex >= 0 ? entries[longIndex] : null;
  const otherEntries = entries.filter((_, index) => index !== longIndex);
  let otherIndex = 0;
  return trainingDows.map((dow) => {
    const entry = dow === longDow && longEntry
      ? longEntry
      : otherEntries[otherIndex++] || null;
    return entry ? { ...entry, scheduledDow: dow } : null;
  }).filter(Boolean);
}

function formalCoachFallbackMenu(preferredWeekStart = '') {
  const weeks = appData.plan || [];
  const today = todayStr();
  const selectedWeek = weeks.find((week) => (week.days || []).some((day) => day.dateStr === preferredWeekStart))
    || weeks.find((week) => (week.days || []).some((day) => day.dateStr > today))
    || weeks[currentWeek - 1]
    || null;
  if (!selectedWeek) return { week: null, menu: [] };
  const menu = (selectedWeek.days || [])
    .filter((day) => day.type !== 'rest')
    .map((day) => ({
      day: DOW_NAMES[day.dow] || '',
      scheduledDow: day.dow,
      plan: [day.task || '依正式課表完成', day.pace, day.hrTarget].filter(Boolean).join(' · ')
    }));
  return { week: selectedWeek, menu };
}

function renderCoachDataSignals() {
  const allRuns = garminActivityRecords();
  const currentWeekStart = appData.plan?.[currentWeek - 1]?.days?.[0]?.dateStr || weekStartLabel(todayStr());
  const recent = allRuns.filter((run) => run.date >= currentWeekStart && run.date <= todayStr()).slice(-4);
  if (!recent.length) return '';
  const average = (field) => {
    const values = recent.map((run) => run[field]).filter((value) => Number.isFinite(value) && value > 0);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  };
  const load = average('trainingLoad');
  const aerobicTe = average('aerobicTe');
  const anaerobicTe = average('anaerobicTe');
  const latestVo2Run = [...recent].reverse().find((run) => run.vo2max);
  const latestVo2 = latestVo2Run?.vo2max;
  const cadenceAssessment = typeof coachCadenceAssessment === 'function' ? coachCadenceAssessment(recent) : null;
  const cadence = cadenceAssessment?.evidenceRuns?.length ? cadenceAssessment.displayed : null;
  const metrics = [
    cadence && ['步頻基準（主課）', `${cadence} spm`],
    load && ['平均訓練負荷', String(Math.round(load))],
    aerobicTe && ['有氧訓練效果', aerobicTe.toFixed(1)],
    anaerobicTe && ['無氧訓練效果', anaerobicTe.toFixed(1)],
    latestVo2 && [`活動回傳 VO₂ Max${latestVo2Run?.date ? ` · ${latestVo2Run.date.slice(5).replace('-', '/')}` : ''}`, String(latestVo2)]
  ].filter(Boolean);
  if (!metrics.length) return '';
  return `<div class="coach-signals">
    <div class="coach-section-title">⌚ Garmin 進階觀測 · 本週已同步 ${recent.length} 趟</div>
    <div class="plan-metric-grid">${metrics.map(([label, value]) => `<div class="plan-metric"><span class="plan-metric-label">${reviewEscape(label)}</span><strong class="plan-metric-value">${reviewEscape(value)}</strong></div>`).join('')}</div>
  </div>`;
}

function renderGarminActualCard() {
  const week = coachReviewData?.week;
  const runs = garminActivityRecords();
  if (!week && !runs.length) {
    return `<section class="card garmin-actual-card" id="plan-week-garmin-actual"><div class="garmin-card-head"><div><span>GARMIN ACTIVITY</span><h2>本週實績</h2><p>尚無可用實跑資料；完成至少 3 筆有效跑步後，才會開始校正未來週。</p></div><i aria-hidden="true">⌚</i></div></section>`;
  }
  const reportIds = new Set(coachRunRecords().map((run) => Number(run.activityId)).filter(Boolean));
  const rows = runs.slice().reverse().map((run) => `<tr><td>${reviewEscape(run.date)}</td><td>${Number(run.km).toFixed(2)}</td><td>${reviewEscape(run.pace || '—')}</td><td>${run.hr ? reviewEscape(run.hr) : '—'}</td><td>${reportIds.has(Number(run.activityId)) ? `<button type="button" class="btn btn-secondary garmin-report-link" data-activity-id="${Number(run.activityId)}" onclick="openGarminTrainingReport(this.dataset.activityId)" aria-label="查看 ${reviewEscape(run.date)} 單趟報告">報告</button>` : '—'}</td></tr>`).join('');
  return `<section class="card garmin-actual-card" id="plan-week-garmin-actual">
    <div class="garmin-card-head"><div><h2>Garmin 實跑紀錄</h2><p>${coachReviewData?.analyticsUpdatedAt || coachReviewData?.updatedAt ? `資料截至 ${reviewEscape(coachReviewData.analyticsUpdatedAt || coachReviewData.updatedAt)}` : '尚無資料更新日期'}</p></div></div>
    ${week ? `<div class="garmin-actual-metrics" aria-label="週報摘要">
      <div><span>週報跑步</span><b>${reviewEscape(week.runs)}<small>次</small></b></div>
      <div><span>實際里程</span><b>${reviewEscape(week.km)}<small>km</small></b></div>
      <div><span>最長距離</span><b>${reviewEscape(week.longKm)}<small>km</small></b></div>
      <div><span>平均心率</span><b>${week.avgHr && week.avgHr !== '—' ? `HR ${reviewEscape(week.avgHr)}` : '—'}</b></div>
    </div>` : ''}
    <details class="garmin-run-history" open><summary><span>近期 Garmin 跑步</span><b>${runs.length} 筆</b></summary><div class="table-scroll garmin-records-scroll" tabindex="0" role="region" aria-label="近期 Garmin 跑步紀錄"><table class="log-table garmin-log-table"><thead><tr><th scope="col">日期</th><th scope="col">全程 km</th><th scope="col">配速 /km</th><th scope="col">心率 bpm</th><th scope="col">單趟</th></tr></thead><tbody>${rows || '<tr><td colspan="5">尚無可顯示紀錄</td></tr>'}</tbody></table></div></details>
  </section>`;
}

function renderCoachPeriodizationTimeline() {
  const coachPhases = coachPeriodization();
  const formalPhases = (() => {
    const groups = [];
    (appData.plan || []).forEach((week) => {
      const key = `${week.phase || ''}:${week.phaseLabel || ''}`;
      const existing = groups.at(-1);
      if (existing?.key === key) {
        existing.endWeek = week;
        existing.weeks += 1;
      } else {
        groups.push({ key, phase: week.phaseLabel || week.phase || '訓練階段', startWeek: week, endWeek: week, weeks: 1 });
      }
    });
    return groups.map((group) => ({
      ...group,
      start: group.startWeek.days?.[0]?.dateStr,
      km: `${weekPlannedKm(group.startWeek)}–${weekPlannedKm(group.endWeek)} km / 週`,
      focus: getPhaseRuleText(group.startWeek, appData.profile || {}, (appData.plan || []).length),
      isFormal: true
    }));
  })();
  const phases = coachPhases.length ? coachPhases : formalPhases;
  if (!phases.length) return '';
  const currentPhase = coachPhases.length
    ? coachPhaseForDate(todayStr())
    : formalPhases.find((phase) => phase.startWeek.weekNum <= currentWeek && phase.endWeek.weekNum >= currentWeek);
  const fmt = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
  const rows = phases.map((phase) => {
    const start = new Date(`${phase.start}T00:00:00`);
    const end = new Date(start.getTime() + (phase.weeks || 1) * 7 * 86400000 - 86400000);
    const isCurrent = currentPhase && (phase.isFormal
      ? currentPhase.key === phase.key
      : currentPhase.start === phase.start && currentPhase.phase === phase.phase);
    return `<div class="periodization-row ${isCurrent ? 'is-current' : ''}">
      <div class="periodization-phase">${coachPhaseEmoji(phase.phase)} ${reviewEscape(phase.phase)}${isCurrent ? '<span class="coach-key-badge">目前階段</span>' : ''}</div>
      <div class="periodization-meta"><span>${fmt(start)}–${fmt(end)}・${phase.weeks} 週</span><b>${reviewEscape(phase.km)} km</b></div>
      ${phase.focus ? `<div class="periodization-focus">${reviewEscape(phase.focus)}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="card">
    <div class="card-title">🗓️ 訓練週期總覽</div>
    <p style="font-size:13px;color:var(--c-text-muted);margin:4px 0 14px">${coachPhases.length ? '依教練週報的階段規劃顯示。' : '目前使用你的正式課表週期；教練週報沒有週期資料時，這裡仍會保留完整階段規劃。'}</p>
    <div class="periodization-list">${rows}</div>
  </div>`;
}

function jargonNotesFor(texts) {
  const combined = texts.join(' ');
  const notes = [];
  const seen = new Set();
  for (const [pattern, note] of TRAINING_JARGON_ENTRIES) {
    if (pattern.test(combined) && !seen.has(note)) {
      seen.add(note);
      notes.push(note);
    }
  }
  return notes;
}

function renderHistoryCoachContext() {
  const context = appData.profile?.historyContext || appData.nextCycleCoachContext;
  if (!context?.facts?.length) return '';
  return `<div class="coach-summary" style="margin-top:0"><div class="coach-summary-kicker">已引用的歷史週期</div><div class="coach-summary-title">${reviewEscape(context.headline || '歷史訓練摘要')}</div><ul class="coach-summary-list">${context.facts.map((fact) => `<li>${reviewEscape(fact)}</li>`).join('')}</ul><div class="coach-summary-copy muted">這份摘要會和目前 Garmin 實績一起提供給教練判讀；它只提供背景，不會自行覆寫正式課表。</div><div class="training-status-actions" style="margin-top:10px;justify-content:flex-start"><button class="btn btn-secondary" onclick="clearHistoryCoachContext()">不引用這份歷史</button></div></div>`;
}

function clearHistoryCoachContext() {
  const setupVisible = document.getElementById('view-setup')?.classList.contains('active');
  if (appData.profile?.historyContext) delete appData.profile.historyContext;
  appData.nextCycleCoachContext = null;
  saveData(appData);
  refreshCoachReviewPanels();
  if (!appData.profile || setupVisible) {
    renderSetupView();
    showView('setup');
  }
}

// 教練週報主卡（版面現代化，2026-11-17）：教練分頁最上面直接呈現週報本身——
// 上週檢測結論與數字、本週教練重點。只讀週報既有欄位（week／nextWeek），不推導新結論。
function renderCoachWeeklyBrief() {
  const week = coachReviewData?.week || {};
  const nextWeek = coachReviewData?.nextWeek || {};
  if (!week.verdict && !nextWeek.coachNote) return '';
  const num = (value, digits = 1) => (Number.isFinite(Number(value)) ? Number(value).toFixed(digits).replace(/\.0+$/, '') : '');
  const stats = [
    week.km !== undefined ? ['上週跑量', num(week.km), 'km'] : null,
    week.runs !== undefined ? ['跑步次數', num(week.runs, 0), '次'] : null,
    week.longKm !== undefined ? ['最長一次', num(week.longKm), 'km'] : null,
    week.avgHr ? ['平均心率', num(week.avgHr, 0), 'bpm'] : null,
  ].filter((item) => item && item[1] !== '');
  const target = nextWeek.targetKm ? `${reviewEscape(String(nextWeek.targetKm))} km` : '';
  return `<section class="coach-brief" aria-labelledby="coach-brief-title">
    <div class="coach-brief-review">
      <div class="coach-brief-kicker">${reviewEscape(week.label || '上週檢測')}</div>
      <h2 class="coach-brief-verdict" id="coach-brief-title">${reviewEscape(week.verdict || '本週教練重點')}</h2>
      ${stats.length ? `<dl class="coach-brief-stats">${stats.map(([label, value, unit]) => `<div><dt>${label}</dt><dd>${value}<small>${unit}</small></dd></div>`).join('')}</dl>` : ''}
    </div>
    ${nextWeek.coachNote ? `<div class="coach-brief-next">
      <div class="coach-brief-next-head"><b>這週教練重點</b>${target ? `<span>目標 ${target}</span>` : ''}</div>
      <p>${reviewEscape(nextWeek.coachNote)}</p>
      ${nextWeek.weatherPlan ? `<p class="coach-brief-weather"><b>天氣／恢復備案</b>${reviewEscape(nextWeek.weatherPlan)}</p>` : ''}
    </div>` : ''}
  </section>`;
}

function renderCoachReviewPanel() {
  if (!coachReviewData) {
    return `${renderHistoryCoachContext()}${renderEarlyCoachPlanningCard()}${renderLocalGarminPairingButton()}<div class="card"><div class="card-title">🏃 教練建議</div><p style="color:var(--c-text-muted);font-size:14px;margin:0">解鎖加密週報後，這裡會顯示同一份課表決策的 Garmin 依據與風險提醒；正式課程仍只在「本週課表」。</p></div>`;
  }
  const nextWeek = coachReviewData.nextWeek || {};
  const activePlanWeek = appData.plan?.[currentWeek - 1] || null;
  const upcomingPlanWeek = appData.plan?.[currentWeek] || null;
  const hasCurrentCoachPlan = coachWeekMatches(activePlanWeek);
  const hasUpcomingCoachPlan = !hasCurrentCoachPlan && coachWeekMatches(upcomingPlanWeek);
  const decisionWeek = hasUpcomingCoachPlan ? upcomingPlanWeek : activePlanWeek;
  const decisionDetails = resolveWeeklyDecision(buildContext(), decisionWeek);
  const upcomingWeekStart = appData.plan?.[currentWeek]?.days?.[0]?.dateStr || '';
  const reviewWeekStart = nextWeek.weekStart || '';
  const garminUpdatedAt = garminDataUpdatedAt(coachReviewData);
  const reviewFreshness = [
    garminUpdatedAt ? `Garmin 資料截至 ${garminUpdatedAt}` : '尚無 Garmin 更新日期',
    coachReviewData.updatedAt && garminUpdatedAt !== coachReviewData.updatedAt ? `人工週報 ${coachReviewData.updatedAt}` : '',
  ].filter(Boolean).join(' · ');
  // 同一天的同一段分析文字會被雲端與本機各記一次，去重後才不會整頁都是同樣的句子
  const noteEntries = [...(coachReviewData.history || []), ...(appData.garminAnalysisHistory || [])]
    .filter((item) => item?.summary)
    .reduce((unique, item) => {
      const key = `${item.date || ''}::${item.summary}`;
      if (!unique.has(key)) unique.set(key, item);
      return unique;
    }, new Map());
  const notes = [...noteEntries.values()]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 8)
    .map(renderCoachHistoryItem).join('');
  // 即使週報日期剛好對應下週，也只先保留為可展開的依據；正式課表才是唯一的排程來源。
  const reviewNotice = !hasCurrentCoachPlan && Array.isArray(nextWeek.menu) && nextWeek.menu.length
    ? reviewWeekStart >= todayStr()
      ? `<details class="coach-history" open style="margin-top:10px"><summary><b>${hasUpcomingCoachPlan || reviewWeekStart === upcomingWeekStart ? '下週教練週報（待套用）' : '未來教練週報（待對應）'}</b>（${reviewEscape(nextWeek.label || reviewWeekStart || '日期未標示')}）</summary><p class="coach-fineprint">這份週報尚未開始${reviewWeekStart === upcomingWeekStart ? '，會在下週課表顯示時套用；目前不會提早計入完成度。' : `，目前下週從 ${reviewEscape(upcomingWeekStart || '日期未標示')} 開始；待日期對應後才會套用。`}</p></details>`
      : `<details class="coach-history" open style="margin-top:10px"><summary><b>歷史教練週報</b>（${reviewEscape(nextWeek.label || reviewWeekStart || '日期未標示')}）</summary><p class="coach-fineprint">這份週報與目前第 ${currentWeek} 週的日期不一致，僅保留作為參考，不會覆寫正式課表或計入提前排課完成度。</p></details>`
    : '';
  const garminOnlyNotice = coachReviewData.sourceMode === 'garmin-only'
    ? `<div style="margin:0 0 12px;padding:10px 12px;border-left:3px solid var(--c-blue);border-radius:10px;background:var(--c-surface-alt);font-size:13px;line-height:1.6"><b>Garmin 自動判讀模式</b><br>雲端已同步實跑資料；跑量、負荷與同課型觀測會整合在本頁決策摘要。正式課表仍是唯一執行菜單。</div>`
    : '';
  const attention = trainingDataHealth(appData.plan || []).issues.length ? renderTrainingStatusCard(appData.plan || []) : '';
  return `${attention}<div class="card coach-panel">
    <div class="coach-head">
      <div class="card-title" style="margin:0">🏃 教練建議</div>
      <span class="coach-pill">${reviewEscape(reviewFreshness)}</span>
      <span class="coach-pill">${reviewEscape(coachScheduleLabel())}</span>
      ${(() => {
        const status = coachRunStatus();
        if (!status) return '';
        const link = status.actionUrl ? ` <a class="coach-pill" href="${reviewEscape(status.actionUrl)}" target="_blank" rel="noopener">${reviewEscape(status.actionLabel)} ↗</a>` : '';
        return `<span class="coach-pill status-${status.level}">${reviewEscape(status.text)}</span>${link}`;
      })()}
      <button class="btn btn-secondary coach-lock-btn" onclick="lockCoachReview()">🔒 鎖定</button>
    </div>
    ${garminOnlyNotice}
    ${renderCoachDecisionWorkspace(appData.plan || [])}
    ${renderCoachWeeklyBrief()}
    ${renderCoachEvidencePanel({
      rawCoachNotes: [
        decisionDetails?.coachNote ? renderCoachNarrativeDetail('教練完整判讀', decisionDetails.coachNote) : '',
        decisionDetails?.planningNote ? renderCoachNarrativeDetail('排課調整說明', decisionDetails.planningNote) : ''
      ].filter(Boolean).join(''),
      reviewNotice,
      weekIndex: renderCoachWeekIndex(appData.plan || []),
      checkinHistory: renderCheckinHistory(),
      dataSignals: renderCoachDataSignals(),
      notes
    })}
    <details class="week-disclosure">
      <summary>排課、配對與其他教練工具</summary>
      ${renderEarlyCoachPlanningAction()}
      ${renderLocalGarminPairingButton()}
      ${renderHistoryCoachContext()}
    </details>
  </div>`;
}

function earlyCoachPlanningEligibility() {
  const week = appData.plan?.[currentWeek - 1];
  const nextWeek = appData.plan?.[currentWeek];
  if (!week || !nextWeek) return { eligible: false, reason: '本輪沒有下一週可提前安排。' };
  if (appData.safetyHold?.active) return { eligible: false, reason: '傷痛保護模式啟用中；請先完成恢復確認。' };
  if (!coachReviewData) {
    return {
      eligible: false,
      reason: coachReviewLoadState === 'loading'
        ? '正在核對 Garmin 已同步紀錄，完成前不會把課程誤判為未完成。'
        : coachReviewLoadState === 'locked'
          ? '先解鎖教練建議，我才能幫你核對 Garmin 已同步的紀錄。'
          : '目前無法讀取 Garmin 已同步紀錄，請重新整理後再試。'
    };
  }
  const plannedSessions = (week.days || []).filter((day) => day.type !== 'rest' && !day.isMakeup);
  if (!plannedSessions.length) return { eligible: false, reason: '本週沒有可提前結案的跑步課。' };
  const completedDates = new Set([...(appData.log || []).map((entry) => entry.date), ...plannedSessions.filter((day) => day.status === 'done').map((day) => day.dateStr)]);
  const garminRunsByDate = new Map(garminActivityRecords().map((run) => [run.date, {
    actualKm: Number(run.km) || 0,
    qualityEligible: Boolean(run.qualityEligible),
    qualityKm: Number(run.qualityKm) || 0,
    laps: run.laps || [],
    source: 'garmin'
  }]));
  const allPlanDays = (appData.plan || []).flatMap((planWeek) => planWeek.days || []);
  const makeupCredits = makeupCompletionCredits(allPlanDays, garminRunsByDate, todayStr());
  const pending = plannedSessions.filter((day) => !completedDates.has(day.dateStr) && !makeupCredits.has(day.dateStr) && !activityCompletesDay(day, garminRunsByDate.get(day.dateStr)));
  if (pending.length) return { eligible: false, reason: `尚有 ${pending.length} 堂跑步課未完成。`, plannedSessions, pending };
  return { eligible: true, plannedSessions };
}

function renderEarlyCoachPlanningCard() {
  const eligibility = earlyCoachPlanningEligibility();
  const completed = eligibility.plannedSessions?.length || 0;
  return `<div class="coach-setting-card" style="margin:14px 0"><div class="coach-setting-value">手動提前排課</div><div class="coach-fineprint">${eligibility.eligible ? `本週 ${completed} 堂排定跑步課均已完成，可先做恢復檢核並提前安排下週。休息與居家肌力不列入完成門檻，也不會被硬塞或自動補跑。` : reviewEscape(eligibility.reason)}</div><div class="training-status-actions" style="margin-top:10px;justify-content:flex-start">${renderEarlyCoachPlanningAction(eligibility)}</div></div>`;
}

function renderEarlyCoachPlanningAction(eligibility = earlyCoachPlanningEligibility()) {
  if (eligibility.eligible) return '<button class="btn btn-secondary" type="button" onclick="openEarlyCoachPlanning()">📅 依本週完成紀錄安排下週</button>';
  if (Array.isArray(eligibility.pending) && eligibility.pending.length > 0) return '<button class="btn btn-secondary" type="button" onclick="openEarlyCoachPlanning(true)">📅 確認已完成並安排下週</button>';
  return '';
}

function openEarlyCoachPlanning(manualConfirmation = false) {
  const eligibility = earlyCoachPlanningEligibility();
  if (!eligibility.eligible && !manualConfirmation) return;
  const checks = CHECKIN_QUESTIONS.slice(1).map((question, index) => `<label class="checkin-safety"><input id="early-check-${index + 1}" type="checkbox" style="margin-top:3px">${reviewEscape(question)}</label>`).join('');
  const planned = eligibility.plannedSessions || [];
  const manualChecks = manualConfirmation ? `<div class="coach-setting-card" style="margin:0 0 12px"><b>手動完成確認</b><div class="coach-fineprint">Garmin 日期未能和目前課表對上。請逐堂確認已完成，我才會幫你提前排課。</div>${planned.map((day, index) => `<label class="checkin-safety"><input id="early-complete-${index}" type="checkbox" style="margin-top:3px">${reviewEscape(day.dateStr)}｜${reviewEscape(trainingTaskTitle(day))}</label>`).join('')}</div>` : `<div class="checkin-safety" style="background:var(--c-surface-alt)">✓ 已完成 ${planned.length} 堂排定跑步課</div>`;
  showModal('提前排定下週', `<p style="margin:0 0 12px;line-height:1.65">我只會照你的恢復狀態微調<b>下一週還沒跑的課程</b>；若有疲勞或疼痛，仍會降載並移除品質課。</p>${manualChecks}${checks}<div class="form-group" style="margin-top:14px"><label class="form-label" for="early-fatigue">目前整體疲勞 (1–5)</label><input class="form-input" id="early-fatigue" type="number" min="1" max="5" value="3"><div class="field-help">4–5 會自動降載；有疼痛請不要勾選「身體無異常疲勞或疼痛」。</div></div><div class="form-group"><label class="form-label" for="early-note">提前排課備註（選填）</label><input class="form-input" id="early-note" type="text" maxlength="240" placeholder="例：本週跑步課已提前完成，週末只安排輕鬆恢復"></div>`, [
    { label: '依恢復狀態提前排定', primary: true, action: () => submitEarlyCoachPlanning(manualConfirmation) },
    { label: '只預覽不寫入', action: () => showCoachPlanPreview(currentWeek + 1) },
    { label: '取消', action: closeModal }
  ]);
}

function refreshCoachReviewPanels() {
  if (appData.plan?.length && document.getElementById('plan-tab-week')) {
    jumpToPhaseWeek(currentWeek);
  } else {
    const weekHost = document.getElementById('plan-week-garmin-actual');
    if (weekHost) weekHost.outerHTML = renderGarminActualCard();
  }
  const coachHost = document.getElementById('coach-review-content');
  // 尚未解鎖時，載入、密語表單與錯誤狀態由 loadCoachReview 管理；
  // 天氣／賽事背景更新不可覆蓋表單或移除其事件處理器。
  if (coachHost && coachReviewData && coachReviewLoadState === 'ready') coachHost.innerHTML = renderCoachReviewPanel();
  const progressHost = document.getElementById('plan-tab-progress');
  if (progressHost) progressHost.innerHTML = renderProgressHub(appData.plan);
}

function syncGarminRunsToPlan(review) {
  if (!appData.plan?.length || !review) return;
  const runsByDate = new Map(garminActivityRecords().filter((run) => run?.date).map((run) => [run.date, run]));
  const isRawActivity = (entry) => entry?.source === 'garmin' && (
    Object.prototype.hasOwnProperty.call(entry, 'activityId') ||
    Object.prototype.hasOwnProperty.call(entry, 'garminActivityId') ||
    Object.prototype.hasOwnProperty.call(entry, 'recoveredActivityType') ||
    Object.prototype.hasOwnProperty.call(entry, 'hr') || Object.prototype.hasOwnProperty.call(entry, 'pace')
  );
  const logPriority = (entry) => entry?.source !== 'garmin' ? 3 : isRawActivity(entry) ? 1 : 2;
  const logByDate = new Map();
  (appData.log || []).forEach((entry, index) => {
    const previous = logByDate.get(entry.date);
    if (previous === undefined || logPriority(entry) > logPriority(appData.log[previous])) logByDate.set(entry.date, index);
  });
  let changed = false;

  appData.plan.forEach((week) => week.days.forEach((rawDay, index) => {
    let day = rawDay;
    const run = runsByDate.get(day.dateStr);
    if (!run || day.type === 'rest') return;
    // 已完成日的 Garmin 實績不能反推或重寫原課表。若舊版背景流程曾把本機
    // 卡片洗成通用課表，而封存的正式教練處方仍存在，先只回復那份課程本體；
    // 狀態與後續 Garmin 實績仍以目前資料為準。
    const archivedDay = archivedCoachWeek(appData, week.weekNum)?.days?.find((item) => item?.dateStr === day.dateStr);
    if (archivedDay?.coachPlan && !day.coachPlan) {
      day = {
        ...cloneTrainingValue(archivedDay),
        status: day.status,
        isMakeup: day.isMakeup,
        extraSessions: day.extraSessions
      };
      week.days[index] = day;
      changed = true;
    }
    const actualKm = Number(run.km) || 0;
    const actualTimeMins = Math.round(paceToMinutes(run.fullPace || run.pace) * actualKm);
    const entry = {
      date: day.dateStr,
      type: day.type,
      plannedKm: day.km || 0,
      actualKm,
      actualTimeMins,
      rpe: 0,
      notes: 'Garmin 同步',
      source: 'garmin'
    };
    const existingIndex = logByDate.get(day.dateStr);
    if (existingIndex === undefined) {
      appData.log.push(entry);
      logByDate.set(day.dateStr, appData.log.length - 1);
      changed = true;
    } else if (appData.log[existingIndex].source === 'garmin' && !isRawActivity(appData.log[existingIndex])) {
      appData.log[existingIndex] = entry;
      changed = true;
    }
    if (activityCompletesDay(day, entry) && (day.status !== 'done' || appData.dayStatuses?.[day.dateStr] !== 'done')) {
      day.status = 'done';
      appData.dayStatuses = appData.dayStatuses || {};
      appData.dayStatuses[day.dateStr] = 'done';
      changed = true;
    }
  }));

  const planDays = appData.plan.flatMap((week) => week.days || []);
  const autoCredits = makeupCompletionCredits(planDays, runsByDate, todayStr());
  autoCredits.forEach((credit, sourceDate) => {
    if (credit.source !== 'garmin-auto') return;
    const sourceDay = planDays.find((day) => day.dateStr === sourceDate);
    const targetDay = planDays.find((day) => day.dateStr === credit.makeupDate);
    const run = runsByDate.get(credit.makeupDate);
    if (!sourceDay || !targetDay || !run || targetDay.type !== 'rest') return;
    applyMakeupAssignment(sourceDay, targetDay);
    appData.makeupRecords = normalizeMakeupRecords(appData.makeupRecords);
    appData.makeupRecords[sourceDate] = { targetDate: credit.makeupDate, source: 'garmin-auto' };
    const entry = {
      date: targetDay.dateStr,
      type: targetDay.type,
      plannedKm: targetDay.km || 0,
      actualKm: Number(run.km) || 0,
      actualTimeMins: Math.round(paceToMinutes(run.fullPace || run.pace) * (Number(run.km) || 0)),
      rpe: 0,
      notes: 'Garmin 自動認列補跑',
      source: 'garmin'
    };
    const existingIndex = logByDate.get(targetDay.dateStr);
    if (existingIndex === undefined) {
      appData.log.push(entry);
      logByDate.set(targetDay.dateStr, appData.log.length - 1);
    } else if (appData.log[existingIndex].source === 'garmin' && !isRawActivity(appData.log[existingIndex])) {
      appData.log[existingIndex] = entry;
    }
    if (activityCompletesDay(targetDay, entry)) {
      targetDay.status = 'done';
      appData.dayStatuses = normalizeDayStatuses(appData.dayStatuses);
      appData.dayStatuses[targetDay.dateStr] = 'done';
    }
    recordTrainingEvent('makeup_auto_credited', { source: 'garmin', sourceDate, targetDate: targetDay.dateStr, detail: `${Number(run.km) || 0} km` });
    changed = true;
  });

  if (changed) saveData(appData);
}

function renderPhaseTabs(plan) {
  const useCoach = coachPeriodization().length > 0;
  const weekKey = (week) => {
    if (useCoach) {
      const coachPhase = coachPhaseForWeek(week);
      if (coachPhase) return { name: `coach:${coachPhase.phase}:${coachPhase.start}`, label: coachPhase.phase, coach: true };
    }
    return { name: week.phase, label: week.phaseLabel, coach: false };
  };
  const phases = [];
  let lastPhase = null;
  plan.forEach(week => {
    const key = weekKey(week);
    if (!lastPhase || lastPhase.name !== key.name) {
      lastPhase = { ...key, start: week.weekNum, end: week.weekNum };
      phases.push(lastPhase);
    } else {
      lastPhase.end = week.weekNum;
    }
  });
  const currentName = plan[currentWeek - 1] ? weekKey(plan[currentWeek - 1]).name : null;
  const emojiMap = { base: '🏗️', build: '🔥', build1: '🔥', build2: '💪', peak: '🎯', taper: '⬇️', light: '🌱', progress: '📈', solid: '💪', maintain: '✓' };
  const alignedNote = useCoach ? '<div class="plan-alignment-note">🧭 <span>週期已對齊教練規劃，課表更新會自動同步</span></div>' : '';
  return `${alignedNote}<div class="phase-tabs">${phases.map(phase => {
    const isCurrent = phase.name === currentName;
    const isDone = phase.end < currentWeek;
    const emoji = phase.coach ? coachPhaseEmoji(phase.label) : (emojiMap[phase.name] || '📍');
    return `<button type="button" class="phase-tab ${isCurrent ? 'current' : ''} ${isDone ? 'done' : ''}" onclick="jumpToPhaseWeek(${phase.start})" aria-label="切換至${phase.label}第 ${phase.start} 週">
      ${emoji} ${phase.label} W${phase.start}${phase.end > phase.start ? '–' + phase.end : ''}
    </button>`;
  }).join('')}</div>`;
}

function jumpToPhaseWeek(weekNum) {
  // 所有現有呼叫端目前都自己先夾好範圍，但這裡沒有防線；一旦有新呼叫端傳壞值，
  // 週分頁會直接印「找不到訓練週資料」而不是退到最近的合法週。
  const totalWeeks = Array.isArray(appData.plan) ? appData.plan.length : 1;
  currentWeek = Math.min(Math.max(1, Math.round(weekNum) || 1), Math.max(1, totalWeeks));
  saveUiState({ week: weekNum });
  // innerHTML 重繪會讓瀏覽器把捲動重置回頂，先記住再還原
  const scroller = document.scrollingElement || document.documentElement;
  const scrollBefore = scroller.scrollTop;
  // 必須與 renderPlanView 的週分頁組成一致：boot 後所有重繪都走這裡，
  // 少列的卡片（automation brief、教練信）會永遠消失在畫面上
  document.getElementById('plan-tab-week').innerHTML = renderWeekWorkspace(appData.profile, appData.plan);
  const progressHost = document.getElementById('plan-tab-progress');
  if (progressHost) progressHost.innerHTML = renderProgressHub(appData.plan);
  const checkinHost = document.getElementById('plan-tab-checkin');
  if (checkinHost) checkinHost.innerHTML = renderCheckinSection();
  renderHeroPanel();
  scroller.scrollTop = scrollBefore;
}

function openWeeklyCheckin() {
  switchPlanTab('checkin');
  document.getElementById('plan-tab-checkin')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function dismissRunnerOnboarding() {
  appData.onboarding = { ...(appData.onboarding || {}), dismissedAt: new Date().toISOString() };
  saveData(appData);
  jumpToPhaseWeek(currentWeek);
}

function renderRunnerOnboardingCard() {
  if (appData.onboarding?.dismissedAt) return '';
  const completedRun = (appData.log || []).some((entry) => entry.date && entry.type !== 'rest') || (appData.plan || []).flatMap((week) => week.days || []).some((day) => day.status === 'done');
  const completedCheckin = (appData.checkins || []).length > 0;
  const items = [
    { done: true, text: '今天先照卡片完成一堂；不需要另外解讀整份週期。' },
    { done: completedRun, text: '跑完先讀取 Garmin 實跑；未同步時才用「手動補登」。若跳過，填原因就好，不需要硬補課。' },
    { done: completedCheckin, text: '每週最後做一次週評估，我才能判斷下週要維持、降載，還是小幅往前推。' }
  ];
  return `<section class="runner-guide-card" aria-label="新手三步上手">
    <div class="runner-guide-head"><div><div class="runner-guide-kicker">Start here</div><div class="runner-guide-title">先做好這三步，課表才會越來越準</div><p class="runner-guide-copy">不需要每天填一堆數字；先把執行、回報與恢復做成習慣。</p></div><button class="btn btn-secondary" style="padding:6px 10px;font-size:12px" onclick="dismissRunnerOnboarding()">暫時隱藏</button></div>
    <ul class="runner-guide-list">${items.map((item) => `<li class="${item.done ? '' : 'pending'}">${item.text}</li>`).join('')}</ul>
  </section>`;
}

function dismissTabIntro() {
  appData.onboarding = { ...(appData.onboarding || {}), tabIntroSeenAt: new Date().toISOString() };
  saveData(appData);
  document.getElementById('tab-intro-card')?.remove();
}

function renderTabIntroCard() {
  if (appData.onboarding?.tabIntroSeenAt) return '';
  return `<section class="runner-guide-card" id="tab-intro-card" aria-label="四個分頁導覽">
    <div class="runner-guide-head"><div><div class="runner-guide-kicker">Where to look</div><div class="runner-guide-title">上面四個分頁分別在做什麼</div><p class="runner-guide-copy">之後不同狀況去不同分頁看，這裡先花 10 秒認識一次。</p></div><button class="btn btn-secondary" style="padding:6px 10px;font-size:12px;white-space:nowrap" type="button" onclick="dismissTabIntro()">知道了，關閉</button></div>
    <div class="tab-intro-grid">
      <div class="tab-intro-item"><div class="ti-icon">📅</div><div class="ti-title">本週課表</div><div class="ti-desc">每天照著執行的正式菜單，這是唯一的執行來源。</div></div>
      <div class="tab-intro-item"><div class="ti-icon">🏃</div><div class="ti-title">教練建議</div><div class="ti-desc">Garmin 同步後的判讀依據、風險提醒與逐週決策。</div></div>
      <div class="tab-intro-item"><div class="ti-icon">📝</div><div class="ti-title">週評估</div><div class="ti-desc">每週結束前回報身體狀況，決定下週要不要調整。</div></div>
      <div class="tab-intro-item"><div class="ti-icon">📈</div><div class="ti-title">進度與分析</div><div class="ti-desc">長期跑量、配速趨勢，以及週期／賽事管理。</div></div>
    </div>
  </section>`;
}

function coachDaysForWeek(week) {
  const coachNextWeek = coachReviewForWeek(week);
  if (coachNextWeek && !week.coachContinuation && coachNextWeek !== coachReviewData?.nextWeek) {
    return (coachNextWeek.menu || []).map((entry) => ({ ...entry, scheduledDow: ['日', '一', '二', '三', '四', '五', '六'].indexOf(entry.day) }));
  }
  return coachNextWeek ? coachMenuForCurrentSchedule(coachNextWeek.menu) : [];
}

// 正式週報不能只在 render-time 覆蓋畫面。若不把處方寫回 plan，週報切到
// 下一週後，舊週就會退回通用產生器內容，連凍結 archive 都只會存到錯的底稿。
function materializeCoachReviewWeek() {
  const review = coachReviewData?.nextWeek;
  const plan = appData.plan || [];
  const existing = plan.find((item) => item.days?.some((day) => day.dateStr === review?.weekStart));
  const context = buildContext();
  let changed = false;

  function applyReview(week) {
    const activeReview = coachReviewForWeek(week);
    const coachDays = coachDaysForWeek(week);
    if (!coachDays.length && !activeReview?.restDates?.length) return;
    week.days = week.days.map((day) => {
      const prescription = resolveCourse(day, context, week);
      if (!['coach-prescription', 'race-adjustment'].includes(prescription.source)) return day;
      const next = {
        ...prescription.course,
        status: day.status,
        isMakeup: day.isMakeup,
        extraSessions: day.extraSessions,
        coachPlan: {
          ...(day.coachPlan && typeof day.coachPlan === 'object' ? day.coachPlan : {}),
          source: 'manual-coach-review',
          reviewWeekStart: activeReview.weekStart,
          locked: true
        }
      };
      if (JSON.stringify(next) !== JSON.stringify(day)) changed = true;
      return next;
    });
    const targetKm = coachDays.reduce((sum, entry) => sum + (Number(entry?.totalKm) || 0), 0);
    const fullRest = week.days.every(day => activeReview?.restDates?.includes(day.dateStr));
    if ((targetKm > 0 || fullRest) && Number(week.targetKm) !== targetKm) {
      week.targetKm = Math.round(targetKm * 10) / 10;
      changed = true;
    }
  }

  if (existing) applyReview(existing);
  const targetDate = appData.profile?.targetDate;
  const extended = [...plan];
  // Rehydrate contiguous published weeks when an offline device missed a review.
  while (targetDate && extended.at(-1)?.days?.at(-1)?.dateStr >= targetDate) {
    const weekStart = addDaysToDateStr(extended.at(-1).days.at(-1).dateStr, 1);
    if (new Date(`${weekStart}T00:00:00`).getDay() !== 1) break;
    const days = Array.from({ length: 7 }, (_, index) => ({
      dateStr: addDaysToDateStr(weekStart, index),
      dow: (index + 1) % 7,
      type: 'rest', task: '休息', km: 0, steps: [], status: 'planned'
    }));
    const week = { weekNum: extended.length + 1, phase: 'base', phaseLabel: '賽後銜接', coachContinuation: true, targetKm: 0, days };
    const continuation = coachReviewForWeek(week);
    if (continuation?.weekStart !== weekStart) break;
    const menu = Array.isArray(continuation.menu) ? continuation.menu : [];
    const restDates = Array.isArray(continuation.restDates) ? continuation.restDates : [];
    // Only a fully dated coach prescription can extend the race cycle.
    const dates = [...menu.map(entry => entry?.date), ...restDates];
    if (dates.length !== 7 || !days.every(day => dates.includes(day.dateStr))) break;
    if (!menu.every(entry => days.some(day => day.dateStr === entry.date && day.dow === entry.scheduledDow)
      && Number.isFinite(Number(entry.totalKm)) && Number(entry.totalKm) > 0)) break;
    applyReview(week);
    extended.push(week);
    changed = true;
  }
  if (!changed) return false;
  if (extended.length > plan.length) appData.plan = extended;
  if (saveData(appData) || extended.length === plan.length) return true;
  appData.plan = plan;
  return false;
}

// 通用產生器每四週會帶 isDeload；正式教練週期一旦存在，必須以它為準。
// 否則像 W8 基礎強化這種有品質課與正常跑量的週，會被錯貼成「減量週」。
function effectiveWeekIsDeload(week, coachPhase) {
  if (coachPhase?.phase) {
    return coachPhase.phase === '降載';
  }
  return Boolean(week?.isDeload);
}

function renderWeekSection(plan, context = buildContext(), nextTodayCourse = null) {
  const week = plan[currentWeek - 1];
  if (!week) return '<p>找不到訓練週資料</p>';
  const coachPhase = typeof coachPhaseForWeek === 'function' ? coachPhaseForWeek(week) : null;
  const isDeload = effectiveWeekIsDeload(week, coachPhase);
  const deloadBadge = isDeload ? '<span class="week-flag-badge is-deload">減量週</span>' : '';
  const taperBadge = week.isTaper ? '<span class="week-flag-badge is-taper">賽前減量</span>' : '';
  const routineBadge = week.routine ? `<span class="week-flag-badge is-routine">例行維持 ${Number(week.routineCycleWeek) || routineCycleWeek(week.weekNum)}/4</span>` : '';
  const phaseRuleText = getPhaseRuleText(week, appData.profile, plan.length);
  const isHistoricalWeek = isHistoricalCourseWeek(week);
  const isCurrentWeek = currentWeek === todayWeekNum() && !isHistoricalWeek;
  const isFutureWeek = currentWeek > todayWeekNum();
  // 遠期未來週沒有教練逐日確認過（coachWeekMatches 只會命中下一個待處理的週），
  // 顯示的是產生器排出來的預測值。標籤要跟已鎖定的正式課表明顯區分，
  // 不然使用者分不出「還會變」跟「教練定案不會再改」。
  const historyBadge = isHistoricalWeek ? '<span class="week-status-pill is-history">歷史紀錄</span>' : '';
  const previewBadge = isFutureWeek && !coachWeekMatches(week) ? '<span class="week-status-pill is-preview">預覽・未經教練確認</span>' : '';
  // 週期階段的 focus 可能提到下一週的檢測或後續規則；不能把它當成
  // 歷史週／進行中週的處方摘要，否則使用者會誤以為舊資料被後續課表改寫。
  const weekHeroCopy = isHistoricalWeek
    ? '歷史週：顯示該週當時已儲存的課程與完成紀錄；現行教練調整不會回寫。'
    : isCurrentWeek && !coachWeekMatches(week)
      ? '本週依已排定的正式課程執行；下一週的教練檢測會在對應週次才顯示。'
      : isFutureWeek && !coachWeekMatches(week)
        ? '未來週預覽：內容是課表產生器依週期規劃排出的預測，還沒經過教練逐週檢測確認，實際課表會依屆時的完成度與恢復狀況調整。'
        : coachPhase
          ? `本週已套用「${coachPhase.phase}」正式課表；完整判讀與執行條件請看下方。`
          : (week.isTaper ? '收斂疲勞，讓雙腿在比賽前保持新鮮。' : isDeload ? '降低訓練負荷，讓身體吸收前一階段成果。' : '穩定完成本週課表，把訓練累積成下一階段的能力。');
  // 版面 A（2026-11-17）：上方 7 天摘要列，下方只顯示選中那天的完整課卡。
  // 課卡本身（含所有按鈕與動作）沿用 renderDayCard，只是一次顯示一張。
  const resolvedDays = week.days.map((day) => resolveCourse(day, context, week));
  const dates = resolvedDays.map((resolved) => resolved.course.dateStr);
  const today = todayStr();
  const firstRun = resolvedDays.find((resolved) => resolved.course.type !== 'rest')?.course.dateStr;
  const selectedDate = dates.includes(selectedWeekDayDate) ? selectedWeekDayDate
    : dates.includes(today) ? today
      : firstRun || dates[0];
  const dayStrip = resolvedDays.map((resolved) => renderWeekStripDay(resolved.course, resolved.course.dateStr === selectedDate)).join('');
  const dayCards = resolvedDays.map((resolved, index) => {
    const date = resolved.course.dateStr;
    const nextCourse = resolved.course.type !== 'rest' || appData.profile?.paused ? null
      : date === context.today ? nextTodayCourse
        : resolvedDays.slice(index + 1).find((item) => item.course.type !== 'rest')?.course;
    return `<div class="week-day-panel" id="week-day-panel-${reviewEscape(date)}" data-week-day-panel="${reviewEscape(date)}"${date === selectedDate ? '' : ' hidden'}>
      ${renderDayDetail(resolved.course, resolved.rationale, resolved.source, nextCourse)}
    </div>`;
  }).join('');
  const dateRange = [dates[0], dates.at(-1)].filter(Boolean).map((date) => date.slice(5).replace('-', '/')).join('–');
  return `
<section class="card week-schedule" aria-labelledby="week-schedule-title">
  <div class="week-header-top">
    <div class="week-nav-cluster">
      <button class="week-nav-btn" onclick="navWeek(-1)" ${currentWeek <= 1 ? 'disabled' : ''} aria-label="上一週">◀</button>
      <div class="week-header-title">
        <h2 class="week-header-label" id="week-schedule-title">${isCurrentWeek ? '本週課表' : `第 ${currentWeek} 週課表`}</h2>
        <div class="week-header-context">${reviewEscape(dateRange)}${deloadBadge}${taperBadge}${routineBadge}${historyBadge}${previewBadge}</div>
      </div>
      <button class="week-nav-btn" onclick="navWeek(1)" ${currentWeek >= plan.length ? 'disabled' : ''} aria-label="下一週">▶</button>
    </div>
    <div class="week-header-right">
      <button class="btn btn-secondary week-today-btn" onclick="goToToday()">${dates.includes(today) ? '今天' : '回目前週'}</button>
    </div>
  </div>
  <div class="week-calendar" data-week-detail aria-label="本週課程表"><div class="week-strip" aria-label="本週 7 天，點選查看當天課程">${dayStrip}</div>${dayCards}</div>
  <details class="week-disclosure">
    <summary>本週重點與週次切換</summary>
    <p class="week-header-subtitle">${reviewEscape(weekHeroCopy)}</p>
    <div class="week-coach-support">${renderCourseDecisionPanel(plan, phaseRuleText)}</div>
    ${renderPhaseTabs(plan)}
  </details>
  <details class="week-disclosure">
  <summary>訓練資源與課程同步</summary>
  <button class="btn btn-secondary week-garmin-export-btn" onclick="openWeeklyGarminCalendarGuide(${currentWeek})">⌚ 同步本週課程</button>
  <div class="guide-actions week-resource-actions" aria-label="訓練資源">
    <button class="guide-chip" onclick="openGuideLibrary('warmup')"><span class="guide-chip-icon"><img src="assets/trainer-guides/feature-warmup.png" alt=""></span><span><b>熱身指南</b><small>動態熱身教學</small></span></button>
    <button class="guide-chip" onclick="openGuideLibrary('mark-drills')"><span class="guide-chip-icon"><img src="assets/trainer-guides/feature-mark-drills.png" alt=""></span><span><b>馬克操</b><small>跑姿與步頻練習</small></span></button>
    <button class="guide-chip" onclick="openGuideLibrary('cooldown')"><span class="guide-chip-icon"><img src="assets/trainer-guides/feature-cooldown.png" alt=""></span><span><b>收操恢復</b><small>伸展放鬆指引</small></span></button>
    <button class="guide-chip" onclick="openGuideLibrary('strength')"><span class="guide-chip-icon"><img src="assets/trainer-guides/feature-strength.png" alt=""></span><span><b>肌力補強</b><small>核心與下肢訓練</small></span></button>
    <button class="guide-chip" onclick="showHrZones()"><span class="guide-chip-icon"><img src="assets/trainer-guides/feature-heart-rate.png" alt=""></span><span><b>心率區間</b><small>各區間強度說明</small></span></button>
  </div>
  </details>
</section>`;
}

// 本週課表目前選中的日期；切換週或重繪時沿用，不在週內就改選今天。
let selectedWeekDayDate = '';

function weekStripTone(day) {
  if (day.type === 'rest') return 'rest';
  if (day.type === 'long') return 'long';
  if (['tempo', 'interval', 'race'].includes(day.type)) return 'quality';
  return 'easy';
}

function renderWeekStripDay(day, selected) {
  const date = day.dateStr || '';
  const isRest = day.type === 'rest';
  const garminRun = typeof getGarminRunForDate === 'function' ? getGarminRunForDate(date, [], isRest) : null;
  const done = day.status === 'done' || activityCompletesDay(day, garminRun && { ...garminRun, actualKm: garminRun.km, source: 'garmin' });
  const tone = weekStripTone(day);
  const title = isRest
    ? (day.task || (day.supportBlocks || []).map((block) => block.title).filter(Boolean).join('・') || '主動恢復')
    : dayHeadline(day);
  const km = !isRest && Number(day.km) ? `${Number(day.km)} km` : '';
  const statusText = [date === todayStr() ? '今天' : '', done && !isRest ? '已完成' : garminRun ? '有實跑' : '',
    day.status === 'missed' ? '已跳過' : '', day.releaseStatus === 'pending' ? '待放行' : ''].filter(Boolean);
  const dayLabel = [date, isRest ? '休息' : trainingTypeLabel(day.type, day.focus, day.dateStr), km, ...statusText].filter(Boolean).join('，');
  const flags = [
    date === todayStr() ? '<span class="week-strip-flag is-today">今天</span>' : '',
    done && !isRest ? '<span class="week-strip-flag is-done">✓ 完成</span>' : '',
    day.status === 'missed' ? '<span class="week-strip-flag is-missed">已跳過</span>' : '',
    day.releaseStatus === 'pending' ? '<span class="week-strip-flag is-pending">待放行</span>' : '',
  ].join('');
  return `<button type="button" class="week-strip-day tone-${tone}${selected ? ' is-selected' : ''}" data-week-day="${reviewEscape(date)}" aria-label="${reviewEscape(dayLabel)}" aria-pressed="${selected ? 'true' : 'false'}" aria-controls="week-day-panel-${reviewEscape(date)}" onclick="selectWeekDay(this.dataset.weekDay)">
    <span class="week-strip-date"><small><span class="week-strip-dow-prefix">週</span>${String(DOW_NAMES[day.dow] || '').slice(-1)}</small><b>${Number(date.slice(8, 10)) || ''}</b></span>
    <span class="week-strip-type">${isRest ? '休息' : reviewEscape(trainingTypeLabel(day.type, day.focus, day.dateStr))}</span>
    <span class="week-strip-title">${reviewEscape(title)}</span>
    ${km ? `<span class="week-strip-km">${km}${day.hrTarget ? `<small>${reviewEscape(String(day.hrTarget).replace(/（.*$/, ''))}</small>` : ''}</span>` : ''}
    ${flags ? `<span class="week-strip-flags">${flags}</span>` : ''}
    ${statusText.length ? `<span class="week-strip-mobile-status" aria-hidden="true">${reviewEscape(statusText.join('、'))}</span>` : ''}
    <span class="week-strip-dot" aria-hidden="true"></span>
  </button>`;
}

function selectWeekDay(date, focusDay = false) {
  selectedWeekDayDate = date;
  document.querySelectorAll('[data-week-day]').forEach((button) => {
    const active = button.dataset.weekDay === date;
    button.classList.toggle('is-selected', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (active && focusDay) button.focus();
  });
  document.querySelectorAll('[data-week-day-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.weekDayPanel !== date;
  });
}

function openTrainingDay(date) {
  const weekIndex = (appData.plan || []).findIndex((week) => week.days?.some((day) => day.dateStr === date));
  if (weekIndex < 0) return;
  switchPlanTab('week');
  if (currentWeek !== weekIndex + 1) jumpToPhaseWeek(weekIndex + 1);
  selectWeekDay(date);
  const heading = document.getElementById(`week-day-panel-${date}`)?.querySelector('.day-detail-title');
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'center' });
  }
}

function navWeek(delta) {
  currentWeek = Math.max(1, Math.min(appData.plan.length, currentWeek + delta));
  jumpToPhaseWeek(currentWeek);
}

// 今天實際落在第幾週。currentWeek 會被週導覽改動，需要一個不受瀏覽影響的
// 「今日週次」。課表每一週都錨定在生成日所在週的週一（見 buildWeekDays），
// 所以週次也必須用週一對齊算，否則生成日不是週一時會落後最多 6 天。
function todayWeekNum() {
  const gen = appData.profile?.generatedAt;
  if (!gen) return currentWeek;
  const days = Math.floor((mondayOfWeek(new Date()) - mondayOfWeek(gen)) / 86400000);
  return Math.min(Math.max(1, Math.floor(days / 7) + 1), (appData.plan || []).length || 1);
}

function renderStepCards(steps) {
  const renderStepDetail = (step) => {
    const detail = String(step?.detail || step?.text || '').trim();
    const match = detail.match(/^(.+?)。(?:目的|目標)：(.+)$/s);
    if (!match) return `<div class="step-detail">${reviewEscape(detail)}</div>`;
    return `<div class="step-detail step-detail-structured"><p>${reviewEscape(match[1])}。</p><p><span>今日目標</span>${reviewEscape(match[2])}</p></div>`;
  };
  return `<div class="workout-steps">${(steps || []).map(step => `
    <div class="step-card ${step.isCoachMain ? 'is-coach-main' : ''}">
      <div class="step-copy">
        <div class="step-head">
          <span class="step-title">${step.isCoachMain ? '📌 ' : ''}${step.title || ''}</span>
          ${step.dose ? `<span class="step-dose">${step.dose}</span>` : ''}
        </div>
        ${renderStepDetail(step)}
        ${step.guideKind && Number.isInteger(step.guideCourseIndex) ? `<button class="btn btn-secondary" style="margin-top:9px;font-size:12px;padding:6px 10px" onclick="openGuideLibrary('${step.guideKind}', ${step.guideCourseIndex})">查看今天的${step.title}圖解</button>` : ''}
      </div>
    </div>
  `).join('')}</div>`;
}

function resolveStepVisual(step) {
  const title = step?.title || '';
  const detail = step?.detail || '';
  if (title.includes('熱身')) return detail.includes('加速') ? 'mobility' : 'walk';
  if (title.includes('收操')) return 'stretch';
  if (title.includes('主課')) {
    if (detail.includes('間歇') || detail.includes('快跑') || detail.includes('400m') || detail.includes('800m')) return 'run_interval';
    if (detail.includes('節奏') || detail.includes('漸進')) return 'run_tempo';
    return 'run_easy';
  }
  return 'mobility';
}

function supportGuideFor(block) {
  if (Number.isInteger(block?.guideCourseIndex)) {
    return { kind: block.guideKind === 'cooldown' ? 'cooldown' : 'strength', courseIndex: block.guideCourseIndex };
  }
  if (block?.type === '恢復' && /活動度|收操/.test(block.title || '')) {
    const drillNames = (block.drills || []).map((drill) => drill.name).join(' ');
    return { kind: 'cooldown', courseIndex: /足底|小腿/.test(drillNames) ? 1 : 0 };
  }
  return null;
}

let supportDrillRunnerState = null;
let supportDrillAudioContext = null;

function supportDrillAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  supportDrillAudioContext ||= new AudioContextClass();
  return supportDrillAudioContext;
}

async function unlockSupportDrillAudio() {
  const audio = supportDrillAudio();
  if (!audio) return null;
  try {
    if (audio.state === 'suspended') await audio.resume();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.01);
    return audio;
  } catch {
    return null;
  }
}

function notifySupportDrillCountdown(secondsRemaining) {
  const audio = supportDrillAudio();
  if (!audio?.state || audio.state !== 'running') return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  const at = audio.currentTime;
  oscillator.type = 'triangle';
  oscillator.frequency.setValueAtTime(520 + (5 - secondsRemaining) * 45, at);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.38, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(at);
  oscillator.stop(at + 0.17);
}

function notifySupportDrillCompletion(isFinal = false, isTimerZero = false) {
  const audio = supportDrillAudio();
  if (audio?.state === 'running') {
    const startAt = audio.currentTime;
    const notes = isTimerZero ? (isFinal ? [880, 1100, 1320, 1500] : [800, 1040, 1240]) : (isFinal ? [700, 900] : [660]);
    const peakGain = isTimerZero ? 0.52 : 0.28;
    notes.forEach((frequency, index) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const at = startAt + index * (isTimerZero ? 0.24 : 0.16);
      oscillator.type = isTimerZero ? 'square' : 'triangle';
      oscillator.frequency.setValueAtTime(frequency, at);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(peakGain, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + (isTimerZero ? 0.27 : 0.13));
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(at);
      oscillator.stop(at + (isTimerZero ? 0.28 : 0.14));
    });
  }
  navigator.vibrate?.(isTimerZero ? (isFinal ? [120, 70, 180, 70, 220] : [140, 60, 180]) : (isFinal ? [90, 60, 150] : 90));
}

function supportDrillPlan(dose) {
  const value = String(dose || '').replace(/\s/g, '');
  const sides = /\/邊|每邊|雙側/.test(value) ? 2 : 1;
  const seconds = value.match(/(?:(\d+)[×x])?(\d+)秒/);
  if (seconds) {
    const trailingSets = value.match(/秒[×x](\d+)/);
    return { mode: 'timer', target: Number(seconds[2]), sets: Number(seconds[1] || trailingSets?.[1] || 1), sides };
  }
  const minutes = value.match(/(?:(\d+)[×x])?(\d+)(?:[–-]\d+)?(?:分鐘|分)/);
  if (minutes) {
    const trailingSets = value.match(/(?:分鐘|分)[×x](\d+)/);
    return { mode: 'timer', target: Number(minutes[2]) * 60, sets: Number(minutes[1] || trailingSets?.[1] || 1), sides };
  }
  const reps = value.match(/(\d+)[×x](\d+)/);
  return { mode: 'reps', target: Number(reps?.[2] || 1), sets: Number(reps?.[1] || 1), sides };
}

function supportDrillRunnerPayload(drill) {
  return encodeURIComponent(JSON.stringify({ name: String(drill?.name || '動作'), dose: String(drill?.dose || '') }));
}

function supportDrillPhaseLabel(state) {
  const set = Math.floor(state.phase / state.plan.sides) + 1;
  const side = state.plan.sides === 2 ? `・${state.phase % 2 === 0 ? '左側' : '右側'}` : '';
  return `第 ${set} / ${state.plan.sets} 組${side}`;
}

function stopSupportDrillTimer() {
  if (supportDrillRunnerState?.timerId) clearInterval(supportDrillRunnerState.timerId);
  if (supportDrillRunnerState) supportDrillRunnerState.timerId = null;
}

function resetSupportDrillRunner() {
  if (!supportDrillRunnerState) return;
  stopSupportDrillTimer();
  supportDrillRunnerState.phase = 0;
  supportDrillRunnerState.value = supportDrillRunnerState.plan.mode === 'timer' ? supportDrillRunnerState.plan.target : 0;
  supportDrillRunnerState.completed = false;
  renderSupportDrillRunner();
}

function completeSupportDrillPhase(isTimerZero = false) {
  if (!supportDrillRunnerState) return;
  stopSupportDrillTimer();
  supportDrillRunnerState.phase += 1;
  if (supportDrillRunnerState.phase >= supportDrillRunnerState.plan.sets * supportDrillRunnerState.plan.sides) {
    supportDrillRunnerState.completed = true;
  } else {
    supportDrillRunnerState.value = supportDrillRunnerState.plan.mode === 'timer' ? supportDrillRunnerState.plan.target : 0;
  }
  notifySupportDrillCompletion(supportDrillRunnerState.completed, isTimerZero);
  renderSupportDrillRunner();
}

function adjustSupportDrillReps(delta) {
  const state = supportDrillRunnerState;
  if (!state || state.plan.mode !== 'reps' || state.completed) return;
  state.value = Math.max(0, Math.min(state.plan.target, state.value + delta));
  if (state.value === state.plan.target) completeSupportDrillPhase();
  else renderSupportDrillRunner();
}

function toggleSupportDrillTimer() {
  const state = supportDrillRunnerState;
  if (!state || state.plan.mode !== 'timer' || state.completed) return;
  if (state.timerId) {
    stopSupportDrillTimer();
    renderSupportDrillRunner();
    return;
  }
  void unlockSupportDrillAudio();
  state.timerId = setInterval(() => {
    if (!supportDrillRunnerState || supportDrillRunnerState !== state) return;
    state.value = Math.max(0, state.value - 1);
    if (state.value === 0) completeSupportDrillPhase(true);
    else {
      if (state.value <= 5) notifySupportDrillCountdown(state.value);
      renderSupportDrillRunner();
    }
  }, 1000);
  if (state.value <= 5) notifySupportDrillCountdown(state.value);
  renderSupportDrillRunner();
}

function renderSupportDrillRunner() {
  const state = supportDrillRunnerState;
  const el = document.getElementById('support-drill-runner');
  if (!state || !el) return;
  if (state.completed) {
    el.innerHTML = `<div class="drill-runner-complete">✓ ${reviewEscape(state.name)} 已完成全部 ${state.plan.sets} 組${state.plan.sides === 2 ? '雙側' : ''}。</div>`;
    return;
  }
  const isTimer = state.plan.mode === 'timer';
  const display = isTimer
    ? `${String(Math.floor(state.value / 60)).padStart(2, '0')}:${String(state.value % 60).padStart(2, '0')}`
    : `${state.value} / ${state.plan.target} 下`;
  el.innerHTML = `<div class="drill-runner-phase">${supportDrillPhaseLabel(state)}</div><div class="drill-runner-value">${display}</div>${isTimer
    ? `<button class="btn ${state.timerId ? 'btn-secondary' : 'btn-primary'}" type="button" onclick="toggleSupportDrillTimer()">${state.timerId ? '暫停' : '開始倒數'}</button><button class="btn btn-secondary" type="button" onclick="completeSupportDrillPhase()">本組完成</button>`
    : `<button class="btn btn-secondary" type="button" onclick="adjustSupportDrillReps(-1)" ${state.value === 0 ? 'disabled' : ''}>− 1 下</button><button class="btn btn-primary" type="button" onclick="adjustSupportDrillReps(1)">+ 1 下</button>`}`;
}

function openSupportDrillRunner(payload) {
  let drill;
  try {
    drill = JSON.parse(decodeURIComponent(payload));
  } catch {
    showModal('無法開啟這個動作', '<p style="margin:0;color:var(--c-text-muted);line-height:1.65">這個動作的資料格式跟不上目前的頁面版本，重新整理頁面後應該就能修好。</p>', [{ label: '關閉', primary: true, action: closeModal }]);
    return;
  }
  const plan = supportDrillPlan(drill.dose);
  stopSupportDrillTimer();
  supportDrillRunnerState = { name: drill.name, dose: drill.dose, plan, phase: 0, value: plan.mode === 'timer' ? plan.target : 0, completed: false, timerId: null };
  showModal(`${drill.name}｜${plan.mode === 'timer' ? '計時' : '計次'}`, `<div class="drill-runner" id="support-drill-runner" aria-live="polite"></div>`, [
    { label: '測試提示音', action: () => { void unlockSupportDrillAudio().then(() => notifySupportDrillCompletion(false)); } },
    { label: '重新開始', action: resetSupportDrillRunner },
    { label: '關閉', primary: true, action: closeModal }
  ], { className: 'drill-runner-modal' });
  renderSupportDrillRunner();
}

function renderSupportCards(blocks) {
  return `<div class="support-grid">${(blocks || []).map(block => `
    <div class="support-card">
      <div>
        <div class="support-title">${block.title}</div>
        <div class="support-meta">
          <span class="support-type">${block.type}</span>
          ${block.dose ? `<span class="support-dose">${block.dose}</span>` : ''}
        </div>
        ${(block.drills || []).length ? `<div class="support-drill-list">${block.drills.map(drill => `${drill.name}${drill.dose ? ` ${drill.dose}` : ''}`).join('・')}</div>` : ''}
        <div class="support-detail">${block.detail}</div>
        ${supportGuideFor(block) ? `<button class="btn btn-secondary" style="margin-top:10px;font-size:12px;padding:6px 10px" onclick="openGuideLibrary('${supportGuideFor(block).kind}', ${supportGuideFor(block).courseIndex})">${supportGuideFor(block).kind === 'cooldown' ? '查看本次收操圖解' : '查看這套動作圖解'}</button>` : ''}
      </div>
    </div>
  `).join('')}</div>`;
}

function guideVideoSearchUrl(item) {
  const action = String(item || '')
    .replace(/\s+\d+[–-]?\d*\s*(秒|分|步|次|×|x).*$/u, '')
    .replace(/\s+\d+×.*$/u, '')
    .trim();
  if (GUIDE_ACTION_VIDEOS[action]) return GUIDE_ACTION_VIDEOS[action];
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${action} 動作教學 跑者`)}`;
}

function renderGuideAction(item, index) {
  const label = String(item || '');
  const plan = supportDrillPlan(label);
  const payload = supportDrillRunnerPayload({ name: label, dose: label });
  return `<li><span class="guide-action-index">${index + 1}</span><span class="guide-action-text">${label}</span><span class="guide-action-controls"><button class="guide-execute-button" type="button" onclick="openSupportDrillRunner('${payload}')">${plan.mode === 'timer' ? '▶ 計時' : '＋ 計次'}</button><a class="guide-video-link" href="${guideVideoSearchUrl(label)}" target="_blank" rel="noopener noreferrer">影片</a></span></li>`;
}

function openGuideLibrary(kind, selectedCourseIndex = null) {
  const guide = GUIDE_LIBRARY[kind];
  if (!guide) return;
  const courses = selectedCourseIndex === null
    ? (guide.courses || [])
    : [guide.courses?.[selectedCourseIndex]].filter(Boolean);
  const hero = guide.cover ? `
    <div class="guide-hero">
      <img class="guide-hero-image" src="${guideAssetUrl(guide.cover.src)}" alt="${guide.cover.alt || guide.title}">
      <div class="guide-hero-copy">
        <div class="guide-hero-title">${guide.title}</div>
        <div class="guide-hero-text">${guide.intro || ''}</div>
      </div>
    </div>` : `
    <div class="guide-hero-copy" style="padding:0 0 14px;border-top:none">
      <div class="guide-hero-title">${guide.title}</div>
      <div class="guide-hero-text">${guide.intro || ''}</div>
    </div>`;
  const body = `
    ${hero}
    <div class="guide-asset-stack">
      ${courses.map((course, courseIndex) => `
        <div class="guide-asset-card guide-course-card">
          <div class="guide-course-kicker">${selectedCourseIndex !== null ? '今天課表指定・照這張完成' : courses.length > 1 ? `第 ${courseIndex + 1} 套・本次只做這一套` : '照這張完成本次課程'}</div>
          <div class="guide-asset-title">${course.title}</div>
          <div class="guide-asset-layout">
            <div class="guide-asset-visual">
              <img class="guide-asset-image" src="${guideAssetUrl(course.src)}" alt="${course.alt || course.title}">
              ${course.caption ? `<div class="guide-asset-caption">${course.caption}</div>` : ''}
            </div>
            <div class="guide-asset-copy">
              <ol class="guide-action-list">${(course.items || []).map(renderGuideAction).join('')}</ol>
              <div class="guide-asset-note">依編號順序完成即可；本次只做這一套。</div>
            </div>
          </div>
        </div>
      `).join('')}
    </div>`;
  showModal(guide.title, body, [{ label: '關閉', primary: true, action: closeModal }], { className: 'guide-modal' });
}

function getPhaseRuleText(week, profile, totalWeeks) {
  const rule = GOAL_RULES[profile.goal] || GOAL_RULES.half;
  const weekStart = week.days?.[0]?.dateStr ? new Date(`${week.days[0].dateStr}T00:00:00`) : null;
  const isSummerHeatBlock = weekStart ? (weekStart.getMonth() + 1) < 9 : false;
  const coachPhase = coachPhaseForWeek(week);
  if (coachPhase) {
    const hot = weekStart ? isHotSeasonDate(weekStart) : false;
    // 週期表的 km 是階段規劃時的舊參考值；一旦正式週課表已排定，所有對跑者
    // 顯示的「本週跑量」都必須以同一個正式週目標為準，不能讓舊 phase.km 覆蓋。
    const formalTarget = effectiveWeekVolumeTarget(week);
    const weeklyKm = formalTarget.numericKm || Number((String(coachPhase.km || '').match(/\d+(?:\.\d+)?/) || [])[0]) || 0;
    // 教練週期一旦覆蓋這週的日期，收量／降載文案就必須以正式 phase 名稱判讀，
    // 不能沿用課表產生器自己內部推算的 week.isTaper／isDeload——那組旗標不知道
    // 外部教練週期表，會把「基礎強化出口檢測週」誤標成恢復週。
    const taperNote = /減量.*比賽|賽前/.test(coachPhase.phase || '') ? ' 本週已進入賽前收量。' : coachPhaseIsDeload(coachPhase) ? ' 本週為恢復週，總量下修。' : '';
    return `🧭 教練週期：目前屬「${coachPhase.phase}」${weeklyKm ? `（週跑量 ${weeklyKm} km）` : ''}。${coachPhase.focus || ''}${taperNote}${hot ? ' 夏季高溫：課表以心率為準，配速放慢屬正常。' : ''}${isRoutinePlanMode(profile) ? '' : ` 距離目標日還有 ${totalWeeks - week.weekNum + 1} 週。`}`;
  }
  const phaseGuides = {
    base: '先用輕鬆跑與長跑把有氧底盤墊起來，品質課只會少量出現。',
    build: '開始加入節奏跑與間歇跑，把速度耐力拉上來，但長跑仍是主軸。',
    peak: '保留關鍵強度，讓長跑尾段與品質課更接近比賽需求，但不再大幅堆量。',
    taper: '進入賽前回收，保留節奏感、明顯收量，讓雙腿在比賽前恢復。',
    light: '先以恢復與重新建立規律為主，強度維持保守。',
    progress: '在可恢復的前提下逐步加回跑量與節奏刺激。',
    solid: '把已恢復的跑量與動作品質穩定下來，避免再次拉傷。',
    maintain: '已進入維持期，以穩定出席和不過度疲勞為優先。'
  };
  if (week.routine) {
    const cycleWeek = Number(week.routineCycleWeek) || routineCycleWeek(week.weekNum);
    const focus = cycleWeek === 4 ? '本週自動減量到約 78%，硬課拿掉，讓身體吸收前三週。' : cycleWeek === 1 ? '以輕鬆跑與長跑做有氧打底，不排品質課。' : '輕鬆跑為主，保留一堂輕量節奏跑維持速度感。';
    return `免賽日例行維持（滾動 4 週循環 · 第 ${cycleWeek}/4 週）：${focus} 週報有排定的週次以週報為準。`;
  }
  if (week.isTaper) {
    return `賽前減量期：${rule.taperWeeks} 週內自動收量，讓比賽前體能回收。`;
  }
  if (week.isDeload) {
    return '本週是恢復週，總量下修，硬課減少，避免連續堆疲勞。';
  }
  if (isSummerHeatBlock && ['half', 'full'].includes(profile.goal)) {
    return `週期判別：依目標與總週數 ${totalWeeks} 週切分，目前第 ${week.weekNum} 週屬於「${week.phaseLabel}」。夏季炎熱期先以主課節奏跑、輕鬆跑與長跑為主，間歇跑會等 9 月後再加入。距離目標日還有 ${totalWeeks - week.weekNum + 1} 週。`;
  }
  return `週期判別：依目標與總週數 ${totalWeeks} 週切分，目前第 ${week.weekNum} 週屬於「${week.phaseLabel}」。${phaseGuides[week.phase] || ''} 距離目標日還有 ${totalWeeks - week.weekNum + 1} 週。`;
}

function getGarminRunsForDate(dateStr) {
  return garminActivityRecords().filter((run) => run.date === dateStr);
}

function getGarminRunForDate(dateStr, excludedActivityIds = [], actualDateOnly = false) {
  const excluded = new Set(excludedActivityIds.map(String));
  const runs = garminActivityRecords().filter((run) => !excluded.has(String(run.activityId)));
  const assignedDate = (run) => {
    const assignment = appData.activityAssignments?.[String(run.activityId)];
    return assignment?.mode === 'makeup' ? assignment.targetDate : run.date;
  };
  return runs.find((run) => run.date === dateStr && (actualDateOnly || assignedDate(run) === dateStr))
    || (!actualDateOnly && runs.find((run) => assignedDate(run) === dateStr)) || null;
}

function getGarminRunForExtraSession(session) {
  if (!session?.garminActivityId) return null;
  return garminActivityRecords().find((run) => String(run.activityId) === String(session.garminActivityId)) || null;
}

function renderCourseSyncNotice(date) {
  const asOf = coachReviewData?.analyticsUpdatedAt;
  if (coachReviewLoadState === 'locked') return '<span role="status">Garmin 週報待解鎖</span> <button type="button" class="btn btn-secondary" onclick="switchPlanTab(\'coach\')">解鎖週報</button>';
  if (coachReviewLoadState === 'unavailable' || coachReviewRefreshFailed) return '<span role="status">Garmin 資料暫時無法更新</span> <button type="button" class="btn btn-secondary" onclick="loadCoachReview()">重試</button>';
  if (coachReviewLoadState === 'loading') return '<span role="status">正在讀取 Garmin 紀錄</span>';
  const message = asOf && asOf >= date ? '目前尚未找到當天 Garmin 實跑' : '等待 Garmin 紀錄';
  return `<span role="status">${message}${asOf ? ` · 資料截至 ${reviewEscape(asOf)}` : ''}</span>`;
}

function renderGarminRunResult(run, extra = false, course = null) {
  if (!run) return '';
  const assignment = appData.activityAssignments?.[String(run.activityId)];
  const moved = assignment?.mode === 'makeup' && assignment.targetDate !== run.date;
  const label = extra && !moved ? 'Garmin 額外跑步' : 'Garmin 已同步';
  const recognized = course && activityCompletesDay(course, { ...run, actualKm: run.km, source: 'garmin' });
  const detail = extra && moved ? `已對應 ${reviewEscape(assignment.targetDate)} 課程`
    : extra ? '已納入本週跑量' : moved && recognized ? `由 ${reviewEscape(run.date)} 實跑認列`
    : !course || recognized ? '已比對課表' : '本次實跑未達課程認列條件';
  return `<div class="garmin-run-result ${extra ? 'extra' : ''}">
    <div class="garmin-run-label"><span>⌚ ${label}</span><small>${detail}</small></div>
    <div class="garmin-run-stats">
      ${Number(course?.km) > 0 ? `<span class="garmin-run-stat">主課處方<b>${reviewEscape(course.km)} km</b></span>` : ''}
      <span class="garmin-run-stat">全程實跑<b>${reviewEscape(run.km)} km</b></span>
      <span class="garmin-run-stat">配速<b>${reviewEscape(run.pace)}/km</b></span>
      <span class="garmin-run-stat">心率<b>${run.hr ? `HR ${reviewEscape(run.hr)}` : '—'}</b></span>
    </div>
    ${Number(run.activityId) ? `<button type="button" class="btn btn-secondary garmin-report-link" data-activity-id="${Number(run.activityId)}" onclick="openGarminTrainingReport(this.dataset.activityId)">查看單趟報告</button>` : ''}
  </div>`;
}

function workoutStepKind(title = '') {
  const text = String(title);
  if (/熱身/.test(text)) return 'warmup';
  if (/收操|緩和/.test(text)) return 'cooldown';
  if (/恢復|走|慢跑恢復/.test(text)) return 'recovery';
  if (/快步|加速|間歇|快段/.test(text)) return 'interval';
  return 'main';
}

function workoutEndFromText(text, fallbackKm = 0) {
  const source = String(text || '');
  const distance = source.match(/(\d+(?:\.\d+)?)\s*(?:km|公里)/i);
  if (distance) return { type: 'distance', value: Math.round(Number(distance[1]) * 1000), label: `${distance[1]} km` };
  const minutes = source.match(/(\d+(?:\.\d+)?)\s*分(?:鐘)?/);
  if (minutes) return { type: 'time', value: Math.round(Number(minutes[1]) * 60), label: `${minutes[1]} 分` };
  return fallbackKm ? { type: 'distance', value: Math.round(fallbackKm * 1000), label: `${fallbackKm} km` } : { type: 'open', value: 0, label: '依體感完成' };
}

function workoutStructureForDay(day) {
  // 休息日的 steps 是居家肌力清單，不是跑步課結構；防止被誤解析成「5 km 主課」
  if (day?.type === 'rest') return [];
  // 正式課表的熱身／收操一律維持時間步驟：可原地做動態活動，不應要求
  // 累積距離。這也讓舊版已保存課表不會沿用過去的熱身公里數。
  if (!day?.coachPlan && typeof buildGarminWorkoutStructure === 'function' && ['easy', 'long', 'tempo', 'interval'].includes(day?.type)) {
    return buildGarminWorkoutStructure(day.type, day.steps, Number(day.km) || 5, [day.pace, day.hrTarget].filter(Boolean).join(' · '));
  }
  // 教練手寫課表與賽事處方才保留其明確 supplied structure，不自行改寫。
  if (Array.isArray(day?.workoutStructure) && day.workoutStructure.length) return day.workoutStructure;
  // 賽事日若沒有正式 workoutStructure，day.steps 只是配速策略／補給／安全叮嚀
  // 卡片（畫面文案），不是 Garmin 步驟結構。若照通用邏輯逐卡轉換，凡是卡片文字
  // 沒有明確公里數（例如「依心率與體感」「依當天狀況」）都會誤退回預設 5 km，
  // 讓 10K 賽事被同步成一堆 5 km 主課。賽事只需一個涵蓋全程距離的主課步驟。
  if (day?.type === 'race') {
    const raceKm = garminRaceDistanceKm(day) || Number(day?.km) || 0;
    return raceKm > 0 ? [{
      order: 1,
      kind: 'main',
      title: '賽事',
      end: { type: 'distance', value: Math.round(raceKm * 1000), label: `${raceKm} km` },
      target: [day?.pace, day?.hrTarget].filter(Boolean).join(' · '),
      detail: day?.task || '依正式課表完成'
    }] : [];
  }
  const courseSteps = attachCourseGuides(day?.steps || [], day?.type);
  return courseSteps.map((step, index) => {
    const kind = workoutStepKind(step.title);
    return {
      order: index + 1,
      kind,
      title: step.title || `步驟 ${index + 1}`,
      end: workoutEndFromText(step.dose || step.detail, kind === 'main' ? Number(day?.km) || 5 : 0),
      target: kind === 'main' || kind === 'interval' ? [day?.pace, day?.hrTarget].filter(Boolean).join(' · ') : '',
      detail: step.detail || step.text || '依今天課表執行'
    };
  });
}

function normalizeCoachWorkoutSteps(steps, day) {
  if (!Array.isArray(steps)) return [];
  const courseDay = day || {};
  // 舊版手寫處方曾把 0.8 km 熱身／0.7 km 收操直接放進 Garmin 結構，
  // 使主跑距離被錯誤預扣。熱身與收操可以原地完成，固定轉成時間步驟；
  // 若是這種舊格式的輕鬆／長跑，coachMainKm（或 day.km）才是實際主跑目標。
  const hasDistanceBasedPrep = steps.some((step) => ['warmup', 'cooldown'].includes(step?.kind) && step?.end?.type === 'distance');
  const prepEnd = (step, fallbackMinutes) => {
    const minutes = String(step?.detail || step?.end?.label || '').match(/(\d+(?:\.\d+)?)\s*分/);
    const value = Math.round(Number(minutes?.[1] || fallbackMinutes) * 60);
    return { type: 'time', value, label: `${value / 60} 分` };
  };
  return steps.filter((step) => step && ['warmup', 'main', 'interval', 'recovery', 'cooldown', 'repeat'].includes(step.kind) && step.end)
    .slice(0, 12).map((step, index) => {
      const kind = step.kind;
      const isPrep = ['warmup', 'cooldown'].includes(kind);
      const mainTargetKm = Number(courseDay.coachMainKm) || Number(courseDay.km);
      const isLegacyEasyOrLongMain = hasDistanceBasedPrep && kind === 'main' && ['easy', 'long'].includes(courseDay.type) && mainTargetKm > 0;
      const end = isPrep
        ? prepEnd(step, kind === 'warmup' ? 8 : 6)
        : isLegacyEasyOrLongMain
          ? { type: 'distance', value: Math.round(mainTargetKm * 1000), label: `${mainTargetKm} km` }
          : { type: ['distance', 'time', 'reps', 'open'].includes(step.end.type) ? step.end.type : 'open', value: Math.max(0, Number(step.end.value) || 0), label: String(step.end.label || '').slice(0, 40) || '依體感' };
      return {
        order: index + 1,
        kind,
        title: String(step.title || '').slice(0, 60) || ({ warmup: '熱身', main: '主課', interval: '快段', recovery: '恢復', cooldown: '收操', repeat: '重複組' }[kind]),
        end,
        target: String(step.target || '').slice(0, 120), detail: String(step.detail || '').slice(0, 240),
        repetitions: Math.max(0, Number(step.repetitions) || 0),
        children: normalizeCoachWorkoutSteps(step.children)
      };
    });
}

function coachStructureConfidence(planText) {
  const text = String(planText || '');
  return /(?:E\s*跑|長跑|慢跑|節奏跑|間歇)\s*\d+(?:\.\d+)?\s*(?:km|公里)/i.test(text) ? 'inferred' : 'note-only';
}

// 教練菜單常把「0.8 km 熱身＋主課＋0.7 km 收操」寫成同一句。
// 網頁已有獨立熱身／收操卡，Garmin 也應以時間控制這兩段；主課文字只保留
// 實際跑步與快段，避免原地熱身被錯當成必須累積的距離。
function coachPlanMainInstruction(planText) {
  let text = String(planText || '').trim();
  // 熱身與收操已由獨立卡片呈現；主課摘要只保留真正的跑步刺激，
  // 避免「8 分鐘熱身／6 分鐘收操」在同一張課程卡重複出現。
  text = text.replace(/^總\s*(?:約)?\s*\d+(?:\.\d+)?\s*(?:km|公里)\s*(?:[（(].*?[）)])?\s*[:：]\s*/i, '');
  text = text.replace(/^(?:\d+(?:\.\d+)?\s*(?:km|公里)|\d+(?:\.\d+)?\s*分(?:鐘)?)\s*(?:暖|熱)身\s*[+＋]?\s*/i, '');
  text = text.replace(/\s*[+＋]\s*(?:\d+(?:\.\d+)?\s*(?:km|公里)|\d+(?:\.\d+)?\s*分(?:鐘)?)\s*收操/g, '');
  text = text.replace(/\s*[+＋]\s*肌力\s*[A-ZＡ-Ｚ]/gi, '');
  return text.replace(/\s*[+＋]\s*/g, '＋').replace(/＋{2,}/g, '＋').replace(/^＋|＋$/g, '').trim() || '依教練指示完成主課。';
}

function coachWorkoutStructure(planText, day, suppliedSteps = []) {
  const explicit = normalizeCoachWorkoutSteps(suppliedSteps, day);
  if (explicit.length) return explicit;
  if (coachStructureConfidence(planText) === 'note-only') return [];
  const text = String(planText || '');
  const totalMatch = text.match(/(?:E\s*跑|長跑|慢跑|節奏跑|間歇)\s*(\d+(?:\.\d+)?)\s*(?:km|公里)/i);
  const totalKm = Number(day?.km) || (totalMatch ? Number(totalMatch[1]) : 5);
  const cooldownMatch = text.match(/(?:收操|收)\s*(\d+)\s*分(?:鐘)?/i);
  const mainKm = Math.max(0.1, totalKm);
  const structure = [];
  structure.push({ order: 1, kind: 'warmup', title: '熱身', end: workoutEndFromText('8 分'), target: '', detail: '動態活動與原地啟動，完成後再開始主跑。' });
  structure.push({ order: structure.length + 1, kind: coachPlanTrainingType(text) === 'interval' ? 'interval' : 'main', title: coachPlanTrainingType(text) === 'interval' ? '主課快段' : '主課', end: workoutEndFromText(`${mainKm} km`), target: [text.match(/\d{1,2}:\d{2}\s*[–-]?\s*\d{1,2}:\d{2}/)?.[0], text.match(/HR\s*[≤<] ?\d+/i)?.[0]].filter(Boolean).join(' · '), detail: coachPlanMainInstruction(text) });
  const strides = text.match(/(?:ST\s*快步|加速跑)\s*(\d+)\s*[×xX]\s*(\d+)\s*秒/i);
  const recoveryMatch = text.match(/(?:組間|之間|恢復)[^。；;]*?(\d+)\s*秒/i);
  const recoverySeconds = recoveryMatch ? Number(recoveryMatch[1]) : 45;
  if (strides) structure.push({ order: structure.length + 1, kind: 'repeat', title: '加速跑組', repetitions: Number(strides[1]), children: [{ kind: 'interval', title: '快步', end: { type: 'time', value: Number(strides[2]), label: `${strides[2]} 秒` } }, { kind: 'recovery', title: '恢復', end: { type: 'time', value: recoverySeconds, label: `${recoverySeconds} 秒` } }], end: { type: 'reps', value: Number(strides[1]), label: `${strides[1]} 組` }, target: '', detail: `每趟之間走或慢跑 ${recoverySeconds} 秒恢復。` });
  structure.push({ order: structure.length + 1, kind: 'cooldown', title: '收操', end: workoutEndFromText(`${cooldownMatch?.[1] || 6} 分`), target: '', detail: '放慢、走跑並恢復呼吸。' });
  return structure;
}

function garminManualBuilderSteps(day) {
  // 重複組的子步驟（快段／恢復）也要帶 targetSpec：發布腳本是逐步讀 targetSpec 的，
  // 只算最外層會讓組內快段在 Garmin 上變成沒有目標的空步驟。
  const allowedKinds = new Set(['warmup', 'main', 'interval', 'recovery', 'cooldown', 'repeat']);
  const allowedEndTypes = new Set(['distance', 'time', 'reps', 'open']);
  const sanitize = (steps) => (Array.isArray(steps) ? steps : [])
    .filter((step) => step && allowedKinds.has(step.kind) && step.end)
    .slice(0, 12)
    .map((step) => ({
      ...step,
      end: {
        ...step.end,
        type: allowedEndTypes.has(step.end.type) ? step.end.type : 'open',
        value: Math.max(0, Number(step.end.value) || 0)
      },
      children: sanitize(step.children)
    }));
  const withSpec = (step, index) => ({
    ...step,
    order: index + 1,
    dose: step.end?.label || '依 Garmin 選項設定',
    detail: step.detail || '依今天課表執行',
    target: step.target || '不設目標或以舒適強度完成',
    targetSpec: garminTargetSpec(step.target, day?.type, step.kind),
    ...(Array.isArray(step.children) && step.children.length ? { children: step.children.map(withSpec) } : {})
  });
  let safeSteps = sanitize(workoutStructureForDay(day));
  // 舊版已儲存的賽事／教練步驟可能使用 Garmin API 不接受的自訂 kind。
  // 不可讓整週因此被 400 擋下；至少保留一個明確距離主課，且不杜撰配速。
  const effectiveKm = garminEffectiveDistanceKm(day);
  if (!safeSteps.length && effectiveKm > 0) {
    safeSteps = [{
      kind: 'main',
      title: day.type === 'race' ? '賽事' : '主課',
      end: { type: 'distance', value: Math.round(effectiveKm * 1000), label: `${effectiveKm} km` },
      target: '',
      detail: day.task || '依正式課表完成',
      children: []
    }];
  }
  return safeSteps.map(withSpec);
}

function paceSecondsFromText(value) {
  const match = String(value || '').match(/(\d{1,2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

function garminTargetSpec(targetText, workoutType = '', stepKind = '') {
  const text = String(targetText || '');
  const hrRange = text.match(/HR\s*(\d+)\s*[–-]\s*(\d+)/i);
  const hrMax = text.match(/HR\s*[≤<]\s*(\d+)/i);
  const paces = [...text.matchAll(/(\d{1,2}:\d{2})/g)].map((match) => paceSecondsFromText(match[1])).filter(Boolean);
  const isQuality = ['tempo', 'interval'].includes(workoutType) || stepKind === 'interval';
  if (isQuality && paces.length) {
    const fastest = Math.min(...paces), slowest = Math.max(...paces);
    return { kind: 'speed', minMps: Number((1000 / slowest).toFixed(4)), maxMps: Number((1000 / fastest).toFixed(4)) };
  }
  if (hrRange) return { kind: 'heart_rate', min: Number(hrRange[1]), max: Number(hrRange[2]) };
  if (hrMax) return { kind: 'heart_rate', min: Math.max(1, Number(hrMax[1]) - 20), max: Number(hrMax[1]) };
  if (paces.length) {
    const pace = paces[0];
    return { kind: 'speed', minMps: Number((1000 / (pace + 5)).toFixed(4)), maxMps: Number((1000 / Math.max(1, pace - 5)).toFixed(4)) };
  }
  return null;
}

function renderGarminWorkoutStructure(day) {
  const labels = { warmup: '熱身', main: '主課', interval: '快段', recovery: '恢復', cooldown: '收操', repeat: '重複組' };
  const steps = workoutStructureForDay(day);
  return `<div class="workout-steps">${steps.map((step) => {
    const isRepeat = step.kind === 'repeat' && Array.isArray(step.children);
    const childSteps = isRepeat ? `<div style="display:grid;gap:3px;margin-top:5px;padding:7px 9px;border-left:2px solid var(--c-primary);background:rgba(36,114,79,.06);border-radius:0 8px 8px 0"><b>每一組依序完成：</b>${step.children.map((child) => `<span>${reviewEscape(labels[child.kind] || child.title)} ${reviewEscape(child.end?.label || '依體感')}${child.target ? ` · ${reviewEscape(child.target)}` : ''}</span>`).join('')}<span style="color:var(--c-text-muted)">${reviewEscape(step.detail || '完成後再進入下一組。')}</span></div>` : '';
    const repeatTitle = isRepeat ? `重複 ${step.end?.label || step.repetitions || ''}` : `${labels[step.kind] || step.title}｜${step.end?.label || '依體感'}`;
    const repeatCopy = isRepeat ? '不是獨立課程；以下動作連續算一組，再重做指定次數。' : (step.target || step.detail || '依舒適強度完成');
    return `<div class="step"><span class="step-icon">${step.kind === 'warmup' ? '①' : step.kind === 'cooldown' ? '✓' : isRepeat ? '↻' : '•'}</span><span><b>${reviewEscape(repeatTitle)}</b><br>${reviewEscape(repeatCopy)}${childSteps}</span></div>`;
  }).join('')}</div>`;
}

// Garmin／行事曆的事件標題有顯示寬度限制；trainingTaskTitle() 給畫面卡片用，
// 賽前調整日的完整教練提醒句（"賽前休息或 20-30 分鐘輕鬆跑，明天「某某路跑」以賽
// 代訓，不安排長跑"）直接當標題會整行擠爆行事曆格子。標題只需要簡短辨識，完整
// 提醒文字留在 garminManualBuilderText() 的說明內容即可。
function garminEventTitle(day) {
  const short = day?.raceReplacement === 'pre-race'
    ? `賽前輕鬆跑｜明天「${day?.raceName || '賽事'}」以賽代訓`
    : trainingTaskTitle(day);
  return short.length > 40 ? `${short.slice(0, 39)}…` : short;
}

function garminManualBuilderText(day) {
  const steps = garminManualBuilderSteps(day);
  return [
    `Runner Garmin 同步｜${day.dateStr}｜${trainingTypeLabel(day.type, day.focus, day.dateStr)}`,
    `課名：${trainingTaskTitle(day)}`,
    '',
    ...steps.flatMap((step) => [
      `${step.order}. ${step.title}｜${step.dose}`,
      `   執行：${step.detail}`,
      `   目標：${step.target}`
    ]),
    '',
    '課表由 Runner 本機同步至 Garmin 行事曆；在 Garmin Connect 編輯後，照平常方式同步手錶。'
  ].join('\n');
}

function weeklyGarminCalendarIcs(week) {
  const runningDays = (week?.days || [])
    .map((day) => resolveCourse(day, buildContext(), week).course)
    .filter((day) => day.type !== 'rest' && day.dateStr && day.releaseStatus !== 'pending');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'PRODID:-//Runner Plaza//Garmin Training Calendar//ZH-TW'
  ];
  runningDays.forEach((day) => {
    lines.push(
      'BEGIN:VEVENT',
      `UID:runner-garmin-${icsDate(day.dateStr)}-${day.type}@runner-plaza.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(day.dateStr)}`,
      `DTEND;VALUE=DATE:${nextIcsDate(day.dateStr)}`,
      `SUMMARY:${icsEscape(`Runner｜${garminEventTitle(day)}`)}`,
      `DESCRIPTION:${icsEscape(garminManualBuilderText(day))}`,
      'END:VEVENT'
    );
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function downloadWeeklyGarminCalendar(weekNumber = currentWeek) {
  const week = appData.plan?.[weekNumber - 1];
  if (!week) return;
  const blob = new Blob([weeklyGarminCalendarIcs(week)], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `runner-garmin-week-${weekNumber}-${week.days?.[0]?.dateStr || todayStr()}.ics`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function garminSyncEndpoint() {
  return 'http://127.0.0.1:4173/api/garmin-workout-sync';
}

function garminPairingEndpoint() {
  return 'http://127.0.0.1:4173/api/garmin-workout-pairing';
}

function isLocalRunnerPage() {
  return ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
}

function garminWorkoutPairingCode() {
  try {
    return sessionStorage.getItem(GARMIN_WORKOUT_PAIRING_KEY) || '';
  } catch {
    return '';
  }
}

function garminSyncHeaders() {
  const code = garminWorkoutPairingCode();
  return code ? { 'x-runner-garmin-pairing': code } : {};
}

async function showLocalGarminPairingCode() {
  try {
    const response = await fetch(garminPairingEndpoint(), { cache: 'no-store' });
    const pairing = await response.json().catch(() => ({}));
    if (!response.ok || !pairing.code) throw new Error(pairing.message || '無法讀取本機配對碼');
    showModal('本機 Garmin 配對碼', `<p style="margin-top:0;line-height:1.7">在公開訓練頁第一次同步時輸入這組碼。它只存在這台電腦，公開頁不會自動讀取。</p><input class="form-input" value="${reviewEscape(pairing.code)}" readonly onclick="this.select()" aria-label="本機 Garmin 配對碼"><p style="margin:12px 0 0;color:var(--c-text-muted);font-size:12px;line-height:1.6">請在同一台電腦、同一個瀏覽器完成配對；關閉分頁後，公開頁會要求再次輸入。</p>`, [{ label: '關閉', primary: true, action: closeModal }]);
  } catch (error) {
    showModal('無法讀取本機配對碼', `<p style="margin:0;line-height:1.7">請確認你是從本機 Runner 開啟此頁，且本機網站服務（<code>http://localhost:4173/site/</code>）仍在執行。</p><p style="color:var(--c-text-muted);font-size:12px">${reviewEscape(error instanceof Error ? error.message : '未知錯誤')}</p>`, [{ label: '關閉', primary: true, action: closeModal }]);
  }
}

function openGarminWorkoutPairing(weekNumber = currentWeek) {
  showModal('配對本機 Garmin 同步器', `<p style="margin-top:0;line-height:1.7">這是第一次從公開訓練頁控制本機 Garmin 同步器。請在<b>同一台電腦</b>開啟 <code>http://127.0.0.1:4173/site/trainer.html</code>，於「教練建議」按「查看本機 Garmin 配對碼」，再貼到下方。</p><label class="form-label" for="garmin-workout-pairing-code">本機配對碼</label><input class="form-input" id="garmin-workout-pairing-code" autocomplete="off" spellcheck="false" placeholder="貼上配對碼"><p style="margin:12px 0 0;color:var(--c-text-muted);font-size:12px;line-height:1.6">此碼只儲存在目前瀏覽器分頁；重新開啟公開頁時需要再次配對。</p>`, [
    { label: '配對並同步', primary: true, action: () => saveGarminWorkoutPairing(weekNumber) },
    { label: '取消', action: closeModal }
  ]);
}

async function saveGarminWorkoutPairing(weekNumber = currentWeek) {
  const input = document.getElementById('garmin-workout-pairing-code');
  const code = String(input?.value || '').trim();
  if (!code) {
    input?.focus();
    return;
  }
  try {
    sessionStorage.setItem(GARMIN_WORKOUT_PAIRING_KEY, code);
  } catch {
    showModal('瀏覽器無法保存配對', '<p style="margin:0;line-height:1.7">目前瀏覽器禁止工作階段儲存，無法安全保存本機 Garmin 配對。請允許本網站使用工作階段儲存後再試。</p>', [{ label: '關閉', primary: true, action: closeModal }]);
    return;
  }
  await syncWeekToGarmin(weekNumber);
}

function renderLocalGarminPairingButton() {
  if (!isLocalRunnerPage()) return '';
  return `<button class="btn btn-secondary" type="button" onclick="showLocalGarminPairingCode()">⌚ 本機 Garmin 配對碼</button>`;
}

function estimatedGarminWorkoutSeconds(day) {
  const paceMatch = String(day.pace || '').match(/(\d+):(\d{2})/);
  const paceSeconds = paceMatch ? Number(paceMatch[1]) * 60 + Number(paceMatch[2]) : 420;
  return Math.max(1800, Math.round((garminEffectiveDistanceKm(day) || 5) * paceSeconds + 900));
}

function garminRaceDistanceKm(day) {
  if (day?.raceDistanceStatus === 'unconfirmed') return 0;
  const explicit = Number(day?.raceDistanceKm || day?.raceKm || day?.race?.distanceKm);
  if (explicit > 0) return explicit;
  const text = `${day?.raceName || ''} ${day?.task || ''}`;
  const match = text.match(/(\d+(?:\.\d+)?)\s*(?:k|公里)/i);
  return match ? Number(match[1]) : 0;
}

function garminEffectiveDistanceKm(day) {
  if (day?.raceDistanceStatus === 'unconfirmed') return 0;
  return Math.max(0, Number(day?.km) || garminRaceDistanceKm(day));
}

function garminMainDistanceKm(day) {
  const mainStep = garminManualBuilderSteps(day).find((step) => ['main', 'interval'].includes(step.kind));
  return mainStep?.end?.type === 'distance' ? Number(mainStep.end.value) / 1000 : garminEffectiveDistanceKm(day);
}

function garminDayHasRunnableWork(day) {
  if (!day || day.type === 'rest' || !day.dateStr) return false;
  if (day.raceDistanceStatus === 'unconfirmed') return false;
  const raceText = `${day.raceName || ''} ${day.task || ''}`;
  const raceMatch = raceText.match(/(\d+(?:\.\d+)?)\s*(?:k|公里)/i);
  const effectiveKm = Math.max(0, Number(day.km) || Number(day.raceDistanceKm) || Number(day.raceKm) || Number(raceMatch?.[1]) || 0);
  if (effectiveKm > 0) return true;
  return garminManualBuilderSteps(day).some((step) => {
    if (!['main', 'interval', 'repeat'].includes(step.kind)) return false;
    if (Number(step?.end?.value) > 0) return true;
    return Array.isArray(step.children) && step.children.some((child) => Number(child?.end?.value) > 0);
  });
}

function weeklyGarminSyncPayload(week) {
  const runningDays = (week?.days || [])
    .map((day) => resolveCourse(day, buildContext(), week).course)
    .filter((day) => day.type !== 'rest' && day.dateStr)
    // 賽前「休息優先、可選 20–30 分鐘」不是一堂確定的跑課；km=0 且沒有
    // 可執行主課步驟時不得用預設 5 km 填入 Garmin。
    .filter(garminDayHasRunnableWork);
  const syncableDays = runningDays.filter((day) => day.workoutStructureConfidence !== 'note-only');
  const skippedDays = runningDays.filter((day) => day.workoutStructureConfidence === 'note-only');
  return {
    version: 1,
    source: 'runner-local-garmin-sync',
    week: Number(week?.weekNum || currentWeek),
    replaceExisting: true,
    skippedDays: skippedDays.map((day) => ({ date: day.dateStr, name: garminEventTitle(day), reason: day.releaseStatus === 'pending' ? (day.releaseReasons || []).join('；') : '教練文字缺少可安全轉換的距離／時間步驟' })),
    workouts: syncableDays.map((day) => ({
      date: day.dateStr,
      name: `Runner｜${day.dateStr}｜${garminEventTitle(day)}`.slice(0, 120),
      type: day.type,
      structureConfidence: day.workoutStructureConfidence || 'formal',
      km: garminEffectiveDistanceKm(day),
      mainKm: garminMainDistanceKm(day),
      pace: day.pace || '',
      steps: garminManualBuilderSteps(day),
      summary: garminManualBuilderText(day),
      estimatedDurationSec: estimatedGarminWorkoutSeconds(day)
    }))
  };
}

function garminWorkoutFingerprint(workout) {
  return JSON.stringify({ type: workout.type, km: workout.km, mainKm: workout.mainKm, pace: workout.pace, steps: workout.steps });
}

// 同步預覽要看得到「這一步會不會帶目標」：只列步驟名與距離的話，跑者無從判斷
// 手錶上會不會有心率／配速提示，出問題也不知道是哪一步沒設定。
function garminStepTargetLabel(step) {
  const spec = step?.targetSpec;
  if (!spec) return '';
  if (spec.kind === 'heart_rate') return `HR ${Math.round(spec.min)}–${Math.round(spec.max)}`;
  if (spec.kind === 'speed' && spec.minMps > 0 && spec.maxMps >= spec.minMps) {
    // maxMps 是比較快的那端，換成配速後是比較小的秒數
    return `${secToPace(Math.round(1000 / spec.maxMps))}–${secToPace(Math.round(1000 / spec.minMps))}/km`;
  }
  return '';
}

function garminStepPreviewLabel(step) {
  const dose = step.dose || step.end?.label || '';
  const target = garminStepTargetLabel(step);
  const children = Array.isArray(step.children) && step.children.length
    ? `（${step.children.map(garminStepPreviewLabel).join(' + ')}）`
    : '';
  return `${step.title || step.kind} ${dose}${target ? ` @${target}` : ''}${children}`.trim();
}

function garminSyncPreview(payload) {
  const previous = appData.garminSyncManifest && typeof appData.garminSyncManifest === 'object' ? appData.garminSyncManifest : {};
  return payload.workouts.map((workout) => {
    const key = `${workout.date}|${workout.name}`;
    const before = previous[key];
    const fingerprint = garminWorkoutFingerprint(workout);
    return { workout, key, fingerprint, change: !before ? 'new' : before.fingerprint === fingerprint ? 'unchanged' : 'changed' };
  });
}

function saveGarminSyncManifest(preview) {
  appData.garminSyncManifest = Object.fromEntries(preview.map((item) => [item.key, { fingerprint: item.fingerprint, syncedAt: new Date().toISOString() }]));
  saveData(appData);
}

async function readGarminSyncStatus() {
  const response = await fetch(garminSyncEndpoint(), { cache: 'no-store', headers: garminSyncHeaders() });
  if (!response.ok) throw new Error('無法讀取 Garmin 同步器狀態');
  return response.json();
}

async function waitForGarminSync() {
  let statusReadFailures = 0;
  let lastStatusError = null;
  for (let attempt = 0; attempt < 45; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    let status;
    try {
      status = await readGarminSyncStatus();
      statusReadFailures = 0;
    } catch (error) {
      lastStatusError = error;
      statusReadFailures += 1;
      if (statusReadFailures >= 3) throw lastStatusError;
      continue;
    }
    if (!['queued', 'running'].includes(status.status)) return status;
  }
  return { status: 'running', message: '同步器仍在執行；可稍後再按一次查看狀態。' };
}

function showGarminSyncFailure(message) {
  const guidance = garminSyncFailureGuidance(message);
  showModal(guidance.title, `<p style="margin-top:0;line-height:1.7">${reviewEscape(guidance.body)}</p><p style="color:var(--c-text-muted);font-size:12px;line-height:1.6">技術訊息：${reviewEscape(message || '未提供')}</p>`, [{ label: '關閉', primary: true, action: closeModal }]);
}

async function syncWeekToGarmin(weekNumber = currentWeek) {
  const week = appData.plan?.[weekNumber - 1];
  if (!week) return;
  const payload = weeklyGarminSyncPayload(week);
  const preview = garminSyncPreview(payload);
  if (!payload.workouts.length) {
    showModal('沒有可安全同步的 Garmin 課程', '<p style="margin:0;line-height:1.7">本週教練內容缺少足以建立 Garmin 步驟的距離或時間處方，因此已保留為網頁備註，沒有寫入 Garmin。</p>', [{ label: '關閉', primary: true, action: closeModal }]);
    return;
  }
  try {
    const response = await fetch(garminSyncEndpoint(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...garminSyncHeaders() },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 401 && result.error === 'pairing-required') {
      openGarminWorkoutPairing(weekNumber);
      return;
    }
    if (!response.ok) {
      if (response.status === 400) {
        showModal('Garmin 課表資料無法送出', `<p style="margin-top:0;line-height:1.7">本機同步器有正常啟動，但這週仍有課程結構未通過檢查；沒有寫入任何不完整課程。</p><p style="color:var(--c-text-muted);font-size:12px">${reviewEscape(result.message || '課表資料格式不正確')}</p>`, [
          { label: '下載 ICS 備用', action: () => downloadWeeklyGarminCalendar(weekNumber) },
          { label: '關閉', primary: true, action: closeModal }
        ]);
        return;
      }
      throw new Error(result.message || 'Garmin 課程同步器未能啟動');
    }
    closeModal();
    showModal('正在同步本週課程到 Garmin', `<p style="margin-top:0;color:var(--c-text-muted);line-height:1.7">已將 ${payload.workouts.length} 堂課交給本機同步器。同名課程會安全替換成新版，避免保留舊內容。</p><p style="color:var(--c-text-muted);font-size:12px;line-height:1.6">Runner 只會使用你電腦既有的 Garmin 授權，不會傳送帳密到網站。</p>`, [{
      label: '查看結果', primary: true, action: async () => {
        try {
          const status = await waitForGarminSync();
          const rows = (status.results || []).map((item) => {
            const action = item.action === 'created' ? '已建立' : item.action === 'recreated' ? '已重建遺失的行事曆項目' : item.action === 'replaced' ? '已替換舊課表' : '沿用既有課表';
            return `<li>${reviewEscape(item.date)}｜${reviewEscape(item.name)}（${action}）</li>`;
          }).join('');
          if (status.status === 'ok') saveGarminSyncManifest(preview);
          if (status.status !== 'ok' && status.status !== 'running') {
            showGarminSyncFailure(status.message);
            return;
          }
          showModal(status.status === 'ok' ? 'Garmin 同步完成' : 'Garmin 同步狀態', `<p style="margin-top:0;line-height:1.7">${reviewEscape(status.message || '同步器已結束。')}</p>${rows ? `<ul class="garmin-builder-steps">${rows}</ul>` : ''}`, [{ label: '關閉', primary: true, action: closeModal }]);
        } catch (error) {
          showModal('同步結果暫時無法讀取', `<p style="margin-top:0;line-height:1.7">同步請求已成功交給本機同步器；目前只是無法讀取進度，不代表同步失敗。</p><p style="margin:0;color:var(--c-text-muted);line-height:1.7">請稍後在 Garmin Connect 行事曆確認；若仍未出現，再重新啟動本機同步器後查看。</p><p style="color:var(--c-text-muted);font-size:12px">${reviewEscape(error instanceof Error ? error.message : '暫時無法讀取同步狀態')}</p>`, [{ label: '關閉', primary: true, action: closeModal }]);
        }
      }
    }]);
  } catch (error) {
    const message = error instanceof Error ? error.message : '無法連線到本機同步器';
    if (/(token|login|登入|授權|authentication|credential)/i.test(message)) {
      showGarminSyncFailure(message);
      return;
    }
    showModal('本機同步器尚未啟動', `<p style="margin-top:0;line-height:1.7">請先雙擊專案根目錄的「啟動 Runner Garmin 同步器.cmd」，然後回到本週課表再按同步。</p><p style="color:var(--c-text-muted);font-size:12px">${reviewEscape(message)}</p>`, [{ label: '關閉', primary: true, action: closeModal }]);
  }
}

function openWeeklyGarminCalendarGuide(weekNumber = currentWeek) {
  const week = appData.plan?.[weekNumber - 1];
  if (!week) return;
  const payload = weeklyGarminSyncPayload(week);
  const preview = garminSyncPreview(payload);
  const runningDays = payload.workouts.length;
  const changeLabel = { new: '新增 Garmin 課程', changed: '課程結構有變更，將替換', unchanged: '與上次相同，維持既有課程' };
  const previewRows = preview.map((item) => `<li><strong>${reviewEscape(item.workout.date)}｜${reviewEscape(trainingTaskTitle({ task: item.workout.name.replace(/^Runner｜\d{4}-\d{2}-\d{2}｜/, '') }))}</strong><small>${changeLabel[item.change]} · ${item.workout.steps.map(garminStepPreviewLabel).join(' → ')}</small></li>`).join('');
  const skippedRows = payload.skippedDays.length ? `<div class="garmin-builder-note" style="margin-top:12px"><b>不會寫入 Garmin：</b>${payload.skippedDays.map((item) => `${reviewEscape(item.date)} ${reviewEscape(item.name)}`).join('、')}。原因：缺少可安全轉換的距離／時間步驟，已保留為教練備註。</div>` : '';
  const body = `
    <div class="garmin-builder-note" style="margin-top:0"><b>本機一鍵同步：</b>會建立或安全替換同名的 ${runningDays} 堂 Garmin 跑步訓練，排進對應日期；之後照平常用 Garmin Connect 手機同步手錶即可。</div>
    <ol class="garmin-builder-steps" style="margin-top:12px"><li><strong>這次同步差異</strong><small>依本機上次成功同步的結構比較。</small></li>${previewRows}</ol>${skippedRows}
    <ol class="garmin-builder-steps" style="margin-top:16px">
      <li><strong>啟動本機同步器</strong><small>首次使用時雙擊「啟動 Runner Garmin 同步器.cmd」；它只在你的電腦上讀取 Runner 課表並呼叫 Garmin。</small></li>
      <li><strong>確認同步本週</strong><small>Runner 會以日期＋課名判斷同名課程，先建立新版、排回原日期，再移除舊版本。</small></li>
      <li><strong>正常同步手錶</strong><small>完成後打開 Garmin Connect 手機 App，依平常方式藍牙同步，不需要插 USB。</small></li>
    </ol>
    <p style="margin:16px 0 0;color:var(--c-text-muted);font-size:12px;line-height:1.6">這是個人本機自動化，不是 Garmin 官方 Training API。課表與 Garmin token 都留在你的電腦；只有你按下確認後才會寫入 Garmin 行事曆。</p>`;
  showModal('同步本週課表到 Garmin', body, [
    ...(runningDays ? [{ label: `覆蓋並同步 ${runningDays} 堂`, primary: true, action: () => syncWeekToGarmin(weekNumber) }] : []),
    { label: '仍下載 ICS 備用', action: () => downloadWeeklyGarminCalendar(weekNumber) },
    { label: '關閉', action: closeModal }
  ]);
}

function companionWorkoutType(day) {
  const type = String(day?.type || 'easy');
  if (['tempo', 'interval', 'long', 'race'].includes(type)) return type;
  // 手寫教練處方偶爾仍保留產生器原本的 easy/recovery 欄位；用與卡片相同的
  // 主課辨識補正，避免「卡片是節奏跑、陪伴卻是恢復跑」的雙重真相。
  if (typeof coachPlanTrainingType === 'function' && typeof isHandwrittenCoachPlan === 'function' && isHandwrittenCoachPlan(day)) {
    return coachPlanTrainingType(day.task || day.coachPlan?.plan || '');
  }
  return 'easy';
}

function runCompanionRecommendation(day) {
  const type = companionWorkoutType(day);
  const recommendations = {
    easy: {
      title: '輕鬆跑的陪伴',
      intro: '今天的重點是把呼吸放鬆、穩穩完成，不需要被節拍追著跑。',
      musicMix: ['indiePop', 'cityPop', 'funkDisco', 'movieScores', 'easyElectronic'],
      podcastMix: ['runningStories', 'sportsCulture', 'deepTalk', 'historyStories', 'lightChat'],
      tip: '能完整講話才是對的強度；若 Podcast 讓你不自覺加速，就改成較慢的音樂。'
    },
    tempo: {
      title: '節奏跑的陪伴',
      intro: '今天需要穩定專注，讓音樂幫你守住節奏，不要讓談話內容分散注意力。',
      musicMix: ['houseDrive', 'popTempo', 'rockDrive', 'hipHopDrive', 'electronicFocus'],
      podcastMix: ['runningTraining', 'sportsCulture', 'deepTalk', 'businessIdeas', 'lightChat'],
      tip: '主課開始後優先選音樂；Podcast 留給熱身與收操，才能更容易維持目標配速。'
    },
    interval: {
      title: '間歇跑的陪伴',
      intro: '快段需要明確節奏，恢復段則把注意力拉回呼吸與姿勢。',
      musicMix: ['drumBass', 'electronicFocus', 'rockDrive', 'hipHopDrive', 'popTempo'],
      podcastMix: ['runningTraining', 'runningStories', 'sportsCulture', 'deepTalk', 'lightChat'],
      tip: '把音樂當作節奏提示，不要為了追拍子硬加速；恢復段先確認呼吸回穩。'
    },
    long: {
      title: '長跑的陪伴',
      intro: '長跑時間較長，交替聽故事與音樂，比一路硬撐更容易把心情留在跑步上。',
      musicMix: ['indiePop', 'cityPop', 'easyElectronic', 'movieScores', 'houseDrive', 'rockDrive', 'funkDisco'],
      podcastMix: ['runningStories', 'runningTraining', 'sportsCulture', 'deepTalk', 'historyStories', 'travelAdventure', 'businessIdeas', 'lightChat'],
      tip: '前半段選 Podcast，後段疲勞時再換成音樂；仍要保留對路況與身體訊號的注意力。'
    },
    race: {
      title: '比賽日的陪伴',
      intro: '今天以執行配速、補給與安全為主；熟悉的音樂就夠了，不需要嘗試新內容。',
      musicMix: ['raceHype', 'rockDrive', 'electronicFocus', 'hipHopDrive'],
      podcastMix: ['runningStories', 'sportsCulture', 'deepTalk', 'lightChat'],
      tip: '賽前只聽熟悉內容；起跑後優先聽身體和環境，別讓音樂蓋過補給或安全提醒。'
    }
  };
  if (type === 'easy' && ['recovery', 'rehab'].includes(day?.focus)) {
    return {
      title: '恢復跑的陪伴',
      intro: '今天是為了恢復，不是為了衝成績；越能放鬆越好。',
      musicMix: ['lofiRecovery', 'movieScores', 'cityPop', 'easyElectronic', 'indiePop'],
      podcastMix: ['runningStories', 'sportsCulture', 'historyStories', 'deepTalk', 'lightChat'],
      tip: '若覺得疲勞或疼痛上升，直接關掉內容、降速或改走路，完成恢復比完成里程重要。'
    };
  }
  return recommendations[type] || recommendations.easy;
}

function companionCourseForDay(dateStr) {
  const found = findRawPlanDay(dateStr);
  if (!found) return null;
  // 用同一個 resolver 取得「眼前課程卡」真正採用的處方；安全降階會覆蓋教練
  // 處方，教練處方則覆蓋舊的產生器欄位，陪伴內容必須完全跟著這個優先序。
  try {
    return typeof resolveCourse === 'function' ? resolveCourse(found.day, buildContext(), found.week).course : found.day;
  } catch {
    return found.day;
  }
}

function companionItemHistory(historyKey, items) {
  try {
    const saved = JSON.parse(localStorage.getItem(historyKey) || '[]');
    return Array.isArray(saved) ? saved.filter((key) => items[key]) : [];
  } catch {
    return [];
  }
}

function pickCompanionItems(keys, count, historyKey, items) {
  const history = companionItemHistory(historyKey, items);
  const freshKeys = keys.filter((key) => !history.includes(key));
  const candidates = freshKeys.length >= count ? freshKeys : keys;
  const selected = [...candidates].sort(() => Math.random() - 0.5).slice(0, count);
  localStorage.setItem(historyKey, JSON.stringify([...selected, ...history.filter((key) => !selected.includes(key))].slice(0, 6)));
  return selected;
}

function pickCompanionPodcasts(keys, count) {
  return pickCompanionItems(keys, count, RUN_COMPANION_HISTORY_KEY, RUN_COMPANION_PODCASTS);
}

function pickCompanionMusic(keys, count) {
  return pickCompanionItems(keys, count, RUN_COMPANION_MUSIC_HISTORY_KEY, RUN_COMPANION_MUSIC);
}

function estimatedRunMinutes(day) {
  const km = Number(day?.km) || 0;
  const paceMatch = String(day?.pace || '').match(/(\d+):(\d{2})\/km/);
  if (!km || !paceMatch) return null;
  return Math.round(km * (Number(paceMatch[1]) + Number(paceMatch[2]) / 60));
}

function showRunCompanion(dateStr) {
  const day = companionCourseForDay(dateStr);
  if (!day || day.type === 'rest') return;
  if (day.releaseStatus === 'pending') {
    showModal('這堂課尚未放行', `<p>${reviewEscape((day.releaseReasons || []).join('；'))}</p>`, [{ label: '知道了', primary: true, action: closeModal }]);
    return;
  }
  const recommendation = runCompanionRecommendation(day);
  const estimatedMinutes = estimatedRunMinutes(day);
  const musicCount = estimatedMinutes && estimatedMinutes >= 75 ? 4 : 3;
  const musicCards = pickCompanionMusic(recommendation.musicMix, musicCount).map((key) => RUN_COMPANION_MUSIC[key]).filter(Boolean).map((item) => {
    const musicQuery = encodeURIComponent(item.query);
    return `<a class="garmin-builder-note" style="display:block;margin-top:10px;text-decoration:none;color:inherit" href="https://open.spotify.com/search/${musicQuery}" target="_blank" rel="noopener noreferrer"><b>🎵 ${reviewEscape(item.title)}</b><span style="display:block;margin-top:3px">${reviewEscape(item.tempo)} · ${reviewEscape(item.detail)}</span></a>`;
  }).join('');
  const podcastCount = estimatedMinutes && estimatedMinutes >= 75 ? 4 : 3;
  const podcastCards = pickCompanionPodcasts(recommendation.podcastMix, podcastCount).map((key) => RUN_COMPANION_PODCASTS[key]).filter(Boolean).map((item) => {
    const podcastQuery = encodeURIComponent(item.query);
    return `<a class="garmin-builder-note" style="display:block;margin-top:10px;text-decoration:none;color:inherit" href="https://open.spotify.com/search/${podcastQuery}" target="_blank" rel="noopener noreferrer"><b>🎙️ ${reviewEscape(item.title)}</b><span style="display:block;margin-top:3px">${reviewEscape(item.length)} · ${reviewEscape(item.detail)}</span></a>`;
  }).join('');
  const body = `
    <p class="field-help" style="margin-top:0">${reviewEscape(recommendation.intro)}</p>
    <div><b>🎵 這次可選音樂</b><span class="field-help" style="display:block;margin:3px 0 0">${estimatedMinutes ? `這堂課約 ${estimatedMinutes} 分鐘；` : ''}每次會隨機換一批曲風，並避開最近出現過的選項。</span>${musicCards}</div>
    <div style="margin-top:16px"><b>🎙️ 這次可選 Podcast</b><span class="field-help" style="display:block;margin:3px 0 0">${estimatedMinutes ? `這堂課約 ${estimatedMinutes} 分鐘；` : ''}每次會隨機換一批主題，並避開最近出現過的選項。</span>${podcastCards}</div>
    <p class="field-help" style="margin-bottom:0">${reviewEscape(recommendation.tip)}</p>
    <p class="field-help" style="margin-bottom:0">為了安全，請保持可聽見環境聲的音量；道路與夜跑建議使用單耳或開放式耳機。</p>`;
  showModal(recommendation.title, body, [
    { label: '關閉', action: closeModal }
  ]);
}

// Garmin 自動同步的跑者不會走手動補登，主觀吃力度因此永遠是空的。
// 只有已完成（同步或補登）的跑課才問，避免變成又一個待辦提示。
function renderRunFeedbackAction(day, garminRun) {
  const completed = day.status === 'done' || Boolean(garminRun);
  if (!completed || typeof runFeedbackFor !== 'function') return '';
  const feedback = runFeedbackFor(day.dateStr);
  // 手動記錄優先；沒有時顯示手錶課後自評，跑者不用為已經按過的東西再填一次。
  const watchRpe = Number(garminRun?.selfEvaluation?.rpe) || 0;
  const rpe = feedback?.rpe || watchRpe;
  return rpe
    ? `<button class="btn btn-secondary" onclick="openRunFeedback('${day.dateStr}')">🙂 體感 RPE ${rpe}${!feedback?.rpe && watchRpe ? '（手錶）' : ''}</button>`
    : `<button class="btn btn-secondary" onclick="openRunFeedback('${day.dateStr}')">🙂 記錄今天體感</button>`;
}

function renderExtraSession(day, session) {
  const garminRun = getGarminRunForExtraSession(session);
  const completed = session.status === 'done' || Boolean(garminRun);
  const missed = session.status === 'missed';
  const slotLabel = session.slot === 'morning' ? '早' : '晚';
  const status = completed ? '已完成' : missed ? '已跳過' : '尚未開始';
  const metrics = [session.km ? `${session.km} km` : '', session.duration ? `${session.duration} 分` : '', session.target].filter(Boolean).join(' · ') || '依身體狀態安排';
  const action = completed
    ? (garminRun ? renderGarminRunResult(garminRun) : '<span class="session-status is-done">✓ 已完成</span>')
    : missed
      ? '<span class="session-status is-missed">✗ 已跳過</span>'
      : day.dateStr > todayStr()
        ? '<span class="session-status">尚未到日期</span>'
        : `<div class="extra-session-actions"><button class="btn btn-primary" onclick="markDone('${day.dateStr}','${session.type}',${session.km || 0},'${session.id}')">補登完成</button><button class="btn btn-secondary" onclick="markExtraSessionMissed('${day.dateStr}','${session.id}')">跳過</button></div>`;
  return `<section class="extra-session extra-session-${session.slot} ${completed ? 'is-complete' : ''} ${missed ? 'is-missed' : ''}">
    <div class="extra-session-head"><span class="extra-session-slot">${slotLabel}</span><b>${reviewEscape(session.title || '額外訓練')}</b><span class="extra-session-state">${status}</span></div>
    <p>${reviewEscape(metrics)}</p>
    <div class="extra-session-tools"><button class="text-button" onclick="openExtraSessionGarminAssignment('${day.dateStr}','${session.id}')">⌚ 對應 Garmin</button><button class="text-button" onclick="removeExtraSession('${day.dateStr}','${session.id}')">移除</button></div>
    ${action}
  </section>`;
}

function renderDaySessionSummary(day, primaryGarminRun) {
  const extras = day.extraSessions || [];
  if (!extras.length) return '';
  const primaryDone = day.status === 'done' || Boolean(primaryGarminRun);
  const complete = extras.filter((session) => session.status === 'done' || getGarminRunForExtraSession(session)).length + (primaryDone ? 1 : 0);
  const totalKm = Number(day.km || 0) + extras.reduce((sum, session) => sum + Number(session.km || 0), 0);
  return `<div class="day-session-summary"><span>今日雙練</span><b>${totalKm ? `合計 ${totalKm.toFixed(1)} km · ` : ''}${complete}/2 已完成</b></div>`;
}

function dayCardIntent(day) {
  if (day.type === 'long') return '耐力與長距離適應';
  if (day.type === 'tempo') return '乳酸閾值與持續輸出';
  if (day.type === 'interval') return '速度耐力與跑姿效率';
  return {
    recovery: '恢復與循環',
    aerobic: '有氧耐力',
    prelong: '長跑前喚醒',
    strides: '步頻與動作協調',
    progression: '漸進控制',
    fueling: '補給與耐力適應',
    marathon: '專項耐力'
  }[day.focus] || '基礎耐力';
}

// 本週課表詳情面板（版面 A，2026-11-17）：左欄步驟時間軸、右欄天氣／提醒／動作。
// 使用與 renderDayCard 相同的資料與動作（markDone、markMissed、showRunCompanion、
// 第二堂、補給、圖解），只重排版面；class 名稱沿用以維持既有行為與測試。
function dayStepLabel(step) {
  const title = String(step?.title || '');
  if (/熱身/.test(title)) return '熱身';
  if (/收操/.test(title)) return '收操';
  if (step?.isCoachMain || /主課/.test(title)) return '主課';
  return title.slice(0, 4) || '步驟';
}

function renderDayDetailSteps(steps) {
  const list = steps || [];
  if (!list.length) return '';
  return `<ol class="day-steps">${list.map((step) => {
    const label = dayStepLabel(step);
    const isMain = label === '主課';
    const title = String(step.title || '').replace(/^📌\s*/, '');
    const detail = String(step.detail || step.text || '').trim();
    const guide = step.guideKind && Number.isInteger(step.guideCourseIndex)
      ? `<button type="button" class="day-step-guide" onclick="openGuideLibrary('${step.guideKind}', ${step.guideCourseIndex})">看${reviewEscape(label)}圖解 →</button>`
      : '';
    return `<li class="day-step${isMain ? ' is-main' : ''}">
      <span class="day-step-label">${reviewEscape(label)}</span>
      <div class="day-step-body">
        <div class="day-step-head">${step.dose ? `<b>${reviewEscape(step.dose)}</b>` : ''}${title && title !== label ? `<span>${reviewEscape(title)}</span>` : ''}</div>
        ${detail ? `<div class="day-step-detail">${reviewEscape(detail)}</div>` : ''}
        ${guide}
      </div>
    </li>`;
  }).join('')}</ol>`;
}

// 步驟時間（分鐘）：熱身／收操取劑量中的最大分鐘數，主課以距離 × 輕鬆跑配速估算。
function dayStepMinutes(step, day) {
  const dose = String(step?.dose || '');
  const minutes = [...dose.matchAll(/(\d+(?:\.\d+)?)\s*分/g)].map((match) => Number(match[1]));
  if (minutes.length) return Math.max(...minutes);
  const km = Number(dose.match(/(\d+(?:\.\d+)?)\s*km/)?.[1]) || (dayStepLabel(step) === '主課' ? Number(day?.km) || 0 : 0);
  if (!km) return 0;
  const paceSec = typeof adaptiveEasyPaceSec === 'function' && appData?.profile
    ? Number(adaptiveEasyPaceSec(appData.profile, new Date())?.sec) || 440 : 440;
  return Math.round((km * paceSec) / 60);
}

function renderDayDetailProfile(steps, day, tone) {
  // 賽日包混有補給間隔、抵達時間等非跑步時長，畫成強度結構會誤導。
  if (day?.type === 'race') return '';
  const parts = (steps || []).map((step) => ({ label: dayStepLabel(step), dose: String(step.dose || ''), minutes: dayStepMinutes(step, day) }))
    .filter((part) => part.minutes > 0);
  if (parts.length < 2) return '';
  const mainHeight = tone === 'quality' ? 100 : tone === 'long' ? 78 : 66;
  return `<div class="dd-profile tone-${tone}" role="img" aria-label="課程強度結構：${parts.map((part) => `${part.label} ${part.minutes} 分`).join('、')}">
    ${parts.map((part) => `<div class="dd-seg${part.label === '主課' ? ' is-main' : ''}" style="flex:${part.minutes}">
      <i style="height:${part.label === '主課' ? mainHeight : 34}%"></i>
      <span><b>${reviewEscape(part.label)}</b>${reviewEscape(part.label === '主課' && part.dose ? `${part.dose} · 約 ${part.minutes} 分` : `${part.minutes} 分`)}</span>
    </div>`).join('')}
  </div>`;
}

// 課卡主標：教練主課名稱優先，其次課表標題（去掉「｜說明」與尾端距離）。
function dayHeadline(day) {
  const steps = attachCourseGuides(day.steps, day.type) || [];
  const mainStep = steps.find((step) => dayStepLabel(step) === "主課");
  const mainTitle = mainStep?.isCoachMain ? String(mainStep.title || "").replace(/^📌\s*/, "") : "";
  const taskTitle = String(trainingTaskTitle(day) || "").split(/\s*[｜|]\s*/)[0];
  // 主課標題若只是「主課」這類通用字，改用課表標題，避免摘要只剩「主課」
  const specificMain = /^(主課|主課內容|主訓練|main)$/i.test(mainTitle.trim()) ? "" : mainTitle;
  return specificMain || taskTitle.replace(/\s*\d+(?:\.\d+)?\s*km\s*$/, "") || taskTitle;
}

function renderDayDetail(day, rationale = '', source = 'baseline', nextCourse = null) {
  const extraSessions = day.extraSessions || [];
  const garminRun = getGarminRunForDate(day.dateStr, extraSessions.map((session) => session.garminActivityId).filter(Boolean), day.type === 'rest');
  const isTodayCard = day.dateStr === todayStr();
  const dateLabel = `${DOW_NAMES[day.dow]} ${Number(day.dateStr?.slice(5, 7))}/${Number(day.dateStr?.slice(8, 10))}${isTodayCard ? ' · 今天' : ''}`;
  const tone = weekStripTone(day);
  const weather = dayWeatherLine(day);
  if (day.type === 'rest') {
    const nextTask = nextCourse ? dayHeadline(nextCourse) : '';
    const nextDistance = Number(nextCourse?.km) > 0 && !/\d\s*km/i.test(nextTask) ? ` ${nextCourse.km} km` : '';
    const nextLabel = nextCourse ? `${DOW_NAMES[nextCourse.dow]} ${nextCourse.dateStr.slice(5).replace('-', '/')} · ${nextTask}${nextDistance}` : '';
    return `<article class="day-card day-detail type-rest tone-rest ${isTodayCard ? 'today' : ''} ${day.status === 'missed' ? 'missed-card' : ''}">
      <header class="dd-hero">
        <div class="dd-hero-text">
          <div class="day-detail-meta"><span class="day-detail-type tone-rest">休息日</span><span>${dateLabel}</span></div>
          <h3 class="day-detail-title">${reviewEscape(day.task || '主動恢復 / 完全休息')}</h3>
          ${nextCourse ? `<button type="button" class="btn btn-secondary week-next-course" data-next-date="${reviewEscape(nextCourse.dateStr)}" onclick="openTrainingDay(this.dataset.nextDate)">下一堂 · ${reviewEscape(nextLabel)}</button>` : ''}
        </div>
      </header>
      <div class="dd-body">
        <section class="day-detail-main"><h4 class="dd-section-title">恢復內容</h4>${day.supportBlocks?.length ? renderSupportCards(day.supportBlocks) : '<p class="dd-empty">完全休息，或散步 10–20 分鐘。</p>'}</section>
        <aside class="day-detail-side">${weather}${renderGarminRunResult(garminRun, true)}</aside>
      </div>
    </article>`;
  }
  const coachBadge = coachPlanBadge(day);
  const handwrittenCoachPlan = isHandwrittenCoachPlan(day);
  const steps = attachCourseGuides(day.steps, day.type) || [];
  const mainStep = steps.find((step) => dayStepLabel(step) === '主課');
  const taskText = trainingTaskTitle(day);
  const taskIntent = taskText.split(/\s*[｜|]\s*/).slice(1).join('｜');
  const headline = dayHeadline(day);
  const subline = taskIntent;
  // 賽日包的 steps 混有補給間隔、抵達時間等非跑步時長，加總會得出離譜的「預估時間」；
  // 賽事改顯示教練目標配速，沒有就不顯示。
  const isRaceDay = day.type === 'race';
  const racePaceTarget = isRaceDay ? coachRaceDirective(day.dateStr)?.paceTarget : '';
  const totalMinutes = isRaceDay ? 0 : steps.reduce((sum, step) => sum + dayStepMinutes(step, day), 0);
  const hrCap = String(day.hrTarget || '').match(/[≤<]\s*(\d{2,3})/)?.[1];
  const stats = [
    Number(day.km) ? ['距離', Number(day.km), 'km'] : null,
    hrCap ? ['心率上限', hrCap, 'bpm'] : day.hrTarget ? ['心率', String(day.hrTarget).replace(/（.*$/, ''), ''] : null,
    isRaceDay ? (racePaceTarget ? ['目標配速', racePaceTarget, '/km'] : null)
      : totalMinutes ? ['預估時間', totalMinutes, '分'] : day.pace ? ['配速', day.pace, ''] : null,
  ].filter(Boolean);
  const statusClass = day.status === 'done' ? 'done-card' : day.status === 'missed' ? 'missed-card' : garminRun ? 'garmin-card' : '';
  const savedActivity = !garminRun && appData.log?.find((entry) => entry.date === day.dateStr && Number(entry.actualKm) > 0);
  const statusHTML = garminRun ? renderGarminRunResult(garminRun, false, day)
    : savedActivity ? `<div class="day-detail-status ${day.status === 'done' ? 'is-done' : ''}">${savedActivity.source === 'garmin' ? '已有 Garmin 同步摘要' : '已有實跑紀錄'} · ${Number(day.km) > 0 ? `主課 ${reviewEscape(day.km)} km · ` : ''}全程實跑 ${reviewEscape(savedActivity.actualKm)} km</div>`
    : day.status === 'done' ? '<div class="day-detail-status is-done">✓ 今天這堂已完成</div>'
      : day.status === 'missed' ? '<div class="day-detail-status is-missed">這堂已跳過</div>'
        : day.dateStr > todayStr() ? `<div class="day-card-actions dd-cta"><button class="btn btn-secondary" onclick="negotiateFutureRun('${day.dateStr}')">這天不能跑，安全改排</button></div>`
          : `<div class="day-detail-status" data-course-sync-date="${reviewEscape(day.dateStr)}">${renderCourseSyncNotice(day.dateStr)}</div>
              <div class="day-card-actions dd-cta"><button class="btn btn-secondary" onclick="markDone('${day.dateStr}','${day.type}',${day.km || 0})">手動補登</button><button class="btn btn-secondary dd-text-btn" onclick="markMissed('${day.dateStr}','${day.type}')">今天跳過</button></div>`;
  const pending = day.releaseStatus === 'pending'
    ? `<div class="day-detail-note is-pending week-release-note"><b>待教練放行</b>${reviewEscape((day.releaseReasons || []).join('；'))}</div>` : '';
  // 待放行原因已由上方黃色提醒呈現，不再重複顯示同一段文字
  const rationaleHTML = rationale && !['baseline', 'coach-prescription', 'release-pending'].includes(source)
    ? `<div class="day-detail-note course-rationale"><b>${reviewEscape(courseResolutionLabel(source))}</b>${reviewEscape(rationale)}</div>` : '';
  const coachTip = handwrittenCoachPlan ? '<div class="day-detail-note"><b>教練提醒</b>依序完成熱身、主課與收操；以心率與動作品質為主，不追配速。</div>' : '';
  return `<article class="day-card schedule-day-card day-detail type-${day.type} tone-${tone} ${isTodayCard ? 'today' : ''} ${statusClass} ${day.isDeload ? 'deload-card' : ''}">
    ${pending}
    <header class="dd-hero">
      <div class="dd-hero-text">
        <div class="day-detail-meta"><span class="day-detail-type tone-${tone}">${reviewEscape(trainingTypeLabel(day.type, day.focus, day.dateStr))}</span><span>${dateLabel}</span>${coachBadge ? `<span class="day-detail-source">${coachBadge.emoji} ${reviewEscape(coachBadge.label)}</span>` : ''}</div>
        <h3 class="day-detail-title">${reviewEscape(headline)}</h3>
        ${subline ? `<p class="day-detail-sub">${reviewEscape(subline)}</p>` : ''}
      </div>
      ${stats.length ? `<dl class="dd-stats">${stats.map(([label, value, unit]) => `<div><dt>${label}</dt><dd>${reviewEscape(String(value))}${unit ? `<small>${unit}</small>` : ''}</dd></div>`).join('')}</dl>` : ''}
    </header>
    ${renderDayDetailProfile(steps, day, tone)}
    <div class="dd-body">
      <section class="day-detail-main">
        <h4 class="dd-section-title">課程步驟</h4>
        ${renderDayDetailSteps(steps) || `<p class="dd-empty">${reviewEscape(day.hrTarget || '依身體狀態完成')}</p>`}
        ${extraSessions.map((session) => renderExtraSession(day, session)).join('')}
      </section>
      <aside class="day-detail-side">
        ${statusHTML}
        ${weather}
        ${rationaleHTML}
        ${coachTip}
        ${renderDaySessionSummary(day, garminRun)}
        <div class="day-card-actions day-detail-actions"><button class="btn btn-secondary" onclick="showRunCompanion('${day.dateStr}')">🎧 跑步陪伴</button>${renderRunFeedbackAction(day, garminRun)}${day.type === 'long' && Number(day.km) >= 16 ? `<button class="btn btn-secondary" onclick="openFuelingLog('${day.dateStr}')">🥤 ${appData.fuelingLogs?.[day.dateStr] ? '更新補給' : '記錄補給'}</button>` : ''}</div>
        ${!extraSessions.length ? `<button class="add-extra-session" onclick="openAddExtraSession('${day.dateStr}')">＋ 加入第二堂</button>` : ''}
      </aside>
    </div>
  </article>`;
}

function renderDayCard(day, rationale = '', source = 'baseline') {
  const extraSessions = day.extraSessions || [];
  const garminRun = getGarminRunForDate(day.dateStr, extraSessions.map((session) => session.garminActivityId).filter(Boolean));
  const isTodayCard = day.dateStr === todayStr();
  if (day.type === 'rest') return `<div class="day-card type-rest ${isTodayCard ? 'today' : ''} ${day.status === 'missed' ? 'missed-card' : ''}"><div class="day-card-header"><span class="day-card-date">${DOW_NAMES[day.dow]} ${day.dateStr?.slice(5) || ''}</span>${isTodayCard ? '<span class="day-card-today-badge">今天</span>' : ''}</div><span class="workout-badge badge-rest">休息</span><div class="day-card-task">${day.task || '主動恢復 / 完全休息'}</div>${dayWeatherLine(day)}${renderSupportCards(day.supportBlocks)}${renderGarminRunResult(garminRun, true)}</div>`;
  const coachBadge = coachPlanBadge(day);
  const handwrittenCoachPlan = isHandwrittenCoachPlan(day);
  const badgeClass = coachBadge ? 'badge-coach' : { easy: 'badge-easy', tempo: 'badge-tempo', interval: 'badge-interval', long: 'badge-long', race: 'badge-long' }[day.type] || 'badge-rest';
  const typeName = coachBadge ? `${coachBadge.label}｜${trainingTypeLabel(day.type, day.focus, day.dateStr)}` : trainingTypeLabel(day.type, day.focus, day.dateStr);
  const taskText = trainingTaskTitle(day);
  const [taskTitle, taskIntent] = handwrittenCoachPlan ? taskText.split(/\s*[｜|]\s*/, 2) : [taskText, ''];
  const prescription = [
    day.km ? `<span><b>${reviewEscape(day.km)} km</b></span>` : '',
    day.hrTarget ? `<span>${reviewEscape(day.hrTarget)}</span>` : '',
    day.pace ? `<span>${reviewEscape(day.pace)}</span>` : ''
  ].filter(Boolean).join('');
  const statusClass = day.status === 'done' ? 'done-card' : day.status === 'missed' ? 'missed-card' : garminRun ? 'garmin-card' : '';
  const actionsHTML = garminRun ? renderGarminRunResult(garminRun) : day.status === 'done' ? '<div style="color:var(--c-green);font-size:13px;font-weight:600">✓ 已完成</div>' : day.status === 'missed' ? `<div style="color:var(--c-red);font-size:13px">✗ 已跳過</div>` : day.dateStr > todayStr() ? `<div class="day-card-actions"><button class="btn btn-secondary" onclick="negotiateFutureRun('${day.dateStr}')">這天不能跑，安全改排</button></div>` : `<div class="day-card-actions"><button class="btn btn-primary" onclick="markDone('${day.dateStr}','${day.type}',${day.km || 0})">📝 手動補登</button><button class="btn btn-secondary" onclick="markMissed('${day.dateStr}','${day.type}')">跳過</button></div>`;
  const extraHTML = extraSessions.map((session) => renderExtraSession(day, session)).join('');
  return `<div class="day-card schedule-day-card type-${day.type} ${isTodayCard ? 'today' : ''} ${statusClass} ${day.isDeload ? 'deload-card' : ''}"><div class="day-card-header"><span class="day-card-date">${DOW_NAMES[day.dow]} ${day.dateStr?.slice(5) || ''}</span>${isTodayCard ? '<span class="day-card-today-badge">今天</span>' : ''}</div><span class="workout-badge ${badgeClass}"><b>${coachBadge ? coachBadge.emoji : ''}${typeName}</b><small>${dayCardIntent(day)}</small></span><div class="day-card-task ${handwrittenCoachPlan ? 'coach-headline' : ''}"><span>${reviewEscape(taskTitle)}</span>${taskIntent ? `<small>${reviewEscape(taskIntent)}</small>` : ''}</div>${rationale && !['baseline', 'coach-prescription'].includes(source) ? `<div class="course-rationale"><span>${reviewEscape(courseResolutionLabel(source))}</span>${reviewEscape(rationale)}</div>` : ''}<div class="day-card-prescription" aria-label="今日處方">${prescription}</div>${dayWeatherLine(day)}<details class="day-workout-details" open><summary>主課內容（可收合）</summary>${handwrittenCoachPlan ? '<p class="coach-detail-hint">依序完成熱身、主課與收操；以心率與動作品質為主。</p>' : ''}${renderStepCards(attachCourseGuides(day.steps, day.type))}</details>${extraHTML}${renderDaySessionSummary(day, garminRun)}<div class="day-card-actions"><button class="btn btn-secondary" onclick="showRunCompanion('${day.dateStr}')">🎧 跑步陪伴</button>${renderRunFeedbackAction(day, garminRun)}${day.type === 'long' && Number(day.km) >= 16 ? `<button class="btn btn-secondary" onclick="openFuelingLog('${day.dateStr}')">🥤 ${appData.fuelingLogs?.[day.dateStr] ? '更新補給' : '記錄補給'}</button>` : ''}</div>${actionsHTML}${!extraSessions.length ? `<button class="add-extra-session" onclick="openAddExtraSession('${day.dateStr}')">＋ 加入第二堂</button>` : ''}</div>`;
}

/* drawer implementation removed; daily details remain in the original day card. */
function removedWorkoutDetailDrawer(dateStr) {
  const storedDay = (appData.plan || []).flatMap((week) => week.days || []).find((day) => day.dateStr === dateStr);
  if (!storedDay) return;
  const week = (appData.plan || []).find((item) => (item.days || []).some((day) => day.dateStr === dateStr));
  const resolved = week ? resolveCourse(storedDay, buildContext(), week) : { course: storedDay, rationale: '', source: 'baseline' };
  const day = resolved.course;
  const garminRun = getGarminRunForDate(day.dateStr);
  const isPastOrToday = day.dateStr <= todayStr();
  const actions = garminRun
    ? renderGarminRunResult(garminRun, day.type === 'rest')
    : day.status === 'done'
      ? '<p class="drawer-status is-done">✓ 已完成並保留在訓練紀錄。</p>'
      : day.status === 'missed'
        ? `<p class="drawer-status is-missed">此堂已跳過${appData.skipReasons?.[day.dateStr] ? `：${reviewEscape(formatSkipReason(appData.skipReasons[day.dateStr]))}` : ''}</p><div class="drawer-actions"><button class="btn btn-secondary" onclick="editSkipReason('${day.dateStr}')">補填原因</button><button class="btn btn-secondary" onclick="undoMissed('${day.dateStr}')">撤銷跳過</button></div>`
        : isPastOrToday && day.type !== 'rest'
          ? `<div class="drawer-actions"><button class="btn btn-primary" onclick="markDone('${day.dateStr}','${day.type}',${day.km || 0})">手動補登完成</button><button class="btn btn-secondary" onclick="markMissed('${day.dateStr}','${day.type}')">跳過此堂</button></div>`
          : '<p class="drawer-status">尚未到執行日期，完整內容已先保留。</p>';
  const title = day.type === 'rest' ? (day.task || '主動恢復 / 完全休息') : trainingTaskTitle(day);
  const body = document.getElementById('workout-detail-drawer-body');
  const drawer = document.getElementById('workout-detail-drawer');
  const backdrop = document.getElementById('workout-drawer-backdrop');
  if (!body || !drawer || !backdrop) return;
  document.getElementById('workout-detail-drawer-title').textContent = title;
  body.innerHTML = `<div class="drawer-summary"><span>${DOW_NAMES[day.dow]} ${day.dateStr?.slice(5) || ''}</span><b>${workoutStatusLabel(day, garminRun)}</b></div>
    <div class="drawer-metrics"><div><span>距離／時間</span><b>${day.km ? `${day.km} km` : day.duration || '依身體狀態'}</b></div><div><span>配速／心率</span><b>${[day.pace, day.hrTarget].filter(Boolean).join(' · ') || '舒適恢復'}</b></div><div><span>強度</span><b>${trainingTypeLabel(day.type, day.focus, day.dateStr)}</b></div></div>
    ${dayWeatherLine(day)}
    <section class="drawer-section"><h3>課程內容</h3>${day.type === 'rest' ? renderSupportCards(day.supportBlocks) : renderStepCards(attachCourseGuides(day.steps, day.type))}</section>
    ${(day.injuryNote || day.recoveryProtection || day.heatNote || resolved.rationale) ? `<section class="drawer-section drawer-notes"><h3>執行提醒</h3>${resolved.rationale ? `<p>${reviewEscape(resolved.rationale)}</p>` : ''}${day.injuryNote ? `<p>🦶 ${reviewEscape(day.injuryNote)}</p>` : ''}${day.recoveryProtection ? `<p>🛡️ ${reviewEscape(day.recoveryProtection)}</p>` : ''}${day.heatNote ? `<p>☀️ ${reviewEscape(day.heatNote)}</p>` : ''}</section>` : ''}
    <div class="drawer-actions"><button class="btn btn-secondary" onclick="showRunCompanion('${day.dateStr}')">跑步陪伴</button></div>${actions}`;
  backdrop.hidden = false;
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  document.body.classList.add('drawer-open');
  requestAnimationFrame(() => drawer.focus());
}

function closeRemovedWorkoutDetailDrawer() {
  const drawer = document.getElementById('workout-detail-drawer');
  const backdrop = document.getElementById('workout-drawer-backdrop');
  if (!drawer || !backdrop) return;
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('drawer-open');
  window.setTimeout(() => { backdrop.hidden = true; }, 180);
}

function removedWeeklyWorkoutCard(day, rationale = '', source = 'baseline') {
  const garminRun = getGarminRunForDate(day.dateStr);
  const isTodayCard = day.dateStr === todayStr();
  const statusClass = day.status === 'done' ? 'done-card' : day.status === 'missed' ? 'missed-card' : garminRun ? 'garmin-card' : '';
  const title = day.type === 'rest' ? (day.task || '主動恢復 / 完全休息') : trainingTaskTitle(day);
  return `<article class="weekly-workout-card day-card type-${day.type} ${isTodayCard ? 'today' : ''} ${statusClass}" role="button" tabindex="0" aria-label="查看 ${reviewEscape(title)} 詳情" onclick="openWorkoutDetailDrawer('${day.dateStr}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openWorkoutDetailDrawer('${day.dateStr}')}">
    <div class="day-card-header">
      <span class="day-card-date">${DOW_NAMES[day.dow]} ${day.dateStr?.slice(5) || ''}</span>
      ${isTodayCard ? '<span class="day-card-today-badge">今天</span>' : ''}
    </div>
    <div class="weekly-workout-title">${reviewEscape(title)}</div>
    <div class="weekly-workout-distance">${day.km ? `${day.km} km` : day.duration || '恢復日'}</div>
    <div class="weekly-workout-pace">${[day.pace, day.hrTarget].filter(Boolean).join(' · ') || '舒適恢復'}</div>
    <div class="weekly-workout-footer"><span>${trainingTypeLabel(day.type, day.focus, day.dateStr)}</span><b>${workoutStatusLabel(day, garminRun)}</b></div>
  </article>`;
}


function setModalBackgroundInert(inert) {
  document.querySelectorAll('.site-header, .trainer-page, #back-to-top').forEach((element) => {
    if (inert) element.setAttribute('inert', '');
    else element.removeAttribute('inert');
  });
}

function modalFocusableElements() {
  return [...document.querySelectorAll('#modal .modal button:not([disabled]), #modal .modal [href], #modal .modal input:not([disabled]), #modal .modal select:not([disabled]), #modal .modal textarea:not([disabled]), #modal .modal [tabindex]:not([tabindex="-1"])')]
    .filter((element) => !element.hidden && element.getClientRects().length > 0);
}

function showModal(title, bodyHTML, actions, options = {}) {
  modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const modalEl = document.querySelector('#modal .modal');
  if (modalEl) modalEl.className = `modal ${options.className || ''}`.trim();
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHTML;
  const actionsEl = document.getElementById('modal-actions');
  actionsEl.innerHTML = '';
  actions.forEach(action => {
    const btn = document.createElement('button');
    btn.className = `btn ${action.primary ? 'btn-primary' : 'btn-secondary'}`;
    btn.textContent = action.label;
    btn.onclick = action.action;
    actionsEl.appendChild(btn);
  });
  const overlay = document.getElementById('modal');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  setModalBackgroundInert(true);
  requestAnimationFrame(() => {
    if (!overlay.classList.contains('open')) return;
    const firstField = modalEl?.querySelector('input:not([type="hidden"]), select, textarea');
    (firstField || modalFocusableElements()[0] || modalEl)?.focus();
  });
}

function closeModal() {
  stopSupportDrillTimer();
  const modalEl = document.querySelector('#modal .modal');
  if (modalEl) modalEl.className = 'modal';
  const overlay = document.getElementById('modal');
  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden', 'true');
  setModalBackgroundInert(false);
  const returnFocus = modalReturnFocus;
  modalReturnFocus = null;
  if (returnFocus?.isConnected) requestAnimationFrame(() => {
    if (!overlay.classList.contains('open')) returnFocus.focus();
  });
}
