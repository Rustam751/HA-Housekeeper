// DbHealthNewMixin: the tab "Database" of the recorder in the shared frame (33-worklist.js): what the database is made of, its
// four key facts, and what stands out. The query, the texts of the findings and the page in the former form are in 29-dbhealth.js.
const DB_PARTS = [["states", ["states", "states_meta"]], ["attrs", ["state_attributes"]], ["stats", ["statistics", "statistics_short_term", "statistics_meta", "statistics_runs"]], ["events", ["events", "event_data", "event_types"]]];
const DB_ICONS = { recorder_gap: "timeline-alert-outline", missing_hours: "clock-remove-outline", growth: "trending-up", duplicates: "content-duplicate", statistics_issues: "chart-line", disk_low: "harddisk", corrupt_files: "file-alert-outline", integrity: "database-alert-outline", wal_large: "file-clock-outline", purge_stuck: "clock-alert-outline" };
// What can be in order, in this order; only what the reply says it looked at is claimed.
const DB_PURGE_CAUSES = ["offline", "damaged", "disk"]; // why old history stays; anything else is "unknown"
const DB_FINE = ["purge_stuck", "recorder_gap", "duplicates", "missing_hours", "statistics_issues", "growth", "disk_low", "wal_large", "corrupt_files"];
const DB_BARS = 6; // bars of one finding on screen, the others fold away

class DbHealthNewMixin {
  dbViewNew(page) {
    // One query of the recorder after the other: this tab first, then the numbers of the first tab.
    this.ensureDbHealth();
    if (this.dbHealth || this.dbError) this.ensureStorms();
    const r = this.dbHealth, error = this.dbError ? this.notice("err", this.dbError) : "";
    const state = !r ? error || this.skeleton("dbLoading") : !r.available ? `<p class="factnote">${this.t("relNoRecorder")}</p>` : r.busy ? this.busyLines() : "";
    Object.assign(page, { at: this.isoOf(r?.computed_at), loading: this.dbLoading, refresh: "data-db-refresh" });
    if (state) return this.worklist({ ...page, state, items: [] });
    this.dbExporter(r);
    const items = this.dbPoints(r), th = r.thresholds || {}, n = items.filter(item => item.level !== "good").length;
    return this.worklist({
      ...page, items, exportId: "recdb", title: this.t("rcTitle"), hint: this.t("dnHint"), empty: this.t("dbNone"),
      sub: [this.dbSized(r), n ? this.tCount("dnFound", n) : ""].filter(Boolean).join(", "),
      calm: DB_FINE.every(kind => kind === "purge_stuck" || (r.checked || []).includes(kind)), // a server does not look at everything; without the nightly purge its cell warns
      levels: { now: this.t("dnNow"), soon: this.t("dnSoon"), good: this.t("dnGood") },
      top: `${error ? `<div class="panel">${error}</div>` : ""}${this.dbMadeCard(r)}`, side: this.recGrowthCard(true),
      foot: `${r.restart_gaps ? `<p class="factnote">${this.t("dbRestartGaps", { n: this.formatNumber(r.restart_gaps) })}</p>` : ""}${this.howCounted("dnHow", { gap: th.state_gap_minutes ?? 10, gapDays: th.state_gap_window_days ?? 7, missing: th.gap_min_hours ?? 6, missingDays: th.gap_window_days ?? 30 })}`,
    });
  }

  // The size in words, "about" where the server only estimates it; empty when it cannot be measured.
  dbSized(r) {
    if (r.db_bytes === null || r.db_bytes === undefined) return "";
    return r.estimated ? this.t("dbAbout", { size: this.formatBytes(r.db_bytes) }) : this.formatBytes(r.db_bytes);
  }

  // The tables in five groups. What was not measured one by one is "the rest", so the parts add up to the size.
  dbParts(r) {
    const tables = r.tables || [], size = list => list.reduce((sum, t) => sum + (t.bytes || 0), 0);
    if (!tables.length) return [];
    const parts = DB_PARTS.map(([id, names]) => ({ id, bytes: size(tables.filter(t => names.includes(t.name))) }));
    // The tables are measured once a day: after a purge they may be larger than the database is now.
    parts.push({ id: "rest", bytes: Math.max(size(tables), r.db_bytes || 0) - size(parts) });
    return parts.filter(p => p.bytes > 0);
  }

