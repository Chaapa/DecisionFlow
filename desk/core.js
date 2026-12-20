"use strict";
const $ = (id) => document.getElementById(id);
const fmt = (x, n = 0) =>
  Number(x).toLocaleString("en-US", {
    minimumFractionDigits: n,
    maximumFractionDigits: n,
  });
const pct = (x, n = 1) =>
  x == null ? "No observations" : fmt(100 * x, n) + "%";
const sign = (v, n = 1) =>
  (v < 0 ? "−" : v > 0 ? "+" : "") + fmt(Math.abs(v), n);
const J = "Joint assignment",
  T = "Top risk",
  A = "Auto only",
  C = "Cost at risk";
const paths = {
  calendar:
    "M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h1m3 0h1m3 0h.1M8 17h1m3 0h1",
  db: "M4 5c0-4 16-4 16 0s-16 4-16 0v7c0 4 16 4 16 0V5m0 7v7c0 4-16 4-16 0v-7",
  team: "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M8.5 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8 M16 4a3.5 3.5 0 0 1 0 7m2 3a5 5 0 0 1 4 5v2",
  down: "m6 9 6 6 6-6",
  right: "m9 6 6 6-6 6",
  left: "m15 6-6 6 6 6",
  close: "M5 5l14 14M19 5 5 19",
  eye: "M2 12Q12 -4 22 12Q12 28 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  lock: "M6 10V7a6 6 0 0 1 12 0v3M5 10h14v11H5zM12 14v3",
  reset: "M3 11a9 9 0 1 1 2 7M3 4v7h7",
  tune: "M3 7h3m5 0h10M3 17h10m5 0h3M6 5h5v4H6zM13 15h5v4h-5z",
  cost: "M3 6h16a2 2 0 0 1 2 2v12H4a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h12v3M21 11h-6v4h6",
  miss: "M12 3 2 20h20L12 3ZM12 9v4m0 3v.2",
  flag: "M5 21V4C10 0 14 7 20 4v10c-6 3-10-4-15 0",
  list: "M8 5H5v16h14V5h-3M8 3h8v4H8zM9 14l2 2 4-5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  info: "M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M12 11v5m0-9v.4",
  help: "M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14m0 3v.2",
  user: "M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M12 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8",
  bolt: "M13 2 4 14h7l-1 8 10-13h-8l1-7Z",
  check: "m5 12 4 4L19 6",
  compare: "M4 7h16l-4-4M20 17H4l4 4",
  clock: "M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M12 6v6l4 2",
};
const icon = (name, size = 16) =>
  `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;

Object.assign(paths, {
  desk: "M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v5H3z M14 15h7v5h-7z",
  chart: "M4 20V10m5 10V4m5 16v-6m5 6V7",
  log: "M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1",
  search: "M3 10a7 7 0 1 0 14 0 7 7 0 0 0-14 0m12 5 6 6",
  download: "M4 15v5h16v-5M12 3v12M7 10l5 5 5-5",
  go: "M5 19 19 5M6 5h13v13",
  learn: "M3 5q5-2 9 1 4-3 9-1v15q-5-2-9 0-4-2-9 0ZM12 6v14",
  flow: "M3 6h4v4H3zm14-3h4v4h-4zm0 14h4v4h-4zM7 8h2q3 0 3-2T17 5M9 8q3 0 3 6t5 5",
  plus: "M4 12h16M12 4v16",
  minus: "M4 12h16",
  trend: "M4 6l6 6 4-4 6 9m-6 0h6v-6",
  up: "m5 16 7-8 7 8",
  swap: "M3 8h17l-4-4M21 16H4l4 4",
  cost: "M3 6h18v13H3z M9 12.5a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  pin: "M5 6h14m-7 0v15M8 3h8v6H8z",
});
const logo = `<svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M1 6h11c9 0 8 20 17 20M1 16h10c9 0 9-10 18-10" stroke="#254fec" stroke-width="5"/><path d="M1 26h6c5 0 7-4 10-10 3-5 5-10 12-10" stroke="#254fec" stroke-width="5"/></svg>`;
const langs = {
  score: "Calibrated score",
  logistic: "Logistic regression",
  boost: "Histogram boosting",
  gb: "Gradient boosting",
  smoothed: "Smoothed error rates",
};
const pages = [
  ["Compare", "compare"],
  ["Review capacity", "chart"],
  ["Alert log", "log"],
  ["Data & use", "db"],
  ["Monthly", "calendar"],
];
const rules = {
  [J]: [
    "Minimize total expected cost",
    "Choose cases and reviewers together to minimize the whole queue’s expected cost. Save a specialist’s time for cases where they can make a bigger difference. Skip reviews that would cost more than they save.",
  ],
  [T]: [
    "Review the highest risks",
    "Send the applications most likely to be fraudulent to analysts first, taking turns among available reviewers. The model may already flag many of these cases correctly.",
  ],
  [A]: [
    "Let the model decide",
    "Compare the costs of clearing and flagging each alert. No analyst reviews are needed, so this line stays flat as the review limit grows.",
  ],
  [C]: [
    "Review the costliest automatic decisions",
    "Review the cases where an automatic decision could cost the most on average. These tend to be close to the flag threshold. Rotate analysts until they reach their limits.",
  ],
  Random: [
    "Randomly match cases to analysts",
    "Shuffle the cases and the reviewer order independently. The same seed makes each comparison repeatable. This desk shows one draw per budget.",
  ],
  Uncertainty: [
    "Review risks closest to 50%",
    "Pick the least certain probabilities and rotate the available analysts. This ignores how much more a miss may cost than a false flag.",
  ],
  "Greedy gain": [
    "Take the best remaining pair",
    "Choose the case and reviewer with the largest expected saving. Repeat while capacity remains and another review still saves money. An early choice can leave a later case without its best reviewer.",
  ],
};
let d,
  team,
  teams,
  waiting = "",
  screen = 0,
  afterSwitch = null,
  page = 0,
  filter = "Different",
  search = "",
  band = -1,
  person = -1,
  curveMode = "Cost",
  sortBy = "Impact";

