// ChangesNewMixin: the comparison of two scans in the shared frame (33-worklist.js): each object once, with everything that changed.
// Loading, the weekly report and the logbook are those of 16-changes.js and 63-notes.js, the scan points those of 59-scan-points.js.
const CHANGE_KINDS = [["new", "newFindings", "warn", "mdi:alert-outline"], ["status", "chState", "mute", "mdi:swap-horizontal"], ["done", "resolvedFindings", "ok", "mdi:check-circle-outline"], ["ended", "endedFindings", "mute", "mdi:help-circle-outline"], ["add", "newObjects", "mute", "mdi:plus-circle-outline"], ["gone", "removedObjects", "mute", "mdi:minus-circle-outline"]];
const CHANGE_OF = { newFindings: "new", statusChanges: "status", resolvedFindings: "done", endedFindings: "ended", newObjects: "add", removedObjects: "gone" };
const CHANGE_SCANS = 4;

class ChangesNewMixin {
  changesViewNew() {
    const tabs = [{ id: "compare", label: this.t("tabScans") }, { id: "logbook", label: this.t("logbook") }], tab = this.viewTabOf("changes", tabs, "compare"), page = { id: "changes", tab, tabs, scan: true, items: [] };
    if (tab === "logbook") return this.worklist({ ...page, body: this.logbookView() });
    // While an own point is scanned there may be nothing to compare for a moment: the comparison from before stays.
    const c = this.compare?.available ? this.compare : (this.pinDraft && this.pinPreviousCompare) || this.compare;
    if (!c) return this.worklist({ ...page, state: this.skeleton("loading") });
    const baselines = c.baselines || [], windows = this.baselineSelect(baselines), meta = this.data?.meta || {};
    if (!c.available) return this.worklist({ ...page, windows, state: `<div class="emptymsg"><ha-icon icon="mdi:history"></ha-icon>${meta.preliminary ? this.t("noBaselinePreliminary") : this.t("noBaselineOneScan", { hours: meta.scan_interval_hours || 24 })}<button class="btn primary" data-scan-point ${this.busy || this.cleanupRunning() ? 'disabled aria-busy="true"' : ""}>${this.t("scanPoint")}</button></div>` });
    const items = this.changePoints(c), parts = Object.keys(CHANGE_OF).map(key => this.changePart(c, key)), sent = parts.reduce((n, p) => n + p.items.length, 0), total = parts.reduce((n, p) => n + p.total, 0);
    const cell = (key, name, sub, tone) => ({ n: this.changePart(c, key).total, name: this.t(name), sub: this.t(sub), tone, filter: `kind|${CHANGE_OF[key]}` });
    const notes = [c.unread_objects?.total ? this.t("covUnread", { n: this.formatNumber(c.unread_objects.total) }) : "", c.new_rating ? this.t("changesNewRating") : ""].filter(Boolean);
    return this.worklist({
      ...page, items, windows, title: this.t("chHead"), hint: this.t("chHint"), empty: this.t("noChanges"), groupLabel: "chKind",
      sub: `${this.t("comparedWith")} ${this.formatDate(c.baseline_at)}`,
      headExtra: `<button type="button" class="btn" data-weekly title="${this.esc(this.t("weeklyHint"))}"><ha-icon icon="mdi:file-document-outline"></ha-icon>${this.t("weeklyBtn")}</button>`,
      cells: [cell("newFindings", "newFindings", "chNewSub", "warn"), cell("resolvedFindings", "chDone", "chDoneSub", "ok"), cell("newObjects", "newObjects", "chAddSub", "mute"), cell("removedObjects", "removedObjects", "chGoneSub", "mute")],
      filters: [
        { name: "kind", multi: true, label: "chKind", all: this.t("chAll"), options: CHANGE_KINDS.filter(([k]) => items.some(item => item.kinds.includes(k))).map(([k, label]) => [k, this.t(label)]) },
        { name: "type", multi: true, label: "sortType", all: this.t("allTypes"), options: [...new Set(items.map(item => item.type))].map(x => [x, this.t(x)]).sort((a, b) => a[1].localeCompare(b[1], this.lang)) },
      ],
      filterFns: { kind: (item, v) => item.kinds.includes(v), type: (item, v) => item.type === v },
      note: notes.map(text => `<p class="factnote">${this.esc(text)}</p>`).join(""),
      foot: total > sent ? `<div class="fxfoot"><span>${this.esc(this.t("changesCapped", { shown: this.formatNumber(sent), count: this.formatNumber(total - sent) }))}</span></div>` : "",
      side: `${this.changeScansCard(c, baselines)}${this.changeBaseCard(c, baselines)}`,
    });
  }

