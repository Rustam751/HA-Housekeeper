// OverviewClassicMixin: the overview in its former form (Settings › Display, "Classic"): the ring with its headline, the tiles with
// their curves, "What do I have to do now?" and the cards. The new form is in 14-overview.js; both share the rows of the to-do card.
Object.assign(TEXT.de, {
  trendTitle: "Seit dem letzten Scan",
  trendSince: "Vergleich mit dem Scan vom {date}",
  trendNone: "Keine Änderungen seit dem Scan vom {date}.",
  inventoryStatus: "Inventarstatus",
  cleanupHint: "Hinweise, die einen Blick wert sind",
  invHint: "Alle erfassten Objekte",
  dbOvHint: "Größe und Wachstum des Recorders.",
  dbOvSize: "Größe",
  dbOvWal: "WAL-Datei",
  dbOvFirst: "Ältester Eintrag",
  dbOvGrowth: "Wachstum",
  dbOvKeep: "Aufbewahrung",
  dbOvKeepDays: "{n} Tage",
  ovStartsHint: "Dauer der letzten Starts",
  ovSerrTitle: "Sensorfehler",
  ovSerrHint: "Falsche Werte in der Statistik",
  ovBatHint: "Bald leer, nächste {n} Tage",
  openObjects: "Objekte mit Befunden",
  statusRingRed: "Der Ring ist rot, weil {n} Aufgaben dringend sind. Die Punkte zählen nur Befunde an Objekten.",
  statusRingRed1: "Der Ring ist rot, weil eine Aufgabe dringend ist. Die Punkte zählen nur Befunde an Objekten.",
  topFindings: "Wichtigste Befunde",
  topFindingsSub: "zählen nicht als eigener Punkt",
  statusObjects: "{affected} von {base} Objekten mit Befund",
  healthInfo: "Info",
  hintsTitle: "Hinweise",
  sysOvHint: "Datenträger, Speicher und Prozessor jetzt",
  sysFreeOf: "{free} frei von {total}",
  ovcRingIntro: "Der Ring zählt alle Befunde, jedes Objekt einmal; die Kopfzeile nennt davon nur Ausfälle und fehlende Ziele. Ein Ausfall „Jetzt ansehen“ steht oben unter Dringend, einer „Bei Gelegenheit“ unter Offen; was warten kann, zählt nur hier.",
  group_red: "Dringend",
  group_open: "Offen",
});
Object.assign(TEXT.en, {
  trendTitle: "Since the last scan",
  trendSince: "Compared with the scan of {date}",
  trendNone: "No changes since the scan of {date}.",
  inventoryStatus: "Inventory status",
  cleanupHint: "Hints worth a look",
  invHint: "All recorded objects",
  dbOvHint: "Recorder size and growth.",
  dbOvSize: "Size",
  dbOvWal: "WAL file",
  dbOvFirst: "Oldest entry",
  dbOvGrowth: "Growth",
  dbOvKeep: "Retention",
  dbOvKeepDays: "{n} days",
  ovStartsHint: "How long the last starts took",
  ovSerrTitle: "Sensor errors",
  ovSerrHint: "Wrong values in the statistics",
  ovBatHint: "Empty soon, next {n} days",
  openObjects: "Objects with findings",
  statusRingRed: "The ring is red because {n} tasks are urgent. The points only count findings on objects.",
  statusRingRed1: "The ring is red because one task is urgent. The points only count findings on objects.",
  topFindings: "Most important findings",
  topFindingsSub: "not counted as items of their own",
  statusObjects: "{affected} of {base} objects with a finding",
  healthInfo: "Info",
  hintsTitle: "Hints",
  sysOvHint: "Disk, memory and processor right now",
  sysFreeOf: "{free} free of {total}",
  ovcRingIntro: "The ring counts all findings, each object once; the header names only outages and missing targets of them. An outage “Look now” is under Urgent above, one “When you get to it” under Open; what can wait counts only here.",
  group_red: "Urgent",
  group_open: "Open",
});

