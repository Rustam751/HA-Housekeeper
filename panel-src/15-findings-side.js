// FindingsSideMixin: the charts of the new findings page. At the side the kinds of the open points and what came and went
// per day; in the open finding what proves it: when it was down, how its runs went, or how its battery drained.
const FX_FLOW_DAYS = 14, FX_FLOW_MIN = 3, FX_CHART_WAIT = 250, FX_RUN_BOXES = 4;

class FindingsSideMixin {
  // The cards at the side of the list; the simple view leaves the curves out.
  // With nothing open they make room for what Housekeeper is still watching.
  fxSide() {
    if (this.entryTotal()) return `${this.fxStart()}${this.fxKinds()}${this.fxFlow()}`;
    return `${this.fxStart()}${this.fxWatched()}` || this.fxFlow();
  }

  // The way into the cleanup, and below it the suggestions and incidents when there are any; without open points only those.
  fxStart() {
    this.ensureFirstCleanup?.(); this.ensureStability?.(); this.ensureWatches?.();
    const n = this.entryTotal(), often = this.oftenSuggestions?.().length || 0, incidents = this.incidents?.().length || 0;
    const row = (id, icon, text) => `<button type="button" class="fxhint" data-fx-hint="${id}" aria-expanded="${this.foldOpen(id, false)}"><ha-icon icon="${icon}"></ha-icon><span>${this.esc(text)}</span><ha-icon icon="mdi:chevron-${this.foldOpen(id, false) ? "up" : "right"}"></ha-icon></button>`;
    const start = n ? `<div class="fxstep"><span class="tile"><ha-icon icon="mdi:broom"></ha-icon></span><span class="row-text"><strong>${this.t("fxStepTitle")}</strong><small>${this.esc(this.tCount("fxStepText", n))}</small></span><button type="button" class="btn" data-fc-open>${this.t("fcButton")}</button></div>` : "";
    const rows = `${often ? row("often", "mdi:lightbulb-on-outline", this.tCount("hintOften", often)) : ""}${incidents ? row("corr", "mdi:update", this.tCount("hintCorr", incidents)) : ""}`;
    return start || rows ? `<section class="panel fxstart">${start}${rows}</section>` : "";
  }

  // What is being watched, an outage once at its cause.
  fxQuiet() {
    return this.data.findings.filter(f => { const cause = f.cause_id && this.causeById(f.cause_id)?.finding_key; return this.isQuietFinding(f) && (!cause || cause === f.key); });
  }

  fxWatched() {
    const list = this.fxQuiet();
    if (!list.length) return "";
    const rows = list.slice(0, 5).map(f => {
      const key = this.findingKey(f), object = this.findObject(key);
      return `<button type="button" class="fxwatched" data-object="${this.esc(key)}">${this.tile(object?.object_type || "entity", "mute")}<span class="row-text"><strong>${this.esc(object?.name || f.object_id)}</strong><small>${this.esc([f.first_detected_at ? this.t("fxFound", { age: this.relTime(f.first_detected_at) }) : "", this.quietWhy(f)].filter(Boolean).join(" · "))}</small></span></button>`;
    }).join("");
    return `<section class="panel"><div class="panelhead"><div><h2>${this.t("state_quiet")}</h2><p>${this.t("fxWatchedHint")}</p></div>${list.length > 5 ? `<button type="button" class="link" data-fstatus="quiet">${this.t("fxMoreN", { n: this.formatNumber(list.length - 5) })}</button>` : ""}</div>${rows}</section>`;
  }

  // The open points by kind, the way the list counts them. A click filters the list to one kind, a second one takes it back.
  fxKinds() {
    const kinds = {}, counts = {};
    for (const f of this.openFindings()) if (!this.isFollowerEntry(f)) (kinds[this.findingTopic(f)] ||= []).push(f);
    for (const t of Object.keys(kinds)) counts[t] = kinds[t].length;
    const topics = [...TOPIC_ORDER, ...Object.keys(counts).filter(t => !TOPIC_ORDER.includes(t))].filter(t => counts[t] || this.findingFilter === `topic:${t}`);
    if (!topics.length) return "";
    const lines = !this.isSimple() && (this.series?.points || []).filter(p => p.entry_topics).length >= SPARK_MIN_POINTS;
    const rows = topics.map(t => `<button type="button" class="k" data-finding-filter="topic:${this.esc(t)}" aria-pressed="${this.findingFilter === `topic:${t}`}"><span>${this.esc(this.t(`topic_${t}`))}</span><b>${this.formatNumber(counts[t] || 0)}</b>${lines ? this.sparkline(`entrytopic:${t}`, "bad", true) : ""}${counts[t] ? this.fxLevelBar(kinds[t]) : ""}</button>`).join("");
    return `<section class="panel fxkinds"><div class="panelhead"><div><h2>${this.t("fxKinds")}</h2><p>${lines ? `${this.t("fxKindsTrend", { n: this.formatNumber(SPARK_DAYS) })} ` : ""}${this.t("fxKindsTap")}</p></div></div>${rows}${lines || this.isSimple() ? "" : this.ovBuilding("sparkBuilding")}</section>`;
  }

