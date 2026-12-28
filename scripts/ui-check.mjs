// Looks at the panel in a real browser: screenshots of the main views at desktop, tablet and phone
// size in light and dark, and optionally an accessibility scan with axe-core.
//
//   node scripts/ui-check.mjs [--out DIR] [--objects N] [--views a,b] [--viewports desktop,mobile] [--lang de|en|fr|es|pt|sk|ru|zh-Hans] [--axe] [--serve] [--fail-fast]
//   (a failing Chrome run is reported with its view, size and scheme; the other runs continue and the exit code is 1)
//
// Needs Google Chrome (CHROME=/path, the macOS default path, or google-chrome/chromium on PATH).
// --axe also needs axe-core: `npm install --no-save axe-core@4.10.2` in the repository, or
// AXE_PATH=/path/to/axe.min.js. It exits with 1 when axe finds a serious or critical problem.
// The panel is built from panel-src/ on the fly; nothing here touches a Home Assistant instance.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildPanel } from "./build_panel.mjs";
import { makeLoadFixture } from "./make_load_fixture.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fallback; };
// Not execFileSync: the page is served by this process, which must stay free to answer Chrome.
// A Chrome that does not come up in time is killed and started once more.
const runChrome = async (file, args, options) => { try { return await run(file, args, options); } catch (err) { if (!/^timeout/.test(err.message)) throw err; return run(file, args, options); } };
// Chrome gets no stdin: with the open pipe that execFile hands to it, it never starts in some
// environments (no connection to the page, no screenshot, no exit).
// ``until`` ends the run early once it holds: a headless Chrome may write its screenshot and then
// never exit, so the finished file counts as success.
// On macOS Chrome is started through `open`: with this script as its parent it can take 30 s and more for one shot
// (seen with an ad-hoc signed Node and a virus scanner), through launchd about one. Its output then goes through files,
// and a kill finds it by its own profile.
const BUNDLE = process.platform === "darwin" ? /^(.*?\.app)\//.exec(chromePath())?.[1] : null;
const run = (file, args, options = {}) => (BUNDLE && file === chromePath() ? runOpen(args, options) : runDirect(file, args, options));
const runOpen = (args, { timeout = 60000, maxBuffer = 1024 * 1024, until } = {}) => new Promise((resolve, reject) => {
  const profile = args.find(a => a.startsWith("--user-data-dir=")).slice("--user-data-dir=".length), io = `${profile}.io`;
  fs.mkdirSync(io, { recursive: true });
  const [outFile, errFile] = [path.join(io, "out"), path.join(io, "err")];
  const child = spawn("open", ["-n", "-g", "-W", "--stdout", outFile, "--stderr", errFile, "-a", BUNDLE, "--args", ...args], { stdio: "ignore" });
  const kill = () => { try { execFileSync("pkill", ["-9", "-f", profile], { stdio: "ignore" }); } catch { /* gone already */ } child.kill("SIGKILL"); };
  const text = f => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
  let done = false;
  const finish = (fn, value) => { if (!done) { done = true; clearTimeout(timer); clearInterval(poll); fn(value); } };
  const result = () => ({ stdout: text(outFile), stderr: text(errFile).slice(-4000) });
  const poll = until ? setInterval(() => { if (until()) { kill(); finish(resolve, result()); } }, 250) : null;
  const timer = setTimeout(() => { kill(); finish(reject, new Error(`timeout after ${timeout} ms: ${path.basename(BUNDLE)}`)); }, timeout);
  child.on("error", err => finish(reject, err));
  child.on("close", code => {
    const r = result();
    if (r.stdout.length > maxBuffer) finish(reject, new Error("output too large"));
    else if (code === 0) finish(resolve, r);
    else finish(reject, new Error(`open exited with ${code}: ${r.stderr.slice(-300)}`));
  });
});
const runDirect = (file, args, { timeout = 60000, maxBuffer = 1024 * 1024, encoding = "utf8", until } = {}) => new Promise((resolve, reject) => {
  const child = spawn(file, args, { stdio: ["ignore", "pipe", "pipe"], detached: true }); // own process group, so a kill takes the helpers along
  const kill = () => { try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); } };
  let stdout = "", stderr = "", done = false;
  const finish = (fn, value) => { if (!done) { done = true; clearTimeout(timer); clearInterval(poll); fn(value); } };
  const poll = until ? setInterval(() => { if (until()) { kill(); finish(resolve, { stdout, stderr }); } }, 250) : null;
  const timer = setTimeout(() => { kill(); finish(reject, new Error(`timeout after ${timeout} ms: ${path.basename(file)}`)); }, timeout);
  child.stdout.on("data", chunk => { stdout += chunk; if (stdout.length > maxBuffer) { kill(); finish(reject, new Error("output too large")); } });
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-4000); });
  child.on("error", err => finish(reject, err));
  // Chrome's helpers keep the pipes open after it has exited; ending the group lets "close" fire.
  child.on("exit", kill);
  child.on("close", code => code === 0 ? finish(resolve, { stdout, stderr }) : finish(reject, new Error(`${path.basename(file)} exited with ${code}: ${stderr.slice(-300)}`)));
});
// True once the file exists and its size held still between two looks.
const written = file => { let last = -1; return () => { const size = fs.existsSync(file) ? fs.statSync(file).size : 0; const done = size > 0 && size === last; last = size; return done; }; };
const flag = name => process.argv.includes(`--${name}`);
const listed = JSON.parse(fs.readFileSync(path.join(root, "custom_components/ha_housekeeper/languages.json"), "utf8")).map(l => l.code);
const language = listed.includes(arg("lang", "de")) ? arg("lang", "de") : "de"; // any listed language; the sample data stays German except for English

const VIEWPORTS = { wide: [2200, 1300], desktop: [1280, 1000], tablet: [768, 1100], mobile: [375, 1700] };
const VIEWS = {
  overview: "view=overview", findings: "view=findingsNav", findings_open: "view=findingsNav&fopen=1", findings_classic: "view=findingsNav&fpage=classic", findings_runs: "view=findingsNav&fopen=2&fchart=runs", findings_battery: "view=findingsNav&fopen=3&fchart=battery", firstcleanup: "view=firstcleanup", inventory: "view=inventory", changes: "view=changes", monitor_editor: "view=monitor&editor=1",
  graph: "view=graph&graph=1&gobj=automation%3Aautomation.a1", detail: "object=entity%3Asensor.beispiel_7&tab=overview",
  attributes: "object=entity%3Asensor.beispiel_7&tab=technical", cleanup: "view=cleanup&plan=running", plan: "view=cleanup&plan=preview", repair: "view=repair", maintenance: "view=maintenance", reliability: "view=reliability", autopause: "view=autopause", checklog: "view=checklog", runs: "view=runs", recorder: "view=recorder", exposure: "view=exposure", policies: "view=policies", storage: "view=storage", dataflow: "view=dataflow", secrets: "view=secrets", persons: "view=persons&tab=people", settings: "view=settings", decisions: "view=exceptions", batteries: "view=batteries", unreferenced: "view=unreferenced",
  fix: "fix=1", actions_tab: "object=entity%3Asensor.beispiel_7&tab=actions", settings_look: "view=settings&settings=look",
  settings_scan: "view=settings&settings=scan",
  stats: "view=unreferenced&unref=statistics", xfer: "view=unreferenced&unref=statistics&xfer=1",
  bulk_bat: "view=batteries&bulk=bat", bulk_unref: "view=unreferenced&bulk=unref", bulk_marks_review: "view=exceptions&bulk=marks-review", bulk_marks_kind: "view=exceptions&bulk=marks-kind",
};
// The rebuilt pages: as they open, with a point open, and the classic form.
for (const [name, view] of [["maintenance", "maintenance"], ["reliability", "reliability"], ["runs", "runs"], ["recorder", "recorder"], ["policies", "policies"], ["batteries", "batteries"], ["exposure", "exposure"], ["dataflow", "dataflow"], ["secrets", "secrets"], ["persons", "persons"]]) {
  VIEWS[`${name}_open`] = `view=${view}&wopen=${{ exposure: 5 }[name] || 1}`;
  VIEWS[`${name}_classic`] = `view=${view}&fpage=classic`;
}
for (const tab of ["apps", "inbound"]) VIEWS[`dataflow_${tab}`] = `view=dataflow&vtab=${tab}&wopen=1`;
VIEWS.persons_tokens = "view=persons&vtab=tokens&wopen=1";
// The pages with example data of their own (ui-check-demo.js, ui-check-care.js, ui-check-stock.js, ui-check-space.js).
for (const view of ["monitor", "autopause", "reminders", "checklog", "storage", "changes"]) {
  Object.assign(VIEWS, { [view]: `view=${view}&demo=1`, [`${view}_classic`]: `view=${view}&demo=1&fpage=classic` });
  if (view !== "storage") VIEWS[`${view}_open`] = `view=${view}&demo=1&wopen=1`;
}
for (const view of ["cleanup", "repair", "journal", "exceptions"]) {
  Object.assign(VIEWS, { [`${view}_new`]: `view=${view}&demo=care`, [`${view}_open`]: `view=${view}&demo=care&wopen=1`, [`${view}_classic`]: `view=${view}&demo=care&fpage=classic` });
}
for (const tab of ["devices", "activity"]) Object.assign(VIEWS, { [`journal_${tab}`]: `view=journal&demo=care&vtab=${tab}`, [`journal_${tab}_open`]: `view=journal&demo=care&vtab=${tab}&wopen=3`, [`journal_${tab}_classic`]: `view=journal&demo=care&vtab=${tab}&fpage=classic` });
Object.assign(VIEWS, { cleanup_picked: "view=cleanup&demo=care&wpick=5", journal_picked: "view=journal&demo=care&wpick=3", exceptions_picked: "view=exceptions&demo=care&wpick=3", exceptions_vacation: "view=exceptions&demo=care&vtab=vacation", cleanup_stats: "view=cleanup&demo=care&vtab=stats" });
Object.assign(VIEWS, { graph_start: "view=graph&demo=stock", graph_entity: "view=graph&demo=stock&gsel=entity%3Abinary_sensor.flur_bewegung&gway=device%3Abew_flur", graph_auto: "view=graph&demo=stock&gsel=automation%3Aautomation.garten&gway=device%3Apumpe%2Centity%3Aswitch.gartenpumpe", graph_device: "view=graph&demo=stock&gsel=device%3Abew_flur", graph_entry: "view=graph&demo=stock&gsel=config_entry%3Az2m", graph_drawn: "view=graph&demo=stock&graph=1&gobj=entity%3Abinary_sensor.flur_bewegung", graph_classic: "view=graph&demo=stock&fpage=classic&gsel=entity%3Abinary_sensor.flur_bewegung", graph_start_classic: "view=graph&demo=stock&fpage=classic" });
Object.assign(VIEWS, { inventory_new: "view=inventory&demo=stock", inventory_open: "view=inventory&demo=stock&wid=entity%3Abinary_sensor.flur_bewegung", inventory_auto: "view=inventory&demo=stock&wid=automation%3Aautomation.garten", inventory_picked: "view=inventory&demo=stock&wopen=2&isel=3", inventory_area: "view=inventory&demo=stock&iarea=1", inventory_classic: "view=inventory&demo=stock&fpage=classic" });
for (const [tab, id] of [["apps", "app:45df7312_zigbee2mqtt"], ["core", "integration:shelly"], ["custom", "integration:awtrix"], ["hacs", "repository:4"]]) {
  Object.assign(VIEWS, { [`components_${tab}`]: `view=components&demo=stock&vtab=${tab}`, [`components_${tab}_open`]: `view=components&demo=stock&vtab=${tab}&wid=${encodeURIComponent(id)}`, [`components_${tab}_classic`]: `view=components&demo=stock&vtab=${tab}&fpage=classic` });
}
// The start of the apps and integrations: what is to do, a point of it open, HACS not in yet or without an answer, and nothing to do.
Object.assign(VIEWS, { components_todo: "view=components&demo=stock", components_todo_open: "view=components&demo=stock&wid=integration%3Atuya", ...Object.fromEntries(["waits", "fails", "fine"].map(kind => [`components_todo_${kind}`, `view=components&demo=stock&compkind=${kind}`])) });
for (const tab of ["folder", "misc", "starts"]) VIEWS[`storage_${tab}`] = `view=storage&demo=1&vtab=${tab}`;
// The recorder: the text for the exclusion inside the open entry while something excluded is still stored.
Object.assign(VIEWS, { recorder_yaml: "view=recorder&demo=space&wexclude=sensor.fritz_download" });
// The storage space of the recorder: measured, open, not measured yet, running, cut short, and the former page.
Object.assign(VIEWS, { recorder_space: "view=recorder&demo=space&vtab=costs", recorder_space_open: "view=recorder&demo=space&vtab=costs&wid=weather.zuhause", recorder_space_never: "view=recorder&demo=space&vtab=costs&space=never", recorder_space_running: "view=recorder&demo=space&vtab=costs&space=running", recorder_space_stopped: "view=recorder&demo=space&vtab=costs&space=stopped", recorder_space_classic: "view=recorder&demo=space&vtab=costs&fpage=classic" });
// The database of the recorder: its findings, one open, a server, the check on its way, damaged, nothing to say, and the former page.
Object.assign(VIEWS, { recorder_db: "view=recorder&demo=space&vtab=db", recorder_db_open: "view=recorder&demo=space&vtab=db&wid=missing_hours", recorder_db_purge: "view=recorder&demo=space&vtab=db&dbkind=purge", recorder_db_purge_open: "view=recorder&demo=space&vtab=db&dbkind=purge&wid=purge_stuck", ...Object.fromEntries(["server", "checking", "damaged", "fine"].map(kind => [`recorder_db_${kind}`, `view=recorder&demo=space&vtab=db&dbkind=${kind}`])), recorder_db_classic: "view=recorder&demo=space&vtab=db&fpage=classic" });
// The cleanup tour: the start, a card of each stage, an answered one, the end, and the classic form.
for (const n of [0, 1, 2, 3, 4, 5, 6]) VIEWS[`tour_${n}`] = `tour=${n}`;
Object.assign(VIEWS, { tour_done: "tour=1&tdone=1", tour_classic: "tour=1&fpage=classic", tour_stale: "tour=1&tstale=1", tour_alike: "tour=1&tstale=2" });
const SCHEMES = ["light", "dark"];

