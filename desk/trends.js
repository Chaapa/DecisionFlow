"use strict";
const success = (row) => N() - row.fn - row.fp;
const currentPair = () => [d.policy, d.baseline];
const comparisonCell = (name, filterName, v, detail = "", prefix = "") =>
  `<button data-logrule="${name}" data-where="${filterName}" title="Open ${name} · ${filterName}" aria-label="${prefix}${name} · ${filterName} · ${v}">${v}${detail ? `<small>${detail}</small>` : ""}</button>`;
function outcomeGrid() {
  const columns = [
    "Strategy",
    "Correct",
    "Missed fraud",
    "False flags",
    "Reviews",
    "Cost",
  ];
  return `<div class="paired-grid table-labels">${columns.map((t, i) => `<span>${i === 0 ? outcomeLabel() + " · " + shortRange() : t}</span>`).join("")}</div>
 ${currentPair()
   .map((n) => {
     const m = d.counts[n],
       matched = success(m);
     return `<div class="paired-grid nums">
 <button class="rule-name" data-rule="${n}">${seriesDot(n)}${n}${icon("right", 12)}</button>
 ${comparisonCell(n, "Correct decisions", fmt(matched), pct(matched / N()))}
 ${comparisonCell(n, "Missed fraud", fmt(m.fn))}
 ${comparisonCell(n, "False flags", fmt(m.fp))}
 ${comparisonCell(n, "Reviewed", fmt(m.reviews))}
 <button data-help="breakdown" aria-label="Cost breakdown for ${n} · ${formatCost(m.total)}">${formatCost(m.total)}</button></div>`;
   })
   .join("")}`;
}
function outcomeGuide() {
  const units = (v) => v + (v === 1 ? " unit" : " units");
  const label = outcomeLabel();
  return openModal(
    "Reading the two rows",
    `<p>Each row is one complete plan for the same ${fmt(N())} applications in ${monthLabel()}. Each rule gets up to ${d.k} reviews. Choose any count to open that strategy’s matching alerts. Choosing the second row makes it the selected strategy in the log.</p>
 ${story("Correct decisions", "A fraudulent application was flagged or a legitimate one was cleared. Accuracy divides all correct decisions by all applications.")}
 ${story("Missed fraud", "A fraudulent application was cleared. Each miss costs " + units(d.prices[0]) + ".")}
 ${story("False flags", "A legitimate application was flagged. Each false flag costs " + units(d.prices[1]) + ".")}
 <div class="overflow"><table><thead><tr><th>Strategy</th><th>Predicted misses</th><th>Predicted false flags</th><th>${label} cost</th></tr></thead><tbody>
 ${currentPair()
   .map(
     (n) =>
       `<tr><td>${seriesDot(n)} ${n}</td><td>${fmt(d.predicted[n].fn, 1)}</td><td>${fmt(d.predicted[n].fp, 1)}</td><td>${fmt(total(n), 2)}</td></tr>`,
   )
   .join("")}</tbody></table></div>
 <p>Every review adds ${units(d.prices[2])}. Savings for the selected pair equal ${d.baseline} cost minus ${d.policy} cost. Swapping the strategies reverses the sign.</p>
 <div class="between wraprow">${pill("How they differ", "help", "pair")}${navLink("Compare all strategies", 1)}</div>`,
    true,
  );
}
const charts = {
  1: { metric: "Cost", visible: "All seven" },
  4: { metric: "Cost per case", visible: "All seven" },
};
const traceLabel = (name, predicted) =>
  predicted ? name + " · Predicted" : name;
function traceButton(
  name,
  predicted,
  visible,
  value,
  pairKey,
  color = d.colors[name],
) {
  const label = traceLabel(name, predicted);
  const target = pairKey
    ? `data-pairline="${pairKey}"`
    : `data-seriesname="${name}"`;
  return `<button class="series-toggle trace-toggle" ${target} data-predicted="${predicted}" aria-pressed="${visible}" aria-label="${predicted ? label : label + " · Actual"}" title="Show or hide ${label}" style="--series:${color}">
    <span><i>${icon("check", 11)}</i><span>${label}</span></span>${value == null ? "" : `<b>${value}</b>`}
  </button>`;
}
const selectionKey = (state) =>
  state !== charts[4]
    ? "visible"
    : gapMode()
      ? "gaps"
      : fixedAtRouting(state.metric)
        ? "planned"
        : "visible";
