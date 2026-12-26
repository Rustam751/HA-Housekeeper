// OverviewCardsMixin: the last row of the overview (complete view): the starts of Home Assistant, the sensor errors and the
// batteries that run out next. They only show what other pages already know; they are no to-do and do not count for the ring.
Object.assign(TEXT.de, {
  ovStartsHint: "Dauer der letzten Starts", ovStartsAll: "Alle Starts", ovStartsMonth: "Starts in {n} Tagen", ovStartsCrash: "{n} nach Absturz",
  ovSerrTitle: "Sensorfehler", ovSerrHint: "Falsche Werte in der Statistik", ovSerrOpen: "Bereinigen", ovSerrSensors: "Betroffene Sensoren",
  ovSerrYear: "{n} Fehler im letzten Jahr", ovSerrCount: "{n} Fehler", ovSerrNew: "{n} neu", ovSerrResult: "Ergebnis", ovSerrOk: "keine Fehler gefunden",
  ovSerrLast: "Zuletzt geprüft", ovSerrWeekly: "{n} Sensoren, wöchentlich", ovSerrManual: "{n} Sensoren, nur von Hand",
  ovSerrNever: "Noch nicht geprüft. Die Prüfung läuft einmal pro Woche von selbst.", ovSerrNeverManual: "Noch nicht geprüft. Die wöchentliche Prüfung ist ausgeschaltet.",
  ovBatHint: "Bald leer, nächste {n} Tage", ovBatLow: "schwach", ovBatIn: "in etwa {n} Tagen", ovBatIn1: "in etwa einem Tag", ovBatMore: "{n} weitere", ovBatBuy: "Einkaufen",
  ovBatNext: "Nächste {n} Tage", ovBatNone: "kein Wechsel nötig", ovBatThen: "Danach zuerst", ovBatFew: "Für eine Prognose fehlen noch Messwerte.",
});
Object.assign(TEXT.en, {
  ovStartsHint: "How long the last starts took", ovStartsAll: "All starts", ovStartsMonth: "Starts in {n} days", ovStartsCrash: "{n} after a crash",
  ovSerrTitle: "Sensor errors", ovSerrHint: "Wrong values in the statistics", ovSerrOpen: "Repair", ovSerrSensors: "Affected sensors",
  ovSerrYear: "{n} errors in the last year", ovSerrYear1: "1 error in the last year", ovSerrCount: "{n} errors", ovSerrCount1: "1 error", ovSerrNew: "{n} new", ovSerrResult: "Result", ovSerrOk: "no errors found",
  ovSerrLast: "Last checked", ovSerrWeekly: "{n} sensors, weekly", ovSerrManual: "{n} sensors, only by hand",
  ovSerrNever: "Not checked yet. The check runs once a week by itself.", ovSerrNeverManual: "Not checked yet. The weekly check is switched off.",
  ovBatHint: "Empty soon, next {n} days", ovBatLow: "low", ovBatIn: "in about {n} days", ovBatIn1: "in about a day", ovBatMore: "{n} more", ovBatBuy: "To buy",
  ovBatNext: "Next {n} days", ovBatNone: "no change needed", ovBatThen: "First after that", ovBatFew: "There are not enough readings for a forecast yet.",
});
Object.assign(TEXT.de, { ovSerrYear1: "1 Fehler im letzten Jahr", ovSerrCount1: "1 Fehler" });

const OV_CARD_DAYS = 30, OV_CARD_ROWS = 3;

class OverviewCardsMixin {
  ovCard(title, hint, jump, link, body) {
    return `<div class="panel"><div class="panelhead"><div><h2>${title}</h2><p>${this.esc(hint)}</p></div><button class="link" ${jump}>${link} <ha-icon icon="mdi:chevron-right"></ha-icon></button></div>${body}</div>`;
  }

  // One line of a card; every text is escaped here, `pill` is [tone, text].
  ovFact(label, value, { sub = "", pill = null } = {}) {
    const chip = pill ? `<span class="pill ${pill[0]}">${this.esc(pill[1])}</span>` : "";
    return `<div class="fact"><span>${this.esc(label)}</span><b>${[this.esc(value), chip].filter(Boolean).join(" ")}${sub ? `<small>${this.esc(sub)}</small>` : ""}</b></div>`;
  }

  ovMessage(text) { return `<div class="emptymsg">${this.esc(text)}</div>`; }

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
