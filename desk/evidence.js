"use strict";
function sourcePanel() {
  const t = d.training,
    first = 1;
  const title = "Synthetic bank applications";
  const desc =
    "The generator simulates applications flagged for possible fraud. Each application has a risk score and a known outcome. Only the assigned analyst’s response is used to learn from past reviews.";
  const ref = "<code>src/decisionflow/data.py</code>";
  if (!t)
    return `<section class="panel"><div class="head"><h2>${title}</h2></div><p class="copy">${desc} Training metadata is unavailable for this run.</p></section>`;
  const a = t.splits.split_sizes,
    tot = a.fit + a.select + a.calibrate + d.testTotals.n;
  const blocks = [
    ["Model fit", a.fit, "Months " + first + "–" + (first + 2), "#3b5fca"],
    ["Calibrate", a.calibrate, "Month " + (first + 3), "#84a4ff"],
    ["Select", a.select, "Month " + (first + 3), "#b9beef"],
    ["Test", d.testTotals.n, "Months 5–8", "#108270"],
  ];
  return `<section class="panel source-panel"><div class="between head">${subhead("Which alerts are we testing?", title + " · Seed " + d.seed)}<button class="link" data-help="model">Model details ${icon("right", 14)}</button></div>
 <div class="copy"><div class="big-data">${fmt(tot)} <span>synthetic alerts across eight months</span></div>
 <p>${desc}</p>
 <div class="segments" aria-hidden="true">${blocks.map(([n, v, m, c]) => `<i style="width:${(v / tot) * 100}%;background:${c}"></i>`).join("")}</div>
 <div class="splits">${blocks.map(([n, v, m, c]) => `<div><span>${dot(c)}${n}</span><b>${fmt(v)}</b><small>${m}</small></div>`).join("")}</div>
 <p>Month 5 is the original test with <b>${fmt(a.test)} alerts</b>. Months 6–8 add <b>${fmt(d.testTotals.n - a.test)} new simulated alerts</b> from the same generator. <button class="inline" data-nav="4">Monthly</button> applies the same model to all eight months. Months 1–4 show how it handles cases used in development.</p></div>
 <div class="panel-bottom between"><span class="hint">${icon("check", 15)}${t.splits.training_test_overlap} training IDs in test</span>${ref}</div></section>`;
}
function modelInfo() {
  const t = d.training;
  const fields = t.fields.map((n) => `<code>${clean(n)}</code>`).join(" ");
  openModal(
    "What the models learn",
    `<p>Each past alert has a label, one assigned reviewer and that reviewer’s decision. We can learn from that assignment only.</p>
 <div class="model-list">${[
   ["Fraud probability", t.risk],
   ["Miss if fraud", t.experts.fn],
   ["Flag if legitimate", t.experts.fp],
 ]
   .map(([k, v]) => `<div>${k}<b>${langs[v] || clean(v)}</b></div>`)
   .join("")}</div>
 <h3>Available alert features</h3><div class="fields">${fields}</div>
 <p>Calibration adjusts predicted probabilities. We use a separate set of historical alerts for model selection and hold out months 5–8 for testing. ${d.modelChoice === "auto" ? "The validation choice is active." : "You selected the risk model manually."} <button class="inline" data-help="models">Compare risk models ${icon("right", 13)}</button></p>
 <h3>How the scores become costs</h3>
 <p>The cheaper automatic action costs the smaller of risk × ${d.prices[0]} and (1 − risk) × ${d.prices[1]}. A review adds ${d.prices[2]} to the probability-weighted costs of the reviewer’s two error types.</p>
 <div class="soft">A reviewer who only saw a narrow set of cases may have unreliable estimates on other segments. Synthetic outcomes are available even for unchosen reviewers. Most production logs contain just one observed action per alert.</div>`,
    true,
  );
}
function useGuide() {
  openModal(
    "Try a queue of your own",
    `<p>Run a local batch alongside your existing process. It returns proposed routes for comparison. No external actions are taken.</p>
 <div class="command"><code>python -m decisionflow.route examples/queue.json</code></div>
 <h3>1 · Prepare a snapshot at decision time</h3>
 <p>Give each case a pseudonymous ID and calibrated risk. Supply each analyst’s estimated miss probability given fraud and false flag probability given a legitimate case. Use earlier, resolved cases to estimate these values. Keep later decisions and outcomes out of the input.</p>
 <h3>2 · Reserve review capacity</h3>
 <p>Set the review budget, individual limits and costs in the same units. The example uses two analysts who can each review one case. It sends A to analyst R2 and B to R1. The model would flag C. Total expected cost is 6 units.</p>
 <h3>3 · Compare in shadow mode</h3>
 <p>Save the time, policy version, input version, limits, route digest and proposed actions beside the actual queue. Preserve human approval, escalation and overrides. Join verified outcomes later by alert ID.</p>
 <h3>4 · Check what your logs support</h3>
 <p>Only the assigned reviewer’s response is observed in most systems. Measure coverage, waiting time, missed events and false flags by segment. Use an independently reviewed audit sample for unobserved decisions. Recheck calibration and staffing drift before any rollout.</p>
 <div class="soft">Example uses fictional data. Keep personal details out of the batch. See <code>docs/integration.md</code> for the request format, validation rules and an evaluation checklist.</div>`,
    true,
  );
}
function usagePanel() {
  return `<section class="panel use"><div class="head">${subhead("From replay to your queue", "A local trial for an existing review system")}</div>
 <div class="copy steps">${[
   [
     "Score an incoming batch",
     "Use opaque IDs, risk scores and reviewer error estimates.",
   ],
   [
     "Plan the shift",
     "Set capacity, review fees and error costs. Save proposed assignments alongside current ones.",
   ],
   [
     "Verify after resolution",
     "Join the observed outcomes by ID. Test on later periods and audit cases the old rule left unreviewed.",
   ],
 ]
   .map(
     ([n, b], i) =>
       `<div><span>0${i + 1}</span><div><h3>${n}</h3><p>${b}</p></div></div>`,
   )
   .join("")}</div>
 <div class="panel-bottom between"><button class="link" data-help="use">Try the JSON example ${icon("arrow", 15)}</button><code>examples/queue.json</code></div></section>`;
}
function calibrationPlot() {
  const host = $("calibration");
  if (!host) return;
  const rows = d.reliability,
    w = host.clientWidth,
    h = host.clientHeight;
  const top = Math.max(
    0.1,
    Math.ceil(
      10 * Math.max(...rows.flatMap((r) => [r.predicted, r.observed])),
    ) / 10,
  );
  const x = (i) => 43 + (i * (w - 62)) / (rows.length - 1),
    y = (v) => h - 25 - ((h - 48) * v) / top;
  let art = "";
  for (let n = 0; n < 5; n++) {
    let v = (top * n) / 4;
    art +=
      `<path d="M37 ${y(v)}H${w - 10}" stroke="#e1e4eb" stroke-dasharray="3 3"/>` +
      svgText(
        30,
        y(v) + 3,
        pct(v, (v * 100) % 1 > 0.01 ? 1 : 0),
        'text-anchor="end"',
      );
  }
  rows.forEach((v, i) => {
    art += svgText(x(i), h - 6, i + 1, 'text-anchor="middle"');
  });
  for (let [metric, c] of [
    ["predicted", "#254fec"],
    ["observed", "#148674"],
  ]) {
    art += `<path d="${rows.map((r, i) => (i ? "L" : "M") + x(i) + " " + y(r[metric])).join(" ")}" fill="none" stroke-width="2.2" stroke="${c}" stroke-dasharray="${metric === "predicted" ? "5 3" : "none"}"/>`;
    rows.forEach((r, i) => {
      art += `<circle cx="${x(i)}" cy="${y(r[metric])}" r="4" fill="${c}" stroke="white" stroke-width="1.5"/>`;
    });
  }
  rows.forEach((r, i) => {
    art += `<rect fill="transparent" x="${x(i) - 15}" width="30" height="${h}"><title>Group ${i + 1} · ${r.n} alerts · Estimated ${pct(r.predicted)} · Observed ${pct(r.observed)}</title></rect>`;
  });
  host.innerHTML = `<svg width="${w}" height="${h}" font-size="10.8" fill="#626c80" role="img" aria-label="Predicted vs observed fraud rate by risk decile">${art}</svg>`;
}
function calibrationPanel() {
  const q = d.quality;
  const worst = d.reliability.reduce((a, b) =>
    Math.abs(a.observed - a.predicted) > Math.abs(b.observed - b.predicted)
      ? a
      : b,
  );
  return `<section class="panel"><div class="head between">${subhead("Does predicted risk match the outcome?", "Fraud rate by risk group · Lowest to highest")}</div>
 <div class="key"><span>${dot("#254fec")}Estimated</span><span>${dot("#148674")}Observed</span></div>
 <div id="calibration"></div>
 <div class="caption">Each group contains about ${fmt(N() / 10)} alerts. The largest gap is in group ${d.reliability.indexOf(worst) + 1}, with ${pct(worst.predicted)} predicted and ${pct(worst.observed)} observed.</div>
 <div class="panel-bottom between"><span>${fmt(q.positives)} fraud cases · ${pct(q.positives / N())}</span><span title="Mean squared probability error. Lower is better.">Brier ${fmt(q.brier, 3)}</span><span title="Average precision">AP ${q.pr_auc === null ? "—" : fmt(q.pr_auc, 3)}</span></div></section>`;
}
function teamPanel() {
  const rows = d.teamComparison,
    highest = Math.max(
      1,
      ...teams.flatMap((t) => [rows[t].expected, rows[t].actual || 0]),
    );
  const bar = (n, color) =>
    `<div class="team-bar"><span><i style="width:${(100 * n) / highest}%;background:${color}"></i></span><b>${formatCost(n)}</b></div>`;
  return `<section class="panel team-panel">
 <div class="head between wraprow">${subhead("Same applications, different reviewer skills", monthLabel() + " · " + d.policy + " · " + d.budget + "% review budget · Cost per 1,000 applications")}
 <div class="key"><span>${dot("#254fec")}Predicted</span><span>${dot("#108270")}${outcomeLabel()} results</span></div></div>
 <div class="copy">
 ${teams.map((k) => `<button class="team-row" data-team="${k}" aria-pressed="${k === team}"><span class="team-name">${teamInfo[k].name} ${k === team ? icon("check", 15) : ""}</span><span class="team-description">${teamInfo[k].short}</span><div>${bar(rows[k].expected, "#254fec")}${bar(rows[k].actual, "#108270")}</div></button>`).join("")}
 </div>
 <div class="panel-bottom between"><span class="hint">Specialists and Changed specialties share the same history. Their predictions match because specialties change at the start of month 5.</span>
 ${pill("Team details", "help", "team")}</div>
 </section>`;
}
function evidencePanel() {
  const caution = `<section class="panel"><div class="head"><h2>What the replay can tell us</h2></div><div class="copy"><p>All rules face the same preselected alerts. A simulated answer exists for every eligible analyst, so we can replay other assignments on those cases.</p><p><b>What stays unknown</b></p><p>The data cannot establish savings for a live operation, individual employee performance, or fraud rates for the entire application stream. Prices are illustrative units. Review delays, missing outcomes and policy changes can alter results.</p></div>
 <div class="panel-bottom between">${navLink("Compare routing rules", 1)}${teams.includes("Shifted") ? pill("Try changed specialties at 10%", "stress", 1) : ""}</div></section>`;
  return `<div class="two">${sourcePanel()}${usagePanel()}</div>
 ${teamPanel()}
 <div class="two">${calibrationPanel()}${caution}</div>
`;
}
