// ReliabilityNewMixin: Reliability in the shared frame (33-worklist.js): when each integration was away, on one time axis,
// and what went down together. The former page is in 26-reliability.js.
class ReliabilityNewMixin {
  reliabilityViewNew() {
    const r = this.reliability, u = r?.unstable || { total: 0, entities: {} }, ready = Boolean(r?.available && !r.busy && !this.relError);
    const items = ready ? this.relPoints(r) : [], todo = items.filter(item => item.level !== "good"), flapping = Object.values(u.entities || {}).some(e => e.level === "flapping");
    const tabs = [
      { id: "integrations", label: this.t("relTabIntegrations"), count: todo.length, tone: todo.some(item => item.level === "now") ? "red" : todo.length ? "warn" : "" },
      { id: "unstable", label: this.t("relTabUnstable"), count: ready ? u.total : 0, tone: flapping ? "red" : u.total ? "warn" : "" },
    ];
    const tab = this.viewTabOf("reliability", tabs, "integrations");
    const state = this.relError ? this.notice("err", this.relError) : !r ? this.skeleton("relLoading") : !r.available ? `<p class="factnote">${this.t("relNoRecorder")}</p>` : r.busy ? this.busyLines() : !r.entries.length ? `<div class="emptymsg">${this.t("relEmpty")}</div>` : "";
    const windows = [[1, "relWindow1"], [7, "relWindow7"], [30, "relWindow30"]].map(([days, key]) => `<button type="button" class="chip ${this.relWindow === days ? "active" : ""}" data-rel-window="${days}" aria-pressed="${this.relWindow === days}">${this.t(key)}</button>`).join("");
    const page = { id: "reliability", tab, tabs, windows, at: r?.computed_at ? new Date(r.computed_at * 1000).toISOString() : null, loading: this.relLoading, refresh: "data-rel-refresh", state };
    if (state) return this.worklist({ ...page, items: [], top: this.apReliabilityNote() });
    if (tab === "unstable") return this.worklist({ ...page, windows: "", body: `<div class="wlwin">${windows}</div><div class="stack">${this.unstableCard(r)}</div>` });
    const figures = r.entries.map(e => e.availability).filter(Number.isFinite), th = r.thresholds || {}, cov = r.coverage;
    const count = this.tCount("rnSub", r.entries.length), avg = figures.length ? figures.reduce((n, v) => n + v, 0) / figures.length : null;
    const coverage = cov && cov.observed_share !== null && cov.observed_share !== undefined ? this.coverageNote(this.t("relCoverage", { days: r.window_days, withData: this.formatNumber(cov.with_data), known: this.formatNumber(cov.known), share: this.formatNumber(cov.observed_share) })) : "";
    const has = { dead: e => Boolean(e.dead), outages: e => !e.dead && this.relOutages(e).n > 0, setup: e => Boolean(e.setup), joint: e => this.relJointOf(r, e.entry_id).length > 0, reauth: e => this.relStatusOf(e, "reauth"), notloaded: e => this.relStatusOf(e, "notloaded") && !this.apPausedItem(e.entry_id), cloud: e => this.relStatusOf(e, "cloud") };
    return this.worklist({
      ...page, title: this.t("rnTitle"), hint: this.t(r.joint?.length ? "rnHintJoint" : "rnHint"), items, sub: avg === null ? count : `${count}, ${this.t("rnAvg", { avg: this.sysPercent(avg) })}`,
      levels: { now: this.t("rnNow", { yellow: this.sysPercent(REL_YELLOW) }), soon: this.t("rnSoon", { green: this.sysPercent(REL_GREEN) }), good: this.t("rnGood", { green: this.sysPercent(REL_GREEN) }) },
      axis: this.relAxis(r), top: `${this.apReliabilityNote()}${this.relJointCard(r)}`,
      sorts: [
        { key: "avail", label: "relSortAvail", dir: "asc", get: item => (item.entry.dead ? -1 : item.entry.availability) },
        { key: "outages", label: "relSortOutages", dir: "desc", get: item => item.entry.shared_outages },
        { key: "setup", label: "relColSetup", dir: "desc", get: item => item.entry.setup?.count ?? 0 },
        { key: "longest", label: "relColLongest", dir: "desc", get: item => item.entry.longest_outage ?? null },
        { key: "last", label: "relColLast", dir: "desc", get: item => item.entry.last_disruption?.end ?? null },
        ...(r.comparison?.available ? [{ key: "delta", label: "relColDelta", dir: "asc", get: item => item.entry.delta ?? null }] : []),
      ],
      filters: [{ name: "state", label: "relColStatus", all: this.t("relAllStates"), options: [["dead", this.t("relOnlyDead")], ["outages", this.t("rnOutages")], ["setup", this.t("relOnlySetup")], ["joint", this.t("rnJointFilter")], ["reauth", this.t("relReauth")], ["notloaded", this.t("relStNotLoaded")], ["cloud", this.t("relLayerCloud")]].filter(([v]) => r.entries.some(has[v])) }],
      filterFns: { state: (item, v) => has[v]?.(item.entry) },
      menuRows: [this.menuItem("data-rel-compare", this.t("relCompare"), this.relCompare)],
      exporter: { name: "reliability", header: [this.t("utName"), "Domain", this.t("relSortAvail"), this.t("relSortOutages"), this.t("relColLongest")], rows: list => list.map(({ entry: e }) => [e.title, e.domain, e.availability ?? "", e.shared_outages ?? 0, e.longest_outage ?? ""]) },
      side: `${this.relAwayCard(r)}`,
      foot: `${coverage}${this.keepNote(r)}${this.howCounted("relFootnote", { days: r.window_days, share: th.shared_share_percent ?? 80, entities: th.shared_min_entities ?? 3, minutes: Math.round((th.shared_min_seconds ?? 300) / 60), green: this.formatNumber(REL_GREEN), yellow: this.formatNumber(REL_YELLOW) })}`,
    });
  }

