// CheckLogNewMixin: the history in the shared frame (33-worklist.js): its days with the newest first, and what stands out beside it.
// The rows, their words, their menu and the export are those of 26-check-log.js.
class CheckLogNewMixin {
  checkLogViewNew() {
    this.ensureCheckLog();
    this.clRegisterExport();
    const log = this.checkLog, days = this.clDays || 7;
    const chips = `<span class="clwin" role="group" aria-label="${this.esc(this.t("hlSpan"))}">${CL_DAYS.map(d => `<button type="button" class="chip${days === d ? " active" : ""}" data-cl-days="${d}" aria-pressed="${days === d}">${this.t(`clDays_${d}`)}</button>`).join("")}</span>`;
    const page = { id: "checklog", tab: "list", tabs: [], refresh: "data-cl-refresh", loading: this.clLoading, at: this.loadedAt("checklog"), headExtra: chips, exportId: "checklog" };
    if (this.clError) return this.worklist({ ...page, items: [], state: `${this.notice("err", this.t("clLoadError"))}<div class="pad"><small>${this.esc(this.clError)}</small></div>` });
    if (!log) return this.worklist({ ...page, items: [], state: this.skeleton("loading") });
    const rows = this.clRows(log).sort((a, b) => Date.parse(b.e.at) - Date.parse(a.e.at)), seen = new Map();
    this._clAll = rows.map(r => {
      const base = r.e.id || [r.e.kind, r.e.at, r.e.what, r.e.domain, r.e.key].filter(Boolean).join("|"), n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      return this.clPoint(r, n > 1 ? `${base}#${n}` : base);
    });
    const items = this.clCheck ? this._clAll.filter(item => item.check === this.clCheck) : this._clAll, count = kind => items.filter(item => item.kinds.includes(kind)).length;
    const lastStart = Math.max(...rows.filter(r => r.e.kind === "start").map(r => Date.parse(r.e.at))), since = { hour: Date.now() - 36e5, today: new Date().setHours(0, 0, 0, 0), start: lastStart };
    const kinds = [["problem", "clTileProblems"], ["note", "hlNotes"], ["ok", "hlBack"], ["flap", "hlFlap"], ["start", "clTileRestarts"], ["update", "clTileUpdates"]].filter(([k]) => count(k));
    const areas = [...new Set(items.map(item => item.area))].map(a => [a, this.clAreaName(a)]).sort((a, b) => a[1].localeCompare(b[1], this.lang));
    if ((this.lv.wl_checklog_list?.sort || "rank") !== "rank") for (const item of items) item.value = `${item.group}, ${item.clock}`; // without the heads of the days
    const missing = (log.total || 0) - log.entries.length, [area, check] = (this.clCheck || "/").split("/");
    return this.worklist({
      ...page, items, title: this.t("hlTitle"), hint: this.t("hlHint"), groupLabel: "hlNewest",
      sorts: [{ key: "old", label: "hlOldest", dir: "asc", get: item => item.at }, { key: "area", label: "clColArea", dir: "asc", get: item => this.clAreaName(item.area) }],
      empty: `${this.t("clEmpty")} ${this.t("clEmptyNext", { days: log.retention_days, max: this.formatNumber(log.max_events) })}`,
      sub: this.tCount("hlSub", items.length, { days: log.days }),
      cells: [
        { n: count("problem"), name: this.t("clTileProblems"), sub: this.t("hlProblemsSub"), tone: "red", filter: "kind|problem" },
        { n: count("note"), name: this.t("hlNotes"), sub: this.t("hlNotesSub"), tone: "warn", filter: "kind|note" },
        { n: count("ok"), name: this.t("hlBack"), sub: this.t("hlBackSub"), tone: "ok", filter: "kind|ok" },
        { n: count("start"), name: this.t("clTileRestarts"), sub: this.t("hlStartsSub"), tone: "mute", filter: "kind|start" },
      ],
      filters: [
        { name: "since", label: "clColTime", all: this.t("clAllTimes"), options: ["hour", "today", ...(Number.isFinite(lastStart) ? ["start"] : [])].map(k => [k, this.t(`clSince_${k}`)]) },
        { name: "area", multi: true, label: "clColArea", all: this.t("clAllAreas"), options: areas },
        { name: "kind", multi: true, label: "clExpKind", all: this.t("hlAllKinds"), options: kinds.map(([k, label]) => [k, this.t(label)]) },
      ],
      filterFns: { since: (item, v) => since[v] !== undefined && item.at >= since[v], area: (item, v) => item.area === v, kind: (item, v) => item.kinds.includes(v) },
      note: this.clCheck ? this.filterNote([this.t("clOnlyCheckOn", { what: `${this.clAreaName(area)} · ${this.clCheckName(area, check)}` })], "data-cl-check-off") : "",
      foot: `<div class="fxfoot"><span>${missing > 0 ? `${this.esc(this.tCount("hlMissing", missing))} ` : ""}${this.t("clRetention", { days: log.retention_days, max: this.formatNumber(log.max_events) })}</span></div>`,
      side: `${this.clNotable(log)}${this.clStrips(log, "data-wl-filter=\"area|")}`,
    });
  }

