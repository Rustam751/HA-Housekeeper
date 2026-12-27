// OverviewChartsMixin: the four charts of the overview (complete view): the objects with a finding, the starts, the load and the
// size of the database. They draw what Housekeeper already stores; a hover names the value of each point.
Object.assign(TEXT.de, {
  ovTrendTitle: "Verlauf", ovTrendObjects: "{n} Objekte mit Befund", ovTrendObjects1: "1 Objekt mit Befund", ovTrendFixed: "{n} behoben", ovTrendFresh: "{n} neu", ovTrendSince: "seit dem Scan vom {date}",
  ovLoadTitle: "Auslastung", ovLoadDisk: "Datenträger {pct} voll", ovLoadFree: "{n} frei", ovNow: "jetzt", ovToday: "heute", ovStartAvg: "Schnitt {x}", ovStartLast: "letzter Start", ovStartSlow: "Am langsamsten: {name}, {s}", ovDbKeep: "Aufbewahrung: {n} Tage",
});
Object.assign(TEXT.en, {
  ovTrendTitle: "History", ovTrendObjects: "{n} objects with a finding", ovTrendObjects1: "1 object with a finding", ovTrendFixed: "{n} fixed", ovTrendFresh: "{n} new", ovTrendSince: "since the scan of {date}",
  ovLoadTitle: "Load", ovLoadDisk: "Disk {pct} full", ovLoadFree: "{n} free", ovNow: "now", ovToday: "today", ovStartAvg: "Average {x}", ovStartLast: "last start", ovStartSlow: "Slowest: {name}, {s}", ovDbKeep: "Kept for {n} days",
});
const OV_CHART_MIN = 3, OV_TREND_DAYS = 30, OV_START_BARS = 12;

class OverviewChartsMixin {
  // Round grid steps from 0: at most three above it, in units of 1, 2 or 5 (or of `steps`), so that the highest value fits.
  ovTicks(max, steps = null) {
    const top = Math.max(max, 1e-9), base = 10 ** Math.floor(Math.log10(top / 3));
    const step = (steps || [1, 2, 5, 10].map(n => n * base)).find(s => top / s <= 3) || Math.ceil(top / 3);
    return Array.from({ length: Math.ceil(top / step - 1e-9) + 1 }, (_, i) => i * step);
  }

  ovGrid(ticks, format) {
    const hi = ticks[ticks.length - 1];
    return ticks.map(v => `<span class="cx-grid" style="top:${(100 - (100 * v) / hi).toFixed(1)}%"><small>${this.esc(format(v))}</small></span>`).join("");
  }

  // Invisible columns over the plot, each as wide as its point has room: [left, right, text], in percent.
  ovHits(cells) {
    return `<div class="cx-hits" aria-hidden="true">${cells.map(([a, b, text]) => `<i class="${a + b < 100 ? "l" : "r"}" style="left:${a.toFixed(2)}%;width:${(b - a).toFixed(2)}%" data-cx="${this.esc(text)}"></i>`).join("")}</div>`;
  }