  // How urgent the points of a kind are, counted by level like the list.
  fxLevelBar(list) {
    const counts = FX_LEVELS.map(l => [l, list.filter(f => { const at = this.entryLevel(f); return (FX_LEVELS.includes(at) ? at : "whenever") === l; }).length]).filter(([, n]) => n);
    return `<span class="ibar" role="img" aria-label="${this.esc(counts.map(([l, n]) => `${this.formatNumber(n)} ${this.t(`level_${l}`)}`).join(", "))}">${counts.map(([l, n]) => `<i class="${{ now: "high", soon: "medium", whenever: "low" }[l]}" style="flex:${n}"></i>`).join("")}</span>`;
  }

  // What came (up) and went (down) per day. A day that cannot be compared with the one before stays empty and does not count.
  fxFlow() {
    if (this.isSimple()) return "";
    const days = (this.series?.points || []).slice(-FX_FLOW_DAYS), known = days.filter(p => p.flow), sum = key => known.reduce((n, p) => n + p.flow[key], 0);
    const card = body => this.ovChartCard(this.t("fxFlowTitle"), 'data-jump="changes"', this.t("changes"), body);
    if (known.length < FX_FLOW_MIN) return card(this.ovBuilding("sparkBuilding"));
    const fresh = sum("new"), done = sum("done"), net = fresh - done, num = n => this.formatNumber(n);
    const up = Math.max(1, ...known.map(p => p.flow.new)), down = Math.max(1, ...known.map(p => p.flow.done)), zero = (100 * up) / (up + down);
    const texts = [this.t("fxFlowNew", { n: num(fresh) }), this.t("fxFlowDone", { n: num(done) })];
    const title = net ? this.tCount(net < 0 ? "fxFlowLess" : "fxFlowMore", Math.abs(net)) : this.t("fxFlowSame"), note = this.t("fxFlowDays", { n: num(known.length) });
    const bars = days.map(p => `<span>${p.flow ? `<i class="new" style="bottom:${(100 - zero).toFixed(1)}%;height:${((100 * p.flow.new) / (up + down)).toFixed(1)}%"></i><i class="done" style="top:${zero.toFixed(1)}%;height:${((100 * p.flow.done) / (up + down)).toFixed(1)}%"></i>` : ""}</span>`).join("");
    const n = days.length, cells = days.map((p, i) => p.flow && [(100 * i) / n, (100 * (i + 1)) / n, `${this.shortDate(p.at)}: ${this.t("fxFlowNew", { n: num(p.flow.new) })} · ${this.t("fxFlowDone", { n: num(p.flow.done) })}`]).filter(Boolean);
    const grid = [[0, up], [zero, 0], [100, down]].map(([top, v]) => `<span class="cx-grid" style="top:${top.toFixed(1)}%"><small>${num(v)}</small></span>`).join("");
    return card(`${this.ovFigure(title, note)}<div class="cx" role="img" aria-label="${this.esc([title, note, ...texts].join(", "))}"><div class="cx-plot">${grid}<div class="fxbars">${bars}</div>${this.ovHits(cells)}</div><div class="cx-x"><span>${this.esc(this.shortDate(days[0].at))}</span><span>${this.t("ovToday")}</span></div></div><p class="ovflow"><span><i class="fxkey new"></i>${this.esc(texts[0])}</span><span><i class="fxkey done"></i>${this.esc(texts[1])}</span></p><p class="ovflow muted">${this.t("fxFlowHint")}</p>`);
  }

  // The chart of the open finding: asked for once per scan, and only after a moment, so that leafing through does not load the
  // recorder. The finding never waits for it; without data and after an error there is simply no chart.
  fxChart(f) { return `<div data-fx-chart>${this.fxChartOf(f)}</div>`; }