function chromePath() {
  const candidates = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "google-chrome", "chromium", "chromium-browser"].filter(Boolean);
  for (const candidate of candidates) {
    if (candidate.includes("/") ? fs.existsSync(candidate) : (() => { try { execFileSync("which", [candidate], { stdio: "ignore" }); return true; } catch { return false; } })()) return candidate;
  }
  throw new Error("Chrome not found: set CHROME=/path/to/chrome");
}

// The synthetic installation plus the cases a screenshot should show: a broken integration, a loop,
// a missing target, objects in quarantine.
function showcase(objects) {
  const data = makeLoadFixture(objects);
  if (language === "en") {
    for (const object of data.objects) {
      object.name = object.name
        ?.replace(/^Gerät /, "Device ")
        .replace(/^Beispielsensor (\d+) Raum /, "Example sensor $1 Room ");
    }
  }
  data.meta.scanned_at = new Date().toISOString();
  data.meta.scan_interval_hours = 24;
  data.orphaned_statistics = [["sensor.e2m_proxon_fwt_meter_energy", "kWh", true, false], ["sensor.fritz_box_7530_download_geschwindigkeit", "KiB/s", false, true], ["sensor.fritz_box_7530_upload_geschwindigkeit_2", "KiB/s", false, true], ["sensor.eltako_gw1_weather_station_illuminance", "lx", false, true]]
    .map(([statistic_id, unit, has_sum, has_mean], i) => ({ statistic_id, unit, has_sum, has_mean, in_energy: i === 0, settled: i !== 3, since: new Date(Date.now() - (i === 3 ? 3 : 96) * 36e5).toISOString() }));
  data.meta.recorder_available = true;
  data.meta.database = { dialect: "sqlite", db_bytes: 3 * 1024 ** 3, wal_bytes: 24 * 1024 ** 2, per_day: 18 * 1024 ** 2, samples: 30 };
  data.objects.push({ object_type: "config_entry", object_id: "ce-hue", name: "Philips Hue", domain: "hue", integration_name: "Philips Hue", status: "problem", state: "setup_error", error: "Cannot connect", source: "user", status_since: data.meta.scanned_at });
  data.meta.object_count = data.objects.length;
  data.meta.status_counts.problem = (data.meta.status_counts.problem || 0) + 1;
  data.meta.type_counts.config_entry = (data.meta.type_counts.config_entry || 0) + 1;
  data.edges.push(
    { source: "automation:automation.a2", target: "automation:automation.a1", relation: "TARGETS", confidence: "certain" },
    { source: "automation:automation.a1", target: "automation:automation.a2", relation: "TARGETS", confidence: "probable" },
    { source: "automation:automation.a1", target: "entity:sensor.removed_long_ago", relation: "TARGETS", confidence: "certain", location: "actions[2]" },
  );
  data.findings.unshift({ key: "automation:automation.a1", rule_id: "automation.missing_entity", object_id: "automation.a1", classification: "broken_reference", confidence: 0.95, affected_object: "sensor.removed_long_ago", first_detected_at: data.meta.scanned_at, evidence: [{ location: "actions[2]" }], ignored: false, ignored_by: null });
  // One finding of each topic besides the unneeded ones the fixture makes: an outage and two failing runs.
  const finding = (rule_id, object_id, classification, topic, impact, evidence = []) => ({ key: `${object_id}|${rule_id}`, rule_id, object_id, classification, topic, impact, confidence: 0.9, confidence_level: "reported", first_detected_at: data.meta.scanned_at, evidence, ignored: false, ignored_by: null });
  data.findings.unshift(
    finding("config_entry.not_loaded", "ce-hue", "unavailable", "down", "high"),
    finding("automation.run_failing", "automation.a2", "problem", "failing_automations", "medium", [{ kind: "run_failing", source: "runs", runs: 12, errors: 5, window_days: 14 }]),
    finding("automation.never_ok", "automation.a3", "problem", "failing_automations", "medium", [{ kind: "never_ok", source: "runs", runs: 6, errors: 6, window_days: 14 }]),
  );
  for (const f of data.findings) f.topic ||= f.rule_id.split(".")[1]?.startsWith("missing_") ? "broken_references" : "unneeded";
  data.quarantine = [{ object_id: "sensor.beispiel_4", object_type: "entity", since: new Date(Date.now() - 20 * 864e5).toISOString() }];
  return data;
}

const TREND = {
  available: true, baseline_at: new Date(Date.now() - 864e5).toISOString(), baselines: [], current: { objects: 0, findings: 0 },
  new_findings: { total: 3, items: [{ rule_id: "automation.missing_entity", object_id: "automation.a1", classification: "broken_reference", ignored: false }] },
  resolved_findings: { total: 5, items: [] }, status_changes: { total: 2, items: [] }, new_objects: { total: 1, items: [] }, removed_objects: { total: 0, items: [] },
};

