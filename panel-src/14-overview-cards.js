// OverviewCardsMixin: the areas of the overview (one row each: state in a word, its key fact, the details on a click) and the
// list of what comes next. They only show what other pages already know; they are no to-do and do not count for the ring.
Object.assign(TEXT.de, {
  ovAreas: "Bereiche", ovAreasSub: "Antippen zeigt die Einzelheiten", ovArDevices: "Geräte und Integrationen", ovArAutomations: "Automationen", ovArSensors: "Sensorwerte", ovArOrder: "Ordnung",
  ovLook: "Ansehen", ovUnknown: "Unbekannt", ovInventory: "Inventar",
  ovDevDown: "{n} ausgefallen", ovDevOk: "nichts ausgefallen", ovAutBad: "{a} fehlerhaft, {b} mit kaputtem Verweis", ovAutOk: "keine Fehler, keine kaputten Verweise",
  ovBackupLast: "letztes {ago}", ovOrderLine: "{a} überflüssig, {b} ohne Verweis", ovOrderOk: "nichts aufzuräumen",
  ovSerrLine: "{n} Sensoren mit Fehlern", ovSerrLine1: "1 Sensor mit Fehlern", ovBatLine: "{a} schwach, {b} weitere in {n} Tagen", ovBatOk: "kein Wechsel in den nächsten {n} Tagen",
  ovNext: "Demnächst", ovNextNone: "Nichts geplant", ovNextRetry: "nächster Versuch nach der Pause", ovNextReminder: "Erinnerung", ovNextSensors: "Sensorwerte werden geprüft", ovNextAuto: "läuft von selbst",
  ovNextBattery: "{name}: Batterie leer", ovNextWatch: "Beobachtung endet", ovNextQuarantine: "{n} Objekte können gelöscht werden", ovNextQuarantine1: "1 Objekt kann gelöscht werden", ovNextQuarantineSub: "Wartezeit der Quarantäne endet",
  ovStartsAll: "Alle Starts", ovStartsMonth: "Starts in {n} Tagen", ovStartsCrash: "{n} nach Absturz",
  ovSerrOpen: "Bereinigen", ovSerrSensors: "Betroffene Sensoren",
  ovSerrYear: "{n} Fehler im letzten Jahr", ovSerrCount: "{n} Fehler", ovSerrNew: "{n} neu", ovSerrResult: "Ergebnis", ovSerrOk: "keine Fehler gefunden",
  ovSerrLast: "Zuletzt geprüft", ovSerrWeekly: "{n} Sensoren, wöchentlich", ovSerrManual: "{n} Sensoren, nur von Hand",
  ovSerrNever: "Noch nicht geprüft. Die Prüfung läuft einmal pro Woche von selbst.", ovSerrNeverManual: "Noch nicht geprüft. Die wöchentliche Prüfung ist ausgeschaltet.",
  ovBatLow: "schwach", ovBatIn: "in etwa {n} Tagen", ovBatIn1: "in etwa einem Tag", ovBatMore: "{n} weitere", ovBatBuy: "Einkaufen",
  ovBatNext: "Nächste {n} Tage", ovBatNone: "kein Wechsel nötig", ovBatThen: "Danach zuerst", ovBatFew: "Für eine Prognose fehlen noch Messwerte.",
});
Object.assign(TEXT.en, {
  ovAreas: "Areas", ovAreasSub: "Tap one to see its details", ovArDevices: "Devices and integrations", ovArAutomations: "Automations", ovArSensors: "Sensor values", ovArOrder: "Tidiness",
  ovLook: "Take a look", ovUnknown: "Unknown", ovInventory: "Inventory",
  ovDevDown: "{n} down", ovDevOk: "nothing is down", ovAutBad: "{a} failing, {b} with a broken reference", ovAutOk: "no errors, no broken references",
  ovBackupLast: "last one {ago}", ovOrderLine: "{a} unneeded, {b} without a reference", ovOrderOk: "nothing to tidy up",
  ovSerrLine: "{n} sensors with errors", ovSerrLine1: "1 sensor with errors", ovBatLine: "{a} low, {b} more within {n} days", ovBatOk: "no change in the next {n} days",
  ovNext: "Coming up", ovNextNone: "Nothing planned", ovNextRetry: "next try after the pause", ovNextReminder: "Reminder", ovNextSensors: "Sensor values are checked", ovNextAuto: "runs by itself",
  ovNextBattery: "{name}: battery empty", ovNextWatch: "Watching ends", ovNextQuarantine: "{n} objects can be deleted", ovNextQuarantine1: "1 object can be deleted", ovNextQuarantineSub: "The waiting time of the quarantine ends",
  ovStartsAll: "All starts", ovStartsMonth: "Starts in {n} days", ovStartsCrash: "{n} after a crash",
  ovSerrOpen: "Repair", ovSerrSensors: "Affected sensors",
  ovSerrYear: "{n} errors in the last year", ovSerrYear1: "1 error in the last year", ovSerrCount: "{n} errors", ovSerrCount1: "1 error", ovSerrNew: "{n} new", ovSerrResult: "Result", ovSerrOk: "no errors found",
  ovSerrLast: "Last checked", ovSerrWeekly: "{n} sensors, weekly", ovSerrManual: "{n} sensors, only by hand",
  ovSerrNever: "Not checked yet. The check runs once a week by itself.", ovSerrNeverManual: "Not checked yet. The weekly check is switched off.",
  ovBatLow: "low", ovBatIn: "in about {n} days", ovBatIn1: "in about a day", ovBatMore: "{n} more", ovBatBuy: "To buy",
  ovBatNext: "Next {n} days", ovBatNone: "no change needed", ovBatThen: "First after that", ovBatFew: "There are not enough readings for a forecast yet.",
});
Object.assign(TEXT.de, { ovSerrYear1: "1 Fehler im letzten Jahr", ovSerrCount1: "1 Fehler" });

