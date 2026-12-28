// BatteriesNewMixin: the batteries in the shared frame (33-worklist.js): which one is due, what to buy and when the next ones
// follow. The former page is in 21-unused.js and 73-battery-table.js; rows, forecast and forms come from there.
const BATTERY_WEEKS = 14, BATTERY_LEVEL_ORDER = { now: 0, soon: 1, good: 2 };

class BatteriesNewMixin {
  batteriesViewNew() {
    this.ensureBatteryTrend();
    const b = this.batteryTrend, failed = this.batteryTrendError, ready = Boolean(failed || (b && !b.busy)), n = v => this.formatNumber(v);
    const all = ready ? this.batPoints() : [], due = all.filter(item => item.level !== "good"), now = due.filter(item => item.level === "now").length, proposed = this.batteryKindItems().proposed.length;
    const sel = (this.batSel ||= new Set());
    if (ready) for (const id of [...sel]) if (!all.some(item => item.id === id)) sel.delete(id);
    const tabs = [{ id: "list", label: this.t("batteries"), count: due.length, tone: now ? "red" : due.length ? "warn" : "" }, { id: "kinds", label: this.t("btnTabKinds"), count: proposed, tone: proposed ? "warn" : "" }], tab = this.viewTabOf("batteries", tabs, "list");
    const page = { id: "batteries", tabs, tab, at: this.loadedAt("batteries"), loading: this.batteryTrendLoading, refresh: "data-bt-refresh" };
    if (tab === "kinds") return this.worklist({ ...page, items: [], body: `<div class="stack">${this.batteryKindCard() || `<p class="factnote">${this.t("btnNoKinds")}</p>`}${this.batteryCustomTypes()}</div>` });
    if (!ready) return this.worklist({ ...page, items: [], state: b?.busy ? `<p class="factnote">${this.t("relBusy")}</p>` : this.skeleton("btLoading") });
    const items = this.selOnlyOn("batteries", sel.size) ? all.filter(item => sel.has(item.id)) : all, limit = this.data.meta.low_battery_percent ?? 20, known = !failed && b.available, typed = Boolean(b?.types); // without an answer nobody knows the types
    const areas = [...new Set(all.map(item => item.area).filter(Boolean))].sort((x, y) => x.localeCompare(y)), cells = [...new Set(all.map(item => item.cell))].sort((x, y) => this.batCellName(x).localeCompare(this.batCellName(y)));
    const stateOf = item => (item.row.unavailable ? "down" : item.row.low ? "low" : "ok");
    const message = this.btMessage && !b?.replaced?.length ? this.btMessage : this.bkMessage;
    return this.worklist({
      ...page, items, empty: this.t("noBatteries"), title: this.t("btnTitle"), hint: this.t(known ? "btnHint" : "btnHintLevel"),
      sub: this.t("btnSub", { n: n(all.length), now: n(now), soon: n(due.length - now) }),
      levels: { now: this.t("btnNow", { n: n(limit) }), soon: this.t("btnSoon", { n: n(BATTERY_NEED_DAYS) }), good: this.t("btnGood", { n: n(BATTERY_NEED_DAYS) }) },
      sorts: [
        { key: "level", label: "btColLevel", dir: "asc", get: item => item.percent ?? null },
        { key: "slope", label: "btColSlope", dir: "asc", get: item => item.row.fc?.slope ?? null },
        { key: "area", label: "btColArea", dir: "asc", get: item => item.area || "~" },
      ],
      filters: [{ name: "state", label: "btnState", all: this.t("btnAllStates"), options: ["low", "down", "ok"].filter(k => all.some(item => stateOf(item) === k)).map(k => [k, this.t(`btnState_${k}`)]) }, { name: "area", label: "btColArea", all: this.t("allAreas"), options: areas.map(a => [a, a]) }, typed && { name: "cell", label: "btColType", all: this.t("btAllTypes"), options: cells.map(c => [c, this.batCellName(c)]) }].filter(Boolean),
      filterFns: { state: (item, v) => stateOf(item) === v, area: (item, v) => item.area === v, cell: (item, v) => item.cell === v },
      exporter: { name: "batteries", header: [this.t("btColName"), "ID", this.t("btColArea"), this.t("btColType"), this.t("btColLevel"), this.t("btnDaysLeft")], rows: list => list.map(item => [item.name, item.id, item.area, item.row.type ? this.batteryTypeLabel(item.row.type) : "", item.value, item.row.days ?? ""]) },
      picking: sel.size > 0, bulk: typed ? shown => this.batSelBar(shown) : undefined,
      top: known && b.replaced?.length ? this.batterySuggestions() : "",
      note: message ? this.notice(message === this._btDone ? "info" : "err", message) : "",
      side: `${typed ? this.batNeedCard(due) : ""}${known ? this.batWhenCard(all) : `<div class="panel">${failed ? this.notice("err", failed) : `<p class="factnote">${this.t("btNoRecorder")}</p>`}</div>`}`,
      foot: `${known && b.unknown ? `<p class="factnote">${this.t("btTableNote", { unknown: n(b.unknown) })}</p>` : ""}${this.voltNote()}`,
    });
  }

