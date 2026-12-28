// RunsNewMixin: the automations in the shared frame (33-worklist.js): one list with their runs, errors and checks.
// The former tabs are in 27-runs.js and 46-diagnostics.js; the scripts keep what they show.
const RUN_BOX_DAY = 4; // up to this many runs a day each one gets a box
const RUN_FINDING_RULES = ["automation.run_failing", "automation.never_ok"];

class RunsNewMixin {
  runsViewNew() {
    this.ensureQuality(); this.ensureRuns();
    const d = this.diagState(), q = d.quality, r = this.runs, ready = Boolean(q && r && !d.error && !this.runsError);
    const items = ready ? this.runPoints() : [], todo = items.filter(item => item.level !== "good"), scripts = ready ? (q.scripts || []).filter(s => s.worst === "red" || s.worst === "warn") : [];
    const tabs = [
      { id: "automations", label: this.t("runs"), count: todo.length, tone: todo.some(item => item.level === "now") ? "red" : todo.length ? "warn" : "" },
      { id: "scripts", label: this.t("scTab"), count: scripts.length, tone: scripts.some(s => s.worst === "red") ? "red" : scripts.length ? "warn" : "" },
    ];
    const tab = this.viewTabOf("runs", tabs, "automations");
    const page = { id: "runs", tab, tabs };
    if (tab === "scripts") return this.worklist({ ...page, body: this.scriptsView() });
    const state = d.error || this.runsError ? this.notice("err", d.error || this.runsError) : !q ? this.skeleton("qualityLoading") : !r ? this.skeleton("runsLoading") : "";
    const on = item => item.row.status !== "disabled", now = items.filter(item => item.level === "now").length;
    return this.worklist({
      ...page, title: this.t("rwTitle"), hint: this.t("rwHint"), items, state, at: this.loadedAt("runs"), loading: this.busy || this.runsLoading || d.loading, refresh: "data-runs-scan", refreshHint: this.t("rwRefreshHint"),
      sub: `${this.tCount("rwSub", items.length)}, ${now ? this.tCount("rwSubBad", now) : this.t("rwSubFine")}`,
      levels: { now: this.t("rwNow"), soon: this.t("rwSoon"), good: this.t("rwGood") }, axis: this.runsAxis(), empty: this.t("qualityNone"),
      sorts: [
        { key: "runs", label: "runsColRuns", dir: "desc", get: item => item.row.runs },
        { key: "errors", label: "runsColErrors", dir: "desc", get: item => item.row.errors },
        { key: "duration", label: "runsColDuration", dir: "desc", get: item => item.run?.mean_ms ?? null },
        { key: "conditions", label: "runsColConditions", dir: "desc", get: item => item.run?.conditions ?? null },
        { key: "quality", label: "rwQuality", dir: "desc", get: item => item.poor },
      ],
      filters: [
        { name: "state", label: "sysColState", all: this.t("ovFilterState"), options: [["on", this.t("ovStateOn")], ["off", this.t("ovStateOff")]] },
        { name: "runs", label: "runsColRuns", all: this.t("ovFilterRuns"), options: [["errors", this.t("ovRunsErrors")], ["never_ok", this.t("dr_never_ok")], ["never", this.t("rwNone")]] },
        { name: "hint", multi: true, label: "rwBetter", all: this.t("rwAllHints"), options: this.runHints(items).map(([key]) => [key, this.runHintName(key)]) },
      ],
      filterFns: { state: (item, v) => on(item) === (v === "on"), runs: (item, v) => (v === "errors" ? item.row.errors > 0 : v === "never_ok" ? item.neverOk : item.row.runs === 0), hint: (item, v) => item.hints.includes(v) },
      exporter: { name: "automations", header: [this.t("utName"), "ID", this.t("sysColState"), this.t("runsColRuns"), this.t("runsColErrors"), this.t("runsColConditions"), `${this.t("runsColDuration")} (ms)`, ...DIM_ORDER.map(id => this.t(`dim_${id}`)), this.t("rwBetter")], rows: list => list.map(({ row: o, run, hints }) => [o.name, o.entity_id, o.status || "", o.runs ?? "", o.errors ?? "", run?.conditions ?? "", run?.mean_ms ?? "", ...DIM_ORDER.map(id => this.t(`ql_${o.dimensions[id].level}`)), hints.map(key => this.runHintName(key)).join("; ")]) },
      side: state ? "" : `${this.runErrorCard(items)}${this.runImproveCard(items)}`,
      foot: state ? "" : `${items.some(item => item.run?.lower_bound) ? `<p class="factnote">${this.t("rwPlus")}</p>` : ""}<p class="factnote">${this.esc(`${this.t("runsSince", { date: this.formatDate(r.since) })} ${this.excludedText(r.excluded)}`.trim())}</p>${this.howCounted("runsFootnote", this.runsLimits(r))}`,
      below: state ? "" : this.conflictsPanel(r),
    });
  }