function shownSeries(state) {
  const selection = state[selectionKey(state)] ?? "All seven";
  if (selection === "Selected pair") return currentPair();
  return selection === "All seven" ? d.policies : selection;
}
function toggleSeries(name, predicted = false) {
  const state = charts[screen];
  const which = predicted ? forecastNames() : shownSeries(state);
  const next = which.includes(name)
    ? which.filter((n) => n !== name)
    : [...which, name];
  // In Values the user can leave only forecasts, only actuals or any mix.
  if (predicted) state.predicted = next;
  else
    state[selectionKey(state)] =
      next.length === d.policies.length ||
      (!next.length && (screen !== 4 || !pairedLines()))
        ? "All seven"
        : next;
}
function toggleGroup(group) {
  const state = charts[4];
  const which = group === "predicted" ? forecastNames() : shownSeries(state);
  state[group] = which.length === d.policies.length ? [] : [...d.policies];
}
function trendSeries(state, monthly, points) {
  const key = state.metric;
  const rows = shownSeries(state).map((n) => ({
    n,
    predicted: false,
    values: points.map((_, i) => trendValue(n, i, key, monthly)),
  }));
  if (monthly)
    for (const n of forecastNames()) {
      rows.push({
        n,
        predicted: true,
        values: points.map((p) => periodComparison(p, n, key).predicted),
      });
    }
  return rows;
}
function overlaps() {
  const monthly = screen === 4;
  const groups = new Map();
  for (const row of trendSeries(
    charts[screen],
    monthly,
    monthly ? chartMonths() : d.grid,
  )) {
    if (row.values.every((v) => v == null)) continue;
    const signature = JSON.stringify(row.values.map((v) => v?.toFixed(7)));
    if (!groups.has(signature)) groups.set(signature, []);
    groups.get(signature).push(row);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
function sharedLines() {
  const groups = overlaps();
  if (!groups.length) return "";
  const label =
    groups.length === 1
      ? `${groups[0].length} lines overlap`
      : `${groups.length} sets of matching lines`;
  return `<button class="inline" data-help="overlap">${label} ${icon("info", 12)}</button>`;
}
function explainSharedLines() {
  const across =
    screen === 4 ? "the displayed periods" : "all 41 budget levels";
  const metric = charts[screen].metric;
  return openModal(
    "Why do lines overlap?",
    `<p>These lines have the same ${screen === 4 && gapMode() ? "forecast gap" : "value"} for <b>${metric.toLowerCase()}</b> across ${across}. The lines sit on top of each other.</p>
 ${overlaps()
   .map(
     (lines) =>
       `<div class="soft">${lines.map(({ n, predicted }) => `<div class="row policy-title">${seriesDot(n)} ${traceLabel(n, predicted)}</div>`).join("")}</div>`,
   )
   .join("")}
 <p>${metric === "Reviews" ? "Several rules can reach the same review limit even when they choose completely different applications." : "Two rules can reach the same total even when they route different applications."} Hover over a name to isolate its line, or choose another metric.</p>
 <div class="between wraprow">${pill("How the selected pair differs", "help", "pair")}${navLink("Check the alert log", 2)}</div>`,
  );
}

const plotPeriod = () => selectedPeriod() ?? chartMonths().length - 1;
function focusPeriod(index) {
  periodFocus = index === periodFocus ? null : index;
  render();
}
function timeAxis() {
  const weekly = grouping === "Weeks";
  return `<div class="months-row ${monthCount() > 5 ? "crowded" : ""}" style="--periods:${monthCount()}">${selectedMonths()
    .map((m, i) => {
      const selected = focusPoint()?.month === m.month;
      return `<button data-${weekly ? "showmonth" : "point"}="${i}" aria-label="${weekly ? "Show all of " : ""}Month ${m.month} · ${m.stage}" aria-pressed="${selected}" class="stage-${m.stage}"><span>${weekly || monthCount() > 5 ? "M" + m.month : "Month " + m.month}</span><small>${m.stage === "Test" ? "Test" : m.stage === "Training" ? "Train" : "Val"}</small></button>`;
    })
    .join("")}</div>`;
}
function trends() {
  const monthly = screen === 4,
    state = charts[screen],
    metric = state.metric;
  const names = shownSeries(state),
    pos = monthly ? plotPeriod() : d.budget;
  const values = (n) => trendValue(n, pos, metric, monthly);
  const order = [...d.policies].sort(
    (a, b) =>
      Number(values(a) == null) - Number(values(b) == null) ||
      (higherBetter(metric) ? -1 : 1) * (values(a) - values(b)) ||
      Number(b === d.policy) - Number(a === d.policy),
  );
  const weekly = grouping === "Weeks";
  const caption = monthly
    ? weekly
      ? "Performance by week"
      : "Performance by month"
    : "Results by review limit";
  const selectors = monthly
    ? tabButtons("grouping", ["Months", "Weeks"], grouping)
    : tabButtons("scope", ["All seven", "Selected pair"], state.visible);
  return `<section class="panel trend-card ${monthly ? "with-predictions" : ""}">
 <div class="head between wraprow"><div><h2>${caption}<button class="help" data-help="${monthly ? "trends" : "capacity"}" aria-label="About this comparison">${icon("info", 14)}</button></h2>
 <p class="sub">${monthly && weekly ? "4 simulated weeks per month · Monthly limits stay fixed" : trendNote(metric)}</p></div>
 <div class="row plot-actions">${metricSelector(metric)}${selectors}</div></div>
 ${
   monthly
     ? `<div class="period-tools between">${monthlySettings()}
 <button class="link" data-download="${weekly ? "weeks" : "periods"}">${icon("download", 14)} ${weekly ? "Weekly" : "Monthly"} CSV</button></div>`
     : ""
 }
 <div class="trends-body"><div class="trend-target">
 <div class="trend-lines" id="trendLines"></div>${monthly ? timeAxis() : ""}</div>
 ${
   monthly
     ? monthlyKey(order, names, pos, metric)
     : `<aside class="series-key"><div class="between series-title"><span id="trendPeriod">${d.budget + "% limit"}</span><b>${metric}</b></div>
 ${order.map((n) => `<button class="series-toggle" data-seriesname="${n}" aria-pressed="${names.includes(n)}" title="Show or hide ${n}"><span><i style="--series:${d.colors[n]}">${icon("check", 11)}</i>${n}</span><b>${trendFormat(values(n), metric)}</b></button>`).join("")}</aside>`
 }</div>
 <div class="between panel-bottom wraprow"><span class="hint">${monthly ? `${fmt(d.monthlyK)} reviews allowed per month. Choose a point for details.` : "Select a point to change the monthly limit."} Select a name to show or hide its line. ${sharedLines()}</span>
 ${monthly ? (!pairedLines() && names.length !== d.policies.length ? pill("Show all seven", "scope", "All seven") : pill("How to read this", "help", "trends")) : pill("View over time", "timeaxis", "months")}</div></section>`;
}
function drawTrends() {
  const host = $("trendLines");
  if (!host || !host.clientWidth) return;
  const monthly = screen === 4,
    state = charts[screen],
    key = state.metric;
  const active = monthly ? plotPeriod() : d.budget;
  const w = host.clientWidth,
    h = host.clientHeight,
    points = monthly ? chartMonths() : d.grid;
  const gaps = monthly && gapMode();
  const rows = trendSeries(state, monthly, points);
  if (!rows.length) {
    host.innerHTML = `<div class="empty-trend"><b>No lines selected</b><span>Choose an actual or predicted line in the legend.</span></div>`;
    return;
  }
  const all = rows.flatMap((r) => r.values).filter((v) => v != null);
  if (!all.length) {
    host.innerHTML = `<div class="empty-trend"><b>${key} is undefined</b><span>${key === "Review ROI" ? "No review fees were paid. Choose a rule with paid reviews or change the budget or fee." : key === "Net per review" ? "No applications were reviewed. Choose another strategy or raise the review budget." : "No eligible cases in this selection."}</span></div>`;
    return;
  }
  let lo = Math.min(...all),
    hi = Math.max(...all);
  if (signedMetric(key) || gaps) {
    lo = Math.min(0, lo);
    hi = Math.max(0, hi);
  }
  if (hi - lo < 0.001) {
    lo = signedMetric(key) || gaps ? lo - 1 : Math.max(0, lo - 1);
    hi = lo + 2;
  }
  const raw = (hi - lo) / 4,
    scale = 10 ** Math.floor(Math.log10(raw));
  const step =
    ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].find(
      (v) => v * scale >= raw,
    ) || 10) * scale;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const l =
      key === "Review ROI" || gaps
        ? Math.max(
            50,
            fmt(-Math.max(Math.abs(lo), Math.abs(hi))).length * 6.4 + 19,
          )
        : 48,
    r = w - (monthly ? 5 : 21),
    t = 15,
    weekTicks =
      monthly && grouping === "Weeks" && (r - l) / points.length >= 15,
    b = h - (monthly ? (weekTicks ? 24 : 7) : 29);
  const monthButtons = host.parentElement.querySelector(".months-row");
  if (monthButtons) monthButtons.style.marginLeft = l + "px";
  const x = (i) =>
    monthly
      ? l + ((i + 0.5) * (r - l)) / points.length
      : l + (i * (r - l)) / 40;
  const y = (v) => b - ((v - lo) / (hi - lo)) * (b - t);
  const tx = (cx, cy, v, align = "end") =>
    svgText(cx, cy, v, `text-anchor="${align}"`);
  let svg = "";
  if (monthly) {
    const stepX = (r - l) / monthCount();
    selectedMonths().forEach((m, i) => {
      const fill =
        m.stage === "Training"
          ? "#f5f7fc"
          : m.stage === "Validation"
            ? "#faf6ef"
            : "#edf8f4";
      svg += `<rect x="${l + i * stepX + 1}" y="${t}" width="${stepX - 2}" height="${b - t}" fill="${fill}" rx="4"/>`;
    });
  }
  for (let i = 0; i <= Math.round((hi - lo) / step); i++) {
    const v = lo + i * step;
    const label =
      Math.abs(v) >= 10000 && !rateMetric(key)
        ? Number((v / 1000).toFixed(2)) + "k"
        : fmt(
            v,
            Number.isInteger(step) ? 0 : Number.isInteger(step * 10) ? 1 : 2,
          );
    svg +=
      `<path d="M${l} ${y(v)}H${r}" stroke="${Math.abs(v) < 1e-6 ? "#9ca8b8" : "#dce1e8"}" stroke-dasharray="${Math.abs(v) < 1e-6 ? "none" : "3 4"}"/>` +
      tx(
        l - 6,
        y(v) + 3.6,
        label + (rateMetric(key) ? (gaps ? " pp" : "%") : ""),
      );
  }
  if (weekTicks)
    points.forEach((point, i) => {
      svg += tx(
        x(i),
        h - 6,
        ((r - l) / points.length < 20 ? "" : "W") + point.week,
        "middle",
      );
    });
  if (!monthly)
    for (let i = 0; i <= 40; i += w < 490 ? 10 : 5)
      svg += tx(x(i), h - 7, i + "%", "middle");
  svg += `<path d="M${x(active)} ${t - 6}V${b + 4}" stroke="#262f3e" stroke-dasharray="3 3" opacity=".8"/>`;
  // Paint selected strategies last within each type. Forecasts have hollow markers.
  const rank = (n) => (n === d.policy ? 2 : n === d.baseline ? 1 : 0);
  rows.sort(
    (a, b) =>
      Number(a.predicted) - Number(b.predicted) || rank(a.n) - rank(b.n),
  );
  const linePath = (values) =>
    values
      .map((v, i) =>
        v == null
          ? ""
          : `${!i || values[i - 1] == null ? "M" : "L"}${x(i)} ${y(v)}`,
      )
      .join(" ");
  const markerStyle = (n, predicted) =>
    predicted
      ? `fill="white" stroke="${d.colors[n]}" stroke-width="1.8"`
      : `fill="${d.colors[n]}" stroke="white" stroke-width="1.5"`;
  for (const { n, predicted, values } of rows) {
    const style = predicted
      ? 'stroke-dasharray="5 5" stroke-width="2.1"'
      : `stroke-linecap="round" stroke-width="${rank(n) ? 2.7 : 2}"`;
    svg += `<g data-trace="${traceLabel(n, predicted)}" class="trace${predicted ? " forecast-trace" : ""}">
      <path d="${linePath(values)}" fill="none" stroke="${d.colors[n]}" stroke-linejoin="round" ${style}/>
      ${values.map((v, i) => (v == null || (!monthly && i !== active) ? "" : `<circle cx="${x(i)}" cy="${y(v)}" r="${i === active ? (predicted ? 4.3 : 4.7) : points.length > 12 ? 2.45 : 3.4}" ${markerStyle(n, predicted)}/>`)).join("")}</g>`;
  }
  svg += `<g id="trendMarker" style="display:none"><path d="M0 ${t}V${b}" stroke="#55657d" stroke-width="1.1"/>${rows.map(({ n, predicted }) => `<circle r="4" ${markerStyle(n, predicted)}/>`).join("")}</g>`;
  const title = `${gaps ? "Gap in " : ""}${key} by ${monthly ? (grouping === "Weeks" ? "week" : "month") : "review limit"} · ${rows.length} ${rows.length === 1 ? "line" : "lines"}. ${rows.map(({ n, predicted, values }) => traceLabel(n, predicted) + " " + (predicted ? predictionText(values[active], key) : gaps ? gapText(values[active], key) : trendFormat(values[active], key))).join(", ")}`;
  host.innerHTML = `<svg role="img" aria-label="${title}" width="${w}" height="${h}" fill="#687182" font-size="10.8" viewBox="0 0 ${w} ${h}">${svg}</svg>`;
  const chart = host.firstElementChild,
    marker = $("trendMarker"),
    labels = [...document.querySelectorAll(".series-toggle")];
  function point(e) {
    const px = (e.clientX - chart.getBoundingClientRect().left - l) / (r - l);
    return Math.max(
      0,
      Math.min(
        points.length - 1,
        monthly ? Math.floor(px * points.length) : Math.round(px * 40),
      ),
    );
  }
  const gapCells = [...document.querySelectorAll(".trace-pair [data-gap]")];
  function show(i) {
    marker.style.display = i === active ? "none" : "";
    marker.setAttribute("transform", `translate(${x(i)},0)`);
    marker.querySelectorAll("circle").forEach((el, k) => {
      const v = rows[k].values[i];
      el.style.display = v == null ? "none" : "";
      if (v != null) el.setAttribute("cy", y(v));
    });
    $("trendPeriod").textContent = monthly
      ? pointName(points[i], true)
      : i + "% limit";
    labels.forEach((button) => {
      const name = button.dataset.seriesname;
      if (monthly && pairedLines()) {
        const row = periodComparison(points[i], name, key);
        button.querySelector("b").textContent =
          button.dataset.predicted === "true"
            ? predictionText(row.predicted, key)
            : trendFormat(row.actual, key);
      } else if (monthly)
        button.querySelector(".legend-numbers").innerHTML = legendNumbers(
          points[i],
          name,
          key,
        );
      else
        button.querySelector("b").textContent = trendFormat(
          trendValue(name, i, key, false),
          key,
        );
    });
    for (const cell of gapCells) {
      const { gap } = periodComparison(points[i], cell.dataset.gap, key);
      cell.textContent = gapText(gap, key, true);
      cell.className = gapColor(gap, key);
    }
  }
  if (!monthly && $("budget")) {
    const slider = $("budget"),
      base = slider.oninput;
    slider.oninput = (e) => {
      if (base) base(e);
      show(+slider.value);
    };
  }
  chart.onpointermove = (e) => show(point(e));
  chart.onpointerleave = () => show(active);
  chart.onclick = (e) => {
    const i = point(e);
    if (monthly) focusPeriod(i);
    else if (i !== active) request({ budget: i });
  };
  const traces = [...chart.querySelectorAll(".trace")];
  const highlight = (n) => {
    const visible = n && traces.some((trace) => trace.dataset.trace === n);
    for (const trace of traces) {
      const chosen = trace.dataset.trace === n;
      trace.style.opacity = visible && !chosen ? ".12" : "1";
      if (!visible || chosen) chart.insertBefore(trace, marker);
    }
  };
  labels.forEach((btn) => {
    const emphasize = () =>
      highlight(
        traceLabel(btn.dataset.seriesname, btn.dataset.predicted === "true"),
      );
    btn.onpointerenter = (e) => {
      if (e.pointerType === "mouse") emphasize();
    };
    btn.onfocus = () => {
      if (btn.matches(":focus-visible")) emphasize();
    };
    btn.onpointerleave = btn.onblur = () => highlight(null);
  });
}