const OV_CARD_DAYS = 30, OV_CARD_ROWS = 3, OV_NEXT_ROWS = 4;

class OverviewCardsMixin {
  // One line of a card; every text is escaped here, `pill` is [tone, text].
  ovFact(label, value, { sub = "", pill = null } = {}) {
    const chip = pill ? `<span class="pill ${pill[0]}">${this.esc(pill[1])}</span>` : "";
    return `<div class="fact"><span>${this.esc(label)}</span><b>${[this.esc(value), chip].filter(Boolean).join(" ")}${sub ? `<small>${this.esc(sub)}</small>` : ""}</b></div>`;
  }

  ovMessage(text) { return `<div class="emptymsg">${this.esc(text)}</div>`; }

  // What the last check found and still is there; the to-do card only names what is new. Without a recorder there is no area.
  sensorArea() {
    this.ensureSensorWatch();
    const w = this.sensorWatch, scan = this.counterScan;
    if (w?.available === false) return null;
    const area = (tone, line, body) => ({ id: "sensors", icon: "mdi:chart-line-variant", name: "ovArSensors", tone, line, body, jump: 'data-jump="repair" data-jump-task="repair_counter"', link: "ovSerrOpen" });
    const go = w?.running, running = go ? this.t(go.total ? "serrProgress" : "counterScanning", { done: this.formatNumber(go.done), total: this.formatNumber(go.total) }) : "";
    if (!scan?.available) return area("mute", "", this.counterError ? this.notice("err", this.counterError) : running ? this.ovMessage(running) : w ? this.ovMessage(this.t(w.enabled ? "ovSerrNever" : "ovSerrNeverManual")) : this.skeleton("exLoading"));
    const items = scan.items, worst = i => Math.max(...i.findings.map(f => this.serrRank(f, i.unit)));
    const top = [...items].sort((a, b) => worst(b) - worst(a)).slice(0, OV_CARD_ROWS - 1); // the order of the page
    const rows = items.length ? [
      this.ovFact(this.t("ovSerrSensors"), this.formatNumber(items.length), { sub: this.tCount("ovSerrYear", this.serrTotal()), pill: w?.new ? ["warn", this.t("ovSerrNew", { n: this.formatNumber(w.new) })] : null }),
      ...top.map(i => this.ovFact(i.name, this.tCount("ovSerrCount", i.findings.length))),
    ] : [this.ovFact(this.t("ovSerrResult"), "", { pill: ["ok", this.t("ovSerrOk")] })];
    const checked = this.ovFact(this.t("ovSerrLast"), this.relTime(new Date(this.counterScanAt).toISOString()), { sub: running || this.t(w?.enabled === false ? "ovSerrManual" : "ovSerrWeekly", { n: this.formatNumber(scan.checked) }) });
    return area(items.length ? "warn" : "ok", items.length ? this.tCount("ovSerrLine", items.length) : this.t("ovSerrOk"), `${this.counterError ? this.notice("err", this.counterError) : ""}<div class="facts">${rows.join("")}${checked}</div>`);
  }

