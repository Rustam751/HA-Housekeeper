// EntitySpaceNewMixin: the tab "Storage space" of the recorder in the shared frame (33-worklist.js): who takes the space of the
// history, and what can be left out. The measurement itself and its page in the former form are in 59-entity-space.js.
const SPACE_KINDS = ["drop", "attrs", "rest", "out"], SPACE_TONE = { drop: "warn", attrs: "mute", rest: "mute", out: "ok" };
const SPACE_KEYS = 5;
const SPACE_EXTRA_BYTES = 20 * 1048576; // from here on extra data is worth a look of its own

class EntitySpaceNewMixin {
  // The measured result, or what a running measurement has read so far. Without one the entries are all that is known.
  spaceKnown() {
    const s = this.space, r = s?.result?.entities ? s.result : null, list = r || (s?.interim?.entities?.length ? s.interim : null);
    return { result: r, list, whole: r?.state === "done" }; // only a whole measurement says how the space is made up
  }

  // Every entity once: what was measured, what the ranking of the entries adds, and what a link asked for.
  spacePoints() {
    const { result, list, whole } = this.spaceKnown(), ready = this.costs?.available && !this.costs.busy, costs = new Map((ready ? this.costs.entities : []).map(e => [e.entity_id, e]));
    const measured = new Map((list?.entities || []).map(e => [e.entity_id, e])), drop = c => c.suggest_exclude && !c.excluded;
    const ids = [...measured.keys(), ...[...costs.values()].filter(c => !measured.has(c.entity_id) && (!result || drop(c))).map(c => c.entity_id)];
    if (this.spaceWant && this.spaceWant === this.wlOpen && !ids.includes(this.spaceWant)) ids.push(this.spaceWant); // only while it is open
    // The server works out anew with every reply of the measurement what is used and excluded; the ranking may be older.
    const now = (e, c) => (e?.known === undefined ? {} : { used: e.used, has_statistics: e.has_statistics, known: e.known, excluded: e.excluded, suggest_exclude: Boolean((e.suggest_exclude || c?.suggest_exclude) && e.known && !e.used && !e.has_statistics) });
    const rows = ids.map(id => { const e = measured.get(id), c = costs.get(id); return { ...e, ...c, ...now(e, c), id, bytes: e?.bytes ?? null, rows: c?.states ?? e?.rows ?? null, day: c?.states_24h ?? e?.rows_24h ?? null, states_bytes: e?.states_bytes ?? 0, attrs_bytes: e?.attrs_bytes ?? 0 }; });
    const sized = Boolean(list), max = Math.max(1, ...rows.map(x => (sized ? x.bytes : x.rows) || 0)), sum = whole && result.scaled ? (result.states_table || 0) + (result.attrs_table || 0) : 0;
    const rank = x => SPACE_KINDS.indexOf(x.kind);
    return rows.map(x => this.spacePoint(x, { sized, whole, max, sum })).sort((a, b) => rank(a) - rank(b) || (sized ? (b.bytes ?? -1) - (a.bytes ?? -1) : 0) || (b.rows || 0) - (a.rows || 0) || a.name.localeCompare(b.name, this.lang));
  }

  // The states and the extra data of one entity in one bar; `of` is what the full width stands for.
  spaceSplitBar(x, of) {
    return `<span class="wlsplit" style="width:${Math.max(2, Math.min(100, (100 * x.bytes) / (of || 1))).toFixed(1)}%" title="${this.esc(this.t("spSplit", { states: this.formatBytes(x.states_bytes), attrs: this.formatBytes(x.attrs_bytes) }))}"><i class="p1" style="flex-grow:${x.states_bytes}"></i><i class="p2" style="flex-grow:${x.attrs_bytes}"></i></span>`;
  }

