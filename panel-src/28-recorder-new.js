// RecorderNewMixin: the recorder in the shared frame (33-worklist.js): who writes the most, and how the database grows.
// The former page is in 28-storms.js; the tabs of the storage space and the database are in 59-entity-space-new.js and 29-dbhealth-new.js.
const REC_LEVELS = { storm: "now", integration_share: "soon", no_new_state: "soon", attribute_flood: "soon" };
const REC_DAYS = 14, REC_MIN_DAYS = 3, REC_ENTRIES = 5;

class RecorderNewMixin {
  recorderViewNew() {
    const r = this.storms, ready = Boolean(r?.available && !r.busy && !this.stormsError);
    const items = ready ? this.recPoints(r) : [], todo = items.filter(item => item.level !== "good"), bursts = ready ? r.findings.filter(f => f.kind === "event_burst") : [];
    const tab = this.viewTabOf("recorder", ["load", "costs", "db", "events"].map(id => ({ id })), "load");
    this.recEnsure(tab);
    const page = { id: "recorder", tab, tiles: this.recTiles(ready ? items : null, todo.length, bursts) };
    if (tab === "db") return this.dbViewNew(page);
    if (tab === "costs") return this.spaceViewNew(page);
    const windows = [[1, "relWindow1"], [7, "relWindow7"], [30, "relWindow30"]].map(([days, key]) => `<button type="button" class="chip ${this.stormsWindow === days ? "active" : ""}" data-storm-window="${days}" aria-pressed="${this.stormsWindow === days}">${this.t(key)}</button>`).join("");
    const state = this.stormsError ? this.notice("err", this.stormsError) : !r ? this.skeleton("stormLoading") : !r.available ? `<p class="factnote">${this.t("relNoRecorder")}</p>` : r.busy ? this.busyLines() : "";
    Object.assign(page, { windows, state, at: this.isoOf(r?.computed_at) || this.loadedAt("storms"), loading: this.stormsLoading, refresh: "data-storm-refresh" });
    if (state) return this.worklist({ ...page, items: [] });
    this.stormsExporter(r);
    page.exportId = "recload"; // findings, entities, integrations and events in one file
    if (tab === "events") return this.worklist({ ...page, windows: "", body: `<div class="wlwin">${windows}</div>${this.recEvents(r, bursts)}` });
    const n = v => this.formatNumber(v), th = r.thresholds || {}, top = r.entities[0], days = r.window_days || 1;
    const share = top && r.per_day ? Math.round((1000 * top.per_day) / r.per_day) / 10 : 0;
    const entry = this.recEntry(r), of = entry ? items.filter(item => item.type === "entity" && item.entry === entry.entry_id).length : 0;
    const picked = this.excludeSel.size > 0 && !this.recCardInside();
    return this.worklist({
      ...page, title: this.t("rcTitle"), hint: this.t("rcHint"), items, more: Math.max(0, (r.entity_count || 0) - items.filter(item => item.type === "entity").length), empty: this.t("stormNone"),
      sub: `${this.t(days > 1 ? "rcSubDays" : "rcSub", { n: n(r.total_rows), days })}${share >= 10 ? `, ${this.t("rcSubTop", { share: n(share) })}` : ""}`,
      levels: { now: this.t("rcNow", { day: n(th.storm_rows_per_day ?? 50000), hour: n(th.storm_peak_rows ?? 3600) }), soon: this.t("rcSoon"), good: this.t("rcGood") },
      sorts: [
        { key: "perDay", label: "rcPerDay", dir: "desc", get: item => item.perDay },
        { key: "peak", label: "rcPeak", dir: "desc", get: item => item.peak ?? null },
        { key: "noNew", label: "rcNoNewCol", dir: "desc", get: item => item.noNew ?? null },
      ],
      filters: [
        { name: "entry", label: "rcEntry", all: this.t("rcAllEntries"), options: r.integrations.filter(g => g.entry_id).map(g => [g.entry_id, g.title]) },
        { name: "kind", multi: true, label: "stormColKinds", all: this.t("stormFilterKind"), options: Object.keys(REC_LEVELS).filter(k => items.some(item => item.kinds.includes(k))).map(k => [k, this.t(`stormKind_${k}`)]) },
        { name: "hint", label: "stormColHint", all: this.t("rcAllHints"), options: [["suggest", this.t("exOnlySug")], ["unused", this.t("rcNotUsed")]].filter(([k]) => items.some(item => item[k])) },
      ],
      filterFns: { entry: (item, v) => item.entry === v, kind: (item, v) => item.kinds.includes(v), hint: (item, v) => Boolean(item[v]) },
      bulk: shown => this.recSelBar(shown), picking: this.excludeSel.size > 0,
      note: `${entry ? `<p class="factnote">${this.esc(this.t("rcOnlyEntry", { title: entry.title, shown: n(of), total: n(entry.entities) }))}</p>` : ""}${picked || (!this.excludeSel.size && items.some(item => item.suggest)) ? this.recExcludeCard(items) : ""}`,
      side: `${this.recGrowthCard()}${this.recShareCard(r)}`,
      foot: `${this.keepNote(r)}<details class="howto"><summary>${this.t("rcHow")}</summary><p class="factnote">${this.t("rcHowText", { peak: n(th.storm_peak_rows ?? 3600), day: n(th.storm_rows_per_day ?? 50000), noNew: n(Math.round((th.no_new_state_share ?? 0.8) * 100)), kb: n(Math.round((th.flood_attr_bytes ?? 4096) / 1024)), share: n(th.share_percent ?? 25) })}</p></details>${this.recLeftOut(r)}`,
      exporter: { name: "recorder", header: [this.t("utName"), "ID", this.t("rcPerDay"), this.t("rcPeak"), `${this.t("rcNoNewCol")} (%)`], rows: list => list.map(item => [item.name, item.type === "entity" ? item.id : "", item.perDay ?? "", item.peak ?? "", item.noNew ?? ""]) },
    });
  }