  changePart(c, key) { return c[key.replace(/[A-Z]/g, x => `_${x.toLowerCase()}`)] || { total: 0, items: [] }; }

  /* One point per object. Its group is the first of CHANGE_KINDS that holds for it; `kinds` names all of them, for the filters. */
  changePoints(c) {
    const found = new Map(), part = key => this.changePart(c, key).items;
    const at = (type, id, name) => { const key = `${type}:${id}`, p = found.get(key) || { key, type, oid: id, name: "", new: [], done: [], ended: [] }; p.name ||= this.findObject(key)?.name || name || ""; found.set(key, p); return p; };
    for (const [key, kind] of [["newFindings", "new"], ["resolvedFindings", "done"], ["endedFindings", "ended"]]) for (const f of part(key)) at(f.rule_id.split(".")[0], f.object_id, f.affected_object)[kind].push(f);
    for (const x of part("statusChanges")) at(x.object_type, x.object_id, x.name).status = x;
    for (const x of part("newObjects")) at(x.object_type, x.object_id, x.name).add = x;
    for (const x of part("removedObjects")) at(x.object_type, x.object_id, x.name).gone = x;
    const has = (p, kind) => (Array.isArray(p[kind]) ? p[kind].length > 0 : Boolean(p[kind]));
    return [...found.values()].map(p => {
      const kinds = CHANGE_KINDS.filter(([k]) => has(p, k)), [first, label, tone, icon] = kinds[0], worse = p.status ? this.changeRank(p.status.to) - this.changeRank(p.status.from) : 0, name = p.name || p.oid;
      const state = p.status ? `${this.t(p.status.from)} → ${this.t(p.status.to)}` : "", titles = list => [...new Set(list.map(f => this.findingTitle(f)))].join(", "), why = f => (f.reason === "unchecked" ? this.endedSourceLabel(f) : this.t({ object_removed: "endedObjectRemoved", rules_changed: "endedRules" }[f.reason] || "endedUnknown"));
      const now = p.add && !p.status ? this.findObject(p.key)?.status || p.add.status : ""; // how a new object stands today
      const line = [titles(p.new), state, p.done.length ? this.t("chDoneOf", { what: titles(p.done) }) : "", p.ended.length ? `${titles(p.ended)} (${[...new Set(p.ended.map(why))].join(", ")})` : "", now ? this.statusLabel(now) : "", first === "add" || first === "gone" ? p.oid : ""].filter(Boolean).join(" · ");
      return {
        id: p.key, type: p.type, kinds: kinds.map(([k]) => k), group: this.t(label), order: CHANGE_KINDS.findIndex(([k]) => k === first), worse, name, icon, line: this.esc(line), unit: this.t(p.type), search: `${name} ${p.oid} ${line}`,
        tone: first === "status" ? (worse > 0 ? "red" : worse < 0 ? "ok" : "mute") : tone, ...(first === "status" && worse ? { pill: this.t(worse > 0 ? "worsened" : "improved") } : {}),
        menu: () => this.rowMenuHtml(this.findObject(p.key) ? this.objectRowMenu({ key: p.key }) : []), detail: () => this.changeDetail(p, state || (now ? this.statusLabel(now) : ""), why),
      };
    }).sort((a, b) => a.order - b.order || b.worse - a.worse || a.name.localeCompare(b.name, this.lang));
  }

