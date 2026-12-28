// StorageNewMixin: storage and system in the shared frame (33-worklist.js): the figures, the tables of each tab and beside them
// how fast the disk fills. The tables, the starts and the reading are those of 73-system.js and 74-starts.js.
const DISK_MIN_DAYS = 5, DISK_MIN_RISE = 0.5, DISK_FAR_DAYS = 365, DISK_JUMP = 0.75;

class StorageNewMixin {
  storageViewNew() {
    const st = this.sysEnsure("storage"), starts = this.sysEnsure("starts"), r = st.data;
    const page = { id: "storage", refresh: 'data-sys-refresh="storage"', loading: st.loading, at: st.at };
    if (st.error || !r) return this.worklist({ ...page, tab: "", tabs: [], items: [], state: st.error ? this.notice("err", st.error) : this.skeleton("sysLoading") });
    const disk = r.disk || {}, cats = r.categories?.children || [], missing = r.cards.filter(c => c.status === "missing").length;
    const tabs = [...(r.supervisor && cats.length ? [{ id: "category", label: this.t("sysByCategory") }] : []), { id: "folder", label: this.t("sysByFolder") }, { id: "misc", label: this.t("sysByMisc"), count: missing, tone: "red" }, { id: "starts", label: this.t("sysByStarts") }], tab = this.viewTabOf("storage", tabs, tabs[0].id);
    const head = (title, hint = "") => `<div class="panelhead"><div><h2>${this.t(title)}</h2>${hint ? `<p>${this.esc(hint)}</p>` : ""}</div></div>`;
    const apps = `<p class="factnote">${this.t("sysAppsHint")} <button type="button" class="link" data-view="components">${this.t("components")}</button></p>`;
    const list = {
      category: () => `${head("sysHeadCategory", r.categories?.used ? this.t("stUsed", { n: this.formatBytes(r.categories.used) }) : "")}${this.sysCategories(cats, r.categories?.used)}${apps}`,
      folder: () => `${head("sysHeadFolder", this.t("stFolderHint"))}${this.sysConsumers(r.breakdown)}${apps}`,
      misc: () => `${head("stMisc", this.t("stMiscHint"))}${this.sysMisc(r)}`,
      starts: () => `${head("sysHeadStarts")}${this.sysStarts()}<p class="factnote">${this.t("startsNote")}</p>`,
    }[tab]();
    const cut = r.pending || r.truncated ? `<p class="factnote">${this.esc(this.t(r.pending ? "sysPending" : "sysTruncated"))}</p>` : "", clean = this.stCleanCard(r);
    const known = disk.percent !== null && disk.percent !== undefined;
    return this.worklist({
      ...page, tab, tabs, items: [], top: this.stCells(r, starts.data),
      sub: known ? [this.t("ovLoadDisk", { pct: this.sysPercent(disk.percent) }), Number.isFinite(disk.free) ? this.t("ovLoadFree", { n: this.formatBytes(disk.free) }) : ""].filter(Boolean).join(" · ") : "",
      body: `<section class="panel stlist">${cut}${list}${this.howCounted("sysFootnote")}</section>`,
      side: tab === "starts" ? this.startsChart(false) : tab === "misc" ? `${clean}${this.stDiskCard(r)}` : `${this.stDiskCard(r)}${this.stLoadCard(r)}${clean}`,
    });
  }

  stCells(r, starts) {
    const ram = r.ram || {}, cpu = r.cpu || {}, swap = r.swap || {}, disk = r.disk || {}, load = r.load, last = starts?.starts?.[0], usual = this.startBootUsual(starts?.starts || []);
    const of = part => (part.total ? this.t("sysOf", { used: this.formatBytes(part.used), total: this.formatBytes(part.total) }) : ""), join = parts => parts.filter(Boolean).join(" · ") || this.t("sysUnknown");
    const cell = (name, part, sub, title = "") => ({ name: this.t(name), value: this.sysPercent(part.percent), sub, title, tone: this.sysTone(part.percent) });
    return this.wlCells([
      cell("stDisk", disk, disk.total ? join([Number.isFinite(disk.free) ? this.t("stFreeOf", { free: this.formatBytes(disk.free), total: this.formatBytes(disk.total) }) : of(disk)]) : this.t("sysUnknown"), disk.source ? this.t(`sysSrc_${disk.source}`) : ""),
      cell("sysRam", ram, join([of(ram), swap.total ? this.t("stSwap", { pct: this.sysPercent(swap.percent) }) : ""]), join([r.apps_memory ? this.t("sysAppsRam", { n: this.formatBytes(r.apps_memory) }) : "", swap.total ? this.t("sysSwapHint") : ""])),
      cell("sysCpu", cpu, join([cpu.count ? this.t("sysCores", { n: cpu.count }) : ""]), load ? this.t("sysLoad", { a: this.formatNumber(load["1m"]), b: this.formatNumber(load["5m"]), c: this.formatNumber(load["15m"]) }) : ""),
      { name: this.t("sysTileStart"), value: this.startClock(last?.boot_s), tone: usual?.slow ? "warn" : "mute", sub: !last ? this.t("startsTileNone") : usual ? this.t("stUsual", { x: this.startClock(usual.avg) }) : Number.isFinite(last.loaded_s) ? this.t("startsTileLoaded", { x: this.startClock(last.loaded_s) }) : "" },
    ]);
  }