  // The queries of the recorder run one after the other: what the open tile shows first, then the numbers of the others.
  recEnsure(tab) {
    const steps = {
      load: [this.storms || this.stormsError, () => this.ensureStorms()], space: [this.space || this.spaceError, () => this.ensureSpace()],
      costs: [this.costs || this.costsError, () => this.ensureCosts()], db: [this.dbHealth || this.dbError, () => this.ensureDbHealth()],
    };
    for (const id of { costs: ["space", "costs", "load", "db"], db: ["db", "load", "space", "costs"] }[tab] || ["load", "db", "space", "costs"]) {
      const [there, ask] = steps[id];
      ask(); // asks only once; an answer that is there stays
      if (!there) return;
    }
  }

  recTiles(items, todo, bursts) {
    const why = (reply, error) => (error ? "wlTileFails" : reply?.available === false ? "rpnNoRecorder" : "sysReading"), r = this.storms, db = this.dbHealth?.available && !this.dbHealth.busy ? this.dbPoints(this.dbHealth) : null;
    return [
      this.wlPointTile({ id: "load", icon: "mdi:pencil-outline", label: this.t("rcTabLoad") }, items, { why: why(r, this.stormsError), more: items ? Math.max(0, (r.entity_count || 0) - items.filter(item => item.type === "entity").length) : 0 }),
      this.recSpaceTile({ id: "costs", icon: "mdi:harddisk", label: this.t("rcTabSpace") }),
      this.wlPointTile({ id: "db", icon: "mdi:database-outline", label: this.t("dbTitle") }, db, { why: why(this.dbHealth, this.dbError) }),
      this.wlPointTile({ id: "events", icon: "mdi:flash-outline", label: this.t("stormTabEvents") }, items ? bursts.map(() => ({ level: "soon" })) : null, { why: why(r, this.stormsError) }),
    ];
  }

