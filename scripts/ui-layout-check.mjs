import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import http from "node:http";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const port = Number(process.env.UI_LAYOUT_PORT || 4174);
const baseUrl = `http://127.0.0.1:${port}/site/`;
const screenshotDir = resolve(root, "output/playwright");

const panels = [
  { id: "races", label: "賽事" },
  { id: "announcements", label: "公告" },
  { id: "gear", label: "跑鞋" },
  { id: "academy", label: "入門" },
  { id: "news", label: "新聞" },
];

const viewports = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet-portrait", width: 768, height: 1024 },
  { name: "tablet-landscape", width: 1024, height: 768 },
  { name: "laptop", width: 1280, height: 900 },
  { name: "desktop", width: 1440, height: 1000 },
  { name: "wide-desktop", width: 1920, height: 1080 },
];
const requestedViewportNames = String(process.env.UI_LAYOUT_VIEWPORTS || "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);
const selectedViewports = requestedViewportNames.length
  ? viewports.filter((viewport) => requestedViewportNames.includes(viewport.name))
  : viewports;

if (requestedViewportNames.length && selectedViewports.length !== requestedViewportNames.length) {
  throw new Error(`Unknown UI_LAYOUT_VIEWPORTS value: ${requestedViewportNames.join(", ")}`);
}

const trainerVisualSample = {
  profile: {
    generatedAt: "2026-07-06",
    targetDate: "2026-10-18",
    targetTime: "02:00:00",
    racePaceSec: 340,
    goal: "half",
    dayState: [0, 1, 0, 1, 0, 0, 1],
    injuries: ["none"],
    planVersion: 10,
  },
  plan: [{
    weekNum: 1,
    phase: "base",
    phaseLabel: "基礎期",
    targetKm: 24,
    days: [{
      dateStr: "2026-07-08",
      dow: 3,
      type: "easy",
      focus: "easy",
      task: "E 跑 6.5 km",
      detail: "輕鬆完成，維持可以對話的強度。",
      pace: "7:20–7:50/km",
      km: 6.5,
      status: "done",
    }, {
      dateStr: "2026-07-15",
      dow: 3,
      type: "easy",
      focus: "easy",
      task: "E 跑 5 km",
      detail: "輕鬆完成，維持可以對話的強度。",
      pace: "7:20–7:50/km",
      km: 5,
      status: "upcoming",
    }],
  }],
  log: [],
  checkins: [],
  assessments: [],
  trainingEvents: [],
};

const trainerReviewSample = {
  updatedAt: "2026-07-14",
  analyticsUpdatedAt: "2026-07-14",
  nextWeek: {
    label: "W1（07-13 週）— 長跑重建",
    targetKm: "28–30",
    menu: [
      { day: "週一", plan: "E 跑 7 km，前 1 km 最慢當熱身，中段 8:50-9:20、守 Z2（HR≤150），收 5 分鐘慢走伸展。目的：洪掉前幾天疲勞。" },
      { day: "週三", plan: "E 跑 6 km、守 Z2（HR≤150）＋ ST 快步 4×20 秒。目的：保持頻率。" },
      { day: "週六", plan: "長跑 10 km，清晨開跑，8:50-9:20、守 Z2（HR≤150）。目的：本週最重要一課。" },
    ],
  },
  analyticsRuns: [{
    activityId: 7008,
    date: "2026-07-08",
    name: "晨跑",
    km: 6.52,
    durationMin: 47.6,
    pace: "7:18",
    hr: 156,
    cadence: 156,
    qualityEligible: true,
    qualitySource: "garmin-workout-steps",
    qualityKm: 6,
    qualityPace: "7:40",
    qualityHr: 154,
    qualityCadence: 157,
    laps: [
      { index: 1, intensity: "WARMUP", distance_km: 0.26, duration_min: 2.95, pace_per_km: "11:43" },
      { index: 2, intensity: "MAIN", distance_km: 1, duration_min: 7.4, pace_per_km: "7:24" },
      { index: 3, intensity: "MAIN", distance_km: 1, duration_min: 7.98, pace_per_km: "7:59", avg_cadence: 160, avg_hr: 150 },
      { index: 4, intensity: "MAIN", distance_km: 1, duration_min: 7.88, pace_per_km: "7:53", avg_cadence: 160, avg_hr: 150 },
      { index: 5, intensity: "MAIN", distance_km: 1, duration_min: 7.75, pace_per_km: "7:45", avg_cadence: 160, avg_hr: 150 },
      { index: 6, intensity: "MAIN", distance_km: 1, duration_min: 7.67, pace_per_km: "7:40", avg_cadence: 160, avg_hr: 150 },
      { index: 7, intensity: "MAIN", distance_km: 1, duration_min: 8.43, pace_per_km: "8:26", avg_cadence: 160, avg_hr: 150 },
      { index: 8, intensity: "ACTIVE", distance_km: 0.05, duration_min: 0.35, pace_per_km: "6:59" },
      { index: 9, intensity: "RECOVERY", distance_km: 0.08, duration_min: 0.76, pace_per_km: "9:30" },
      { index: 10, intensity: "ACTIVE", distance_km: 0.06, duration_min: 0.35, pace_per_km: "5:58" },
      { index: 11, intensity: "RECOVERY", distance_km: 0.08, duration_min: 0.73, pace_per_km: "9:06" },
      { index: 12, intensity: "ACTIVE", distance_km: 0.08, duration_min: 0.35, pace_per_km: "4:20" },
      { index: 13, intensity: "RECOVERY", distance_km: 0.07, duration_min: 0.72, pace_per_km: "10:23" },
      { index: 14, intensity: "COOLDOWN", distance_km: 0.27, duration_min: 3.1, pace_per_km: "11:17" },
      { index: 15, intensity: "COOLDOWN", distance_km: 0.03, duration_min: 0.33, pace_per_km: "10:52" },
      { index: 16, intensity: "COOLDOWN", distance_km: 0.01, duration_min: 0.11, pace_per_km: "10:52" },
    ],
    selfEvaluation: { feel: 5, rpe: 3 },
  }],
  autopilot: { metrics: { comparisonFamily: "easy", recentQualityRuns: 0, previousQualityRuns: 0 } },
};

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch (error) {
    fail(
      "Playwright is not installed. Run `npm install --no-save playwright@1.56.1` and `npx playwright install chromium` first."
    );
  }
}

function waitForServer(url, timeoutMs = 10000) {
  const started = Date.now();
  return new Promise((resolveReady, rejectReady) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolveReady();
          return;
        }
        retry();
      });
      req.on("error", retry);
      req.setTimeout(1000, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - started > timeoutMs) {
        rejectReady(new Error(`Timed out waiting for ${url}`));
        return;
      }
      setTimeout(check, 250);
    };

    check();
  });
}