  // One entry as a point. A false alarm counts neither as a problem nor as a note.
  clPoint(r, id) {
    const e = r.e, change = e.kind === "change", ups = e.updates || [], level = change && !e.dismissed ? e.to : "";
    return {
      id, at: Date.parse(e.at), area: r.area, check: change ? `${e.area}/${e.check}` : "", group: this.clDayName(e.at), icon: r.icon, tone: r.tone, value: this.clTime(e.at), clock: this.clTime(e.at), search: `${r.areaName} ${r.title} ${r.sub}`,
      kinds: [["problem", "note", "ok"].includes(level) ? level : "", change && e.flaps ? "flap" : "", e.kind === "start" ? "start" : "", e.kind === "update" || ups.length ? "update" : ""].filter(Boolean),
      name: change && r.title !== r.areaName ? `${r.areaName}: ${r.title}` : r.title, line: this.esc(r.sub || (change ? this.t("hlBefore", { level: this.t(`clLevel_${e.from}`) }) : "")),
      unit: change ? this.t(e.dismissed ? "hlFalse" : `clLevel_${e.to}`) : "", figure: [this.clTime(e.at), change ? this.t(e.dismissed ? "hlFalse" : `clLevel_${e.to}`) : ""].filter(Boolean).join(" · "), menu: () => this.clMenu(r),
      detail: () => this.clPointDetail(r, id),
    };
  }

  clPointDetail(r, id) {
    const e = r.e, change = e.kind === "change", page = CL_AREA_PAGE[e.area], pill = level => `<span class="pill ${CL_LEVEL_PILL[level] || "mute"}">${this.esc(this.t(`clLevel_${level}`))}</span>`;
    if (!change) {
      const run = e.kind === "backup_run" ? CL_AREA_PAGE.backup : "";
      const ups = e.kind === "start" ? e.updates || [] : e.kind === "update" ? [e] : [], start = e.kind === "start" && !e.gap;
      return {
        what: this.esc(e.gap ? this.clText(e) : e.kind === "config" ? this.t("hlConfig", { name: r.sub }) : start && !ups.length && e.reason !== "crash" ? this.t(`clWhy_${e.reason || "restart"}`) : e.kind === "backup_run" ? r.sub : r.title),
        facts: start ? [[this.t("hlDown"), e.down_seconds > 0 ? this.esc(this.clSpan(e.down_seconds)) : ""], [this.t("hlFirst"), typeof e.first_check_seconds === "number" ? this.esc(this.clSpan(e.first_check_seconds)) : ""], [this.t("hlAfter"), ["problem", "note"].filter(l => e.after?.[l]).map(l => `${this.formatNumber(e.after[l])}× ${this.esc(this.t(`clLevel_${l}`))}`).join(", ")]] : [],
        extra: ups.length ? `<div class="fxq"><h3>${this.t("clTileUpdates")}</h3>${ups.map(u => this.wlLine(this.t(`clUpdName_${u.what}`, { domain: u.domain || "" }), this.clText(u), "", this.clUpdateLink(u))).join("")}</div>` : "",
        action: run ? `<button type="button" class="btn" data-jump="${run}">${this.t("hlOpenBackups")}</button>` : "",
        object: r.object || "",
      };
    }
    const same = this._clAll.filter(item => item.check === `${e.area}/${e.check}`), at = same.findIndex(item => item.id === id), next = same[at - 1], others = same.filter(item => item.id !== id);
    const line = item => this.wlLine(`${item.group}, ${item.clock}`, "", `<span class="pill ${item.tone}">${this.esc(item.unit)}</span>`, `data-cl-open="${this.esc(item.id)}"`);
    return {
      what: `<span class="hlstep">${pill(e.from)}<ha-icon icon="mdi:arrow-right"></ha-icon>${pill(e.to)}</span>${e.dismissed ? ` ${this.esc(this.t("clDismissed", { reason: this.t(`clReason_${e.dismissed}`) }))}` : ""}`,
      action: page && !e.dismissed && ["problem", "note"].includes(e.to) ? `<button type="button" class="btn primary" data-jump="${page}">${this.t("clOpenCheck")}</button><p>${this.t("hlOpenHint")}</p>` : "",
      facts: [[this.t("hlMeasured"), this.esc(this.clText(e))], [this.t("hlLasted"), typeof e.lasted_seconds === "number" ? this.esc(this.clHours(e.lasted_seconds)) : ""], [this.t("hlFlap"), e.flaps ? this.esc(this.t("clFlaps", { n: e.flaps })) : ""], [this.t("hlNear"), this.esc(r.near || "")], [this.t("hlAfter"), next ? this.esc(`${next.group}, ${next.clock}: ${next.unit}`) : ""]],
      extra: others.length ? `<div class="fxq"><h3>${this.t("hlSame")}</h3>${others.slice(0, 5).map(line).join("")}</div>` : "",
    };
  }

