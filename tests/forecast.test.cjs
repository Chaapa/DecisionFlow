// Optional chart regression checks. Run with node --test tests/forecast.test.cjs.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = (name) =>
  fs.readFileSync(path.resolve(__dirname, "../desk", name), "utf8");
const code = [source("trends.js"), source("forecast.js")].join("\n");

test("Only the Streamlit parent on this origin can render the desk", () => {
  const origin = "http://127.0.0.1:8501";
  const listeners = {};
  const parent = {
    postMessage(message, target) {
      assert.equal(target, origin);
      assert.equal(message.type, "streamlit:componentReady");
    },
  };
  const ctx = vm.createContext({
    parent,
    window: {
      location: { origin },
      addEventListener: (key, fn) => (listeners[key] = fn),
    },
    document: {
      getElementById: () => ({ setAttribute() {} }),
      addEventListener() {},
      fonts: { ready: Promise.resolve() },
      body: { classList: { remove() {} } },
    },
    forecastPoint: null,
    renders: 0,
  });
  vm.runInContext(
    source("core.js") + "\n" + source("desk.js") +
      "\nrender = () => renders++; redraw = () => {};",
    ctx,
  );
  const data = { type: "streamlit:render", args: { data: {} } };
  listeners.message({ source: parent, origin: "https://example.org", data });
  listeners.message({ source: {}, origin, data });
  listeners.message({ source: parent, origin, data: null });
  assert.equal(ctx.renders, 0);
  listeners.message({ source: parent, origin, data });
  assert.equal(ctx.renders, 1);
});

function fixture(months, axis, metric, difference = false) {
  const elements = {
    forecastGraph: { clientHeight: 200, clientWidth: 570 },
    forecastClear: { style: {} },
    forecastScope: {},
    forecastPointer: {},
    forecastTable: {},
    forecastNote: {},
  };
  const grid = Array.from({ length: 41 }, (_, i) => i);
  const names = ["A", "B"];
  const both = (func) =>
    Object.fromEntries(names.map((name, i) => [name, func(i)]));
  const block = (n) => ({
    quality: { n },
    predicted: both((i) => ({ expected: 600 + i * 10, fn: 1.75, fp: 2.5 })),
    counts: both((i) => ({ actual: 800 + i * 15, fn: 2, fp: 1 })),
  });
  const d = {
    month: 5,
    budget: 10,
    policy: "A",
    baseline: "B",
    colors: { A: "blue", B: "red" },
    stage: "Test",
    grid,
    budgetCounts: both(() => ({ fn: grid, fp: grid, reviews: grid })),
    curves: both((i) => grid.map((k) => 800 + i * 15 + k)),
    errorCurves: both((i) =>
      grid.map((k) => ({
        expected: 600 + i * 10 + k,
        fn: k + 0.5,
        fp: k + 0.25,
      })),
    ),
  };
  const c = vm.createContext({
    d,
    axis,
    metric,
    difference,
    $: (id) => elements[id],
    monthCount: () => months,
    scale: () => 1 / months,
    selectedMonths: () =>
      Array.from({ length: months }, () => ({
        ...block(1000),
        weeks: Array.from({ length: 4 }, () => block(250)),
      })),
    shortRange: () => "Period",
    pointName: () => "Focus",
    fmt: String,
    formatCost: String,
    seriesDot: () => "",
    diffText: String,
    changeClass: () => "",
    outcomeLabel: () => "Test",
    svgText: () => "",
  });
  vm.runInContext(
    code +
      "\nforecastAxis=axis;forecastMetric=metric;forecastDifference=difference;drawForecast();",
    c,
  );
  return {
    elements,
    toggle(id) {
      c.lineId = id;
      vm.runInContext("togglePairLine(lineId); drawForecast()", c);
    },
    read: () =>
      vm.runInContext("forecastValues(forecastSample(forecastPoint))", c),
  };
}

for (const metric of ["Cost", "Missed fraud", "False flags"]) {
  test(`Review limit markers and selected values for ${metric}`, () => {
    const { elements: e, read } = fixture(4, "Review limit", metric);
    for (let i = 10; i <= 40; i++) {
      const point = read();
      assert.equal(point.policy, metric === "Cost" ? (800 + i) * 4 : i);
      assert.equal(
        point.expected,
        metric === "Cost"
          ? (600 + i) * 4
          : i + (metric === "Missed fraud" ? 0.5 : 0.25),
      );
      assert.equal(e.forecastPointer.innerHTML.match(/<circle /g).length, 4);
      assert.doesNotMatch(e.forecastPointer.innerHTML, /NaN|undefined/);
      e.forecastGraph.onkeydown({ key: "ArrowRight", preventDefault() {} });
    }
    e.forecastClear.onclick();
    assert.match(e.forecastScope.textContent, /10% limit/);
  });
}
for (const months of [1, 4]) {
  test(`Pinned ${months === 1 ? "week" : "month"} uses the correct period size`, () => {
    const { elements: e, read } = fixture(months, "Time", "Cost");
    assert.equal(read().policy, 810 * months);
    e.forecastGraph.onkeydown({ key: "ArrowRight", preventDefault() {} });
    assert.equal(read().policy, months === 1 ? 200 : 800);
    assert.equal(read().expected, months === 1 ? 150 : 600);
    e.forecastGraph.onkeydown({ key: "Escape" });
    assert.equal(e.forecastPointer.innerHTML, "");
  });
}