function startServer() {
  const child = spawn(process.execPath, ["site/server.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => process.stdout.write(chunk));
  child.stderr.on("data", (chunk) => process.stderr.write(chunk));
  return child;
}

async function assertNoHorizontalOverflow(page, context) {
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  if (metrics.scroll > metrics.viewport + 2) {
    throw new Error(`${context}: horizontal overflow ${metrics.scroll}px > ${metrics.viewport}px`);
  }
}

async function assertTextFitsControls(page, context) {
  const offenders = await page.evaluate(() => {
    const selectors = [
      "button",
      ".button",
      ".register-link",
      ".link-button",
      ".toggle-button",
      ".race-card h3",
      ".shoe-release-list article h3",
      ".news-list article h3",
    ];
    return [...document.querySelectorAll(selectors.join(","))]
      .filter((element) => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          style.visibility !== "hidden" &&
          style.display !== "none" &&
          element.scrollWidth > element.clientWidth + 2
        );
      })
      .slice(0, 8)
      .map((element) => ({
        selector: element.tagName.toLowerCase(),
        className: element.className || "",
        text: (element.textContent || "").trim().slice(0, 80),
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
  });

  if (offenders.length) {
    throw new Error(`${context}: text overflow ${JSON.stringify(offenders)}`);
  }
}

async function assertRaceCardsStayScannable(page, viewportName) {
  const limits = viewportName === "desktop" ? { titleLines: 3, cardHeight: 430 } : { titleLines: 4, cardHeight: 560 };
  const cards = await page.evaluate((limitsArg) => {
    return [...document.querySelectorAll(".race-card")]
      .slice(0, 6)
      .map((card) => {
        const title = card.querySelector("h3");
        const titleStyle = title ? window.getComputedStyle(title) : null;
        const lineHeight = titleStyle ? parseFloat(titleStyle.lineHeight) || 24 : 24;
        const titleLines = title ? Math.round(title.getBoundingClientRect().height / lineHeight) : 0;
        return {
          title: (title?.textContent || "").trim(),
          titleLines,
          height: Math.round(card.getBoundingClientRect().height),
          titleOk: titleLines <= limitsArg.titleLines,
          heightOk: card.getBoundingClientRect().height <= limitsArg.cardHeight,
        };
      });
  }, limits);

  const badCards = cards.filter((card) => !card.titleOk || !card.heightOk);
  if (badCards.length) {
    throw new Error(`${viewportName}: race cards are too dense ${JSON.stringify(badCards)}`);
  }
}

async function assertPanel(page, panel, viewportName) {
  await page.click(`[data-panel-link="${panel.id}"]`);
  await page.waitForSelector(`#${panel.id}.active`, { timeout: 5000 });
  await page.waitForLoadState("networkidle");

  const visible = await page.locator(`#${panel.id}`).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 240;
  });
  if (!visible) {
    throw new Error(`${viewportName}/${panel.id}: panel is not visibly rendered`);
  }

  await assertNoHorizontalOverflow(page, `${viewportName}/${panel.id}`);
  await assertTextFitsControls(page, `${viewportName}/${panel.id}`);

  if (panel.id === "races") {
    await page.waitForSelector(".race-card", { timeout: 5000 });
    await assertRaceCardsStayScannable(page, viewportName);
  }

  await page.screenshot({
    path: resolve(screenshotDir, `${viewportName}-${panel.id}.png`),
    fullPage: true,
  });
  console.log(`OK ${viewportName}/${panel.id} layout`);
}

async function assertTrainerReport(page, viewportName) {
  // The trainer loads encrypted coach data in the background.  Network idle is
  // not a page-readiness signal here and can time out on CI despite a usable UI.
  await page.addInitScript(() => { window.__RUNNER_UI_FIXTURE__ = true; });
  await page.goto(`${baseUrl}trainer.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#trainer-hero-shell", { timeout: 5000 });
  await page.evaluate((sample) => localStorage.setItem("runner-trainer-v1", JSON.stringify(sample)), trainerVisualSample);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#trainer-hero-shell", { timeout: 5000 });
  // Let the boot-time weather/review promises settle before installing a
  // deterministic weather fixture; otherwise they can repaint the week while
  // this assertion is reading it.
  await page.waitForTimeout(450);
  if (viewportName === 'mobile') {
    await page.evaluate(() => {
      const fixture = document.createElement('div');
      fixture.id = 'race-evidence-audit';
      fixture.style.margin = '16px';
      const original = coachRunRecords;
      const previous = coachReviewData;
      const previousProfile = appData.profile;
      try {
        const relativeDate = (days) => { const day = new Date(`${todayStr()}T00:00:00Z`); day.setUTCDate(day.getUTCDate() - days); return day.toISOString().slice(0, 10); };
        const runs = [
          {date:relativeDate(3), km:10, durationMin:65},
          {date:relativeDate(33), km:14, durationMin:108},
          {date:relativeDate(310), km:20, durationMin:140},
          ...[342,335,328].map(days => ({date:relativeDate(days),km:6,durationMin:42,hr:140})),
          ...[17,10,2].map(days => ({date:relativeDate(days),km:6,durationMin:43,hr:140})),
        ];
        coachReviewData = {raceDirectives:[{date:relativeDate(3), name:'受控賽', distance:'10km', scheduled:true}]};
        appData.profile = { ...appData.profile, targetDate: relativeDate(-30) };
        coachRunRecords = () => runs;
        fixture.innerHTML = renderFitnessProjectionCard();
        const updated = document.createElement('div');
        coachRunRecords = () => [...runs, {date: relativeDate(1), km: 17, durationMin: 124},
          // Today's forecast can exclude a same-day run from the easy-pace baseline.
          ...[5, 4, 1].map(days => ({date: relativeDate(days), km: 6, durationMin: 40, hr: 140}))];
        updated.innerHTML = renderFitnessProjectionCard();
        if (updated.querySelector('strong').textContent === fixture.querySelector('strong').textContent
          || !updated.textContent.includes('近期已有長距離實跑')) throw new Error('new Garmin records must update the estimate and coach direction');
      } finally { coachRunRecords = original; coachReviewData = previous; appData.profile = previousProfile; }
      document.body.appendChild(fixture);
    });
    const evidenceCard = page.locator('#race-evidence-audit');
    if (!await evidenceCard.getByText('半馬完賽估計').isVisible()
      || !await evidenceCard.getByText('依課表完成長跑，守住輕鬆強度。').isVisible()
      || !await evidenceCard.getByText(/前 4 週曾跑到 14.0 km/).isVisible()
      || !await evidenceCard.getByText(/輕鬆跑基準.*中位心率 140/).isVisible()
      || await evidenceCard.getByText(/受控賽的努力程度/).isVisible()) throw new Error('coach card must lead with guidance and collapse calculation details');
    await evidenceCard.screenshot({path: resolve(screenshotDir, 'mobile-race-evidence-audit.png'), style: '.site-header, .top-navigation, .mobile-bottom-nav, .back-to-top { visibility: hidden !important; }'});
    await evidenceCard.getByText('查看估計依據').click();
    if (!await evidenceCard.getByText(/受控賽的努力程度/).isVisible()) throw new Error('calculation evidence must be expandable');
    await evidenceCard.evaluate(element => element.remove());
    await page.evaluate(() => {
      const fixture = document.createElement('div');
      fixture.id = 'week-strip-audit';
      fixture.className = 'week-strip';
      fixture.style.margin = '16px';
      fixture.innerHTML = Array.from({length: 7}, (_, i) => renderWeekStripDay({
        dateStr: `2026-07-${String(13 + i).padStart(2, '0')}`,
        dow: (i + 1) % 7, type: i === 3 ? 'long' : 'easy', km: 5,
        task: '輕鬆跑', status: i === 1 ? 'done' : i === 2 ? 'missed' : 'planned',
        releaseStatus: i === 3 ? 'pending' : undefined,
      }, i === 0)).join('');
      document.body.appendChild(fixture);
    });
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({width, height: 844});
      const audit = await page.locator('#week-strip-audit').evaluate(element => {
        const buttons = [...element.querySelectorAll('.week-strip-day')];
        return buttons.map(button => {
          const outer = button.getBoundingClientRect();
          const number = button.querySelector('.week-strip-date b').getBoundingClientRect();
          const status = button.querySelector('.week-strip-mobile-status');
          return {width: outer.width, offset: Math.abs((number.left + number.width / 2) - (outer.left + outer.width / 2)),
            label: button.getAttribute('aria-label'), status: status?.textContent || '', statusVisible: !!status && getComputedStyle(status).display !== 'none'};
        });
      });
      if (audit.length !== 7 || audit.some(item => item.width < 44 || item.offset > 1.5)) throw new Error(`week strip geometry ${width}: ${JSON.stringify(audit)}`);
      if (!audit[1].statusVisible || !audit[1].label.includes('已完成') || !audit[2].label.includes('已跳過') || !audit[3].label.includes('待放行')) throw new Error(`week strip states ${width}: ${JSON.stringify(audit)}`);
    }
    await page.setViewportSize({width: 390, height: 844});
    await page.locator('#week-strip-audit').screenshot({path: resolve(screenshotDir, 'mobile-week-strip-audit.png')});
    await page.locator('#week-strip-audit').evaluate(element => element.remove());
    console.log('OK mobile week strip alignment, accessible statuses and touch size at 320/390/430');
  }
  const restDayForecast = await page.evaluate(() => {
    eval(`trainerWeather = { "2026-07-24": { tmax: 30.8, rain: 50, morningRain: 20, eveningRain: 40 } }`);
    return dayWeatherLine({ dateStr: "2026-07-24", type: "rest" });
  });
  if (!restDayForecast.includes("預報 31°C") || !restDayForecast.includes("清晨 20%")) {
    throw new Error(`${viewportName}/trainer-rest-day-weather: forecast is missing from rest-day course card: ${restDayForecast}`);
  }
  // Exercise the real double-session entry path against the local fixture.
  // It must add a second session without replacing the formal course card.
  await page.evaluate(() => { showView("plan"); switchPlanTab("week"); window.scrollTo({ top: 0, behavior: 'instant' }); });
  const workspace = await page.locator('.week-workspace').evaluate((element) => ({
    dateCount: element.querySelectorAll('.week-strip-day').length,
    visibleCourseCount: element.querySelectorAll('.week-day-panel:not([hidden])').length,
    progressBesideSchedule: element.querySelector('.week-schedule').nextElementSibling?.matches('.week-summary'),
    duplicateSchedule: Boolean(document.querySelector('.trainer-dash-week')),
    top: element.querySelector('.week-strip').getBoundingClientRect().top
  }));
  if (workspace.dateCount !== 7 || workspace.visibleCourseCount !== 1 || !workspace.progressBesideSchedule ||
      workspace.duplicateSchedule || workspace.top >= viewports.find(viewport => viewport.name === viewportName).height) {
    throw new Error(`${viewportName}/week-workspace: ${JSON.stringify(workspace)}`);
  }
  await assertNoHorizontalOverflow(page, `${viewportName}/week-workspace`);
  await page.screenshot({path: resolve(screenshotDir, `${viewportName}-trainer-week-workspace.png`)});
  const originalDate = await page.locator('.week-strip-day[aria-pressed="true"]').getAttribute('data-week-day');
  const otherDate = await page.locator('.week-strip-day[aria-pressed="false"]').first().getAttribute('data-week-day');
  const newDate = page.locator(`.week-strip-day[data-week-day="${otherDate}"]`);
  await newDate.press('Enter');
  const selectedPanel = await newDate.getAttribute('aria-controls');
  if (!await page.locator(`[id="${selectedPanel}"]`).isVisible() || await newDate.getAttribute('aria-pressed') !== 'true') {
    throw new Error(`${viewportName}/week-workspace: date selection did not open its course`);
  }
  await page.locator(`.week-strip-day[data-week-day="${originalDate}"]`).press('Enter');
  if (viewportName === 'mobile') {
    await page.setViewportSize({ width: 320, height: 844 });
    await assertNoHorizontalOverflow(page, '320px/trainer-week-workspace');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.plan-management > summary').click();
    const tools = await page.locator('.plan-workspace-tools').evaluate(element => {
      const box = element.getBoundingClientRect();
      return {client: element.clientWidth, scroll: element.scrollWidth,
        buttons: [...element.querySelectorAll('button')].map(button => {
          const rect = button.getBoundingClientRect();
          return {label: button.textContent.trim(), left: rect.left, right: rect.right, height: rect.height,
            contained: rect.left >= box.left - 1 && rect.right <= box.right + 1};
        })};
    });
    if (tools.scroll > tools.client + 1 || tools.buttons.some(button => !button.contained)) throw new Error(`mobile management tools clipped: ${JSON.stringify(tools)}`);
    if (tools.buttons.some(button => button.height < 44)) throw new Error(`mobile management touch target too small: ${JSON.stringify(tools)}`);
    await page.locator('.plan-toolbar').screenshot({path: resolve(screenshotDir, 'mobile-training-toolbar-audit.png')});
    await page.locator('.plan-management > summary').press('Escape');
    if (await page.locator('.plan-management').evaluate(element => element.open)) throw new Error('management disclosure did not close on Escape');
    await page.evaluate(() => {
      eval(`trainerWeather = { "2026-07-24": { tmax: 28, rain: 37, morningRain: 37, eveningRain: 0 } }`);
      const fixture = document.createElement('div');
      fixture.id = 'day-detail-audit';
      fixture.innerHTML = renderDayDetail({ dateStr: '2026-07-24', dow: 5, type: 'easy', task: '輕鬆跑', km: 5, status: 'upcoming', coachPlan: true });
      document.body.appendChild(fixture);
    });
    const detail = page.locator('#day-detail-audit .day-detail-side');
    if (!await detail.locator('.wx-chip').count() || !await detail.getByText('教練提醒').count()) throw new Error('mobile weather and coach tip fixture is missing');
    await detail.screenshot({path: resolve(screenshotDir, 'mobile-weather-coach-audit.png'), style: '.site-header, .top-navigation, .mobile-bottom-nav, .back-to-top { visibility: hidden !important; }'});
    await page.locator('#day-detail-audit').evaluate(element => element.remove());
    console.log('OK mobile management tools are visible without horizontal scrolling');
  }
  const addSecondSession = page.locator("#plan-tab-week .add-extra-session").first();
  await addSecondSession.click();
  await page.locator("#m-extra-slot").selectOption("morning");
  await page.locator("#m-extra-type").selectOption("recovery");
  await page.locator("#m-extra-km").fill("3");
  await page.getByRole("button", { name: "加入第二堂", exact: true }).click();
  const doubleSession = await page.locator("#plan-tab-week .schedule-day-card").evaluateAll((cards) => cards.some((card) =>
    card.querySelector(".extra-session") && card.querySelector(".day-session-summary") && card.textContent.includes("恢復跑")
  ));
  if (!doubleSession) throw new Error(`${viewportName}/trainer-double-session: second session was not added through the UI`);
  await page.evaluate((review) => {
    // This is a deterministic local visual fixture; it never writes to the product data files.
    eval(`coachReviewData = ${JSON.stringify(review)}`);
    renderPlanView();
    showView("plan");
    switchPlanTab("week");
  }, trainerReviewSample);
  await page.waitForSelector(".course-decision-panel", { state: "attached", timeout: 5000 });
  const courseDecision = await page.locator(".course-decision-panel").evaluate((element) => ({
    hasFocus: Boolean(element.querySelector(".weekly-coach-insight")) || Boolean(element.querySelector(".course-decision-context")),
    hasDuplicateFocus: Boolean(element.querySelector(".weekly-coach-insight") && element.querySelector(".course-decision-context")),
    hasActionableTitle: element.textContent.includes("本週執行重點") || element.textContent.includes("這週怎麼跑，先看這裡"),
    hasVisibleGuidance: [...element.querySelectorAll('.coach-insight-description, .course-decision-context p')].some(node => node.textContent.trim().length > 0 && getComputedStyle(node).display !== 'none'),
    coachBriefOpen: !element.querySelector(".coach-insight-details") || element.querySelector(".coach-insight-details")?.open === true,
    afterCourseTable: Boolean(element.closest('details')?.previousElementSibling?.matches('.week-calendar')),
  }));
  if ((courseDecision.hasFocus && (courseDecision.hasDuplicateFocus || !courseDecision.hasActionableTitle || !courseDecision.hasVisibleGuidance || !courseDecision.coachBriefOpen)) || !courseDecision.afterCourseTable) {
    throw new Error(`${viewportName}/trainer-course-decision: visible coaching brief is incomplete ${JSON.stringify(courseDecision)}`);
  }
  const completedCurrentWeekReview = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    try {
      const today = todayStr();
      const monday = mondayOfWeek(new Date(`${today}T00:00:00`));
      appData.profile = { ...appData.profile, generatedAt: monday.toISOString().slice(0, 10) };
      const completedDay = { dateStr: today, type: 'easy', km: 5, task: '輕鬆跑 5 km', hrTarget: 'HR≤150', status: 'done' };
      const currentWeekPlan = { weekNum: 1, phaseLabel: '基礎強化', targetKm: 5, days: [completedDay] };
      appData.plan = [currentWeekPlan];
      appData.log = [{ date: today, source: 'garmin', plannedKm: 5, actualKm: 5.2 }];
      currentWeek = 1;
      const historical = isHistoricalCourseWeek(currentWeekPlan);
      const rendered = renderWeekSection(appData.plan);
      completedDay.status = 'planned';
      appData.log = [];
      const incompleteIsLive = !isHistoricalCourseWeek(currentWeekPlan);
      return {
        historical,
        incompleteIsLive,
        hasReview: rendered.includes('第 1 週課程回顧') && rendered.includes('HISTORICAL REVIEW'),
        notInProgress: !rendered.includes('進行中')
      };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
    }
  });
  if (!completedCurrentWeekReview.historical || !completedCurrentWeekReview.incompleteIsLive || !completedCurrentWeekReview.hasReview || !completedCurrentWeekReview.notInProgress) {
    throw new Error(`${viewportName}/trainer-completed-current-week-review: a completed current week must switch to frozen course review without masking an incomplete week ${JSON.stringify(completedCurrentWeekReview)}`);
  }
  const formalWeekVolumeSingleSource = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousReview = cloneTrainingValue(coachReviewData);
    try {
      const today = todayStr();
      const formalWeek = {
        weekNum: 9,
        targetKm: 30,
        days: [6, 6, 6, 12].map((km, index) => ({ dateStr: today, dow: index + 1, type: index === 3 ? 'long' : 'easy', km, status: 'planned' }))
      };
      appData.profile = { ...appData.profile, goal: appData.profile?.goal || 'half' };
      coachReviewData = { periodization: [{ phase: '降載', start: today, weeks: 1, km: '28', focus: '長跑 12 km' }] };
      const formalTarget = effectiveWeekVolumeTarget(formalWeek);
      const summary = getPhaseRuleText(formalWeek, appData.profile, 22);
      return { formalTarget: formalTarget.numericKm, summary };
    } finally {
      appData = previousData;
      coachReviewData = previousReview;
    }
  });
  if (formalWeekVolumeSingleSource.formalTarget !== 30 || !formalWeekVolumeSingleSource.summary.includes('週跑量 30 km') || formalWeekVolumeSingleSource.summary.includes('週跑量 28 km')) {
    throw new Error(`${viewportName}/trainer-formal-week-volume-single-source: coach summary diverged from the formal week target ${JSON.stringify(formalWeekVolumeSingleSource)}`);
  }
  const weekBriefAfterNavigation = await page.evaluate(() => {
    const previousData = structuredClone(appData);
    const previousReview = structuredClone(coachReviewData);
    const previousWeek = currentWeek;
    try {
      const secondWeek = structuredClone(appData.plan[0]);
      secondWeek.weekNum = 2;
      secondWeek.phaseLabel = '基礎強化';
      secondWeek.days = secondWeek.days.map((day) => ({ ...day, dateStr: day.dateStr.replace('07-', '08-') }));
      appData.plan = [appData.plan[0], secondWeek];
      coachReviewData = null;
      currentWeek = 1;
      renderPlanView();
      showView('plan');
      switchPlanTab('week');
      navWeek(1);
      const panel = document.querySelector('.course-decision-panel');
      return Boolean(panel?.querySelector('.course-decision-context')) && panel.textContent.includes('本週執行重點');
    } finally {
      appData = previousData;
      coachReviewData = previousReview;
      currentWeek = previousWeek;
      renderPlanView();
      showView('plan');
      switchPlanTab('week');
    }
  });
  if (!weekBriefAfterNavigation) {
    throw new Error(`${viewportName}/trainer-week-brief-navigation: week guidance disappeared after navigation`);
  }
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => {
    const toolbar = document.querySelector(".plan-toolbar");
    const headerBottom = document.querySelector(".site-header")?.getBoundingClientRect().bottom || 0;
    const targetTop = (toolbar?.getBoundingClientRect().top || 0) + window.scrollY - headerBottom - 24;
    window.scrollTo(0, Math.max(0, targetTop));
    window.dispatchEvent(new Event("scroll"));
  });
  const stickyToolbar = await page.locator(".plan-toolbar").evaluate((element) => {
    const header = document.querySelector(".site-header");
    const toolbarRect = element.getBoundingClientRect();
    const headerRect = header?.getBoundingClientRect();
    return {
      position: getComputedStyle(element).position,
      toolbarTop: toolbarRect.top,
      headerBottom: headerRect?.bottom || 0,
      isVisible: toolbarRect.bottom > 0 && toolbarRect.top < window.innerHeight,
    };
  });
  const toolbarClearsHeader = stickyToolbar.toolbarTop >= stickyToolbar.headerBottom + 6;
  const toolbarNeedsPin = stickyToolbar.toolbarTop <= stickyToolbar.headerBottom + 12;
  if (stickyToolbar.isVisible && (!toolbarClearsHeader || (toolbarNeedsPin && stickyToolbar.position !== "fixed"))) {
    throw new Error(`${viewportName}/trainer-toolbar: sticky workspace navigation is obscured or unavailable ${JSON.stringify(stickyToolbar)}`);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  const weekDecisionOwnership = await page.locator("#plan-tab-week").evaluate((element) => ({
    hasLegacyCoachLetter: element.textContent.includes("本週教練信"),
    hasLegacyGuidance: element.textContent.includes("教練指引"),
    decisionPanels: element.querySelectorAll(".course-decision-panel").length,
  }));
  if (weekDecisionOwnership.hasLegacyCoachLetter || weekDecisionOwnership.hasLegacyGuidance || weekDecisionOwnership.decisionPanels !== 1) {
    throw new Error(`${viewportName}/trainer-course-decision: weekly decision ownership is duplicated ${JSON.stringify(weekDecisionOwnership)}`);
  }
  await assertNoHorizontalOverflow(page, `${viewportName}/trainer-course-decision`);
  await page.screenshot({
    path: resolve(screenshotDir, `${viewportName}-trainer-decision-summary.png`),
    fullPage: true,
  });
  await page.evaluate(() => {
    switchPlanTab("coach");
    const host = document.getElementById("coach-review-content");
    if (host) host.innerHTML = renderCoachReviewPanel();
  });
  const coachWorkspaceReady = await page.locator("#coach-review-content").evaluate((element) => ({
    hasWorkspace: Boolean(element.querySelector(".coach-decision-workspace")),
    text: element.textContent.trim().slice(0, 240),
  }));
  if (!coachWorkspaceReady.hasWorkspace) {
    throw new Error(`${viewportName}/trainer-coach-decision: shared workspace was not rendered ${JSON.stringify(coachWorkspaceReady)}`);
  }
  const coachDecisionOwnership = await page.locator("#plan-tab-coach").evaluate((element) => ({
    hasSharedDecision: Boolean(element.querySelector(".coach-decision-workspace")),
    hasEvidence: Boolean(element.querySelector(".coach-evidence")),
    hasLegacyMenu: element.textContent.includes("下週教練菜單") || Boolean(element.querySelector(".coach-menu-card")),
    hasWeekLink: element.textContent.includes("查看本週正式課表"),
  }));
  if (!coachDecisionOwnership.hasSharedDecision || !coachDecisionOwnership.hasEvidence || coachDecisionOwnership.hasLegacyMenu || !coachDecisionOwnership.hasWeekLink) {
    throw new Error(`${viewportName}/trainer-coach-decision: coach ownership is incomplete ${JSON.stringify(coachDecisionOwnership)}`);
  }
  const coachEvidenceIntegration = await page.evaluate(() => {
    const host = document.getElementById("coach-review-content");
    const read = () => ({
      active: host?.querySelector(".coach-evidence-tab[aria-selected='true']")?.dataset.coachEvidenceSection || "",
      tabCount: host?.querySelectorAll(".coach-evidence-tab[role='tab']").length || 0,
      panelCount: host?.querySelectorAll(".coach-evidence [role='tabpanel']").length || 0,
      hasDuplicateTimeline: Boolean(host?.querySelector(".coach-evidence .automation-timeline")),
      hasDecision: Boolean(host?.querySelector(".coach-decision-workspace")),
    });
    const initial = read();
    selectCoachEvidenceSection("history");
    const history = read();
    moveCoachEvidenceSection({ key: "End", preventDefault() {} });
    const signals = read();
    selectCoachEvidenceSection("current");
    return { initial, history, signals, restored: read() };
  });
  if (coachEvidenceIntegration.initial.active !== "current" || coachEvidenceIntegration.initial.tabCount !== 3 || coachEvidenceIntegration.initial.panelCount !== 1 || coachEvidenceIntegration.initial.hasDuplicateTimeline || !coachEvidenceIntegration.initial.hasDecision || coachEvidenceIntegration.history.active !== "history" || coachEvidenceIntegration.signals.active !== "signals" || coachEvidenceIntegration.restored.active !== "current") {
    throw new Error(`${viewportName}/trainer-coach-evidence-integration: coach details must be selectable without a duplicate current-week timeline ${JSON.stringify(coachEvidenceIntegration)}`);
  }
  await assertNoHorizontalOverflow(page, `${viewportName}/trainer-coach-decision`);
  await page.screenshot({
    path: resolve(screenshotDir, `${viewportName}-trainer-coach-decision.png`),
    fullPage: true,
  });
  await page.evaluate(() => {
    switchPlanTab("progress");
    switchProgressPanel("analysis");
  });
  await page.waitForSelector(".analysis-layout-a", { timeout: 5000 });
  await assertNoHorizontalOverflow(page, `${viewportName}/trainer-report`);
  const analysisContext = await page.locator("#progress-panel-analysis").evaluate((element) => ({
    hasDuplicatedDecision: element.textContent.includes("自動訓練決策"),
    hasLongestRun: element.textContent.includes("近四週最長跑"),
  }));
  if (analysisContext.hasDuplicatedDecision || !analysisContext.hasLongestRun) {
    throw new Error(`${viewportName}/trainer-report: analysis must keep long-term context without duplicating the week decision ${JSON.stringify(analysisContext)}`);
  }
  const analysisLayout = await page.locator('.analysis-layout-a').evaluate((element) => {
    const table = element.querySelector('.analysis-log-table');
    const numeric = table?.querySelector('tbody td:nth-child(3)');
    return {
      hasTable: Boolean(table),
      hasRows: Boolean(table?.querySelector('tbody tr')),
      scopedHeaders: table?.querySelectorAll('th[scope="col"]').length,
      numericAlign: numeric ? getComputedStyle(numeric).textAlign : '',
      scrollRegion: Boolean(table?.closest('[tabindex="0"][role="region"]')),
      order: element.querySelector('.trend-hero-row').compareDocumentPosition(element.querySelector('.analysis-chart-grid')) & Node.DOCUMENT_POSITION_FOLLOWING,
      detailOrder: element.querySelector('.analysis-chart-grid').compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING,
    };
  });
  if (!analysisLayout.hasTable || !analysisLayout.hasRows || analysisLayout.scopedHeaders !== 5 || analysisLayout.numericAlign !== 'right' || !analysisLayout.scrollRegion || !analysisLayout.order || !analysisLayout.detailOrder) {
    throw new Error(`${viewportName}/trainer-analysis-a: summary, charts and accessible numeric table contract failed ${JSON.stringify(analysisLayout)}`);
  }
  // Element captures otherwise stitch the sticky navigation across the analysis card.
  await page.evaluate(() => document.querySelectorAll('body *').forEach((node) => {
    if (['fixed', 'sticky'].includes(getComputedStyle(node).position)) node.setAttribute('data-analysis-capture-overlay', '');
  }));
  await page.locator('.analysis-layout-a').screenshot({ path: resolve(screenshotDir, `${viewportName}-trainer-analysis-a.png`), style: '[data-analysis-capture-overlay] { visibility:hidden !important; }' });
  await page.evaluate(() => document.querySelectorAll('[data-analysis-capture-overlay]').forEach((node) => node.removeAttribute('data-analysis-capture-overlay')));
  const inputValidation = await page.evaluate(() => {
    const valid = {
      goal: "half",
      targetDate: "2026-10-18",
      targetTime: "2:10",
      dayState: [0, 1, 0, 1, 0, 0, 2],
      weeklyKm: 24,
      easyPace: "7:30",
      maxHr: 180,
    };
    return {
      validErrors: trainingProfileValidationErrors(valid),
      malformedErrors: trainingProfileValidationErrors({ ...valid, targetTime: "2:99", easyPace: "7:88", weeklyKm: 999 }),
    };
  });
  if (inputValidation.validErrors.length || inputValidation.malformedErrors.length < 3) {
    throw new Error(`${viewportName}/trainer-profile-validation: expected valid setup to pass and malformed setup to be blocked ${JSON.stringify(inputValidation)}`);
  }
  const frozenW8Repair = await page.evaluate(() => {
    const source = {
      profile: { planVersion: 11 },
      plan: [{ weekNum: 8, targetKm: 29, days: [
        { dateStr: "2026-08-24", type: "easy", km: 5, task: "被覆寫", status: "done" },
        { dateStr: "2026-08-25", type: "easy", km: 5, task: "被覆寫", status: "done" },
        { dateStr: "2026-08-27", type: "easy", km: 5, task: "被覆寫", status: "done" },
        { dateStr: "2026-08-29", type: "long", km: 14, task: "長跑 14 km（終時收快）", hrTarget: "HR≤150（持續超 155 走 1 分）", steps: [{ title: "主課", dose: "14 km", detail: "舊版" }], status: "done", coachPlan: { source: "historical-formal-repair", frozen: true, repairedAt: FROZEN_W8_REPAIR_ID } }
      ] }],
      log: [{ date: "2026-08-24", source: "garmin", plannedKm: 5, actualKm: 7.45 }, { date: "2026-08-25", source: "garmin", plannedKm: 5, actualKm: 8.91 }, { date: "2026-08-27", source: "garmin", plannedKm: 5, actualKm: 6.51 }, { date: "2026-08-29", source: "garmin", plannedKm: 14, actualKm: 14.13 }],
      historicalCourseRepairs: [FROZEN_W8_REPAIR_ID],
    };
    const repaired = normalizeData(source);
    const monday = repaired.plan[0].days[0];
    const tempo = repaired.plan[0].days[1];
    const long = repaired.plan[0].days[3];
    return { targetKm: repaired.plan[0].targetKm, mondayKm: monday.km, mondayTitle: monday.task, tempoKm: tempo.km, tempoTitle: tempo.task, thursdayKm: repaired.plan[0].days[2].km, plannedKm: long.km, title: long.task, target: long.hrTarget, status: long.status, logPlannedKm: repaired.log[3].plannedKm, repairCount: repaired.historicalCourseRepairs?.length || 0 };
  });
  if (frozenW8Repair.targetKm !== 35.5 || frozenW8Repair.mondayKm !== 7 || frozenW8Repair.mondayTitle !== "輕鬆跑 7 km" || frozenW8Repair.tempoKm !== 8 || !frozenW8Repair.tempoTitle.includes("20 分連續節奏檢測") || frozenW8Repair.thursdayKm !== 7 || frozenW8Repair.plannedKm !== 13.5 || frozenW8Repair.title.includes("終時收快") || frozenW8Repair.target !== "HR 130–155（155 是上限；持續超過才走 1 分）" || frozenW8Repair.status !== "done" || frozenW8Repair.logPlannedKm !== 13.5 || !frozenW8Repair.repairCount) {
    throw new Error(`${viewportName}/trainer-frozen-w8-repair: formal W8 course must be restored without changing Garmin completion ${JSON.stringify(frozenW8Repair)}`);
  }
  const frozenCourseWriteBarrier = await page.evaluate(() => {
    const previousStored = localStorage.getItem(STORAGE_KEY);
    const previousFixtureMode = window.__RUNNER_UI_FIXTURE__;
    try {
      window.__RUNNER_UI_FIXTURE__ = false;
      const baseline = normalizeData({
        profile: { planVersion: PLAN_SCHEMA_VERSION },
        plan: [{ weekNum: 1, targetKm: 18, days: [{ dateStr: "2026-08-28", type: "easy", km: 5, task: "輕鬆跑 5 km", hrTarget: "HR≤150", status: "upcoming" }] }],
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(baseline));
      // 模擬另一個新分頁完成 Garmin 同步；舊分頁尚持有完成前的 appData。
      const newerWriter = cloneTrainingValue(baseline);
      newerWriter.log = [{ date: "2026-08-28", source: "garmin", plannedKm: 5, actualKm: 6.1 }];
      saveData(newerWriter);
      const staleWriter = cloneTrainingValue(baseline);
      staleWriter.plan[0].targetKm = 99;
      staleWriter.plan[0].days[0].km = 99;
      staleWriter.plan[0].days[0].task = "被背景流程覆寫";
      staleWriter.plan[0].days[0].hrTarget = "HR≤99";
      saveData(staleWriter);
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      const day = saved.plan[0].days[0];
      return { targetKm: saved.plan[0].targetKm, km: day.km, task: day.task, hrTarget: day.hrTarget, status: day.status, actualKm: saved.log[0].actualKm };
    } finally {
      window.__RUNNER_UI_FIXTURE__ = previousFixtureMode;
      if (previousStored === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, previousStored);
    }
  });
  if (frozenCourseWriteBarrier.targetKm !== 18 || frozenCourseWriteBarrier.km !== 5 || frozenCourseWriteBarrier.task !== "輕鬆跑 5 km" || frozenCourseWriteBarrier.hrTarget !== "HR≤150" || frozenCourseWriteBarrier.status !== "done" || frozenCourseWriteBarrier.actualKm !== 6.1) {
    throw new Error(`${viewportName}/trainer-frozen-course-write-barrier: stale background data rewrote a completed historical course ${JSON.stringify(frozenCourseWriteBarrier)}`);
  }
  const longRunHeartRateGuard = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousStored = localStorage.getItem(STORAGE_KEY);
    try {
      const dateStr = addDaysToDateStr(todayStr(), 7);
      const legacy = buildDayCard(6, dateStr, "long", 12, appData.profile, false, false, false, todayStr(), 2, "降載", "long", "長跑");
      const completedToday = buildDayCard(6, todayStr(), "long", 13.5, appData.profile, false, false, false, todayStr(), 1, "基礎強化", "long", "長跑");
      const zones = hrZones(appData.profile);
      legacy.hrTarget = `HR ≤${zones.easyMax}（${easyZoneLabel()}）`;
      legacy.workoutStructure = buildGarminWorkoutStructure(legacy.type, legacy.steps, legacy.km, [legacy.pace, legacy.hrTarget].filter(Boolean).join(" · "));
      completedToday.task = "長跑 13.5 km（高溫跑走）";
      completedToday.hrTarget = "HR 130–155（155 是上限；持續超過才走 1 分）";
      completedToday.status = "done";
      completedToday.coachPlan = { source: "historical-formal-repair", frozen: true, repairedAt: FROZEN_W8_REPAIR_ID };
      const completedSnapshot = cloneTrainingValue(completedToday);
      appData.plan = [{ weekNum: 1, targetKm: 33.5, days: [completedToday] }, { weekNum: 2, days: [legacy] }];
      // 此測試專注「一般當日課表」的對齊鎖；W8 專屬資料修復已由上一個測試覆蓋。
      appData.historicalCourseRepairs = [FROZEN_W8_REPAIR_ID];
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ profile: appData.profile, plan: [], frozenCourseArchive: { version: 1, days: {} }, historicalCourseRepairs: [FROZEN_W8_REPAIR_ID] }));
      const aligned = alignLongRunHeartRateTargets();
      return {
        aligned,
        expectedTarget: longRunHrTarget(appData.profile),
        target: appData.plan[1].days[0].hrTarget,
        mainTarget: workoutStructureForDay(appData.plan[1].days[0]).find((step) => step.kind === "main")?.target,
        completedCoursePreserved: appData.plan[0].days[0].km === completedSnapshot.km && appData.plan[0].days[0].task === completedSnapshot.task && appData.plan[0].days[0].hrTarget === completedSnapshot.hrTarget && appData.plan[0].days[0].status === completedSnapshot.status,
      };
    } finally {
      appData = previousData;
      if (previousStored === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, previousStored);
    }
  });
  if (!longRunHeartRateGuard.aligned || longRunHeartRateGuard.target !== longRunHeartRateGuard.expectedTarget || !String(longRunHeartRateGuard.mainTarget || "").includes(longRunHeartRateGuard.target) || !longRunHeartRateGuard.completedCoursePreserved) {
    throw new Error(`${viewportName}/trainer-long-run-heart-rate-guard: future long-run target must retain the 155 walk guard without rewriting today's completed course ${JSON.stringify(longRunHeartRateGuard)}`);
  }
  const earlyPlanning = await page.evaluate(() => {
    currentWeek = 1;
    const week = appData.plan[0];
    const planned = (week?.days || []).filter((day) => day.type !== "rest" && !day.isMakeup);
    const previous = {
      log: appData.log,
      dayStatuses: appData.dayStatuses,
      runs: coachReviewData.analyticsRuns,
      statuses: planned.map((day) => day.status),
    };
    try {
      appData.log = [];
      appData.dayStatuses = {};
      planned.forEach((day) => { day.status = "planned"; });
      coachReviewData.analyticsRuns = planned.map((day, index) => ({
        activityId: `early-plan-${index}`,
        date: day.dateStr,
        km: day.km,
        pace: "6:00",
      }));
      const eligibility = earlyCoachPlanningEligibility();
      return { eligible: eligibility.eligible, planned: eligibility.plannedSessions?.length || 0 };
    } finally {
      appData.log = previous.log;
      appData.dayStatuses = previous.dayStatuses;
      coachReviewData.analyticsRuns = previous.runs;
      planned.forEach((day, index) => { day.status = previous.statuses[index]; });
    }
  });
  if (!earlyPlanning.eligible || earlyPlanning.planned < 2) {
    throw new Error(`${viewportName}/trainer-early-planning: matched Garmin sessions did not unlock early planning ${JSON.stringify(earlyPlanning)}`);
  }
  const earlyPlanningSubmission = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    const previousReview = cloneTrainingValue(coachReviewData);
    const originalJumpToPhaseWeek = window.jumpToPhaseWeek;
    const originalSwitchPlanTab = window.switchPlanTab;
    const originalShowCheckinOutcome = window.showCheckinOutcome;
    try {
      currentWeek = 1;
      const week = appData.plan[0];
      const planned = (week?.days || []).filter((day) => day.type !== "rest" && !day.isMakeup);
      appData.log = [];
      appData.dayStatuses = {};
      planned.forEach((day) => { day.status = "planned"; });
      appData.checkins = [];
      const nextWeek = appData.plan[1];
      const originalTargetKm = nextWeek.targetKm;
      window.jumpToPhaseWeek = () => {};
      window.switchPlanTab = () => {};
      window.showCheckinOutcome = () => {};
      coachReviewData.analyticsRuns = planned.map((day, index) => ({ activityId: `early-submit-${index}`, date: day.dateStr, km: day.km, pace: "6:00", elevationGainM: 120 }));
      coachReviewData.autopilot = { status: "ready", decision: "deload", label: "自動降量", volumeFactor: 0.85, qualityMode: "reduce" };
      openEarlyCoachPlanning();
      CHECKIN_QUESTIONS.slice(1).forEach((_, index) => { document.getElementById(`early-check-${index + 1}`).checked = true; });
      document.getElementById("early-note").value = "本次長跑有加入上坡跑，所以比較辛苦，有氧耐力還不夠需要多練，跑到後面都沒力了";
      submitEarlyCoachPlanning();
      const checkin = appData.checkins.find((item) => item.weekNum === currentWeek);
      if (checkin) checkin.provisional = false;
      openEarlyCoachPlanning();
      CHECKIN_QUESTIONS.slice(1).forEach((_, index) => { document.getElementById(`early-check-${index + 1}`).checked = true; });
      submitEarlyCoachPlanning();
      const hasQuality = nextWeek.days.some((day) => ["tempo", "interval"].includes(day.type));
      const coachTargetKm = Number((String(coachReviewData.nextWeek.targetKm).match(/\d+(?:\.\d+)?/) || [])[0]);
      const automaticTerrainSignal = classifyEarlyFeedback("長跑後段掉速、感覺沒力", { elevationGainM: 120, elevationPerKm: 9.4 });
      return { recorded: Boolean(checkin), earlyTrigger: checkin?.earlyTrigger === true, fatigueDefaultsToThree: checkin?.fatigue === 3, hasSchedulingDecision: typeof checkin?.adjustment === "string" && checkin.adjustment.includes("85%"), feedbackRecorded: checkin?.note === "本次長跑有加入上坡跑，所以比較辛苦，有氧耐力還不夠需要多練，跑到後面都沒力了", feedbackTerrainMeasured: checkin?.feedbackTerrainEvidence?.elevationGainM === 120, automaticTerrainDetected: automaticTerrainSignal.some((signal) => signal.includes("Garmin +120 m")), feedbackResponded: typeof checkin?.coachFeedbackResponse === "string" && checkin.coachFeedbackResponse.includes("Garmin +120 m") && checkin.coachFeedbackResponse.includes("長跑後段失力") && checkin.coachFeedbackResponse.includes("平坦路線"), nextWeekExists: Boolean(appData.plan[currentWeek]), coachScheduleApplied: checkin?.coachScheduleApplied === true, nextWeekAdjustmentApplied: checkin?.nextWeekAdjustmentApplied === true, qualityReduced: !hasQuality || nextWeek.days.some((day) => day.coachPlan?.qualityMode === "reduce"), repeatSubmissionTitle: document.getElementById("modal-title")?.textContent?.trim() };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      coachReviewData = previousReview;
      window.jumpToPhaseWeek = originalJumpToPhaseWeek;
      window.switchPlanTab = originalSwitchPlanTab;
      window.showCheckinOutcome = originalShowCheckinOutcome;
      saveData(appData);
      closeModal();
    }
  });
  if (!earlyPlanningSubmission.recorded || !earlyPlanningSubmission.earlyTrigger || !earlyPlanningSubmission.fatigueDefaultsToThree || !earlyPlanningSubmission.hasSchedulingDecision || !earlyPlanningSubmission.feedbackRecorded || !earlyPlanningSubmission.feedbackTerrainMeasured || !earlyPlanningSubmission.automaticTerrainDetected || !earlyPlanningSubmission.feedbackResponded || !earlyPlanningSubmission.nextWeekExists || earlyPlanningSubmission.nextWeekAdjustmentApplied || !earlyPlanningSubmission.qualityReduced || earlyPlanningSubmission.repeatSubmissionTitle !== "下週已安排") {
    throw new Error(`${viewportName}/trainer-early-planning-submit: completed Garmin sessions did not complete the next-week scheduling flow ${JSON.stringify(earlyPlanningSubmission)}`);
  }
  const intervalCompletionTarget = await page.evaluate(() => plannedMainTargetKm({
    steps: [{ title: "主課", dose: "4×400m", detail: "組間 200m 慢跑恢復" }],
    km: 6.4,
    type: "interval"
  }));
  if (intervalCompletionTarget !== 1.6) {
    throw new Error(`${viewportName}/trainer-interval-completion: Garmin completion must use interval fast-work distance, received ${intervalCompletionTarget}`);
  }
  const intervalCompletionCredit = await page.evaluate(() => {
    const day = { type: "interval", km: 6.4, steps: [{ title: "主課", dose: "4×400m", detail: "組間 200m 慢跑恢復" }] };
    return {
      targetKm: plannedCompletionTargetKm(day),
      partial: activityCompletesDay(day, { source: "garmin", actualKm: 6.4, qualityEligible: true, qualityKm: 0.8 }),
      complete: activityCompletesDay(day, { source: "garmin", actualKm: 6.4, qualityEligible: true, qualityKm: 1.0 })
    };
  });
  if (intervalCompletionCredit.targetKm !== 1.6 || intervalCompletionCredit.partial || !intervalCompletionCredit.complete) {
    throw new Error(`${viewportName}/trainer-interval-credit: weekly completion must use the same quality-work target ${JSON.stringify(intervalCompletionCredit)}`);
  }
  const recoveredStepLabelCredit = await page.evaluate(() => {
    const day = {
      type: 'tempo',
      km: 8,
      steps: [
        { kind: 'interval', end: { type: 'time', value: 300 } },
        { kind: 'interval', end: { type: 'time', value: 600 } },
        { kind: 'interval', end: { type: 'time', value: 300 } },
        { kind: 'recovery', end: { type: 'distance', value: 5000 } }
      ]
    };
    const activity = {
      source: 'garmin', actualKm: 8.91, qualityEligible: true, qualityKm: 3.06,
      laps: [
        { intensity: 'ACTIVE', duration_min: 5 }, { intensity: 'ACTIVE', duration_min: 6.47 },
        { intensity: 'ACTIVE', duration_min: 3.53 }, { intensity: 'ACTIVE', duration_min: 5 },
        { intensity: 'COOLDOWN', duration_min: 23.73 }
      ]
    };
    const incomplete = { ...activity, actualKm: 4.5, laps: activity.laps.slice(0, 2) };
    const legacyCardDay = {
      type: 'tempo', km: 8, coachPlan: true,
      steps: [{ title: '主課', dose: '3.1 km', detail: '舊版卡片只保留摘要。' }],
      workoutStructure: day.steps
    };
    return {
      repaired: hasRecoveredGarminStepLabels(day, activity),
      repairedLegacyCard: hasRecoveredGarminStepLabels(legacyCardDay, activity),
      completed: activityCompletesDay(day, activity),
      creditedKm: activityCompletionKm(day, activity),
      incompleteStillRejected: !hasRecoveredGarminStepLabels(day, incomplete) && !activityCompletesDay(day, incomplete)
    };
  });
  if (!recoveredStepLabelCredit.repaired || !recoveredStepLabelCredit.repairedLegacyCard || !recoveredStepLabelCredit.completed || recoveredStepLabelCredit.creditedKm !== 8 || !recoveredStepLabelCredit.incompleteStillRejected) {
    throw new Error(`${viewportName}/trainer-step-label-recovery: Garmin step-label correction must require completed timed quality and normal volume ${JSON.stringify(recoveredStepLabelCredit)}`);
  }
  const intervalWeeklyGate = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    const previousReview = cloneTrainingValue(coachReviewData);
    const day = { dateStr: "2026-07-20", dow: 1, type: "interval", km: 6.4, status: "planned", steps: [{ title: "主課", dose: "4×400m", detail: "組間 200m 慢跑恢復" }] };
    try {
      currentWeek = 1;
      appData.plan = [{ weekNum: 1, days: [day] }];
      appData.log = [];
      coachReviewData = { analyticsRuns: [{ activityId: "partial-interval", date: day.dateStr, km: 6.4, pace: "5:30", qualityEligible: true, qualityKm: 0.8 }] };
      const partial = weeklyCheckinTiming();
      coachReviewData.analyticsRuns[0].qualityKm = 1.0;
      const complete = weeklyCheckinTiming();
      return { partialReady: partial.ready, partialCompleted: partial.completed, completeReady: complete.ready, completeCompleted: complete.completed };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      coachReviewData = previousReview;
      saveData(appData);
    }
  });
  if (intervalWeeklyGate.partialReady || intervalWeeklyGate.partialCompleted !== 0 || !intervalWeeklyGate.completeReady || intervalWeeklyGate.completeCompleted !== 1) {
    throw new Error(`${viewportName}/trainer-interval-weekly-gate: weekly review did not enforce quality-work completion ${JSON.stringify(intervalWeeklyGate)}`);
  }
  const coachingPrinciples = await page.evaluate(() => {
    const profile = {
      generatedAt: "2026-07-06",
      targetDate: "2026-12-06",
      targetTime: "02:00:00",
      racePaceSec: 340,
      easyPaceSec: 500,
      weeklyKm: 28,
      maxLongRunMins: 150,
      goal: "half",
      fitnessLevel: "intermediate",
      dayState: [0, 1, 1, 0, 1, 0, 2],
      injuries: ["none"]
    };
    const plan = buildPlan(profile);
    const runningDows = [1, 2, 4, 6];
    const summaries = plan.map((week) => {
      const running = week.days.filter((day) => day.type !== "rest");
      const quality = running.filter((day) => ["tempo", "interval"].includes(day.type));
      const long = running.filter((day) => day.type === "long");
      return {
        weekNum: week.weekNum,
        isDeload: Boolean(week.isDeload),
        dows: running.map((day) => day.dow).sort((a, b) => a - b),
        longDows: long.map((day) => day.dow),
        qualityDows: quality.map((day) => day.dow),
        plannedKm: weekPlannedKm(week),
        courses: running.map((day) => [day.dow, day.type, day.km])
      };
    });
    return {
      weeks: summaries.length,
      fixedDays: summaries.every((week) => JSON.stringify(week.dows) === JSON.stringify(runningDows)),
      saturdayLong: summaries.every((week) => JSON.stringify(week.longDows) === JSON.stringify([6])),
      deloadNoQuality: summaries.filter((week) => week.isDeload).every((week) => week.qualityDows.length === 0),
      oneQualityMax: summaries.every((week) => week.qualityDows.length <= 1),
      qualitySpacing: summaries.every((week) => week.qualityDows.every((dow) => Math.abs(dow - 6) >= 2)),
      deloadVolume: summaries.filter((week) => week.isDeload).every((week) => {
        const prior = summaries[week.weekNum - 2];
        return !prior || week.plannedKm < prior.plannedKm;
      }),
      summaries
    };
  });
  if (coachingPrinciples.weeks < 8 || !coachingPrinciples.fixedDays || !coachingPrinciples.saturdayLong || !coachingPrinciples.deloadNoQuality || !coachingPrinciples.oneQualityMax || !coachingPrinciples.qualitySpacing || !coachingPrinciples.deloadVolume) {
    throw new Error(`${viewportName}/trainer-coaching-principles: cycle violated fixed-day, load, or spacing rules ${JSON.stringify(coachingPrinciples)}`);
  }
  const directCoachSchedule = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    const previousReview = cloneTrainingValue(coachReviewData);
    try {
      // Anchored to the real clock instead of a fixed calendar literal: canMutatePlanDay's
      // day-level "past schedule cannot be rewritten" guard uses the actual wall-clock today,
      // so a hardcoded past anchor eventually drifts behind it and silently blocks every
      // coach-periodization rewrite this test depends on.
      const anchor = new Date(`${todayStr()}T00:00:00`);
      const week1Monday = new Date(anchor);
      week1Monday.setDate(anchor.getDate() - ((anchor.getDay() + 6) % 7));
      const mondayOfWeek = (n) => {
        const d = new Date(week1Monday);
        d.setDate(week1Monday.getDate() + (n - 1) * 7);
        return localDateStr(d);
      };
      const profile = { ...appData.profile, generatedAt: todayStr(), dayState: [0, 1, 1, 0, 1, 0, 2], injuries: ["none"] };
      const trainDows = [1, 2, 4, 6];
      appData.profile = profile;
      appData.plan = [1, 2, 3, 4, 5].map((weekNum) => ({
        weekNum,
        phase: "build",
        phaseLabel: "建立期",
        targetKm: 30,
        days: buildWeekDays(profile, trainDows, 6, [1, 2, 4], 30, false, false, false, weekNum, anchor, "build")
      }));
      currentWeek = 3;
      coachReviewData = {
        zones: { maxHr: 187, recoveryLabel: "Garmin Z1", easyLabel: "Garmin Z2", easyMax: 150, steady: "150–157", tempo: "159–166", interval: "168–178" },
        schedule: { trainingDows: [1, 2, 4, 6], longDow: 6 },
        periodization: [
          { phase: "降載", start: mondayOfWeek(4), weeks: 1, km: "26–28", focus: "長跑 10–11 km @E，無硬課；確認左腳、疲勞歸零。" },
          { phase: "基礎建量", start: mondayOfWeek(5), weeks: 1, km: "30–32", focus: "長跑 12 km @E；恢復穩定後保留一堂品質課。" }
        ]
      };
      appData.checkins = [{ weekNum: 3, earlyTrigger: true, coachScheduleApplied: true, earlyDecision: { factor: 0.85 }, result: "維持", note: "腳感偏緊，但沒有疼痛" }];
      const adaptation = runCoachAdaptation("weekly-checkin", { factor: 0.85, removeQuality: false, qualityMode: "reduce", formalPrescriptionPending: true });
      const applied = restorePendingEarlyCoachSchedule();
      const week4 = appData.plan[3];
      const buildApplied = applyCoachPhaseScheduleForWeek(5, { record: false, constraints: { factor: 0.85, removeQuality: false, qualityMode: "reduce" } });
      const week5 = appData.plan[4];
      week4.days.filter((day) => day.focus === "easy").forEach((day) => {
        day.focus = "recovery";
        day.pace = "配速 8:17/km（Garmin Z2 校正）";
        day.hrTarget = "HR ≤140";
        day.steps = day.steps.map((step) => step.title === "主課" ? { ...step, detail: "舊版 Z2 配速恢復跑" } : step);
      });
      const deloadStructureAligned = alignCoachDeloadStructure();
      appData.planChangeHistory.push(
        { date: "2026-07-25", source: "checkin", title: "Garmin 教練建議：下週降量並降階品質課", changes: ["第 4 週：21.8 → 18.7 km"] },
        { date: "2026-07-25", source: "coach", title: "教練下週處方已提前排入正式課表：長跑重建", changes: ["第 4 週：21.8 → 18.9 km"] },
        { date: "2026-07-25", source: "coach", title: "第 3 週完成後，教練處方已排入第 4 週", changes: ["第 4 週：21.8 → 27.2 km"] }
      );
      const historyReconciled = restorePendingEarlyCoachSchedule();
      const coachWorkspace = renderCoachDecisionWorkspace(appData.plan);
      const coachBrief = renderCoachAdviceNote("本週維持穩定執行。下週依正式處方安排。", { earlyFeedback: earlyFeedbackForCoachBrief(3) });
      return {
        applied,
        noIntermediateAdjustment: !adaptation.nextWeekAdjustment,
        historyReconciled,
        targetKm: week4.targetKm,
        plannedKm: weekPlannedKm(week4),
        week4Start: week4.days[0]?.dateStr,
        week4StartExpected: mondayOfWeek(4),
        deloadStructureAligned,
        courses: week4.days.filter((day) => day.type !== "rest").map((day) => ({ dow: day.dow, focus: day.focus, task: day.task, km: day.km, pace: day.pace, hrTarget: day.hrTarget, mainDetail: day.steps.find((step) => step.title === "主課")?.detail, source: day.coachPlan?.source, version: day.coachPlan?.version })).sort((left, right) => left.dow - right.dow),
        note: week4.planningNote,
        buildApplied,
        buildTargetKm: week5.targetKm,
        buildCourses: week5.days.filter((day) => day.type !== "rest").map((day) => ({ type: day.type, focus: day.focus, km: day.km, task: day.task, qualityMode: day.coachPlan?.qualityMode, source: day.coachPlan?.source })),
        coachWorkspace,
        coachBrief,
        history: appData.planChangeHistory,
        timeline: renderPlanChangeTimeline()
      };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      coachReviewData = previousReview;
      saveData(appData);
    }
  });
  const deloadEasyCourses = directCoachSchedule.courses.filter((day) => day.focus === "easy");
  if (!directCoachSchedule.applied || !directCoachSchedule.noIntermediateAdjustment || !directCoachSchedule.deloadStructureAligned || directCoachSchedule.week4Start !== directCoachSchedule.week4StartExpected || directCoachSchedule.targetKm !== 26 || directCoachSchedule.plannedKm !== 25.9 || JSON.stringify(directCoachSchedule.courses.map((day) => [day.dow, day.km])) !== JSON.stringify([[1, 5.3], [2, 5.3], [4, 5.3], [6, 10]]) || !directCoachSchedule.courses.every((day) => day.source === "coach-periodization") || directCoachSchedule.courses.some((day) => day.task.includes("教練")) || deloadEasyCourses.length !== 3 || !deloadEasyCourses.every((day) => day.pace.startsWith("配速 ") && day.hrTarget === "HR ≤150（Garmin Z2）" && !day.mainDetail?.includes("恢復跑")) || !directCoachSchedule.note.includes("第 3 週") || !directCoachSchedule.note.includes("第 4 週")) {
    throw new Error(`${viewportName}/trainer-direct-coach-schedule: week 3 completion did not write the aligned coach prescription into week 4 ${JSON.stringify(directCoachSchedule)}`);
  }
  const buildQualityCourses = directCoachSchedule.buildCourses.filter((day) => ["tempo", "interval"].includes(day.type));
  if (!directCoachSchedule.buildApplied || directCoachSchedule.buildTargetKm !== 25.5 || buildQualityCourses.length !== 1 || buildQualityCourses[0].qualityMode !== "reduce" || !buildQualityCourses[0].task.includes("原處方前 2/3") || !directCoachSchedule.buildCourses.every((day) => day.source === "coach-periodization")) {
    throw new Error(`${viewportName}/trainer-coach-build-constraints: a non-deload coach prescription did not keep one reduced quality course under Garmin constraints ${JSON.stringify(directCoachSchedule)}`);
  }
  const normalWeeklySchedule = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    const previousReview = cloneTrainingValue(coachReviewData);
    const originalJump = window.jumpToPhaseWeek;
    const originalTab = window.switchPlanTab;
    const originalOutcome = window.showCheckinOutcome;
    try {
      // Week 3 (currentWeek, being checked in) must finish on or before today so
      // weeklyCheckinTiming() reports calendarReady; week 4 must start on or after
      // today so canMutatePlanDay('coach') allows the periodization rewrite. Since
      // both can't hold from a single contiguous anchor on every possible run date,
      // build the "already run" weeks and the "still to schedule" week from two
      // independently-anchored Monday starts instead of one shared calendar.
      const today = new Date(`${todayStr()}T00:00:00`);
      const upcomingMonday = new Date(today);
      upcomingMonday.setDate(today.getDate() + ((8 - today.getDay()) % 7));
      const todayMonday = new Date(today);
      todayMonday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
      const historyMonday = new Date(todayMonday);
      historyMonday.setDate(todayMonday.getDate() - 21);
      const buildWeekAt = (weekNum, mondayDate) => buildWeekDays(profile, trainDows, 6, [1, 2, 4], 30, false, false, false, 1, mondayDate, "build").map((day) => ({ ...day, weekNum }));
      const mondayOfWeek = (n) => {
        const d = new Date(upcomingMonday);
        d.setDate(upcomingMonday.getDate() + (n - 4) * 7);
        return localDateStr(d);
      };
      const profile = { ...appData.profile, generatedAt: localDateStr(historyMonday), dayState: [0, 1, 1, 0, 1, 0, 2], injuries: ["none"] };
      const trainDows = [1, 2, 4, 6];
      appData.profile = profile;
      appData.plan = [1, 2, 3].map((weekNum) => {
        const monday = new Date(historyMonday);
        monday.setDate(historyMonday.getDate() + (weekNum - 1) * 7);
        return { weekNum, phase: "build", phaseLabel: "建立期", targetKm: 30, days: buildWeekAt(weekNum, monday) };
      });
      appData.plan.push({ weekNum: 4, phase: "build", phaseLabel: "建立期", targetKm: 30, days: buildWeekAt(4, upcomingMonday) });
      currentWeek = 3;
      const completedWeek = appData.plan[2];
      appData.log = completedWeek.days.filter((day) => day.type !== "rest").map((day) => ({ date: day.dateStr, km: day.km }));
      appData.checkins = [];
      coachReviewData = {
        schedule: { trainingDows: [1, 2, 4, 6], longDow: 6 },
        periodization: [{ phase: "降載", start: mondayOfWeek(4), weeks: 1, km: "26–28", focus: "長跑 10–11 km @E，無硬課。" }],
        autopilot: { status: "ready", decision: "deload", label: "自動降量", volumeFactor: 0.85, qualityMode: "reduce" },
        analyticsRuns: completedWeek.days.filter((day) => day.type !== "rest").map((day, index) => ({ activityId: `normal-${index}`, date: day.dateStr, km: day.km, elevationGainM: 120 }))
      };
      window.jumpToPhaseWeek = () => {};
      window.switchPlanTab = () => {};
      window.showCheckinOutcome = () => {};
      completeWeeklyCheckin({ answers: [true, true, true, true, true], fatigue: 1, note: "長跑後段沒力", painConcern: false });
      const checkin = appData.checkins.find((item) => item.weekNum === 3);
      const nextWeek = appData.plan[3];
      const brief = renderCoachAdviceNote("本週完成，進入下週處方。", { earlyFeedback: earlyFeedbackForCoachBrief(3) });
      const result = {
        coachScheduleApplied: checkin?.coachScheduleApplied === true,
        noGenericRewrite: !checkin?.nextWeekAdjustmentApplied,
        sourceAligned: nextWeek.days.filter((day) => day.type !== "rest").every((day) => day.coachPlan?.source === "coach-periodization"),
        terrainRead: checkin?.feedbackTerrainEvidence?.elevationGainM === 120 && checkin?.coachFeedbackResponse?.includes("Garmin +120 m") && brief.includes("跑者回饋重點") && brief.includes("接下來這樣做") && !brief.includes("回饋的實際處置"),
        nextTargetKm: nextWeek.targetKm
      };
      closeModal();
      return result;
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      coachReviewData = previousReview;
      window.jumpToPhaseWeek = originalJump;
      window.switchPlanTab = originalTab;
      window.showCheckinOutcome = originalOutcome;
      saveData(appData);
    }
  });
  if (!normalWeeklySchedule.coachScheduleApplied || !normalWeeklySchedule.noGenericRewrite || !normalWeeklySchedule.sourceAligned || !normalWeeklySchedule.terrainRead || normalWeeklySchedule.nextTargetKm !== 26) {
    throw new Error(`${viewportName}/trainer-normal-weekly-prescription: Sunday and early coaching did not resolve to the same formal schedule ${JSON.stringify(normalWeeklySchedule)}`);
  }
  if (!directCoachSchedule.coachWorkspace.includes("教練處方已套用") || !directCoachSchedule.coachWorkspace.includes("第 3 週完成紀錄") || !directCoachSchedule.coachWorkspace.includes("第 4 週正式課表") || !directCoachSchedule.coachWorkspace.includes("降載") || !directCoachSchedule.coachBrief.includes("跑者回饋重點") || !directCoachSchedule.coachBrief.includes("局部緊繃（未明示疼痛）") || !directCoachSchedule.coachBrief.includes("接下來這樣做") || directCoachSchedule.coachBrief.includes("回饋的實際處置") || directCoachSchedule.coachWorkspace.includes("EARLY COACH SCHEDULE")) {
    throw new Error(`${viewportName}/trainer-direct-coach-workspace: existing coach decision did not present the applied week 4 prescription ${directCoachSchedule.coachWorkspace}`);
  }
  if (!directCoachSchedule.historyReconciled || directCoachSchedule.history.filter((item) => item.changes.some((change) => change.includes("第 4 週"))).length !== 1 || !directCoachSchedule.timeline.includes("教練第 4 週處方已排入正式課表：降載") || /18\.7|18\.9|27\.2/.test(directCoachSchedule.timeline)) {
    throw new Error(`${viewportName}/trainer-direct-coach-history: conflicting intermediate week 4 changes remained visible ${JSON.stringify(directCoachSchedule)}`);
  }
  const incompleteWeekCannotSchedule = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    const previousReview = cloneTrainingValue(coachReviewData);
    const originalModal = window.showModal;
    const originalClose = window.closeModal;
    const originalJump = window.jumpToPhaseWeek;
    const originalTab = window.switchPlanTab;
    const originalOutcome = window.showCheckinOutcome;
    try {
      const anchor = new Date(`${todayStr()}T00:00:00`);
      const profile = { ...appData.profile, generatedAt: todayStr(), dayState: [1, 1, 0, 1, 0, 0, 2], injuries: ["none"] };
      const trainDows = [0, 1, 3, 6];
      appData.profile = profile;
      appData.plan = [1, 2, 3, 4, 5].map((weekNum) => ({ weekNum, phase: "build", phaseLabel: "建立期", targetKm: 30, days: buildWeekDays(profile, trainDows, 6, [0, 1, 3], 30, false, false, false, weekNum, anchor, "build") }));
      appData.checkins = [];
      appData.log = [];
      currentWeek = 4;
      const week5PhaseStart = new Date(anchor);
      week5PhaseStart.setDate(anchor.getDate() + 35);
      coachReviewData = { periodization: [{ phase: "基礎強化", start: localDateStr(week5PhaseStart), weeks: 4, km: "32→38", focus: "長跑 14–16 km。" }] };
      window.showModal = () => {};
      window.closeModal = () => {};
      window.jumpToPhaseWeek = () => {};
      window.switchPlanTab = () => {};
      window.showCheckinOutcome = () => {};
      const beforeWeek5 = cloneTrainingValue(appData.plan[4]);
      completeWeeklyCheckin({ answers: [true, true, true, true, true], fatigue: 1, note: "", painConcern: false, earlyTrigger: true, plannedSessionCount: 4 });
      return { unchanged: JSON.stringify(beforeWeek5) === JSON.stringify(appData.plan[4]), checkinWritten: appData.checkins.some((item) => item.weekNum === 4) };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      coachReviewData = previousReview;
      window.showModal = originalModal;
      window.closeModal = originalClose;
      window.jumpToPhaseWeek = originalJump;
      window.switchPlanTab = originalTab;
      window.showCheckinOutcome = originalOutcome;
      saveData(appData);
    }
  });
  if (!incompleteWeekCannotSchedule.unchanged || incompleteWeekCannotSchedule.checkinWritten) {
    throw new Error(`${viewportName}/trainer-incomplete-week-gate: an incomplete week was allowed to write week 5 ${JSON.stringify(incompleteWeekCannotSchedule)}`);
  }
  const deloadAssessmentHint = await page.evaluate(() => {
    const previousWeek = currentWeek;
    try {
      currentWeek = 4;
      return getAssessmentCycleHint(appData.plan);
    } finally {
      currentWeek = previousWeek;
    }
  });
  if (deloadAssessmentHint) {
    throw new Error(`${viewportName}/trainer-deload-assessment-hint: a deload week advertised an unscheduled assessment ${deloadAssessmentHint}`);
  }
  const recoveredEarlyPlanning = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    try {
      currentWeek = 1;
      const nextWeek = appData.plan[1];
      const originalTargetKm = nextWeek.targetKm;
      const hadQuality = nextWeek.days.some((day) => ["tempo", "interval"].includes(day.type));
      appData.checkins = [{ weekNum: 1, earlyTrigger: true, provisional: true, result: "降載恢復", adjustment: "Garmin 已判定「自動降量」：下週跑量調整為 85%，品質課降階為原處方前 2/3。", safetyNote: "Garmin 已判定「自動降量」：下週跑量調整為 85%，品質課降階為原處方前 2/3。", date: todayStr() }];
      appData.planChangeHistory = [];
      const restored = restorePendingEarlyCoachAdjustment();
      return { restored, applied: appData.checkins[0].nextWeekAdjustmentApplied === true, targetKm: nextWeek.targetKm, expectedTargetKm: Math.round(originalTargetKm * 0.85 * 10) / 10, qualityReduced: !hadQuality || nextWeek.days.some((day) => day.coachPlan?.qualityMode === "reduce") };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      saveData(appData);
    }
  });
  if (!recoveredEarlyPlanning.restored || !recoveredEarlyPlanning.applied || recoveredEarlyPlanning.targetKm !== recoveredEarlyPlanning.expectedTargetKm || !recoveredEarlyPlanning.qualityReduced) {
    throw new Error(`${viewportName}/trainer-early-planning-recovery: stored early coaching record was not restored exactly once ${JSON.stringify(recoveredEarlyPlanning)}`);
  }
  const manualEarlyPlanning = await page.evaluate(() => {
    const previousWeek = currentWeek;
    currentWeek = 1;
    const week = appData.plan[0];
    const planned = (week?.days || []).filter((day) => day.type !== "rest" && !day.isMakeup);
    const previous = {
      log: appData.log,
      dayStatuses: appData.dayStatuses,
      runs: coachReviewData.analyticsRuns,
      statuses: planned.map((day) => day.status),
    };
    try {
      appData.log = [];
      appData.dayStatuses = {};
      planned.forEach((day) => { day.status = "planned"; });
      coachReviewData.analyticsRuns = [];
      const eligibility = earlyCoachPlanningEligibility();
      const card = renderEarlyCoachPlanningCard();
      return {
        pending: eligibility.pending?.length || 0,
        offersManualConfirmation: card.includes("確認已完成並安排下週"),
      };
    } finally {
      appData.log = previous.log;
      appData.dayStatuses = previous.dayStatuses;
      coachReviewData.analyticsRuns = previous.runs;
      planned.forEach((day, index) => { day.status = previous.statuses[index]; });
      currentWeek = previousWeek;
    }
  });
  if (!manualEarlyPlanning.pending || !manualEarlyPlanning.offersManualConfirmation) {
    throw new Error(`${viewportName}/trainer-manual-early-planning: unmatched Garmin dates did not offer a per-course confirmation ${JSON.stringify(manualEarlyPlanning)}`);
  }
  const duplicateGuards = await page.evaluate(() => {
    const checkins = normalizeTrainingCheckins([
      { weekNum: 2, date: "2026-07-17", provisional: true, result: "維持", fatigue: 3 },
      { weekNum: 2, date: "2026-07-19", provisional: false, result: "降載恢復", fatigue: 4 },
      { weekNum: 3, date: "2026-07-20", provisional: false, result: "維持", fatigue: 2 },
    ]);
    const planChanges = normalizePlanChangeHistory([
      { date: "2026-07-16", source: "garmin", title: "Garmin 實跑自動校準", changes: ["第 3 週：37.8 → 30.2 km、改為恢復週"] },
      { date: "2026-07-18", source: "garmin", title: "Garmin 實跑自動校準", changes: ["第 3 週：37.8 → 30.2 km、改為恢復週"] },
    ]);
    return { checkinWeeks: checkins.map((item) => item.weekNum), finalWeek2: checkins.find((item) => item.weekNum === 2)?.result, planChangeCount: planChanges.length, planChangeDate: planChanges[0]?.date };
  });
  if (duplicateGuards.checkinWeeks.join(",") !== "2,3" || duplicateGuards.finalWeek2 !== "降載恢復" || duplicateGuards.planChangeCount !== 1 || duplicateGuards.planChangeDate !== "2026-07-18") {
    throw new Error(`${viewportName}/trainer-duplicate-guards: weekly reviews or repeated Garmin calibration results were not collapsed ${JSON.stringify(duplicateGuards)}`);
  }
  const safetyHold = await page.evaluate(() => {
    appData.safetyHold = { active: true, startedOn: todayStr(), reason: "test safety hold" };
    const resolved = resolveCourse({ dateStr: todayStr(), type: "tempo", focus: "tempo", task: "T 跑", pace: "5:00/km" }, buildContext(), { weekNum: 1 });
    appData.safetyHold = null;
    return { type: resolved.course.type, focus: resolved.course.focus, task: resolved.course.task, rationale: resolved.rationale };
  });
  if (safetyHold.type !== "easy" || safetyHold.focus !== "recovery" || !safetyHold.task.includes("傷痛保護模式") || !safetyHold.rationale.includes("安全保護")) {
    throw new Error(`${viewportName}/trainer-safety-hold: quality workout was not safely masked ${JSON.stringify(safetyHold)}`);
  }
  await page.evaluate(() => {
    switchPlanTab('progress');
    switchProgressPanel('garmin');
  });
  await page.locator('#progress-panel-garmin .garmin-report-link[data-activity-id="7008"]').click();
  const report = await page.locator(".session-report").evaluate((element) => ({
    hasPlanComparison: element.textContent.includes("正式課表對照"),
    hasNextAction: element.textContent.includes("下一步"),
    hasLapFilter: Boolean(element.querySelector(".session-lap-filters")),
    activeFilterText: element.querySelector(".session-lap-filter.active")?.textContent.trim(),
    visibleLapCount: element.querySelectorAll(".session-lap-list .session-lap").length,
    filterLabels: [...element.querySelectorAll(".session-lap-filter")].map((button) => button.textContent.trim()),
    lapHeader: element.querySelector(".session-lap-head .col-segment")?.textContent.trim(),
    mainLapLabels: [...element.querySelectorAll(".session-lap-list .col-segment")].map((label) => label.textContent.trim()),
    lapTotal: element.querySelector(".session-lap-total")?.textContent.replace(/\s+/g, " ").trim(),
    hasAmbiguousActiveLabel: element.textContent.includes("活動段"),
    hasInvalidNumber: element.textContent.includes("NaN"),
  }));
  if (!report.hasPlanComparison || !report.hasNextAction || !report.hasLapFilter || !/^主課\s+6$/.test(report.activeFilterText || "") || report.visibleLapCount !== 6 || report.lapHeader !== "公里段" || report.mainLapLabels[0] !== "0–1K" || report.mainLapLabels.at(-1) !== "5–6K" || !/主課合計 總距離 6\.00 km 平均配速 7:51\/km 平均步頻 160 spm 平均心率 HR 150/.test(report.lapTotal || "") || !report.filterLabels.some((label) => /^間歇快段\s+3$/.test(label)) || !report.filterLabels.some((label) => /^間歇恢復\s+3$/.test(label)) || report.hasAmbiguousActiveLabel || report.hasInvalidNumber) {
    throw new Error(`${viewportName}/trainer-report: product hierarchy or neutral lap labels are missing ${JSON.stringify(report)}`);
  }
  await page.screenshot({
    path: resolve(screenshotDir, `${viewportName}-trainer-report.png`),
    fullPage: true,
  });
  const reportDetails = page.locator(".session-report-details").filter({ hasText: "查看分圈配速與教練判讀" });
  if (!(await reportDetails.evaluate((element) => element.open))) await reportDetails.locator("summary").click();
  await page.getByRole("button", { name: /^全部\s+16$/ }).click();
  const allLapsVisible = await page.locator(".session-report").evaluate((element) => element.querySelectorAll(".session-lap-list .session-lap").length);
  if (allLapsVisible !== 16) throw new Error(`${viewportName}/trainer-report: all-category filter did not restore 16 laps`);
  await page.evaluate(() => {
    switchPlanTab("coach");
    const host = document.getElementById("coach-review-content");
    if (host) host.innerHTML = renderCoachReviewPanel();
  });
  const coachStructure = await page.locator("#plan-tab-coach").evaluate((element) => ({
    hasSharedDecision: Boolean(element.querySelector(".coach-decision-workspace")),
    hasEvidence: Boolean(element.querySelector(".coach-evidence")),
    hasSecondSchedule: Boolean(element.querySelector(".coach-menu-card")),
    hasHistoricalReview: element.textContent.includes("歷史教練週報"),
    detailsCount: element.querySelectorAll("details").length,
    openDetailsCount: element.querySelectorAll("details[open]").length,
    hasInvalidNumber: element.textContent.includes("NaN"),
  }));
  if (!coachStructure.hasSharedDecision || !coachStructure.hasEvidence || coachStructure.hasSecondSchedule || !coachStructure.hasHistoricalReview || !coachStructure.detailsCount || coachStructure.openDetailsCount < 1 || coachStructure.hasInvalidNumber) {
    throw new Error(`${viewportName}/trainer-coach: stale coach review did not remain a compact evidence surface ${JSON.stringify(coachStructure)}`);
  }
  const pendingCoachReview = await page.evaluate(() => {
    const priorWeek = currentWeek;
    const currentPlanIndex = appData.plan.findIndex((week) => (week.days || []).some((day) => day.dateStr === todayStr()));
    if (currentPlanIndex >= 0) currentWeek = currentPlanIndex + 1;
    const upcomingWeek = appData.plan?.[currentWeek];
    coachReviewData = {
      updatedAt: todayStr(),
      nextWeek: {
        weekStart: upcomingWeek?.days?.[0]?.dateStr,
        label: `${upcomingWeek?.days?.[0]?.dateStr} 週`,
        menu: [{ day: "週一", plan: "恢復跑 5 km" }],
      },
    };
    const host = document.getElementById("coach-review-content");
    if (host) host.innerHTML = renderCoachReviewPanel();
    const futureReviewEvidence = host?.querySelector(".coach-evidence .coach-history")?.textContent || "";
    currentWeek = priorWeek;
    return futureReviewEvidence;
  });
  if (pendingCoachReview.includes("恢復跑 5 km") || pendingCoachReview.includes("下週教練調整後的課程")) {
    throw new Error(`${viewportName}/trainer-coach: a future next-week review was not kept as evidence ${pendingCoachReview}`);
  }
  await page.locator("#plan-tab-coach details").first().evaluate((element) => { element.open = true; });
  await assertNoHorizontalOverflow(page, `${viewportName}/trainer-coach`);
  await page.screenshot({ path: resolve(screenshotDir, `${viewportName}-trainer-coach-structure.png`), fullPage: true });
  const recalibration = await page.evaluate(() => {
    appData.profile.easyPaceSec = 480;
    appData.profile.tempoPaceSec = 390;
    appData.profile.intervalPaceSec = 360;
    appData.profile.maxHr = 190;
    appData.recalibratedFor = null;
    coachReviewData = {
      updatedAt: "2026-07-15",
      analyticsUpdatedAt: "2026-07-15",
      analyticsRuns: [
        { activityId: 8101, date: "2026-07-13", km: 6, pace: "7:05", hr: 145 },
        { activityId: 8102, date: "2026-07-14", km: 6, pace: "7:00", hr: 146 },
        { activityId: 8103, date: "2026-07-15", km: 6, pace: "7:02", hr: 144 },
      ],
    };
    const first = autoRecalibratePlan();
    const calibratedEasyPace = appData.profile.easyPaceSec;
    const repeated = autoRecalibratePlan();
    return { first, calibratedEasyPace, repeated, analysisSnapshots: appData.garminAnalysisHistory || [] };
  });
  if (!(recalibration.first?.easyDelta < 0) || recalibration.calibratedEasyPace >= 480 || recalibration.repeated !== null || !recalibration.analysisSnapshots.length || !recalibration.analysisSnapshots.at(-1)?.summary) {
    throw new Error(`${viewportName}/trainer-recalibration: stable safe Garmin runs did not produce one bounded future pace calibration ${JSON.stringify(recalibration)}`);
  }
  const coachWeekCalibrationLock = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    const previousReview = cloneTrainingValue(coachReviewData);
    try {
      const currentPlanIndex = appData.plan.findIndex((week) => (week.days || []).some((day) => day.dateStr === todayStr()));
      if (currentPlanIndex >= 0) currentWeek = currentPlanIndex + 1;
      const upcoming = appData.plan?.[currentWeek];
      if (!upcoming) return { skipped: true };
      upcoming.isDeload = false;
      upcoming.days = (upcoming.days || []).map((day) => (day.type === "rest" ? day : {
        ...day,
        status: "planned",
        coachPlan: { source: "coach-periodization", phase: "長跑重建", targetKm: upcoming.targetKm }
      }));
      const plannedBefore = upcoming.days.filter((day) => day.type !== "rest").length;
      appData.recalibratedFor = null;
      coachReviewData = {
        updatedAt: "2026-07-16",
        analyticsUpdatedAt: "2026-07-16",
        autopilot: { status: "ready", decision: "deload", volumeFactor: 0.85, qualityMode: "reduce" },
        analyticsRuns: [
          { activityId: 9101, date: "2026-07-11", km: 6, pace: "7:05", hr: 145, trainingLoad: 50, aerobicTe: 2.8, anaerobicTe: 0.5 },
          { activityId: 9102, date: "2026-07-12", km: 6, pace: "7:00", hr: 146, trainingLoad: 55, aerobicTe: 3.0, anaerobicTe: 0.7 },
          { activityId: 9103, date: "2026-07-13", km: 6, pace: "7:02", hr: 144, trainingLoad: 52, aerobicTe: 2.9, anaerobicTe: 0.6 },
          { activityId: 9104, date: "2026-07-14", km: 8, pace: "6:40", hr: 152, trainingLoad: 85, aerobicTe: 4.2, anaerobicTe: 2.7 },
          { activityId: 9105, date: "2026-07-15", km: 8, pace: "6:38", hr: 153, trainingLoad: 90, aerobicTe: 4.1, anaerobicTe: 2.8 },
          { activityId: 9106, date: "2026-07-16", km: 8, pace: "6:42", hr: 151, trainingLoad: 88, aerobicTe: 4.3, anaerobicTe: 2.6 }
        ]
      };
      const summary = autoRecalibratePlan();
      const after = appData.plan?.[currentWeek];
      const planned = (after?.days || []).filter((day) => day.type !== "rest");
      return {
        calibrated: Boolean(summary),
        forcedDeload: Boolean(summary?.forcedDeload),
        plannedBefore,
        planned: planned.length,
        coachPrescribed: planned.filter((day) => day.coachPlan?.source === "coach-periodization").length
      };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      coachReviewData = previousReview;
      saveData(appData);
    }
  });
  if (!coachWeekCalibrationLock.skipped && (!coachWeekCalibrationLock.plannedBefore || coachWeekCalibrationLock.coachPrescribed !== coachWeekCalibrationLock.planned || coachWeekCalibrationLock.forcedDeload)) {
    throw new Error(`${viewportName}/trainer-coach-week-lock: Garmin calibration overwrote an early-scheduled coach week ${JSON.stringify(coachWeekCalibrationLock)}`);
  }
  const duplicateCopy = await page.evaluate(() => {
    const host = document.getElementById("plan-tab-week");
    const text = host?.textContent || "";
    const headingCount = (label) => text.split(label).length - 1;
    const paragraphs = [...(host?.querySelectorAll("p") || [])]
      .map((node) => node.textContent.replace(/\s+/g, "").trim())
      .filter((value) => value.length >= 24);
    const seen = new Map();
    paragraphs.forEach((value) => seen.set(value, (seen.get(value) || 0) + 1));
    return {
      focusHeadings: headingCount("本週執行重點"),
      repeatedParagraphs: [...seen.entries()].filter(([, count]) => count > 1).map(([value, count]) => `${value.slice(0, 30)}×${count}`)
    };
  });
  if (duplicateCopy.focusHeadings > 1 || duplicateCopy.repeatedParagraphs.length) {
    throw new Error(`${viewportName}/trainer-duplicate-copy: the plan view printed the same coaching copy twice ${JSON.stringify(duplicateCopy)}`);
  }
  const rebuildProtection = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    try {
      const source = cloneTrainingValue(appData);
      const futureIndex = source.plan.findIndex((week) => (week.days || []).every((day) => !day.dateStr || day.dateStr > todayStr()));
      if (futureIndex < 0) return { skipped: true };
      const coachWeek = source.plan[futureIndex];
      let handWritten = false;
      coachWeek.days = (coachWeek.days || []).map((day) => (day.type === "rest" ? day : {
        ...day,
        status: "planned",
        task: handWritten ? "教練週期處方" : "教練手寫課程",
        coachPlan: handWritten
          ? { source: "coach-periodization", phase: "長跑重建", targetKm: coachWeek.targetKm }
          : (handWritten = true, true)
      }));
      source.coachPlanArchive = snapshotStoredCoachWeeks(source);
      // 模擬舊版重建已先把當前課表洗成通用課：必須能由封存的真人教練週復原。
      source.plan[futureIndex].days = source.plan[futureIndex].days.map((day) => (day.type === "rest" ? day : { ...day, task: "通用恢復跑", coachPlan: null }));
      const doneIndex = source.plan.findIndex((week) => (week.days || []).some((day) => day.status === "done"));
      const rebuilt = rebuildStoredPlan(source);
      const rebuiltWeek = rebuilt.plan[futureIndex];
      const planned = (rebuiltWeek?.days || []).filter((day) => day.type !== "rest");
      return {
        planned: planned.length,
        coachPrescribed: planned.filter((day) => day.coachPlan?.source === "coach-periodization").length,
        handwrittenCoach: planned.filter((day) => day.coachPlan === true).length,
        keptDoneWeek: doneIndex < 0 || (rebuilt.plan[doneIndex]?.days || []).some((day) => day.status === "done")
      };
    } finally {
      appData = previousData;
      saveData(appData);
    }
  });
  if (!rebuildProtection.skipped && (!rebuildProtection.planned || rebuildProtection.coachPrescribed + rebuildProtection.handwrittenCoach !== rebuildProtection.planned || !rebuildProtection.handwrittenCoach || !rebuildProtection.keptDoneWeek)) {
    throw new Error(`${viewportName}/trainer-rebuild-protection: a plan repair replaced an already scheduled coach week ${JSON.stringify(rebuildProtection)}`);
  }
  const previewAndRestart = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    try {
      const targetIndex = currentWeek;
      const before = JSON.stringify(appData.plan?.[targetIndex] || null);
      const preview = previewCoachPhaseSchedule(currentWeek + 1);
      const after = JSON.stringify(appData.plan?.[targetIndex] || null);
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      const storedWeek = JSON.stringify(stored?.plan?.[targetIndex] || null);
      appData.checkins = [{ weekNum: currentWeek, result: "維持", earlyTrigger: true }];
      saveData(appData);
      restartWeeklyPlanning();
      const clearedCheckin = (appData.checkins || []).some((item) => item.weekNum === currentWeek);
      closeModal();
      return {
        previewedDays: (preview?.days || []).length,
        planUntouched: before === after,
        storageUntouched: before === storedWeek,
        clearedCheckin
      };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      saveData(appData);
    }
  });
  if (!previewAndRestart.planUntouched || !previewAndRestart.storageUntouched || previewAndRestart.clearedCheckin) {
    throw new Error(`${viewportName}/trainer-preview-restart: a read-only preview or a re-plan touched stored data ${JSON.stringify(previewAndRestart)}`);
  }
  const coachMemory = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    const previousReview = cloneTrainingValue(coachReviewData);
    try {
      const today = todayStr();
      const shift = (days) => addDaysToDateStr(today, days);
      currentWeek = 3;
      appData.plan = [1, 2, 3].map((weekNum) => ({
        weekNum,
        days: [0, 1, 2].map((offset) => ({ dateStr: shift(-((3 - weekNum) * 7) - offset), dow: offset, type: "easy", km: 6 }))
      }));
      appData.runFeedback = {};
      coachReviewData = {
        analyticsRuns: [
          { activityId: 1, date: shift(-1), km: 10, pace: "8:00", hr: 140 },
          { activityId: 2, date: shift(-2), km: 10, pace: "8:00", hr: 140 },
          { activityId: 3, date: shift(-8), km: 9, pace: "8:00", hr: 141 }
        ],
        trend: [{ week: shift(-14), km: 20, runs: 3 }, { week: shift(-7), km: 26, runs: 3 }]
      };
      const snapshot = buildEvidenceSnapshot(3);
      appData.checkins = [{
        weekNum: 1,
        result: "小幅推進",
        evidenceSnapshot: { weekStart: shift(-14), weeklyKm: snapshot.weeklyKm * 1.05, avgRpe: 5, sleepHours: 7.2, recoveryStrained: false, effortStrained: false }
      }, {
        weekNum: 2,
        result: "降載恢復",
        evidenceSnapshot: { weekStart: shift(-7), weeklyKm: snapshot.weeklyKm * 3, recoveryStrained: true, effortStrained: false }
      }];
      const recalled = recallSimilarWeeks(snapshot);
      return {
        snapshotKm: snapshot.weeklyKm,
        recalledCount: recalled.length,
        recalledText: recalled[0] || "",
        ignoresMismatched: !(recalled[0] || "").includes("降載恢復"),
        emptyWhenNoHistory: (() => { appData.checkins = []; return recallSimilarWeeks(snapshot).length; })()
      };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      coachReviewData = previousReview;
      saveData(appData);
    }
  });
  if (!coachMemory.snapshotKm || coachMemory.recalledCount !== 1 || !coachMemory.ignoresMismatched
    || !coachMemory.recalledText.includes("小幅推進") || !coachMemory.recalledText.includes("下一週實際完成 26 km")
    || coachMemory.emptyWhenNoHistory !== 0) {
    throw new Error(`${viewportName}/trainer-coach-memory: past weeks were not recalled under comparable conditions ${JSON.stringify(coachMemory)}`);
  }
  const adaptivePeriodization = await page.evaluate(() => {
    const previousReview = cloneTrainingValue(coachReviewData);
    try {
      const today = todayStr();
      const shift = (days) => addDaysToDateStr(today, days);
      const phases = [
        { phase: "長跑重建", start: shift(-28), weeks: 3, km: "28→34", focus: "長跑 10→14 km @E，無硬課。" },
        { phase: "基礎強化", start: shift(14), weeks: 4, km: "32→38", focus: "長跑 14→16 km 尾段加 M 段。" },
        { phase: "降載", start: shift(42), weeks: 1, km: "30", focus: "恢復週。" },
        { phase: "減量+比賽", start: shift(56), weeks: 2, km: "24→18", focus: "長跑 12 km；賽前收量。" }
      ];
      const trend = (weekly) => weekly.map((km, index) => ({ week: shift(-((weekly.length - index) * 7)), km, runs: 4 }));
      coachReviewData = { periodization: phases, trend: trend([20, 21, 20, 22]) };
      const behind = adaptCoachPeriodization(phases);
      coachReviewData = { periodization: phases, trend: trend([40, 41, 42, 41]) };
      const ahead = adaptCoachPeriodization(phases);
      coachReviewData = { periodization: phases, trend: trend([30, 31]) };
      const tooLittleData = adaptCoachPeriodization(phases);
      const volumeOf = (list, index) => Number((String(list[index].km).match(/\d+(?:\.\d+)?/g) || []).at(-1));
      const longOf = (list, index) => Number((String(list[index].focus).match(/長跑\s*\d+(?:\.\d+)?(?:\s*[→–-]\s*(\d+(?:\.\d+)?))?/) || [])[1] || (String(list[index].focus).match(/長跑\s*(\d+(?:\.\d+)?)/) || [])[1]);
      return {
        pastUntouched: behind[0].km === "28→34",
        taperUntouched: behind[3].km === "24→18" && ahead[3].km === "24→18",
        behindScaledDown: volumeOf(behind, 1) < 38,
        behindLongScaledDown: longOf(behind, 1) < 16,
        aheadCappedAtPeak: volumeOf(ahead, 1) <= 38 * 1.1,
        deloadBelowBuild: volumeOf(behind, 2) < volumeOf(behind, 1),
        longRunShareOk: longOf(behind, 1) <= volumeOf(behind, 1) * 0.4,
        noteMentionsBaseline: String(behind[1].adaptiveNote || "").includes("實跑中位"),
        tooLittleDataUntouched: tooLittleData === phases
      };
    } finally {
      coachReviewData = previousReview;
    }
  });
  if (!adaptivePeriodization.pastUntouched || !adaptivePeriodization.taperUntouched || !adaptivePeriodization.behindScaledDown
    || !adaptivePeriodization.behindLongScaledDown || !adaptivePeriodization.aheadCappedAtPeak || !adaptivePeriodization.deloadBelowBuild
    || !adaptivePeriodization.longRunShareOk || !adaptivePeriodization.noteMentionsBaseline || !adaptivePeriodization.tooLittleDataUntouched) {
    throw new Error(`${viewportName}/trainer-adaptive-periodization: the cycle did not follow real mileage inside its safety caps ${JSON.stringify(adaptivePeriodization)}`);
  }
  const watchRpe = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousPlan = cloneTrainingValue(appData.plan);
    const previousReview = cloneTrainingValue(coachReviewData);
    const previousStored = localStorage.getItem(STORAGE_KEY);
    try {
      const today = todayStr();
      const shift = (days) => addDaysToDateStr(today, -days);
      appData.plan = [{ weekNum: 1, days: [1, 3, 5].map((offset) => ({ dateStr: shift(offset), dow: offset, type: "easy", km: 6, status: "done" })) }];
      appData.frozenCourseArchive = { version: 1, days: {} };
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ profile: appData.profile, plan: [], frozenCourseArchive: { version: 1, days: {} } }));
      appData.runFeedback = {};
      appData.log = [];
      coachReviewData = {
        analyticsRuns: [1, 3, 5].map((offset) => ({ activityId: offset, date: shift(offset), km: 6, pace: "8:00", hr: 140, selfEvaluation: { rpe: 8, feel: 3 } }))
      };
      const strainFromWatch = recentEasyRunStrain();
      const badge = renderRunFeedbackAction(appData.plan[0].days[0], getGarminRunForDate(shift(1)));
      // 手動記錄要贏過手錶：跑者填了 3，就不該被手錶的 8 蓋過去。
      saveRunFeedback(shift(1), { rpe: 3, note: "" });
      const strainWithManualOverride = recentEasyRunStrain();
      return {
        watchSamples: strainFromWatch?.samples,
        watchAvgRpe: strainFromWatch?.avgRpe,
        badgeShowsWatch: badge.includes("8") && badge.includes("手錶"),
        manualLowersAverage: strainWithManualOverride?.avgRpe < strainFromWatch?.avgRpe
      };
    } finally {
      appData = previousData;
      appData.plan = previousPlan;
      coachReviewData = previousReview;
      if (previousStored === null) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, previousStored);
    }
  });
  if (watchRpe.watchSamples !== 3 || watchRpe.watchAvgRpe !== 8 || !watchRpe.badgeShowsWatch || !watchRpe.manualLowersAverage) {
    throw new Error(`${viewportName}/trainer-watch-rpe: the watch's own post-run RPE was not read into strain judgement ${JSON.stringify(watchRpe)}`);
  }
  const recoverySignals = await page.evaluate(() => {
    const previousReview = cloneTrainingValue(coachReviewData);
    try {
      const today = todayStr();
      const shift = (days) => addDaysToDateStr(today, -days);
      const rested = [1, 2, 3].map((offset) => ({ date: shift(offset), sleepHours: 7.6, hrvOvernight: 62, hrvWeekly: 60, bodyBatteryHigh: 82, restingHr: 48 }));
      const strained = [1, 2, 3].map((offset) => ({ date: shift(offset), sleepHours: 5.4, hrvOvernight: 41, hrvWeekly: 58, bodyBatteryHigh: 44, restingHr: 55 }));
      const answers = [true, true, true, true];
      coachReviewData = { recovery: rested };
      const restedStatus = recoverySignalStatus();
      const restedDecision = checkinSafetyDecision({ answers, fatigue: 2, painConcern: false });
      coachReviewData = { recovery: strained };
      const strainedStatus = recoverySignalStatus();
      const strainedDecision = checkinSafetyDecision({ answers, fatigue: 2, painConcern: false });
      coachReviewData = { recovery: [] };
      const noData = recoverySignalStatus();
      return {
        restedStrained: restedStatus?.strained,
        restedResult: restedDecision.result,
        strainedConcerns: strainedStatus?.concerns?.length || 0,
        strainedResult: strainedDecision.result,
        strainedNote: strainedDecision.note,
        noData
      };
    } finally {
      coachReviewData = previousReview;
    }
  });
  if (recoverySignals.restedStrained || recoverySignals.strainedConcerns < 2 || recoverySignals.strainedResult !== "維持"
    || !recoverySignals.strainedNote.includes("手錶訊號") || recoverySignals.noData !== null) {
    throw new Error(`${viewportName}/trainer-recovery-signals: watch recovery data did not gate a progression ${JSON.stringify(recoverySignals)}`);
  }
  const rejectedOptionVoice = await page.evaluate(() => {
    const answers = [true, true, true, true];
    const stable = checkinSafetyDecision({ answers, fatigue: 2, painConcern: false });
    const sore = checkinSafetyDecision({ answers, fatigue: 4, painConcern: false });
    const hurt = checkinSafetyDecision({ answers: [true, false, true, true], fatigue: 2, painConcern: true });
    return {
      stable: stable.alternative || "",
      sore: sore.alternative || "",
      hurt: hurt.alternative || "",
      soreQuotesSignal: (sore.alternative || "").includes("疲勞自評 4/5")
    };
  });
  if (!rejectedOptionVoice.stable || !rejectedOptionVoice.sore || !rejectedOptionVoice.hurt || !rejectedOptionVoice.soreQuotesSignal) {
    throw new Error(`${viewportName}/trainer-rejected-option: weekly verdicts did not say which option was turned down ${JSON.stringify(rejectedOptionVoice)}`);
  }
  const runFeel = await page.evaluate(() => {
    const previousFeedback = cloneTrainingValue(appData.runFeedback);
    const previousPlan = cloneTrainingValue(appData.plan);
    try {
      const today = todayStr();
      const shift = (days) => addDaysToDateStr(today, days);
      appData.plan = [{ weekNum: 1, days: [1, 3, 5].map((offset) => ({ dateStr: shift(-offset), dow: offset, type: "easy", km: 6, status: "done" })) }];
      appData.runFeedback = {};
      const rejectsEmpty = saveRunFeedback(shift(-1), { rpe: "", note: "" });
      const clampsOutOfRange = saveRunFeedback(shift(-9), { rpe: 42, note: "腿很重" });
      [1, 3, 5].forEach((offset) => saveRunFeedback(shift(-offset), { rpe: 8, note: "" }));
      const strain = recentEasyRunStrain();
      const decision = checkinSafetyDecision({ answers: [true, true, true, true], fatigue: 2, painConcern: false });
      return {
        rejectsEmpty,
        clampedRpe: appData.runFeedback[shift(-9)]?.rpe,
        clampedNote: appData.runFeedback[shift(-9)]?.note,
        clampsOutOfRange,
        strain,
        result: decision.result,
        alternative: decision.alternative || ""
      };
    } finally {
      appData.runFeedback = previousFeedback;
      appData.plan = previousPlan;
      saveData(appData);
    }
  });
  if (runFeel.rejectsEmpty || !runFeel.clampsOutOfRange || runFeel.clampedRpe !== 0 || runFeel.clampedNote !== "腿很重" || runFeel.strain?.samples !== 3 || runFeel.strain?.avgRpe !== 8
    || !runFeel.strain?.overreaching || runFeel.result !== "維持" || !runFeel.alternative.includes("小幅推進")) {
    throw new Error(`${viewportName}/trainer-run-feel: subjective effort was not captured or did not hold back a progression ${JSON.stringify(runFeel)}`);
  }
  const mutationGate = await page.evaluate(() => {
    const today = "2026-07-20";
    const day = (extra) => ({ dateStr: "2026-07-24", dow: 5, type: "easy", km: 6, ...extra });
    return {
      doneBlocksCoach: canMutatePlanDay(day({ status: "done" }), "coach", today),
      doneAllowsSafety: canMutatePlanDay(day({ status: "done" }), "safety", today),
      pastBlocksAlign: canMutatePlanDay(day({ dateStr: "2026-07-18" }), "align", today),
      makeupBlocksCalibration: canMutatePlanDay(day({ isMakeup: true }), "calibration", today),
      raceBlocksCalibration: canMutatePlanDay(day({ raceReplacement: "race" }), "calibration", today),
      raceAllowsRace: canMutatePlanDay(day({ raceReplacement: "race" }), "race", today),
      recoveryBlocksAlign: canMutatePlanDay(day({ recoveryProtection: "本週評估已降階" }), "align", today),
      recoveryAllowsCoach: canMutatePlanDay(day({ recoveryProtection: "本週評估已降階" }), "coach", today),
      plainAllowsCalibration: canMutatePlanDay(day(), "calibration", today),
      pastWeekCode: planWeekLockCode({ weekNum: Math.max(1, currentWeek - 1), days: [] }, "calibration"),
      coachWeekBlocksCalibration: planWeekLockCode({ weekNum: currentWeek + 5, days: [{ dateStr: "2026-09-01", type: "easy", coachPlan: { source: "coach-periodization" } }] }, "calibration"),
      coachWeekAllowsCoach: planWeekLockCode({ weekNum: currentWeek + 5, days: [{ dateStr: "2026-09-01", type: "easy", coachPlan: { source: "coach-periodization" } }] }, "coach")
    };
  });
  if (mutationGate.doneBlocksCoach || !mutationGate.doneAllowsSafety || mutationGate.pastBlocksAlign
    || mutationGate.makeupBlocksCalibration || mutationGate.raceBlocksCalibration || !mutationGate.raceAllowsRace
    || mutationGate.recoveryBlocksAlign || !mutationGate.recoveryAllowsCoach || !mutationGate.plainAllowsCalibration
    || mutationGate.pastWeekCode !== "past-week" || mutationGate.coachWeekBlocksCalibration !== "coach-prescription"
    || mutationGate.coachWeekAllowsCoach !== "") {
    throw new Error(`${viewportName}/trainer-mutation-gate: plan write permissions did not follow one source precedence ${JSON.stringify(mutationGate)}`);
  }
  const evidenceVoice = await page.evaluate(() => {
    const previousData = cloneTrainingValue(appData);
    const previousWeek = currentWeek;
    const previousReview = cloneTrainingValue(coachReviewData);
    try {
      currentWeek = 1;
      appData.plan = [{
        weekNum: 1,
        targetKm: 30,
        days: [
          { dateStr: "2026-07-20", dow: 1, type: "easy", km: 6 },
          { dateStr: "2026-07-23", dow: 4, type: "easy", km: 6 },
          { dateStr: "2026-07-26", dow: 0, type: "long", km: 12 }
        ]
      }];
      coachReviewData = {
        analyticsRuns: [
          { activityId: 7001, date: "2026-07-14", km: 6, pace: "8:30", hr: 138 },
          { activityId: 7002, date: "2026-07-16", km: 6, pace: "8:30", hr: 140 },
          { activityId: 7003, date: "2026-07-20", km: 6, pace: "8:10", hr: 139 },
          { activityId: 7004, date: "2026-07-23", km: 7, pace: "8:10", hr: 138 },
          { activityId: 7005, date: "2026-07-26", km: 11, pace: "8:12", hr: 141 }
        ]
      };
      const summary = runnerEvidenceSummary(1);
      const reply = coachResponseToEarlyFeedback("本週狀況不錯，沒有疼痛", { result: "小幅推進" }, false, { coachScheduleApplied: true, targetWeek: 2, evidenceWeek: 1 });
      const emptyDataSummary = (() => {
        coachReviewData = { analyticsRuns: [] };
        return runnerEvidenceSummary(1);
      })();
      return { summary, reply, emptyDataSummary };
    } finally {
      appData = previousData;
      currentWeek = previousWeek;
      coachReviewData = previousReview;
      saveData(appData);
    }
  });
  if (!/本週實跑 24 km／3 次/.test(evidenceVoice.summary)
    || !/前一週 12 km／2 次（\+12 km）/.test(evidenceVoice.summary)
    || !/8:30 → 8:1\d\/km（快 \d+ 秒）/.test(evidenceVoice.summary)
    || !evidenceVoice.reply.includes("對照你的實跑紀錄：")
    || evidenceVoice.emptyDataSummary !== "") {
    throw new Error(`${viewportName}/trainer-coach-voice: coaching reply did not quote real mileage and same-effort pace ${JSON.stringify(evidenceVoice)}`);
  }
  const snapshotDedupe = await page.evaluate(() => {
    const previousHistory = cloneTrainingValue(appData.garminAnalysisHistory);
    try {
      appData.garminAnalysisHistory = [];
      recordGarminAnalysisSnapshot("sig-day-1", ["本週 Garmin 實績已分析，未達需調整課表的門檻"]);
      recordGarminAnalysisSnapshot("sig-day-2", ["本週 Garmin 實績已分析，未達需調整課表的門檻"]);
      recordGarminAnalysisSnapshot("sig-day-3", ["輕鬆跑(Z2)配速提升 → 8:05/km"]);
      return (appData.garminAnalysisHistory || []).map((item) => item.summary);
    } finally {
      appData.garminAnalysisHistory = previousHistory;
      saveData(appData);
    }
  });
  if (snapshotDedupe.length !== 2 || snapshotDedupe[1] !== "輕鬆跑(Z2)配速提升 → 8:05/km") {
    throw new Error(`${viewportName}/trainer-analysis-dedupe: unchanged Garmin verdicts were repeated in the coaching history ${JSON.stringify(snapshotDedupe)}`);
  }
  const loadDecision = await page.evaluate(() => garminLoadDecision([
    { trainingLoad: 50, aerobicTe: 2.8, anaerobicTe: 0.5 },
    { trainingLoad: 55, aerobicTe: 3.0, anaerobicTe: 0.7 },
    { trainingLoad: 52, aerobicTe: 2.9, anaerobicTe: 0.6 },
    { trainingLoad: 85, aerobicTe: 4.2, anaerobicTe: 2.7 },
    { trainingLoad: 90, aerobicTe: 4.1, anaerobicTe: 2.8 },
    { trainingLoad: 88, aerobicTe: 4.3, anaerobicTe: 2.6 },
  ]));
  if (loadDecision.factor !== 0.8 || loadDecision.status !== "reduce" || !loadDecision.message.includes("下週跑量下修 20%")) {
    throw new Error(`${viewportName}/trainer-load-decision: sustained Garmin load was not linked to a bounded future-week reduction ${JSON.stringify(loadDecision)}`);
  }
  const safeguards = await page.evaluate(() => {
    const protectedDays = applyCourseSpacingGuard([
      { dow: 1, dateStr: "2026-07-20", type: "long", km: 10 },
      { dow: 2, dateStr: "2026-07-21", type: "tempo", km: 6, focus: "tempo" },
    ], appData.profile, false, false, false, "2026-07-15", 3, "build");
    const coachWeek = { days: [{ dateStr: "2026-07-20", dow: 1 }] };
    coachReviewData = { nextWeek: { weekStart: "2026-07-20", menu: [{ plan: "節奏跑 6 km" }] } };
    const safetyDay = resolveCourse({ dow: 1, dateStr: "2026-07-20", type: "easy", task: "恢復跑", safetyOverride: true }, buildContext(), coachWeek);
    const hotCoachDay = resolveCourse(
      { dow: 1, dateStr: "2026-07-20", type: "tempo", km: 6, task: "節奏跑 6 km", steps: [] },
      { ...buildContext(), today: "2026-07-20", weather: { "2026-07-20": { tmax: 35 } }, checkins: [] },
      coachWeek
    );
    const raceCoachDay = resolveCourse(
      { dow: 1, dateStr: "2026-07-20", type: "race", focus: "race", task: "半馬｜以賽代訓", raceReplacement: "race", steps: [] },
      { ...buildContext(), today: "2026-07-20", weather: {}, checkins: [] },
      coachWeek
    );
    const nextWeekDecision = progression(buildContext(), "weekly-checkin", { factor: 0.85, removeQuality: true, qualityMode: "keep" });
    const paces = paceResolver(buildContext(), "2026-07-20");
    const coachLocked = coachPrescriptionLocksWeek(coachWeek);
    return {
      heatSafe: isCalibrationSafeRun({ date: "2026-07-15", km: 6, elevationGainM: 0, temperatureC: 35 }),
      protectedType: protectedDays[1]?.type,
      protection: protectedDays[1]?.recoveryProtection,
      coachLocked,
      safetyOverride: Boolean(safetyDay.course.coachSafetyOverride),
      hotCoachSource: hotCoachDay.source,
      hotCoachType: hotCoachDay.course.type,
      raceCoachSource: raceCoachDay.source,
      raceCoachType: raceCoachDay.course.type,
      progressionSafety: nextWeekDecision?.removeQuality,
      paceSource: paces?.easy?.source,
      paceHrMax: paces?.hrZones?.max,
    };
  });
  if (safeguards.heatSafe || safeguards.protectedType !== "easy" || !safeguards.protection || !safeguards.coachLocked || !safeguards.safetyOverride || safeguards.hotCoachSource !== "daily-safety-guard" || safeguards.hotCoachType !== "easy" || safeguards.raceCoachSource !== "race-adjustment" || safeguards.raceCoachType !== "race" || !safeguards.progressionSafety || !safeguards.paceSource || !safeguards.paceHrMax) {
    throw new Error(`${viewportName}/trainer-safeguards: environmental, recovery, or coach-priority rule failed ${JSON.stringify(safeguards)}`);
  }
  const planningScenarios = await page.evaluate(() => {
    const profile = (overrides = {}) => ({
      generatedAt: "2026-07-13",
      targetDate: "2026-10-18",
      goal: "half",
      fitnessLevel: "intermediate",
      weeklyKm: 24,
      maxLongRunMins: 120,
      easyPaceSec: 480,
      tempoPaceSec: 420,
      intervalPaceSec: 390,
      dayState: [0, 1, 0, 1, 0, 0, 2],
      injuries: ["none"],
      ...overrides,
    });
    const highLoad = new Set(["tempo", "interval", "long"]);
    const hasAdjacentHighLoad = (plan) => plan.some((week) => week.days.some((day, index, days) => index > 0 && highLoad.has(day.type) && highLoad.has(days[index - 1].type)));
    const hasClearPurpose = (plan) => plan.every((week) => week.days.every((day) => day.type === "rest" || (day.steps || []).some((step) => step.title === "主課" && String(step.detail || "").length >= 12)));
    const hasCappedProgression = (plan) => plan.every((week, index) => index === 0 || week.isTaper || week.targetKm <= plan[index - 1].targetKm * 1.1 + 0.1);

    coachReviewData = { analyticsRuns: [] };
    appData.checkins = [];
    const beginner = buildPlan(profile({ fitnessLevel: "beginner", weeklyKm: 8 }));
    const general = buildPlan(profile());
    const marathon = buildPlan(profile({ goal: "full" }));
    appData.checkins = [{ date: todayStr(), fatigue: 4, result: "降載恢復", painConcern: false }];
    const fatigued = buildPlan(profile());
    appData.checkins = [];
    const raceReady = buildPlan(profile({ targetDate: "2026-08-02", weeklyKm: 30 }));

    return {
      beginnerNoEarlyQuality: beginner.slice(0, 4).every((week) => week.days.every((day) => !["tempo", "interval"].includes(day.type))),
      generalHasQuality: general.slice(2).some((week) => week.days.some((day) => ["tempo", "interval"].includes(day.type))),
      goalChangesLongRun: (marathon[0]?.days.find((day) => day.type === "long")?.km || 0) > (general[0]?.days.find((day) => day.type === "long")?.km || 0),
      noAdjacentHighLoad: !hasAdjacentHighLoad(general),
      progressionCapped: hasCappedProgression(general),
      fatigueDeload: Boolean(fatigued[0]?.isDeload) && fatigued[0]?.days.every((day) => !["tempo", "interval"].includes(day.type)) && Boolean(fatigued[0]?.planningNote),
      raceHasTaper: Boolean(raceReady.at(-1)?.isTaper) && raceReady.at(-1)?.targetKm < raceReady[0]?.targetKm,
      purposeClear: hasClearPurpose(general),
    };
  });
  if (!Object.values(planningScenarios).every(Boolean)) {
    throw new Error(`${viewportName}/trainer-planning-scenarios: coach planning acceptance failed ${JSON.stringify(planningScenarios)}`);
  }
  await page.evaluate(() => {
    const day = {
      dateStr: '2026-08-25', dow: 2, type: 'tempo', focus: 'tempo', task: '節奏跑', km: 8,
      steps: [
        { kind: 'interval', title: '節奏前段', end: { type: 'time', value: 300 } },
        { kind: 'interval', title: '節奏中段', end: { type: 'time', value: 600 } },
        { kind: 'interval', title: '節奏末段', end: { type: 'time', value: 300 } },
        { kind: 'recovery', title: 'E 跑恢復段', end: { type: 'distance', value: 5000 } }
      ]
    };
    appData.plan = [{ weekNum: 1, days: [day] }];
    const recoveredReview = {
      analyticsRuns: [{
        activityId: 825001, date: day.dateStr, name: '節奏跑', km: 8.91, durationMin: 66,
        pace: '7:24', hr: 144, cadence: 166, qualityEligible: true, qualityKm: 3.06,
        qualityPace: '6:33', qualityHr: 150, qualityCadence: 178,
        laps: [
          { intensity: 'ACTIVE', distance_km: 0.735, duration_min: 5, pace_per_km: '6:48' },
          { intensity: 'ACTIVE', distance_km: 1, duration_min: 6.47, pace_per_km: '6:28' },
          { intensity: 'ACTIVE', distance_km: 0.543, duration_min: 3.53, pace_per_km: '6:30' },
          { intensity: 'ACTIVE', distance_km: 0.779, duration_min: 5, pace_per_km: '6:25' },
          { intensity: 'COOLDOWN', distance_km: 4.263, duration_min: 23.73, pace_per_km: '7:16' }
        ]
      }],
      autopilot: { metrics: { comparisonFamily: 'steady', qualityComparisonSampleSize: 0 } }
    };
    eval(`coachReviewData = ${JSON.stringify(recoveredReview)}`);
    eval('selectedTrainingReportActivityId = 825001; selectedTrainingReportLapCategory = null;');
    switchPlanTab('progress');
    switchProgressPanel('garmin');
    const host = document.getElementById('plan-tab-progress');
    host.innerHTML = renderProgressHub(appData.plan);
    document.getElementById('training-report-disclosure').open = true;
  });
  await page.waitForSelector('.session-report-status', { state: 'attached', timeout: 5000 });
  const recoveredReport = await page.locator('.session-report').evaluate((element) => ({
    status: element.querySelector('.session-report-status')?.textContent.trim(),
    verdict: element.querySelector('.session-report-summary')?.textContent.replace(/\s+/g, ' ').trim(),
    scope: element.querySelector('.session-report-metric strong')?.textContent.trim(),
    metrics: [...element.querySelectorAll('.session-report-metric')].map((metric) => metric.textContent.replace(/\s+/g, ' ').trim()),
    secondary: element.querySelector('.session-secondary-metrics')?.textContent.replace(/\s+/g, ' ').trim(),
  }));
  if (recoveredReport.status !== '已補正步驟標籤' || !recoveredReport.verdict.includes('已補正認列') || recoveredReport.scope !== '完整課程 8.0 km' || !recoveredReport.metrics.includes('全程配速7:24/km') || !recoveredReport.metrics.includes('全程平均心率HR 144') || !recoveredReport.secondary.includes('全程平均步頻 166 spm') || !recoveredReport.secondary.includes('節奏段品質 6:33/km · HR 150 · 178 spm')) {
    throw new Error(`${viewportName}/trainer-step-label-recovery-report: corrected report copy is missing ${JSON.stringify(recoveredReport)}`);
  }
  await assertNoHorizontalOverflow(page, `${viewportName}/trainer-step-label-recovery-report`);
  await page.screenshot({ path: resolve(screenshotDir, `${viewportName}-trainer-step-label-recovery.png`), fullPage: true });
  console.log(`OK ${viewportName}/trainer report layout`);
}