  dbMadeCard(r) {
    const size = v => this.formatBytes(v), n = v => this.formatNumber(v), parts = this.dbParts(r), total = parts.reduce((sum, p) => sum + p.bytes, 0), sized = this.dbSized(r);
    const pct = v => { const p = (100 * v) / total; return `${p < 1 ? "< 1" : n(Math.round(p))} %`; }, history = parts.filter(p => p.id === "states" || p.id === "attrs").reduce((sum, p) => sum + p.bytes, 0), fits = history && history <= r.db_bytes; // tables measured before a purge do not fit
    const key = p => { const inner = `<i class="dp-${p.id}"></i><strong>${this.t(`dnPart_${p.id}`)}</strong><small>${size(p.bytes)} · ${pct(p.bytes)}</small>`; return p.id === "states" || p.id === "attrs" ? `<button type="button" data-space-goto="costs" title="${this.esc(this.t("dnToSpace"))}">${inner}</button>` : `<div>${inner}</div>`; };
    const bar = parts.length ? `<div><div class="dpbar" aria-hidden="true">${parts.map(p => `<i class="dp-${p.id}" style="flex-grow:${p.bytes}"></i>`).join("")}</div><div class="dpkeys">${parts.map(key).join("")}</div></div>` : "";
    const figure = sized ? this.ovFigure(sized, fits ? this.t(r.keep_days ? "dnHistoryDays" : "dnHistory", { size: size(history), days: n(r.keep_days) }) : "") : `<p class="factnote">${this.t("dbNoSize", { dialect: this.esc(this.dbDialect(r.dialect)) })}</p>`;
    return `<section class="panel dpcard" aria-label="${this.esc(this.t("dnMade"))}"><div class="dptop">${figure}${bar}</div>${this.dbFactCells(r)}${this.dbMeasured(r)}</section>`;
  }

  // Retention, purge, WAL and the full check. A server has no WAL file, and the check is one of SQLite: it says so instead.
  dbFactCells(r) {
    const c = r.integrity || {}, cell = (name, value, sub = "", tone = "") => `<div${tone ? ` class="${tone}"` : ""}><span>${this.esc(name)}</span><b>${this.esc(value)}</b>${sub ? `<small>${this.esc(sub)}</small>` : ""}</div>`;
    const late = r.findings.some(f => f.kind === "purge_stuck");
    const cells = [
      r.keep_days ? cell(this.t("dbTileKeep"), this.t("dbTileDays", { n: this.formatNumber(r.keep_days) })) : "",
      typeof r.auto_purge === "boolean" ? cell(this.t("dbTilePurge"), this.t(r.auto_purge ? "dbTileOn" : "dbTileOff"), r.auto_purge ? (late ? this.t("dnPurgeLate") : "") : this.t("dbOvPurgeOff"), r.auto_purge && !late ? "" : "warn") : "",
    ];
    if (!this.dbCanCheck(r)) return `<div class="dpfacts">${cells.join("")}${cell(this.t("dbTitle"), this.dbDialect(r.dialect), this.t("dnNoCheck"))}</div>`;
    if (r.wal_bytes !== null && r.wal_bytes !== undefined) cells.push(cell(this.t("dnWal"), this.formatBytes(r.wal_bytes)));
    const state = ["ok", "damaged", "failed"].includes(c.state) ? c.state : "never", when = c.at && state !== "never" ? this.formatDate(c.at) : "";
    const button = `<button type="button" class="link" data-db-check title="${this.esc(this.t("dbCheckHint"))}" ${this.dbLoading ? "disabled" : ""}>${this.t("dnCheckNow")}</button>`;
    cells.push(c.running ? cell(this.t("dnCheck"), this.t("dbCheckRunning"), this.t("dbCheckRunningSub"))
      : `<div${state === "damaged" ? ' class="red"' : state === "failed" ? ' class="warn"' : ""}><span>${this.t("dnCheck")}</span><b>${this.t(`dbCheckState_${state}`)}</b>${when ? `<small>${this.esc(when)}</small>` : ""}${button}</div>`);
    return `<div class="dpfacts">${cells.join("")}</div>`;
  }