  relSpan(r) { const end = r.end || r.computed_at || Date.now() / 1000; return [r.start || end - r.window_days * 86400, end]; }
  relJointOf(r, id) { return (r.joint || []).filter(j => j.entries.some(x => x.entry_id === id)); }
  // An integration with few entities has no shared outages; its single ones count here.
  relOutages(e) { return { n: e.period_total ?? e.shared_outages ?? 0, longest: Math.max(e.longest_outage || 0, ...(e.periods || []).map(p => p.seconds)) }; }

  relLevel(e) {
    const away = e.availability !== null && e.availability !== undefined;
    if (e.dead || e.reauth || (e.state && e.state !== "loaded" && !this.apPausedItem(e.entry_id)) || (away && e.availability < REL_YELLOW)) return "now";
    return (away && e.availability < REL_GREEN) || e.setup?.count ? "soon" : "good";
  }

  relPoints(r) {
    const rank = { now: 0, soon: 1, good: 2 };
    return r.entries.map(e => this.relPoint(r, e)).sort((a, b) => rank[a.level] - rank[b.level] || Number(Boolean(b.entry.dead)) - Number(Boolean(a.entry.dead)) || (a.entry.availability ?? 101) - (b.entry.availability ?? 101) || a.name.localeCompare(b.name, this.lang));
  }