  // The automations with their counted runs. Where the count cannot say it (it began lately, the object is left out, the list
  // was cut), the number stays unknown instead of a zero.
  runPoints() {
    const r = this.runs, byId = new Map((r?.items || []).map(row => [row.entity_id, row])), whole = !(r.total > r.items.length);
    this._runDays = null;
    const early = !r.since || Date.now() - Date.parse(r.since) < (r.window_days || 7) * 864e5, rank = { now: 0, soon: 1, good: 2 };
    const left = id => { const o = this.findObject(`automation:${id}`); return Boolean(o && (o.excepted || (o.labels || []).includes("housekeeper_ignore"))); };
    return (this.diagState().quality?.items || []).map(q => {
      const run = byId.get(q.entity_id), known = Boolean(run) || (whole && !left(q.entity_id));
      return this.runPoint({ ...q, runs: known ? run?.runs ?? 0 : null, errors: known ? run?.errors ?? 0 : null }, run, early);
    }).sort((a, b) => rank[a.level] - rank[b.level] || (b.row.errors || 0) - (a.row.errors || 0) || (b.row.runs || 0) - (a.row.runs || 0) || a.name.localeCompare(b.name, this.lang));
  }

  runPoint(row, run, early) {
    const off = row.status === "disabled", dims = DIM_ORDER.filter(id => row.dimensions[id]), found = (run?.findings || []).filter(f => f.level === "red" || f.level === "warn");
    const red = found.find(f => f.level === "red"), badDim = dims.find(id => row.dimensions[id].level === "red") || dims.find(id => row.dimensions[id].level === "warn");
    const idle = !off && !early && row.runs === 0, now = Boolean(red) || dims.some(id => row.dimensions[id].level === "red");
    const level = off ? "good" : now ? "now" : found.length || badDim || idle ? "soon" : "good", finding = red || found[0];
    const reason = badDim ? this.esc(row.dimensions[badDim].reasons.map(x => this.dimReason(x)).join(" · ")) : "", n = v => this.formatNumber(v);
    const line = off ? this.t("rwOff") : finding ? this.runFindingText(finding) : badDim ? reason : idle ? this.t("rwIdle") : row.runs === null ? this.t("rwRunsUnknown") : !row.runs ? this.t("rwNoneYet") : row.errors ? this.t("rwSomeErrors", { n: n(row.errors), m: n(row.runs) }) : this.t("rwAllFine");
    return {
      hints: [...dims.filter(id => row.dimensions[id].level === "info").flatMap(id => row.dimensions[id].reasons.map(x => x.key)), ...(run?.findings || []).filter(f => f.level === "info").map(f => f.kind)], neverOk: (run?.findings || []).some(f => f.kind === "never_ok"),
      poor: dims.reduce((sum, id) => sum + ({ red: 100, warn: 10, info: 1 }[row.dimensions[id].level] || 0), 0),
      id: row.entity_id, row, run, level, icon: "mdi:robot-outline", name: row.name, search: `${row.name} ${row.entity_id}`, line, ...(off ? { pill: this.t("ovStateOff"), tone: "mute" } : {}),
      value: row.runs === null ? "–" : row.errors ? this.t("rwOf", { n: n(row.errors), m: `${n(row.runs)}${run?.lower_bound ? "+" : ""}` }) : `${n(row.runs)}${run?.lower_bound ? "+" : ""}`, unit: row.errors ? this.t("rwWithError") : this.t(row.runs === 1 ? "rwRun" : "rwRuns"),
      viz: () => this.runBoxes(row, run), menu: () => this.runMenu(row), object: `automation:${row.entity_id}`, detail: () => this.runDetail({ row, run, level, off, found, badDim, idle, line, reason }),
    };
  }