  // Every measured table, folded away: the bars above already say what counts.
  dbMeasured(r) {
    const tables = [...(r.tables || [])].sort((a, b) => b.bytes - a.bytes), open = this.foldOpen("db_tables", false);
    if (!tables.length) return "";
    const label = t => { const key = `dbTable_${t.name}`, text = this.t(key); return text === key ? t.name : `${text} (${t.name})`; };
    const more = r.tables_total > tables.length ? ` ${this.t("dbTablesMore", { n: this.formatNumber(r.tables_total - tables.length) })}.` : "", at = r.tables_at ? ` ${this.t("dbTablesAt", { at: this.esc(this.relTime(this.isoOf(r.tables_at))) })}` : "";
    return `<div class="dpall"><button type="button" class="link" data-fold="db_tables" aria-expanded="${open}">${this.t("dnTables")}<ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon></button>${open ? `${tables.map(t => this.wlBy(label(t), this.formatBytes(t.bytes), (100 * t.bytes) / (tables[0].bytes || 1))).join("")}<p class="factnote">${this.t(r.dialect === "sqlite" ? "dbTablesHintSqlite" : "dbTablesHint")}${at}${more}</p>` : ""}</div>`;
  }

  // The findings by their weight, a damaged database first; below them what was looked at and is in order.
  dbPoints(r) {
    const rank = f => (f.kind === "integrity" ? 0 : f.level === "problem" ? 1 : 2), found = new Set(r.findings.map(f => f.kind)), looked = new Set(r.checked || []), c = r.integrity || {};
    const points = [...r.findings].sort((a, b) => rank(a) - rank(b)).map(f => this.dbPoint(r, f));
    const fine = (id, line) => ({ id, level: "good", icon: `mdi:${DB_ICONS[id]}`, name: this.t(`dnFine_${id}`), line: this.esc(line), detail: () => ({ what: this.esc(line) }) });
    points.push(...DB_FINE.filter(kind => looked.has(kind) && !found.has(kind)).map(kind => fine(kind, this.t(`dnFineLine_${kind}`))));
    if (r.dialect === "sqlite" && c.state === "ok" && !c.running && !found.has("integrity")) points.push(fine("integrity", this.t("dnPassed", { at: this.formatDate(c.at) })));
    return points;
  }