  relPoint(r, e) {
    const level = this.relLevel(e), out = this.relOutages(e), joint = this.relJointOf(r, e.entry_id), object = this.findObject(`config_entry:${e.entry_id}`) ? `config_entry:${e.entry_id}` : "";
    const path = `data-ha-path="${this.esc(`/config/integrations/integration/${encodeURIComponent(e.domain || "")}`)}"`, notLoaded = e.state && e.state !== "loaded" && !this.apPausedItem(e.entry_id);
    const outText = out.n ? this.tCount("rnOut", out.n, { d: this.relDuration(out.longest) }) : "";
    const line = e.dead ? this.tCount("rnAllAway", e.permanent || 0) : e.reauth ? this.t("rnReauth") : notLoaded ? this.esc(this.entryStateLabel(e.state)) : out.n ? `${outText}${joint.length ? ` · ${this.t("rnTogether", { n: joint[0].entries.length - 1 })}` : ""}` : e.setup?.count ? this.t("rnSetup", { n: this.formatNumber(e.setup.count) }) : e.availability === null || e.availability === undefined ? this.t("rnNoData") : e.availability >= 100 ? this.t("rnAlways") : this.t("rnSingles");
    const names = joint.length ? joint[0].entries.filter(x => x.entry_id !== e.entry_id).map(x => this.relTitle(r, x.entry_id)).join(", ") : "", hint = this.relSetupHint(e);
    const means = level === "good" && !joint.length ? "" : e.reauth ? this.t("rnMeansReauth") : e.dead ? this.t("rnMeansDead") : names ? this.esc(this.t("rnMeansJoint", { names })) : hint ? this.t(hint, { n: e.setup.count, days: e.setup.days }) : notLoaded ? this.t("rnMeansState") : e.layer === "cloud" ? this.t("rnMeansCloud") : out.n ? this.t(e.layer === "local" ? "rnMeansLocal" : "rnMeansAway") : this.t("rnMeansSingles");
    const what = [e.dead ? this.tCount("rnWhatDead", r.window_days) : e.reauth ? this.t("rnReauth") : notLoaded ? this.t("relSetupNow", { state: this.esc(this.entryStateLabel(e.state)) }) : "", !e.dead && (outText || (!e.reauth && !notLoaded)) ? (outText || line) : ""].filter(Boolean).map(x => `${x}.`);
    const action = level === "good" ? "" : `<button type="button" class="btn primary" ${path}>${this.t(e.reauth ? "rnLogin" : "relOpenEntry")}</button><p>${this.t(e.reauth ? "rnLoginHint" : "rnOpenHint")}</p>`;
    const pause = this.apCanPause(e.entry_id, e.state) ? ["mdi:pause-circle-outline", "apSend", `data-ap-send="${this.esc(e.entry_id)}"`] : null;
    return {
      id: e.entry_id, entry: e, level, icon: "mdi:puzzle-outline", name: e.title, search: `${e.title} ${e.domain || ""}`, line: e.domain && e.domain.toLowerCase() !== String(e.title).toLowerCase() ? `${line} · ${this.esc(e.domain)}` : line, mark: this.apRowAction(e.entry_id),
      viz: this.relStripHtml(r, e, joint), value: e.dead ? this.t("rnGone") : Number.isFinite(e.availability) ? this.sysPercent2(e.availability) : "–", unit: !e.dead && out.n ? this.tCount("rnOutN", out.n) : "",
      what, means, action, chart: `<div class="fxq"><h3>${this.t("rnTitle")}</h3>${this.relStripHtml(r, e, joint)}<div class="wlaxisin">${this.relAxis(r)}</div></div>`,
      facts: [
        [this.t("rnF_entities"), this.formatNumber((e.entities || 0) + (e.permanent || 0))], [this.t("relPermanentShort"), !e.dead && e.permanent ? this.formatNumber(e.permanent) : "", true],
        [this.t("relColSetup"), e.setup ? this.relSetupCell(e.setup) : "", true], [this.t("rnF_layer"), e.layer ? this.t(`rnLayer_${e.layer}`) : ""],
        [this.t("relColDelta"), Number.isFinite(e.delta) ? `${e.delta > 0 ? "+" : e.delta < 0 ? "−" : "±"}${this.formatNumber(Math.abs(e.delta))}` : "", e.delta < 0],
      ],
      extra: `${this.relPeriodList(e)}${this.relCarriesLine(e)}`, object, menu: this.rowMenuHtml([pause, ["mdi:open-in-new", "relOpenEntry", path], object ? ["mdi:information-outline", "decOpenObject", `data-object="${this.esc(object)}"`] : null].filter(Boolean)),
    };
  }