  /* How much the disk gains per day and how long it lasts that way: the mean of the last day against that of the first.
     null: not measured for long enough. perDay 0: hardly moves. days null: no end in sight.
     jump: two days that follow each other carry most of it (a backup, a download), so it says nothing about the days to come. */
  diskOutlook(history, disk) {
    const rows = (history?.points || []).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])), first = rows[0]?.[0], last = rows[rows.length - 1]?.[0];
    if (!disk?.total || !rows.length || last - first < DISK_MIN_DAYS * 86400) return null;
    const mean = (list, col) => list.reduce((sum, p) => sum + p[col], 0) / list.length, a = rows.filter(p => p[0] - first <= 86400), b = rows.filter(p => last - p[0] <= 86400), rise = mean(b, 1) - mean(a, 1);
    if (rise < DISK_MIN_RISE) return { perDay: 0, days: null };
    const dayMeans = Array.from({ length: Math.ceil((last - first) / 86400) }, (_, i) => rows.filter(p => p[0] - first >= i * 86400 && (p[0] - first < (i + 1) * 86400 || last - first <= (i + 1) * 86400))).filter(d => d.length).map(d => mean(d, 1));
    if (dayMeans.some((v, i) => i && v - dayMeans[Math.max(0, i - 2)] >= rise * DISK_JUMP)) return { perDay: 0, days: null, jump: true };
    const perDay = ((rise / 100) * disk.total) / ((mean(b, 0) - mean(a, 0)) / 86400), days = Number.isFinite(disk.free) ? Math.floor(disk.free / perDay) : null;
    return { perDay, days: days !== null && days <= DISK_FAR_DAYS ? days : null };
  }

  stDiskCard(r) {
    const disk = r.disk || {}, h = r.history, rows = (h?.points || []).filter(p => Number.isFinite(p[1])), outlook = this.diskOutlook(h, disk);
    if (disk.percent === null || disk.percent === undefined) return "";
    const figure = !outlook ? this.ovFigure(this.sysPercent(disk.percent), this.t("stMeasuring")) : outlook.jump ? this.ovFigure(this.t("stJump"), this.t("stJumpSub")) : !outlook.perDay ? this.ovFigure(this.t("stFlat"))
      : this.ovFigure(this.t("stPerDay", { n: this.formatBytes(outlook.perDay) }), outlook.days !== null ? this.tCount("stLasts", outlook.days) : Number.isFinite(disk.free) ? this.t("stFar") : "", outlook.days !== null && outlook.days < 30 ? "warn" : "");
    const chart = rows.length < OV_CHART_MIN || (h?.span || 0) < 3600 ? this.ovBuilding("sysLineBuilding") : this.stLines(rows, h, [{ name: this.t("stDisk"), values: rows.map(p => p[1]) }], SYS_RED_PERCENT);
    return this.ovChartCard(this.t("stDisk"), 'data-jump="recorder"', this.t("recorder"), `${figure}${chart}`);
  }

  stLines(rows, h, series, mark = null) {
    const hours = Math.round((h?.span || 0) / 3600), from = hours < 48 ? this.t("sysLineHours", { n: this.formatNumber(hours) }) : this.t("sysLineDays", { n: this.formatNumber(Math.round(hours / 24)) });
    const when = this.formatter("ovhour", lang => new Intl.DateTimeFormat(lang, { weekday: "short", hour: "numeric", minute: "2-digit" }));
    return this.ovLines({ times: rows.map(p => p[0] * 1000), series, ticks: [0, 50, 100], format: v => this.sysPercent(v), when: t => when.format(new Date(t)), from, to: this.t("ovNow"), mark, label: `${series.map(s => s.name).join(", ")}, ${from}` });
  }

  stLoadCard(r) { return this.wlCard(this.t("ovLoadTitle"), "", `<div class="ovcbody">${this.loadLines(r)}</div>${this.stLoadFacts(r)}`); }

  // What the figures have no room for: the load of the system, the highest CPU, the swap and what the apps take.
  stLoadFacts(r) {
    const load = r.load, swap = r.swap || {}, peak = Math.max(0, ...(r.history?.points || []).map(p => p[5] ?? 0)), line = (name, sub, value) => this.wlLine(this.t(name), sub, `<b>${this.esc(value)}</b>`), n = v => this.formatNumber(v);
    return [
      load ? line("stLoadAvg", this.t("stLoadAvgSub"), [load["1m"], load["5m"], load["15m"]].map(n).join(" / ")) : "",
      peak ? line("stCpuPeak", this.t("stCpuPeakSub"), this.sysPercent(peak)) : "",
      swap.total ? line("stSwapName", this.t("sysOf", { used: this.formatBytes(swap.used), total: this.formatBytes(swap.total) }), this.sysPercent(swap.percent)) : "",
      r.apps_memory ? line("stAppsRam", this.t("stAppsRamSub"), this.formatBytes(r.apps_memory)) : "",
    ].join("");
  }

  // What nothing uses any more, one line for each kind; it leads to the cards of that kind.
  stCleanCard(r) {
    const lines = [["missing", "stMissing", "red"], ["double", "stDouble", "warn"], ["unused", "stUnused", "mute"]].map(([state, label, tone]) => {
      const cards = r.cards.filter(c => this.resState(c) === state), bytes = cards.reduce((sum, c) => sum + (c.bytes || 0), 0);
      return cards.length ? this.wlLine(this.t(label), bytes ? this.formatBytes(bytes) : "", `<span class="pill ${tone}">${this.formatNumber(cards.length)}</span>`, `data-jump="storage" data-jump-tab="misc" data-jump-lf="syscards|status|${state}"`) : "";
    }).join("");
    return lines ? this.wlCard(this.t("stClean"), this.t("stCleanSub"), lines) : "";
  }
}