  // Lines over time. `series` is [{ name, values }] on the shared `times`; the first one is filled, a second one is grey.
  // `mark` draws a dashed line at a limit, `pass` an upright one at a time.
  ovLines({ times, series, ticks, format, when, from, to, label, mark = null, pass = null }) {
    const hi = ticks[ticks.length - 1], t0 = times[0], span = times[times.length - 1] - t0 || 1;
    const x = times.map(t => (100 * (t - t0)) / span), y = v => 100 - (100 * Math.min(v, hi)) / hi;
    const drawn = series.map(({ values }, k) => {
      const pts = values.map((v, i) => (Number.isFinite(v) ? `${x[i].toFixed(2)},${y(v).toFixed(2)}` : "")).filter(Boolean).join(" ");
      return `${k ? "" : `<polygon points="0,100 ${pts} 100,100"/>`}<polyline class="s${k}" points="${pts}"/>`;
    }).join("");
    const dots = series.map(({ values }, k) => { const last = values[values.length - 1]; return Number.isFinite(last) ? `<b class="cx-dot s${k}" style="top:${y(last).toFixed(1)}%"></b>` : ""; }).join("");
    const text = i => `${when(times[i])}: ${series.map(s => `${series.length > 1 ? `${s.name} ` : ""}${Number.isFinite(s.values[i]) ? format(s.values[i]) : "–"}`).join(" · ")}`;
    const cells = x.map((c, i) => [i ? (x[i - 1] + c) / 2 : 0, i < x.length - 1 ? (c + x[i + 1]) / 2 : 100, text(i)]);
    return `<div class="cx" role="img" aria-label="${this.esc(label)}"><div class="cx-plot">${this.ovGrid(ticks, format)}<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${drawn}</svg>${mark === null ? "" : `<span class="cx-avg" style="top:${y(mark).toFixed(1)}%"></span>`}${pass === null ? "" : `<span class="cx-pass" style="left:${((100 * (pass - t0)) / span).toFixed(1)}%"></span>`}${dots}${this.ovHits(cells)}</div><div class="cx-x"><span>${this.esc(from)}</span><span>${this.esc(to)}</span></div></div>`;
  }

  ovChartCard(title, jump, link, body) {
    return `<section class="panel ovchart"><div class="panelhead"><h2>${title}</h2><button class="link" ${jump}>${link} <ha-icon icon="mdi:chevron-right"></ha-icon></button></div><div class="ovcbody">${body}</div></section>`;
  }

  // The figure a chart leads with; `tone` colours the note where it says that something is off.
  ovFigure(value, note = "", tone = "") {
    return `<div class="ovfig"><strong>${this.esc(value)}</strong>${note ? `<span${tone ? ` class="${tone}"` : ""}>${this.esc(note)}</span>` : ""}</div>`;
  }

  ovBuilding(key) { return `<p class="ovbuild">${this.t(key)}</p>`; }

  shortDate(value) {
    return this.formatter("ovday", lang => new Intl.DateTimeFormat(lang, { day: "numeric", month: "short" })).format(new Date(value));
  }

  // The objects with an open finding per day, as the findings page counts them, and what the last scan changed.
  trendChart() {
    const open = this.openFindings(), n = this.countObjects(this.objectTree(open, open, true)), c = this.trend;
    const points = (this.series?.points || []).filter(p => Number.isFinite(p.affected)).map(p => [Date.parse(p.at), p.affected]);
    const since = points.length ? points[points.length - 1][0] - OV_TREND_DAYS * 864e5 : 0, shown = points.filter(([t]) => t >= since);
    const change = shown.length < OV_CHART_MIN ? "" : this.t("sparkChange", { change: (d => `${d > 0 ? "+" : d < 0 ? "−" : "±"}${this.formatNumber(Math.abs(d))}`)(shown[shown.length - 1][1] - shown[0][1]), days: this.formatNumber(Math.max(1, Math.round((shown[shown.length - 1][0] - shown[0][0]) / 864e5))) });
    const whole = v => this.formatNumber(Math.round(v)), title = this.tCount("ovTrendObjects", n);
    const chart = shown.length < OV_CHART_MIN ? this.ovBuilding("sparkBuilding") : this.ovLines({
      times: shown.map(p => p[0]), series: [{ name: "", values: shown.map(p => p[1]) }], ticks: this.ovTicks(Math.max(3, ...shown.map(p => p[1])), null), format: whole,
      when: t => this.shortDate(t), from: this.shortDate(shown[0][0]), to: this.t("ovToday"), label: `${title}, ${change}`,
    });
    const flow = c?.available ? `<p class="ovflow">${[["resolved_findings", "ovTrendFixed", "down", "resolvedFindings"], ["new_findings", "ovTrendFresh", "up", "newFindings"]].map(([key, text, dir, section]) => {
      const inner = `<ha-icon icon="mdi:arrow-${dir}-bold"></ha-icon>${this.t(text, { n: `<b>${this.formatNumber(c[key]?.total || 0)}</b>` })}`;
      return c[key]?.total ? `<button type="button" class="link" data-jump="changes" data-jump-changes="${section}">${inner}</button>` : `<span>${inner}</span>`;
    }).join("")}<span class="muted">${this.esc(this.t("ovTrendSince", { date: this.formatDate(c.baseline_at) }))}</span></p>` : "";
    return this.ovChartCard(this.t("ovTrendTitle"), 'data-jump="changes"', this.t("changes"), `${this.ovFigure(title, change)}${chart}${flow}`);
  }