  // The storage space is no task: its tile says how large the history is and how much of it nobody uses.
  recSpaceTile(tab) {
    const s = this.space, { result, whole } = this.spaceKnown(), total = result?.scaled ? (result.states_table || 0) + (result.attrs_table || 0) : 0;
    if (!total) return { ...tab, n: 0, tone: "mute", value: "–", text: this.t(this.spaceError ? "wlTileFails" : !s ? "sysReading" : s.available === false ? "rpnNoRecorder" : "spNotMeasured") };
    const seen = this._recDrop; // worked out over all entities, so only once for each answer
    const drop = seen && seen.s === s && seen.c === this.costs && seen.data === this.data ? seen.drop : whole ? this.spacePoints().filter(x => x.kind === "drop").reduce((sum, x) => sum + (x.bytes || 0), 0) : 0;
    this._recDrop = { s, c: this.costs, data: this.data, drop };
    return { ...tab, n: 0, tone: "mute", value: this.formatBytes(total), text: this.t(drop ? "rcSpaceDrop" : "rcSpaceAll", { size: this.formatBytes(drop) }), seg: [["warn", drop], ["mute", Math.max(0, total - drop)]] };
  }

  recEntry(r) { const [id, more] = this.lfList(this.lv.wl_recorder_load?.f?.entry); return (id && !more && r.integrations.find(g => g.entry_id === id)) || null; }
  // The text for configuration.yaml stands with the open point while only this one is picked, or while it is all there is to see.
  recCardInside() { return Boolean(this.wlOpen) && this.excludeSel.has(this.wlOpen) && (this.excludeSel.size === 1 || this.wlAlone()); }
  recSelBar(shown) { return `<div class="toolbar">${this.selTools("recorder", this.excludeSel.size, "data-ex-clear", this.wlPickAll(shown, item => this.excludeSel.has(item.id), item => this.excludeSel.add(item.id)))}</div>`; }
  recExcludeCard(items) { return this.excludeCard(items.filter(item => item.suggest).map(item => item.id), { only: false, rule: false }); }

  recLeftOut(r) {
    const ex = r.excluded || {}, parts = [["ignored", "exclIgnored"], ["disabled", "exclDisabled"], ["permanent", "exclPermanent"]].filter(([k]) => ex[k]).map(([k, key]) => this.t(key, { n: this.formatNumber(ex[k]) }));
    return parts.length ? `<p class="factnote">${this.esc(parts.join(" · "))}</p>` : "";
  }

  // One point per entity and per integration that stands out, however many findings it has; the strictest gives the level.
  recPoints(r) {
    const groups = this.stormGroups(r).filter(g => g.type !== "events"), rows = new Map(r.entities.map(e => [e.entity_id, e])), rank = { now: 0, soon: 1, good: 2 };
    const found = new Map(groups.filter(g => g.type === "entities").map(g => [g.items[0].entity_id, g.items]));
    const ids = [...new Set([...found.keys(), ...rows.keys()])], list = [...ids.map(id => ({ id, row: rows.get(id), items: found.get(id) || [] }))];
    const perDay = x => x.row?.per_day ?? x.items.find(f => f.per_day !== undefined)?.per_day ?? 0;
    const shares = groups.filter(g => g.type === "integrations"), max = Math.max(1, ...list.map(perDay), ...shares.map(g => g.items[0].per_day || 0));
    const points = [...list.map(x => this.recEntityPoint(r, x, perDay(x), max)), ...shares.map(g => this.recEntryPoint(r, g.items[0], max))];
    return points.sort((a, b) => rank[a.level] - rank[b.level] || (b.perDay || 0) - (a.perDay || 0) || a.name.localeCompare(b.name, this.lang));
  }

  recShare(r, perDay) { return r.per_day ? `${this.formatNumber(Math.round((1000 * perDay) / r.per_day) / 10)} %` : ""; }