class OverviewClassicMixin {
  overviewClassic() {
    const m = this.data.meta, counts = m.status_counts || {}, health = this.health();
    const findings = this.sortedFindings(), total = this.findingTotal();
    this.ensureTrend();
    this.ensureSeries();
    this.ensureBackup();
    const quiet = this.quietCount();
    // The four topics of the findings page, with the follow-ups of a cause counted in; a click opens the list of that topic.
    const open = this.openFindings();
    const topicKpi = name => {
      const figures = this.topicFigures(name, open), mine = figures.mine;
      const worst = mine.reduce((m, f) => Math.max(m, this.levelRank(f)), 0);
      return [`topic_${name}`, figures.objects, worst >= URGENCY_RANK.now ? "red" : worst >= URGENCY_RANK.soon ? "warn" : "", "findingsNav", "", `objtopic:${name}`, "bad", mine.length ? this.topicSub(figures, name) : "", `topic:${name}`, mine.length ? this.impactBar(mine) : ""];
    };
    const openObjects = this.countObjects(this.objectTree(open, open, true));
    const due = open.filter(f => f.resurfaced).length;
    const quietLink = quiet ? `<button type="button" class="link" data-jump="findingsNav" data-jump-status="quiet">${this.esc(this.t("overviewQuiet", { n: this.formatNumber(quiet) }))}</button>` : "";
    const gone = this.leftoverCount();
    const goneLink = gone ? `<button type="button" class="link" data-jump="cleanup" data-jump-tab="provided">${this.esc(this.t("overviewProvided", { n: this.formatNumber(gone) }))}</button>` : "";
    const fresh = this.visitSets().all.size;
    const kpi = ([label, value, tone, view, status, key, rising, extra, filter, bar]) => `<button class="kpi ${tone}" data-jump="${view}" data-status="${status || ""}"${filter ? ` data-${view === "inventory" ? "type" : "filter"}="${filter}"` : ""}><small class="kpilabel">${this.t(label)}</small><strong>${this.formatNumber(value)}</strong>${extra ? `<small class="kpisub">${this.esc(extra)}</small>` : ""}${bar || ""}${this.series ? `<span class="spark-row">${this.sparkline(key, rising)}</span>` : ""}</button>`;
    const groups = this.todoGroups(), headline = this.statusHeadline(groups, true);
    const why = this.healthWhy ? this.healthWhyClassic(health) : "";
    return `${this.viewAskCard()}${this.levelsBanner()}<section class="statushead" title="${this.esc(this.t("healthTip", { affected: health.affected, base: health.base }))}"><div class="ringcol"><button type="button" class="ring ${health.tone}" style="--p:${health.percent}" data-health-why aria-expanded="${Boolean(this.healthWhy)}" aria-label="${this.esc(`${this.t(health.label)} · ${this.t("pointsOf100", { n: this.formatNumber(health.percent) })} · ${this.t("healthWhy")}`)}"><b>${Math.floor(health.percent)}</b></button><button type="button" class="link" data-health-why aria-expanded="${Boolean(this.healthWhy)}" title="${this.esc(this.t("healthWhy"))}">${this.t("healthInfo")}</button></div>
      <div class="statustext"><h2>${headline}</h2><p>${this.statusSubline(health, groups)}</p>${this.ringHint(health)}${this.series ? `<span class="spark-row">${this.sparkline("health", "good")}</span>` : ""}</div>
      <div class="kpis">${[["ratedObjects", health.base, "", "inventory", "", "rated", undefined, "", RATED_TYPE], ["openObjects", openObjects, "", "findingsNav", "", "affected", "bad", [this.t(open.length === 1 ? "tileFindings1" : "tileFindings", { n: this.formatNumber(open.length) })].filter(Boolean).join(" · ")], ...TOPIC_ORDER.map(topicKpi)].map(kpi).join("")}</div>${fresh || due || quiet || gone ? `<p class="kpiline">${[fresh ? `<button type="button" class="link" data-jump="findingsNav" data-jump-status="new">${this.esc(this.t("overviewNew", { n: this.formatNumber(fresh) }))}</button>` : "", due ? `<button type="button" class="link" data-jump="findingsNav" data-jump-status="due">${this.esc(this.t("overviewDue", { n: this.formatNumber(due) }))}</button>` : "", quietLink, goneLink].filter(Boolean).join(" · ")}</p>` : ""}</section>${why}${this.watchBand()}
      ${this.scanCoverageLine()}${this.todoCardClassic()}${this.isSimple() ? `${this.hiddenNotesCard()}<div class="ovzone">${this.backupSummaryCard()}</div>` : `<div class="ovzone">${this.cleanupCard()}${this.trendCard()}${this.inventoryStatusCard()}</div>
      <div class="ovzone">${this.systemCard()}${this.databaseCard()}${this.backupSummaryCard()}</div>
      <div class="ovzone">${this.startsCard()}${this.sensorErrorsCard()}${this.batteryCard()}</div>`}`;
  }