function trendsHelp() {
  return openModal(
    "Reading the time chart",
    `<p>Each color follows one strategy. Solid lines show actual results and dashed lines show forecasts for those same decisions. Each strategy has two independent lines. Select its name to toggle the actual result or its name with “Predicted” to toggle the forecast. Use Actual and Predicted above the chart to show or hide a whole group. All rules see the same applications with the same monthly limits and prices. The values beside the chart show the latest point until you hover or select another.</p>
 ${story("Gaps · Actual minus predicted", "Zero means the result matched the forecast. A positive cost gap means spending exceeded the prediction. Positive savings gaps mean the strategy saved more than predicted. The legend uses percentage points (pp) for differences between rates.")}
 ${story("Expected outcomes", "The model predicts fraud and analyst error probabilities before scoring the decisions. Predicted F1 and other rates use expected counts. The number of reviews and the fee total are already fixed. Open Predictions below the chart to see the figures for all seven strategies.")}
 ${story("Inspect a shorter period", "Select a point for the seven results below. Choose Entire period to combine the counts and costs again. The calendar at the top changes the range on all pages.")}
 ${story("Simulated weeks", "Each month contains four consecutive groups of applications in queue order. There are no calendar dates. We keep the original monthly assignments, so workloads can vary from week to week.")}
 ${story("Training and validation", "Months 1–3 supplied training cases. Month 4 adjusted probabilities and helped select the model.")}
 ${story("Test months", "Month 5 is the original test. Months 6–8 are fresh simulations from the same generator. The model was fixed before all four.")}
 <div class="between">${navLink("Review capacity", 1)}${navLink("Data & use", 3)}</div>`,
  );
}