  // What stands out in the period: what comes back, what changes often, the longest one. Nothing of it: no card.
  clNotable(log) {
    const sum = log.summary || {}, name = (area, check) => `${this.clAreaName(area)}: ${this.clCheckName(area, check)}`, pill = (text, tone) => `<span class="pill ${tone}">${this.esc(text)}</span>`, long = sum.longest_problem_seconds;
    const from = long ? log.entries.find(e => e.kind === "change" && e.from === "problem" && e.lasted_seconds === long) : null, point = from && this._clAll.find(item => item.check === `${from.area}/${from.check}` && item.at === Date.parse(from.at));
    const lines = [
      ...(log.recurring || []).slice(0, 3).map(x => this.wlLine(name(x.area, x.check), this.t("hlAgain"), pill(`${this.formatNumber(x.count)}×`, "warn"), `data-cl-check="${this.esc(`${x.area}/${x.check}`)}"`)),
      sum.flapping ? this.wlLine(this.t("hlFlap"), this.t("clTileFlappingSub"), pill(this.formatNumber(sum.flapping), "warn"), 'data-wl-filter="kind|flap"') : "",
      long ? this.wlLine(this.t("hlLongest"), point ? `${name(from.area, from.check)}, ${point.group}` : "", pill(this.clHours(long), "mute"), point ? `data-cl-open="${this.esc(point.id)}"` : "") : "",
    ].join("");
    return lines ? this.wlCard(this.t("hlNotable"), this.t("clTileChangesSub", { days: log.days }), lines) : "";
  }

  // Opens one entry, also when a filter hides it at the moment.
  clOpen(id) {
    const st = this.lv?.wl_checklog_list;
    if (!(this._wlNav || []).some(item => item.id === id) && st) { st.q = ""; st.f = {}; this.persistLv("wl_checklog_list"); }
    if (this.clCheck && this._clAll?.find(item => item.id === id)?.check !== this.clCheck) this.clCheck = "";
    this.wlShow(id);
  }
}

Object.assign(TEXT.de, {
  hlTitle: "Was sich verändert hat", hlHint: "Das Neueste zuerst", hlNewest: "Neueste", hlSpan: "Zeitraum", hlSub: "{n} Einträge in {days} Tagen", hlSub1: "1 Eintrag in {days} Tagen", hlAllKinds: "Alle Arten",
  hlProblemsSub: "Prüfungen, die schlechter wurden", hlNotes: "Hinweise", hlNotesSub: "Im Auge behalten", hlBack: "Wieder gut", hlBackSub: "Von selbst oder durch dich", hlStartsSub: "Auch nach Updates", hlFlap: "Wechselt oft", hlFalse: "Fehlalarm", hlBefore: "Vorher: {level}",
  hlMissing: "{n} ältere Einträge sind hier nicht enthalten.", hlMissing1: "1 älterer Eintrag ist hier nicht enthalten.", hlConfig: "Geändert wurde: {name}", hlDown: "War aus", hlFirst: "Erste Prüfung nach", hlAfter: "Danach", hlMeasured: "Gemessen", hlLasted: "Dauer bis hierher", hlNear: "Zusammenhang",
  hlOpenHint: "Dort steht, was zu tun ist.", hlSame: "Dieselbe Prüfung im Zeitraum", hlNotable: "Fällt auf", hlAgain: "Diese Woche immer wieder zum Problem geworden", hlLongest: "Längste Störung", hlOldest: "Älteste", hlOpenBackups: "Zu den Backups",
});
Object.assign(TEXT.en, {
  hlTitle: "What has changed", hlHint: "The newest first", hlNewest: "Newest", hlSpan: "Period", hlSub: "{n} entries in {days} days", hlSub1: "1 entry in {days} days", hlAllKinds: "All kinds",
  hlProblemsSub: "Checks that got worse", hlNotes: "Notes", hlNotesSub: "Keep an eye on them", hlBack: "Good again", hlBackSub: "By itself or thanks to you", hlStartsSub: "Also after updates", hlFlap: "Changes often", hlFalse: "False alarm", hlBefore: "Before: {level}",
  hlMissing: "{n} older entries are not included here.", hlMissing1: "1 older entry is not included here.", hlConfig: "Changed: {name}", hlDown: "Was off", hlFirst: "First check after", hlAfter: "Afterwards", hlMeasured: "Measured", hlLasted: "Lasted until then", hlNear: "Context",
  hlOpenHint: "It says there what to do.", hlSame: "The same check in this period", hlNotable: "Stands out", hlAgain: "Became a problem again and again this week", hlLongest: "Longest problem", hlOldest: "Oldest", hlOpenBackups: "Go to the backups",
});