  dbPoint(r, f) {
    const n = v => this.formatNumber(v), size = v => this.formatBytes(v), at = seconds => this.formatDate(this.isoOf(seconds)), names = list => list.slice(0, 3).map(s => s.name || s.statistic_id).join(", ");
    const advice = this.dbKindText("dbAdvice_", f.kind), known = this.dbFindingText(f), told = () => ({ what: known || this.t("dnUnknown"), actionHtml: advice ? `<div class="fxdo"><p>${advice}</p></div>` : "" });
    const point = { id: f.kind, level: f.level === "problem" ? "now" : "soon", icon: `mdi:${DB_ICONS[f.kind] || "database-alert-outline"}`, name: this.dbKindText("dbKind_", f.kind) ?? f.kind, line: this.esc(this.plainText(known)), detail: told };
    const own = {
      recorder_gap: () => ({
        line: this.esc(this.t("dnGapLine", { at: at(f.latest[0].start) })), value: n(f.gaps), unit: this.tCount("dnGaps", f.gaps),
        detail: () => ({ ...told(), means: this.t("dnGapMeans"), chart: this.dbStrip(r.thresholds?.state_gap_window_days ?? 7, f.latest), facts: f.latest.map(g => [at(g.start), this.esc(this.relDuration(g.seconds)), true]), extra: f.gaps > f.latest.length ? `<p class="factnote">${this.t("dnNewest", { shown: n(f.latest.length), total: n(f.gaps) })}</p>` : "" }),
      }),
      missing_hours: () => ({
        line: this.esc([f.gap_hours ? this.t("dnMissAll", { n: n(f.gap_hours) }) : "", f.own_series ? this.t("dnMissOwn", { n: n(f.own_series) }) : ""].filter(Boolean).join(", ") || this.plainText(known)), value: n(f.series_total), unit: this.tCount("dnSeries", f.series_total),
        detail: () => ({ what: f.gap_hours ? this.t("dbMissingShared", { n: n(f.series_total), hours: n(f.gap_hours), count: n(f.gaps_total) }) : known, means: advice, chart: f.gaps?.length ? this.dbStrip(r.thresholds?.gap_window_days ?? 30, f.gaps) : "",
          facts: (f.gaps || []).map(g => [at(g.start), `${this.esc(this.t("dbMissingHours", { n: n(g.hours) }))}, ${this.t(g.cause === "restart" ? "dnRestart" : "dnStopped")}`, g.cause !== "restart"]),
          extra: this.dbSeriesBars(f.series, s => s.missing, s => (s.own && s.shared ? this.t("dnOwn", { n: n(s.missing), own: n(s.own) }) : n(s.missing)), this.t("dnMissTitle"), f.series_total, s => (s.own ? "warn" : "")) }),
      }),
      purge_stuck: () => {
        const cause = DB_PURGE_CAUSES.includes(f.cause) ? f.cause : "unknown", why = this.esc(this.t(`dnPurgeCause_${cause}`)), days = this.dbOldestDays(f), span = d => this.t("dbTileDays", { n: n(d) });
        const open = cause === "damaged" ? "" : `<button type="button" class="btn" data-ha-path="/config/tools/action"><ha-icon icon="mdi:open-in-new"></ha-icon>${this.t("dnPurgeOpen")}</button><p>${this.t("dnPurgeHint")}</p>`;
        return {
          line: why, value: span(days), unit: this.esc(this.t("dnPurgeOf", { n: n(f.keep_days) })),
          detail: () => ({ what: known, means: this.t("dnPurgeMeans"), actionHtml: `<div class="fxdo"><p>${this.t(`dnPurgeDo_${cause}`)}</p>${open}</div>`,
            chart: `<div class="fxq"><h3>${this.t("dnPurgeReach")}</h3>${this.wlBy(this.t("dnPurgeSet"), span(f.keep_days), (100 * f.keep_days) / days)}${this.wlBy(this.t("dnPurgeReal"), span(days), 100, "warn")}</div>`,
            facts: [[this.t("dnPurgeWhy"), why, true], ...(f.rows ? [[this.t("dnPurgeRows"), n(f.rows)]] : [])] }),
        };
      },
      growth: () => ({
        line: this.esc(f.purge_since ? this.t("dnGrowPurgeLine") : this.t("dnGrowLine", { recent: size(f.recent_bytes), base: size(f.base_bytes) })), value: `+${size(f.recent_bytes)}`, unit: this.t("dnIn7"),
        detail: () => ({ what: known, means: f.purge_since ? this.dbGrowPurge(f) : this.t("dnGrowMeans"), actionHtml: `<div class="fxdo"><button type="button" class="btn primary" data-space-goto="load">${this.t("dnShowWrites")}</button><p>${this.t("dnShowHint")}</p></div>` }),
      }),
      duplicates: () => ({
        line: this.esc(this.t("dnAt", { list: names(f.series) })), value: `${n(f.groups)}${f.capped ? "+" : ""}`, unit: this.tCount("dnTimes", f.groups),
        detail: () => ({ ...told(), what: this.t("dnDupWhat", { n: `${n(f.groups)}${f.capped ? "+" : ""}` }), means: this.t("dnDupMeans"), extra: this.dbSeriesBars(f.series, s => s.groups, s => n(s.groups), this.t("dnAffected")) }),
      }),
      statistics_issues: () => ({
        line: this.esc(this.t("dnAt", { list: names(f.series) })), value: n(f.series_total), unit: this.tCount("dnSeries", f.series_total),
        detail: () => ({ ...told(), what: this.t("dnIssueWhat", { n: n(f.series_total) }), means: this.t("dnIssueMeans"), extra: `<div class="fxq"><h3>${this.t("dnAffected")}</h3><ul class="wlitems">${f.series.map(s => `<li><span>${this.dbSeriesName(s, true)}</span><small>${this.esc(s.types.map(type => this.dbKindText("dbIssue_", type) ?? type).join(", "))}</small></li>`).join("")}</ul>${this.dbMoreSeries(f.series, f.series_total)}</div>` }),
      }),
      disk_low: () => ({ value: size(f.free_bytes), unit: this.t("dnFree") }),
      wal_large: () => ({ value: size(f.wal_bytes), unit: "WAL" }),
      corrupt_files: () => ({ line: this.esc(this.tCount("dnCorrupt", f.files)), value: size(f.bytes) }),
      integrity: () => ({ line: this.esc(this.t("dnChecked", { at: this.formatDate(f.at) })), pill: this.t("dbCheckState_damaged") }),
    }[f.kind];
    return own ? { ...point, ...own() } : point;
  }