  runDetail({ row, run, level, off, found, badDim, idle, line, reason }) {
    const f = this.data.findings.find(x => RUN_FINDING_RULES.includes(x.rule_id) && x.object_id === row.entity_id && !x.ignored && !this.isAside(x));
    const object = this.findObject(`automation:${row.entity_id}`), path = object && this.haPath(object), bad = level !== "good";
    const what = off ? [line] : [...found.map(x => this.runFindingText(x)), badDim && !found.length ? `${this.t(`dim_${badDim}`)}: ${reason}` : "", !found.length && !badDim ? `${line}.` : ""];
    const means = !bad ? "" : found.length ? found.map(x => this.t(`rfHint_${x.kind}`)) : badDim ? this.t(`rwMeans_${badDim}`) : idle ? this.t("rwMeansIdle") : "";
    const words = dim => (dim.reasons.length ? dim.reasons.map(x => this.dimReason(x)).join(" · ") : this.t(`ql_${dim.level}`));
    const checks = DIM_ORDER.filter(id => row.dimensions[id]).map(id => { const dim = row.dimensions[id], poor = dim.level === "red" || dim.level === "warn"; return `<dt>${this.t(`dim_${id}`)}</dt><dd${poor ? ' class="bad"' : ""}>${this.esc(words(dim))}</dd>`; }).join("");
    const notes = (run?.findings || []).filter(x => x.level === "info").map(x => this.runFindingText(x)).filter(Boolean), lower = run?.lower_bound;
    const days = run?.errors_per_day && run.runs ? this.runDayRows(run) : null, chart = days ? this.fxRuns({ days }) : null;
    return {
      what, means, figure: [row.errors ? this.t("fxRunsSum", { n: this.formatNumber(row.errors), m: this.formatNumber(row.runs) }) : row.runs === null ? "" : `${this.formatNumber(row.runs)} ${this.t(row.runs === 1 ? "rwRun" : "rwRuns")}`].join(""),
      actionHtml: f ? `${this.fxDo({}, f)}<p class="factnote">${this.t("rwSamePoint")}</p>` : bad && path ? `<div class="fxdo"><button type="button" class="btn primary" data-ha-path="${this.esc(path)}">${this.t("rwOpen")}</button><p>${this.t("rwOpenHint")}</p></div>` : "",
      chart: chart ? `<div class="fxev"><h3>${chart[0]}</h3><p>${this.esc(chart[1])}</p>${chart[2]}</div>` : "",
      facts: run ? [[this.t("runsColRuns"), lower ? `${this.formatNumber(run.runs)}+, ${this.t("runsLowerBound")}` : ""], [this.t("runsColConditions"), run.conditions ? this.formatNumber(run.conditions) : ""], [this.t("runsColDuration"), run.mean_ms ? `${this.runsDuration(run.mean_ms)} / ${this.runsDuration(run.max_ms)}` : ""]] : [],
      extra: `${notes.length ? `<div class="fxq"><h3>${this.t("rwNotes")}</h3>${notes.map(text => `<p>${text}</p>`).join("")}</div>` : ""}<div class="fxq"><h3>${this.t("rwChecks")}</h3><dl class="wlfacts">${checks}</dl></div>`,
    };
  }

