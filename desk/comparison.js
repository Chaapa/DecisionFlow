"use strict";

const descriptions = {
  "Joint assignment":
    "Matches cases and reviewers together to minimize total expected cost.",
  "Greedy gain":
    "Takes the most valuable available case and reviewer, then repeats.",
  "Cost at risk":
    "Sends the costliest automatic decisions to reviewers in turn.",
  "Top risk": "Sends the highest fraud probabilities to reviewers in turn.",
  Uncertainty: "Reviews cases closest to a 50% fraud probability first.",
  Random: "Randomly pairs cases with available analysts using a fixed seed.",
  "Auto only": "Lets the risk model decide every case without manual review.",
};
function comparisonAt(percent) {
  const value = (curves, name) => curves[name][percent] / scale();
  const policy = value(d.curves, d.policy),
    baseline = value(d.curves, d.baseline);
  const expected = value(d.estimatedCurves, d.policy),
    other = value(d.estimatedCurves, d.baseline);
  return {
    policy,
    baseline,
    expected,
    other,
    saved: baseline - policy,
    estimate: other - expected,
  };
}
function costPanel() {
  const v = comparisonAt(d.budget);
  const limit = Math.max(1, v.policy, v.baseline, v.expected, v.other);
  const partLabels = ["Missed fraud", "False flags", "Review fees"];
  const head = `<div class="between head wraprow"><h2>Period cost <button class="help" data-help="chart" aria-label="How to read this chart">${icon("info", 14)}</button></h2>${tabButtons("curve", ["Cost", "Net savings"], curveMode)}</div>`;
  const summary = `<div class="cost-summary between pair-delta">
  <div><b class="${changeClass(v.saved)}">${diffText(v.saved, 0)}</b><span>actual savings vs ${d.baseline}</span></div>
  <div><strong>${diffText(v.estimate, 0)}</strong><span>predicted savings</span></div>
  <button data-help="chart" title="Actual savings minus predicted savings" aria-label="Savings gap · ${diffText(v.saved - v.estimate, 2)}"><strong class="${changeClass(v.saved - v.estimate)}">${diffText(v.saved - v.estimate, 0)}</strong><span>savings gap ${icon("info", 12)}</span></button></div>`;
  const bar = (n) => {
    const row = d.counts[n],
      est = row.expected / scale(),
      actual = row.total;
    const values = [
      row.fn * d.prices[0],
      row.fp * d.prices[1],
      row.review_spend,
    ];
    return `<button class="period-bar" data-help="breakdown" aria-label="Period cost for ${n} · ${formatCost(actual)} · ${formatCost(est)} predicted">
    <span class="between"><span>${seriesDot(n)} ${n}</span><span class="bar-total"><small>${formatCost(est)} predicted</small><b>${formatCost(actual)}</b></span></span>
    <span class="period-track">${values.map((v, i) => `<i style="width:${(100 * v) / limit}%;background:${bars[i]}" title="${partLabels[i]} · ${fmt(v, 2)}"></i>`).join("")}<u style="left:${(est * 100) / limit}%" title="Predicted · ${fmt(est, 2)}"></u></span>
    </button>`;
  };
  return `<section class="panel period-cost">${head}${summary}
   ${
     curveMode === "Cost"
       ? `<div class="period-bars">${currentPair().map(bar).join("")}</div>
   <div class="cost-key key">${partLabels.map((t, i) => `<span>${dot(bars[i])}${t}</span>`).join("")}<span><i class="tick-key"></i>Prediction</span></div>`
       : explain()
   }
   <div class="between panel-bottom"><button class="link" data-forecastlink="true">Prediction vs ${outcomeLabel().toLowerCase()} ${icon("down", 14)}</button>${pill("Cost breakdown", "help", "breakdown")}</div></section>`;
}
function capacityHeader() {
  return `<div class="intro focus-intro between"><div class="titleblock"><h1>Review capacity</h1>${monthTitle()}</div>
    <div class="screen-help"><b>How many cases should analysts check?</b><span>Keep the cases fixed and vary the monthly review limit from 0% to 40%. Select a point to try that limit across the dashboard. <button data-help="capacity" class="inline">What is capacity? ${icon("info", 12)}</button></span></div></div>`;
}
function capacityGuide() {
  return openModal(
    "What is review capacity?",
    `<p>Capacity is the number of applications people can check. The slider sets the maximum share of incoming cases sent for manual review each month. At ${d.budget}%, each rule has up to ${fmt(d.monthlyK)} reviews per month for ${fmt(monthlySize())} cases.</p>
    ${story("Read the curve", "Move right to allow more manual review. Moving down on the cost chart means fewer losses after review fees. A flat section means extra capacity has little effect.")}
    ${story("Choose a limit", "Compare the same rules at several limits, then select a point. The limit applies independently in each month. Staff availability can further reduce capacity. Some rules skip reviews whose expected benefit is smaller than the fee.")}
    ${story("Check the trade-off", "Compare explains two rules at one limit. Monthly shows when their results change. Use training or validation data for tuning. Keep the final test separate for evaluation.")}
    <div class="between">${navLink("Compare two strategies", 0)}${navLink("View trends", 4)}</div>`,
  );
}
function capacityTable() {
  const target = d.budget === 40 ? 35 : Math.min(d.budget + 5, 40);
  const cost = (n, p) => d.curves[n][p] / scale();
  return `<section class="panel all-rules"><div class="head between wraprow">${subhead("The effect of a different limit", `${rangeName()} · Same cases and team. Positive savings mean the ${target}% limit costs less.`)}
   <button class="link" data-cap="${target}">Try ${target}% ${icon("arrow", 14)}</button></div>
   <div class="overflow"><table class="strategy-table limits"><thead><tr><th>Strategy</th><th>How it works</th><th>Reviews at ${d.budget}%</th><th>Cost at ${d.budget}%</th><th>Cost at ${target}%</th><th>Net savings</th></tr></thead><tbody>
   ${[...d.policies]
     .sort(byCost)
     .map((n) => {
       const now = cost(n, d.budget),
         next = cost(n, target),
         diff = now - next;
       return `<tr><td><button class="rule-name row" data-rule="${n}">${seriesDot(n)}${n}${icon("right", 12)}</button></td><td>${descriptions[n]}</td>
       <td data-label="Reviews at ${d.budget}%">${fmt(d.counts[n].reviews)}</td><td data-label="Cost at ${d.budget}%">${formatCost(now)}</td><td data-label="Cost at ${target}%">${formatCost(next)}</td><td data-label="Net savings" class="${changeClass(diff)}">${diffText(diff, 0)}</td></tr>`;
     })
     .join("")}</tbody></table></div>
   <div class="caption">Total cost includes review fees and both kinds of errors. Each row compares the same strategy at two limits.</div></section>`;
}