  spacePoint(x, { sized, whole, max, sum }) {
    const n = v => this.formatNumber(v), size = v => this.formatBytes(v), id = x.id, object = this.findObject(`entity:${id}`), entry = object?.config_entry_id ? this.findObject(`config_entry:${object.config_entry_id}`) : null;
    const heavy = whole && x.attrs_bytes > x.states_bytes && x.attrs_bytes >= SPACE_EXTRA_BYTES, kind = x.excluded ? "out" : x.suggest_exclude ? "drop" : heavy ? "attrs" : "rest";
    const known = x.used !== undefined && (x.known !== false || x.used > 0), uses = x.used || 0, use = !known ? "–" : uses ? this.t(uses === 1 ? "spPlace" : "spPlaces", { n: n(uses) }) : x.has_statistics ? this.t("spOnlyStats") : this.t("spNowhere");
    const missing = sized && x.bytes === null, day = x.day === null ? "–" : n(x.day), share = sum && x.bytes !== null ? `${n(Math.round((1000 * x.bytes) / sum) / 10)} %` : "", name = object?.name || x.name || id;
    const cols = this.wlCols([["", () => (missing ? null : whole ? this.spaceSplitBar(x, max) : this.wlBar((100 * ((sized ? x.bytes : x.rows) || 0)) / max))], ["", () => day], ["", () => this.esc(use)]]);
    return {
      id, kind, group: this.t(`spKind_${kind}`), tone: SPACE_TONE[kind], icon: "mdi:eye-outline", name, search: `${name} ${id} ${entry?.name || ""}`, entry: entry ? entry.object_id : "", suggest: kind === "drop", box: this.excludeBox(id),
      line: `${this.esc(missing ? this.t("spNotMeasured") : entry?.name || id)}<span class="wlnarrow"> · ${this.esc(this.t("spADay", { n: day }))}</span>`,
      bytes: x.bytes, rows: x.rows, day: x.day, source: x, use,
      value: missing ? "–" : sized ? size(x.bytes) : n(x.rows ?? 0), unit: sized ? share : this.t("spEntries"), viz: () => cols.viz(x), menu: () => this.recMenu(id, Boolean(x.excluded)), object: object ? `entity:${id}` : "",
      detail: () => this.spaceDetail(x, { kind, whole, missing, sized, share, use, uses, entry, day }),
    };
  }

  spaceDetail(x, { kind, whole, missing, sized, share, use, uses, entry, day }) {
    const n = v => this.formatNumber(v), size = v => this.formatBytes(v), id = this.esc(x.id), split = whole && x.bytes;
    const inside = this.recCardInside() && this.excludeSel.has(x.id), hint = key => `<p>${this.t(key)}</p>`;
    const action = inside ? this.excludeCard([], { only: false, rule: false }) : kind === "drop" ? `<div class="fxdo"><button type="button" class="btn primary" data-rec-exclude="${id}">${this.t("rcExclude")}</button>${hint("rcExcludeHint")}</div>` : kind === "out" ? `<div class="fxdo"><button type="button" class="btn primary" data-rec-trim="${id}">${this.t("trimTitle")}</button>${hint("spTrimHint")}</div>` : "";
    const means = { drop: this.t("rcMeansUnused"), attrs: this.t("spMeansAttrs"), out: this.t("spMeansOut"), rest: uses ? this.t(uses === 1 ? "spMeansUsed1" : "spMeansUsed", { n: n(uses) }) : x.has_statistics ? this.t("spMeansStats") : "" }[kind];
    const avg = x.per_day_avg ?? x.per_day;
    return {
      figure: missing ? this.t("spNotMeasured") : !sized ? this.t("rcEntries", { n: n(x.rows ?? 0) }) : share ? this.t("spFigure", { size: size(x.bytes), share }) : size(x.bytes),
      what: split && x.attrs_bytes > x.states_bytes ? this.t("spWhatAttrs", { attrs: size(x.attrs_bytes), states: size(x.states_bytes) }) : x.rows === null ? this.t("spWhatUnknown") : this.t("spWhat", { n: n(x.rows) }),
      means: [means, kind === "drop" ? this.t("spNoSmaller") : ""], actionHtml: action,
      chart: split ? `<div class="fxq"><h3>${this.t("spMadeOf")}</h3>${this.spaceSplitBar(x, x.bytes)}<p class="wlkeys"><span><i class="p1"></i>${this.t("spStates")} ${this.esc(size(x.states_bytes))}</span><span><i class="p2"></i>${this.t("spAttrs")} ${this.esc(size(x.attrs_bytes))}</span></p></div>` : "",
      facts: [[this.t("spIn24h"), day], [this.t("spIn7d"), x.states_7d === undefined || x.states_7d === null ? "" : n(x.states_7d)], [this.t("spOnAverage"), avg === undefined ? "" : n(Math.round(avg))], [this.t("spStored"), x.rows === null ? "" : n(x.rows)], [this.t("spUsed"), this.esc(use)], [this.t("rcEntry"), entry ? this.esc(entry.name) : ""]],
      extra: this.spaceExtra(x, split),
    };
  }