  // How old the oldest state was when the database was read.
  dbOldestDays(f) { return Math.max(1, Math.floor(((this.dbHealth?.computed_at || Date.now() / 1000) - f.oldest) / 86400)); }

  dbGrowPurge(f) { return this.esc(this.t("dnGrowPurge", { date: this.shortDate(this.isoOf(f.purge_since)) })); }

  dbMoreSeries(list, total) { return total > list.length ? `<p class="factnote">${this.t("dnNewest", { shown: this.formatNumber(list.length), total: this.formatNumber(total) })}</p>` : ""; }

  // The series of a finding as bars; a known entity opens from its name.
  dbSeriesBars(series, of, text, title, total = 0, tone = () => "") {
    if (!series?.length) return "";
    const most = Math.max(1, ...series.map(of)), bar = s => `<div class="wlby"><span>${this.dbSeriesName(s, true)}</span><b>${this.esc(text(s))}</b>${this.wlBar((100 * of(s)) / most, tone(s))}</div>`, open = this.foldOpen("db_series", false);
    const rest = series.length - DB_BARS, fold = rest > 0 ? `<button type="button" class="link" data-fold="db_series" aria-expanded="${open}">${open ? this.t("dnLess") : this.t("dnMore", { n: this.formatNumber(rest) })}</button>` : "";
    return `<div class="fxq"><h3>${title}</h3>${(open ? series : series.slice(0, DB_BARS)).map(bar).join("")}${fold}${this.dbMoreSeries(series, total)}</div>`;
  }

  // The last days as one band: red where nothing was written, grey where Home Assistant itself was down.
  dbStrip(days, gaps) {
    const span = { end: this.dbHealth?.computed_at, window_days: days }, [start, end] = this.relSpan(span), at = t => Math.max(0, Math.min(100, (100 * (t - start)) / (end - start)));
    const name = g => `${this.formatDate(this.isoOf(g.start))} · ${this.relDuration(g.seconds ?? g.hours * 3600)}`, off = g => g.cause === "restart";
    const marks = gaps.map(g => `<i${off(g) ? ' class="mute"' : ""} style="left:${at(g.start).toFixed(2)}%;width:${Math.max(0, at(g.end) - at(g.start)).toFixed(2)}%" title="${this.esc(name(g))}"></i>`).join("");
    const keys = gaps.some(off) ? `<p class="wlkeys"><span><i class="b1"></i>${this.t("dnStopped")}</span><span><i class="b3"></i>${this.t("dnRestart")}</span></p>` : "";
    return `<div class="fxq"><h3>${this.t("dnLastDays", { n: this.formatNumber(days) })}</h3><span class="fxstrip wlstrip" role="img" aria-label="${this.esc(gaps.map(name).join("; "))}">${marks}</span>${this.relAxis(span)}${keys}</div>`;
  }
}