  // "What do I have to do now?" in up to three areas: Findings (the first entries of the findings list), State (backup, disk,
  // scan: urgent ones take points off the status) and Maintenance (goals, reminders, quarantine: never urgent, folded
  // while something else needs attention). An area without rows is left out.
  todoCardClassic() {
    const items = this.todoItems(), LIMIT = 5;
    const row = it => {
      const inner = `<span class="tile ${it.tone}"><ha-icon icon="${it.icon}"></ha-icon></span><span class="row-text"><strong>${this.esc(it.text || this.t(it.label))}</strong>${it.hint || it.hintText ? `<small>${this.esc(it.hintText || this.t(it.hint))}</small>` : ""}</span>`;
      if (it.scan) return `<div class="row todo" data-todo="${it.key}">${inner}<button class="btn" data-action="scan">${this.t("scan")}</button></div>`;
      const target = it.jump || `data-jump="${it.view}"${it.filter !== undefined ? ` data-filter="${it.filter}"` : ""}${it.type ? ` data-type="${it.type}"` : ""}${it.status ? ` data-status="${it.status}"` : ""}`;
      const pill = it.count !== undefined ? this.todoCount(it) : it.pill;
      return `<button class="row todo" data-todo="${it.key}" ${target}>${inner}${pill ? `<span class="pill ${it.tone}">${this.esc(pill)}</span>` : ""}</button>`;
    };
    const groups = this.todoGroups(items);
    const pinned = new Set(this.reauthFindings().map(f => f.object_id));
    const entries = this.findingEntries().filter(e => !(pinned.has(e.finding?.object_id) && e.finding?.rule_id === "config_entry.reauth") && !(e.cause?.kind === "integration_down" && pinned.has(e.cause.object_id)) && !(e.finding?.rule_id === "config_entry.not_loaded" && this.apPausedItem(e.finding.object_id)));
    const entryRow = e => (e.cause ? this.overviewCause(e.cause) : this.overviewFinding(e.finding));
    const all = `<button class="link" data-jump="findingsNav">${this.t("allFindings")} (${this.formatNumber(this.entryTotal())}) <ha-icon icon="mdi:chevron-right"></ha-icon></button>`;
    const head = (g, n) => `<h3 class="foldhd todogrp ${g}">${this.t(`group_${g}`)} <span class="pill ${g === "red" ? "red" : "warn"}">${this.formatNumber(n)}</span></h3>`;
    const sections = [];
    if (groups.red.length) sections.push(`${head("red", groups.red.length)}${groups.red.map(row).join("")}`);
    if (groups.open.length) sections.push(`${head("open", groups.open.length)}${groups.open.map(row).join("")}`);
    // Maintenance is a group of its own with a head like the others, folded while something else is open.
    if (groups.care.length) {
      const open = this.foldOpen("todo_care", !sections.length);
      sections.push(`<h3 class="foldhd todogrp care"><button type="button" class="todofold" data-fold="todo_care" aria-expanded="${open}"><ha-icon icon="mdi:chevron-${open ? "down" : "right"}"></ha-icon>${this.t("areaCare")} <span class="pill warn">${this.formatNumber(groups.care.length)}</span><small>${this.t("areaCareSub")}</small></button></h3>${open ? groups.care.map(row).join("") : ""}`);
    }
    // The first entries of the findings list: a look at what matters most, not counted as rows of the headline.
    const top = entries.slice(0, LIMIT).map(entryRow);
    if (top.length) sections.push(`<h3 class="foldhd">${this.t("topFindings")} <small class="muted">${this.t("topFindingsSub")}</small></h3>${top.join("")}`);
    const body = sections.length ? sections.join("") : `<div class="emptymsg"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${this.esc(this.t("todoNone", { date: this.formatDate(this.data.meta.scanned_at) }))}</div>`;
    return `<section class="panel u-mb14" aria-labelledby="hk-todo" id="hk-todo-card" tabindex="-1"><div class="panelhead"><div><h2 id="hk-todo">${this.t("actTitle")}</h2><p>${this.t("actSub")}</p></div>${all}</div>${body}${this.todoFoot()}</section>`;
  }