  // The extra data of the open entity. It is read by itself only where somebody opened the entry and it is worth it.
  spaceExtra(x, split) {
    if (split && !x.attrs_bytes) return "";
    let st = this.spaceAttrs?.[x.id];
    if (!st && split && this.wlOpen === x.id && x.attrs_bytes >= SPACE_EXTRA_BYTES) {
      st = { loading: true }; this.spaceAttrs = { ...this.spaceAttrs, [x.id]: st };
      setTimeout(() => this.loadSpaceAttrs(x.id), 0);
    }
    if (!st) return `<p><button type="button" class="link" data-space-attrs="${this.esc(x.id)}">${this.t("rcLook")}</button></p>`;
    const frame = inner => `<div class="fxq"><h3>${this.t("spTopExtra")}</h3>${inner}</div>`, d = st.data;
    if (st.loading) return frame(`<p>${this.t("spaceAttrsLoading")}</p>`);
    if (!d) return frame(`<p>${this.esc(st.message || "")}</p><p><button type="button" class="link" data-space-attrs="${this.esc(x.id)}">${this.t("spAgain")}</button></p>`);
    if (!d.found || !d.read) return frame(`<p>${this.t("spaceAttrsNone")}</p>`);
    const top = this.spaceAllKeys ? d.keys : d.keys.slice(0, SPACE_KEYS), rest = d.rest?.keys && d.rest.chars && top.length === d.keys.length ? d.rest : null, pct = v => `${this.formatNumber(Math.round(v * 1000) / 10)} %`, scale = split ? x.attrs_bytes : 0;
    const bars = top.map(k => this.wlBy(k.key, `${scale ? this.formatBytes(Math.round(k.share * scale)) : pct(k.share)}${k.driver ? ` · ${this.t("spChanging")}` : ""}`, 100 * k.share, k.driver ? "warn" : "")).join("");
    return frame(`${bars}${this.wlMoreButton("spaceAllKeys", d.keys.length, SPACE_KEYS)}${rest ? `<p class="factnote">${this.t("spaceAttrsRest", { n: this.formatNumber(rest.keys), pct: this.formatNumber(Math.round((1000 * rest.chars) / (d.chars || 1)) / 10) })}</p>` : ""}${d.read < d.total ? `<p class="factnote">${this.esc(this.t("spaceAttrsNewest", { read: this.formatNumber(d.read), total: this.formatNumber(d.total) }))}</p>` : ""}${top.some(k => k.driver) ? `<p class="factnote">${this.t("spChangingHint")}</p>` : ""}`);
  }

  // Over the list: how the measurement stands, and the button that starts it.
  spaceState() {
    const s = this.space, r = s?.result, note = text => `<p class="factnote">${this.esc(text)}</p>`, errors = [this.spaceError, this.costsError].filter(Boolean).map(e => this.notice("err", e)).join("");
    if (s?.running) {
      const p = s.progress || {}, pct = Math.round((p.share || 0) * 100), left = p.left === null || p.left === undefined ? this.t("spaceLeftUnknown") : this.t("spaceLeft", { left: this.spaceLeft(p.left) });
      return `${errors}<div class="wlmeasure"><div class="spacehead"><span>${this.t(p.stopping ? "spaceStopping" : "spaceRunning", { pct: this.formatNumber(pct) })}</span><button type="button" class="btn quiet" data-space-stop ${p.stopping ? "disabled" : ""}>${this.t("spHalt")}</button></div><div class="wzprog" role="progressbar" aria-label="${this.esc(this.t("spMeasure"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><p class="factnote">${left} · ${this.t("spaceLeave")}${r ? "" : ` ${this.t("spInterim")}`}</p></div>`;
    }
    if (!r) return `${errors}${s ? `<div class="wlmeasure"><div class="spacehead"><p class="factnote">${this.t("spIntro")}</p><button type="button" class="btn primary" data-space-start>${this.t("spMeasure")}</button></div></div>` : ""}`;
    const cut = r.state === "stopped" || r.state === "failed" ? this.notice("warn", this.t(r.state === "stopped" ? "spStopped" : "spFailed", { pct: this.spacePct(r.read_share) })) : "";
    return `${errors}${cut}${r.scaled ? "" : note(this.t("spaceUnscaled"))}`;
  }