async function assertRegistrationHero(page, viewportName) {
  await page.goto(`${baseUrl.replace("/site/", "/")}local/registration/registration.html`, { waitUntil: "networkidle" });
  await page.waitForSelector(".registration-hero", { timeout: 5000 });
  await assertNoHorizontalOverflow(page, `${viewportName}/registration-hero`);
  await assertTextFitsControls(page, `${viewportName}/registration-hero`);
  const hero = await page.locator(".registration-hero").evaluate((element) => {
    const heading = element.querySelector("h1");
    const actions = element.querySelector(".registration-hero-actions");
    return {
      hasStoragePath: (element.textContent || "").includes("runner/報名管理/報名管理資料.json"),
      hasLocalOnlyContext: (element.textContent || "").includes("資料只留在這台電腦")
        && (element.textContent || "").includes("runner/報名管理/報名管理資料.json"),
      hasBackupTitle: (actions?.textContent || "").includes("備份與還原"),
      hasExport: Boolean(actions?.querySelector("#export-data")),
      hasImport: Boolean(actions?.querySelector("#import-data")),
      titleSize: heading ? Math.round(parseFloat(window.getComputedStyle(heading).fontSize)) : 0,
      heroHeight: Math.round(element.getBoundingClientRect().height),
    };
  });
  const heightLimit = viewportName === "mobile" ? 520 : 330;
  if (!hero.hasStoragePath || !hero.hasLocalOnlyContext || !hero.hasBackupTitle || !hero.hasExport || !hero.hasImport || hero.titleSize > 60 || hero.heroHeight > heightLimit) {
    throw new Error(`${viewportName}/registration-hero: privacy hierarchy or compact actions failed ${JSON.stringify(hero)}`);
  }
  await page.screenshot({ path: resolve(screenshotDir, `${viewportName}-registration-hero.png`), fullPage: true });
  console.log(`OK ${viewportName}/registration hero layout`);
}