  recEntityPoint(r, { id, row, items }, perDay, max) {
    const n = v => this.formatNumber(v), of = kind => items.find(f => f.kind === kind), storm = of("storm"), same = of("no_new_state"), flood = of("attribute_flood");
    const level = storm ? "now" : items.length ? "soon" : "good", peak = row?.peak_hour ?? items.find(f => f.peak_hour)?.peak_hour ?? null, bytes = row?.attr_bytes ?? flood?.attr_bytes ?? null;
    const noNew = same?.share ?? (row?.no_new_state === null || row?.no_new_state === undefined ? null : Math.round(row.no_new_state * 100)), kb = bytes === null ? "" : n(Math.round(bytes / 102.4) / 10);
    const entry = r.integrations.find(g => g.entry_id && g.entry_id === row?.entry_id), info = row ? this.excludeInfo(row) : { suggest: false }, excluded = Boolean(row?.excluded);
    const said = [storm ? this.t("rcLineStorm", { peak: n(peak ?? 0) }) : "", same ? this.t("rcLineNoNew", { share: n(noNew) }) : "", flood ? this.t("rcLineFlood", { kb }) : ""].filter(Boolean);
    const line = this.esc(said.join(", ") || (excluded ? this.t("recorderExcluded") : entry?.title || id)), name = row?.name || items[0]?.name || id;
    return {
      id, type: "entity", level, icon: "mdi:eye-outline", name, search: `${name} ${id} ${entry?.title || ""}`, line, perDay, peak, noNew, entry: row?.entry_id || "", suggest: info.suggest, unused: Boolean(row) && !row.used && !items.some(f => f.followers), kinds: items.map(f => f.kind), box: this.excludeBox(id),
      value: n(perDay), unit: this.recShare(r, perDay), viz: () => this.wlBar((100 * perDay) / max, level === "now" ? "red" : level === "soon" ? "warn" : ""),
      object: this.findObject(`entity:${id}`) ? `entity:${id}` : "", menu: () => this.recMenu(id, excluded),
      detail: () => {
        const followers = items.find(f => f.followers)?.followers, used = this.stormUsedText(followers), uses = row?.used || 0, bad = level !== "good";
        const action = this.recCardInside() && this.excludeSel.has(id) ? this.excludeCard([], { only: false, rule: false }) : info.suggest && !excluded ? `<div class="fxdo"><button type="button" class="btn primary" data-rec-exclude="${this.esc(id)}">${this.t("rcExclude")}</button><p>${this.t("rcExcludeHint")}</p></div>` : bad ? `<p class="factnote">${this.t("rcSlower")}</p>` : "";
        return {
          figure: this.t("rcFigure", { n: n(perDay) }),
          what: [this.t("rcWhat", { n: n(perDay), share: this.recShare(r, perDay) }), same ? this.t("rcWhatNoNew", { share: n(noNew) }) : ""],
          means: [same ? this.t("rcMeansNoNew") : flood ? this.t("rcMeansFlood", { kb }) : storm ? this.t("rcMeansStorm") : "", !bad && !info.suggest ? "" : used ? this.t("rcMeansUsed", { what: this.esc(used) }) : info.suggest ? this.t("rcMeansUnused") : ""],
          actionHtml: action,
          facts: [[this.t("rcPeak"), peak === null ? "" : this.t("rcEntries", { n: n(peak) }), Boolean(storm && peak >= (r.thresholds?.storm_peak_rows ?? 3600))], [this.t("rcNoNewCol"), noNew === null ? "" : `${n(noNew)} %`, Boolean(same)], [this.t("rcExtra"), kb ? `${kb} KB` : "", Boolean(flood)], [this.t("rcUsedIn"), used ? this.esc(used) : uses ? this.t("exUsedBy", { count: n(uses) }) : ""], [this.t("rcEntry"), entry ? this.esc(entry.title) : ""], [this.t("rcState"), excluded ? this.t("recorderExcluded") : ""]],
          extra: flood || (bytes ?? 0) >= (r.thresholds?.flood_attr_bytes ?? 4096) ? `<p><button type="button" class="link" data-space-look="${this.esc(id)}">${this.t("rcLook")}</button></p>` : "",
        };
      },
    };
  }

