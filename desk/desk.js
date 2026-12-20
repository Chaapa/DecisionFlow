"use strict";

function nav() {
  return `<header><div class="shell navbar">
 <button class="brand" data-nav="0">${logo} DecisionFlow</button>
 <nav>${[0, 4, 1, 2, 3]
   .map((i) => {
     const [name, ic] = pages[i];
     return `<button data-nav="${i}" ${screen === i ? 'aria-current="page"' : ""}>${icon(ic, 16)}${name}</button>`;
   })
   .join("")}</nav>
 <div class="row sources">
 <button class="guide-button row" data-help="guide" aria-label="How it works">${icon("help", 17)}<span>How it works</span></button>
 ${modelButton()}
 <button class="team-button btn" data-help="team" aria-haspopup="dialog">${icon("team", 16)}<span>Team</span>${teamInfo[team].name}${icon("down", 14)}</button>
 </div></div></header>`;
}
function header() {
  if (screen === 1) return capacityHeader();
  if (screen === 4)
    return `<div class="intro focus-intro between"><div class="titleblock"><h1>Monthly</h1>${monthTitle()}</div><div class="period-presets">
 <button data-window="1-8" aria-pressed="${d.month === 1 && d.endMonth === 8}">All months</button><button data-window="5-8" aria-pressed="${d.month === 5 && d.endMonth === 8}">Test only</button>
 <button data-period="open">${icon("calendar", 14)} Custom range</button></div></div>`;
  const selectRule = (
    key,
    label,
    options,
    selected,
  ) => `<div class="rule-picker">
 <label for="${key}">${label}</label>
 ${select(key, label, options, selected).replace("<select", seriesDot(selected) + "<select")}
 <button class="rule-summary" data-rule="${selected}" title="How ${selected} works">${shortRule[selected]} ${icon("info", 12)}</button>
 </div>`;
  return `<div class="intro between"><div class="titleblock">
 <h1>${pages[screen][0]}</h1>
 ${monthTitle()}</div>
 <div class="pickers">
 ${selectRule("policy", "Selected strategy", d.policies, d.policy)}
 <button class="square flip" id="flip" aria-label="Swap strategies" title="Swap the selected and reference strategies">${icon("compare", 17)}</button>
 ${selectRule(
   "baseline",
   "Compare with",
   d.policies.filter((n) => n !== d.policy),
   d.baseline,
 )}
 <button class="pair-info row" data-help="pair">${icon("learn", 16)} How they differ</button>
 </div></div>`;
}
function scenarioNote() {
  if (team === "Specialized") return "";
  return `<div class="notice between"><span><b>${teamInfo[team].name}.</b> ${teamInfo[team].short}</span>${pill("Compare team setups", "help", "team")}</div>`;
}
function controls() {
  let off = d.offline >= 0;
  return `<div class="controls"><div class="budget-row"><div class="row"><label for="budget">Review limit</label><b id="percent">${d.budget}%</b></div>
 <div class="slider"><button class="step" data-step="-1" aria-label="Decrease review limit" title="Lower the limit by 1 percentage point" ${d.budget === 0 ? "disabled" : ""}>${icon("minus", 14)}</button><input type="range" min="0" max="40" step="1" value="${d.budget}" aria-label="Review limit" id="budget" style="--progress:${d.budget * 2.5}%"><button class="step" data-step="1" aria-label="Increase review limit" title="Raise the limit by 1 percentage point" ${d.budget === 40 ? "disabled" : ""}>${icon("plus", 14)}</button></div>
 <button class="review-max" data-help="limit" title="How the monthly limit works" aria-haspopup="dialog"><span id="reviewMax">${reviewMaximum(d.budget)}</span>${icon("info", 14)}</button></div>
 <div class="row tweaks">
 <button class="toggle" role="switch" aria-checked="${off}" aria-label="One analyst offline" id="toggle"><i></i>${off ? expert(d.offline) + " offline" : "One analyst offline"}</button>
 <button class="plain" data-settings="costs">${icon("tune", 16)} Shift & costs ${icon("down", 13)}</button>
 <button class="square" id="reset" aria-label="Reset" title="Restore the default team, model, period, limit, costs and strategies">${icon("reset", 16)}</button></div></div>
 ${scenarioActive() || d.prices.join(",") !== "100,10,1" ? `<div class="notice between"><div>${scenarioActive() ? `<b>${[off ? expert(d.offline) + " unavailable" : "", d.half ? "Half capacity" : ""].filter(Boolean).join(" · ")}</b> · ${fmt(sum(d.limits))} reviews available · ${d.shiftChanges} route changes vs full shift. ` : ""}Miss ${d.prices[0]} · False flag ${d.prices[1]} · Review ${d.prices[2]}</div>${scenarioActive() ? pill("See changes", "filter", "Reassigned") : ""}</div>` : ""}`;
}
function flowPanel() {
  const m = current(),
    changed = d.changed;
  let added = d.routes.filter((j, i) => j >= 0 && d.compare[i] < 0).length,
    removed = d.routes.filter((j, i) => j < 0 && d.compare[i] >= 0).length,
    swaps = changed - added - removed;
  const byBand = bandEdges.slice(1).map(() => [0, 0]);
  d.ids.forEach((v, i) => {
    const a = byBand[bandFor(i)];
    a[0] += Number(d.routes[i] >= 0);
    a[1] += Number(d.compare[i] >= 0);
  });
  const peak = byBand.reduce(
    (i, x, k) =>
      Math.abs(x[0] - x[1]) > Math.abs(byBand[i][0] - byBand[i][1]) ? k : i,
    0,
  );
  const [selected, baseline] = byBand[peak];
  const breakdown = [
    [added, "sent to review"],
    [removed, "back to the model"],
    [swaps, "switched analysts"],
  ]
    .filter((r) => r[0])
    .map(([v, n]) => fmt(v) + " " + n)
    .join(", ");
  return `<section class="panel flowpanel"><div class="between head"><h2>Where alerts go <button class="help" data-help="flow" aria-label="How are alerts routed?">${icon("info", 14)}</button></h2><button class="flow-owner" data-rule="${d.policy}">${seriesDot(d.policy)}${d.policy}</button></div>
 <div class="split-lead"><b>${fmt(m.reviews)}</b><span>of ${fmt(sum(d.limits))} available reviews used</span><button class="help" data-help="limit" aria-label="How the review limit works">${icon("info", 13)}</button></div>
 <div id="flow"></div>
 <div class="summary">${changed ? `<button class="inline" data-filter="Different">${fmt(changed)} routes changed</button> vs ${d.baseline}. ${selected !== baseline ? `In the <button class="inline" data-risk="${peak}">${bandName(peak)} risk band</button>, ${d.policy} reviews ${fmt(selected)} cases and ${d.baseline} reviews ${fmt(baseline)}.` : breakdown.charAt(0).toUpperCase() + breakdown.slice(1) + "."}` : `All routes match ${d.baseline}. ${d.k ? "Both policies use the same assignments." : "Raise the budget to allow manual review."}`}</div>
 <div class="panel-bottom between"><span class="hint">Flag threshold <b>${riskThreshold()}</b></span>${pill("Inspect alerts", "filter", "All alerts")}</div></section>`;
}
function comparison() {
  const p = d.policy,
    b = d.baseline;
  return `<section class="panel duel"><div class="row head"><h2>How these rules decide</h2><button class="link" data-help="why">Why this assignment? ${icon("right", 13)}</button></div>
 <div class="pairtext">${[p, b].map((n) => `<div><div class="row policy-title">${seriesDot(n)} ${n}</div><h3>${rules[n][0]}</h3><p>${rules[n][1]}</p></div>`).join("")}</div>
 </section>`;
}
function render(resetScroll = false) {
  const scroll = resetScroll ? 0 : $("app").scrollTop;
  let pageBody;
  if (screen === 0)
    pageBody = `<div class="two">${costPanel()}${flowPanel()}</div>${metricsStrip()}${forecastPanel()}<div class="two lower">${comparison()}${rosterPanel()}</div>`;
  if (screen === 1) pageBody = `${trends()}${capacityTable()}${budgetMatrix()}`;
  if (screen === 2) pageBody = allCases();
  if (screen === 3) pageBody = evidencePanel();
  if (screen === 4) pageBody = monthlyPage();
  $("app").innerHTML =
    `<div class="busy"></div>${nav()}<div class="shell">${header()}
 <main>${screen === 3 ? "" : controls() + scenarioNote()}${stageNote()}${pageBody}</main>
 <footer class="between"><div>DecisionFlow <span>·</span> Synthetic alerts <span>·</span> Illustrative cost units <span>·</span> Run <code>${d.run}</code> <span>·</span> Locked <code title="${d.digest}">${d.digest.slice(0, 10)}</code></div><button class="link" data-download="strategies">${icon("download", 14)} Export comparison</button></footer></div>`;
  if ($("find")) $("find").value = search;
  redraw();
  records();
  $("app").scrollTop = scroll;
  resize();
}
function redraw() {
  if ($("budget")) $("budget").oninput = (e) => setProgress(+e.target.value);

  flow();
  if (screen === 3) calibrationPlot();
  drawTrends();
  drawForecast();
}
function settings() {
  const names = ["Missed fraud", "False flag", "Manual review"];
  openModal(
    "Shift & costs",
    `<form id="settings">
 <p>All strategies get the same budget, staffing and prices. The review limit resets each month. The active range covers ${rangeName().toLowerCase()}.</p>
 <h3>Cost per event · Units</h3>
 <div class="prices">${names.map((n, i) => `<label>${n}<input type="number" step="0.01" min="0" max="1000" required aria-label="${n}" id="price${i}" value="${d.prices[i]}"></label>`).join("")}</div>
 <div class="soft" id="threshold"></div>
 <div class="between"><h3>Available reviewers</h3><label class="row"><input type="checkbox" id="half" ${d.half ? "checked" : ""}>Half capacity</label></div>
 <p>Take one analyst offline or halve the team’s capacity. The remaining analysts keep their individual limits.</p>
 <div class="grid-people">${[-1, ...d.experts.map((_, i) => i)].map((j) => `<label><input type="radio" name="offline" value="${j}" ${j === d.offline ? "checked" : ""}>${j < 0 ? "Full team" : expert(j) + " offline"}</label>`).join("")}</div>
 <div id="capacity-preview"></div><div class="between actions"><button type="button" class="btn" data-cancel="true">Cancel</button><button type="submit" class="primary">Apply changes ${icon("arrow", 15)}</button></div>
 </form>`,
  );
  const prices = () => names.map((n, i) => +$("price" + i).value);
  const preview = () => {
    const [m, f] = prices();
    const chosen = +new FormData($("settings")).get("offline");
    const caps = ($("half").checked ? d.halfLimits : d.fullLimits).map(
      (v, i) => (i === chosen ? 0 : v),
    );
    const scale = Math.max(1, ...d.fullLimits);
    $("capacity-preview").innerHTML =
      `<div class="between"><b>Available reviews</b><span>${fmt(sum(caps))} of ${fmt(d.k)} allowed</span></div><div class="shift-bars">${caps.map((v, i) => `<span>${expert(i)} <b>${v}</b><i><u style="width:${(100 * v) / scale}%"></u></i></span>`).join("")}</div>`;
    $("threshold").innerHTML =
      `Auto flag threshold <b>${m + f ? pct(f / (f + m), 2) : "Always clear"}</b>. The model flags when clearing is at least as expensive as flagging. At two zero prices it clears.<div class="threshold-track" title="Clear below the threshold and flag above it"><i style="width:${m + f ? (f / (m + f)) * 100 : 100}%"></i></div><div class="between threshold-label"><span>Clear</span><span>Flag</span></div>`;
  };
  preview();
  $("settings").oninput = preview;
  $("settings").onsubmit = (e) => {
    e.preventDefault();
    const choice = {
      prices: prices(),
      half: $("half").checked,
      offline: +new FormData(e.target).get("offline"),
    };
    modal.close();
    request(choice);
  };
}
function help(topic) {
  const m = current();
  if (topic === "limit") return reviewLimitInfo();
  if (topic === "predictions") return forecastInfo();
  if (topic === "models") return compareModels();
  if (topic === "capacity") return capacityGuide();
  if (topic === "metrics") return metricGuide();
  if (topic === "overlap") return explainSharedLines();
  if (topic === "trends") return trendsHelp();
  if (topic === "outcomes") return outcomeGuide();
  if (topic === "why") return why();
  if (topic === "use") return useGuide();
  if (topic === "model") return modelInfo();
  if (topic === "team") return teamDialog();
  if (topic === "chart") return chartGuide();
  if (topic === "pair") return pairDialog();
  if (topic === "guide") return quickGuide();
  if (topic === "slot") {
    const extra = Object.entries(d.extra).sort((a, b) => b[1] - a[1]);
    const benefit = (p, q) =>
      (d.estimatedCurves[J][d.grid.indexOf(p)] -
        d.estimatedCurves[J][d.grid.indexOf(q)]) /
      (scale() * (Math.floor((N() * q) / 100) - Math.floor((N() * p) / 100)));
    return openModal(
      "One more review for Joint assignment",
      `<p>For <b>Joint assignment</b>, raising the total cap from ${fmt(d.k)} to ${fmt(d.k + 1)} without changing analyst limits saves <b>${fmt(d.general, 2)}</b> expected units across the selected period. We allow one extra review in the month where it saves the most.</p>
 <h3>If one analyst can also take an extra case</h3>
 ${extra.length ? extra.map(([who, g]) => `<div class="extra"><span>${expert(d.experts.indexOf(who))}</span><span class="rankline"><i style="width:${(100 * g) / Math.max(extra[0][1], 1e-8)}%;background:var(--blue)"></i></span><b>${fmt(g, 2)}</b></div>`).join("") : "<p>No one can take an additional case.</p>"}
 <div class="soft">At 0–10% the optimizer saves an average of <b>${fmt(benefit(0, 10), 2)} units</b> for each additional review allowed. At 30–40% it saves <b>${fmt(benefit(30, 40), 2)}</b>. Each point rebalances individual quotas.</div><p>Offline analysts and analysts already at their maximum are excluded. These values are predictions.</p>`,
    );
  }
  if (topic === "flow")
    return openModal(
      "How routing works",
      `${story("1 · Score every alert", `The model estimates fraud probability for each of the ${fmt(N())} flagged applications. The automatic flag threshold is ${riskThreshold()}.`)}
 ${story("2 · Compare routes", rules[d.policy][1])}
 ${story("3 · Enforce the shift", `The budget allows ${fmt(d.k)} reviews and the team can handle ${fmt(sum(d.limits))}. ${d.policy} uses ${m.reviews}. The model handles the remaining ${fmt(N() - m.reviews)} cases. Compared with ${d.baseline}, ${fmt(d.routes.filter((j, i) => j >= 0 && d.compare[i] < 0).length)} enter review, ${fmt(d.routes.filter((j, i) => j < 0 && d.compare[i] >= 0).length)} return to the model and ${fmt(d.routes.filter((j, i) => j >= 0 && d.compare[i] >= 0 && j !== d.compare[i]).length)} switch analysts.`)}
 ${story("4 · Replay the recorded answers", "The replay keeps each route fixed. We check the assigned analyst’s response or the saved model decision against the simulated fraud label.")}<button class="btn" data-help="why">Why this assignment?</button>`,
    );
  if (
    topic === "cost" ||
    topic === "breakdown" ||
    topic === "errors" ||
    topic === "gap"
  ) {
    return openModal(
      "How the cost is calculated",
      `<p>Each missed fraud is a fraudulent alert cleared. A false flag is a legitimate alert flagged. A reviewed case costs its fee even if the analyst is wrong.</p>
  <div class="overflow"><table><thead><tr><th>Event</th><th>Price</th><th>${d.policy}</th><th>${d.baseline}</th><th>Savings</th></tr></thead><tbody>
  ${effects()
    .map(
      (r) =>
        `<tr><td>${r.label}</td><td>${r.price}</td><td>${fmt(r.a)}</td><td>${fmt(r.b)}</td><td class="${changeClass(r.value)}">${diffText(r.value, 2)}</td></tr>`,
    )
    .join("")}
  <tr><td><b>Total cost</b></td><td></td><td>${fmt(total(d.policy), 2)}</td><td>${fmt(total(d.baseline), 2)}</td><td><b>${diffText(total(d.baseline) - total(d.policy), 2)}</b></td></tr></tbody></table></div>
  <div class="soft">Each row shows the number of events under each rule. We multiply the count difference by its price. Total savings across ${fmt(N())} applications equal <b>${d.baseline} cost − ${d.policy} cost</b>.</div>
  <p>For ${d.policy}, the estimated cost was ${fmt(m.expected / scale(), 2)}. The actual result differs by ${diffText(m.gap / scale(), 2)} for the period. Estimates use probabilities. The replay uses recorded answers and labels. Expected errors can be fractional because we add probabilities. Calculations use unrounded values.</p>
  <p>${d.policy} miss rate among fraudulent cases <b>${actualRate(m.fnr)}</b>. False flag rate among legitimate cases <b>${actualRate(m.fpr)}</b>.</p>`,
      true,
    );
  }
}
function rule(name) {
  const point = screen === 4 ? focusPoint() : null;
  const row = point ? point.counts[name] : d.counts[name];
  const ref = point
    ? (point.counts[d.baseline].actual * point.quality.n) / 1000
    : total(d.baseline);
  const own = point ? (row.actual * point.quality.n) / 1000 : total(name);
  openModal(
    name,
    `<div class="row policy-title">${seriesDot(name)} ${rules[name][0]}</div><p>${rules[name][1]}</p>
 <div class="reading"><span>Reviews<b>${fmt(row.reviews)}</b></span><span>Missed fraud<b>${fmt(row.fn)}</b></span><span>False flags<b>${fmt(row.fp)}</b></span></div>
 <p>${outcomeLabel()} cost for ${point ? pointName(point, true) : rangeName()} is <b>${fmt(own, 2)}</b>. ${name === d.baseline ? "This is your current comparison policy." : `Savings against ${d.baseline} are <b>${diffText(ref - own, 2)}</b>. ${point ? "" : fmt(d.movement[name]) + " routes differ."}`}</p>
 <div class="row actions">${name === d.policy ? pill("Inspect period alerts", "filter", "All alerts") : `<button class="primary" data-choose="${name}">Use this policy</button>`}
 ${name === d.baseline || name === d.policy ? "" : `<button class="btn" data-base="${name}">Set as baseline</button>`}</div>`,
  );
}
function choose(n) {
  request({ policy: n, baseline: n === d.baseline ? d.policy : d.baseline });
}
function act(e) {
  const el = e.target.closest("button,[data-case],[data-rule],[data-filter]");
  if (!el || waiting || el.disabled) return;
  const x = el.closest("tr[data-case],tr[data-rule]")?.dataset || el.dataset;
  if (el.hasAttribute("type") && el.type === "submit") return;
  if (modal.open) modal.close();
  if (x.nav !== undefined) {
    screen = +x.nav;
    render(true);
    return;
  }
  if (x.model) return request({ model: x.model });
  if (x.seriesname || x.pairline || x.linegroup) {
    if (x.pairline) togglePairLine(x.pairline);
    else if (x.linegroup) toggleGroup(x.linegroup);
    else toggleSeries(x.seriesname, x.predicted === "true");
    const label = el.getAttribute("aria-label");
    render();
    if (e.detail === 0) {
      const match = [
        ...document.querySelectorAll(
          "[data-seriesname], [data-pairline], [data-linegroup]",
        ),
      ].find((btn) =>
        x.linegroup
          ? btn.dataset.linegroup === x.linegroup
          : label
            ? btn.getAttribute("aria-label") === label
            : btn.dataset.seriesname === x.seriesname,
      );
      match?.focus({ preventScroll: true });
    }
    return;
  }
  if (x.difference) {
    forecastDifference = !forecastDifference;
    render();
    return;
  }
  if (x.forecastaxis) {
    forecastAxis = x.forecastaxis;
    forecastPoint = null;
    render();
    return;
  }
  if (x.forecastlink)
    return $("forecastPanel")?.scrollIntoView({ block: "center" });
  if (x.period) return periodDialog();
  if (x.window) return applyRange(...x.window.split("-").map(Number));
  if (x.showmonth !== undefined) {
    grouping = "Months";
    periodFocus = +x.showmonth;
    render();
    return;
  }
  if (x.trendmode) {
    charts[4].mode = x.trendmode;
    if (gapMode()) monthlyDetail = "Predictions";
    render();
    return;
  }
  if (x.prediction) return predictionDetail(x.prediction);
  if (x.point !== undefined) return focusPeriod(+x.point);
  if (x.unfocus) {
    periodFocus = null;
    render();
    return;
  }
  if (x.grouping) {
    grouping = x.grouping;
    periodFocus = null;
    render();
    return;
  }
  if (x.summary || x.qualitylink) {
    monthlyDetail = x.summary || "ML metrics";
    render();
    if (x.qualitylink)
      document.querySelector(".all-rules")?.scrollIntoView({ block: "center" });
    return;
  }
  if (x.timeaxis) {
    const wasPrediction = charts[1].metric === "Predicted cost";
    charts[4] = {
      metric: wasPrediction ? "Cost" : charts[1].metric,
      visible: "All seven",
      predicted: wasPrediction ? [...d.policies] : [d.policy],
    };
    monthlyDetail = detailFor(charts[4].metric);
    screen = 4;
    periodFocus = null;
    render(true);
    return;
  }
  if (x.formula) return metricGuide(x.formula);
  if (x.details) {
    detailView = x.details;
    render();
    return;
  }
  if (x.scope) {
    charts[screen][selectionKey(charts[screen])] = x.scope;
    render();
    return;
  }
  if (x.logrule) {
    if (x.logrule === d.policy) return jumpLog(x.where);
    afterSwitch = x.where;
    return choose(x.logrule);
  }
  if (x.filter !== undefined) return jumpLog(x.filter);
  if (x.cap !== undefined) {
    const n = x.row || d.policy;
    if (+x.cap === d.budget && n === d.policy) return rule(n);
    return request({
      budget: +x.cap,
      policy: n,
      baseline: n === d.baseline ? d.policy : d.baseline,
    });
  }
  if (x.risk !== undefined) {
    filter = "All alerts";
    band = +x.risk;
    person = -1;
    page = 0;
    search = "";
    screen = 2;
    render(true);
    return;
  }
  if (x.person !== undefined) return jumpLog("All alerts", +x.person);
  if (x.stress) {
    screen = 0;
    curveMode = "Cost";
    $("app").scrollTop = 0;
    return request({
      team: "Shifted",
      model: "auto",
      month: 5,
      endMonth: 5,
      policy: J,
      baseline: C,
      budget: 10,
      half: false,
      offline: -1,
      prices: [100, 10, 1],
    });
  }
  if (x.team) {
    if (x.team !== team && teams.includes(x.team)) request({ team: x.team });
    return;
  }
  if (el.id === "flip") return choose(d.baseline);
  if (x.step)
    return request({
      budget: Math.min(40, Math.max(0, d.budget + Number(x.step))),
    });
  if (x.settings) return settings();
  if (x.rule) return rule(x.rule);
  if (x.choose) return choose(x.choose);
  if (x.base) return request({ baseline: x.base });
  if (x.help) return help(x.help);
  if (x.case !== undefined) return inspect(+x.case);
  if (x.curve) {
    curveMode = x.curve;
    forecastDifference = curveMode === "Net savings";
    forecastMetric = "Cost";
    if (screen === 0)
      detailView = curveMode === "Net savings" ? "Business" : "Outcomes";
    render();
  }
  if (x.band !== undefined) {
    search = "";
    band = band === +x.band ? -1 : +x.band;
    filter = "All alerts";
    page = 0;
    person = -1;
    render();
  }
  if (x.page) {
    page += +x.page;
    records();
  }
  if (x.download) csvDownload(x.download);
  if (el.id === "toggle") request({ offline: d.offline < 0 ? 0 : -1 });
  if (el.id === "reset") {
    curveMode = "Cost";
    charts[1] = { metric: "Cost", visible: "All seven" };
    charts[4] = { metric: "Cost per case", visible: "All seven" };
    hiddenPairLines.clear();
    forecastAxis = "Time";
    forecastDifference = false;
    forecastMetric = "Cost";
    qualityMetric = "Fraud rate";
    grouping = "Months";
    periodFocus = null;
    monthlyDetail = "Business";
    detailView = "Outcomes";
    request({
      model: "auto",
      team: "Specialized",
      month: 5,
      endMonth: 8,
      budget: 10,
      prices: [100, 10, 1],
      policy: J,
      baseline: T,
      half: false,
      offline: -1,
    });
  }
}
document.addEventListener("click", act);
document.addEventListener("keydown", (e) => {
  if (
    ["Enter", " "].includes(e.key) &&
    e.target.matches("tr[data-rule],tr[data-case]")
  ) {
    e.preventDefault();
    e.target.click();
  }
});
$("app").oninput = (e) => {
  if (e.target.id === "find") {
    page = 0;
    search = e.target.value;
    records();
  }
};
$("app").onchange = (e) => {
  const { id, value } = e.target;
  if (id === "focusPeriod") {
    periodFocus = value === "" ? null : Number(value);
    render();
    return;
  }
  if (id === "trendMetric") {
    charts[screen].metric = value;
    if (screen === 4) {
      if (fixedAtRouting(value)) charts[4].mode = "Values";
      if (monthlyDetail !== "Predictions") monthlyDetail = detailFor(value);
    }
    render();
    return;
  }
  if (id === "forecastMetric") {
    forecastMetric = value;
    render();
    return;
  }
  if (id === "qualityMetric") {
    qualityMetric = value;
    render();
    return;
  }
  if (id === "budget" && +value !== d.budget) request({ budget: +value });
  if (id === "policy") choose(value);
  if (id === "baseline") request({ baseline: value });
  if (id === "filter") {
    filter = value;
    page = 0;
    records();
  }
  if (id === "sort") {
    sortBy = value;
    page = 0;
    records();
  }
};
window.addEventListener("message", (e) => {
  // Streamlit serves this component and its parent from the same origin.
  if (
    e.source !== parent ||
    e.origin !== window.location.origin ||
    e.data?.type !== "streamlit:render" ||
    !e.data.args?.data
  )
    return;
  const a = e.data.args;
  if (waiting && waiting !== a.ack) return;
  const saved = waiting && a.file;
  const prev = d,
    last = team;
  d = a.data;
  if (!saved) forecastPoint = null;

  team = a.team;
  teams = a.teams;
  waiting = "";
  $("app").inert = false;
  $("app").setAttribute("aria-busy", "false");
  document.body.classList.remove("pending");
  if (prev) {
    if (
      last !== team ||
      prev.riskModel !== d.riskModel ||
      prev.month !== d.month ||
      prev.endMonth !== d.endMonth
    ) {
      periodFocus = null;
      band = -1;
      person = -1;
      search = "";
      filter = "Different";
    }
  }
  if (afterSwitch) {
    const next = afterSwitch;
    afterSwitch = null;
    return jumpLog(next);
  }
  if (!saved) page = 0;
  render();
  if (saved) exportResult(saved);
});
window.addEventListener("resize", () => {
  if (d) {
    redraw();
    resize();
  }
});
document.fonts.ready.then(() => {
  if (d) redraw();
});
send("componentReady", { apiVersion: 1 });