  spaceViewNew(page) {
    const s = this.space, c = this.costs, ready = Boolean(c?.available && !c.busy), { result: r, list, whole } = this.spaceKnown();
    Object.assign(page, { at: r ? this.isoOf(r.computed_at) : this.isoOf(c?.computed_at), loading: Boolean(s?.running) || (!r && this.costsLoading), refresh: r ? "data-space-start" : s ? "data-costs-load data-refresh" : "data-space-load", refreshHint: r ? this.t("spRefreshHint") : "" });
    const off = s?.available === false || c?.available === false, waiting = !(s || this.spaceError) || (!list && !c && !this.costsError);
    const state = off ? `<div class="emptymsg"><ha-icon icon="mdi:database-off-outline"></ha-icon>${this.t("recorderUnavailable")}</div>` : waiting ? this.skeleton("recorderLoading") : list || ready ? "" : c?.busy ? `<p class="factnote">${this.t("relBusy")}</p>` : `${[this.spaceError, this.costsError].filter(Boolean).map(e => this.notice("err", e)).join("")}`;
    if (state) return this.worklist({ ...page, state: `${!off && s?.running ? this.spaceState() : ""}${state}`, items: [] });
    const n = v => this.formatNumber(v), size = v => this.formatBytes(v), items = this.spacePoints(), of = kind => items.filter(x => x.kind === kind), sum = l => l.reduce((t, x) => t + (x.bytes || 0), 0), space = whole ? size(sum(of("drop"))) : "";
    const total = r?.scaled ? (r.states_table || 0) + (r.attrs_table || 0) : 0, has = id => this.t(`spKind_${id}`), kinds = SPACE_KINDS.filter(k => k !== "attrs" || whole);
    const entries = this.spaceEntries(items, Boolean(list)), all = [...new Set(items.map(x => x.entry).filter(Boolean))].map(id => [id, this.findObject(`config_entry:${id}`)?.name || id]).sort((a, b) => a[1].localeCompare(b[1], this.lang));
    this.spaceExporter(items);
    return this.worklist({
      ...page, items, title: this.t("spTitle"), hint: this.t(list ? "spHint" : "spHintRows"), groupLabel: "sortImpact", groupTone: Object.fromEntries(SPACE_KINDS.map(k => [has(k), SPACE_TONE[k]])), exportId: "reccost",
      sub: !list ? this.t("spSubRows", { n: n(c.total_states || 0) }) : total && whole && sum(of("drop")) ? this.t("spSubDrop", { size: size(total), drop: space }) : total ? this.t("spSub", { size: size(total) }) : "",
      say: Object.fromEntries(kinds.map(k => [has(k), !whole || (of(k).length && of(k).every(x => x.bytes === null)) ? this.t(`spSub_${k}`) : this.t(k === "out" ? "spStill" : "spTogether", { size: size(sum(of(k))) })])),
      axis: this.wlCols([[this.t(list ? "spaceColSize" : "spStored")], [this.t("spDay")], [this.t("spUsed")]]).axis,
      sorts: [...(list ? [{ key: "bytes", label: "spaceColSize", dir: "desc", get: x => x.bytes }] : []), { key: "rows", label: "spStored", dir: "desc", get: x => x.rows }, { key: "day", label: "spDay", dir: "desc", get: x => x.day }],
      filters: [{ name: "kind", label: "recorderColMark", all: this.t("recorderFilterAll"), options: kinds.filter(k => of(k).length).map(k => [k, has(k)]) }, { name: "entry", label: "rcEntry", all: this.t("rcAllEntries"), options: all }],
      filterFns: { kind: (x, v) => x.kind === v, entry: (x, v) => x.entry === v },
      bulk: shown => this.recSelBar(shown), picking: this.excludeSel.size > 0, note: `${this.spaceState()}${(this.excludeSel.size ? !this.recCardInside() : of("drop").length) ? this.recExcludeCard(items) : ""}`,
      side: `${entries}${this.spaceStatsCard()}`, foot: this.spaceFoot(list, whole),
    });
  }