  recEntryPoint(r, f, max) {
    const n = v => this.formatNumber(v), group = r.integrations.find(g => (f.entry_id ? g.entry_id === f.entry_id : g.title === f.title)), count = group?.entities, object = f.entry_id && this.findObject(`config_entry:${f.entry_id}`) ? `config_entry:${f.entry_id}` : "";
    const filter = f.entry_id ? `data-wl-filter="${this.esc(`entry|${f.entry_id}`)}"` : "";
    return {
      id: `entry:${f.entry_id || f.title}`, type: "entry", level: "soon", kinds: ["integration_share"], icon: "mdi:puzzle-outline", name: f.title, line: this.esc(count ? this.t("rcEntryLine", { n: n(count), share: n(f.load_share) }) : this.t("rcEntryLoad", { share: n(f.load_share) })), perDay: f.per_day, entry: f.entry_id || "", object,
      value: n(f.per_day), unit: this.recShare(r, f.per_day), viz: () => this.wlBar((100 * f.per_day) / max, "warn"),
      menu: () => (filter || object ? this.rowMenuHtml([filter ? ["mdi:format-list-bulleted", "rcShowEntities", filter] : null, object ? ["mdi:information-outline", "decOpenObject", `data-object="${this.esc(object)}"`] : null].filter(Boolean)) : ""),
      detail: () => ({
        figure: this.t("rcFigure", { n: n(f.per_day) }), what: this.t(count ? "rcEntryWhat" : "rcEntryWhat0", { n: n(count), rows: n(f.per_day) }), means: this.t("rcEntryMeans"),
        actionHtml: filter ? `<div class="fxdo"><button type="button" class="btn primary" ${filter}>${this.t("rcShowEntities")}</button><p>${this.t("rcShowHint")}</p></div>` : "",
        facts: [[this.t("rcShareRows"), this.recShare(r, f.per_day)], [this.t("rcShareLoad"), `${n(f.load_share)} %`, true], [this.t("rcFrom"), `${n(r.thresholds?.share_percent ?? 25)} %`]],
      }),
    };
  }

  recMenu(id, excluded) {
    const key = this.esc(id), object = this.findObject(`entity:${id}`);
    return this.rowMenuHtml([excluded ? null : ["mdi:database-off-outline", "rcExclude", `data-rec-exclude="${key}"`], ["mdi:content-cut", "rcTrim", `data-rec-trim="${key}"`], ["mdi:information-outline", "openEntity", `data-more-info="${key}"`], object ? ["mdi:open-in-new", "decOpenObject", `data-object="entity:${key}"`] : null].filter(Boolean));
  }

  recEvents(r, bursts) {
    const said = bursts.map(f => `<p class="factnote"><span class="pill warn">${this.t("stormKind_event_burst")}</span> ${this.esc(this.stormFindingText(f))}</p>`).join("");
    if (!r.events.length) return `<div class="panel"><div class="emptymsg">${this.t("stormNone")}</div></div>`;
    return `<div class="panel"><div class="panelhead"><div><h2>${this.t("stormEvents")}</h2><p>${this.t("stormEventsHint")}</p></div></div>${said}${this.stormEventsList(r)}<details class="howto"><summary>${this.t("evWhenTitle")}</summary><p class="factnote">${this.t("evWhen")}</p></details><p class="factnote">${this.t("rcEvFoot", { tab: this.t("rcTabLoad") })}</p></div>`;
  }

  // What each day added, from the stored sizes. A day without a size, and the day after it, stay unknown.
  recGrowth(sizes) {
    const known = new Map((sizes || []).map(s => [s.day, s.bytes])), days = [...known.keys()].sort(), out = [];
    if (days.length < 2) return out;
    for (let t = Date.parse(`${days[0]}T00:00:00Z`) + 864e5, end = Date.parse(`${days[days.length - 1]}T00:00:00Z`); t <= end; t += 864e5) {
      const day = new Date(t).toISOString().slice(0, 10), now = known.get(day), before = known.get(new Date(t - 864e5).toISOString().slice(0, 10));
      out.push({ day, more: now === undefined || before === undefined ? null : now - before });
    }
    return out.slice(-REC_DAYS);
  }