  relTitle(r, id) { return r.entries.find(e => e.entry_id === id)?.title || id; }
  // Two digits after the point: 99.48 % must not read as the 99.5 % that is in order.
  sysPercent2(value) { return `${this.formatNumber(value)} %`; }

  // One band per integration on the axis of the page: red is away, a blue ground marks what began with others.
  relStripHtml(r, e, joint = []) {
    const [start, end] = this.relSpan(r), wide = end - start || 1, at = t => Math.max(0, Math.min(100, (100 * (t - start)) / wide)), iso = t => this.formatDate(new Date(t * 1000).toISOString());
    const bar = (tag, a, b, tip) => `<${tag} style="left:${at(a).toFixed(2)}%;width:${Math.max(0, at(b) - at(a)).toFixed(2)}%"${tip ? ` title="${this.esc(tip)}"` : ""}></${tag}>`;
    const spans = e.dead ? [{ start, end, seconds: end - start }] : e.periods || [], out = this.relOutages(e);
    const label = e.dead ? this.tCount("rnWhatDead", r.window_days) : out.n ? this.tCount("rnOut", out.n, { d: this.relDuration(out.longest) }) : this.t("rnNoOut");
    return `<span class="fxstrip wlstrip" role="img" aria-label="${this.esc(label)}">${joint.map(j => bar("u", j.start, j.end)).join("")}${spans.map(p => bar("i", p.start, p.end, `${iso(p.start)} · ${this.relDuration(p.seconds)}`)).join("")}</span>`;
  }