  runMenu(row) {
    const object = this.findObject(`automation:${row.entity_id}`), path = object && this.haPath(object);
    return this.rowMenuHtml([path ? ["mdi:open-in-new", "rwOpen", `data-ha-path="${this.esc(path)}"`] : null, ["mdi:information-outline", "decOpenObject", `data-object="${this.esc(`automation:${row.entity_id}`)}"`]].filter(Boolean));
  }

  // The days of the counted week, oldest first; the server counts in UTC days.
  runDays() { return (this._runDays ||= Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10))); }
  runDayRows(run) { return this.runDays().map((day, i) => ({ day, runs: run.per_day[i] || 0, errors: run.errors_per_day?.[i] || 0 })); }
  runWeekday(day) { return this.formatter("fxwd", lang => new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" })).format(new Date(`${day}T00:00:00Z`)); }
  runsAxis() { return `<span class="wlruns">${this.runDays().map(day => `<small>${this.esc(this.runWeekday(day))}</small>`).join("")}</span>`; }

  // A box for each run in the column of its day, errors first: within a day the order is not known.
  runBoxes(row, run) {
    if (!run?.runs) return "";
    const most = Math.max(...run.per_day);
    if (!run.errors_per_day) return `<span class="wltxt">${this.t("rwCount", { n: this.formatNumber(run.runs) })}</span>`;
    if (most > RUN_BOX_DAY) return `<span class="wltxt">${this.t("rwPerDay", { n: this.formatNumber(Math.max(1, Math.round(run.runs / run.per_day.length))) })}</span>`;
    const label = run.errors ? this.t("fxRunsSum", { n: this.formatNumber(run.errors), m: this.formatNumber(run.runs) }) : this.t("rwCount", { n: this.formatNumber(run.runs) });
    return `<span class="wlruns" role="img" aria-label="${this.esc(label)}">${this.runDayRows(run).map(d => `<span>${Array.from({ length: d.runs }, (_, i) => (i < d.errors ? '<i class="bad">×</i>' : "<i></i>")).join("")}</span>`).join("")}</span>`;
  }

  // The errors of the week per day: at most two automations by name, the rest together.
  runErrorCard(items) {
    const list = items.filter(item => item.run?.errors_per_day && item.run.errors), total = items.reduce((n, item) => n + (item.row.errors || 0), 0), runs = items.reduce((n, item) => n + (item.row.runs || 0), 0);
    const figure = this.ovFigure(this.tCount("rwErrors", total), this.t("rwOfRuns", { n: this.formatNumber(runs) }));
    if (!list.length) return this.wlCard(this.t("rwPerDayTitle"), "", `<div class="ovcbody">${figure}</div>`);
    const top = [...list].sort((a, b) => b.run.errors - a.run.errors), named = top.slice(0, 2), rest = top.slice(2);
    const parts = [...named.map((item, i) => ({ name: item.name, cls: `b${i + 1}`, days: item.run.errors_per_day })), ...(rest.length ? [{ name: this.t("rwRest"), cls: "b3", days: this.runDays().map((_, i) => rest.reduce((n, item) => n + (item.run.errors_per_day[i] || 0), 0)) }] : [])];
    const sums = this.runDays().map((_, i) => parts.reduce((n, p) => n + (p.days[i] || 0), 0)), most = Math.max(1, ...sums);
    const cols = this.runDays().map((day, i) => { const tip = `${this.runWeekday(day)}: ${parts.map(p => `${p.name} ${this.formatNumber(p.days[i] || 0)}`).join(", ")}`; return `<span title="${this.esc(tip)}"><span class="wlstack"><em>${sums[i] ? this.formatNumber(sums[i]) : ""}</em>${[...parts].reverse().map(p => (p.days[i] ? `<i class="${p.cls}" style="height:${((80 * p.days[i]) / most).toFixed(1)}%"></i>` : "")).join("")}</span><small>${this.esc(this.runWeekday(day))}</small></span>`; }).join("");
    const label = parts.map(p => `${p.name}: ${p.days.join(", ")}`).join("; ");
    return this.wlCard(this.t("rwPerDayTitle"), "", `<div class="ovcbody">${figure}<div class="wlcols" role="img" aria-label="${this.esc(label)}">${cols}</div><p class="wlkeys">${parts.map(p => `<span><i class="${p.cls}"></i>${this.esc(p.name)}</span>`).join("")}</p></div>`);
  }

  // Remarks that do not disturb: each with the automations it is about, the most frequent first.
  runHints(items) {
    const counts = new Map();
    for (const item of items) for (const key of new Set(item.hints)) counts.set(key, (counts.get(key) || 0) + 1);
    return [...counts].filter(([key]) => TEXT.en[`dr_${key}`] || RUN_FINDINGS[key]).sort((a, b) => b[1] - a[1]);
  }
  runHintName(key) { return TEXT.en[`dr_${key}`] ? this.t(`dr_${key}`).replace(/\{[^}]*\}\s*/g, "").trim() : this.t(RUN_FINDINGS[key][0]); }

  // A tap narrows the list to the automations of one remark.
  runImproveCard(items) {
    const list = this.runHints(items);
    if (!list.length) return "";
    this._wlId = "wl_runs_automations"; // the bars show the filter of this list, which is drawn after them
    return this.wlCard(this.t("rwBetter"), this.t("rwBetterSub"), list.map(([key, n]) => this.wlBy(this.runHintName(key), this.formatNumber(n), (100 * n) / list[0][1], "", `hint|${key}`)).join(""));
  }
}