  // The calculation behind the ring: the rated objects, minus the weight of each object with a finding, by its worst level,
  // scaled to 100 points.
  healthWhyClassic(health) {
    const row = (label, value, cls = "") => `<div class="row ${cls}"><span>${label}</span><span>${value}</span></div>`;
    const lines = [row(this.t("whyStart"), this.formatNumber(health.base))];
    for (const l of health.lines) {
      const label = `<button type="button" class="link" data-why-level="${l.level}" title="${this.esc(this.t("whyOpenLevel"))}">${this.tCount("whyLevel", l.n, { level: this.t(`level_${l.level}`), weight: this.t(`whyWeight_${l.level}`) })}</button>`;
      lines.push(row(label, l.points ? `− ${this.formatNumber(l.points)}` : "0", l.points ? "minus" : "minus mute"));
    }
    lines.push(row(this.t("whyTotal"), health.load ? `− ${this.formatNumber(health.load)}` : "0", "total"));
    lines.push(row(this.t("whyShare"), this.t("pointsOf100", { n: this.formatNumber(health.percent) })));
    const groups = ["red", "open", "care"].map(g => `<p><b class="why-${g}">${this.t(`group_${g}`)}</b> ${this.t(`whyGroup_${g}`)}</p>`).join("");
    return `<div class="healthwhy" role="region" aria-label="${this.esc(this.t("healthWhy"))}"><div class="whygroups"><strong>${this.t("whyHeadTitle")}</strong>${groups}</div><strong>${this.t("whyRingTitle")}</strong><small>${this.t("ovcRingIntro")}</small>${lines.join("")}<small>${this.t("whyNote")}</small></div>`;
  }

  // The headline names what is urgent instead of counting topics: one or two by name, more as the first and a number.
  // With `link` each name is a button to its row of the to-do card.
  statusHeadline(groups = this.todoGroups(), link = false) {
    const name = it => (link ? `<button type="button" class="headlink" data-todo-go="${this.esc(it.key)}" title="${this.esc(this.t("statusTasksJump"))}">${this.esc(this.todoName(it))}</button>` : this.esc(this.todoName(it)));
    const red = groups.red;
    if (red.length === 1) return name(red[0]);
    if (red.length === 2) return this.t("statusAnd", { a: name(red[0]), b: name(red[1]) });
    if (red.length > 2) return this.t("statusMoreUrgent", { first: name(red[0]), n: this.formatNumber(red.length - 1) });
    return this.esc(this.t(groups.open.length ? "statusNothingUrgent" : "statusAllGood"));
  }

  // Below the headline: what is open besides the urgent rows and the objects with a finding.
  statusSubline(health, groups = this.todoGroups()) {
    const rest = [groups.open.length ? this.t("statusPartOpen", { n: this.formatNumber(groups.open.length) }) : "", groups.care.length ? this.t("statusPartCare", { n: this.formatNumber(groups.care.length) }) : ""].filter(Boolean);
    const restText = rest.length ? (groups.red.length ? this.t("statusAlso", { what: rest.join(this.t("statusJoin")) }) : rest.join(this.t("statusJoin"))) : "";
    return [restText, this.t("statusObjects", { affected: this.formatNumber(health.affected), base: this.formatNumber(health.base) })].filter(Boolean).map(x => this.esc(x)).join(" · ");
  }

  // A high number in a red ring looks like a contradiction: the colour follows the urgent rows, the points only the findings.
  ringHint(health) {
    return health.tone === "red" && health.red && health.percent >= 90 ? `<p>${this.esc(this.tCount("statusRingRed", health.red))}</p>` : "";
  }

  trendCard() {
    const c = this.trend;
    if (!c?.available) return "";
    const date = this.formatDate(c.baseline_at);
    const rows = [
      ["trendNewFindings", c.new_findings?.total, "mdi:arrow-up-bold", "red", "+", "newFindings"],
      ["trendResolved", c.resolved_findings?.total, "mdi:arrow-down-bold", "ok", "−", "resolvedFindings"],
      ["trendChanged", c.status_changes?.total, "mdi:swap-horizontal", "warn", "", "statusChanges"],
      ["trendNewObjects", c.new_objects?.total, "mdi:plus-circle-outline", "mute", "+", "newObjects"],
    ].filter(([, n]) => n);
    const body = rows.length
      ? rows.map(([label, n, icon, tone, sign, section]) => `<button class="row" data-jump="changes" data-jump-changes="${section}"><span class="tile ${tone}"><ha-icon icon="${icon}"></ha-icon></span><span class="row-text"><strong>${this.t(label)}</strong></span><span class="pill ${tone}">${sign}${this.formatNumber(n)}</span></button>`).join("")
      : `<div class="emptymsg">${this.esc(this.t("trendNone", { date }))}</div>`;
    return `<div class="panel"><div class="panelhead"><div><h2>${this.t("trendTitle")}</h2><p>${this.esc(this.t("trendSince", { date }))}</p></div></div>${body}</div>`;
  }