  // The cell a type is made of and how many: "2× AA" is AA twice. A pack is charged, a missing type is "none".
  batCell(type) {
    if (!type) return ["none", 1];
    if (isRecharge(type)) return ["charge", 1];
    const match = /^(\d+)\s*[×x]\s*(.+)$/i.exec(type);
    return match ? [match[2].trim(), Number(match[1])] : [type, 1];
  }
  batCellName(cell) { return cell === "none" ? this.t("btTypeNone") : cell === "charge" ? this.t("btnCharge") : cell; }

  // The points, the most urgent first: low by its level, then silent, then by the days that are left.
  batPoints() {
    const order = row => (row.low ? (row.level === null || row.volt ? 0 : row.level / 1000) : row.unavailable ? 0.5 : row.days ?? 1e5);
    return this.batteryTableRows().map(row => this.batPoint(row, order(row)))
      .sort((a, b) => BATTERY_LEVEL_ORDER[a.level] - BATTERY_LEVEL_ORDER[b.level] || a.order - b.order || a.name.localeCompare(b.name));
  }

  batPoint(row, order) {
    const { item, volt, fc, unavailable } = row, id = item.object_id, eid = this.esc(id), name = this.batteryName(item).title, area = this.areaName(item) || "", [cell, count] = this.batCell(row.type), charge = cell === "charge";
    const level = row.low || unavailable ? "now" : row.days !== null && row.days <= BATTERY_NEED_DAYS ? "soon" : "good";
    const percent = volt ? volt.percent ?? null : row.level ?? null;
    const value = unavailable ? "–" : percent !== null ? this.sysPercent(Math.round(percent)) : volt ? this.voltNum(row.level) : this.t(row.low ? "btnWeak" : "btLevelOk");
    const unit = unavailable ? this.t("batteryUnavailableShort") : row.low ? this.t(charge ? "btLeftChargeNow" : "btnChange") : row.days !== null ? this.tCount("btnLeft", row.days) : fc?.state === "far" ? this.t("btLeftFar", { n: BATTERY_FAR_DAYS }) : fc?.state === "stable" ? this.t("btSlopeStable") : "";
    const can = Boolean(this.batteryTrend?.types), type = row.type ? this.batteryTypeLabel(row.type) : can ? this.t("btTypeNone") : "";
    return {
      id, level, order, name, area, cell, count, row, percent, value, unit, object: this.objectKey(item),
      icon: unavailable ? "mdi:battery-off-outline" : charge ? "mdi:battery-charging" : level === "good" ? "mdi:battery-outline" : "mdi:battery-alert-variant-outline",
      line: this.esc([area, type].filter(Boolean).join(" · ")), search: [name, item.name, id, area, row.type].join(" "),
      viz: unavailable || percent === null ? "&nbsp;" : () => this.wlBar(percent, { now: "red", soon: "warn" }[level] || ""),
      box: can ? `<input type="checkbox" class="selbox" data-bat-sel="${eid}" ${this.batSel?.has(id) ? "checked" : ""} aria-label="${this.esc(name)}">` : "",
      menu: () => this.rowMenuHtml([can ? ["mdi:battery-heart-variant", "btnSetType", `data-bt-type="${eid}"`] : null, can && volt && this.batteryTrend.available ? ["mdi:flash-outline", "bvChange", `data-bv-open="${eid}"`] : null, ["mdi:battery-off-outline", "bkSet", `data-bk-open="${eid}"`]].filter(Boolean)),
      detail: () => this.batDetail(row, { level, charge, type, area, can }),
    };
  }