  changeDetail(p, state, why) {
    // A finding put aside is not in the open list: no way there.
    const listed = f => (this.data?.findings || []).find(x => (f.key ? x.key === f.key : x.rule_id === f.rule_id && x.object_id === f.object_id)), key = f => (f.ignored || listed(f)?.ignored ? "" : f.key || listed(f)?.key || ""), first = p.new.find(f => key(f)), jump = f => (key(f) ? `data-jump="findingsNav" data-jump-finding="${this.esc(key(f))}"` : "");
    const lines = (title, list, sub) => (list.length ? `<div class="fxq"><h3>${this.t(title)}</h3>${list.map(f => this.wlLine(this.findingTitle(f), sub ? sub(f) : "", "", title === "newFindings" && list.length > 1 ? jump(f) : "")).join("")}</div>` : "");
    return {
      figure: this.t(p.type), object: this.findObject(p.key) ? p.key : "",
      what: [p.new.length && !p.add ? this.t("chWhatNew") : "", p.status ? this.t("chWhatState", { from: this.esc(this.t(p.status.from)), to: this.esc(this.t(p.status.to)) }) : "", p.done.length ? this.t("chWhatDone") : "", p.ended.length ? this.t("chWhatEnded") : "", p.add ? this.t("chWhatAdd") : "", p.gone ? this.t("chWhatGone") : ""].filter(Boolean),
      action: first ? `<button type="button" class="btn primary" ${jump(first)}>${this.t("chOpenFinding")}</button><p>${this.t("hlOpenHint")}</p>` : "",
      extra: `${lines("newFindings", p.new)}${lines("resolvedFindings", p.done)}${lines("endedFindings", p.ended, why)}`,
      facts: [[this.t("chState"), this.esc(state)], [this.t("chId"), `<span class="mono">${this.esc(p.oid)}</span>`]],
    };
  }

  // Every finding of each stored scan, also the hidden ones: that is what a scan keeps.
  changeScansCard(c, baselines) {
    const scans = baselines.filter(b => !b.pinned && Number.isFinite(b.findings) && b.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)), now = c.current?.findings;
    if (!Number.isFinite(now) || scans.length < 2) return this.wlCard(this.t("chScans"), "", `<p class="factnote">${this.t("historyBuilding", { days: c.retention_days ?? 30 })}</p>`);
    const times = [...scans.map(b => Date.parse(b.at)), Date.parse(this.data?.meta?.scanned_at) || Date.now()], values = [...scans.map(b => b.findings), now], delta = now - values[0], days = Math.max(1, Math.round((times[times.length - 1] - times[0]) / 864e5));
    const lines = this.ovLines({ times, series: [{ name: "", values }], ticks: this.ovTicks(Math.max(...values)), format: v => this.formatNumber(Math.round(v)), when: t => this.shortDate(t), from: this.shortDate(times[0]), to: this.t("ovNow"), label: this.t("chScans") });
    return this.wlCard(this.t("chScans"), this.t("chScansSub"), `<div class="ovcbody">${this.ovFigure(this.tCount("chFindings", now), this.tCount("chSince", days, { d: `${delta > 0 ? "+" : delta < 0 ? "−" : "±"}${this.formatNumber(Math.abs(delta))}` }))}${lines}</div>`);
  }

  // What to compare with: the newest scans, the own points, and the form for a new one.
  changeBaseCard(c, baselines) {
    const byTime = [...baselines].sort((a, b) => Date.parse(b.at || 0) - Date.parse(a.at || 0)), scans = byTime.filter(b => !b.pinned), chosen = b => b.id === this.compareBaseline;
    const shown = this.historyAll ? scans : scans.filter((b, i) => i < CHANGE_SCANS || chosen(b));
    const row = b => {
      const line = this.wlLine(b.pinned ? this.pinLabel(b) : b.id === "previous" ? this.t("previousScan") : this.scanDay(b.at), [b.pinned ? this.t("storedPin") : "", b.pinned || b.id === "previous" ? this.formatDate(b.at) : "", this.t("historyCounts", { objects: this.formatNumber(b.objects || 0), findings: this.formatNumber(b.findings || 0) })].filter(Boolean).join(" · "), chosen(b) ? `<span class="pill blue">${this.t("chChosen")}</span>` : "", `data-baseline="${this.esc(b.id)}" aria-pressed="${chosen(b)}"`);
      return b.pinned ? `<div class="wlpin">${line}${this.rowMenuHtml([["mdi:delete-outline", "pinDelete", `data-pin-del="${this.esc(b.id)}"`]])}</div>` : line;
    };
    const more = scans.length > CHANGE_SCANS ? `<button type="button" class="fxall" data-history-all aria-expanded="${Boolean(this.historyAll)}">${this.t(this.historyAll ? "historyLess" : "showAll")}<ha-icon icon="mdi:chevron-${this.historyAll ? "up" : "down"}"></ha-icon></button>` : "";
    const pin = this.pinDraft ? this.pinEditor() : `<div class="pad"><button type="button" class="btn" data-pin-add ${this.busy || this.cleanupRunning() ? 'disabled aria-busy="true"' : ""}><ha-icon icon="mdi:pin-outline"></ha-icon>${this.t("pinSet")}</button></div>`;
    return this.wlCard(this.t("chBase"), this.t("chBaseSub", { days: c.retention_days ?? 30 }), `${pin}${byTime.filter(b => b.pinned).map(row).join("")}${shown.map(row).join("")}${more}`);
  }
}