  // The backup in three lines: the newest backup, the last automatic run and the overall result. The rest is in Maintenance.
  backupSummaryCard() {
    const b = this.backup;
    if (!b?.available) return "";
    const checks = b.checks || [], by = id => checks.find(c => c.id === id);
    const newest = by("newest"), run = by("last_run"), external = by("external");
    const problems = checks.filter(c => c.level === "problem").length, notes = checks.filter(c => c.level === "note").length;
    const tone = level => ({ ok: "ok", note: "warn", problem: "red" })[level] || "mute";
    const fact = (label, value, level) => `<div class="fact"><span>${this.t(label)}</span><b>${value}${level ? ` <span class="pill ${tone(level)}">${this.t(`bhLevel_${level}`)}</span>` : ""}</b></div>`;
    const age = newest?.values?.age_hours;
    const rows = [
      external ? fact("bh_newest", this.t("bhExternalShort"), "") : fact("bh_newest", age === null || age === undefined ? this.t("safeNoBackup") : this.esc(this.t("backupAgo", { age: this.bhAge(age, true) })), newest?.level),
      run ? fact("bh_last_run", run.values?.completed ? this.esc(this.formatDate(run.values.completed)) : this.t("bhNever"), run.level) : "",
      fact("bhResult", problems ? this.t(problems === 1 ? "mtProblems_1" : "mtProblems_n", { n: problems }) : notes ? this.t(notes === 1 ? "mtNotes_1" : "mtNotes_n", { n: notes }) : this.t("bhLevel_ok"), ""),
    ].join("");
    return `<div class="panel"><div class="panelhead"><div><h2>${this.t("backupTitle")}</h2><p>${this.t("maintHintBackup")}</p></div><button class="link" data-jump="maintenance">${this.t("backupOpen")} <ha-icon icon="mdi:chevron-right"></ha-icon></button></div><div class="facts">${rows}</div></div>`;
  }

  // Three groups instead of seven raw statuses: what is fine, what to look at, what is broken.
  inventoryStatusCard() {
    const m = this.data.meta, raw = m.status_counts || {}, marked = m.marked_status_counts || {}, total = Math.max(1, m.object_count);
    const counts = Object.fromEntries(Object.keys(raw).map(s => [s, raw[s] - (marked[s] || 0)])); // marked objects have their own row
    const markedN = Object.values(marked).reduce((sum, n) => sum + n, 0);
    const groups = [
      ["invOk", "ok", ["active"]],
      ["invCheck", "warn", ["unknown", "disabled", "empty"]],
      ["invProblem", "red", ["unavailable", "orphaned", "problem"]],
    ].map(([label, tone, statuses]) => ({ label, tone, statuses, n: statuses.reduce((sum, s) => sum + (counts[s] || 0), 0) }));
    const known = groups.reduce((sum, g) => sum + g.n, 0) + markedN;
    const percent = n => `${new Intl.NumberFormat(this.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(100 * n / total)} %`;
    const detail = g => g.statuses.filter(s => counts[s]).map(s => `${this.formatNumber(counts[s])} ${this.t(s)}`).join(" · ");
    const row = (g, title) => `<div title="${this.esc(title)}"><span><i class="dot ${g.tone}"></i>${this.t(g.label)}</span><span class="nums"><b>${this.formatNumber(g.n)}</b><em class="pct">${percent(g.n)}</em></span></div>`;
    const markedGroup = { label: "invMarked", tone: "mute", n: markedN };
    const markedDetail = Object.entries(marked).filter(([, n]) => n).map(([s, n]) => `${this.formatNumber(n)} ${this.t(s)}`).join(" · ");
    const rows = groups.map(g => row(g, detail(g))).join("") + (markedN ? row(markedGroup, markedDetail) : "");
    const bar = [...groups, ...(markedN ? [markedGroup] : [])].filter(g => g.n).map(g => `<i class="${g.tone}" style="width:${(100 * g.n / Math.max(1, known)).toFixed(2)}%"></i>`).join("");
    return `<div class="panel"><div class="panelhead"><div><h2>${this.t("inventoryStatus")}</h2><p>${this.t("invHint")}</p></div></div><div class="legend invlegend">${rows}</div><div class="bar">${bar}</div></div>`;
  }

  // The start of the oldest recorder data, read once (the backend keeps it for an hour); the card shows it when it arrives.
  ensureDbFirst() {
    if (this._dbFirstAsked) return;
    this._dbFirstAsked = true;
    setTimeout(async () => {
      try {
        const r = await this._hass.callWS({ type: "ha_housekeeper/database_first" });
        if (r?.busy) { this._dbFirstAsked = false; return; }
        this.dbFirst = r?.first || 0;
      } catch (_) { return; }
      if (this.dbFirst && this.view === "overview") this.render();
    }, 0);
  }