const PAGE = `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ui-check</title><style>body{margin:0}</style></head><body>
<script src="/panel.js"></script><script src="/axe.js"></script><script src="/demo.js"></script><script src="/care.js"></script><script src="/stock.js"></script><script src="/space.js"></script>
<script>
(async () => {
  const q = new URLSearchParams(location.search), wait = ms => new Promise(r => setTimeout(r, ms));
  localStorage.setItem("ha_housekeeper.prefs", JSON.stringify({ mode: q.get("scheme") === "dark" ? "dark" : "light", graphMode: q.get("graph") ? "graph" : "list", ...(q.get("fpage") ? { pages: q.get("fpage") } : {}) }));
  const ago = h => new Date(Date.now() - h * 3600000).toISOString(), MB = 1048576;
  const BACKUP = { available: true, overall: "problem", schema: 1, backup_count: 3, counts: { ok: 3, note: 3, problem: 2, unknown: 0 },
    checks: [{ id: "setup", level: "ok", values: { agents: ["hassio.local", "cloud.cloud"], recurrence: "daily" } },
      { id: "newest", level: "problem", values: { age_hours: 70, limit_hours: 36, date: ago(70), recurrence: "daily" } },
      { id: "last_run", level: "problem", values: { attempted: ago(5), completed: ago(70), failed_agents: [], failed_attempt: true } },
      { id: "targets", level: "note", values: { local: ["hassio.local"], remote: [] } },
      { id: "size", level: "ok", values: { size: 900 * MB, expected: 880 * MB, ratio: 1.02, baseline: 2 } },
      { id: "retention", level: "ok", values: { copies: 3, days: null, count: 3, oldest_days: 6.4 } },
      { id: "encryption", level: "note", values: { configured: false, newest_protected: false } },
      { id: "emergency_kit", level: "note", values: { at: null, age_days: null } },
      { id: "restore_test", level: "ok", values: { at: ago(24 * 37), age_days: 37 } }],
    backups: [70, 94, 118].map((h, i) => ({ date: ago(h), size: (900 - i * 10) * MB, agents: ["hassio.local"], protected: false, automatic: true, failed_agents: [] })),
    attest: { emergency_kit: null, restore_test: ago(24 * 37) } };
  const data = await (await fetch("/data.json")).json(), trend = await (await fetch("/trend.json")).json();
  if (q.get("demo")) ({ care: CAREDATA, stock: STOCKDATA, space: SPACEDATA }[q.get("demo")] || DEMODATA)(data);
  // Two marks for the page of exceptions and marks: one current, one whose review date has passed.
  const devices = data.objects.filter(o => o.object_type === "device");
  if (devices[0]) devices[0].mark = { kind: "expected_offline", reason: "nachts aus", until: null, window: { mode: "time", from: "22:00", to: "07:00" }, at: ago(240) };
  if (devices[1]) Object.assign(devices[1], { mark: { kind: "seasonal", reason: "", until: ago(48), at: ago(2400) }, mark_due: true });
  const el = document.createElement("ha-housekeeper-panel");
  el.narrow = innerWidth <= 870; // as Home Assistant hands it to a panel when its sidebar becomes a drawer
  document.body.appendChild(el);
  const GB = 1024 ** 3;
  el.hass = { language: "${language}", themes: { darkMode: q.get("scheme") === "dark" }, locale: { language: "${language}" }, dockedSidebar: q.get("sidebar") === "hidden" ? "always_hidden" : "docked",
    callWS: async msg => { const t = msg.type;
      const own = q.get("demo") && ({ care: CARE, stock: STOCK, space: SPACE }[q.get("demo")] || DEMO)(t, msg);
      if (own) return own;
      if (t.endsWith("/inventory") || t.endsWith("/scan")) return data;
      if (t.endsWith("/status")) return { running: false };
      if (t.endsWith("/exceptions")) return { rules: [{ id: "r1", kind: "area", targets: ["garten"], action: "delay", days: 3, scope: "always", enabled: true, note: "", effect: { hold: 5, due: 0 } }], areas: [{ id: "garten", name: "Garten" }], labels: [], integrations: [], domains: [], devices: [], entities: [], vacation: {}, days_max: 365 };
      if (t.endsWith("/plan_list")) return { plans: [] };
      if (t.endsWith("/check_log") || t.endsWith("/check_log_mark")) return { days: msg.days || 7, total: 6, retention_days: 90, max_events: 5000, recurring: [{ area: "backup", check: "last_run", count: 3 }],
        summary: { changes: 5, problems: 2, flapping: 1, longest_problem_seconds: 11520 },
        strips: [{ area: "backup", segments: [{ level: "ok", share: 0.55 }, { level: "problem", share: 0.05 }, { level: "ok", share: 0.2 }, { level: "none", share: 0.04 }, { level: "ok", share: 0.12 }, { level: "problem", share: 0.04 }] }, { area: "database", segments: [{ level: "none", share: 0.1 }, { level: "ok", share: 0.8 }, { level: "note", share: 0.1 }] }, { area: "auto_pause", segments: [{ level: "ok", share: 0.7 }, { level: "note", share: 0.3 }] }],
        entries: [
          { at: new Date(Date.now() - 1200000).toISOString(), id: "c1200000", kind: "change", area: "backup", check: "last_run", from: "problem", to: "ok", cause: { gap_minutes: 0, limit_minutes: 60 }, lasted_seconds: 2280 },
          { at: new Date(Date.now() - 3480000).toISOString(), id: "c3480000", dismissed: "backup_running", kind: "change", area: "backup", check: "last_run", from: "ok", to: "problem", cause: { gap_minutes: 1461, limit_minutes: 60, running: true } },
          { at: new Date(Date.now() - 18000000).toISOString(), id: "c18000000", kind: "change", area: "database", check: "integrity", from: "ok", to: "unknown" },
          { at: new Date(Date.now() - 90000000).toISOString(), kind: "start", down_seconds: 2460, gap: true },
          { at: new Date(Date.now() - 96000000).toISOString(), id: "c96000000", kind: "change", area: "auto_pause", check: "paused", from: "ok", to: "note", cause: { domain: "waste_collection_schedule" } },
          { at: new Date(Date.now() - 102000000).toISOString(), id: "c102000000", kind: "change", area: "backup", check: "run", from: "running", to: "ok", cause: { seconds: 2280 }, flaps: 4 },
        ] };
      if (t.endsWith("/auto_pause") || t.endsWith("/auto_pause_set")) return { settings: { enabled: true, attempts: 20, hours: 6, house_functions: false }, exclude: [], schedule: { offsets: [1, 1, 1, 3, 3, 3, 6], end_hours: 168 },
        log: [[new Date(Date.now() - 7200000).toISOString(), "paused", "Waste Collection Schedule"]],
        paused: [{ entry_id: "wcs", title: "Waste Collection Schedule", domain: "waste_collection_schedule", since: new Date(Date.now() - 7200000).toISOString(), next: new Date(Date.now() + 3600000).toISOString(), reason: "auto", failures: 41, done: 1, exhausted: false }],
        candidates: [{ entry_id: "tib", title: "Tibber", domain: "tibber", state: "loaded", attempts: 0, window: 0, excluded: false, house_function: false }],
        pausable: [{ entry_id: "tib", title: "Tibber", domain: "tibber", state: "loaded", warn: [] }] };
      if (t.endsWith("/statistics_last")) { const ids = msg.ids || data.orphaned_statistics.map(o => o.statistic_id), day = 864e2;
        return { available: true, busy: false, last: Object.fromEntries(ids.map((id, i) => [id, Date.now() / 1e3 - (20 + i * 90) * day])), first: Object.fromEntries(ids.map((id, i) => [id, Date.now() / 1e3 - (400 + i * 200) * day])), rows: Object.fromEntries(ids.map((id, i) => [id, 8000 - i * 1500])) }; }
      if (t.endsWith("/compare")) return trend;
      if (t.endsWith("/detail")) return { attributes: { friendly_name: "Beispiel", unit_of_measurement: "W" } };
      if (t.endsWith("/backup_health")) return BACKUP;
      if (t.endsWith("/automation_runs")) return { schema: 1, window_days: 7, since: "2026-10-01T08:00:00+00:00", total: 3, items: [
        { object_type: "automation", entity_id: "automation.flurlicht", name: "${language === "en" ? "Hall light" : "Flurlicht"}", status: "active", runs: 48, ok: 30, errors: 18, conditions: 0, mean_ms: 1200, max_ms: 95000, per_day: [2, 5, 8, 9, 7, 9, 8], errors_per_day: [0, 1, 2, 3, 3, 5, 4], lower_bound: true,
          findings: [{ kind: "failing", level: "warn", errors: 18, runs: 48, step: "action/2", step_count: 12 }, { kind: "long_wait", level: "info", seconds: 600 }] },
        { object_type: "script", entity_id: "script.nachtlicht", name: "${language === "en" ? "Night light" : "Nachtlicht"}", status: "active", runs: 6, ok: 0, errors: 6, conditions: 0, mean_ms: null, max_ms: null, per_day: [0, 0, 1, 2, 1, 1, 1], lower_bound: false,
          findings: [{ kind: "never_ok", level: "red", runs: 6 }] },
        { object_type: "automation", entity_id: "automation.heizung", name: "${language === "en" ? "Night heating" : "Heizung Nacht"}", status: "active", runs: 140, ok: 140, errors: 0, conditions: 0, mean_ms: 300, max_ms: 900, per_day: [20, 20, 20, 20, 20, 20, 20], errors_per_day: [0, 0, 0, 0, 0, 0, 0], lower_bound: false, findings: [] },
        { object_type: "automation", entity_id: "automation.a2", name: "Rollläden morgens", status: "active", runs: 14, ok: 5, errors: 9, conditions: 0, mean_ms: 800, max_ms: 2100, per_day: [2, 2, 2, 2, 2, 2, 2], errors_per_day: [0, 0, 1, 2, 2, 2, 2], lower_bound: false, findings: [{ kind: "failing", level: "red", errors: 9, runs: 14, step: "action/2", step_count: 9 }] }] };
      if (t.endsWith("/db_health")) return { available: true, busy: false, cached: false, took_ms: 3200, schema: 1, supported: true, dialect: "sqlite", db_bytes: 11811160064, wal_bytes: 3221225472, growth: { known: true, per_day: 83886080, base_bytes: 293601280, base_per_day: 41943040 }, size_days: Array.from({ length: 15 }, (_, i) => ({ day: new Date(Date.now() - (14 - i) * 864e5).toISOString().slice(0, 10), bytes: 11811160064 - [560, 523, 482, 440, 404, 361, 320, 279, 215, 143, 67, 40, 25, 12, 0][i] * 2 * 1048576 })), restart_gaps: 2,
        findings: [
          { kind: "duplicates", level: "problem", groups: 7, capped: false, series: [{ statistic_id: "sensor.a", name: "Energie Haus", groups: 5 }] },
          { kind: "recorder_gap", level: "problem", gaps: 2, longest_seconds: 7200, latest: [{ start: 1790000000, end: 1790007200, seconds: 7200, cause: "recorder" }] },
          { kind: "wal_large", level: "hint", wal_bytes: 3221225472, db_bytes: 11811160064 }],
        tables: [{ name: "states", bytes: 5.1 * GB }, { name: "state_attributes", bytes: 2.4 * GB }, { name: "statistics", bytes: 1.2 * GB }, { name: "events", bytes: 0.4 * GB }], tables_total: 4, tables_at: Date.now() / 1000 - 600 };
      if (t.endsWith("/entity_space")) {
        const ents = [["sensor.laut", 1.4, 0.2, 72000, 3], ["sensor.attr", 0.3, 1.1, 9000, 8800], ["sensor.beispiel_7", 0.6, 0.05, 41000, 12]].map(([entity_id, s, a, rows, variants]) => ({ entity_id, rows, states_bytes: s * GB, variants, shared: 0, attrs_bytes: a * GB, bytes: (s + a) * GB }));
        const ranking = { entities: ents, entities_total: 412, loose_states_bytes: 0, loose_attrs_bytes: 12 * MB, loose_attrs_rows: 830, states_table: 5.1 * GB, attrs_table: 2.4 * GB, scaled: true, estimated: false };
        if (q.get("space") === "running") return { available: true, running: true, result: null, progress: { share: 0.6, phase: "attrs", stopping: false, elapsed: 80, left: 55 }, interim: ranking };
        return { available: true, running: false, result: { ...ranking, computed_at: Date.now() / 1000 - 300, took_ms: 94000, state: "done", read_share: 1 } };
      }
      if (t.endsWith("/entity_attributes")) return { available: true, busy: false, entity_id: msg.entity_id, found: true, total: 8800, read: 2000, chars: 4.1e7,
        keys: [{ key: "forecast", chars: 3.6e7, share: 0.878, rows: 2000, changes: 1990, alone: 1500, driver: true }, { key: "source_list", chars: 3.1e6, share: 0.076, rows: 2000, changes: 0, alone: 0, driver: false }, { key: "media_title", chars: 1.2e6, share: 0.029, rows: 2000, changes: 1200, alone: 300, driver: true }, { key: "friendly_name", chars: 4e5, share: 0.01, rows: 2000, changes: 0, alone: 0, driver: false }],
        rest: { keys: 6, chars: 3e5 } };
      if (t.endsWith("/statistics_last")) { const now = Date.now() / 1000; return { available: true, busy: false, last: { "sensor.e2m_proxon_fwt_meter_energy": now - 1038 * 86400, "sensor.fritz_box_7530_download_geschwindigkeit": now - 1033 * 86400, "sensor.fritz_box_7530_upload_geschwindigkeit_2": now - 30 * 86400, "sensor.eltako_gw1_weather_station_illuminance": null } }; }
      if (t.endsWith("/policies")) return { available: true, schema: 1, enabled: 2, violations: 3, rules: [
        { id: "entity_area", enabled: true, count: 2, ignored: 1, items: [{ object_type: "entity", object_id: "light.flur", name: "Flurlicht", key: "policy.entity_area|light.flur|", ignored: false, by: null }, { object_type: "entity", object_id: "sensor.keller", name: "Keller Temperatur", key: "policy.entity_area|sensor.keller|", ignored: false, by: null }, { object_type: "entity", object_id: "switch.alt", name: "Alter Schalter", key: "policy.entity_area|switch.alt|", ignored: true, by: "user" }] },
        { id: "device_area", enabled: false, count: 0, ignored: 0, items: [] },
        { id: "automation_description", enabled: true, count: 1, ignored: 0, items: [{ object_type: "automation", object_id: "automation.a1", name: "Automation 1", key: "policy.automation_description|automation.a1|", ignored: false, by: null }] },
        { id: "battery_device", enabled: false, count: 0, ignored: 0, items: [] },
        { id: "automation_triggers", enabled: true, count: 0, ignored: 0, items: [] }], limits: { automation_triggers: { value: 10, min: 1, max: 500 } } };
      if (t.endsWith("/exposure")) {
        const G = "cloud.google_assistant", A = "cloud.alexa", all = ["conversation", G, A], it = (entity_id, name, assistants = all, known = false) => ({ entity_id, name, assistants, known }), f = (kind, level, extra) => ({ id: kind, kind, level, open: extra.count, known: null, added: false, ...extra });
        const locks = [it("lock.haustuer", "Haustür"), it("lock.nebeneingang", "Nebeneingang mit einem langen Namen", ["conversation", G]), it("cover.garage", "Garagentor", [G]), it("camera.einfahrt", "Einfahrt", [A], true), it("alarm_control_panel.haus", "Alarmanlage", ["conversation"])];
        const lamps = [it("light.kueche", "Küche", ["conversation", "homekit"]), it("light.kueche_decke", "Küche Decke", ["conversation", "homekit"])], diag = Array.from({ length: 34 }, (_, i) => it("sensor.signal_" + (i + 1), "Signalstärke " + (i + 1), ["conversation"]));
        return { available: true, schema: 1, checked: 320, webhooks: 4, exposed_total: 41, exposed_entities: [...locks, ...lamps, ...diag], assistants: [{ id: "conversation", status: "ok", exposed: 39 }, { id: A, status: "ok", exposed: 2 }, { id: G, status: "ok", exposed: 3 }], bridges: [{ kind: "homekit", title: "HASS Bridge", exposed: 2 }],
          reach: [{ kind: "lock", counts: { conversation: 2, [G]: 2, [A]: 1 }, no_pin: 1 }, { kind: "cover", counts: { [G]: 1 }, no_pin: 0 }, { kind: "alarm_control_panel", counts: { conversation: 1 }, no_pin: 0 }, { kind: "camera", counts: { [A]: 1 }, no_pin: 0 }],
          findings: [f("diagnostic_exposed", "hint", { count: 34, items: diag }), f("sensitive_exposed", "hint", { count: 5, open: 4, items: locks }), f("google_without_pin", "warn", { count: 1, items: [locks[0]] }), f("auto_expose", "hint", { count: 1, assistants: [G] }),
            f("llm_exposed", "hint", { count: 1, open: 0, known: { at: "2026-12-01T08:00:00+00:00" }, reach: 39, integrations: [{ entry_id: "e1", domain: "openai_conversation", title: "OpenAI", target: "cloud" }] }),
            f("alias_duplicate", "warn", { id: "alias_duplicate:conversation:kueche", assistant: "conversation", alias: "Küche", count: 2, items: lamps }), f("webhook_orphan", "warn", { id: "webhook_orphan:tuya", domain: "tuya", count: 2 })] };
      }
      if (t.endsWith("/storms")) return { available: true, busy: false, cached: false, took_ms: 4100, window_days: 1, schema: 1, total_rows: 412000, per_day: 412000, entity_count: 380, event_total: 150000, state_changed_events: 140000,
        findings: [
          { kind: "storm", entity_id: "sensor.laut", name: "${language === "en" ? "Noisy sensor" : "Lauter Sensor"}", window_days: 1, per_day: 72000, peak_hour: 5100, rows: 72000, followers: { automation: 2, entity: 1 } },
          { kind: "no_new_state", entity_id: "sensor.attr", name: "${language === "en" ? "Attributes only" : "Nur Attribute"}", window_days: 1, per_day: 9000, share: 96, followers: {}, peak_hour: 900 },
          { kind: "integration_share", entry_id: "e1", title: "Cloud-Hub", window_days: 1, per_day: 80000, load_share: 41.5, row_share: 19.4 }],
        entities: [{ entity_id: "sensor.laut", name: "${language === "en" ? "Noisy sensor" : "Lauter Sensor"}", entry_id: "e1", rows: 72000, per_day: 72000, no_new_state: 0.12, attr_bytes: 640, peak_hour: 5100 }, { entity_id: "sensor.attr", name: "${language === "en" ? "Attributes only" : "Nur Attribute"}", entry_id: "e2", rows: 9000, per_day: 9000, no_new_state: 0.96, attr_bytes: 5200, peak_hour: 900 }],
        integrations: [{ entry_id: "e1", title: "Cloud-Hub", domain: "hue", entities: 12, rows: 80000, per_day: 80000, row_share: 19.4, load_share: 41.5 }, { entry_id: "e2", title: "Zigbee", domain: "zha", entities: 40, rows: 60000, per_day: 60000, row_share: 14.6, load_share: 22.1 }],
        events: [{ type: "state_changed", count: 140000 }, { type: "call_service", count: 4000 }] };
      if (t.endsWith("/reliability")) return { available: true, busy: false, cached: false, took_ms: 2800, window_days: 7, schema: 1, unstable: { total: 31, items: [
        { entity_id: "sensor.tuer_batterie", name: "${language === "en" ? "Door sensor battery" : "Türsensor Batterie"}", entry_id: "e2", entry_title: "Zigbee", episodes: 12, per_day: 1.7, total_seconds: 4800, mean_seconds: 400, level: "flapping", pattern_hour: 3, used: 2 },
        { entity_id: "sensor.garten_feuchte", name: "${language === "en" ? "Garden moisture" : "Gartenfeuchte"}", entry_id: "e2", entry_title: "Zigbee", episodes: 4, per_day: 0.6, total_seconds: 120, mean_seconds: 30, level: "unstable", pattern_hour: null, used: 0 }] }, entries: [
        { entry_id: "e1", title: "Cloud-Hub", domain: "hue", state: "setup_retry", reauth: true, entities: 12, permanent: 2, availability: 93.4, shared_outages: 3, longest_outage: 7200, layer: "cloud", last_disruption: { end: 1791470000, seconds: 3600, shared: true } },
        { entry_id: "e2", title: "Zigbee", domain: "zha", state: "loaded", reauth: false, entities: 40, permanent: 0, availability: 98.2, shared_outages: 1, longest_outage: 900, layer: "local", last_disruption: { end: 1791400000, seconds: 900, shared: true } },
        { entry_id: "e3", title: "${language === "en" ? "Weather station" : "Wetterstation"}", domain: "ecowitt", state: "loaded", reauth: false, entities: 8, permanent: 0, availability: 100, shared_outages: 0, longest_outage: 0, layer: null, last_disruption: null }].map((e, i) => { const end = Date.now() / 1000, away = [[[140, 2], [90, 6], [28, 3]], [[90, 2]], []][i]; return { ...e, period_total: away.length, periods: away.map(([ago, h]) => ({ start: end - ago * 3600, end: end - (ago - h) * 3600, seconds: h * 3600, kind: "shared", affected: e.entities })), days: [{ date: "2026-10-01", seconds: away.reduce((n, [, h]) => n + h * 3600, 0) }] }; }).concat([{ entry_id: "e4", title: "TV", domain: "webostv", state: "loaded", reauth: false, entities: 0, permanent: 3, dead: true, availability: null, shared_outages: 0, longest_outage: 0, layer: null, last_disruption: null, period_total: 1, periods: [], days: [] }, { entry_id: "e5", title: "FRITZ!Box", domain: "fritz", state: "loaded", reauth: false, entities: 31, permanent: 0, availability: 99.76, shared_outages: 1, longest_outage: 1440, layer: "local", last_disruption: null, period_total: 1, periods: [{ start: Date.now() / 1000 - 90 * 3600, end: Date.now() / 1000 - 89.6 * 3600, seconds: 1440, kind: "shared", affected: 31 }], days: [{ date: "2026-10-01", seconds: 1440 }] }]),
        computed_at: Date.now() / 1000, start: Date.now() / 1000 - 604800, end: Date.now() / 1000, thresholds: {}, coverage: { known: 91, with_data: 88, observed_share: 97 }, joint: [{ start: Date.now() / 1000 - 90 * 3600, end: Date.now() / 1000 - 84 * 3600, entries: [{ entry_id: "e1", seconds: 21600 }, { entry_id: "e2", seconds: 7200 }, { entry_id: "e5", seconds: 1440 }] }] };
      if (t.endsWith("/system_usage")) return { schema: 1, supervisor: true, cpu: { percent: 9.8, count: 4 }, load: { "1m": 0.16, "5m": 0.26, "15m": 0.3 },
        ram: { total: 7.6 * GB, used: 2.4 * GB, percent: 31.4 }, swap: { total: 2.5 * GB, used: 376 * MB, percent: 14.6 },
        disk: { total: 47.5 * GB, used: 36.8 * GB, free: 8.8 * GB, percent: 77.5, source: "supervisor" },
        categories: { total: 47.5 * GB, used: 36.8 * GB, children: [{ id: "system", label: "System", bytes: 24.8 * GB }, { id: "addons_data", label: "apps_data", bytes: 8 * GB }, { id: "homeassistant", label: "homeassistant", bytes: 5.9 * GB }, { id: "media", label: "media", bytes: 11 * MB }, { id: "share", label: "share", bytes: 1.9 * MB }] },
        breakdown: [{ id: "recorder_db", path: "home-assistant_v2.db", bytes: 5.1 * GB }, { id: "www", path: "www", bytes: 401 * MB }, { id: "custom_components", path: "custom_components", bytes: 191 * MB }, { id: "custom_cards", path: "www", bytes: 100 * MB }, { id: "image", path: "image", bytes: 33 * MB }, { id: "blueprints", path: "blueprints", bytes: 883 * 1024 }],
        custom_integrations: [{ domain: "hacs", bytes: 61 * MB }, { domain: "alexa_media", bytes: 12 * MB }, { domain: "dreame_vacuum", bytes: 9 * MB }],
        apps: [{ slug: "core_mosquitto", name: "Mosquitto broker", state: "started", cpu_percent: 0.3, memory_usage: 21 * MB, memory_limit: 7.6 * GB, size_bytes: 2 * MB }, { slug: "a0d7b954_vscode", name: "Studio Code Server", state: "stopped", cpu_percent: null, memory_usage: null, memory_limit: null, size_bytes: 610 * MB }],
        apps_memory: 21 * MB, cards_total: 100 * MB,
        cards: [{ id: "1", type: "module", url: "/hacsfiles/button-card/button-card.js?hacstag=1", bytes: 1.2 * MB, scope: "folder" }, { id: "2", type: "module", url: "/local/my-card.js", bytes: 40 * 1024, scope: "file" }, { id: "3", type: "module", url: "https://cdn.example.org/x.js", bytes: null, scope: null }],
        blueprints: [{ domain: "automation", path: "homeassistant/motion_light.yaml", name: "Motion-activated Light", author: "Home Assistant", bytes: 1800 }, { domain: "script", path: "homeassistant/confirmable_notification.yaml", name: "Confirmable Notification", author: "Home Assistant", bytes: 2400 }] };
      // Storage use of the Recorder and the overview of the automations read commands of their own as well.
      if (t.endsWith("/recorder_costs")) return { available: true, busy: false, cached: false, took_ms: 2100, computed_at: Date.now() / 1000, age_seconds: 0, keep_days: 10, rows: 412000, size_bytes: 11 * GB, total_states: 412000, statistics: [{ statistic_id: "sensor.energie", rows: 9000 }, { statistic_id: "sensor.temperatur", rows: 4200 }], statistics_total: 140, entities: [
        { entity_id: "sensor.laut", name: "${language === "en" ? "Noisy sensor" : "Lauter Sensor"}", states: 72000, share: 17.5, per_day: 72000, per_day_avg: 70000, states_24h: 72000, states_7d: 490000, used: 0, has_statistics: false, known: true, excluded: false, suggest_exclude: true },
        { entity_id: "sensor.attr", name: "${language === "en" ? "Attributes only" : "Nur Attribute"}", states: 9000, share: 2.2, per_day: 9000, per_day_avg: 8800, states_24h: 9000, states_7d: 61600, used: 2, has_statistics: false, known: true, excluded: false, suggest_exclude: false }] };
      if (t.endsWith("/automation_quality")) { const dim = (level, key = "runs") => ({ level, reasons: [{ key, count: 3 }] }); return { items: [
        { entity_id: "automation.flurlicht", name: "${language === "en" ? "Hall light" : "Flurlicht"}", status: "active", worst: "red", dimensions: { integrity: dim("ok"), reliability: dim("red", "failing"), effectiveness: dim("unknown", "no_criteria"), maintainability: dim("info", "no_description"), restart_safety: dim("warn", "long_wait"), efficiency: dim("ok"), conflicts: dim("ok") } },
        { entity_id: "automation.heizung", name: "${language === "en" ? "Night heating" : "Heizung Nacht"}", status: "active", worst: "ok", dimensions: { integrity: dim("ok"), reliability: dim("ok"), effectiveness: dim("ok"), maintainability: dim("ok"), restart_safety: dim("ok"), efficiency: dim("ok"), conflicts: dim("ok") } }, ...[["automation.a2", "Rollläden morgens", "red", "failing"], ["automation.garten", "Gartenbewässerung", "ok", "runs"]].map(([entity_id, name, level, key]) => ({ entity_id, name, status: "active", worst: level, dimensions: { integrity: dim("ok"), reliability: dim(level, key), effectiveness: dim("unknown", "no_criteria"), maintainability: dim("info", "no_description"), restart_safety: dim("ok"), efficiency: dim("ok"), conflicts: dim("ok") } }))], scripts: [] }; }
      // The Blueprints tab of Maintenance reads its own command: one unused blueprint and one an automation misses.
      if (t.endsWith("/blueprints")) return { available: true, schema: 1, unused: 1, missing: 1, broken: 0, domains: [
        { domain: "automation", unused: [{ path: "homeassistant/motion_light.yaml", name: "Motion-activated Light", bytes: 1800 }], missing: [{ path: "custom/old_light.yaml", count: 1, users: [{ id: "automation.a1", name: "Automation 1" }] }], broken: [] },
        { domain: "script", unused: [], missing: [], broken: [] }] };
      // The Starts tab of Storage & system: three starts, the newest first.
      // Ten days of the list by kind; one day is missing its comparison (a changed setting).
      if (t.endsWith("/history_series")) {
        const now = {};
        for (const f of el.openFindings()) if (!el.isFollowerEntry(f)) now[el.findingTopic(f)] = (now[el.findingTopic(f)] || 0) + 1;
        const flow = [null, [1, 2], [0, 1], [3, 0], [0, 4], null, [1, 1], [2, 5], [0, 0], [1, 3]];
        return { points: flow.map((v, i) => ({ at: new Date(Date.now() - (9 - i) * 864e5).toISOString(), entry_topics: Object.fromEntries(Object.entries(now).map(([k, n], j) => [k, Math.max(0, n + ((9 - i) * (j % 2 ? 1 : 2)) % 7)])), flow: v && { new: v[0], done: v[1] } })) };
      }
      // The batteries (their objects are added below): low, silent, soon, later, in volts, a pack that is charged.
      if (t.endsWith("/battery_trend")) {
        const row = (n, days_left, slope, state = "falling") => ({ entity_id: "sensor.akku_" + n, level: 50, slope, days_left, state }), many = Array.from({ length: 14 }, (_, i) => row(10 + i, 34 + i * 4, -0.6));
        return { available: true, busy: false, unknown: 2, replaced: [{ entity_id: "sensor.akku_9", day: "2026-12-20", from: 11, to: 100 }], custom_types: ["LS14250"], volt_classes: {}, rows: [row(1, null, -0.9, "low"), row(3, 9, -0.8), row(4, 21, -0.5), row(5, 28, -0.4), row(6, null, 0, "stable"), row(9, null, -0.1, "far"), ...many],
          types: { "sensor.akku_1": "2× AA", "sensor.akku_2": "CR2450", "sensor.akku_3": "AA", "sensor.akku_4": "Rechargeable", "sensor.akku_6": "2× AAA", "sensor.akku_7": "CR2032", "sensor.akku_10": "9 V", "sensor.akku_11": "LS14250" },
          voltage: { unknown: 1, rows: [{ entity_id: "sensor.akku_7", level: 2.71, state: "stable", days_left: null, slope: 0, limit: 2.4, type: "coin3" }, { entity_id: "sensor.akku_8", level: 11.92, state: "falling", days_left: 40, slope: -0.01, limit: 11.8, type: "lead12", manual: true }] } };
      }
      if (t.endsWith("/battery_series")) { const end = Date.now() / 1000, volts = msg.entity_id.endsWith("_7"); return { kind: "battery", unit: volts ? "V" : "%", limit: volts ? 2.4 : 20, points: Array.from({ length: 35 }, (_, i) => [end - (34 - i) * 86400, volts ? 3.02 - i * 0.009 : 44 - i * 0.9]) }; }
      if (t.endsWith("/finding_chart")) {
        const kind = q.get("fchart") || "outage", end = Date.now() / 1000, day = 86400, iso = n => new Date((end - n * day) * 1000).toISOString().slice(0, 10);
        if (kind === "runs") return { kind, days: [[2, 1], [2, 2], [3, 2], [2, 1], [2, 1], [2, 1], [1, 1]].map(([runs, errors], i) => ({ day: iso(6 - i), runs, errors })) };
        if (kind === "manyruns") return { kind: "runs", days: [[24, 1], [31, 2], [18, 9], [22, 0], [25, 4], [27, 12], [9, 9]].map(([runs, errors], i) => ({ day: iso(6 - i), runs, errors })) };
        if (kind === "battery") return { kind, limit: 20, points: Array.from({ length: 30 }, (_, i) => [end - (29 - i) * day, 62 - i * 1.8]) };
        return { kind: "outage", start: end - 7 * day, end, spans: [[end - 6.2 * day, end - 5.9 * day], [end - 3 * day, end - 2.8 * day], [end - 1.4 * day, end]] };
      }
      if (t.endsWith("/starts")) return { schema: 1, starts: [
        { at: "2026-12-08T06:10:00+00:00", version: "2026.10.0", boot_s: 62.4, loaded_s: 118.9, boot_from: "process", update: false, items: [{ domain: "hue", title: "Philips Hue", seconds: 21.4, state: "loaded" }, { domain: "zha", title: "Zigbee", seconds: 12.1, state: "loaded" }] },
        { at: "2026-12-01T06:05:00+00:00", version: "2026.10.0", boot_s: 48.0, loaded_s: 90.2, boot_from: "process", update: false, items: [{ domain: "hue", title: "Philips Hue", seconds: 15.0, state: "loaded" }] },
        { at: "2026-11-20T06:01:00+00:00", version: "2026.9.3", boot_s: 51.7, loaded_s: 95.0, boot_from: "process", update: true, items: [] }] };
      if (t.endsWith("/sensitive_fields")) return { schema: 1, entries: [
        { entry_id: "c1", domain: "alexa_media", title: "Alexa", disabled: false, fields: [{ source: "data", key: "password", kind: "password", set: true }, { source: "data", key: "token.refresh_token", kind: "token", set: true }], reach: { cloud: true, system: false } },
        { entry_id: "c2", domain: "tado", title: "Tado", disabled: false, fields: [{ source: "data", key: "api_key", kind: "api_key", set: false }, { source: "data", key: "webhook_id", kind: "webhook", set: true }], reach: { cloud: true, system: true } },
        { entry_id: "c3", domain: "mqtt", title: "MQTT", disabled: false, fields: [{ source: "data", key: "password", kind: "password", set: false }], gap_known: { at: "2026-09-12T08:00:00+00:00" }, reach: { cloud: false, system: false } },
        { entry_id: "c4", domain: "netatmo", title: "Netatmo", disabled: false, reauth: true, fields: [{ source: "data", key: "token.refresh_token", kind: "token", set: true }], reach: { cloud: true, system: false } },
        { entry_id: "c5", domain: "onvif", title: "ONVIF", disabled: true, fields: [{ source: "data", key: "password", kind: "password", set: true }], reach: { cloud: false, system: true } },
        { entry_id: "c6", domain: "fritz", title: "FRITZ!Box", disabled: false, secret_new: "2026-10-20T08:00:00+00:00", fields: [{ source: "data", key: "password", kind: "password", set: true }], reach: null },
      ] };
      if (t.endsWith("/device_pairs")) {
        const pair = (id, name, used, to, match = true) => ({ object_id: id, name, status: "active", unit: null, used, meter: false, has_statistics: false, statistic: false, match: match && to ? to : null, candidates: to ? [{ object_id: to, name, status: "active", unit: null, score: 6, reasons: ["similar_name", "same_id_tail"] }] : [] });
        return { old: { device_id: "dev_galaxy_s21", name: "Galaxy S21" }, new: { device_id: "dev_galaxy_s26", name: "Galaxy S26" }, unmatched_new: [], pairs: [
          pair("device_tracker.galaxy_s21", "Galaxy S21", 2, "device_tracker.galaxy_s26"), pair("sensor.galaxy_s21_battery_level", "Battery level", 2, "sensor.galaxy_s26_battery_level"),
          pair("sensor.galaxy_s21_steps", "Steps", 1, "sensor.galaxy_s26_daily_steps", false), pair("sensor.galaxy_s21_wifi", "Wi-Fi", 0, "sensor.galaxy_s26_wifi")] };
      }
      if (t.endsWith("/persons")) {
        const user = (id, name, extra = {}) => ({ id, name, active: true, owner: false, admin: false, local_only: false, mfa: false, logins: true, last_login: "2026-12-13T18:00:00+00:00", inactive: false, token_count: 0, ...extra });
        const phone = (entry_id, name, account_id, extra = {}) => ({ entry_id, device_id: "dev_" + entry_id, device_users: [], name, account_id, state: "ok", days: null, notify: "notify.mobile_app_" + entry_id, notify_used: 0, ...extra });
        const person = (id, name, extra = {}) => ({ entity_id: "person." + id, name, yaml: false, account_id: "u_" + id, trackers: [], phones: [], used: {}, flags: [], ...extra });
        const tracker = (entity_id, phone, extra = {}) => ({ entity_id, present: true, phone, finding: null, ...extra });
        return { schema: 1, quiet_days: 30, hidden_views: [{ dashboard: "lovelace", view: "${language === "en" ? "Kids" : "Kinder"}" }],
          persons: [
            person("anna", "Anna", { trackers: [tracker("device_tracker.handy_anna", null, { present: false, finding: "person.anna|entity.missing_tracker" })], phones: ["pixel_9"], used: { automation: 6, dashboard: 2 }, flags: ["tracker"] }),
            person("ben", "Ben", { trackers: [tracker("device_tracker.galaxy_s26", "galaxy_s26"), tracker("device_tracker.galaxy_s21", "galaxy_s21")], phones: ["galaxy_s26", "galaxy_s21"], used: { automation: 3 }, flags: ["old_phone"] }),
            person("clara", "Clara", { trackers: [tracker("device_tracker.iphone_13", "iphone_13")], phones: ["iphone_13"], used: { automation: 4, dashboard: 1 }, flags: ["account_off", "silent"] }),
            person("emil", "Emil", { yaml: true, account_id: null, trackers: [tracker("device_tracker.emil_uhr", null)], used: { automation: 1 } })],
          phones: [phone("pixel_9", "Pixel 9", "u_anna"), phone("galaxy_s26", "Galaxy S26", "u_ben"), phone("galaxy_s21", "Galaxy S21", "u_ben", { state: "quiet", days: 48, notify_used: 3, device_users: ["automation:automation.a1"] }), phone("iphone_13", "iPhone 13", "u_clara", { state: "quiet", days: 35, notify_used: 2 })],
          accounts: [user("u_anna", "Anna", { owner: true, admin: true, mfa: true }), user("u_ben", "Ben", { admin: true }), user("u_clara", "Clara", { active: false }), user("u_red", "Node-RED", { local_only: true, logins: false, last_login: null, token_count: 1 }), user("u_tab", "Wandtablet", { local_only: true })],
          tokens: [{ name: "Node-RED", account: "Node-RED", account_id: "u_red", account_active: true, created: "2025-10-28T00:00:00+00:00", days: 412, old: true }] };
      }
      if (t.endsWith("/access")) return { schema: 1, with_access: 3, external: 3, high: 3, entries: [
        { entry_id: "e4", domain: "hassio", title: "Supervisor", iot_class: "local_polling", disabled: false, access: [{ kind: "system_root", detail: "Supervisor" }], flows: ["local", "system"], gps: false, camera: false, external: false, risk: "high" },
        { entry_id: "e5", domain: "mobile_app", title: "Pixel", iot_class: "local_push", disabled: false, access: [{ kind: "location", detail: "Companion App" }], flows: ["external", "gps", "local"], gps: true, camera: false, external: true, risk: "high", change: "new", change_at: "2026-10-18T08:00:00+00:00" },
        { entry_id: "e6", domain: "zha", title: "Zigbee", iot_class: "local_polling", disabled: false, access: [{ kind: "radio", detail: "Zigbee" }], flows: [], gps: false, camera: false, external: false, risk: "high" },
        { entry_id: "e7", domain: "alexa_media", title: "Alexa", iot_class: "cloud_polling", disabled: false, access: [{ kind: "cloud_api", detail: "Amazon" }], flows: ["cloud", "external"], gps: false, camera: false, external: true, risk: "medium", known: { at: "2026-09-12T08:00:00+00:00", reason: null } },
        { entry_id: "e8", domain: "dwd_weather", title: "${language === "en" ? "Weather map" : "Wetterkarte"}", iot_class: "cloud_polling", disabled: false, access: [], flows: [], gps: false, camera: false, external: true, risk: "medium", change: "new", change_at: "2026-10-20T08:00:00+00:00" }],
        inbound: [{ kind: "http_external_url", name: "http_external_url", state: "unsafe", level: "warn", set: true, found: ["http://home.example.org"], key: "k_url", ignore_info: null }, { kind: "http_proxies", name: "http_proxies", state: "fine", level: "ok", set: true }, { kind: "nabu_casa", name: "Nabu Casa", state: "on", level: "ok" }, { kind: "vpn", name: "WireGuard", slug: "a0d7b954_wireguard", state: "running", level: "ok" }],
        webhooks: [{ object_id: "automation.a1", name: "Webhook 1", local_only: false, enabled: true, methods: ["POST"] }, { object_id: "automation.a2", name: "Webhook 2", local_only: true, enabled: true, methods: [] }],
        apps_available: true, apps: [
          { slug: "a0d7b954_ssh", name: "Advanced SSH & Web Terminal", state: "started", version: "21.0.0", checked: true, risk: "high", access: [{ kind: "full_access", detail: null, level: "high" }, { kind: "privileged", detail: "SYS_ADMIN, NET_ADMIN", level: "high" }, { kind: "supervisor_api", detail: "manager", level: "high" }, { kind: "host_network", detail: null, level: "medium" }, { kind: "apparmor_off", detail: null, level: "medium" }], change: "raised", change_at: "2026-10-19T08:00:00+00:00" },
          { slug: "core_mosquitto", name: "Mosquitto broker", state: "started", version: "6.5.1", checked: true, risk: "medium", access: [{ kind: "supervisor_api", detail: "default", level: "medium" }, { kind: "auth_api", detail: null, level: "medium" }] },
          { slug: "core_zwave_js", name: "Z-Wave JS", state: "stopped", version: "0.9.0", checked: true, risk: "low", access: [{ kind: "devices", detail: "/dev/ttyUSB0", level: "low" }] }] };
      if (t.endsWith("/preflight")) return { state: { ha_version: "2026.10.0", backup: { available: true, configured: true, newest: "x", age_hours: 70 }, repairs: [], failed_entries: [], broken: [], pending_updates: [] }, checks: [{ check: "backup", level: "ok" }, { check: "repairs", level: "ok", count: 0 }, { check: "failed_entries", level: "ok", count: 0 }, { check: "broken", level: "ok", count: 0 }], record: null, after: null };
      if (t.endsWith("/cleanup_round")) {
        const rows = data.findings.filter(f => !f.ignored).filter((f, i) => i % 5 + 1 === 4).map((f, i) => { const [type, id] = el.findingKey(f).split(/:(.*)/); return { finding_key: f.key, object_type: type, object_id: id, name: el.findObject(el.findingKey(f))?.name || id, kind: i === 20 ? "merge" : i % 7 === 6 ? "disable_entity" : "remove_entity", group: i < 18 ? "safe" : i < 22 ? "look" : "blocked", verdict: "ok", reasons: i < 18 ? [] : ["used_possible"], duplicate_of: i === 20 ? "sensor.beispiel_1" : undefined }; });
        return { rows, total: rows.length, limited: false };
      }
      if (t.endsWith("/first_cleanup") || t.endsWith("/first_cleanup_set") || t.endsWith("/first_cleanup_later")) {
        const fcs = window.__fc ||= { started_at: null, start_count: 0, stage: 1, done: [], finished_at: null };
        const open = data.findings.filter(f => !f.ignored);
        if (t.endsWith("/first_cleanup_set")) {
          if (msg.action === "begin") Object.assign(fcs, { started_at: "2026-10-22T08:00:00+00:00", start_count: open.length });
          else if (msg.action === "reset") Object.assign(fcs, { started_at: null, start_count: 0, stage: 1, done: [], finished_at: null });
          else if (msg.action === "stage") { fcs.stage = msg.stage; if (msg.done === true && !fcs.done.includes(msg.stage)) fcs.done.push(msg.stage); if (fcs.done.length === 5) fcs.finished_at = "2026-10-22T09:00:00+00:00"; }
        }
        const stages = { 1: [], 2: [], 3: [], 4: [], 5: [] };
        open.forEach((f, i) => stages[window.__fcAll2 ? 2 : i % 5 + 1].push(f.key));
        return { state: { ...fcs, done: [...fcs.done] }, offered: !fcs.started_at, open: open.length, later_days: 90, stages, put_off: stages[5].length };
      }
      if (t.endsWith("/fix_ways")) return { ways: [{ way: "cleanup_round", kind: "panel", recommended: true }, { way: "mark", kind: "panel", recommended: false }, { way: "object_actions", kind: "panel", recommended: false }] };
      return {}; } };
  for (let i = 0; i < 50 && !el.data; i++) await wait(100);
  const plan = q.get("plan");
  if (plan) {
    const act = (kind, extra = {}) => ({ kind, object_id: "sensor.beispiel_" + kind.length, name: (language === "en" ? "Example sensor " : "Beispielsensor ") + kind, verdict: "ok", executable: true, reasons: [], used_by: [], ...extra });
    el.plan = { plan_id: "p1", created_at: new Date().toISOString(), status: plan === "running" ? "running" : "dry_run", executed: false, summary: { total: 3, ok: 2, review: 0, blocked: 1 },
      backup: plan === "running" ? { job_id: "a1b2c3", at: new Date().toISOString() } : undefined,
      actions: [act("remove_entity"), act("migrate_meter", { object_id: "sensor.alt", target: "sensor.neu", name: language === "en" ? "Old meter" : "Zähler alt" }),
        act("remove_entity", { object_id: "sensor.x", name: language === "en" ? "In use" : "Genutzt", verdict: "blocked", executable: false, reasons: ["used_certain"], used_by: [{ source: "automation:automation.a1", relation: "TARGETS", confidence: "certain" }] })] };
    if (plan === "running") el.planProgress = { done: 1, total: 2 };
  }
  if (q.get("view")) { el.view = q.get("view"); if (el.view === "changes") await el.loadCompare(); }
  if (q.get("view") === "batteries" && !q.get("bulk")) {
    const names = ["", "Bewegungsmelder Flur", "Rauchmelder Kinderzimmer", "Türsensor Haustür mit einem ziemlich langen Namen", "Handsender Rollladen", "Fenstersensor Bad", "Thermostat Wohnzimmer", "Tasten-Fernbedienung", "Mähroboter-Ladestation", "Wassermelder Keller"], areas = el.data.objects.filter(o => o.object_type === "area");
    for (let i = 1; i < 24; i++) {
      const volts = i === 7 || i === 8, gone = i === 2;
      el.data.objects.push({ object_type: "device", object_id: "akkudev" + i, name: names[i] || "Sensor " + i, manufacturer: "Aqara", model: "MCCGQ11LM", status: "active", area_id: areas[i % 5]?.object_id });
      el.data.objects.push({ object_type: "entity", object_id: "sensor.akku_" + i, name: "Batterie", device_id: "akkudev" + i, area_id: areas[i % 5]?.object_id, device_class: "battery", platform: "mqtt", unit: volts ? "V" : "%", status: gone ? "unavailable" : "active", state: gone ? "unavailable" : volts ? "3" : String(i === 1 ? 7 : Math.min(100, 18 + i * 4)) });
    }
    el.data = { ...el.data, objects: [...el.data.objects] }; el.batteryTrend = null; el._btRequested = false;
    el.render(); await wait(200);
  }
  if (q.get("tour")) {
    const step = Number(q.get("tour")), view = { 0: "firstcleanup", 4: "round", 6: "firstcleanup" }[step] || "findingsNav";
    if (step === 2) { // devices that have been off for long, as this stage asks about them
      const names = ["Drucker Büro", "Weihnachtsbeleuchtung", "Fernseher Gästezimmer", "Ventilator", "Alte Steckdose Keller"];
      data.objects.push(...names.map((name, i) => ({ object_type: "device", object_id: "off" + i, name, manufacturer: "Example", model: "X" + i, status: "unavailable" })));
      data.findings = names.map((_, i) => ({ key: "off" + i, rule_id: "device.down", object_id: "off" + i, classification: "unavailable", topic: "down", impact: "low", confidence: 0.9, ignored: false, long_off: true, evidence: [], first_detected_at: new Date(Date.now() - (124 - 9 * i) * 864e5).toISOString() }));
    }
    if (q.get("tstale")) { // silent sensors of one integration, beside single cases
      const names = ["Bodenfeuchte Hochbeet", "Steckdose Garten Leistung", "Wassermelder Waschküche", "Rauchmelder Flur Batterie", "Fenstersensor Dachboden mit einem langen Namen", "Regenmenge", "Temperatur Gefrierschrank"];
      data.objects.push({ object_type: "config_entry", object_id: "mq", domain: "mqtt", integration_name: "MQTT", name: "MQTT", status: "active" }, ...names.map((name, i) => ({ object_type: "entity", object_id: "sensor.still" + i, name, status: "active", platform: "mqtt", config_entry_id: "mq", stale_override: i === 1 ? 168 : null })));
      const found = names.map((_, i) => ({ key: "still" + i, rule_id: "entity.stale", object_id: "sensor.still" + i, classification: "stale", topic: "stale", impact: "high", confidence: 0.9 - i / 100, ignored: false, first_detected_at: new Date(Date.now() - 2 * 864e5).toISOString(), evidence: [{ last_activity: new Date(Date.now() - (208 + 20 * i) * 36e5).toISOString(), idle_hours: 208 + 20 * i, limit_hours: 168, ...(i === 0 ? { longest_pause_hours: 190 } : {}) }] }));
      data.findings = found.flatMap((f, i) => [f, ...data.findings.slice(4 * i, 4 * i + 4)]); // the others keep their places
    }
    el._rev = (el._rev || 0) + 1; el._index = null; // the objects are looked up anew
    if (step === 5) data.findings.filter(f => !f.ignored).forEach((f, i) => { if (i % 5 === 4) f.rule_id = ["entity.state_unavailable", "entity.state_unavailable", "entity.state_unknown", "entity.stale"][Math.floor(i / 5) % 4]; }); // several kinds
    const mine = data.findings.filter(f => !f.ignored).filter((f, i) => step === 2 || (step === 6 ? i % 12 === 0 : i % 5 + 1 === step)), at = new Date(Date.now() - 3600000).toISOString();
    const acts = ["later", "keep", "mark", "skip"], log = mine.slice(0, step === 2 ? 1 : 4).map((f, i) => ({ id: "l" + i, at, stage: step === 6 ? 3 : step, action: acts[i], key: f.key, keys: [f.key], n: 1, name: el.findObject(el.findingKey(f))?.name || f.object_id }));
    if (step === 2) window.__fcAll2 = true;
    window.__fc = { started_at: step ? at : null, start_count: step === 6 ? 126 : 60, stage: step || 1, done: step === 6 ? [1, 2, 3, 4, 5] : [], finished_at: step === 6 ? at : null, log, last: step ? null : { started_at: new Date(Date.now() - 5 * 864e5).toISOString(), ended_at: new Date(Date.now() - 4 * 864e5).toISOString(), cards_done: 15, cards_left: 14, findings: 22, closed: true, log: [] } };
    if (step === 6) data.findings.filter(f => log.some(e => e.key === f.key && ["later", "keep"].includes(e.action))).forEach((f, i) => { f.ignored = true; f.ignore_info = { kind: i ? "keep" : "snooze", until: new Date(Date.now() + (i ? 365 : 90) * 864e5).toISOString() }; });
    el.fc = null; el.view = view; if (step === 4) el.openRound(); el.fcWiz = { step, on: true }; el.render(); await wait(400); el.render();
    if (q.get("tstale") === "2") { el.tourAlikeSet(true); el.tourAlikeOne("still3", false); await wait(100); }
    if (q.get("tdone")) { el.tourOpen("done:l1"); await wait(100); }
  }
  if (q.get("fopen")) el.findOpen = el.fxEntries()[Number(q.get("fopen")) - 1]?.id || "";
  if (q.get("vtab")) el.viewTab = { ...(el.viewTab || {}), [q.get("view")]: q.get("vtab") };
  if (q.get("isel")) el.invSel = new Set(el.data.objects.filter(o => o.object_type === "entity").slice(0, Number(q.get("isel"))).map(o => o.object_id));
  if (q.get("iarea")) el.invState().f.area = [el.areaCounts()[0][0]];
  if (q.get("wid")) { el.wlOpen = q.get("wid"); el._wlFor = ""; }
  if (q.get("wopen")) { el.render(); await wait(300); el.render(); el.wlOpen = el._wlNav?.[Number(q.get("wopen")) - 1]?.id || ""; el.render(); }
  // One entity of the recorder is open and to be left out of the history.
  if (q.get("wexclude")) { el.render(); await wait(300); el.ensureCosts(); await wait(200); el.excludeSel.add(q.get("wexclude")); el.wlOpen = q.get("wexclude"); el.render(); await wait(100); }
  // The first rows of a rebuilt list are picked.
  if (q.get("wpick")) { el.render(); await wait(300); [...el.shadowRoot.querySelectorAll(".wllist .selbox")].slice(0, Number(q.get("wpick"))).forEach(box => { box.checked = true; box.dispatchEvent(new Event("change")); }); el.render(); }
  if (q.get("settings")) el.settingsTab = q.get("settings");
  if (q.get("editor")) {
    el.monitorForm = { name: document.documentElement.lang === "en" ? "Front door" : "Haustür", description: "", notify: true, members: [
      { object_key: "entity:sensor.beispiel_7", required: true, rules: [{ kind: "freshness", value: 24 }] },
      { object_key: "automation:automation.a1", required: true, rules: [] },
    ] };
    el.monitorPreview = { state: "unverified", reason: "rule_no_timestamp", reason_key: "entity:sensor.beispiel_7", members: [
      { object_key: "entity:sensor.beispiel_7", state: "unverified", reason: "rule_no_timestamp" },
      { object_key: "automation:automation.a1", state: "ok", reason: "active" },
    ] };
    el.monitorQuery = "sensor";
  }
  if (q.get("unref")) el.unrefTab = q.get("unref");
  if (q.get("xfer")) {
    const [a, b, c] = el.data.orphaned_statistics, target = n => el.data.objects.filter(o => o.object_type === "entity")[n].object_id;
    el.purgeSel = new Set([a.statistic_id, b.statistic_id, c.statistic_id]);
    const cand = n => [{ object_id: target(n), name: target(n), score: 5, reasons: ["same_unit"] }];
    el.xfer = { loading: false, error: "", followEnergy: true, texts: {}, choices: { [a.statistic_id]: target(0), [b.statistic_id]: target(1) },
      pairs: [a, b, c].map((o, i) => ({ object_id: o.statistic_id, name: o.statistic_id, unit: o.unit, candidates: cand(i) })),
      spans: { [a.statistic_id]: { first: 0, last: 3600 * 40, rows: 40, unit: "kB/s", family: "data_rate" }, [target(0)]: { first: 3600 * 20, last: 3600 * 200, rows: 180, unit: "Mbit/s", family: "data_rate" }, [b.statistic_id]: { first: 0, last: 3600 * 40, rows: 40, unit: "°C", family: "temperature" }, [target(1)]: { first: 3600 * 100, last: 3600 * 200, rows: 100, unit: "kWh", family: "energy" } } };
  }
  if (q.get("bulk")) {
    const ids = ["sensor.beispiel_1", "sensor.beispiel_2", "sensor.beispiel_3"], kind = q.get("bulk");
    if (kind === "bat") { for (const o of el.data.objects) if (ids.includes(o.object_id)) { o.device_class = "battery"; o.status = "active"; o.state = "55"; o.unit = "%"; } el.batteryTrend = { available: true, rows: [], types: {}, custom_types: [] }; el.batSel = new Set(ids); el.batBulk = { type: "" }; }
    else if (kind === "unref") { el.unrefSel = new Set(ids); el.unrefBulk = { days: 365, reason: "", markKind: "" }; }
    else { el.viewTab = { ...(el.viewTab || {}), exceptions: "objects" }; el.markSel = new Set(el.data.objects.filter(o => o.mark).map(o => o.object_type + ":" + o.object_id)); el.markBulk = { kind: kind === "marks-kind" ? "kind" : "review", days: 365 }; }
  }
  if (q.get("fix")) {
    // The page Fix of a possible duplicate with a working twin: an entity finding turned into one.
    const f = el.data.findings.find(x => x.rule_id.startsWith("entity.") && !x.ignored), twin = el.data.objects.find(o => o.object_type === "entity" && o.object_id !== f.object_id);
    Object.assign(f, { rule_id: "entity.possible_duplicate", affected_object: twin.object_id, topic: "unneeded", confidence_level: "likely", confidence: 0.7 });
    el.findObject("entity:" + f.object_id).duplicate_of = twin.object_id;
    await el.openFix(f.key);
  }
  if (q.get("graph")) { el.graphSelected = el.findObject(q.get("gobj")); el.graphDepth = 3; el.view = "graph"; }
  if (q.get("gsel")) { el.graphSelected = el.findObject(q.get("gsel")); el.graphTrail = (q.get("gway") || "").split(",").filter(Boolean).map(k => el.findObject(k)); el.view = "graph"; }
  else if (q.get("object")) { await el.openObject(el.findObject(q.get("object"))); el.detailTab = q.get("tab") || "overview"; }
  el.render();
  await wait(300);
  if (q.get("axe") && window.axe) {
    const result = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
    const out = result.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, count: v.nodes.length, sample: v.nodes.slice(0, 2).map(n => n.html.slice(0, 160)) }));
    if (el._renderErrors?.size) out.push({ id: "render-error", impact: "critical", help: "the view could not be drawn", count: el._renderErrors.size, sample: [...el._renderErrors].slice(0, 2) });
    const text = JSON.stringify(out);
    if (q.get("inner")) parent.postMessage({ axe: text }, "*");
    else document.body.insertAdjacentHTML("beforeend", "<pre id=axe-result>" + btoa(unescape(encodeURIComponent(text))) + "</pre>");
  }
  document.body.dataset.ready = "1";
})();
</script></body></html>`;