  fxChartOf(f) {
    if (this._fxChartFor !== this.data) { this._fxChartFor = this.data; this.fxCharts = new Map(); }
    this._fxWant = f.key;
    const known = this.fxCharts.get(f.key);
    if (known) return this.fxChartHtml(known);
    globalThis.clearTimeout?.(this._fxTimer);
    this._fxTimer = globalThis.setTimeout?.(() => this.fxLoadChart(f.key), FX_CHART_WAIT);
    return "";
  }

  async fxLoadChart(key) {
    const data = this.data, charts = this.fxCharts;
    if (this._fxWant !== key || !this._hass?.callWS || charts.has(key) || this._fxAsked === key) return;
    this._fxAsked = key;
    let chart = null;
    try { chart = await this._hass.callWS({ type: "ha_housekeeper/finding_chart", finding_key: key }); } catch (_) { /* no chart */ }
    if (this._fxAsked === key) this._fxAsked = "";
    charts.set(key, chart || { kind: "none" });
    // It goes to its place without drawing the page again: the focus, an open menu and the scroll position stay.
    const slot = this.data === data && this._fxWant === key && (this.fxOn() || this.tourOn()) ? this.shadowRoot?.querySelector?.("[data-fx-chart]") : null;
    if (slot) slot.innerHTML = this.fxChartHtml(charts.get(key));
  }

  fxChartHtml(c) {
    const draw = { outage: "fxOutage", runs: "fxRuns", battery: "fxBattery" }[c?.kind];
    if (!draw) return "";
    const [title, text, body] = this[draw](c);
    return `<div class="fxev"><h3>${title}</h3><p>${this.esc(text)}</p>${body}</div>`;
  }

  // One band over the window: what is filled was unavailable.
  fxOutage({ start, end, spans }) {
    const wide = end - start || 1, at = t => Math.max(0, Math.min(100, (100 * (t - start)) / wide)), hours = list => list.reduce((n, [a, b]) => n + (b - a), 0) / 3600;
    const whole = spans.length === 1 && spans[0][0] <= start && spans[0][1] >= end;
    const text = whole ? this.t("fxDownWhole") : this.tCount("fxDownSum", spans.length, { time: this.spanText(hours(spans)) });
    const when = t => this.formatDate(new Date(t * 1000).toISOString());
    const bars = spans.map(([a, b]) => `<i style="left:${at(a).toFixed(2)}%;width:${(at(b) - at(a)).toFixed(2)}%" title="${this.esc(`${when(a)} – ${b >= end ? this.t("ovNow") : when(b)} · ${this.spanText(hours([[a, b]]))}`)}"></i>`).join("");
    return [this.t("fxChart_outage"), text, `<div class="fxstrip" role="img" aria-label="${this.esc(text)}">${bars}</div><div class="fxx"><span>${this.esc(this.shortDate(start * 1000))}</span><span>${this.t("ovNow")}</span></div>`];
  }