const N = () => d.ids.length;
const scale = () => 1000 / N();
const clean = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );
const sum = (a) => a.reduce((x, y) => x + y, 0);
const dot = (color) => `<i class="dot" style="--c:${color}"></i>`;
const navLink = (label, idx) =>
  `<button class="link" data-nav="${idx}">${label} ${icon("arrow", 14)}</button>`;
const pill = (label, key, value) =>
  `<button class="link" data-${key}="${value}">${label} ${icon("arrow", 14)}</button>`;
const seriesDot = (n) => dot(d.colors[n]);
const formatCost = (x) => fmt(x, Math.abs(x) > 0 && Math.abs(x) < 100 ? 2 : 0);
const changeClass = (x) =>
  x > 0.000001 ? "positive" : x < -0.000001 ? "negative" : "neutral";
const diffText = (x, places = 1) =>
  sign(Math.abs(x) < 0.5 * 10 ** -places ? 0 : x, places);
const riskThreshold = () =>
  d.prices[0] + d.prices[1] ? pct(d.threshold, 2) : "Always clear";

const tabButtons = (key, values, selected) =>
  `<div class="tabs">${values.map((v) => `<button data-${key}="${v}" aria-pressed="${selected === v}">${v}</button>`).join("")}</div>`;
const story = (title, body) =>
  `<section class="prose"><h3>${title}</h3><p>${body}</p></section>`;
const subhead = (title, unit) =>
  `<div><h2>${title}</h2><p class="sub">${unit}</p></div>`;
const scenarioActive = () => d.offline >= 0 || d.half;
const roleName = (j) => (j < 0 ? "Model" : expert(j));
const hasError = (i) => d.miss[i] || d.falseFlag[i];
const gain = (i) => d.baseCost[i] - d.cost[i];
const actualRate = (val) => (val == null ? "No observations" : pct(val, 1));
const bars = ["#40567b", "#e7a752", "#68aaa3"];
const bandEdges = [
  0, 0.02, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.75, 1.001,
];
const bandFor = (i) => bandEdges.findIndex((v) => d.risk[i] < v) - 1;
const bandName = (i) =>
  `${fmt(bandEdges[i] * 100, Number(bandEdges[i] === 0.075))}–${fmt(Math.min(1, bandEdges[i + 1]) * 100, Number(bandEdges[i + 1] === 0.075))}%`;