  // The last starts as columns against their average; a last start that took clearly longer stands out.
  startsChart() {
    const st = this.sysEnsure("starts"), starts = this.startList(), last = starts[0];
    const card = body => this.ovChartCard(this.t("sysByStarts"), 'data-jump="storage" data-jump-tab="starts"', this.t("ovStartsAll"), body);
    if (!last) return card(st.error ? this.notice("err", st.error) : st.data ? this.ovBuilding("startsTileNone") : this.skeleton("exLoading"));
    const usual = this.startBootUsual(starts), slowest = this.startSlowest(last), delta = usual ? last.boot_s - usual.avg : 0, x = this.startSeconds(Math.abs(delta));
    const note = !usual ? "" : this.t(usual.slow ? "startsVsMore" : delta < -usual.avg * 0.25 ? "startsVsLess" : "startsVsSame", { x });
    const rows = starts.filter(s => Number.isFinite(s.boot_s)).slice(0, OV_START_BARS).reverse(), n = rows.length;
    let chart = this.ovBuilding("startsBuilding");
    if (n >= OV_CHART_MIN) {
      const ticks = this.ovTicks(Math.max(...rows.map(s => s.boot_s)), [5, 10, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600]), hi = ticks[ticks.length - 1];
      const bars = rows.map((s, i) => `<span class="${usual?.slow && i === n - 1 ? "warn" : ""}" style="height:${((100 * s.boot_s) / hi).toFixed(1)}%"></span>`).join("");
      const cells = rows.map((s, i) => [(100 * i) / n, (100 * (i + 1)) / n, `${this.shortDate(s.at)}: ${this.startClock(s.boot_s)}${s.unclean ? ` · ${this.t("startsCrash")}` : s.update ? ` · ${this.t("startsUpdate")}` : ""}`]);
      const avg = usual ? `<span class="cx-avg" style="top:${(100 - (100 * Math.min(usual.avg, hi)) / hi).toFixed(1)}%"></span>` : "";
      chart = `<div class="cx" role="img" aria-label="${this.esc(this.t("startsTileCap", { n: this.formatNumber(n), avg: this.startClock(usual ? usual.avg : last.boot_s) }))}"><div class="cx-plot">${this.ovGrid(ticks, v => this.startClock(v))}<div class="cx-bars">${bars}</div>${avg}${this.ovHits(cells)}</div><div class="cx-x"><span>${usual ? `<i class="cx-key"></i>${this.esc(this.t("ovStartAvg", { x: this.startClock(usual.avg) }))}` : ""}</span><span>${this.t("ovStartLast")}</span></div></div>`;
    }
    // No longer than the starts are kept, or the figure would promise days nobody counted.
    const days = Math.min(OV_CARD_DAYS, this.data?.meta?.history_days || OV_CARD_DAYS);
    const crashes = starts.filter(s => s.unclean && Date.now() - Date.parse(s.at) < days * 864e5).length;
    const foot = [slowest ? this.esc(this.t("ovStartSlow", { name: this.startName(slowest), s: this.startSeconds(slowest.seconds) })) : "", crashes ? `<span class="pill red" title="${this.esc(this.t("ovStartsMonth", { n: this.formatNumber(days) }))}">${this.t("ovStartsCrash", { n: this.formatNumber(crashes) })}</span>` : ""].filter(Boolean).join(" ");
    return card(`${this.ovFigure(this.startClock(last.boot_s), note, usual?.slow ? "warn" : "")}${chart}${foot ? `<p class="ovflow">${foot}</p>` : ""}`);
  }