test("Plot difference tracks predicted and realized savings for the same limit", () => {
  const { elements: e, read } = fixture(4, "Review limit", "Cost", true);
  assert.equal(read().estimate, 40);
  assert.equal(read().saved, 60);
  assert.equal(e.forecastPointer.innerHTML.match(/<circle /g).length, 2);
  assert.match(e.forecastNote.innerHTML, /20 units above/);
  assert.doesNotMatch(e.forecastGraph.innerHTML, /NaN|undefined/);
});

function monthlyFixture() {
  const c = vm.createContext({
    d: { baseline: "B", policy: "A", policies: ["A", "B"] },
    screen: 4,
    scope: {
      quality: { n: 250 },
      predicted: {
        A: { expected: 4000, fn: 2.5, f1: 0.4, roi: null },
        B: { expected: 6000 },
      },
      counts: {
        A: { actual: 5000, fn: 3, f1: 0.5, roi: null },
        B: { actual: 8000 },
      },
    },
    chartMonths: () => [c.scope],
  });
  for (const file of ["metrics.js", "trends.js", "monthly.js"])
    vm.runInContext(source(file), c);
  c.charts = vm.runInContext("charts", c);
  c.charts[4].metric = "Cost";
  return c;
}

test("Weekly costs use the cohort size and the selected comparison rule", () => {
  const c = monthlyFixture();
  const values = (key, name = "A") => ({
    ...c.periodComparison(c.scope, name, key),
  });
  assert.deepEqual(values("Cost"), { predicted: 1000, actual: 1250, gap: 250 });
  assert.deepEqual(values("Net savings"), {
    predicted: 500,
    actual: 750,
    gap: 250,
  });
  assert.deepEqual(values("Missed fraud"), {
    predicted: 2.5,
    actual: 3,
    gap: 0.5,
  });
  c.d.baseline = "A";
  assert.deepEqual(values("Net savings", "B"), {
    predicted: -500,
    actual: -750,
    gap: -250,
  });
});

test("Rate gaps use percentage points and leave undefined returns empty", () => {
  const c = monthlyFixture();
  const values = (key) => ({ ...c.periodComparison(c.scope, "A", key) });
  assert.deepEqual(values("F1 score"), { predicted: 40, actual: 50, gap: 10 });
  assert.deepEqual(values("Review ROI"), {
    predicted: null,
    actual: null,
    gap: null,
  });
  c.scope.counts.A.f1 = null;
  assert.deepEqual(values("F1 score"), {
    predicted: 40,
    actual: null,
    gap: null,
  });
});

test("Gaps plot actual minus predicted without adding redundant dashed series", () => {
  const c = monthlyFixture(),
    settings = c.charts[4];
  assert.deepEqual([...c.forecastNames()], ["A"]);
  c.toggleGroup("predicted");
  assert.deepEqual([...c.forecastNames()], ["A", "B"]);
  assert.equal(c.trendValue("A", 0, "Cost", true), 1250);
  settings.mode = "Gaps";
  assert.deepEqual([...c.forecastNames()], []);
  assert.equal(c.trendValue("A", 0, "Cost", true), 250);
  settings.mode = "Values";
  settings.metric = "Reviews";
  assert.deepEqual([...c.forecastNames()], []);
});

test("Monthly supports predicted-only views and arbitrary combinations", () => {
  const c = monthlyFixture(),
    state = c.charts[4];
  const lines = () =>
    Array.from(c.trendSeries(state, true, [c.scope]), (r) => [
      r.n,
      r.predicted,
      r.values[0],
    ]);
  c.toggleSeries("B", true);
  c.toggleGroup("visible");
  assert.deepEqual(lines(), [
    ["A", true, 1000],
    ["B", true, 1500],
  ]);
  c.toggleSeries("A", true);
  c.toggleSeries("A");
  assert.deepEqual(lines(), [
    ["A", false, 1250],
    ["B", true, 1500],
  ]);
  state.mode = "Gaps";
  assert.deepEqual(lines(), [
    ["A", false, 250],
    ["B", false, 500],
  ]);
  state.mode = "Values";
  assert.deepEqual(lines(), [
    ["A", false, 1250],
    ["B", true, 1500],
  ]);
  c.toggleSeries("A");
  c.toggleSeries("B", true);
  assert.deepEqual(lines(), []);
  c.toggleGroup("predicted");
  assert.deepEqual(lines(), [
    ["A", true, 1000],
    ["B", true, 1500],
  ]);
});

test("Compare filters distinct named traces and markers while retaining both results", () => {
  const { elements: e, read, toggle } = fixture(4, "Review limit", "Cost");
  toggle("A");
  toggle("B");
  assert.doesNotMatch(e.forecastGraph.innerHTML, /data-trace="[AB]"/);
  assert.match(e.forecastGraph.innerHTML, /data-trace="A · Predicted"/);
  assert.match(e.forecastGraph.innerHTML, /data-trace="B · Predicted"/);
  assert.equal(e.forecastPointer.innerHTML.match(/<circle /g).length, 2);
  toggle("B · Predicted");
  assert.equal(e.forecastPointer.innerHTML.match(/<circle /g).length, 1);
  assert.equal(read().estimate, 40);
  assert.equal(read().saved, 60);
  toggle("A · Predicted");
  assert.match(e.forecastGraph.innerHTML, /No lines selected/);
  toggle("B");
  assert.match(e.forecastGraph.innerHTML, /data-trace="B"/);
  assert.doesNotMatch(e.forecastGraph.innerHTML, /NaN|undefined/);
});

test("Plot difference can show the forecast alone", () => {
  const { elements: e, toggle } = fixture(4, "Review limit", "Cost", true);
  toggle("B − A");
  assert.match(e.forecastGraph.innerHTML, /data-trace="B − A · Predicted"/);
  assert.equal(e.forecastPointer.innerHTML.match(/<circle /g).length, 1);
});