// 報名頁只在本機使用，但外殼要和公開頁一致：直接拿新聞頁比，不寫死數值。
async function assertRegistrationMatchesSite(page, viewportName) {
  const context = `${viewportName}/registration-site-shell`;
  const read = (selectors) => page.evaluate((selectors) => {
    const style = (selector, props) => {
      const element = document.querySelector(selector);
      const computed = getComputedStyle(element);
      return Object.fromEntries(props.map((prop) => [prop, computed[prop]]));
    };
    const box = (selector) => { const rect = document.querySelector(selector).getBoundingClientRect(); return [Math.round(rect.left), Math.round(rect.right)]; };
    const nav = document.querySelector(".main-nav").getBoundingClientRect();
    return {
      nav: [...document.querySelectorAll(".main-nav a")].map((link) => [link.querySelector(".nav-icon")?.textContent, link.querySelector(".nav-label")?.textContent, new URL(link.href).pathname + new URL(link.href).hash]),
      navBox: [nav.left, nav.right, nav.top, nav.bottom].map(Math.round),
      navStyle: style(".main-nav a:not(.active)", ["fontSize", "fontWeight", "color", "padding"]),
      activeStyle: style(".main-nav a.active", ["backgroundColor", "color", "fontWeight"]),
      logo: new URL(document.querySelector(".brand-mark img").src).pathname,
      body: style("body", ["backgroundColor", "color", "fontFamily"]),
      background: style(selectors.section, ["backgroundImage", "paddingTop"]),
      eyebrow: style(`${selectors.section} .eyebrow`, ["fontSize", "fontWeight", "color", "letterSpacing"]),
      title: style(selectors.title, ["fontSize", "fontWeight", "lineHeight", "color", "fontFamily"]),
      lead: style(`${selectors.section} .section-lead`, ["fontSize", "color"]),
      content: box(selectors.content),
    };
  }, selectors);
  await page.goto("about:blank");
  await page.goto(`${baseUrl}index.html#news`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelector("#news .news-list article")?.getClientRects().length && document.querySelector('.main-nav a.active[href="#news"]'));
  const site = await read({ section: "#news", title: "#news h2", content: "#news .news-list" });
  await page.goto(`${baseUrl.replace("/site/", "/")}local/registration/registration.html?demo=1#pending-queue`, { waitUntil: "networkidle" });
  const local = await read({ section: ".registration-app", title: ".registration-app h1", content: "#workspace-overview" });
  assert.deepEqual(local, site, `${context}: registration page drifted from the public pages`);
  assert.equal(await page.locator(".main-nav a.active .nav-label").textContent(), "報名", `${context}: current page`);
  console.log(`OK ${context} matches the public pages`);
}