  // Each run a box, one with an error with a cross; with many runs a day a column instead, its errors named below it.
  fxRuns({ days }) {
    const sum = key => days.reduce((n, d) => n + d[key], 0), num = n => this.formatNumber(n), most = Math.max(1, ...days.map(d => d.runs));
    const text = this.t("fxRunsSum", { n: num(sum("errors")), m: num(sum("runs")) }), boxes = most <= FX_RUN_BOXES;
    const cols = days.map(d => {
      const day = this.formatter("fxwd", lang => new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" })).format(new Date(`${d.day}T00:00:00Z`));
      const inner = boxes ? Array.from({ length: d.runs }, (_, i) => `<i class="${i < d.errors ? "bad" : ""}">${i < d.errors ? "×" : ""}</i>`).join("")
        : `<i class="col" style="height:${((100 * (d.runs - d.errors)) / most).toFixed(1)}%"></i><i class="col bad" style="height:${((100 * d.errors) / most).toFixed(1)}%"></i>`;
      return `<span title="${this.esc(`${day}: ${this.t("fxRunsSum", { n: num(d.errors), m: num(d.runs) })}`)}"><span class="fxstack">${inner}</span><small>${this.esc(day)}${!boxes && d.errors ? `<b>× ${num(d.errors)}</b>` : ""}</small></span>`;
    }).join("");
    return [this.t("fxChart_runs"), text, `<div class="fxruns${boxes ? "" : " cols"}" role="img" aria-label="${this.esc(text)}">${cols}</div>`];
  }

  // In percent, or in volts for a battery whose percent is not known.
  fxBattery({ points, limit, unit = "%" }) {
    const volts = unit === "V", pct = v => (volts ? this.voltNum(v) : this.sysPercent(Math.round(v))), last = points[points.length - 1], day = t => this.shortDate(t);
    const text = this.t(limit === null ? "fxBatteryLast" : "fxBatterySum", { pct: pct(last[1]), date: day(last[0] * 1000), limit: limit === null ? "" : pct(limit) });
    return [this.t("fxChart_battery"), text, this.ovLines({ times: points.map(p => p[0] * 1000), series: [{ name: "", values: points.map(p => p[1]) }], ticks: volts ? this.ovTicks(Math.max(limit || 0, ...points.map(p => p[1]))) : [0, 50, 100], format: pct, when: day, from: day(points[0][0] * 1000), to: day(last[0] * 1000), label: text, mark: limit })];
  }
}

Object.assign(TEXT.de, {
  fxStepTitle: "Lieber der Reihe nach?", fxStepText: "Housekeeper führt dich durch alle {n} Punkte, das Dringendste zuerst.", fxStepText1: "Housekeeper führt dich durch den einen offenen Punkt.", fxWatchedHint: "Kommt oft von selbst zurück",
  fxKinds: "Nach Art", fxKindsTrend: "Mit Veränderung in {n} Tagen.", fxKindsTap: "Antippen filtert.", fxFlowTitle: "Kommst du voran?", fxFlowLess: "{n} Punkte weniger", fxFlowLess1: "1 Punkt weniger", fxFlowMore: "{n} Punkte mehr", fxFlowMore1: "1 Punkt mehr", fxFlowSame: "Gleich viele Punkte", fxFlowDays: "in {n} Tagen",
  fxFlowNew: "{n} neu", fxFlowDone: "{n} erledigt", fxFlowHint: "Erledigt ist, was nicht mehr in der offenen Liste steht, auch „Später“ und „Passt so“.",
  fxChart_outage: "Erreichbarkeit der letzten 7 Tage", fxChart_runs: "Läufe der letzten 7 Tage", fxChart_battery: "Verlauf der Batterie", fxDownWhole: "Die ganze Zeit nicht erreichbar", fxDownSum: "{n} Ausfälle, zusammen {time} nicht erreichbar", fxDownSum1: "1 Ausfall, {time} nicht erreichbar",
  fxRunsSum: "{n} von {m} mit Fehler", fxBatterySum: "{pct} am {date}, schwach ab {limit}", fxBatteryLast: "{pct} am {date}",
  fxHelpPointsT: "n Punkte", fxHelpPoints: "Was zu tun ist. Eine Ausfallkette zählt einmal, bei ihrer Ursache. Gleiche Reste stehen in einer Zeile, zählen aber einzeln.",
  fxHelpFlowT: "Kommst du voran?", fxHelpFlow: "Was von Tag zu Tag in die Liste kam und was sie verließ. Ein Tag bleibt leer, wenn eine Einstellung geändert oder etwas nicht gelesen wurde. Frühere Versionen haben das nicht gezählt.",
});
Object.assign(TEXT.en, {
  fxStepTitle: "Rather one by one?", fxStepText: "Housekeeper takes you through all {n} points, the most urgent first.", fxStepText1: "Housekeeper takes you through the one open point.", fxWatchedHint: "Often comes back by itself",
  fxKinds: "By kind", fxKindsTrend: "With the change over {n} days.", fxKindsTap: "Tap to filter.", fxFlowTitle: "Are you getting ahead?", fxFlowLess: "{n} points fewer", fxFlowLess1: "1 point fewer", fxFlowMore: "{n} points more", fxFlowMore1: "1 point more", fxFlowSame: "As many points as before", fxFlowDays: "in {n} days",
  fxFlowNew: "{n} new", fxFlowDone: "{n} done", fxFlowHint: "Done is what is no longer in the open list, including “Later” and “Fine as is”.",
  fxChart_outage: "Availability in the last 7 days", fxChart_runs: "Runs in the last 7 days", fxChart_battery: "Battery over time", fxDownWhole: "Unavailable the whole time", fxDownSum: "{n} outages, unavailable for {time} in total", fxDownSum1: "1 outage, unavailable for {time}",
  fxRunsSum: "{n} of {m} with an error", fxBatterySum: "{pct} on {date}, low from {limit}", fxBatteryLast: "{pct} on {date}",
  fxHelpPointsT: "n points", fxHelpPoints: "What is to be done. A chain of outages counts once, at its cause. Equal leftovers share a row but count one by one.",
  fxHelpFlowT: "Are you getting ahead?", fxHelpFlow: "What entered the list from day to day and what left it. A day stays empty when a setting was changed or something could not be read. Earlier versions did not count this.",
});