// Chrome will not make a window narrower than about 500 px, so narrower sizes are shown in an iframe
// of the real width: media queries look at the iframe, not at the window.
const FRAME = `<!doctype html><html><head><meta charset="utf-8"><title>frame</title><style>body{margin:0;background:#888}iframe{border:0;display:block;background:#fff}</style></head><body>
<script>
  const q = new URLSearchParams(location.search), w = q.get("w"), h = q.get("h");
  q.delete("w"); q.delete("h"); q.set("inner", "1");
  const f = document.createElement("iframe"); f.width = w; f.height = h; f.src = "/?" + q.toString(); document.body.appendChild(f);
  addEventListener("message", e => { if (e.data && e.data.axe) document.body.insertAdjacentHTML("beforeend", "<pre id=axe-result>" + btoa(unescape(encodeURIComponent(e.data.axe))) + "</pre>"); });
</script></body></html>`;

// The panel loads its fonts and logo from the integration's own paths; without them Chrome waits for
// requests that never succeed and a screenshot with a virtual time budget never finishes.
const COMPONENT = path.join(root, "custom_components/ha_housekeeper");
function asset(pathname) {
  const texts = /^\/ha_housekeeper\/i18n\/([\w-]+\.json)$/.exec(pathname); // the language files the panel loads on demand
  if (texts && fs.existsSync(path.join(COMPONENT, "frontend/i18n", texts[1]))) return ["application/json", fs.readFileSync(path.join(COMPONENT, "frontend/i18n", texts[1]))];
  const font = /^\/ha_housekeeper\/fonts\/([\w.-]+\.woff2)$/.exec(pathname);
  const file = font ? path.join(COMPONENT, "fonts", font[1]) : pathname === "/ha_housekeeper/logo.png" ? path.join(COMPONENT, "brand/logo.png") : null;
  if (!file || !fs.existsSync(file)) return null;
  return [font ? "font/woff2" : "image/png", fs.readFileSync(file)];
}