  // The batteries that are low or run out within the days of the shopping list, and what to buy; else the first one after that.
  batteryArea() {
    this.ensureBatteryTrend();
    const b = this.batteryTrend, all = this.batteryTableRows(), n = this.formatNumber(BATTERY_NEED_DAYS);
    if (!all.length) return null;
    const area = (tone, line, body) => ({ id: "batteries", icon: "mdi:battery-alert-variant-outline", name: "batteries", tone, line, body, jump: 'data-jump="batteries"', link: "btTitle" });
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
      const low = soon.filter(r => r.low).length;
      return area("warn", this.t("ovBatLine", { a: this.formatNumber(low), b: this.formatNumber(soon.length - low), n }), `<div class="facts">${soon.slice(0, OV_CARD_ROWS).map(r => row(r)).join("")}${rest > 0 ? this.ovFact(this.t("ovBatMore", { n: this.formatNumber(rest) }), "") : ""}${buy || missing ? this.ovFact(this.t("ovBatBuy"), buy || missing, { sub: buy ? missing : "" }) : ""}</div>`);
    }
    if (this.batteryTrendError) return area("mute", "", this.notice("err", this.batteryTrendError));
    if (!b) return area("mute", "", this.skeleton("btLoading"));
    if (b.busy || !b.available) return area("mute", "", this.ovMessage(this.t(b.busy ? "relBusy" : "btNoRecorder")));
    if (!all.some(r => r.fc)) return area("mute", "", this.ovMessage(this.t("ovBatFew")));
    return area("ok", this.t("ovBatOk", { n }), `<div class="facts">${this.ovFact(this.t("ovBatNext", { n }), "", { pill: ["ok", this.t("ovBatNone")] })}${later ? this.ovFact(this.t("ovBatThen"), this.batteryName(later.item).title, { sub: when(later) }) : ""}</div>`);
  }

  // What is down, by name: the worst first, each a way to its page.
  deviceArea(open) {
    const f = this.topicFigures("down", open), jump = 'data-jump="findingsNav" data-filter="topic:down"';
    const rows = this.findingEntries().filter(e => (e.cause ? e.cause.object_type !== "automation" && !e.cause.virtual : this.findingTopic(e.finding) === "down")).slice(0, OV_CARD_ROWS);
    const body = f.objects ? rows.map(e => this.ovEntry(e, true)).join("") : this.ovMessage(this.t("ovDevOk"));
    return { id: "devices", icon: "mdi:puzzle-outline", name: "ovArDevices", tone: this.ovTopicTone([f]), line: f.objects ? this.t("ovDevDown", { n: this.formatNumber(f.objects) }) : this.t("ovDevOk"), body, jump, link: "findings" };
  }

  automationArea(open) {
    const topics = ["failing_automations", "broken_references"].map(name => [name, this.topicFigures(name, open)]), [bad, refs] = topics.map(([, f]) => f);
    const body = topics.map(([name, f]) => this.ovLink(this.t(`topic_${name}`), f.objects, `data-jump="findingsNav" data-filter="topic:${name}"`, f.mine.length ? this.topicSub(f, name) : "")).join("");
    const any = bad.objects || refs.objects;
    return { id: "automations", icon: "mdi:robot-outline", name: "ovArAutomations", tone: this.ovTopicTone([bad, refs]), line: any ? this.t("ovAutBad", { a: this.formatNumber(bad.objects), b: this.formatNumber(refs.objects) }) : this.t("ovAutOk"), body: `<div class="facts">${body}</div>`, jump: 'data-jump="reliability"', link: "reliability" };
  }

  // The newest backup, the last automatic run and the overall result. The rest is in Maintenance.
  backupArea() {
    const b = this.backup;
    if (!b?.available) return null;
    const checks = b.checks || [], by = id => checks.find(c => c.id === id), newest = by("newest"), run = by("last_run"), external = by("external");
    const problems = checks.filter(c => c.level === "problem").length, notes = checks.filter(c => c.level === "note").length;
    const tone = level => ({ ok: "ok", note: "warn", problem: "red" })[level] || "mute", pill = level => (level ? [tone(level), this.t(`bhLevel_${level}`)] : null);
    const age = newest?.values?.age_hours, none = age === null || age === undefined;
    const ago = none ? this.t("safeNoBackup") : this.t("backupAgo", { age: this.bhAge(age, true) });
    const rows = [
      this.ovFact(this.t("bh_newest"), external ? this.t("bhExternalShort") : ago, { pill: external ? null : pill(newest?.level) }),
      run ? this.ovFact(this.t("bh_last_run"), run.values?.completed ? this.formatDate(run.values.completed) : this.t("bhNever"), { pill: pill(run.level) }) : "",
      this.ovFact(this.t("bhResult"), problems ? this.t(problems === 1 ? "mtProblems_1" : "mtProblems_n", { n: problems }) : notes ? this.t(notes === 1 ? "mtNotes_1" : "mtNotes_n", { n: notes }) : this.t("bhLevel_ok")),
    ].join("");
    return { id: "backup", icon: "mdi:backup-restore", name: "backupTitle", tone: problems ? "red" : notes ? "warn" : "ok", line: external ? this.t("bhExternalShort") : none ? ago : this.t("ovBackupLast", { ago }), body: `<div class="facts">${rows}</div>`, jump: 'data-jump="maintenance" data-jump-tab="backup"', link: "backupOpen" };
  }

  // What could go or be tidied up; none of it is urgent. Counts exclude hidden findings.
  orderArea(open) {
    this.ensurePolicies();
    const unneeded = this.topicFigures("unneeded", open), visible = this.data.findings.filter(f => !f.ignored);
    const rules = (this.policies?.rules || []).filter(rule => rule.enabled), loose = this.unreferencedRows().length;
    const rows = [
      ["topic_unneeded", unneeded.objects, 'data-jump="findingsNav" data-filter="topic:unneeded"', unneeded.mine.length ? this.topicSub(unneeded, "unneeded") : ""],
      ["possible_duplicate", visible.filter(f => f.classification === "possible_duplicate").length, 'data-jump="findingsNav" data-filter="possible_duplicate"'],
      ["unused", visible.filter(f => f.classification === "unused").length, 'data-jump="findingsNav" data-filter="unused"'],
      ["unreferenced", loose, 'data-jump="cleanup" data-jump-tab="unused" data-jump-clear="unreferenced"'],
      ["quarantine", (this.data.quarantine || []).length, 'data-jump="cleanup" data-jump-tab="quarantine" data-jump-clear="cleanup"'],
      ...(this.policies?.available ? [["polOverviewViolations", rules.reduce((n, rule) => n + (rule.count || 0), 0), 'data-jump="policies"', this.t(rules.length === 1 ? "polOverviewRuleOne" : "polOverviewRules", { n: this.formatNumber(rules.length) })]] : []),
    ];
    const any = rows.some(([, n]) => n);
    return { id: "order", icon: "mdi:broom", name: "ovArOrder", tone: any ? "mute" : "ok", word: any ? "level_whenever" : "", line: any ? this.t("ovOrderLine", { a: this.formatNumber(unneeded.objects), b: this.formatNumber(loose) }) : this.t("ovOrderOk"), body: `<div class="facts">${rows.map(([label, n, jump, sub]) => this.ovLink(this.t(label), n, jump, sub)).join("")}</div>`, jump: 'data-jump="cleanup"', link: "cleanup" };
  }

  // A line with a number that opens what it counts; with nothing to show it leads nowhere.
  ovLink(label, n, jump, sub = "") {
    const inner = `<span>${this.esc(label)}${sub ? `<small>${this.esc(sub)}</small>` : ""}</span><b>${this.formatNumber(n)}${n ? '<ha-icon icon="mdi:chevron-right"></ha-icon>' : ""}</b>`;
    return n ? `<button type="button" class="fact factlink" ${jump}>${inner}</button>` : `<div class="fact zero">${inner}</div>`;
  }

  ovTopicTone(figures) {
    const rank = Math.max(0, ...figures.flatMap(f => f.mine).map(f => this.levelRank(f)));
    return rank >= URGENCY_RANK.now ? "red" : rank >= URGENCY_RANK.soon ? "warn" : figures.some(f => f.objects) ? "mute" : "ok";
  }

  // Every area is a row, a quiet one too: "fine" must not look like "not checked".
  areasCard(simple, notes = "") {
    const open = this.openFindings(), areas = (simple ? [this.backupArea()] : [this.deviceArea(open), this.automationArea(open), this.backupArea(), this.batteryArea(), this.sensorArea(), this.orderArea(open)]).filter(Boolean);
    const row = a => {
      const fold = `ov_${a.id}`, on = this.foldOpen(fold, false), waits = a.id === "devices" || a.id === "automations";
      const word = this.t(a.word || { red: "bhLevel_problem", warn: "ovLook", ok: "bhLevel_ok" }[a.tone] || (waits ? "level_whenever" : "ovUnknown"));
      return `<div class="ovarea${on ? " on" : ""}"><button type="button" class="ovahead" data-fold="${fold}" aria-expanded="${on}"><span class="tile ${a.tone === "ok" ? "mute" : a.tone}"><ha-icon icon="${a.icon}"></ha-icon></span><span class="row-text"><strong>${this.t(a.name)}</strong>${a.line ? `<small>${this.esc(a.line)}</small>` : ""}</span><span class="ovstate ${a.tone}"><i></i>${word}</span><ha-icon icon="mdi:chevron-${on ? "up" : "down"}"></ha-icon></button>${on ? `<div class="ovabody">${a.body}<div class="ovafoot"><button type="button" class="link" ${a.jump}>${this.t(a.link)} <ha-icon icon="mdi:chevron-right"></ha-icon></button></div></div>` : ""}</div>`;
    };
    if (!areas.length && !notes) return "";
    return `<section class="panel ovareas"><div class="panelhead"><div><h2>${this.t("ovAreas")}</h2><p>${this.t("ovAreasSub")}</p></div></div><div class="ovagrid">${areas.map(row).join("")}</div>${simple ? "" : this.inventoryBar()}${notes}</section>`;
  }

  // Three groups instead of seven raw statuses: what is fine, what to look at, what is broken; marked objects are a fourth.
  inventoryBar() {
    const m = this.data.meta, raw = m.status_counts || {}, marked = m.marked_status_counts || {};
    const groups = [["invOk", "ok", ["active"]], ["invCheck", "warn", ["unknown", "disabled", "empty"]], ["invProblem", "red", ["unavailable", "orphaned", "problem"]]]
      .map(([label, tone, statuses]) => ({ label, tone, detail: statuses.filter(s => raw[s] - (marked[s] || 0) > 0).map(s => `${this.formatNumber(raw[s] - (marked[s] || 0))} ${this.t(s)}`).join(" · "), n: statuses.reduce((sum, s) => sum + (raw[s] || 0) - (marked[s] || 0), 0) }));
    groups.push({ label: "invMarked", tone: "mute", detail: "", n: Object.values(marked).reduce((sum, n) => sum + n, 0) });
    const shown = groups.filter(g => g.n > 0);
    if (!shown.length) return "";
    return `<div class="ovinv"><span>${this.t("ovInventory")}</span><div class="bar" aria-hidden="true">${shown.map(g => `<i class="${g.tone}" style="flex:${g.n}"></i>`).join("")}</div><span>${shown.map(g => `<span title="${this.esc(g.detail)}"><i class="dot ${g.tone}"></i>${this.formatNumber(g.n)} ${this.t(g.label)}</span>`).join("")}</span></div>`;
  }

  // What has a date ahead: a paused integration, reminders, the weekly check, a battery, the quarantine, a running watch.
  ovNextItems() {
    const now = Date.now(), items = [], add = (at, icon, text, sub, jump) => { if (Number.isFinite(at)) items.push({ at, icon, text, sub, jump }); };
    this.ensureAutoPause(); this.ensureSensorWatch(); this.ensureBatteryTrend();
    for (const p of (this.autoPause?.paused || []).filter(p => !p.exhausted && p.next)) add(Math.max(Date.parse(p.next), now), "mdi:pause-circle-outline", this.apLabel(p), this.t("ovNextRetry"), 'data-jump="autopause"');
    for (const r of (this.data.reminders || []).filter(r => r.days_left > 0)) add(Date.parse(`${r.due}T12:00:00`), "mdi:wrench-clock", r.name, this.t("ovNextReminder"), 'data-jump="reminders"');
    const w = this.sensorWatch, checked = Date.parse(w?.last?.at);
    if (w?.available && w.enabled) add(Math.max(checked + 7 * 864e5, now), "mdi:chart-line-variant", this.t("ovNextSensors"), this.t("ovNextAuto"), 'data-jump="repair" data-jump-task="repair_counter"');
    const battery = this.batteryTableRows().filter(r => !r.low && r.days > 0).sort((a, b) => a.days - b.days)[0];
    if (battery) add(now + battery.days * 864e5, "mdi:battery-alert-variant-outline", this.t("ovNextBattery", { name: this.batteryName(battery.item).title }), battery.type ? this.batteryTypeLabel(battery.type) : "", 'data-jump="batteries"');
    const limit = this.data.meta.quarantine_days ?? 14, ends = (this.data.quarantine || []).map(q => Date.parse(q.since) + limit * 864e5).filter(t => t > now).sort((a, b) => a - b);
    if (ends.length) add(ends[0], "mdi:archive-clock-outline", this.tCount("ovNextQuarantine", ends.filter(t => t - ends[0] < 864e5).length), this.t("ovNextQuarantineSub"), 'data-jump="cleanup" data-jump-tab="quarantine" data-jump-clear="cleanup"');
    const watch = this.data.meta.watch;
    if (watch && Date.parse(watch.until) > now) add(Date.parse(watch.until), "mdi:eye-check-outline", this.t("ovNextWatch"), this.watchWhat(watch), 'data-jump="journal"');
    return items.sort((a, b) => a.at - b.at);
  }

  // "in 3 hours", "tomorrow", "in 12 days"; whole days count by the calendar.
  ovWhen(at) {
    const ms = at - Date.now(), day = t => new Date(t).setHours(0, 0, 0, 0), days = Math.round((day(at) - day(Date.now())) / 864e5);
    const rtf = this.formatter("ovwhen", lang => new Intl.RelativeTimeFormat(lang, { numeric: "auto" }));
    if (ms < 90000) return this.t("ovNow");
    if (days > 0) return rtf.format(days, "day");
    return ms < 3300000 ? rtf.format(Math.round(ms / 60000), "minute") : rtf.format(Math.round(ms / 3600000), "hour");
  }

  nextCard(items) {
    const row = i => `<li><button type="button" ${i.jump}><span class="ovwhen"><b>${this.esc(this.ovWhen(i.at))}</b><small>${this.esc(this.shortDate(i.at))}</small></span><span class="ovdot"><ha-icon icon="${i.icon}"></ha-icon></span><span class="row-text"><strong>${this.esc(i.text)}</strong>${i.sub ? `<small>${this.esc(i.sub)}</small>` : ""}</span></button></li>`;
    return `<section class="panel ovnext"><div class="panelhead"><h2>${this.t("ovNext")}</h2></div>${items.length ? `<ol>${items.slice(0, OV_NEXT_ROWS).map(row).join("")}</ol>` : this.ovMessage(this.t("ovNextNone"))}</section>`;
  }
}