  batDetail(row, { level, charge, type, area, can }) {
    const { item, volt, fc, unavailable } = row, id = item.object_id, device = this.batteryName(item).device, limit = this.data.meta.low_battery_percent ?? 20;
    const bound = volt && volt.percent === undefined ? this.voltNum(volt.limit) : this.sysPercent(limit), date = row.low || row.days === null ? "" : this.formatDay(new Date(Date.now() + row.days * 864e5).toISOString());
    const now = volt ? this.voltNum(row.level) : row.level === null ? "" : this.sysPercent(Math.round(row.level));
    const below = volt && volt.percent === undefined ? row.level <= volt.limit : (volt ? volt.percent : row.level) <= limit; // else the device itself reports it
    const silent = unavailable && this.openFindings().find(f => (f.object_id === id || f.object_id === item.device_id) && ["entity.state_unavailable", "device.down"].includes(f.rule_id) && f.first_detected_at);
    const days = silent ? this.daysSince(silent.first_detected_at) : 0;
    const form = this.btEdit === id ? this.batteryTypeControls(id) : volt && this.bvEdit === id ? this.batteryClassControls(row) : this.bkEdit === id ? this.batteryKindForm(item) : "";
    const need = level === "good" || !row.type ? "" : `<div class="wlaside"><b>${this.esc(charge ? this.t("btnCharge") : this.t("btnNeed", { type }))}</b><small>${this.t(charge ? "btnAfterCharge" : "btnAfterChange")}</small></div>`;
    const kind = volt ? `${this.t(`bvType_${volt.type}`).split(" (")[0]}${volt.manual ? ` (${this.t("bvManual")})` : ""}` : "";
    return {
      figure: unavailable ? this.t("batteryUnavailableShort") : now || this.t(row.low ? "btnWeak" : "btLevelOk"),
      what: unavailable ? (days ? this.tCount("btnGoneSince", days) : this.t("btnGone")) : row.low ? (now && below ? this.t("btnLow", { now, limit: bound }) : this.t("btnLowFlag")) : date ? this.t("btnUntil", { date, limit: bound }) : fc?.state === "far" ? this.t("btnFar", { n: BATTERY_FAR_DAYS }) : fc?.state === "stable" ? this.t("btnStable") : this.t("btnUnknown"),
      means: unavailable ? this.t("btnGoneMeans") : row.low ? this.t(charge ? "btnLowCharge" : "btnLowMeans") : level === "soon" ? this.t(charge ? "btnSoonCharge" : "btnSoonMeans") : "",
      actionHtml: form ? `<div class="wlform">${form}</div>` : !row.type && can ? `<div class="fxdo"><button type="button" class="btn primary" data-bt-type="${this.esc(id)}">${this.t("btnSetType")}</button><p>${this.t("btnSetTypeHint")}</p></div>` : need,
      chart: `<div data-bat-chart>${this.batChart(id)}</div>`,
      facts: [[this.t("btColType"), this.esc(type), !row.type], [this.t("btnVoltKind"), this.esc(kind)], [this.t("btnDate"), this.esc(date)], [this.t("btColSlope"), fc && fc.state !== "stable" && fc.slope ? this.batterySlopeCell(row) : ""], [this.t("btColArea"), this.esc(area)], [this.t("btColName"), this.esc([device?.manufacturer, device?.model].filter(Boolean).join(" "))], ["ID", this.esc(id)]],
    };
  }