  // The six integrations whose entities take the most; a tap narrows the list.
  spaceEntries(items, sized) {
    const per = new Map();
    for (const x of items) { const v = (sized ? x.bytes : x.rows) || 0; if (x.entry && v) per.set(x.entry, (per.get(x.entry) || 0) + v); }
    const top = [...per].sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (!top.length) return "";
    this._wlId = "wl_recorder_costs"; // the bars show the filter of this list, which is drawn after them
    return this.wlCard(this.t("rcByEntry"), this.t(sized ? "spByEntrySub" : "spByEntryRows"), top.map(([id, v]) => this.wlBy(this.findObject(`config_entry:${id}`)?.name || id, sized ? this.formatBytes(v) : this.formatNumber(v), (100 * v) / top[0][1], "", `entry|${id}`)).join(""));
  }

  spaceStatsCard() {
    const c = this.costs, top = (c?.statistics || []).slice(0, 5);
    if (!top.length) return "";
    const table = this.dbHealth?.available && !this.dbHealth.busy ? (this.dbHealth.tables || []).find(t => t.name === "statistics") : null, values = this.t("spValues", { n: this.formatNumber(c.statistics_total || 0) });
    return this.wlCard(this.t("spStats"), `${table?.bytes ? `${this.formatBytes(table.bytes)}, ` : ""}${values}. ${this.t("spStatsKept")}`, top.map(x => this.wlBy(this.spaceName(x.statistic_id), this.t("spValues", { n: this.formatNumber(x.rows || 0) }), (100 * (x.rows || 0)) / (top[0].rows || 1))).join(""));
  }

  spaceFoot(list, whole) {
    const r = this.space?.result, n = v => this.formatNumber(v), stats = this.costStatsList();
    const how = [
      this.t("spHowKinds", { min: n(EXCLUDE_MIN_PER_DAY), size: this.formatBytes(SPACE_EXTRA_BYTES) }), this.t("spNoSmaller"),
      r?.scaled ? this.t(r.estimated ? "spaceScaledEstimated" : "spaceScaled") : "",
      r?.loose_attrs_bytes ? this.t("spaceLoose", { size: this.formatBytes(r.loose_attrs_bytes), n: n(r.loose_attrs_rows) }) : "",
    ].filter(Boolean).map(x => `<p class="factnote">${this.esc(x)}</p>`).join("");
    const keys = list && whole ? `<p class="wlkeys pad"><span><i class="p1"></i>${this.t("spStates")}</span><span><i class="p2"></i>${this.t("spAttrs")}</span></p>` : "";
    const more = r && r.entities_total > r.entities.length ? `<p class="factnote">${this.esc(this.t("spaceMore", { shown: n(r.entities.length), total: n(r.entities_total) }))}</p>` : "";
    return `${keys}${more}${stats ? `<details class="howto" data-space-fold="stats"${this.lv.recorder_stats?.q || this.foldOpen("space_stats", false) ? " open" : ""}><summary>${this.t("spAllStats")}</summary>${stats}</details>` : ""}<details class="howto" data-space-fold="how"${this.foldOpen("space_how", false) ? " open" : ""}><summary>${this.t("rcHow")}</summary>${how}</details>`;
  }

  spaceExporter(items) {
    this.setPageExporter("reccost", "recorder-space", `${this.t("recorder")} · ${this.t("rcTabSpace")}`, [
      { name: "entities", title: this.t("spTitle"), header: [this.t("utName"), "ID", this.t("spGroup"), "Bytes", `${this.t("spStates")} (Bytes)`, `${this.t("spAttrs")} (Bytes)`, this.t("recorderColShare"), this.t("recorderColTotal"), this.t("recorderCol24h"), this.t("recorderCol7d"), this.t("recorderColAvg"), this.t("spUsed")],
        rows: () => items.map(x => { const e = x.source, sized = x.bytes !== null; return [x.name, x.id, x.group, sized ? x.bytes : "", sized ? e.states_bytes : "", sized ? e.attrs_bytes : "", e.share ?? "", x.rows ?? "", x.day ?? "", e.states_7d ?? "", e.per_day_avg === undefined ? "" : Math.round(e.per_day_avg), e.used ?? ""]; }) },
      { name: "statistics", title: this.t("recorderStats"), header: [this.t("recorderColStat"), this.t("recorderColRows")], rows: () => (this.costs?.statistics || []).map(x => [x.statistic_id, x.rows ?? ""]) },
    ].filter(sec => sec.rows().length));
  }