function modelSummary() {
  const scope = focusPoint() || wholePeriod(),
    q = scope.quality;
  const cells = [
    ["Observed fraud", pct(q.positives / q.n)],
    ["Mean predicted risk", pct(scope.meanRisk)],
    ["Brier score", fmt(q.brier, 4)],
    ["Average precision", q.pr_auc == null ? "—" : fmt(q.pr_auc, 3)],
  ];
  return `<section class="panel model-about"><div class="head">${subhead("Model quality · All strategies", `${focusPoint() ? pointName(scope, true) : rangeName()} · ${fmt(q.n)} incoming applications`)}</div>
 <div class="summary">Every strategy starts with the same probabilities from <b>${langs[d.riskModel]}</b>. We compare these predictions with the true simulated labels <b>before routing</b>.</div>
 <div class="model-stats">${cells.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>
 <div class="summary">The simulation contains <b>${fmt(q.positives)} fraud cases</b>. The model estimated ${fmt(scope.meanRisk * q.n, 1)}. For decisions after manual review, see <button class="inline" data-qualitylink="ml">ML metrics ↑</button>.</div>
 <div class="panel-bottom between">${pill("Model details", "help", "model")}${pill("Compare models", "help", "models")}</div></section>`;
}
let qualityMetric = "Fraud rate";
function modelTrend() {
  const key = qualityMetric,
    showRisk = key === "Fraud rate";
  const series = chartMonths().map((m) => {
    const q = m.quality;
    if (showRisk) return [q.positives / q.n, m.meanRisk];
    return [key === "Brier score" ? q.brier : q.pr_auc];
  });
  const f = (v) =>
    v == null ? "—" : showRisk ? pct(v) : fmt(v, key === "Brier score" ? 4 : 3);
  const maximum =
    Math.max(0.0001, ...series.flat().filter((x) => x != null)) * 1.12;
  const note = showRisk
    ? "The bar shows the share of actual fraud. The dark tick marks the mean predicted risk."
    : key === "Brier score"
      ? "Mean squared error of the fraud probabilities. Lower values are better."
      : "Average precision measures how well the model ranks fraud above legitimate applications. Higher is better.";
  return `<section class="panel quality-trend"><div class="head between wraprow"><h2>Risk estimates over time</h2>${select("qualityMetric", "Model metric", ["Fraud rate", "Brier score", "Average precision"], key)}</div>
 <p class="summary">${note}</p>
 <div class="quality-rows">
 <div class="quality-head"><span>Period</span><span></span><span>${showRisk ? "Actual" : "Score"}</span>${showRisk ? "<span>Predicted</span>" : ""}</div>
 ${chartMonths()
   .map((m, i) => {
     const [val, est] = series[i];
     return `<button data-point="${i}" aria-pressed="${i === periodFocus}" aria-label="View metrics for ${pointName(m, true)}" class="stage-${m.stage}"><span>${pointName(m, true)}</span>
   <span class="quality-meter"><i style="background:var(--stage);width:${(val / maximum) * 100}%"></i>${showRisk ? `<u style="left:${(est / maximum) * 100}%"></u>` : ""}</span><b>${f(val)}</b>${showRisk ? `<span>${f(est)}</span>` : ""}</button>`;
   })
   .join("")}</div>
 <div class="panel-bottom between"><span class="hint">These scores apply to every strategy.</span>${pill("Select period", "period", "open")}</div></section>`;
}
function validationDetails() {
  const groups = d.months[3].validation;
  return `<section class="panel val-detail"><div class="between head wraprow">${subhead("Inside validation · Month 4", "The two groups contain different applications from the same month.")}<button class="link" data-help="trends">How the data is split ${icon("right", 13)}</button></div>
 <div class="overflow"><table><thead><tr><th>Purpose</th><th>Applications</th><th>Fraud</th><th>Mean risk</th><th>Fraud rate</th><th>Brier score</th><th>Avg. precision</th></tr></thead>
 <tbody>${groups.map((g) => `<tr><td>${g.label}</td><td>${fmt(g.n)}</td><td>${fmt(g.positives)}</td><td>${pct(g.meanRisk)}</td><td>${pct(g.positives / g.n)}</td><td>${fmt(g.brier, 4)}</td><td>${g.pr_auc == null ? "—" : fmt(g.pr_auc, 3)}</td></tr>`).join("")}</tbody></table></div>
 <div class="caption">Calibration adjusts the probabilities. Model selection compares candidates. Neither group is part of the final test.</div></section>`;
}
function monthlyPage() {
  return `${trends()}${allMetrics()}<div class="two month-details">${modelSummary()}${modelTrend()}</div>${d.month <= 4 && d.endMonth >= 4 ? validationDetails() : ""}
 <section class="panel month-foot"><div class="between head wraprow">${subhead("One model across eight months", "M1–3 trained the model. M4 calibrated and selected it. M5 is the original test. M6–8 are new synthetic samples.")}${pill("How to read this", "help", "trends")}</div></section>`;
}
