"use strict";

function jumpLog(where = "All alerts", who = -1) {
  filter = where;
  person = who;
  search = "";
  page = 0;
  band = -1;
  screen = 2;
  sortBy = "Impact";
  render(true);
}
function getLog() {
  let ids = [];
  const pattern = search.trim().toLowerCase();
  d.ids.forEach((v, i) => {
    if (pattern && !v.toLowerCase().includes(pattern)) return;
    if (person !== -1 && d.routes[i] !== person) return;
    if (band !== -1 && bandFor(i) !== band) return;
    const r = d.routes[i];
    const include = {
      Different: r !== d.compare[i],
      Reviewed: r >= 0,
      "Auto clear": r < 0 && !d.decision[i],
      "Auto flag": r < 0 && d.decision[i],
      Errors: hasError(i),
      "Correct decisions": !hasError(i),
      "Correct clear": !d.label[i] && !d.choice[i],
      "Fraud caught": d.label[i] && d.choice[i],
      "Missed fraud": d.miss[i],
      "False flags": d.falseFlag[i],
      Reassigned: r !== d.full[i],
      "All alerts": true,
    };
    if (include[filter]) ids.push(i);
  });
  if (sortBy === "Impact")
    ids.sort((a, b) =>
      filter === "Errors" ||
      filter === "Missed fraud" ||
      filter === "False flags"
        ? gain(a) - gain(b)
        : Math.abs(gain(b)) - Math.abs(gain(a)),
    );
  if (sortBy === "Highest risk") ids.sort((a, b) => d.risk[b] - d.risk[a]);
  if (sortBy === "Lowest risk") ids.sort((a, b) => d.risk[a] - d.risk[b]);
  if (sortBy === "Alert ID")
    ids.sort((a, b) => d.ids[a].localeCompare(d.ids[b]));
  return ids;
}
function allCases() {
  const choices = [
    "All alerts",
    "Different",
    "Reviewed",
    "Auto clear",
    "Auto flag",
  ];
  if (scenarioActive()) choices.push("Reassigned");
  choices.push(
    "Errors",
    "Missed fraud",
    "False flags",
    "Correct decisions",
    "Correct clear",
    "Fraud caught",
  );
  if (!choices.includes(filter)) filter = "All alerts";
  return `${riskPlot()}
 <section class="panel ledger"><div class="head between"><div class="row"><h2>${seriesDot(d.policy)} ${d.policy} alerts</h2><span class="mono" id="matches"></span></div>
 <div class="row wraprow"><label class="find">${icon("search", 15)}<input type="search" autocomplete="off" placeholder="Find alert ID" aria-label="Find alert ID" id="find"></label>${select("filter", "Filter decisions", choices, filter)}
 ${select("sort", "Sort by", ["Impact", "Highest risk", "Lowest risk", "Alert ID"], sortBy)}
 <button class="btn" data-download="cases">${icon("download", 15)} CSV</button></div></div>
 ${band !== -1 || person !== -1 ? `<div class="row condition"><span>${band !== -1 ? "Risk " + bandName(band) : ""} ${person !== -1 ? expert(person) : ""}</span><button class="link" data-filter="All alerts">Clear filters ${icon("close", 13)}</button></div>` : ""}
 <div id="records"></div></section>`;
}
function records() {
  const target = $("records");
  if (!target) return;
  let ids = getLog(),
    size = 12;
  if (page * size >= ids.length) page = 0;
  $("matches").textContent = fmt(ids.length) + " / " + fmt(N());
  let offset = page * size;
  target.innerHTML = `<div class="overflow"><table class="case-table"><thead><tr><th>Alert ID</th><th>Risk</th>${filter === "Reassigned" ? "<th>Full shift</th>" : ""}<th>${d.baseline}</th><th>${d.policy}</th><th>Predicted cost</th><th>${outcomeLabel()} cost</th><th>Outcome</th><th>Savings</th><th></th></tr></thead>
 <tbody>${ids
   .slice(offset, offset + size)
   .map(
     (
       i,
     ) => `<tr data-case="${i}" tabindex="0"><td><button class="link">${d.ids[i]}</button><small class="log-period">M${caseMonth(i)} · W${caseWeek(i)}</small></td><td>${pct(d.risk[i], 2)}</td>${filter === "Reassigned" ? `<td>${routeTag(d.full[i], i)}</td>` : ""}<td>${routeTag(d.compare[i], i)}</td><td>${routeTag(d.routes[i], i)}</td><td>${fmt(d.planned[i], 2)}</td>
 <td>${fmt(d.cost[i], 2)}</td><td class="${hasError(i) ? "negative" : "positive"}">${outcomeText(i)}</td><td class="${changeClass(gain(i))}">${diffText(gain(i), 2)}</td><td>${icon("right", 14)}</td></tr>`,
   )
   .join("")}</tbody></table></div>
 ${ids.length ? "" : '<p class="empty">No alerts match these filters. <button class="link" data-filter="All alerts">Show all alerts</button></p>'}
 <div class="between caption"><span>${monthLabel()} · Costs and outcomes for ${d.policy}. Savings equal ${d.baseline} cost minus ${d.policy} cost.</span>
 <div class="row"><button data-page="-1" aria-label="Previous page" class="square" ${page ? "" : "disabled"}>${icon("left")}</button>
 ${page + 1} / ${Math.max(1, Math.ceil(ids.length / size))}<button data-page="1" class="square" aria-label="Next page" ${offset + size < ids.length ? "" : "disabled"}>${icon("right")}</button></div></div>`;
}
function inspect(i) {
  const j = d.routes[i],
    ref = d.compare[i],
    p = d.risk[i],
    best = Math.min(...d.review[i].filter((v, k) => d.limits[k] > 0));
  const cost = d.planned[i],
    saving = d.auto[i] - cost;
  const clear = p * d.prices[0],
    flag = (1 - p) * d.prices[1];
  let why;
  if (j < 0) {
    if (d.policy === A) why = "Auto only keeps the whole queue with the model.";
    else if (!sum(d.limits))
      why = "The team cannot take any reviews on this shift.";
    else if (best >= d.auto[i])
      why =
        "No available reviewer has a lower estimated cost than the automatic route.";
    else
      why =
        "The chosen policy used its available reviews for other alerts. An individually useful review may lose to a higher-priority case.";
  } else {
    why =
      d.policy === J
        ? `The selected review saves ${fmt(saving, 2)} units against automation in expectation. Joint assignment considers all cases together, so another person may offer a lower individual price but be needed elsewhere.`
        : rules[d.policy][1];
  }
  const components =
    j < 0
      ? `Clearing costs <b>${fmt(clear, 2)}</b> in expectation. Flagging costs <b>${fmt(flag, 2)}</b>.`
      : `<b>${fmt(d.prices[2], 2)}</b> fee + <b>${fmt(p * d.fnRisk[i][j] * d.prices[0], 2)}</b> expected misses + <b>${fmt((1 - p) * d.fpRisk[i][j] * d.prices[1], 2)}</b> expected false flags = <b>${fmt(cost, 2)} units</b>.`;
  const action = `<div class="soft"><h3 class="${hasError(i) ? "negative" : "positive"}">${outcomeText(i)} · ${fmt(d.cost[i], 2)} units</h3>
 <p>The alert was ${d.label[i] ? "fraudulent" : "legitimate"}. ${roleName(j)} ${d.choice[i] ? "flagged" : "cleared"} it. ${d.baseline} would have ${d.baselineChoice[i] ? "flagged" : "cleared"} it for ${fmt(d.baseCost[i], 2)} units.</p></div>`;
  openModal(
    "Alert " + d.ids[i],
    `<div class="reading"><span>Fraud risk<b>${pct(p, 2)}</b></span><span>Flag threshold<b>${riskThreshold()}</b></span><span>${d.policy}<b>${route(j, i)}</b></span></div>
 <p><b>Month ${caseMonth(i)} · Week ${caseWeek(i)} · ${d.months[caseMonth(i) - 1].stage}${caseMonth(i) === 4 ? (d.calibrationCases[i] ? " · Calibration" : " · Model selection") : ""}</b> · ${d.policy}</p><p>${why}</p><p>${components}</p>${action}
 <h3>Estimated alternatives</h3>
 <div class="overflow"><table><thead><tr><th>Route</th><th>Period load</th><th>Miss risk</th><th>False flag risk</th><th>Cost</th></tr></thead><tbody>
 ${[-1, ...d.experts.map((_, k) => k)].map((k) => `<tr class="${k === j ? "active" : ""}"><td>${route(k, i)} ${j === k ? "✓" : ""}</td><td>${k < 0 ? "Unlimited" : d.limits[k] ? d.loads[k] + " / " + d.limits[k] : "Unavailable"}</td><td>${k < 0 ? "—" : pct(d.fnRisk[i][k])}</td><td>${k < 0 ? "—" : pct(d.fpRisk[i][k])}</td><td>${fmt(perCase(k, i), 2)}</td></tr>`).join("")}</tbody></table></div>
 <p>Miss risk is conditional on fraud. False flag risk is conditional on a legitimate alert. Estimates include the review fee and use unrounded probabilities.</p>
 <p>${d.baseline} chose <b>${route(ref, i)}</b> at an expected cost of ${fmt(perCase(ref, i), 2)}.</p>`,
    true,
  );
}
function csvDownload(type) {
  request({
    export: { type, indices: type === "cases" ? getLog() : [] },
  });
}
function exportResult(file) {
  if (file.error)
    return openModal("Could not save CSV", `<p>${clean(file.error)}</p>`);
  openModal(
    "CSV saved locally",
    `<p><b>${fmt(file.rows)} data rows</b> · ${file.kind === "months" ? "All eight months" : (file.kind === "weeks" ? "Weekly · " : "") + monthLabel()} · ${teamInfo[team].name} · ${d.budget}% cap</p>
 <div class="command"><code>${clean(file.path)}</code></div>
 <h3>File preview</h3>
 <textarea readonly spellcheck="false" aria-label="CSV contents" id="csvtext" wrap="off"></textarea>
 <p class="sub">${file.rows > 6 ? "First six rows shown. " : ""}Forecasts and simulated results are included. Select the path above to copy it.</p>`,
    true,
  );
  $("csvtext").value = file.preview;
}