  systemCard() {
    const r = this.sysLight;
    if (!r) return "";
    const disk = r.disk || {}, ram = r.ram || {}, cpu = r.cpu || {};
    const bar = (label, part, sub) => part.percent === null || part.percent === undefined ? "" : `<div class="factbar"><div class="fact"><span>${this.esc(label)}</span><b>${this.esc(this.sysPercent(part.percent))}${sub ? `<small>${this.esc(sub)}</small>` : ""}</b></div>${this.sysMeter(part.percent)}</div>`;
    const rows = [
      bar(this.t("sysDiskUsed"), disk, disk.free !== undefined && disk.free !== null ? this.t("sysFreeOf", { free: this.formatBytes(disk.free), total: this.formatBytes(disk.total) }) : ""),
      bar(this.t("sysRam"), ram, ram.total ? this.t("sysOf", { used: this.formatBytes(ram.used), total: this.formatBytes(ram.total) }) : ""),
      bar(this.t("sysCpu"), cpu, ""),
    ].join("");
    if (!rows) return "";
    return `<div class="panel"><div class="panelhead"><div><h2>${this.t("sysOvTitle")}</h2><p>${this.t("sysOvHint")}</p></div><button class="link" data-jump="storage">${this.t("dbOvDetails")} <ha-icon icon="mdi:chevron-right"></ha-icon></button></div><div class="facts">${rows}</div></div>`;
  }