function serve(data) {
  const panel = buildPanel();
  const axePath = process.env.AXE_PATH || path.join(root, "node_modules/axe-core/axe.min.js");
  const routes = {
    "/": ["text/html", PAGE], "/frame": ["text/html", FRAME], "/panel.js": ["text/javascript", panel], "/data.json": ["application/json", JSON.stringify(data)],
    "/demo.js": ["text/javascript", fs.readFileSync(path.join(root, "scripts/ui-check-demo.js"), "utf8")],
    "/stock.js": ["text/javascript", fs.readFileSync(path.join(root, "scripts/ui-check-stock.js"), "utf8")],
    "/space.js": ["text/javascript", fs.readFileSync(path.join(root, "scripts/ui-check-space.js"), "utf8")],
    "/care.js": ["text/javascript", fs.readFileSync(path.join(root, "scripts/ui-check-care.js"), "utf8")],
    "/trend.json": ["application/json", JSON.stringify(TREND)],
    "/axe.js": ["text/javascript", fs.existsSync(axePath) ? fs.readFileSync(axePath, "utf8") : "window.axe=undefined;"],
  };
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const pathname = new URL(req.url, "http://x").pathname;
      const hit = routes[pathname] || asset(pathname);
      if (!hit) { res.writeHead(404).end(); return; }
      res.writeHead(200, { "content-type": Buffer.isBuffer(hit[1]) ? hit[0] : `${hit[0]}; charset=utf-8` }).end(hit[1]);
    }).listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port, hasAxe: fs.existsSync(axePath) }));
  });
}