  // more: the growth itself is the large number (the tab of the database already names the size).
  recGrowthCard(more = false) {
    const db = this.dbHealth;
    if (this.dbError || (db && (!db.available || db.busy))) return "";
    if (!db) return this.wlCard(this.t("rcGrowth"), "", `<div class="ovcbody">${this.skeleton("dbLoading")}</div>`);
    const g = db.growth || {}, base = g.known && g.base_per_day > 0 ? g.base_per_day : null, days = this.recGrowth(db.size_days), known = days.filter(d => d.more !== null);
    const note = !g.known ? "" : base ? this.t("rcGrew", { now: this.dbGrowthSize(g.per_day), before: this.dbGrowthSize(base) }) : this.t("dbOvPerDay", { size: this.dbGrowthSize(g.per_day) });
    const figure = more ? (g.known ? this.ovFigure(this.t("dbOvPerDay", { size: this.dbGrowthSize(g.per_day, true) }), base ? this.t("dnBefore", { size: this.dbGrowthSize(base) }) : "") : "") : db.db_bytes === null || db.db_bytes === undefined ? "" : this.ovFigure(db.estimated ? this.t("dbAbout", { size: this.formatBytes(db.db_bytes) }) : this.formatBytes(db.db_bytes), note);
    if (known.length < REC_MIN_DAYS) return this.wlCard(this.t("rcGrowth"), this.t("rcGrowthSub"), `<div class="ovcbody">${figure}${this.ovBuilding("sparkBuilding")}</div>`);
    const most = Math.max(1, base || 0, ...known.map(d => d.more)), peak = known.reduce((a, b) => (b.more > a.more ? b : a)), hot = db.findings.some(f => f.kind === "growth") ? 7 : 0;
    const name = d => `${this.shortDate(`${d.day}T12:00:00`)}: ${d.more === null ? this.t("rcNoSize") : this.dbGrowthSize(d.more, true)}`;
    const cols = days.map((d, i) => `<span title="${this.esc(name(d))}">${d.more === null ? "" : `${d === peak && d.more > 0 ? `<em>${this.esc(this.formatBytes(d.more))}</em>` : ""}<i class="${i >= days.length - hot ? "hot" : ""}" style="height:${((82 * Math.max(0, d.more)) / most).toFixed(1)}%"></i>`}</span>`).join("");
    const late = db.findings.find(f => f.kind === "growth" && f.purge_since), why = late ? `<p class="factnote">${this.dbGrowPurge(late)}</p>` : "";
    const line = base ? `<b class="wlbase" style="bottom:${((82 * base) / most).toFixed(1)}%"></b>` : "", ends = `<p class="wlends"><span>${this.esc(this.shortDate(`${days[0].day}T12:00:00`))}</span><span>${this.esc(this.shortDate(`${days[days.length - 1].day}T12:00:00`))}</span></p>`;
    return this.wlCard(this.t("rcGrowth"), this.t("rcGrowthSub"), `<div class="ovcbody">${figure}<div class="wlgrow" role="img" aria-label="${this.esc(days.map(name).join("; "))}">${cols}${line}</div>${ends}${base ? `<p class="wlkeys"><span><b class="wlbasekey"></b>${this.t("rcBefore")}</span></p>` : ""}</div>${why}`);
  }

  recShareCard(r) {
    const all = [...r.integrations].sort((a, b) => b.row_share - a.row_share), loud = new Set(r.findings.filter(f => f.kind === "integration_share").map(f => f.entry_id || f.title));
    if (!all.length) return "";
    const n = v => this.formatNumber(v), most = Math.max(all[0].row_share, 0.1), list = this.recAllEntries ? all : all.slice(0, REC_ENTRIES);
    this._wlId = "wl_recorder_load"; // the bars show the filter of this list, which is drawn after them
    const row = g => this.wlBy(g.title, `${n(g.row_share)} %`, (100 * g.row_share) / most, loud.has(g.entry_id || g.title) ? "warn" : "", g.entry_id ? `entry|${g.entry_id}` : "", this.t("rcEntrySays", { n: n(g.entities), day: n(g.per_day), load: n(g.load_share) }));
    return this.wlCard(this.t("rcByEntry"), this.t("rcByEntrySub"), `${list.map(row).join("")}${this.wlMoreButton("recAllEntries", all.length, REC_ENTRIES)}`);
  }

  bindRecorderNew(root) {
    const pick = (el, trim) => { const id = el.dataset.recExclude || el.dataset.recTrim; this.excludeSel.clear(); this.excludeSel.add(id); this.trimOpen = trim; this.wlOpen = id; this.render(); };
    root.querySelectorAll("[data-rec-exclude]").forEach(el => el.onclick = () => pick(el, false));
    root.querySelectorAll("[data-rec-trim]").forEach(el => el.onclick = () => pick(el, true));
  }
}