// 報名工作台：核對後才寫入、取消不動資料、寫入失敗要還原，示範模式不碰報名 API。
async function assertRegistrationWorkbench(page, viewportName) {
  const url = `${baseUrl.replace("/site/", "/")}local/registration/registration.html`;
  const context = `${viewportName}/registration-workbench`;
  const apiCalls = [];
  const trackApi = (request) => { if (request.url().includes("/api/registration")) apiCalls.push(request.url()); };
  page.on("request", trackApi);
  await page.goto(`${url}?demo=1#pending-queue`, { waitUntil: "networkidle" });
  const count = (key) => page.locator(`[data-workbench-filter="${key}"] strong`).textContent();
  const counts = async () => [await count("all"), await count("payment"), await count("registration"), await count("missing")].map(Number);
  const closeWith = (value) => page.locator(`#workbench-confirm [value="${value}"]`).click();
  const waitForCount = (key, value) => page.waitForFunction(([k, v]) => document.querySelector(`[data-workbench-filter="${k}"] strong`)?.textContent === v, [key, String(value)]);

  assert.deepEqual(await counts(), [7, 4, 2, 1], `${context}: initial counts`);
  await assertNoHorizontalOverflow(page, context);
  await assertTextFitsControls(page, context);
  const small = await page.locator("#registration-workbench").evaluate((root) => [...root.querySelectorAll("button, select, .workbench-check")]
    .filter((element) => element.getClientRects().length && element.offsetHeight < 44).map((element) => element.textContent.trim()));
  assert.deepEqual(small, [], `${context}: touch targets`);
  await page.screenshot({ path: resolve(screenshotDir, `${viewportName}-registration-workbench.png`) });

  await page.locator('[data-workbench-open="demo_e2"]').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), "workbench-detail-title", `${context}: detail focus`);
  const title = await page.locator("#workbench-detail-title").boundingBox();
  assert.ok(title.y >= 0 && title.y < page.viewportSize().height - 100, `${context}: detail is in view`);
  await page.locator('[data-workbench-confirm="payment"]').click();
  await closeWith("cancel");
  assert.deepEqual(await counts(), [7, 4, 2, 1], `${context}: cancel keeps data`);
  await page.locator('[data-workbench-confirm="payment"]').click();
  await closeWith("approve");
  await waitForCount("payment", 3);

  await page.locator('[data-workbench-filter="payment"]').click();
  await page.locator('[data-workbench-check="demo_e1"]').check();
  await page.locator('[data-workbench-check="demo_e3"]').check();
  await page.locator("#workbench-batch").click();
  assert.match(await page.locator("#workbench-confirm-total").textContent(), /2 筆.*NT\$ 750.*1 筆金額未填/, `${context}: missing amount is disclosed`);
  await page.screenshot({ path: resolve(screenshotDir, `${viewportName}-registration-workbench-confirm.png`) });
  await closeWith("approve");
  await waitForCount("payment", 1);

  await page.locator('[data-workbench-filter="registration"]').click();
  await page.locator('[data-workbench-open="demo_e4"]').click();
  await page.locator('[data-workbench-confirm="registration"]').click();
  await closeWith("approve");
  await waitForCount("payment", 2);

  await page.locator('[data-workbench-filter="missing"]').click();
  await page.locator("[data-workbench-person]").click();
  await page.locator("#person-emergency-name").fill("示範聯絡人");
  await page.locator("#person-emergency-phone").fill("0900000002");
  await page.locator('#person-form [type="submit"]').click();
  await page.locator("#registration-workbench").waitFor({ state: "visible" });
  assert.deepEqual(await counts(), [4, 2, 2, 0], `${context}: completing a profile moves it to registration`);
  assert.deepEqual(apiCalls, [], `${context}: demo mode must not touch registration data`);
  page.off("request", trackApi);

  const saved = { version: 1, updatedAt: "2026-01-01T00:00:00.000Z", people: [], entries: [
    { id: "e1", personName: "<b>測試", raceName: "測試賽", raceDate: "2099-01-01", distance: "10K", isRegistered: true, isPaid: false, paidAmount: 500 },
  ] };
  let failSave = true;
  const puts = [];
  const handler = (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: saved });
    puts.push(route.request().postDataJSON());
    return failSave ? route.fulfill({ status: 409, json: { message: "資料已被其他分頁更新" } }) : route.fulfill({ json: { ok: true, updatedAt: "2026-01-02T00:00:00.000Z" } });
  };
  await page.route("**/api/registration-data", handler);
  await page.goto(`${url}#pending-queue`, { waitUntil: "networkidle" });
  assert.equal(await page.locator("#registration-workbench b").count(), 0, `${context}: names are escaped`);
  await page.locator('[data-workbench-confirm="payment"]').click();
  await closeWith("approve");
  await page.locator(".toast-item.error", { hasText: "沒有儲存" }).waitFor();
  assert.equal(await count("payment"), "1", `${context}: failed save is rolled back`);
  failSave = false;
  await page.locator('[data-workbench-confirm="payment"]').click();
  await closeWith("approve");
  await waitForCount("payment", 0);
  assert.deepEqual(puts.at(-1).entries, [{ ...saved.entries[0], isPaid: true }], `${context}: only the paid flag changes`);
  assert.equal(await page.locator("#workbench-empty").isVisible(), true, `${context}: empty state`);
  await page.screenshot({ path: resolve(screenshotDir, `${viewportName}-registration-workbench-empty.png`) });

  // 存檔失敗時抽屜與已填內容都要留著，重試才寫入。
  failSave = true;
  await page.locator("[data-new-entry]").click();
  const drawer = page.locator("#entry-drawer");
  assert.equal(await page.locator("#race-select").inputValue(), "", `${context}: no preselected race`);
  await page.locator("#entry-race-name").fill("草稿賽事");
  await drawer.locator("[data-close-drawer]").click();
  await page.locator("[data-new-entry]").click();
  assert.equal(await page.locator("#entry-race-name").inputValue(), "草稿賽事", `${context}: unsaved draft is kept`);
  await page.locator("#entry-race-date").fill("2099-02-01");
  failSave = false;
  await page.locator("#entry-add-person").click();
  const person = { name: "測試隊員", phone: "0900000000", "national-id": "A123456789", birthday: "1990-01-01", "emergency-name": "聯絡人", "emergency-relationship": "家人", "emergency-phone": "0900000001" };
  for (const [field, value] of Object.entries(person)) await page.locator(`#person-${field}`).fill(value);
  await page.locator("#person-gender").selectOption("其他");
  await page.locator("#person-shirt-size").selectOption("M");
  await page.locator('#person-form [type="submit"]').click();
  await page.locator("#person-drawer").waitFor({ state: "hidden" });
  assert.equal(await drawer.isVisible(), true, `${context}: saving a person returns to the entry form`);
  assert.equal(await page.locator("#entry-person-batch input:checked").count(), 1, `${context}: the new person is selected`);
  await assertNoHorizontalOverflow(page, `${context}/drawer`);
  await page.screenshot({ path: resolve(screenshotDir, `${viewportName}-registration-drawer.png`) });
  failSave = true;
  const before = puts.length;
  await page.locator('#entry-form [type="submit"]').click();
  await page.waitForFunction(() => document.querySelector("#entry-status-message").classList.contains("error"));
  assert.equal(puts.length, before + 1);
  assert.equal(await drawer.isVisible(), true, `${context}: a failed save keeps the form open`);
  assert.equal(await page.locator("#entry-race-name").inputValue(), "草稿賽事", `${context}: a failed save keeps the input`);
  assert.equal(await page.locator("#tab-count-entries").textContent(), "1", `${context}: a failed save is not shown as stored`);
  failSave = false;
  await page.locator('#entry-form [type="submit"]').click();
  await drawer.waitFor({ state: "hidden" });
  assert.equal(await page.locator("#tab-count-entries").textContent(), "2", `${context}: retry stores the entry once`);
  assert.equal(puts.at(-1).entries.filter((entry) => entry.raceName === "草稿賽事").length, 1);
  await page.unroute("**/api/registration-data", handler);

  await page.goto("about:blank");
  await page.goto(`${url}?demo=1#pending-queue`, { waitUntil: "networkidle" });
  for (const view of ["overview", "entries", "people", "notify"]) {
    await page.locator(`#workspace-tab-${view}`).click();
    await assertNoHorizontalOverflow(page, `${context}/${view}`);
    await assertTextFitsControls(page, `${context}/${view}`);
    const broken = await page.locator(`#workspace-${view}`).evaluate((root) => {
      const limit = root.getBoundingClientRect();
      return [...root.querySelectorAll("button, input, select, summary, h2, h3, p, td, strong")]
        .filter((element) => element.checkVisibility() && element.getClientRects().length && !element.closest(".visually-hidden"))
        .filter((element) => { const box = element.getBoundingClientRect(); return box.left < limit.left - 1 || box.right > limit.right + 1; })
        .map((element) => element.textContent.trim().slice(0, 30) || element.id);
    });
    assert.equal(broken.join("|"), "", `${context}/${view}: content leaves its panel: ${broken.join("|")}`);
    await page.screenshot({ path: resolve(screenshotDir, `${viewportName}-registration-${view}.png`), fullPage: true });
  }
  // 報名紀錄：先選賽事再處理名單，批次選取不能帶到看不見的賽事。
  await page.locator("#workspace-tab-entries").click();
  const raceRows = page.locator("[data-entry-race-open]");
  assert.equal(await raceRows.count(), 2, `${context}: one row per race`);
  assert.equal(await page.locator(".entry-select").count(), 5, `${context}: only the selected race is open`);
  await page.locator("#entries-select-all").check();
  assert.equal(await page.locator("#entries-bulk-toolbar .bulk-toolbar-count").textContent(), "已選 5 筆", `${context}: select all`);
  await assertNoHorizontalOverflow(page, `${context}/entries-bulk`);
  const bulk = await page.locator("#entries-bulk-toolbar").evaluate((bar) => {
    const edge = bar.getBoundingClientRect().right;
    return [...bar.children].filter((item) => item.offsetHeight > 48 || item.getBoundingClientRect().right > edge).map((item) => item.textContent);
  });
  assert.deepEqual(bulk, [], `${context}: bulk actions stay on one line inside the bar`);
  await page.locator(".entry-select").first().uncheck();
  assert.equal(await page.locator("#entries-select-all").evaluate((box) => box.indeterminate), true, `${context}: partial selection`);
  await raceRows.nth(1).click();
  assert.equal(await page.evaluate(() => document.activeElement.id), "entries-detail-title", `${context}: race focus`);
  assert.ok((await page.locator("#entries-detail-title").boundingBox()).y < page.viewportSize().height - 100, `${context}: race is in view`);
  assert.equal(await page.locator(".entry-select").count(), 2);
  assert.equal(await page.locator("#entries-bulk-toolbar").isVisible(), false, `${context}: hidden entries never stay selected`);
  const rowMenu = page.locator("#entries-list .person-more-actions").first();
  await rowMenu.locator("summary").click();
  await assertNoHorizontalOverflow(page, `${context}/entries-menu`);
  await rowMenu.locator("[data-show-entry-person-details]").click();
  assert.equal(await page.locator(".entry-person-details").isVisible(), true, `${context}: person details`);
  await assertNoHorizontalOverflow(page, `${context}/entries-person`);
  assert.deepEqual(await page.locator("[data-entries-page-size] option").evaluateAll((options) => options.map((option) => option.value)), ["5", "10", "30", "50", "all"], `${context}: race page sizes`);
  await page.locator("#entries-more > summary").click();
  await page.locator("#entries-filter-person").selectOption("demo_p6");
  assert.equal(await raceRows.count(), 1, `${context}: person filter`);
  assert.equal(await page.locator("#entries-more-count").textContent(), "（已選 1）");
  assert.match(await page.locator("#entries-summary").textContent(), /^示範己 · 1 場 · 1 筆報名$/, `${context}: the filter is stated`);
  await page.locator("#workspace-tab-overview").click();
  await page.locator("[data-open-group]").first().click();
  assert.equal(await page.locator("#entries-filter-person").inputValue(), "", `${context}: filter controls follow a jump`);
  assert.match(await page.locator("#entries-detail-title").textContent(), /山城迎春路跑/, `${context}: the jump opens its race`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("[data-payment-csv]").first().click()]);
  assert.match(download.suggestedFilename(), /^繳費確認-.*\.csv$/, `${context}: payment CSV`);
  await page.locator("[data-edit-entry]").first().click();
  assert.equal(await page.locator("#entry-race-source").isVisible(), false, `${context}: editing cannot swap the race by accident`);
  await page.locator("#entry-drawer [data-close-drawer]").click();
  await page.locator("[data-new-entry]").click();
  assert.equal(await page.locator("#entry-race-name").inputValue(), "", `${context}: a new entry does not inherit the edited one`);
  await page.locator("#entry-drawer [data-close-drawer]").click();

  // 通知：看到的就是複製出去的，且從待辦帶過來時不受上次的範圍影響。
  await page.evaluate(() => { window.copiedNotice = ""; navigator.clipboard.writeText = async (text) => { window.copiedNotice = text; }; });
  await page.locator("#workspace-tab-notify").click();
  assert.equal(await page.locator("[data-notify-open]").count(), 6, `${context}: one row per person`);
  assert.equal(await page.locator(".notify-message").count(), 1, `${context}: only the selected message is open`);
  await page.locator('[data-notify-open="demo_p1"]').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), "notify-detail-title", `${context}: message focus`);
  assert.ok((await page.locator("#notify-detail-title").boundingBox()).y < page.viewportSize().height - 100, `${context}: message is in view`);
  const notice = await page.locator(".notify-message").textContent();
  assert.match(notice, /【待處理】\n1\. 山城迎春路跑（示範）.*待繳費\n2\. 河岸晨光跑（示範）.*待完成報名/, `${context}: each pending race says what is missing`);
  await page.locator("[data-copy-notify-person]").click();
  assert.equal(await page.evaluate(() => window.copiedNotice), notice, `${context}: preview equals the copied text`);
  await page.locator("#notify-copy-batch").click();
  await page.waitForFunction((text) => window.copiedNotice.length > text.length && window.copiedNotice.includes(text), notice);
  const [preview] = await Promise.all([page.context().waitForEvent("page"), page.locator("#notify-open-preview").click()]);
  await preview.waitForLoadState();
  await preview.setViewportSize(page.viewportSize());
  await assertNoHorizontalOverflow(preview, `${context}/notify-preview`);
  const art = await preview.locator("[data-notice-art]").evaluateAll((images) => Promise.all(images.map((image) => image.decode().then(() => image.naturalWidth, () => 0))));
  assert.ok(art.length > 1 && art.every(Boolean), `${context}: every notice illustration loads`);
  const [noticePng] = await Promise.all([preview.waitForEvent("download"), preview.locator("[data-export-image]").click()]);
  assert.match(noticePng.suggestedFilename(), /\.png$/, `${context}: notice PNG`);
  await preview.close();
  await page.locator("#notify-more > summary").click();
  await assertNoHorizontalOverflow(page, `${context}/notify-more`);
  await page.locator("#notify-people-list label").first().click();
  assert.equal(await page.locator("#notify-more").evaluate((element) => element.open), true, `${context}: picking several filters keeps the menu open`);
  assert.equal(await page.locator("#notify-more-count").textContent(), "（已選 1）", `${context}: active filters are counted`);
  assert.equal(await page.locator("[data-notify-open]").count(), 1);
  await page.locator("#notify-reset").click();
  assert.equal(await page.locator("#notify-more").evaluate((element) => element.open), false, `${context}: reset closes the menu`);
  await page.locator("#notify-scope").selectOption("history");
  assert.equal(await page.locator("#notify-detail").isVisible(), false, `${context}: empty scope hides the message`);
  assert.equal(await page.locator("#notify-copy-batch").isDisabled(), true, `${context}: nothing to copy`);
  await page.locator("#notify-scope").selectOption("active");
  const size = page.locator("[data-notify-page-size]");
  assert.deepEqual(await size.locator("option").evaluateAll((options) => options.map((option) => option.value)), ["5", "10", "30", "50", "all"], `${context}: page size options`);
  await size.selectOption("5");
  assert.equal(await page.locator("[data-notify-open]").count(), 5, `${context}: five people per page`);
  await assertNoHorizontalOverflow(page, `${context}/notify-pages`);
  await page.locator('#notify-pagination [data-page-set="2"]').first().click();
  assert.equal(await page.locator("[data-notify-open]").count(), 1, `${context}: the rest is on page two`);
  assert.equal(await page.locator("[data-notify-open]").getAttribute("aria-pressed"), "true", `${context}: the message follows the page`);
  await page.locator("#notify-copy-batch").click();
  await page.waitForFunction(() => window.copiedNotice.split("您好，以下是您的報名狀態").length === 7);
  await page.locator("#notify-progress").selectOption("pending");
  assert.equal(await page.locator("[data-notify-open]").count(), 5, `${context}: a new filter starts at page one`);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await size.inputValue(), "5", `${context}: page size is remembered`);
  await size.selectOption("all");
  assert.equal(await page.locator("[data-notify-open]").count(), 6, `${context}: all people`);
  await page.locator("#workspace-tab-overview").click();
  await page.locator("[data-workbench-notify]").click();
  assert.equal(await page.locator("[data-notify-open]").count(), 1, `${context}: a pending task opens its own notice`);
  assert.equal(await page.locator("#notify-detail").isVisible(), true);
  console.log(`OK ${context} review, rollback and demo isolation`);
}