Object.assign(TEXT.de, {
  dnHint: "Zustand der Datenbank und der Statistik", dnFound: "{n} Auffälligkeiten", dnFound1: "1 Auffälligkeit", dnNow: "Daten fehlen, sind falsch oder in Gefahr", dnSoon: "Kein Schaden, aber einen Blick wert", dnGood: "Geprüft und unauffällig",
  dnMade: "Woraus die Datenbank besteht", dnPart_states: "Zustände", dnPart_attrs: "Zusatzdaten", dnPart_stats: "Statistik", dnPart_events: "Ereignisse", dnPart_rest: "Übriges", dnToSpace: "Zeigt, welche Entitäten diesen Platz belegen",
  dnHistoryDays: "davon {size} Verlauf der letzten {days} Tage", dnHistory: "davon {size} Verlauf", dnWal: "Noch nicht eingearbeitet (WAL)", dnCheck: "Prüfung der Datenbank", dnCheckNow: "Jetzt prüfen", dnNoCheck: "Die Prüfung auf Schäden gibt es nur für SQLite", dnTables: "Alle gemessenen Tabellen",
  dnFine_recorder_gap: "Verlauf ohne Lücken", dnFineLine_recorder_gap: "Der Recorder hat durchgehend geschrieben", dnFine_duplicates: "Keine doppelten Werte", dnFineLine_duplicates: "Jeder Zeitpunkt steht nur einmal in der Statistik", dnFine_missing_hours: "Keine fehlenden Stunden", dnFineLine_missing_hours: "Die Statistik hat keine größeren Lücken",
  dnFine_statistics_issues: "Statistik passt zu den Entitäten", dnFineLine_statistics_issues: "Einheiten und Arten stimmen überein", dnFine_growth: "Wächst wie üblich", dnFineLine_growth: "In den letzten 7 Tagen kam nicht auffällig mehr dazu als vorher", dnFine_disk_low: "Genug freier Speicherplatz", dnFineLine_disk_low: "Auf dem Datenträger der Datenbank ist genug Platz",
  dnFine_wal_large: "WAL-Datei unauffällig", dnFineLine_wal_large: "Neue Daten werden regelmäßig eingearbeitet", dnFine_corrupt_files: "Keine beschädigte Kopie", dnFineLine_corrupt_files: "Im Konfigurationsordner liegt keine als beschädigt ersetzte Datenbank", dnFine_integrity: "Prüfung der Datenbank", dnPassed: "Bestanden am {at}",
  dnUnknown: "Diese Art von Befund kennt dieses Panel noch nicht. Lade die Seite neu, dann steht hier mehr.", dnGapLine: "Zuletzt {at}, kein Neustart erklärt sie", dnGaps: "Lücken", dnGaps1: "Lücke", dnGapMeans: "In dieser Zeit fehlt der Verlauf aller Entitäten. Er lässt sich nicht nachholen.", dnNewest: "Gezeigt werden {shown} von {total}.",
  dnMissAll: "{n} Stunden fehlen bei allen", dnMissOwn: "{n} Reihen mit eigenen Lücken", dnSeries: "Reihen", dnSeries1: "Reihe", dnRestart: "Neustart", dnStopped: "Recorder schrieb nicht", dnOwn: "{n}, davon eigene {own}", dnMissTitle: "Stunden, die fehlen",
  dnGrowLine: "{recent} in 7 Tagen, vorher etwa {base} pro Woche", dnIn7: "in 7 Tagen", dnGrowMeans: "Meist schreibt eine neue oder geänderte Entität sehr oft.", dnShowWrites: "Zeigen, was schreibt", dnShowHint: "Die Liste beginnt mit den Entitäten, die am meisten schreiben. Von dort kannst du sie vom Verlauf ausschließen.",
  dnAt: "Zum Beispiel: {list}", dnTimes: "Zeitpunkte", dnTimes1: "Zeitpunkt", dnDupWhat: "{n} Zeitpunkte stehen doppelt in der Langzeitstatistik.", dnDupMeans: "Diagramme und das Energie-Dashboard können für diese Stunden falsche Summen zeigen.", dnAffected: "Betroffene Reihen",
  dnIssueWhat: "Bei {n} Reihen passt die gespeicherte Statistik nicht mehr zur Entität.", dnIssueMeans: "Solange das so ist, kommen bei diesen Reihen oft keine neuen Werte dazu.", dnFree: "frei", dnChecked: "Prüfung vom {at}", dnMore: "{n} weitere zeigen", dnLess: "Weniger zeigen", dnLastDays: "Die letzten {n} Tage", dnBefore: "vorher {size}", dnCorrupt: "{n} Dateien liegen noch im Konfigurationsordner", dnCorrupt1: "1 Datei liegt noch im Konfigurationsordner",
  dnFine_purge_stuck: "Alter Verlauf wird gelöscht", dnFineLine_purge_stuck: "Kein Eintrag ist deutlich älter als deine Aufbewahrung", dnPurgeLate: "kommt nicht hinterher", dnPurgeOf: "statt {n}", dnPurgeMeans: "Die Datenbank wächst weiter, auch wenn nicht mehr aufgezeichnet wird als sonst.", dnPurgeReach: "So weit reicht der Verlauf zurück", dnPurgeSet: "Eingestellt", dnPurgeReal: "Tatsächlich", dnPurgeWhy: "Wahrscheinlicher Grund", dnPurgeRows: "Zeilen, die schon weg sein sollten",
  dnPurgeCause_offline: "Home Assistant war nachts um 4:12 Uhr aus", dnPurgeCause_damaged: "Die Datenbank ist beschädigt", dnPurgeCause_disk: "Der Speicherplatz ist knapp", dnPurgeCause_unknown: "Der Grund ist nicht erkennbar",
  dnPurgeDo_offline: "Lass Home Assistant nachts ab 4:12 Uhr laufen. Dann löscht es den ganzen Rückstand in der nächsten Nacht selbst.", dnPurgeDo_damaged: "Kümmere dich zuerst um die beschädigte Datenbank, sie hat einen eigenen Punkt in dieser Liste. Vorher kann Home Assistant nicht zuverlässig löschen.", dnPurgeDo_disk: "Schaffe zuerst Platz auf dem Datenträger. Danach löscht Home Assistant den ganzen Rückstand in der nächsten Nacht selbst.", dnPurgeDo_unknown: "Suche im Protokoll von Home Assistant nach Fehlern des Recorders.",
  dnPurgeOpen: "Aktionen in Home Assistant öffnen", dnPurgeHint: "Dort kannst du „recorder.purge“ sofort starten. Housekeeper löscht hier nichts.", dnGrowPurge: "Seit {date} wird alter Verlauf nicht gelöscht. Wahrscheinlich wächst die Datenbank deshalb schneller.", dnGrowPurgeLine: "Wahrscheinlich, weil alter Verlauf nicht gelöscht wird",
  dnHow: "Housekeeper liest nur, es repariert und löscht hier nichts. Die Größe wird jeden Tag notiert, daraus entsteht das Wachstum. Eine Lücke ist eine Zeit von mindestens {gap} Minuten ohne einen einzigen Eintrag in den letzten {gapDays} Tagen. Stand Home Assistant zu dieser Zeit, gilt sie als Neustart. Fehlende Stunden zählen ab {missing} in den letzten {missingDays} Tagen. „Jetzt prüfen“ lässt SQLite nachsehen, ob Tabellen und Indizes zusammenpassen. Das kann einige Minuten dauern.",
});
Object.assign(TEXT.en, {
  dnHint: "State of the database and the statistics", dnFound: "{n} things stand out", dnFound1: "1 thing stands out", dnNow: "Data is missing, wrong or at risk", dnSoon: "No damage, but worth a look", dnGood: "Checked and unremarkable",
  dnMade: "What the database is made of", dnPart_states: "States", dnPart_attrs: "Extra data", dnPart_stats: "Statistics", dnPart_events: "Events", dnPart_rest: "Other", dnToSpace: "Shows which entities take this space",
  dnHistoryDays: "of which {size} is the history of the last {days} days", dnHistory: "of which {size} is history", dnWal: "Not yet merged (WAL)", dnCheck: "Check of the database", dnCheckNow: "Check now", dnNoCheck: "The check for damage exists for SQLite only", dnTables: "All measured tables",
  dnFine_recorder_gap: "History without gaps", dnFineLine_recorder_gap: "The recorder wrote all the time", dnFine_duplicates: "No duplicate values", dnFineLine_duplicates: "Every point in time is in the statistics only once", dnFine_missing_hours: "No missing hours", dnFineLine_missing_hours: "The statistics have no larger gaps",
  dnFine_statistics_issues: "Statistics fit the entities", dnFineLine_statistics_issues: "Units and kinds match", dnFine_growth: "Grows as usual", dnFineLine_growth: "The last 7 days did not add noticeably more than before", dnFine_disk_low: "Enough free space", dnFineLine_disk_low: "There is enough room on the disk of the database",
  dnFine_wal_large: "WAL file unremarkable", dnFineLine_wal_large: "New data is merged regularly", dnFine_corrupt_files: "No damaged copy", dnFineLine_corrupt_files: "The configuration folder holds no database that was replaced as damaged", dnFine_integrity: "Check of the database", dnPassed: "Passed on {at}",
  dnUnknown: "This panel does not know this kind of finding yet. Reload the page to see more here.", dnGapLine: "Last on {at}, no restart explains them", dnGaps: "gaps", dnGaps1: "gap", dnGapMeans: "The history of all entities is missing for this time. It cannot be made up.", dnNewest: "Shown are {shown} of {total}.",
  dnMissAll: "{n} hours missing from all", dnMissOwn: "{n} series with gaps of their own", dnSeries: "series", dnSeries1: "series", dnRestart: "Restart", dnStopped: "Recorder did not write", dnOwn: "{n}, {own} of its own", dnMissTitle: "Hours that are missing",
  dnGrowLine: "{recent} in 7 days, about {base} a week before", dnIn7: "in 7 days", dnGrowMeans: "Mostly a new or changed entity writes very often.", dnShowWrites: "Show what writes", dnShowHint: "The list starts with the entities that write the most. From there you can exclude them from the history.",
  dnAt: "For example: {list}", dnTimes: "points in time", dnTimes1: "point in time", dnDupWhat: "{n} points in time are twice in the long-term statistics.", dnDupMeans: "Charts and the energy dashboard may show wrong sums for these hours.", dnAffected: "Affected series",
  dnIssueWhat: "For {n} series the stored statistics no longer fit the entity.", dnIssueMeans: "While that is so, these series often get no new values.", dnFree: "free", dnChecked: "Check of {at}", dnMore: "Show {n} more", dnLess: "Show less", dnLastDays: "The last {n} days", dnBefore: "{size} before", dnCorrupt: "{n} files still lie in the configuration folder", dnCorrupt1: "1 file still lies in the configuration folder",
  dnFine_purge_stuck: "Old history is deleted", dnFineLine_purge_stuck: "No entry is much older than your retention", dnPurgeLate: "falls behind", dnPurgeOf: "instead of {n}", dnPurgeMeans: "The database keeps growing, even when no more is recorded than usual.", dnPurgeReach: "How far back the history goes", dnPurgeSet: "Set", dnPurgeReal: "Actual", dnPurgeWhy: "Likely reason", dnPurgeRows: "Rows that should be gone by now",
  dnPurgeCause_offline: "Home Assistant was off at 4:12 at night", dnPurgeCause_damaged: "The database is damaged", dnPurgeCause_disk: "Free space is running low", dnPurgeCause_unknown: "The reason cannot be told",
  dnPurgeDo_offline: "Keep Home Assistant running at night from 4:12. It then deletes the whole backlog by itself the next night.", dnPurgeDo_damaged: "Take care of the damaged database first; it has its own entry in this list. Until then Home Assistant cannot delete reliably.", dnPurgeDo_disk: "Free some space on the disk first. After that Home Assistant deletes the whole backlog by itself the next night.", dnPurgeDo_unknown: "Look for errors of the recorder in the Home Assistant log.",
  dnPurgeOpen: "Open actions in Home Assistant", dnPurgeHint: "There you can start “recorder.purge” right away. Housekeeper deletes nothing here.", dnGrowPurge: "Since {date} old history has not been deleted. That is probably why the database grows faster.", dnGrowPurgeLine: "Probably because old history is not deleted",
  dnHow: "Housekeeper only reads; it repairs and deletes nothing here. The size is noted every day, and the growth comes from that. A gap is a time of at least {gap} minutes without a single entry in the last {gapDays} days. If Home Assistant was down then, it counts as a restart. Missing hours count from {missing} in the last {missingDays} days. “Check now” lets SQLite see whether tables and indexes match. That can take a few minutes.",
});