  // Memory and CPU of the last days on one scale; how full the disk is stands as a figure, because it hardly moves.
  loadChart() {
    const r = this.sysLight;
    if (!r) return "";
    const disk = r.disk || {}, h = r.history, rows = h?.points || [], known = v => v !== null && v !== undefined;
    const pct = v => this.sysPercent(v), names = [this.t("sysRam"), this.t("sysCpu")];
    const when = this.formatter("ovhour", lang => new Intl.DateTimeFormat(lang, { weekday: "short", hour: "numeric", minute: "2-digit" }));
    const hours = Math.round((h?.span || 0) / 3600), from = hours < 48 ? this.t("sysLineHours", { n: this.formatNumber(hours) }) : this.t("sysLineDays", { n: this.formatNumber(Math.round(hours / 24)) });
    const chart = rows.length < OV_CHART_MIN || (h?.span || 0) < 3600 ? this.ovBuilding("sysLineBuilding") : this.ovLines({
      times: rows.map(p => p[0] * 1000), series: [2, 3].map((col, k) => ({ name: names[k], values: rows.map(p => p[col] ?? NaN) })), ticks: [0, 50, 100], format: pct,
      when: t => when.format(new Date(t)), from, to: this.t("ovNow"), label: `${names.join(", ")}, ${from}`,
    });
    const legend = `<p class="ovflow">${[r.ram, r.cpu].map((part, k) => (known(part?.percent) ? `<span><i class="cx-line s${k}"></i>${names[k]} ${this.esc(pct(part.percent))}</span>` : "")).join("")}</p>`;
    const figure = known(disk.percent) ? this.ovFigure(this.t("ovLoadDisk", { pct: pct(disk.percent) }), known(disk.free) ? this.t("ovLoadFree", { n: this.formatBytes(disk.free) }) : "") : "";
    return this.ovChartCard(this.t("ovLoadTitle"), 'data-jump="storage"', this.t("sysOvTitle"), `${figure}${chart}${legend}`);
  }

  // The size of the recorder database per day, from the sizes the scans noted; the tables stay on the Recorder page.
  databaseChart() {
    const d = this.data.meta.database;
    if (!d) return "";
    const card = body => this.ovChartCard(this.t("dbOvTitle"), 'data-jump="recorder"', this.t("dbOvDetails"), body);
    if (d.db_bytes === null || d.db_bytes === undefined) return card(`<p class="ovbuild">${this.esc(this.t("dbOvNoSize", { dialect: this.dbDialect(d.dialect) }))}</p>`);
    const size = v => this.formatBytes(v), growth = d.per_day !== null && d.per_day !== undefined ? this.t("dbOvPerDay", { size: this.dbGrowthSize(d.per_day) }) : this.t("dbOvObserving");
    const rows = (this.sysLight?.db_sizes || []).map(([day, bytes]) => [Date.parse(`${day}T12:00:00`), bytes]).filter(([t, b]) => Number.isFinite(t) && Number.isFinite(b));
    let chart = this.ovBuilding("sparkBuilding");
    if (rows.length >= OV_CHART_MIN) {
      const max = Math.max(...rows.map(r => r[1])), unit = 1024 ** Math.max(0, Math.floor(Math.log(Math.max(max, 1)) / Math.log(1024)));
      chart = this.ovLines({ times: rows.map(r => r[0]), series: [{ name: "", values: rows.map(r => r[1]) }], ticks: this.ovTicks(max / unit).map(v => v * unit), format: size, when: t => this.shortDate(t), from: this.shortDate(rows[0][0]), to: this.shortDate(rows[rows.length - 1][0]), label: `${this.t("dbOvTitle")}: ${size(rows[0][1])} – ${size(rows[rows.length - 1][1])}` });
    }
    const foot = d.auto_purge === false ? this.t("dbOvPurgeOff") : d.keep_days ? this.t("ovDbKeep", { n: this.formatNumber(d.keep_days) }) : "";
    return card(`${this.ovFigure(d.estimated ? this.t("dbAbout", { size: size(d.db_bytes) }) : size(d.db_bytes), growth)}${chart}${foot ? `<p class="ovflow muted">${foot}</p>` : ""}`);
  }
}