  // What the due ones need: how many of which cell, the most first. A click shows all batteries of that kind.
  batNeedCard(due) {
    const sums = new Map();
    for (const item of due) sums.set(item.cell, (sums.get(item.cell) || 0) + item.count);
    if (!sums.size) return this.wlCard(this.t("btnNeedTitle"), "", `<div class="emptymsg"><ha-icon icon="mdi:battery-check-outline"></ha-icon>${this.t("needNone")}</div>`);
    const last = ["none", "charge"], list = [...sums].sort((x, y) => last.indexOf(y[0]) - last.indexOf(x[0]) || y[1] - x[1] || x[0].localeCompare(y[0])).sort((x, y) => Number(last.includes(x[0])) - Number(last.includes(y[0])));
    const most = Math.max(...sums.values());
    this._wlId = "wl_batteries_list"; // the bars show the filter of this list, which is drawn after them
    return this.wlCard(this.t("btnNeedTitle"), this.t("btnNeedSub", { n: this.formatNumber(BATTERY_NEED_DAYS) }), list.map(([cell, n]) => this.wlBy(this.batCellName(cell), last.includes(cell) ? this.formatNumber(n) : `${this.formatNumber(n)}×`, (100 * n) / most, cell === "none" ? "warn" : "", `cell|${cell}`)).join(""));
  }

  // How many are due now and in each fortnight of the forecast.
  batWhenCard(items) {
    const n = v => this.formatNumber(v), slots = Array.from({ length: Math.ceil(BATTERY_FAR_DAYS / BATTERY_WEEKS) }, (_, i) => ({ to: Math.min((i + 1) * BATTERY_WEEKS, BATTERY_FAR_DAYS), count: 0 }));
    let now = 0, rest = 0;
    for (const { level, row } of items) {
      if (level === "now") now++;
      else if (row.days === null || row.days > BATTERY_FAR_DAYS) rest++;
      else slots[Math.max(0, Math.ceil(row.days / BATTERY_WEEKS) - 1)].count++;
    }
    const cols = [{ label: this.t("btnColNow"), name: this.t("btnColNow"), count: now, tone: "red" }, ...slots.map((s, i) => ({ label: n(s.to), name: this.t("btnColTo", { from: n(i * BATTERY_WEEKS + 1), to: n(s.to) }), count: s.count, tone: s.to <= BATTERY_NEED_DAYS ? "hot" : "" }))];
    const most = Math.max(1, ...cols.map(c => c.count)), say = cols.map(c => `${c.name}: ${n(c.count)}`);
    return this.wlCard(this.t("btnWhen"), this.t("btnWhenSub"), `<div class="ovcbody"><div class="wlgrow" role="img" aria-label="${this.esc(say.join("; "))}">${cols.map((c, i) => `<span title="${this.esc(say[i])}">${c.count ? `<em>${n(c.count)}</em><i class="${c.tone}" style="height:${((78 * c.count) / most).toFixed(1)}%"></i>` : ""}</span>`).join("")}</div><div class="wlgrowx" aria-hidden="true">${cols.map(c => `<span>${this.esc(c.label)}</span>`).join("")}</div>${rest ? `<p class="wlkeys">${this.esc(this.tCount("btnRest", rest))}</p>` : ""}</div>`);
  }