async function assertSharedFavorites(page, viewportName) {
  const raceCards = page.locator("#race-list .race-card");
  const favoriteCount = page.locator("#result-count");
  const keys = await page.evaluate(() => ({
    races: FAVORITES_KEY,
    content: CONTENT_FAVORITES_KEY,
    registered: REGISTERED_RACES_KEY,
  }));
  const [ownRace, sharedRace] = await page.locator("#race-list [data-favorite]").evaluateAll(
    (buttons) => buttons.slice(0, 2).map((button) => button.dataset.favorite)
  );
  const contentKeys = await page.locator("[data-content-favorite]").evaluateAll(
    (buttons) => Object.fromEntries(["shoe", "news"].map((type) => [
      type,
      buttons.filter((button) => button.dataset.contentType === type).slice(0, 2)
        .map((button) => button.dataset.contentFavorite),
    ]))
  );
  assert.ok(ownRace && sharedRace && contentKeys.shoe.length === 2 && contentKeys.news.length === 2);

  const missingRace = "r:ui-test-unavailable";
  const savedRaces = [ownRace, missingRace];
  const savedContent = [contentKeys.shoe[0], contentKeys.news[0]];
  const savedRegistered = [ownRace];
  await page.evaluate(({ keys, savedRaces, savedContent, savedRegistered }) => {
    localStorage.setItem(keys.races, JSON.stringify(savedRaces));
    localStorage.setItem(keys.content, JSON.stringify(savedContent));
    localStorage.setItem(keys.registered, JSON.stringify(savedRegistered));
  }, { keys, savedRaces, savedContent, savedRegistered });

  const readSaved = (key) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
  await page.goto(`${baseUrl}?fav=2~a~${missingRace.slice(2)}~#races`, { waitUntil: "networkidle" });
  assert.match(await favoriteCount.textContent(), /分享賽事 0 場/);
  assert.deepEqual(await readSaved(keys.races), savedRaces);
  assert.deepEqual(await readSaved(keys.content), savedContent);

  const legacy = Buffer.from(JSON.stringify({
    version: 1, kind: "races", races: [sharedRace],
  })).toString("base64url");
  await page.goto(`${baseUrl}?share=${legacy}#races`, { waitUntil: "networkidle" });
  assert.equal(await raceCards.count(), 1);
  const sharedStar = page.locator(`[data-favorite="${sharedRace}"]`);
  assert.equal(await sharedStar.getAttribute("aria-pressed"), "false");
  await sharedStar.click();
  assert.deepEqual(await readSaved(keys.races), [...savedRaces, sharedRace]);
  await sharedStar.click();
  assert.deepEqual(await readSaved(keys.races), savedRaces);

  for (const [type, code, panel] of [["shoe", "s", "gear"], ["news", "n", "news"]]) {
    const favorite = contentKeys[type][1];
    await page.goto(`${baseUrl}?fav=2~${code}~~${favorite.replace(":", "")}.${code}missing#${panel}`, {
      waitUntil: "networkidle",
    });
    const star = page.locator(`[data-content-favorite="${favorite}"]`);
    assert.equal(await star.isVisible(), true);
    assert.equal(await star.getAttribute("aria-pressed"), "false");
    await star.click();
    assert.deepEqual(await readSaved(keys.content), [...savedContent, favorite]);
    await star.click();
    assert.deepEqual(await readSaved(keys.content), savedContent);
  }

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.locator("#favorite-filter").click();
  assert.equal(await raceCards.count(), 1);
  assert.equal(await page.locator(`[data-favorite="${ownRace}"]`).getAttribute("aria-pressed"), "true");
  assert.deepEqual(await readSaved(keys.races), savedRaces);
  assert.deepEqual(await readSaved(keys.registered), savedRegistered);
  console.log(`OK ${viewportName}/shared race, shoe and news lists preserve personal favorites`);
}