// Each Chrome run gets its own profile so that several can run side by side. A job that fails is
// reported with its view, size and scheme and the others carry on (--fail-fast stops at the first).
async function pool(jobs, size, worker) {
  const queue = [...jobs], results = [], errors = [];
  await Promise.all(Array.from({ length: size }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try { results.push(await worker(job)); } catch (err) {
        const where = `${job.view}/${job.viewport}/${job.scheme}`;
        console.error(`failed: ${where}: ${err.message}`);
        errors.push(where);
        if (flag("fail-fast")) queue.length = 0;
      }
    }
  }));
  if (errors.length) failed = true;
  return results;
}

const NARROW = 500; // window sizes below this go through the frame
const pageUrl = (port, view, [w, h], scheme, extra = "") => w < NARROW
  ? `http://127.0.0.1:${port}/frame?w=${w}&h=${h}&${VIEWS[view]}&scheme=${scheme}${extra}`
  : `http://127.0.0.1:${port}/?${VIEWS[view]}&scheme=${scheme}${extra}`;
const windowSize = ([w, h]) => [Math.max(w, NARROW), h];

const chromeArgs = (profile, w, h) => ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile}`, `--window-size=${w},${h}`, "--virtual-time-budget=3000"];

let failed = false;
const out = path.resolve(arg("out", path.join(os.tmpdir(), "ha-housekeeper-ui-check")));
const views = (arg("views", Object.keys(VIEWS).join(","))).split(",").filter(v => VIEWS[v]);
const viewports = (arg("viewports", Object.keys(VIEWPORTS).join(","))).split(",").filter(v => VIEWPORTS[v]);
fs.mkdirSync(out, { recursive: true });
const chrome = chromePath();
const { server, port, hasAxe } = await serve(showcase(Number(arg("objects", 400))));
if (flag("serve")) { // for looking at the page in any browser; Ctrl-C ends it
  console.log(`http://127.0.0.1:${port}/?${VIEWS[views[0]] || VIEWS.overview}&scheme=light`);
  await new Promise(() => {});
}
const root_profile = fs.mkdtempSync(path.join(os.tmpdir(), "hk-chrome-"));
const jobsParallel = Number(arg("jobs", 3));
let counter = 0;
const withProfile = async fn => {
  const profile = path.join(root_profile, String(counter++));
  return fn(profile);
};
try {
  const shots = [];
  for (const view of views) for (const viewport of viewports) for (const scheme of SCHEMES) shots.push({ view, viewport, scheme });
  const files = await pool(shots, jobsParallel, ({ view, viewport, scheme }) => withProfile(async profile => {
    const size = VIEWPORTS[viewport], [w, h] = windowSize(size), file = path.join(out, `${view}-${viewport}-${scheme}.png`);
    fs.rmSync(file, { force: true });
    // Some views never go idle in headless Chrome, so the virtual time budget never ends;
    // --timeout makes Chrome take the shot after 15 s, well inside the 45 s this script waits.
    await runChrome(chrome, [...chromeArgs(profile, w, h), "--timeout=15000", `--screenshot=${file}`, pageUrl(port, view, size, scheme)], { timeout: 45000, until: written(file) });
    return file;
  }));
  for (const file of files.sort()) console.log(file);
  if (flag("axe")) {
    if (!hasAxe) throw new Error("axe-core not found: npm install --no-save axe-core@4.10.2, or set AXE_PATH");
    const seen = new Map(), scans = [];
    for (const view of views) for (const viewport of ["desktop", "mobile"]) for (const scheme of SCHEMES) scans.push({ view, viewport, scheme });
    const found = await pool(scans, jobsParallel, ({ view, viewport, scheme }) => withProfile(async profile => {
      const size = VIEWPORTS[viewport], [w, h] = windowSize(size);
      const { stdout: dom } = await runChrome(chrome, [...chromeArgs(profile, w, h), "--dump-dom", pageUrl(port, view, size, scheme, "&axe=1")], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 90000 });
      const match = /<pre id="axe-result">(.*?)<\/pre>/s.exec(dom);
      return { view, viewport, scheme, violations: match ? JSON.parse(Buffer.from(match[1].trim(), "base64").toString("utf8")) : null };
    }));
    for (const { view, viewport, scheme, violations } of found) {
      if (!violations) { console.log(`axe: no result for ${view} ${viewport} ${scheme}`); failed = true; continue; }
      for (const v of violations) {
        const entry = seen.get(v.id) || { ...v, where: new Set() };
        entry.where.add(`${view}/${viewport}/${scheme}`); seen.set(v.id, entry);
      }
    }
    for (const v of [...seen.values()].sort((a, b) => String(a.impact).localeCompare(String(b.impact)))) {
      console.log(`axe ${v.impact} ${v.id}: ${v.help} (${v.count} nodes in ${[...v.where].join(", ")})`);
      for (const html of v.sample) console.log(`    ${html}`);
      if (v.impact === "serious" || v.impact === "critical") failed = true;
    }
    if (!seen.size) console.log("axe: no violations");
  }
} finally {
  server.close();
  try { fs.rmSync(root_profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* Chrome may still be flushing its profile */ }
}
process.exit(failed ? 1 : 0);