  // The bar under the list while batteries are picked: one type for all of them.
  batSelBar(shown) {
    const n = this.batSel?.size || 0;
    return `<div class="toolbar${n ? "" : " nosel"}">${this.selTools("batteries", n, "data-bat-clear", this.wlPickAll(shown, item => this.batSel.has(item.id), item => this.batSel.add(item.id)))}<span class="toolgap"></span><button type="button" class="btn" data-bat-bulk ${n ? "" : "disabled"}><ha-icon icon="mdi:battery-heart-variant"></ha-icon>${this.t("btTypeSetN", { n: this.formatNumber(n) })}</button></div>${n && this.batBulk ? this.batteryBulkForm(this.batBulk, n) : ""}`;
  }

  // The chart of the open battery, asked for once per scan and only after a moment, like that of a finding (15-findings-side.js).
  batChart(id) {
    if (!this.batteryTrend?.available) return "";
    if (this._batSeriesFor !== this.data) { this._batSeriesFor = this.data; this.batSeries = new Map(); }
    this._batWant = id;
    const known = this.batSeries.get(id);
    if (known) return this.fxChartHtml(known);
    globalThis.clearTimeout?.(this._batTimer);
    this._batTimer = globalThis.setTimeout?.(() => this.batLoadChart(id), FX_CHART_WAIT);
    return "";
  }

  async batLoadChart(id) {
    const series = this.batSeries;
    if (this._batWant !== id || this.view !== "batteries" || !this._hass?.callWS || series.has(id) || this._batAsked === id) return;
    this._batAsked = id;
    let chart = null;
    try { chart = await this._hass.callWS({ type: "ha_housekeeper/battery_series", entity_id: id }); } catch (_) { /* no chart */ }
    if (this._batAsked === id) this._batAsked = "";
    if (chart?.busy) return; // asked again when the point is drawn the next time
    series.set(id, chart || { kind: "none" });
    const slot = this.batSeries === series && this._batWant === id && this.view === "batteries" && this.wlOn() ? this.shadowRoot?.querySelector?.("[data-bat-chart]") : null;
    if (slot) slot.innerHTML = this.fxChartHtml(series.get(id));
  }

  // One of the forms of a battery; in the new form it stands with the open point, one at a time.
  batForm(field, id) {
    this.btEdit = this.bvEdit = this.bkEdit = "";
    this[field] = id;
    if (this.view === "batteries" && this.wlOn()) this.wlOpen = id;
    this.render();
  }
}