Object.assign(TEXT.de, {
  rwNotes: "Gut zu wissen", rwPlus: "„+“ heißt mindestens: Der Speicher für die Ablaufverfolgung war voll, Läufe können fehlen.",
  rwTitle: "Wie laufen sie?", rwHint: "Letzte 7 Tage. Jedes Kästchen ist ein Lauf, × heißt Fehler", rwRefreshHint: "Startet einen neuen Scan und zählt danach die Läufe neu, damit diese Seite und die Befunde zusammenpassen.",
  rwSub: "{n} Automationen", rwSub1: "1 Automation", rwSubBad: "{n} davon brauchen dich jetzt", rwSubBad1: "eine davon braucht dich jetzt", rwSubFine: "keine braucht dich jetzt",
  rwNow: "Scheitert oder zeigt ins Leere", rwSoon: "Kein Lauf oder ein Schwachpunkt", rwGood: "Hier ist nichts zu tun", rwNone: "Kein Lauf in 7 Tagen",
  rwOff: "Ausgeschaltet", rwIdle: "Eingeschaltet, aber kein Lauf in den letzten 7 Tagen", rwRunsUnknown: "Ihre Läufe sind hier nicht bekannt", rwNoneYet: "Noch kein Lauf gezählt", rwAllFine: "Alle Läufe ohne Fehler", rwSomeErrors: "{n} von {m} Läufen mit Fehler", rwOf: "{n} von {m}", rwWithError: "mit Fehler", rwRun: "Lauf", rwRuns: "Läufe", rwCount: "{n} Läufe", rwPerDay: "etwa {n} am Tag",
  rwSamePoint: "Das ist derselbe Punkt wie unter „Befunde“. Was du hier entscheidest, gilt auch dort.", rwOpen: "In Home Assistant öffnen", rwOpenHint: "Öffnet die Automation in Home Assistant. Housekeeper ändert nichts.", rwChecks: "Sieben Prüfungen",
  rwMeansIdle: "Kaputt geht dadurch nichts. Vielleicht läuft sie nur selten oder nur zu einer Jahreszeit. Wenn nicht, sieh dir den Auslöser an.",
  rwMeans_integrity: "Ein Teil der Automation zeigt auf etwas, das fehlt oder gerade nicht erreichbar ist. Dieser Teil bewirkt nichts.", rwMeans_reliability: "Die Automation tut nicht immer, was sie soll.", rwMeans_effectiveness: "Sie läuft, erreicht aber dein Ziel nicht jedes Mal.", rwMeans_maintainability: "Sie funktioniert, ist später aber schwer zu ändern.", rwMeans_restart_safety: "Startet Home Assistant mitten im Lauf neu, wird der Rest nicht mehr ausgeführt.", rwMeans_efficiency: "Sie startet oft, ohne etwas zu bewirken.", rwMeans_conflicts: "Eine andere Automation schaltet vielleicht dasselbe Gerät anders. Einzelheiten stehen unter der Liste.",
  rwPerDayTitle: "Fehler pro Tag", rwErrors: "{n} Fehler", rwErrors1: "1 Fehler", rwOfRuns: "bei {n} Läufen in 7 Tagen", rwRest: "Übrige", rwBetter: "Ließe sich verbessern", rwBetterSub: "Stört den Betrieb nicht. Antippen zeigt die Automationen", rwAllHints: "Alle Hinweise", rwQuality: "Schwachpunkte",
});
Object.assign(TEXT.en, {
  rwNotes: "Good to know", rwPlus: "“+” means at least: the storage for traces was full, runs may be missing.",
  rwTitle: "How do they run?", rwHint: "Last 7 days. Each box is a run, × means an error", rwRefreshHint: "Starts a new scan and counts the runs again afterwards, so this page and the findings match.",
  rwSub: "{n} automations", rwSub1: "1 automation", rwSubBad: "{n} of them need you now", rwSubBad1: "one of them needs you now", rwSubFine: "none needs you now",
  rwNow: "Fails or points to nothing", rwSoon: "No run or a weak spot", rwGood: "Nothing to do here", rwNone: "No run in 7 days",
  rwOff: "Switched off", rwIdle: "Switched on, but no run in the last 7 days", rwRunsUnknown: "Its runs are not known here", rwNoneYet: "No run counted yet", rwAllFine: "All runs without an error", rwSomeErrors: "{n} of {m} runs with an error", rwOf: "{n} of {m}", rwWithError: "with an error", rwRun: "run", rwRuns: "runs", rwCount: "{n} runs", rwPerDay: "about {n} a day",
  rwSamePoint: "This is the same point as under “Findings”. What you decide here counts there too.", rwOpen: "Open in Home Assistant", rwOpenHint: "Opens the automation in Home Assistant. Housekeeper changes nothing.", rwChecks: "Seven checks",
  rwMeansIdle: "Nothing breaks because of this. Maybe it runs only rarely or only in one season. If not, look at its trigger.",
  rwMeans_integrity: "A part of the automation points to something that is missing or cannot be reached. That part has no effect.", rwMeans_reliability: "The automation does not always do what it should.", rwMeans_effectiveness: "It runs, but does not reach your goal every time.", rwMeans_maintainability: "It works, but will be hard to change later.", rwMeans_restart_safety: "If Home Assistant restarts in the middle of a run, the rest is not carried out.", rwMeans_efficiency: "It starts often without any effect.", rwMeans_conflicts: "Another automation may switch the same device differently. The details are below the list.",
  rwPerDayTitle: "Errors per day", rwErrors: "{n} errors", rwErrors1: "1 error", rwOfRuns: "in {n} runs in 7 days", rwRest: "Others", rwBetter: "Could be improved", rwBetterSub: "Does not disturb. Tap to see the automations", rwAllHints: "All remarks", rwQuality: "Weak spots",
});