Object.assign(TEXT.de, {
  chHead: "Was anders ist als damals", chHint: "Je Objekt eine Zeile, das Wichtigste zuerst", chKind: "Art der Änderung", chAll: "Alle Änderungen", chState: "Zustand geändert", chDone: "Behoben", chNewSub: "Neu aufgefallen", chDoneSub: "Wirklich repariert", chAddSub: "Neu dabei", chGoneSub: "Nicht mehr da",
  chDoneOf: "Behoben: {what}", chWhatNew: "Beim Vergleichsscan war das noch in Ordnung.", chWhatState: "Der Zustand hat gewechselt: {from} → {to}.", chWhatDone: "Ein Befund von damals ist behoben.", chWhatEnded: "Ein Befund von damals ist weg, ohne dass etwas repariert wurde.", chWhatAdd: "Beim Vergleichsscan gab es das noch nicht.", chWhatGone: "Das gibt es in Home Assistant nicht mehr.",
  chOpenFinding: "Befund öffnen", chId: "Kennung", chScans: "Befunde je Scan", chScansSub: "Alle, auch ausgeblendete", chFindings: "{n} Befunde", chFindings1: "1 Befund", chSince: "{d} in {n} Tagen", chSince1: "{d} in 1 Tag",
  chBase: "Womit vergleichen?", chBaseSub: "Je Tag bleibt der letzte Scan {days} Tage erhalten, eigene Punkte bleiben, bis du sie löschst", chChosen: "gewählt",
});
Object.assign(TEXT.en, {
  chHead: "What is different from then", chHint: "One line per object, the most important first", chKind: "Kind of change", chAll: "All changes", chState: "State changed", chDone: "Fixed", chNewSub: "Newly noticed", chDoneSub: "Really repaired", chAddSub: "New here", chGoneSub: "No longer there",
  chDoneOf: "Fixed: {what}", chWhatNew: "At the scan compared with this was still in order.", chWhatState: "The state changed: {from} → {to}.", chWhatDone: "A finding from then is fixed.", chWhatEnded: "A finding from then is gone although nothing was repaired.", chWhatAdd: "At the scan compared with this did not exist yet.", chWhatGone: "This no longer exists in Home Assistant.",
  chOpenFinding: "Open the finding", chId: "Identifier", chScans: "Findings per scan", chScansSub: "All of them, also hidden ones", chFindings: "{n} findings", chFindings1: "1 finding", chSince: "{d} in {n} days", chSince1: "{d} in 1 day",
  chBase: "What to compare with?", chBaseSub: "The last scan of each day is kept for {days} days, your own points stay until you delete them", chChosen: "chosen",
});