  // Midnights (or every sixth hour of a single day) as marks of the shared axis.
  relAxis(r) {
    const [start, end] = this.relSpan(r), days = r.window_days, marks = [], d = new Date(start * 1000);
    if (days === 1) d.setHours(d.getHours() + 1, 0, 0, 0); else d.setHours(24, 0, 0, 0);
    for (let n = 0; d.getTime() / 1000 < end && n < 40; n += 1) {
      if (days === 1 ? d.getHours() % 6 === 0 : days === 7 || n % 7 === 0) marks.push(new Date(d));
      if (days === 1) d.setHours(d.getHours() + 1); else d.setDate(d.getDate() + 1);
    }
    const text = m => (days === 1 ? this.formatter("rnhour", lang => new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" })).format(m) : days === 7 ? this.formatter("rnday", lang => new Intl.DateTimeFormat(lang, { weekday: "short" })).format(m) : this.shortDate(m));
    return `<span class="wlticks">${marks.map(m => [m, (100 * (m.getTime() / 1000 - start)) / (end - start || 1)]).filter(([, x]) => x <= 94).map(([m, x]) => `<small style="left:${x.toFixed(2)}%">${this.esc(text(m))}</small>`).join("")}</span>`;
  }

  relPeriodList(e) {
    const list = e.periods || [], total = e.period_total ?? list.length;
    if (!list.length || e.dead) return "";
    const more = total > list.length ? `<p class="factnote">${this.t("relPeriodsMore", { shown: this.formatNumber(list.length), total: this.formatNumber(total) })}</p>` : "";
    return `<div class="fxq"><h3>${this.t("relPeriods", { n: this.formatNumber(total) })}</h3><dl class="wlfacts">${list.map(p => `<dt>${this.esc(this.formatDate(new Date(p.start * 1000).toISOString()))}</dt><dd>${this.esc(this.relDuration(p.seconds))}</dd>`).join("")}</dl>${more}</div>`;
  }

  // Said as an observation with a place to look first, never as the cause.
  relJointCard(r) {
    const last = r.joint?.[0];
    if (!last) return "";
    const rows = last.entries.map(x => r.entries.find(e => e.entry_id === x.entry_id)).filter(Boolean), cloud = rows.length > 0 && rows.every(e => e.layer === "cloud"), n = r.joint.length;
    const names = last.entries.map(x => `${this.relTitle(r, x.entry_id)} (${this.relDuration(x.seconds)})`).join(", ");
    return `<section class="panel wlnote"><span class="tile warn"><ha-icon icon="mdi:lan-disconnect"></ha-icon></span><div><h2>${this.t("rnJoint", { n: this.formatNumber(last.entries.length) })}</h2><p>${this.esc(this.formatDate(new Date(last.start * 1000).toISOString()))}: ${this.esc(names)}. ${this.t(cloud ? "rnJointCloud" : "rnJointLocal")}${n > 1 ? ` ${this.t("rnJointMore", { n: this.formatNumber(n) })}` : ""}</p></div></section>`;
  }

  relAwayCard(r) {
    const sums = r.entries.filter(e => !e.dead).map(e => [e, (e.days || []).reduce((n, d) => n + d.seconds, 0)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]), dead = r.entries.filter(e => e.dead).length;
    if (!sums.length) return "";
    const tone = { now: "red", soon: "warn" };
    return this.wlCard(this.t("rnAway"), this.t("rnAwaySub", { window: this.t(`relWindow${r.window_days}`) }), `${sums.slice(0, 6).map(([e, s]) => this.wlBy(e.title, this.relDuration(s), (100 * s) / sums[0][1], tone[this.relLevel(e)] || "")).join("")}${dead ? `<p class="factnote">${this.tCount("rnAwayDead", dead)}</p>` : ""}`);
  }
}

Object.assign(TEXT.de, {
  rnTitle: "Wann war was weg?", rnHint: "Rot heißt: nicht erreichbar", rnHintJoint: "Rot heißt: nicht erreichbar. Blau hinterlegt: zusammen mit anderen", rnSub: "{n} Integrationen", rnSub1: "1 Integration", rnAvg: "im Schnitt {avg} erreichbar",
  rnNow: "Dauerhaft weg oder unter {yellow}", rnSoon: "Kurze Aussetzer, unter {green}", rnGood: "Mindestens {green} erreichbar", rnGone: "Weg", rnOutages: "Mit Ausfällen", rnJointFilter: "Gemeinsam mit anderen",
  rnOut: "{n} Ausfälle, der längste {d}", rnOut1: "1 Ausfall, {d}", rnOutN: "{n} Ausfälle", rnOutN1: "1 Ausfall", rnNoOut: "Kein Ausfall", rnAllAway: "Alle {n} Entitäten weg", rnAllAway1: "Die einzige Entität ist weg", rnReauth: "Verlangt eine neue Anmeldung", rnTogether: "zusammen mit {n} anderen", rnSetup: "Einrichtung {n}-mal gescheitert",
  rnNoData: "Noch keine Daten", rnAlways: "Durchgehend erreichbar", rnSingles: "Nur einzelne Entitäten waren kurz weg", rnWhatDead: "War in den letzten {n} Tagen nie erreichbar", rnWhatDead1: "War in den letzten 24 Stunden nie erreichbar",
  rnMeansReauth: "Von selbst wird das nicht wieder gut: Erst nach der Anmeldung kommen wieder Daten.", rnMeansDead: "Vielleicht ist das Gerät nur ausgeschaltet. Sieh zuerst dort nach: Hat es Strom und Netz? Brauchst du die Integration nicht mehr, kannst du sie entfernen.", rnMeansJoint: "Der Ausfall begann zusammen mit {names}. Das spricht eher für eine gemeinsame Ursache als für diese Integration.", rnMeansState: "Solange sie nicht geladen ist, liefert sie keine Daten.",
  rnMeansCloud: "Die Integration hängt an einem Dienst im Internet. Vielleicht war er oder deine Internetverbindung kurz nicht erreichbar.", rnMeansAway: "Alles, was davon abhängt, hatte in dieser Zeit keine Werte. Sieh nach, ob das Gerät oder der Dienst dahinter erreichbar ist.", rnMeansLocal: "Alles, was davon abhängt, hatte in dieser Zeit keine Werte. Sieh zuerst nach Strom und Netz des Geräts.", rnMeansSingles: "Die Integration selbst lief. Einzelne Geräte waren zeitweise nicht erreichbar.",
  rnLogin: "Neu anmelden", rnLoginHint: "Öffnet die Integration in Home Assistant. Dort meldest du dich an.", rnOpenHint: "Öffnet die Integration in Home Assistant.", rnF_entities: "Entitäten", relPermanentShort: "Davon dauerhaft weg", rnF_layer: "Hängt vermutlich ab von", rnLayer_cloud: "Dienst im Internet", rnLayer_local: "Gerät im Heimnetz",
  rnJoint: "{n} Integrationen fielen zur selben Minute aus", rnJointCloud: "Alle hängen an Diensten im Internet. Sieh zuerst nach der Internetverbindung.", rnJointLocal: "Sieh zuerst nach Netz und Strom.", rnJointMore: "Im Zeitraum kam das {n}-mal vor.",
  rnAway: "Wie lange weg?", rnAwaySub: "Summe der Ausfälle, {window}", rnAwayDead: "Ohne die {n} Integrationen, die ganz weg waren.", rnAwayDead1: "Ohne die Integration, die ganz weg war.",
});
Object.assign(TEXT.en, {
  rnTitle: "When was what away?", rnHint: "Red means: not available", rnHintJoint: "Red means: not available. Blue ground: together with others", rnSub: "{n} integrations", rnSub1: "1 integration", rnAvg: "available {avg} of the time on average",
  rnNow: "Gone for good or below {yellow}", rnSoon: "Short gaps, below {green}", rnGood: "Available at least {green}", rnGone: "Gone", rnOutages: "With outages", rnJointFilter: "Together with others",
  rnOut: "{n} outages, the longest {d}", rnOut1: "1 outage, {d}", rnOutN: "{n} outages", rnOutN1: "1 outage", rnNoOut: "No outage", rnAllAway: "All {n} entities are gone", rnAllAway1: "Its only entity is gone", rnReauth: "Asks for a new login", rnTogether: "together with {n} others", rnSetup: "Setup failed {n} times",
  rnNoData: "No data yet", rnAlways: "Available all the time", rnSingles: "Only single entities were away for a while", rnWhatDead: "Was never available in the last {n} days", rnWhatDead1: "Was never available in the last 24 hours",
  rnMeansReauth: "This does not mend itself: data comes back only after you log in.", rnMeansDead: "Maybe the device is only switched off. Look there first: does it have power and network? If you no longer need the integration, you can remove it.", rnMeansJoint: "The outage began together with {names}. That points to a common cause rather than to this integration.", rnMeansState: "While it is not loaded, it delivers no data.",
  rnMeansCloud: "The integration depends on a service on the internet. Maybe that or your internet connection was away for a while.", rnMeansAway: "Everything that depends on it had no values during that time. Check whether the device or service behind it can be reached.", rnMeansLocal: "Everything that depends on it had no values during that time. Look at power and network of the device first.", rnMeansSingles: "The integration itself was running. Single devices were away for a while.",
  rnLogin: "Log in again", rnLoginHint: "Opens the integration in Home Assistant. You log in there.", rnOpenHint: "Opens the integration in Home Assistant.", rnF_entities: "Entities", relPermanentShort: "Of these gone for good", rnF_layer: "Probably depends on", rnLayer_cloud: "a service on the internet", rnLayer_local: "a device in your network",
  rnJoint: "{n} integrations went down in the same minute", rnJointCloud: "All of them depend on services on the internet. Look at the internet connection first.", rnJointLocal: "Look at network and power first.", rnJointMore: "This happened {n} times in the period.",
  rnAway: "Away for how long?", rnAwaySub: "Sum of the outages, {window}", rnAwayDead: "Without the {n} integrations that were gone all the time.", rnAwayDead1: "Without the integration that was gone all the time.",
});