Object.assign(TEXT.de, {
  rcEntrySays: "{n} Entitäten · {day} Einträge am Tag · Last {load} %",
  rcNotUsed: "Wird nirgends verwendet",
  rcFigure: "{n} Einträge am Tag", rcSpaceDrop: "{size} ungenutzt", rcSpaceAll: "Verlauf aller Entitäten", rcTabLoad: "Was schreibt", rcTabSpace: "Speicherplatz", rcTitle: "Was fällt auf?", rcHint: "Neue Einträge pro Tag", rcSub: "{n} neue Einträge in 24 Stunden", rcSubDays: "{n} neue Einträge in {days} Tagen", rcSubTop: "eine Entität allein schreibt {share} %",
  rcNow: "Ab {day} Einträgen am Tag oder {hour} in einer Stunde", rcSoon: "Ohne neuen Wert oder großer Anteil", rcGood: "Hier ist nichts zu tun",
  rcPerDay: "Einträge pro Tag", rcPeak: "Stärkste Stunde", rcNoNewCol: "Ohne neuen Wert", rcEntry: "Integration", rcAllEntries: "Alle Integrationen", rcAllHints: "Alle Hinweise", rcExtra: "Zusatzdaten je Eintrag", rcUsedIn: "Verwendet in", rcState: "Verlauf", rcEntries: "{n} Einträge",
  rcOnlyEntry: "Nur {title}: {shown} von {total} Entitäten. Gezeigt werden die, die am meisten schreiben.",
  rcLineStorm: "{peak} Einträge in der stärksten Stunde", rcLineNoNew: "{share} % ohne neuen Wert", rcLineFlood: "{kb} KB Zusatzdaten je Eintrag",
  rcWhat: "Diese Entität schreibt {n} Einträge am Tag, das sind {share} von allen.", rcWhatNoNew: "Bei {share} % davon ist der Wert derselbe wie vorher.",
  rcMeansNoNew: "Meist ändern sich nur Zusatzdaten. Im Verlauf siehst du davon nichts.", rcMeansFlood: "Jeder Eintrag bringt {kb} KB Zusatzdaten mit. Das macht die Datenbank schnell größer.", rcMeansStorm: "So viele Einträge machen die Datenbank groß und den Verlauf langsam.", rcMeansUsed: "Verwendet wird sie in: {what}. Schreibt sie seltener, reagiert auch das später.", rcMeansUnused: "Housekeeper findet nichts, was sie verwendet, und keine Langzeitstatistik. Ohne Verlauf fehlt dir vermutlich nur das Diagramm.",
  rcExclude: "Vom Verlauf ausschließen", rcExcludeHint: "Zeigt dir den Text für die configuration.yaml. Housekeeper ändert die Datei nicht.", rcTrim: "Verlauf kürzen", rcSlower: "Wie oft geschrieben wird, stellst du am Gerät oder in der Integration ein, nicht in Housekeeper.", rcLook: "Zusatzdaten ansehen",
  rcEntryLine: "{n} Entitäten, zusammen {share} % der Last", rcEntryLoad: "{share} % der Last", rcEntryWhat0: "Die Entitäten dieser Integration schreiben zusammen {rows} Einträge am Tag.", rcEntryWhat: "Die {n} Entitäten dieser Integration schreiben zusammen {rows} Einträge am Tag.", rcEntryMeans: "Oft sind es nur wenige Entitäten, die viel schreiben. Sieh dir an, welche es sind.", rcShowEntities: "Entitäten zeigen", rcShowHint: "Zeigt in der Liste nur die Entitäten dieser Integration.",
  rcShareRows: "Anteil an den Einträgen", rcShareLoad: "Mit Zusatzdaten gerechnet", rcFrom: "Auffällig ab",
  rcGrowth: "So wächst die Datenbank", rcGrowthSub: "Zuwachs pro Tag", rcGrew: "zuletzt {now} mehr am Tag, davor {before}", rcBefore: "vorher üblich", rcNoSize: "keine Größe gespeichert", rcByEntry: "Nach Integration", rcByEntrySub: "Anteil an allen Einträgen, Antippen filtert", rcRest: "Alle übrigen", rcEvFoot: "Ereignisse kannst du hier nicht ausschließen. Ein Ausschluss wirkt für Entitäten unter „{tab}“.",
  rcHow: "Wie wird das gezählt?", rcHowText: "Ein Eintrag entsteht, wenn sich der Wert oder die Zusatzdaten (Attribute) einer Entität ändern. „Jetzt ansehen“ gilt ab {day} Einträgen am Tag oder {peak} in einer Stunde. „Bei Gelegenheit“ gilt, wenn mindestens {noNew} % ohne neuen Wert sind, jeder Eintrag im Mittel {kb} KB Zusatzdaten hat oder eine Integration mindestens {share} % der Last ausmacht.",
});
Object.assign(TEXT.en, {
  rcEntrySays: "{n} entities · {day} entries a day · load {load} %",
  rcNotUsed: "Not used anywhere",
  rcFigure: "{n} entries a day", rcSpaceDrop: "{size} unused", rcSpaceAll: "History of all entities", rcTabLoad: "What writes", rcTabSpace: "Storage space", rcTitle: "What stands out?", rcHint: "New entries a day", rcSub: "{n} new entries in 24 hours", rcSubDays: "{n} new entries in {days} days", rcSubTop: "one entity alone writes {share} %",
  rcNow: "From {day} entries a day or {hour} in one hour", rcSoon: "Without a new value, or a large share", rcGood: "Nothing to do here",
  rcPerDay: "Entries a day", rcPeak: "Busiest hour", rcNoNewCol: "Without a new value", rcEntry: "Integration", rcAllEntries: "All integrations", rcAllHints: "All hints", rcExtra: "Extra data per entry", rcUsedIn: "Used in", rcState: "History", rcEntries: "{n} entries",
  rcOnlyEntry: "Only {title}: {shown} of {total} entities. Listed are the ones that write the most.",
  rcLineStorm: "{peak} entries in the busiest hour", rcLineNoNew: "{share} % without a new value", rcLineFlood: "{kb} KB of extra data per entry",
  rcWhat: "This entity writes {n} entries a day, {share} of all.", rcWhatNoNew: "In {share} % of them the value is the same as before.",
  rcMeansNoNew: "Mostly only extra data changes. You see nothing of it in the history.", rcMeansFlood: "Each entry carries {kb} KB of extra data. That makes the database grow fast.", rcMeansStorm: "That many entries make the database large and the history slow.", rcMeansUsed: "It is used in: {what}. If it writes less often, that reacts later too.", rcMeansUnused: "Housekeeper finds nothing that uses it, and no long-term statistics. Without a history you probably miss only the chart.",
  rcExclude: "Exclude from the history", rcExcludeHint: "Shows you the text for configuration.yaml. Housekeeper does not change the file.", rcTrim: "Trim the history", rcSlower: "How often it writes is set on the device or in the integration, not in Housekeeper.", rcLook: "Look at the extra data",
  rcEntryLine: "{n} entities, {share} % of the load together", rcEntryLoad: "{share} % of the load", rcEntryWhat0: "The entities of this integration write {rows} entries a day together.", rcEntryWhat: "The {n} entities of this integration write {rows} entries a day together.", rcEntryMeans: "Often only a few entities write a lot. Look at which ones they are.", rcShowEntities: "Show entities", rcShowHint: "Shows only the entities of this integration in the list.",
  rcShareRows: "Share of the entries", rcShareLoad: "Counting the extra data", rcFrom: "Stands out from",
  rcGrowth: "How the database grows", rcGrowthSub: "Added per day", rcGrew: "lately {now} more a day, {before} before", rcBefore: "usual before", rcNoSize: "no size stored", rcByEntry: "By integration", rcByEntrySub: "Share of all entries, tap to filter", rcRest: "All others", rcEvFoot: "Events cannot be excluded here. An exclusion works for entities under “{tab}”.",
  rcHow: "How is this counted?", rcHowText: "An entry is written when the value or the extra data (attributes) of an entity change. “Look now” applies from {day} entries a day or {peak} in one hour. “When you get to it” applies when at least {noNew} % are without a new value, each entry carries {kb} KB of extra data on average, or one integration makes up at least {share} % of the load.",
});