const outcomeText = (i) =>
  d.miss[i]
    ? "Missed fraud"
    : d.falseFlag[i]
      ? "False flag"
      : d.label[i]
        ? "Fraud caught"
        : "Correct clear";
const send = (kind, more = {}) =>
  parent.postMessage(
    { isStreamlitMessage: true, type: "streamlit:" + kind, ...more },
    window.location.origin,
  );
const resize = () =>
  send("setFrameHeight", {
    height: Math.ceil($("app").getBoundingClientRect().height) + 1,
  });
const modal = $("modal");
function request(change) {
  if (waiting) return;
  waiting = String(Date.now());
  document.body.classList.add("pending");
  $("app").inert = true;
  $("app").setAttribute("aria-busy", "true");
  for (const control of document.querySelectorAll("select,button,input")) {
    control.disabled = true;
  }
  const value = {
    team,
    model: d.modelChoice,
    month: d.month,
    endMonth: d.endMonth,
    budget: d.budget,
    prices: d.prices,
    offline: d.offline,
    half: d.half,
    policy: d.policy,
    baseline: d.baseline,
    ...change,
    id: waiting,
  };
  send("setComponentValue", { value, dataType: "json" });
}
function select(key, label, items, current, glyph = "") {
  return `<label class="select">${glyph ? icon(glyph, 15) : ""}<select aria-label="${label}" id="${key}">${items.map((item) => `<option ${item === current ? "selected" : ""}>${clean(item)}</option>`).join("")}</select>${icon("down", 14)}</label>`;
}
const expert = (j) => d.experts[j]?.replace("standard#", "Analyst ") ?? "Auto";

const route = (j, i) =>
  j < 0 ? (d.decision[i] ? "Auto flag" : "Auto clear") : expert(j);
const routeTag = (j, i) =>
  `<span class="tag ${j >= 0 ? "person" : ""}">${route(j, i)}</span>`;
const perCase = (j, i) => (j < 0 ? d.auto[i] : d.review[i][j]);
const total = (name) => d.counts[name].total;
const current = () => d.counts[d.policy];

function openModal(title, content, wide = false) {
  modal.className = wide ? "wide" : "";
  modal.innerHTML = `<div class="between dialogtitle"><h2>${title}</h2><button aria-label="Close dialog" id="close" class="square">${icon("close", 18)}</button></div><div class="dialogbody">${content}</div>`;
  $("close").onclick = () => modal.close();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
modal.onclick = (e) => {
  if (e.target !== modal) return;
  const b = modal.getBoundingClientRect();
  if (
    e.clientX < b.left ||
    e.clientX > b.right ||
    e.clientY < b.top ||
    e.clientY > b.bottom
  )
    modal.close();
};
function why() {
  const who = (j) => (j < 0 ? "Auto" : "Analyst " + (j + 1));
  openModal(
    "Why this assignment?",
    `<p>Three illustrative alerts. Two analysts can each review one case. Review costs already include the fee.</p>
 <table><thead><tr><th>Alert</th><th>Risk</th><th>Auto</th><th>Analyst 1</th><th>Analyst 2</th></tr></thead>
 <tbody><tr><td>A</td><td>9%</td><td>9.0</td><td>2.0</td><td>3.0</td></tr>
 <tr><td>B</td><td>8%</td><td>8.0</td><td>2.5</td><td>8.5</td></tr>
 <tr><td>C</td><td>95%</td><td>0.5</td><td>1.2</td><td>1.3</td></tr></tbody></table>
 <div class="soft"><p>Greedy takes the biggest saving first, sending A to Analyst 1. That leaves no useful review for B. <b>Switching A costs 1.0 more but saves 5.5 on B.</b> At 95% risk, C is already cheap to flag automatically.</p></div>
 <table><thead><tr><th>Scenario</th><th>A</th><th>B</th><th>C</th><th>Cost</th></tr></thead><tbody>
 ${d.tutorial.map((r) => `<tr class="${r.total === 6 ? "highlight" : ""}"><td>${r.rule}</td>${r.routes.map((j) => `<td>${who(j)}</td>`).join("")}<td><b>${fmt(r.total, 1)}</b></td></tr>`).join("")}</tbody></table><small>Computed with the live solver · illustrative costs only</small>`,
  );
}