Object.assign(TEXT.de, {
  btnState: "Zustand", btnAllStates: "Alle Zustände", btnState_low: "Schwach", btnState_down: "Nicht erreichbar", btnState_ok: "In Ordnung",
  btnTabKinds: "Typen und Zuordnung", btnNoKinds: "Alle Batteriesensoren sind Batterien, die du wechselst oder lädst.", btnTitle: "Welche Batterie ist dran?", btnHint: "Stand und wie lange sie noch hält", btnHintLevel: "Nur der Stand, ohne Prognose",
  btnSub: "{n} Batterien, {now} jetzt und {soon} bald dran", btnNow: "Bis {n} % oder nicht erreichbar", btnSoon: "In den nächsten {n} Tagen", btnGood: "Hält länger als {n} Tage oder ohne Schätzung",
  btnDaysLeft: "Tage übrig", btnWeak: "schwach", btnChange: "wechseln", btnCharge: "Aufladen", btnLeft: "noch {n} Tage", btnLeft1: "noch 1 Tag",
  btnSetType: "Batterietyp festlegen", btnSetTypeHint: "Dann steht hier und unter „Was du brauchst“, welche Batterie hineinkommt.", btnNeed: "Du brauchst: {type}", btnAfterCharge: "Nach dem Laden sieht Housekeeper den höheren Stand von selbst.", btnAfterChange: "Nach dem Wechsel sieht Housekeeper den höheren Stand von selbst.",
  btnGone: "Das Gerät meldet sich gerade nicht.", btnGoneSince: "Das Gerät meldet sich seit {n} Tagen nicht.", btnGoneSince1: "Das Gerät meldet sich seit 1 Tag nicht.", btnGoneMeans: "Oft ist dann die Batterie leer. Es kann auch keinen Empfang haben.",
  btnLow: "Die Batterie steht bei {now}. Schwach gilt ab {limit}.", btnLowFlag: "Das Gerät meldet selbst, dass die Batterie schwach ist.", btnLowMeans: "Das Gerät kann jederzeit ausfallen, meist ohne Vorwarnung.", btnLowCharge: "Lade den Akku bald, sonst fällt das Gerät aus.",
  btnUntil: "Bei gleichem Verbrauch erreicht sie am {date} die Grenze von {limit}.", btnFar: "Sie hält voraussichtlich länger als {n} Tage.", btnStable: "Der Stand sinkt kaum. Ein Datum lässt sich daraus nicht berechnen.", btnUnknown: "Es gibt noch zu wenige Werte für eine Schätzung.", btnSoonMeans: "Du hast noch Zeit, Ersatz zu besorgen.", btnSoonCharge: "Du hast noch Zeit, sie zu laden.",
  btnVoltKind: "Spannungsklasse", btnDate: "Voraussichtlich leer", btnNeedTitle: "Was du brauchst", btnNeedSub: "Für jetzt und die nächsten {n} Tage. Antippen filtert.", btnWhen: "Wann ist welche dran?", btnWhenSub: "Anzahl der Batterien, Tage ab heute", btnColNow: "jetzt", btnColTo: "In {from} bis {to} Tagen", btnRest: "{n} Batterien halten länger oder haben keine Schätzung.", btnRest1: "1 Batterie hält länger oder hat keine Schätzung.",
});
Object.assign(TEXT.en, {
  btnState: "State", btnAllStates: "All states", btnState_low: "Low", btnState_down: "Not reachable", btnState_ok: "All right",
  btnTabKinds: "Types and sorting", btnNoKinds: "All battery sensors are batteries you change or charge.", btnTitle: "Which battery is due?", btnHint: "Level and how long it will last", btnHintLevel: "The level only, without a forecast",
  btnSub: "{n} batteries, {now} due now and {soon} soon", btnNow: "Up to {n} % or unavailable", btnSoon: "Within the next {n} days", btnGood: "Lasts longer than {n} days or has no estimate",
  btnDaysLeft: "Days left", btnWeak: "low", btnChange: "change it", btnCharge: "Charge", btnLeft: "{n} days left", btnLeft1: "1 day left",
  btnSetType: "Set battery type", btnSetTypeHint: "Then this page and “What you need” say which battery goes in.", btnNeed: "You need: {type}", btnAfterCharge: "After charging, Housekeeper sees the higher level by itself.", btnAfterChange: "After the change, Housekeeper sees the higher level by itself.",
  btnGone: "The device is not reporting right now.", btnGoneSince: "The device has not reported for {n} days.", btnGoneSince1: "The device has not reported for 1 day.", btnGoneMeans: "Often the battery is empty then. It may also be out of reach.",
  btnLow: "The battery is at {now}. It counts as low from {limit}.", btnLowFlag: "The device itself reports a low battery.", btnLowMeans: "The device can fail at any time, mostly without a warning.", btnLowCharge: "Charge it soon, or the device will fail.",
  btnUntil: "At the same drain it reaches the limit of {limit} on {date}.", btnFar: "It will probably last longer than {n} days.", btnStable: "The level hardly drops. No date can be worked out from that.", btnUnknown: "There are too few values for an estimate yet.", btnSoonMeans: "There is still time to get a new one.", btnSoonCharge: "There is still time to charge it.",
  btnVoltKind: "Voltage class", btnDate: "Probably empty", btnNeedTitle: "What you need", btnNeedSub: "For now and the next {n} days. Tap to filter.", btnWhen: "When is which one due?", btnWhenSub: "Number of batteries, days from today", btnColNow: "now", btnColTo: "In {from} to {to} days", btnRest: "{n} batteries last longer or have no estimate.", btnRest1: "1 battery lasts longer or has no estimate.",
});