Object.assign(TEXT.de, {
  stSwapName: "Auslagerung", stLoadAvg: "Systemlast", stLoadAvgSub: "Mittel über 1, 5 und 15 Minuten", stCpuPeak: "CPU-Spitze", stCpuPeakSub: "Höchster Wert im gezeigten Zeitraum", stAppsRam: "Arbeitsspeicher der Apps", stAppsRamSub: "Alle Apps zusammen",
  stDisk: "Datenträger", stFreeOf: "{free} frei von {total}", stSwap: "Auslagerung {pct}", stUsual: "Sonst im Schnitt {x}", stUsed: "{n} belegt", stFolderHint: "Was in /config liegt", stMisc: "Karten, Blueprints und weitere Dateien", stMiscHint: "Was in keinem der bekannten Ordner liegt",
  stMeasuring: "Die Zunahme wird noch gemessen", stFlat: "Kaum verändert", stJump: "Zuletzt auf einmal mehr", stJumpSub: "noch kein Trend", stPerDay: "+{n} am Tag", stLasts: "reicht so noch etwa {n} Tage", stLasts1: "reicht so noch etwa 1 Tag", stFar: "reicht so noch länger als ein Jahr",
  stClean: "Lässt sich aufräumen", stCleanSub: "Karten, für die Housekeeper keine Verwendung findet", stMissing: "Karte eingetragen, Datei fehlt", stDouble: "Karte doppelt eingetragen", stUnused: "Kein Dashboard nutzt sie",
});
Object.assign(TEXT.en, {
  stSwapName: "Swap", stLoadAvg: "System load", stLoadAvgSub: "Average over 1, 5 and 15 minutes", stCpuPeak: "CPU peak", stCpuPeakSub: "Highest value in the period shown", stAppsRam: "Memory of the apps", stAppsRamSub: "All apps together",
  stDisk: "Disk", stFreeOf: "{free} free of {total}", stSwap: "Swap {pct}", stUsual: "On average {x} otherwise", stUsed: "{n} in use", stFolderHint: "What is in /config", stMisc: "Cards, blueprints and other files", stMiscHint: "What is in none of the known folders",
  stMeasuring: "The growth is still being measured", stFlat: "Hardly changed", stJump: "More all at once lately", stJumpSub: "no trend yet", stPerDay: "+{n} a day", stLasts: "lasts about {n} more days that way", stLasts1: "lasts about 1 more day that way", stFar: "lasts more than a year that way",
  stClean: "Can be cleaned up", stCleanSub: "Cards Housekeeper finds no use for", stMissing: "Card registered, file missing", stDouble: "Card registered twice", stUnused: "No dashboard uses it",
});