  // To the list of the space with this entity open, also when no ranking lists it. What was looked for there before would hide it.
  spaceGoTo(id = "") {
    const st = this.lv.wl_recorder_costs;
    if (st) { st.q = ""; st.f = {}; this.persistLv("wl_recorder_costs"); }
    this.jumpInto("recorder", { tab: "costs" });
    this.wlOpen = this.spaceWant = id;
    this.ensureSpace();
  }
}

Object.assign(TEXT.de, {
  spKind_drop: "Kannst du weglassen", spKind_attrs: "Vor allem Zusatzdaten", spKind_rest: "Alle übrigen", spKind_out: "Schon ausgeschlossen",
  spSub_drop: "Nicht verwendet, ohne Statistik", spSub_rest: "Verwendet, mit Statistik oder klein", spSub_out: "Nur noch alter Verlauf",
  spTogether: "Zusammen {size}", spStill: "Noch {size} gespeichert", spTitle: "Wer braucht den Platz?", spHint: "Zustände und Zusatzdaten je Entität", spHintRows: "Gespeicherte Einträge je Entität",
  spSub: "Der Verlauf belegt {size}", spSubDrop: "Der Verlauf belegt {size}, {drop} davon kannst du vermutlich weglassen", spSubRows: "{n} Einträge gespeichert, der Platz ist noch nicht gemessen",
  spMeasure: "Platz messen", spHalt: "Anhalten", spIntro: "Wie viel Platz jede Entität braucht, weiß Housekeeper erst nach einer Messung. Sie liest den ganzen Verlauf im Hintergrund, dauert einige Minuten und ändert nichts.", spInterim: "Die Größen sind vorläufig.", spRefreshHint: "Misst den Platz je Entität neu. Das kann einige Minuten dauern.",
  spStopped: "Angehalten nach {pct} %. Die Größen sind unvollständig, darum steht hier nicht, wie viel du weglassen kannst.", spFailed: "Die Messung brach nach {pct} % ab. Die Größen sind unvollständig, darum steht hier nicht, wie viel du weglassen kannst.",
  spNotMeasured: "Noch nicht gemessen", spEntries: "Einträge", spADay: "{n} am Tag", spDay: "Einträge am Tag", spStored: "Einträge gespeichert", spIn24h: "Einträge in 24 Stunden", spIn7d: "Einträge in 7 Tagen", spOnAverage: "Im Schnitt am Tag", spUsed: "Verwendet", spGroup: "Einordnung", spPlace: "{n} Stelle", spPlaces: "{n} Stellen", spOnlyStats: "nur Statistik", spNowhere: "nirgends",
  spFigure: "{size}, {share} des Verlaufs", spWhat: "Im Verlauf sind {n} Einträge gespeichert.", spWhatUnknown: "Housekeeper hat zu dieser Entität noch keine Zahlen.", spWhatAttrs: "Jeder Eintrag bringt viele Zusatzdaten mit. Sie belegen {attrs}, die Zustände selbst nur {states}.",
  spMeansAttrs: "Die Zusatzdaten siehst du im Verlauf nicht. Weglassen kannst du sie nur zusammen mit der Entität.", spMeansUsed: "Sie wird an {n} Stellen verwendet. Prüfe vorher, ob dort der Verlauf gebraucht wird.", spMeansUsed1: "Sie wird an {n} Stelle verwendet. Prüfe vorher, ob dort der Verlauf gebraucht wird.", spMeansStats: "Sie hat eine Langzeitstatistik. Schließt du sie aus, wächst auch diese nicht weiter.", spMeansOut: "Neue Einträge kommen nicht mehr dazu. Die alten löscht der Recorder, sobald sie älter sind als die eingestellte Aufbewahrung.",
  spNoSmaller: "Ein Ausschluss macht die Datenbank nicht sofort kleiner. Platz wird frei, wenn alte Einträge gelöscht werden, und Home Assistant beschreibt ihn dann neu.", spTrimHint: "Löscht alte Einträge nach einer Vorschau. Vorher legt Housekeeper ein Backup an.",
  spMadeOf: "Woraus der Platz besteht", spStates: "Zustände", spAttrs: "Zusatzdaten", spSplit: "Zustände {states}, Zusatzdaten {attrs}", spTopExtra: "Größte Zusatzdaten", spChanging: "ändert sich ständig", spChangingHint: "Ändert sich ein Teil der Zusatzdaten, speichert Home Assistant alle noch einmal.", spAgain: "Noch einmal versuchen",
  spByEntrySub: "Platz im Verlauf, Antippen filtert", spByEntryRows: "Einträge im Verlauf, Antippen filtert", spStats: "Langzeitstatistik", spStatsKept: "Wird nie von selbst gelöscht.", spValues: "{n} Werte", spAllStats: "Größte Statistiken als Liste",
  spHowKinds: "„Kannst du weglassen“ heißt: nirgends verwendet, keine Statistik und mindestens {min} Einträge in 24 Stunden. „Vor allem Zusatzdaten“ heißt: Die Zusatzdaten sind größer als die Zustände und mindestens {size} groß.", spGoto: "Messen unter Recorder → Speicherplatz",
});
Object.assign(TEXT.en, {
  spKind_drop: "You can leave out", spKind_attrs: "Mostly extra data", spKind_rest: "All others", spKind_out: "Already excluded",
  spSub_drop: "Not used, without statistics", spSub_rest: "Used, with statistics, or small", spSub_out: "Only old history left",
  spTogether: "{size} together", spStill: "{size} still stored", spTitle: "Who takes the space?", spHint: "States and extra data per entity", spHintRows: "Stored entries per entity",
  spSub: "The history takes {size}", spSubDrop: "The history takes {size}, {drop} of it you can probably leave out", spSubRows: "{n} entries stored, the space is not measured yet",
  spMeasure: "Measure space", spHalt: "Stop", spIntro: "Housekeeper only knows how much space each entity takes after a measurement. It reads the whole history in the background, takes a few minutes and changes nothing.", spInterim: "The sizes are preliminary.", spRefreshHint: "Measures the space per entity again. This can take a few minutes.",
  spStopped: "Stopped at {pct} %. The sizes are incomplete, so it does not say here how much you can leave out.", spFailed: "The measurement broke off at {pct} %. The sizes are incomplete, so it does not say here how much you can leave out.",
  spNotMeasured: "Not measured yet", spEntries: "entries", spADay: "{n} a day", spDay: "Entries a day", spStored: "Entries stored", spIn24h: "Entries in 24 hours", spIn7d: "Entries in 7 days", spOnAverage: "On average a day", spUsed: "Used", spGroup: "Group", spPlace: "{n} place", spPlaces: "{n} places", spOnlyStats: "statistics only", spNowhere: "nowhere",
  spFigure: "{size}, {share} of the history", spWhat: "The history holds {n} entries of it.", spWhatUnknown: "Housekeeper has no numbers for this entity yet.", spWhatAttrs: "Each entry carries a lot of extra data. It takes {attrs}, the states themselves only {states}.",
  spMeansAttrs: "You do not see the extra data in the history. You can only leave it out together with the entity.", spMeansUsed: "It is used in {n} places. Check first whether they need the history.", spMeansUsed1: "It is used in {n} place. Check first whether it needs the history.", spMeansStats: "It has long-term statistics. If you exclude it, they stop growing too.", spMeansOut: "No new entries are added. The recorder deletes the old ones once they are older than the time set for keeping them.",
  spNoSmaller: "An exclusion does not make the database smaller at once. Space becomes free when old entries are deleted, and Home Assistant then writes over it.", spTrimHint: "Deletes old entries after a preview. Housekeeper makes a backup first.",
  spMadeOf: "What the space is made of", spStates: "States", spAttrs: "Extra data", spSplit: "States {states}, extra data {attrs}", spTopExtra: "Largest extra data", spChanging: "changes all the time", spChangingHint: "When one part of the extra data changes, Home Assistant stores all of it again.", spAgain: "Try again",
  spByEntrySub: "Space in the history, tap to filter", spByEntryRows: "Entries in the history, tap to filter", spStats: "Long-term statistics", spStatsKept: "Never deleted by itself.", spValues: "{n} values", spAllStats: "Largest statistics as a list",
  spHowKinds: "“You can leave out” means: used nowhere, no statistics and at least {min} entries in 24 hours. “Mostly extra data” means: the extra data is larger than the states and at least {size}.", spGoto: "Measure under Recorder → Storage space",
});