const { chromium } = await loadPlaywright();
async function assertMileageScope(page, viewportName) {
  await page.addInitScript(() => { window.__RUNNER_UI_FIXTURE__ = true; });
  await page.goto(`${baseUrl}trainer.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#trainer-hero-shell');
  await page.evaluate(() => {
    const values = [5.4, 6.48, 6.28, 11.25];
    const minutes = [40.1, 44.1, 44.6, 75.3];
    const dates = ['2026-10-12', '2026-10-13', '2026-10-15', '2026-10-18'];
    const kms = [5, 6, 4, 11];
    appData = { ...createEmptyData(), profile: { goal: 'half', generatedAt: '2026-07-06', targetDate: '2026-12-06', targetTime: '2:15:00', dayState: [0, 1, 1, 0, 1, 0, 2], weeklyKm: 33, maxHr: 187, injuries: ['none'] }, plan: [{ weekNum: 1, days: dates.map((dateStr, i) => ({ dateStr, dow: [1, 2, 4, 0][i], type: i === 3 ? 'race' : 'easy', km: kms[i], status: 'done', task: '正式課程', steps: [], ...(i === 3 ? { raceReplacement: 'race', raceDistanceKm: 11 } : {}) })) }] };
    coachReviewData = { analyticsRuns: dates.map((date, i) => ({ date, km: values[i], durationMin: minutes[i], pace: '7:00', hr: 140 })), nextWeek: { weekStart: dates[0], menu: dates.map((date, i) => ({ date, scheduledDow: [1, 2, 4, 0][i], totalKm: kms[i], plan: i === 3 ? '11K路跑' : `輕鬆跑 ${kms[i]} km`, steps: [] })) } };
    currentWeek = 1;
    renderPlanView();
    showView('plan');
    const host = document.getElementById('plan-tab-week');
    host.classList.add('active');
    host.innerHTML = renderWeekOverviewCard(appData.profile, appData.plan);
    host.querySelector('details').open = true;
  });
  const card = page.locator('.automation-brief').last();
  await card.waitFor({ state: 'visible' });
  const evidence = await card.evaluate(element => ({ text: element.innerText, overflow: element.scrollWidth > element.clientWidth + 1 }));
  if (!evidence.text.includes('4/4 堂 · 100%') || !evidence.text.includes('主課處方') || !evidence.text.includes('26 km') || !evidence.text.includes('29.41 km') || !evidence.text.includes('204 分鐘') || evidence.overflow) throw new Error(`${viewportName}/mileage-scope: ${JSON.stringify(evidence)}`);
  await card.screenshot({ path: resolve(screenshotDir, `${viewportName}-trainer-mileage-scope.png`) });
  // Unknown duration must not become 0 or be estimated from pace.
  const missing = await page.evaluate(() => { coachReviewData.analyticsRuns[0].durationMin = null; return renderWeekOverviewCard(appData.profile, appData.plan); });
  if (!missing.includes('尚缺完整時間')) throw new Error(`${viewportName}/mileage-scope: missing duration was fabricated`);
  console.log(`OK ${viewportName}/mileage scope and completion progress`);
}
// 免賽日例行維持：滾動 4 週引擎、週報優先、舊設定相容與模式切換不遺失資料。
async function assertRoutinePlan(page, viewportName) {
  await page.addInitScript(() => { window.__RUNNER_UI_FIXTURE__ = true; });
  await page.goto(`${baseUrl}trainer.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#trainer-hero-shell");
  const result = await page.evaluate(() => {
    const today = todayStr();
    const monday = (offsetWeeks) => { const d = mondayOfWeek(`${today}T00:00:00`); d.setDate(d.getDate() + offsetWeeks * 7); return localDateStr(d); };
    const base = { goal: "half", planMode: "routine", targetDate: "", targetTime: "", dayState: [2, 1, 0, 1, 0, 1, 0], weeklyKm: 30, routineWeeklyKm: 34, maxLongRunMins: 90, easyPace: "7:00", easyPaceSec: 420, racePaceSec: 357, tempoPaceSec: 368, intervalPaceSec: 348, injuries: ["none"], planVersion: PLAN_SCHEMA_VERSION };
    const profile = { ...base, generatedAt: `${monday(-5)}T08:00:00` };
    coachReviewData = { analyticsRuns: [] };
    appData = { ...createEmptyData(), profile };
    const allDays = (plan) => plan.flatMap((week) => week.days || []);
    const contiguous = (plan) => allDays(plan).every((day, index, days) => index === 0 || addDaysToDateStr(days[index - 1].dateStr, 1) === day.dateStr);
    const finite = (plan) => plan.every((week) => Number.isFinite(week.targetKm) && week.targetKm > 0 && week.days.length === 7 && week.days.every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day.dateStr) && Number.isFinite(Number(day.km || 0))));
    const growthCapped = (plan) => plan.every((week, index) => index === 0 || week.isDeload || week.targetKm <= plan[index - 1].targetKm * 1.1 + 0.1);

    // (a) 表單驗證：例行模式不填賽日與目標時間可通過；有賽事模式仍會擋。
    const routineErrors = trainingProfileValidationErrors({ ...base, targetDate: "", targetTime: "" });
    const raceErrors = trainingProfileValidationErrors({ ...base, planMode: "race", targetDate: "", targetTime: "" });

    // (b) 滾動 4 週：涵蓋本週＋3 週、第 4 週減量、增量 ≤10%、無 NaN、跨年日期連續。
    const plan = buildPlan(profile);
    const lastDate = allDays(plan).at(-1).dateStr;
    const steadyProfile = { ...base, weeklyKm: 34, generatedAt: "2026-11-02T08:00:00" };
    const steady = buildRoutinePlan(steadyProfile, "2027-02-10");
    const crossYear = steady.filter((week) => week.days[0].dateStr.startsWith("2026-12") || week.days[0].dateStr.startsWith("2027-01"));
    const deloadRatios = steady.filter((week) => week.routineCycleWeek === 4).map((week) => week.targetKm / steady[week.weekNum - 2].targetKm);

    // 補齊滾動：只剩前 2 週時自動補到今天＋3 週，日期接續不重疊。
    appData.plan = plan.slice(0, 2);
    const extended = extendRoutinePlanHorizon(appData);
    const extendedOk = appData.plan.length === plan.length && contiguous(appData.plan);
    const extendedAgain = extendRoutinePlanHorizon(appData);

    // (c) 週報優先：下週有週報菜單時覆蓋該週，下一個例行週依週報量重新夾 10%。
    const coachStart = monday(1);
    const coachWeekIndex = appData.plan.findIndex((week) => week.days[0].dateStr === coachStart);
    const coachDates = [0, 2, 5].map((offset) => addDaysToDateStr(coachStart, offset));
    coachReviewData = { analyticsRuns: [], nextWeek: { weekStart: coachStart, menu: coachDates.map((date, i) => ({ date, day: ["一", "三", "六"][i], scheduledDow: [1, 3, 6][i], totalKm: 4, plan: `復跑輕鬆跑 4 km`, steps: [] })) } };
    const materialized = materializeCoachReviewWeek();
    const coachWeek = appData.plan[coachWeekIndex];
    const coachDaysKept = coachDates.every((date) => coachWeek.days.find((day) => day.dateStr === date)?.coachPlan?.source === "manual-coach-review");
    const retargeted = extendRoutinePlanHorizon(appData);
    const afterCoach = appData.plan[coachWeekIndex + 1];
    const coachStillKept = coachDates.every((date) => appData.plan[coachWeekIndex].days.find((day) => day.dateStr === date)?.coachPlan?.source === "manual-coach-review");
    // 週報過期（weekStart 已是上週）：下一週直接銜接例行課表，不會空白。
    coachReviewData = { analyticsRuns: [], nextWeek: { weekStart: monday(-1), menu: [], targetKm: "依滾動 4 週例行課表" } };
    const nextRoutineWeek = appData.plan.find((week) => week.days[0].dateStr === monday(2));
    const noBlankWeek = Boolean(nextRoutineWeek?.routine) && nextRoutineWeek.days.some((day) => day.type !== "rest");

    // (d) 舊設定（沒有 planMode）：照原本賽事邏輯，例行滾動完全不介入。
    const legacyProfile = { ...base, planMode: undefined, targetDate: addDaysToDateStr(today, 70), targetTime: "2:10:00", generatedAt: `${monday(0)}T08:00:00` };
    delete legacyProfile.planMode;
    const legacyPlan = buildPlan(legacyProfile);
    const legacyData = { profile: legacyProfile, plan: legacyPlan.slice() };
    const legacyUntouched = !extendRoutinePlanHorizon(legacyData) && legacyData.plan.length === legacyPlan.length && legacyPlan.every((week) => !week.routine) && Boolean(legacyPlan.at(-1)?.isTaper);

    // (e) 模式切換：race → routine → race，賽日與時間一路保留。
    const raceProfile = { ...base, planMode: "race", targetDate: addDaysToDateStr(today, 84), targetTime: "2:05:00", generatedAt: `${monday(0)}T08:00:00` };
    appData = { ...createEmptyData(), profile: raceProfile, plan: buildPlan(raceProfile) };
    renderSetupView();
    const formHadRace = document.getElementById("f-date").value === raceProfile.targetDate;
    setPlanMode("routine");
    const raceFieldsHidden = document.getElementById("race-mode-fields").hidden && !document.getElementById("routine-mode-fields").hidden;
    const routineButtonEnabled = !document.getElementById("btn-generate").disabled;
    document.getElementById("f-routine-km").value = "28";
    const clickPrimary = () => [...document.querySelectorAll("button")].find((btn) => btn.textContent.includes("套用並重排未來課表"))?.click();
    generateAndShowPlan();
    clickPrimary();
    const switched = { ...appData.profile };
    const switchedPlanRoutine = appData.plan.filter((week) => week.days.some((day) => day.dateStr > today)).every((week) => week.routine);
    renderPlanView();
    const heroText = document.getElementById("trainer-hero-shell").innerText;
    renderSetupView();
    const formRestored = document.getElementById("f-date").value === raceProfile.targetDate && document.getElementById("f-target-time").value === raceProfile.targetTime && document.getElementById("race-mode-fields").hidden && document.querySelector('#plan-mode-picker [data-plan-mode="routine"]').classList.contains("selected") && document.getElementById("f-routine-km").value === "28";
    setPlanMode("race");
    generateAndShowPlan();
    clickPrimary();
    const back = { ...appData.profile };
    const backPlanRace = !appData.plan.some((week) => week.routine && week.days.some((day) => day.dateStr > today)) && Boolean(appData.plan.at(-1)?.isTaper);
    return {
      routineErrors, raceErrorCount: raceErrors.length,
      planWeeks: plan.length, expectedWeeks: routineWeekCount(profile.generatedAt, today), coversLookahead: lastDate >= addDaysToDateStr(monday(3), 6),
      planContiguous: contiguous(plan), planFinite: finite(plan), planCapped: growthCapped(plan), noInterval: allDays(plan).every((day) => day.type !== "interval"),
      cycleWeeks: plan.map((week) => week.routineCycleWeek).join(""), deloadFlags: plan.filter((week) => week.isDeload).map((week) => week.routineCycleWeek),
      steadyFinite: finite(steady), steadyContiguous: contiguous(steady), steadyCapped: growthCapped(steady), crossYearWeeks: crossYear.length, deloadRatios,
      extended, extendedOk, extendedAgain,
      materialized, coachDaysKept, retargeted, coachStillKept, coachWeekKm: coachWeek.targetKm, afterCoachKm: afterCoach?.targetKm, afterCoachRoutine: Boolean(afterCoach?.routine), noBlankWeek,
      legacyUntouched,
      formHadRace, raceFieldsHidden, routineButtonEnabled, switched, switchedPlanRoutine, heroText, formRestored, back, backPlanRace,
    };
  });
  const problems = [];
  const expect = (ok, label) => { if (!ok) problems.push(label); };
  expect(result.routineErrors.length === 0, `routine validation should pass: ${result.routineErrors.join("|")}`);
  expect(result.raceErrorCount >= 2, "race mode still requires date and time");
  expect(result.planWeeks === result.expectedWeeks && result.coversLookahead, "routine plan covers this week plus 3 weeks");
  expect(result.planContiguous && result.planFinite && result.planCapped && result.noInterval, "routine plan is contiguous, finite, growth capped and interval free");
  expect(result.cycleWeeks.startsWith("1234"), `cycle weeks run 1-4 (${result.cycleWeeks})`);
  expect(result.deloadFlags.every((cycle) => cycle === 4) && result.deloadFlags.length >= 1, "only cycle week 4 is a deload week");
  expect(result.steadyFinite && result.steadyContiguous && result.steadyCapped && result.crossYearWeeks >= 8, "rolling weeks cross the year boundary without NaN or gaps");
  expect(result.deloadRatios.length >= 3 && result.deloadRatios.every((ratio) => ratio >= 0.74 && ratio <= 0.81), `deload weeks are 75-80% (${result.deloadRatios.map((r) => r.toFixed(2)).join(",")})`);
  expect(result.extended && result.extendedOk && !result.extendedAgain, "horizon extension appends missing weeks once");
  expect(result.materialized && result.coachDaysKept && result.coachStillKept, "coach review week overrides the routine week and survives rolling");
  expect(result.afterCoachRoutine && result.afterCoachKm <= result.coachWeekKm * 1.1 + 0.1, `week after coach week is capped at +10% (${result.coachWeekKm} -> ${result.afterCoachKm})`);
  expect(result.retargeted, "routine week after a lower coach week is re-targeted");
  expect(result.noBlankWeek, "expired coach menu continues into the routine week");
  expect(result.legacyUntouched, "legacy profile without planMode keeps race behaviour");
  expect(result.formHadRace && result.raceFieldsHidden && result.routineButtonEnabled, "setup switches to routine without requiring race fields");
  expect(result.switched.planMode === "routine" && result.switched.targetDate === "" && result.switched.raceDraft?.targetDate && result.switched.routineWeeklyKm === 28 && result.switchedPlanRoutine, `switch to routine stores race draft (${JSON.stringify(result.switched.raceDraft)})`);
  expect(result.heroText.includes("免賽日例行維持（滾動 4 週循環"), `hero shows routine status (${result.heroText})`);
  expect(result.formRestored, "routine setup form keeps the previous race fields");
  expect(result.back.planMode === "race" && result.back.targetDate === result.switched.raceDraft?.targetDate && result.back.targetTime === "2:05:00" && result.backPlanRace, "switching back restores the race goal and race plan");
  if (problems.length) throw new Error(`${viewportName}/routine-plan: ${problems.join("; ")}`);
  console.log(`OK ${viewportName}/routine 4-week plan, coach priority, legacy profile and mode switching`);
}
// 紅隊第 1 輪回歸：保護降載只降不升、全休／低量復跑不破上限、切模式保留視窗外鎖定課程、週次跳脫。
async function assertRoutineSafetyRegressions(page, viewportName) {
  await page.addInitScript(() => { window.__RUNNER_UI_FIXTURE__ = true; });
  await page.goto(`${baseUrl}trainer.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#trainer-hero-shell");
  const result = await page.evaluate(() => {
    const today = todayStr();
    const monday = (offsetWeeks) => { const d = mondayOfWeek(`${today}T00:00:00`); d.setDate(d.getDate() + offsetWeeks * 7); return localDateStr(d); };
    const base = { goal: "half", planMode: "routine", targetDate: "", targetTime: "", dayState: [2, 1, 0, 1, 0, 1, 0], weeklyKm: 30, routineWeeklyKm: 30, maxLongRunMins: 90, easyPace: "7:00", easyPaceSec: 420, racePaceSec: 357, tempoPaceSec: 368, intervalPaceSec: 348, injuries: ["none"], planVersion: PLAN_SCHEMA_VERSION, generatedAt: `${monday(-6)}T08:00:00` };
    coachReviewData = { analyticsRuns: [] };
    appData = { ...createEmptyData(), profile: { ...base } };
    appData.plan = buildPlan(appData.profile);
    const futureIndex = appData.plan.findIndex((week) => week.days[0].dateStr === monday(2));

    // P1-1：週評估已把未來週降到 19.5 km，重新開啟不可被調回。
    const protectedWeek = appData.plan[futureIndex];
    protectedWeek.targetKm = 19.5;
    protectedWeek.isDeload = true;
    protectedWeek.planningNote = "週評估：疲勞偏高，先降載";
    protectedWeek.checkinAdjustment = { factor: 0.7, source: "checkin" };
    appData.plan[futureIndex - 1].targetKm = 27.9;
    const p11Changed = extendRoutinePlanHorizon(appData);
    const p11Week = appData.plan[futureIndex];
    const p11 = { changed: p11Changed, km: p11Week.targetKm, deload: p11Week.isDeload, note: p11Week.planningNote, marker: p11Week.checkinAdjustment?.source, nextKm: appData.plan[futureIndex + 1]?.targetKm };

    // P1-2：前一週全休 0 km，下一週不可直接排回 27.9 km；2 km 復跑週後不可超過 2.2 km。
    appData.profile = { ...base };
    appData.plan = buildPlan(appData.profile);
    appData.plan[futureIndex - 1].targetKm = 0;
    appData.plan[futureIndex].targetKm = 27.9;
    extendRoutinePlanHorizon(appData);
    const afterRestKm = appData.plan[futureIndex].targetKm;
    appData.plan = buildPlan(appData.profile);
    appData.plan[futureIndex - 1].targetKm = 2;
    appData.plan[futureIndex].targetKm = 27.9;
    extendRoutinePlanHorizon(appData);
    const afterLowKm = appData.plan[futureIndex].targetKm;
    const afterLowNextKm = appData.plan[futureIndex + 1]?.targetKm;

    // P1-3：賽事課表在例行視窗之外有教練鎖定與賽事整合課程，切成例行模式不可丟失。
    const raceProfile = { ...base, planMode: "race", targetDate: addDaysToDateStr(today, 90), targetTime: "2:05:00", generatedAt: `${monday(0)}T08:00:00` };
    appData = { ...createEmptyData(), profile: raceProfile, plan: buildPlan(raceProfile) };
    const lockedCoachDate = addDaysToDateStr(monday(8), 2);
    const lockedRaceDate = addDaysToDateStr(monday(10), 6);
    appData.plan.flatMap((week) => week.days).forEach((day) => {
      if (day.dateStr === lockedCoachDate) Object.assign(day, { type: "easy", km: 6, task: "教練鎖定課", coachPlan: { source: "manual-coach-review", locked: true } });
      if (day.dateStr === lockedRaceDate) Object.assign(day, { type: "race", km: 10, task: "已報名賽事", raceReplacement: "race", raceReplacementBase: { type: "long", km: 12 } });
    });
    renderSetupView();
    setPlanMode("routine");
    generateAndShowPlan();
    [...document.querySelectorAll("button")].find((btn) => btn.textContent.includes("套用並重排未來課表"))?.click();
    const daysAfterSwitch = appData.plan.flatMap((week) => week.days || []);
    const coachKept = daysAfterSwitch.find((day) => day.dateStr === lockedCoachDate);
    const raceKept = daysAfterSwitch.find((day) => day.dateStr === lockedRaceDate);
    const contiguous = daysAfterSwitch.every((day, index, days) => index === 0 || addDaysToDateStr(days[index - 1].dateStr, 1) === day.dateStr);
    const p13 = { mode: appData.profile.planMode, coach: coachKept?.coachPlan?.source, coachTask: coachKept?.task, race: raceKept?.raceReplacement, raceBase: raceKept?.raceReplacementBase?.type, contiguous, finite: appData.plan.every((week) => Number.isFinite(Number(week.targetKm))) };

    // P1-4：localStorage 被竄改的 routineCycleWeek 不可進 innerHTML。
    window.__routineXss = 0;
    appData = { ...createEmptyData(), profile: { ...base } };
    appData.plan = buildPlan(appData.profile);
    appData.plan.forEach((week) => { week.routineCycleWeek = '<img src=x onerror="window.__routineXss=1">'; });
    renderPlanView();
    const hero = document.getElementById("trainer-hero-shell");
    const badges = [...document.querySelectorAll(".week-flag-badge.is-routine")].map((node) => node.textContent);
    const p14 = { heroImg: hero.querySelectorAll("img").length, heroText: hero.innerText, badgeImg: document.querySelectorAll(".week-flag-badge.is-routine img").length, badges };
    return { p11, afterRestKm, afterLowKm, afterLowNextKm, p13, p14 };
  });
  await page.waitForTimeout(50);
  const xss = await page.evaluate(() => window.__routineXss);
  const problems = [];
  const expect = (ok, label) => { if (!ok) problems.push(`${label} ${JSON.stringify(result)}`); };
  expect((result.p11.nextKm === undefined || result.p11.nextKm <= 19.5 * 1.1 + 1e-9) && result.p11.km === 19.5 && result.p11.deload && result.p11.note.includes("週評估") && result.p11.marker === "checkin", "P1-1 a protected deload week is never raised back");
  expect(result.afterRestKm <= 15 && result.afterRestKm > 0, "P1-2 a week after a full rest week restarts conservatively");
  expect(result.afterLowKm <= 2.2 && result.afterLowKm > 0 && (result.afterLowNextKm === undefined || result.afterLowNextKm <= result.afterLowKm * 1.1 + 1e-9), "P1-2 a 2 km comeback week never jumps past +10%");
  expect(result.p13.mode === "routine" && result.p13.coach === "manual-coach-review" && result.p13.coachTask === "教練鎖定課" && result.p13.race === "race" && result.p13.raceBase === "long" && result.p13.contiguous && result.p13.finite, "P1-3 locked courses outside the new routine window are kept");
  expect(xss === 0 && result.p14.heroImg === 0 && result.p14.badgeImg === 0 && /第 [1-4]\/4 週/.test(result.p14.heroText) && result.p14.badges.every((text) => /例行維持 [1-4]\/4/.test(text)), "P1-4 a tampered cycle week is validated and escaped");
  if (problems.length) throw new Error(`${viewportName}/routine-safety: ${problems.join("; ")}`);
  console.log(`OK ${viewportName}/routine safety regressions (protected deload, rest restart, locked courses, escaped cycle week)`);
}
// 第 2 輪：低量週的每日里程與 Garmin 距離合計都不能超過週安全上限；無效錨點正規化後續排。
async function assertRoutineDailyVolumeCap(page, viewportName) {
  await page.addInitScript(() => { window.__RUNNER_UI_FIXTURE__ = true; });
  await page.goto(`${baseUrl}trainer.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#trainer-hero-shell");
  const result = await page.evaluate(() => {
    const today = todayStr();
    const monday = (offsetWeeks) => { const d = mondayOfWeek(`${today}T00:00:00`); d.setDate(d.getDate() + offsetWeeks * 7); return localDateStr(d); };
    // 半馬、每週 4 跑（含長跑）、無傷；與審查的合成案例相同。
    const profile = { goal: "half", planMode: "routine", targetDate: "", targetTime: "", dayState: [2, 1, 0, 1, 0, 1, 0], weeklyKm: 30, routineWeeklyKm: 30, maxLongRunMins: 90, easyPace: "7:00", easyPaceSec: 420, racePaceSec: 357, tempoPaceSec: 368, intervalPaceSec: 348, injuries: ["none"], planVersion: PLAN_SCHEMA_VERSION, generatedAt: `${monday(-6)}T08:00:00` };
    coachReviewData = { analyticsRuns: [] };
    appData = { ...createEmptyData(), profile };
    const stepMeters = (steps) => (steps || []).reduce((sum, step) => sum
      + (step?.end?.type === "distance" ? Number(step.end.value) || 0 : 0)
      + (step?.kind === "repeat" ? Math.max(1, Number(step.repetitions) || 1) * stepMeters(step.children) : 0), 0);
    const summarize = (week) => {
      const runs = week.days.filter((day) => day.type !== "rest");
      return {
        targetKm: week.targetKm,
        dailyKm: Math.round(runs.reduce((sum, day) => sum + (Number(day.km) || 0), 0) * 100) / 100,
        garminKm: Math.round(runs.reduce((sum, day) => sum + stepMeters(day.workoutStructure), 0) / 10) / 100,
        runs: runs.length,
        perDayGarminOk: runs.every((day) => stepMeters(day.workoutStructure) / 1000 <= Number(day.km) + 0.05),
        finite: week.days.length === 7 && runs.every((day) => Number.isFinite(Number(day.km)) && Number(day.km) > 0),
      };
    };
    // 週次 6 = 循環第 2 週、週次 8 = 循環第 4 週（減量）。
    const comeback = summarize(buildRoutineWeek(profile, 6, 2, {}));
    const deload = summarize(buildRoutineWeek(profile, 8, 2, {}));
    const afterRest = summarize(buildRoutineWeek(profile, 7, 0, {}));
    // 校準與重建走同一個 buildWeekDays 路徑，也要受上限保護。
    const { longDow, trainDows, otherDows } = routineTrainingDays(profile);
    const rebuilt = summarize({ targetKm: 2.2, days: buildWeekDays(profile, trainDows, longDow, otherDows, 2.2, false, false, false, 6, new Date(profile.generatedAt), "maintain", { routine: true }) });

    // 無效 generatedAt：以既有課表第一週的週一正規化並回寫，然後照常續排。
    const plan = buildPlan(profile);
    const broken = { profile: { ...profile, generatedAt: "not-a-date" }, plan: plan.slice(0, 2) };
    const anchorChanged = extendRoutinePlanHorizon(broken);
    const anchorDays = broken.plan.flatMap((week) => week.days);
    const anchor = {
      changed: anchorChanged,
      generatedAt: broken.profile.generatedAt,
      expectedMonday: plan[0].days[0].dateStr,
      weeks: broken.plan.length,
      expectedWeeks: plan.length,
      contiguous: anchorDays.every((day, index) => index === 0 || addDaysToDateStr(anchorDays[index - 1].dateStr, 1) === day.dateStr),
    };
    const emptyBroken = { profile: { ...profile, generatedAt: "" }, plan: [] };
    extendRoutinePlanHorizon(emptyBroken);
    const emptyAnchor = { generatedAt: emptyBroken.profile.generatedAt, weeks: emptyBroken.plan.length, first: emptyBroken.plan[0]?.days?.[0]?.dateStr, expected: monday(0) };
    // 第 3 輪 (1)：全馬第 7 週、前週 57.3、每週 6 跑：週目標 63.0，巡航 9.5 km 不可拆成 2×4.8。
    const fullProfile = { ...profile, goal: "full", weeklyKm: 70, routineWeeklyKm: 70, dayState: [2, 1, 1, 1, 1, 1, 0], easyPaceSec: 420, maxLongRunMins: 90 };
    const fullWeekRaw = buildRoutineWeek(fullProfile, 7, 57.3, {});
    const fullWeek = summarize(fullWeekRaw);
    const cruiseSplit = buildWorkoutContent("tempo", 9.5, fullProfile, "maintain", 7, false, false, "cruise", "巡航節奏主課").steps.find((step) => step.title === "主課")?.dose;

    // 第 3 輪 (2)：舊版存檔的未動例行週，targetKm 2.2 但每日課卡實排超量；重開後收斂。
    appData = { ...createEmptyData(), profile: { ...profile } };
    appData.plan = buildPlan(appData.profile);
    const staleIndex = appData.plan.findIndex((week) => week.days[0].dateStr === monday(2));
    const { longDow: sLong, trainDows: sTrain, otherDows: sOther } = routineTrainingDays(profile);
    appData.plan[staleIndex - 1].targetKm = 2;
    appData.plan[staleIndex].targetKm = 2.2;
    appData.plan[staleIndex].isDeload = false;
    appData.plan[staleIndex].planningNote = "舊版存檔";
    appData.plan[staleIndex].days = buildWeekDays(profile, sTrain, sLong, sOther, 2.2, false, false, false, appData.plan[staleIndex].weekNum, new Date(profile.generatedAt), "maintain", {});
    const staleBefore = summarize(appData.plan[staleIndex]);
    const staleChanged = extendRoutinePlanHorizon(appData);
    const staleAfter = summarize(appData.plan[staleIndex]);
    const staleWeek = { changed: staleChanged, before: staleBefore, after: staleAfter, note: appData.plan[staleIndex].planningNote, targetKm: appData.plan[staleIndex].targetKm };
    return { comeback, deload, afterRest, rebuilt, anchor, emptyAnchor, fullWeek, cruiseSplit, staleWeek };
  });
  const problems = [];
  const expect = (ok, label) => { if (!ok) problems.push(`${label} ${JSON.stringify(result)}`); };
  for (const [name, week, cap] of [["2 km -> 2.2", result.comeback, 2.2], ["deload 1.6", result.deload, 1.6], ["full rest -> 15", result.afterRest, 15], ["rebuild 2.2", result.rebuilt, 2.2]]) {
    expect(week.targetKm <= cap + 1e-9, `${name}: weekly target within cap`);
    expect(week.dailyKm <= week.targetKm + 1e-9 && week.dailyKm > 0, `${name}: daily km total <= weekly target`);
    expect(week.garminKm <= week.targetKm + 1e-9 && week.perDayGarminOk, `${name}: Garmin step distance <= weekly target`);
    expect(week.finite, `${name}: finite positive day distances`);
  }
  expect(result.deload.runs === 1, "deload 1.6: a single run instead of four tiny runs");
  expect(Math.abs(result.fullWeek.targetKm - 63) < 1e-9 && result.fullWeek.dailyKm <= 63 + 1e-9 && result.fullWeek.garminKm <= 63 + 1e-9 && result.fullWeek.perDayGarminOk, "round 3 full marathon week 7: Garmin step total stays within 63.0 km");
  expect(result.cruiseSplit === "2×4.7 km", "round 3 a 9.5 km cruise session splits into 2×4.7 km, not 2×4.8 km");
  expect(result.staleWeek.before.dailyKm > 2.2 && result.staleWeek.changed && result.staleWeek.after.dailyKm <= 2.2 + 1e-9 && result.staleWeek.after.garminKm <= 2.2 + 1e-9 && result.staleWeek.targetKm === 2.2 && result.staleWeek.note === "舊版存檔", "round 3 an untouched saved week with targetKm 2.2 but over-scheduled days is re-capped on reopen");
  expect(result.anchor.changed && result.anchor.generatedAt === `${result.anchor.expectedMonday}T00:00:00` && result.anchor.weeks === result.anchor.expectedWeeks && result.anchor.contiguous, "invalid generatedAt is normalized to the plan Monday and the horizon keeps rolling");
  expect(result.emptyAnchor.generatedAt === `${result.emptyAnchor.expected}T00:00:00` && result.emptyAnchor.weeks === 4 && result.emptyAnchor.first === result.emptyAnchor.expected, "an empty plan with an invalid anchor starts from this Monday");
  if (problems.length) throw new Error(`${viewportName}/routine-daily-cap: ${problems.join("; ")}`);
  console.log(`OK ${viewportName}/routine daily km and Garmin distance stay within the weekly cap; invalid anchor keeps rolling`);
}
// 今日摘要：休息日要能跨週開到下一堂；人在別週時，今天仍是真正的今天。
async function assertTodayTraining(page, viewportName) {
  await page.addInitScript(() => { window.__RUNNER_UI_FIXTURE__ = true; });
  await page.goto(`${baseUrl}trainer.html`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#trainer-hero-shell");
  const dates = await page.evaluate(() => {
    const today = todayStr();
    const shift = (offset) => {
      const date = new Date(`${today}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + offset);
      return date.toISOString().slice(0, 10);
    };
    const day = (offset, extra) => ({
      dateStr: shift(offset), dow: new Date(`${shift(offset)}T00:00:00Z`).getUTCDay(),
      type: "rest", km: 0, status: "planned", task: "完全休息", steps: [], ...extra,
    });
    const easy = { type: "easy", km: 6, task: "輕鬆跑" };
    appData = {
      ...createEmptyData(),
      profile: { goal: "half", generatedAt: shift(-6), targetDate: shift(60), targetTime: "2:15:00", dayState: [0, 1, 1, 0, 1, 0, 2], weeklyKm: 30, maxHr: 187, injuries: ["none"] },
      plan: [
        { weekNum: 1, days: [-6, -5, -4, -3, -2, -1, 0].map((offset) => day(offset, offset === -3 ? { ...easy, status: "done" } : {})) },
        { weekNum: 2, days: [1, 2, 3, 4, 5, 6, 7].map((offset) => day(offset, offset === 2 ? easy : {})) },
      ],
    };
    coachReviewData = null;
    currentWeek = 1;
    renderPlanView();
    showView("plan");
    switchPlanTab("week");
    return { today, next: shift(2) };
  });
  const card = page.locator("#today-training");
  const context = `${viewportName}/today-training`;
  assert.equal(await card.getAttribute("data-today-state"), "rest", `${context}: rest state`);
  await assertNoHorizontalOverflow(page, context);
  await card.screenshot({ path: resolve(screenshotDir, `${viewportName}-today-training.png`) });
  const button = card.locator("[data-today-course]");
  assert.equal(await button.getAttribute("data-today-course"), dates.next, `${context}: next course`);
  const target = await button.evaluate((element) => ({
    layout: element.offsetHeight, box: element.getBoundingClientRect().toJSON(), minHeight: getComputedStyle(element).minHeight,
    animations: document.getAnimations().length, scrollY: window.scrollY,
  }));
  // 進場動畫途中外框會量到 43.99997，所以用不受 transform 影響的版面高度。
  assert.ok(target.layout >= 44, `${context}: touch target ${JSON.stringify(target)}`);
  await button.click();
  const opened = await page.evaluate(() => ({
    week: currentWeek,
    selected: document.querySelector('.week-strip-day[aria-pressed="true"]')?.dataset.weekDay,
    visible: [...document.querySelectorAll(".week-day-panel:not([hidden])")].map((panel) => panel.dataset.weekDayPanel),
    focused: document.activeElement?.closest(".week-day-panel")?.dataset.weekDayPanel,
    today: document.querySelector("#today-training time")?.getAttribute("datetime"),
  }));
  assert.deepEqual(opened, { week: 2, selected: dates.next, visible: [dates.next], focused: dates.next, today: dates.today }, `${context}: cross-week navigation`);
  if (viewportName === "mobile") {
    await page.setViewportSize({ width: 320, height: 844 });
    await assertNoHorizontalOverflow(page, "320px/today-training");
    await page.setViewportSize({ width: 390, height: 844 });
  }
  console.log(`OK ${context} summary and cross-week navigation`);
}
await mkdir(screenshotDir, { recursive: true });

const server = startServer();
let browser;

try {
  await waitForServer(baseUrl);
  browser = await chromium.launch({ headless: true, ...(process.env.UI_LAYOUT_BROWSER_CHANNEL ? { channel: process.env.UI_LAYOUT_BROWSER_CHANNEL } : {}) });

  for (const viewport of selectedViewports) {
    const page = await browser.newPage({ viewport });
    page.on("pageerror", (error) => fail(`${viewport.name}: page error: ${error.message}`));
    if (process.env.UI_LAYOUT_RELEASE_ONLY === '1') {
      await assertMileageScope(page, viewport.name);
      await page.close();
      continue;
    }
    await page.goto(baseUrl, { waitUntil: "networkidle" });

    await assertTrainerReport(page, viewport.name);

    await assertTodayTraining(page, viewport.name);

    await assertRoutinePlan(page, viewport.name);

    await assertRoutineSafetyRegressions(page, viewport.name);

    await assertRoutineDailyVolumeCap(page, viewport.name);

    await assertRegistrationHero(page, viewport.name);

    await assertRegistrationMatchesSite(page, viewport.name);

    await assertRegistrationWorkbench(page, viewport.name);

    await page.goto(baseUrl, { waitUntil: "networkidle" });

    if (process.env.UI_LAYOUT_TRAINER_ONLY !== "1") {
      for (const panel of panels) {
        await assertPanel(page, panel, viewport.name);
      }
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      await assertSharedFavorites(page, viewport.name);
    }

    await page.close();
  }
} catch (error) {
  console.error(`FAIL ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) {
    await browser.close();
  }
  server.kill();
}