  // Size of the recorder database from two file stats (SQLite) or one size query to the server taken during the scan; the table queries stay in the Recorder view.
  databaseCard() {
    const d = this.data.meta.database;
    if (!d) return "";
    this.ensureDbFirst();
    const measured = d.db_bytes !== null && d.db_bytes !== undefined;
    const rows = measured ? [
      [this.t("dbOvSize"), d.estimated ? this.t("dbAbout", { size: this.formatBytes(d.db_bytes) }) : this.formatBytes(d.db_bytes)],
      ...(d.dialect === "sqlite" ? [[this.t("dbOvWal"), this.formatBytes(d.wal_bytes || 0)]] : []),
      ...(d.keep_days ? [[this.t("dbOvKeep"), this.t("dbOvKeepDays", { n: this.formatNumber(d.keep_days) })]] : []),
      ...(this.dbFirst ? [[this.t("dbOvFirst"), `${this.esc(this.formatDate(new Date(this.dbFirst * 1000).toISOString()))}<small>${this.esc(this.relTime(new Date(this.dbFirst * 1000).toISOString()))}</small>`]] : []),
      [this.t("dbOvGrowth"), d.per_day !== null && d.per_day !== undefined ? this.t("dbOvPerDay", { size: this.dbGrowthSize(d.per_day) }) : this.t("dbOvObserving")],
    ] : [[this.t("dbOvSize"), this.t("dbOvNoSize", { dialect: this.esc(this.dbDialect(d.dialect)) })]];
    const purgeOff = d.auto_purge === false ? `<p class="factnote">${this.t("dbOvPurgeOff")}</p>` : "";
    return `<div class="panel"><div class="panelhead"><div><h2>${this.t("dbOvTitle")}</h2><p>${this.t("dbOvHint")}</p></div><button class="link" data-jump="recorder">${this.t("dbOvDetails")} <ha-icon icon="mdi:chevron-right"></ha-icon></button></div><div class="facts">${rows.map(([k, v]) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`).join("")}</div>${purgeOff}</div>`;
  }

  // Quick links to the hint views; counts exclude hidden findings.
  cleanupCard() {
    this.ensureBatteryTrend();
    this.ensurePolicies();
    const open = this.data.findings.filter(f => !f.ignored);
    const activeRules = (this.policies?.rules || []).filter(rule => rule.enabled);
    const policyViolations = activeRules.reduce((count, rule) => count + (rule.count || 0), 0);
    const items = [
      ["batteries", "mdi:battery-alert-variant-outline", "batteries", this.lowBatteries().length, "batteries"],
      ["possible_duplicate", "mdi:content-duplicate", "findingsNav", open.filter(f => f.classification === "possible_duplicate").length, "possible_duplicate"],
      ["unused", "mdi:sleep", "findingsNav", open.filter(f => f.classification === "unused").length, "unused"],
      ["unreferenced", "mdi:link-variant-off", "cleanup", this.unreferencedRows().length, undefined],
      ["quarantine", "mdi:archive-clock-outline", "cleanup", (this.data.quarantine || []).length, undefined],
      ...(this.policies?.available ? [["polOverviewViolations", "mdi:clipboard-alert-outline", "policies", policyViolations, undefined, activeRules.length === 1 ? this.t("polOverviewRuleOne") : this.t("polOverviewRules", { n: this.formatNumber(activeRules.length) })]] : []),
    ];
    // Each row lands where it counted: the low batteries, the unused tab and the quarantine tab, with their lists cleared.
    const land = { batteries: ' data-jump-battery="low" data-jump-clear="batteries"', unreferenced: ' data-jump-tab="unused" data-jump-clear="unreferenced"', quarantine: ' data-jump-tab="quarantine" data-jump-clear="cleanup"' };
    // A row with nothing to show is a quiet line that leads nowhere, like a tile with 0 on the findings page.
    const rows = items.map(([label, icon, view, count, filter, hint]) => {
      const inner = `<span class="tile ${count ? "warn" : "mute"}"><ha-icon icon="${icon}"></ha-icon></span><span class="row-text"><strong>${this.t(label)}</strong>${hint ? `<small>${this.esc(hint)}</small>` : ""}</span><span class="pill ${count ? "warn" : "mute"}">${this.formatNumber(count)}</span>`;
      return count ? `<button class="row" data-jump="${view}"${land[label] || ""}${filter !== undefined && view === "findingsNav" ? ` data-filter="${filter}"` : ""}>${inner}</button>` : `<div class="row zero">${inner}</div>`;
    }).join("");
    return `<div class="panel"><div class="panelhead"><div><h2>${this.t("hintsTitle")}</h2><p>${this.t("cleanupHint")}</p></div></div>${rows}</div>`;
  }

  ovCard(title, hint, jump, link, body) {
    return `<div class="panel"><div class="panelhead"><div><h2>${title}</h2><p>${this.esc(hint)}</p></div><button class="link" ${jump}>${link} <ha-icon icon="mdi:chevron-right"></ha-icon></button></div>${body}</div>`;
  }

  // The last start against the usual one, the slowest integration, and how many starts followed a crash.
  startsCard() {
    const st = this.sysEnsure("starts"), starts = this.startList(), last = starts[0];
    const card = body => this.ovCard(this.t("sysByStarts"), this.t("ovStartsHint"), 'data-jump="storage" data-jump-tab="starts"', this.t("ovStartsAll"), body);
    if (!last) return card(st.error ? this.notice("err", st.error) : st.data ? this.ovMessage(this.t("startsTileNone")) : this.skeleton("exLoading"));
    const usual = this.startBootUsual(starts), slowest = this.startSlowest(last);
    const delta = usual ? last.boot_s - usual.avg : 0, x = this.startSeconds(Math.abs(delta));
    const pill = !usual ? null : usual.slow ? ["warn", this.t("startsVsMore", { x })] : delta < -usual.avg * 0.25 ? ["ok", this.t("startsVsLess", { x })] : ["ok", this.t("startsVsSame")];
    // No longer than the starts are kept, or the figure would promise days nobody counted.
    const days = Math.min(OV_CARD_DAYS, this.data?.meta?.history_days || OV_CARD_DAYS);
    const recent = starts.filter(s => Date.now() - Date.parse(s.at) < days * 864e5), crashes = recent.filter(s => s.unclean).length;
    const times = starts.map(s => s.boot_s).filter(Number.isFinite).reverse();
    return card(`<div class="facts">${[
      this.ovFact(this.t("sysTileStart"), this.startClock(last.boot_s), { pill, sub: [this.relTime(last.at), last.unclean ? this.t("startsCrash") : last.update ? this.t("startsUpdate") : ""].filter(Boolean).join(" · ") }),
      slowest ? this.ovFact(this.t("startColSlowest"), this.startName(slowest), { sub: this.startSeconds(slowest.seconds) }) : "",
      this.ovFact(this.t("ovStartsMonth", { n: this.formatNumber(days) }), this.formatNumber(recent.length), { pill: crashes ? ["red", this.t("ovStartsCrash", { n: this.formatNumber(crashes) })] : null }),
      times.length ? `<div class="fact"><div class="factline">${this.startLine(times, times.reduce((a, b) => a + b, 0) / times.length)}</div></div>` : "",
    ].join("")}</div>`);
  }

  // What the last check found and still is there; the to-do card only names what is new. Without a recorder there is no card.
  sensorErrorsCard() {
    this.ensureSensorWatch();
    const w = this.sensorWatch, scan = this.counterScan;
    if (w?.available === false) return "";
    const card = body => this.ovCard(this.t("ovSerrTitle"), this.t("ovSerrHint"), 'data-jump="repair" data-jump-task="repair_counter"', this.t("ovSerrOpen"), body);
    const go = w?.running, running = go ? this.t(go.total ? "serrProgress" : "counterScanning", { done: this.formatNumber(go.done), total: this.formatNumber(go.total) }) : "";
    if (!scan?.available) return card(this.counterError ? this.notice("err", this.counterError) : running ? this.ovMessage(running) : w ? this.ovMessage(this.t(w.enabled ? "ovSerrNever" : "ovSerrNeverManual")) : this.skeleton("exLoading"));
    const items = scan.items, worst = i => Math.max(...i.findings.map(f => this.serrRank(f, i.unit)));
    const top = [...items].sort((a, b) => worst(b) - worst(a)).slice(0, OV_CARD_ROWS - 1); // the order of the page
    const rows = items.length ? [
      this.ovFact(this.t("ovSerrSensors"), this.formatNumber(items.length), { sub: this.tCount("ovSerrYear", this.serrTotal()), pill: w?.new ? ["warn", this.t("ovSerrNew", { n: this.formatNumber(w.new) })] : null }),
      ...top.map(i => this.ovFact(i.name, this.tCount("ovSerrCount", i.findings.length))),
    ] : [this.ovFact(this.t("ovSerrResult"), "", { pill: ["ok", this.t("ovSerrOk")] })];
    const checked = this.ovFact(this.t("ovSerrLast"), this.relTime(new Date(this.counterScanAt).toISOString()), { sub: running || this.t(w?.enabled === false ? "ovSerrManual" : "ovSerrWeekly", { n: this.formatNumber(scan.checked) }) });
    return card(`${this.counterError ? this.notice("err", this.counterError) : ""}<div class="facts">${rows.join("")}${checked}</div>`);
  }

  // The batteries that are low or run out within the days of the shopping list, and what to buy; else the first one after that.
  batteryCard() {
    this.ensureBatteryTrend();
    const b = this.batteryTrend, all = this.batteryTableRows(), n = this.formatNumber(BATTERY_NEED_DAYS);
    if (!all.length) return "";
    const card = body => this.ovCard(this.t("batteries"), this.t("ovBatHint", { n }), 'data-jump="batteries"', this.t("btTitle"), body);
    const due = all.filter(r => r.low || r.days !== null).sort((x, y) => (x.low ? -1 : x.days) - (y.low ? -1 : y.days) || this.batteryName(x.item).title.localeCompare(this.batteryName(y.item).title));
    const soon = due.filter(r => r.low || r.days <= BATTERY_NEED_DAYS), later = due.find(r => !soon.includes(r));
    const when = r => this.tCount(isRecharge(r.type) ? "btLeftCharge" : "ovBatIn", Math.max(1, r.days));
    const row = (r, label = this.batteryName(r.item).title) => {
      const level = r.volt ? this.voltNum(r.level) : Number.isFinite(r.level) ? this.sysPercent(r.level) : "";
      return this.ovFact(label, r.low ? "" : when(r), { sub: [r.type ? this.batteryTypeLabel(r.type) : "", level].filter(Boolean).join(" · "), pill: r.low ? ["warn", this.t(isRecharge(r.type) ? "btLeftChargeNow" : "ovBatLow")] : null });
    };
    if (soon.length) {
      const { counts, toCharge, untyped } = this.batteryShopping(), rest = soon.length - OV_CARD_ROWS;
      const buy = [...counts.map(([name, count]) => `${this.formatNumber(count)} × ${name}`), toCharge ? `${this.formatNumber(toCharge)} ${this.t("btNeedCharge")}` : ""].filter(Boolean).join(", ");
      const missing = untyped ? `${this.formatNumber(untyped)} ${this.t("needUntyped")}` : "";
      return card(`<div class="facts">${soon.slice(0, OV_CARD_ROWS).map(r => row(r)).join("")}${rest > 0 ? this.ovFact(this.t("ovBatMore", { n: this.formatNumber(rest) }), "") : ""}${buy || missing ? this.ovFact(this.t("ovBatBuy"), buy || missing, { sub: buy ? missing : "" }) : ""}</div>`);
    }
    if (this.batteryTrendError) return card(this.notice("err", this.batteryTrendError));
    if (!b) return card(this.skeleton("btLoading"));
    if (b.busy || !b.available) return card(this.ovMessage(this.t(b.busy ? "relBusy" : "btNoRecorder")));
    if (!all.some(r => r.fc)) return card(this.ovMessage(this.t("ovBatFew")));
    return card(`<div class="facts">${this.ovFact(this.t("ovBatNext", { n }), "", { pill: ["ok", this.t("ovBatNone")] })}${later ? this.ovFact(this.t("ovBatThen"), this.batteryName(later.item).title, { sub: when(later) }) : ""}</div>`);
  }
}
