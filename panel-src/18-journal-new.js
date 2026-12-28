// JournalNewMixin: the plans of the journal in the shared frame (33-worklist.js), said in words: what waits, what is watched, what is done.
// Two other tabs are in 18-journal-tabs-new.js; merging and deleting are in 18-cleanup.js, the page of one plan as well.
const PLAN_STEPS = ["you", "watch", "done"], PLAN_MONTHS = 6;
const PLAN_KIND_AS = { repair_range: "repair_counter" };
const PLAN_ICON = { disable_entity: "mdi:archive-clock-outline", disable_device: "mdi:archive-clock-outline", replace_references: "mdi:swap-horizontal-variant", migrate_meter: "mdi:counter", repair_counter: "mdi:chart-line", rename_entity: "mdi:form-textbox", refactor_automation: "mdi:robot-outline", add_label: "mdi:label-outline", set_area: "mdi:texture-box", reload_integration: "mdi:refresh", purge_statistics: "mdi:database-remove-outline", trim_history: "mdi:database-remove-outline" };

class JournalNewMixin {
  // Who has the next move: the person (a preview, a setback), Housekeeper (it runs, or is watched), or nobody.
  planStep(plan) {
    if (this.isOpenPreview(plan) || this.followupState(plan) === "regression") return "you";
    return ["backup", "running"].includes(plan.status) || this.followupState(plan) === "watching" ? "watch" : "done";
  }

  // The kinds of a plan by their number, the most frequent first; null when an older server does not name them.
  planKinds(plan) {
    if (!plan.kind_counts) return null;
    const count = new Map();
    for (const [kind, n] of Object.entries(plan.kind_counts)) { const as = PLAN_KIND_AS[kind] || kind; count.set(as, (count.get(as) || 0) + n); }
    return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  // "2 entities disabled", "Disable 3 entities": what was done, or what is meant to be done.
  planTitle(plan) {
    const kinds = this.planKinds(plan), ahead = this.isOpenPreview(plan) || ["backup", "running"].includes(plan.status);
    if (!kinds) return this.t("jrnOld", { date: this.formatDate(plan.created_at) });
    if (!kinds.length) return this.t("jrnNothing");
    const say = ([kind, n]) => { const key = `jrn${ahead ? "Plan" : "Done"}_`; return this.tCount(TEXT.en[key + kind] ? key + kind : `${key}other`, n); };
    const text = kinds.length === 1 ? say(kinds[0]) : kinds.length === 2 ? this.t("jrnPair", { a: say(kinds[0]), b: say(kinds[1]) }) : this.t("jrnMore", { a: say(kinds[0]) });
    return plan.status === "undone" ? this.t("jrnUndone", { a: text }) : plan.status === "partially_undone" ? this.t("jrnPartUndone", { a: text }) : text;
  }

  journalViewNew() {
    this.ensureJournal();
    const plans = this.journal || [], removed = this.removed || [], purges = this.purges || [], num = n => this.formatNumber(n);
    const items = plans.map(plan => this.planPoint(plan)).sort((a, b) => PLAN_STEPS.indexOf(a.step) - PLAN_STEPS.indexOf(b.step) || (b.tone === "red") - (a.tone === "red") || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)), n = step => items.filter(item => item.step === step).length;
    const tabs = [{ id: "plans", label: this.t("journalPlans"), count: n("you"), tone: "warn" }, { id: "devices", label: this.t("lifeRemovedTab"), count: removed.length, tone: "mute" }, { id: "activity", label: this.t("actTab"), count: this.activityState?.total, tone: "mute" }, ...(purges.length ? [{ id: "purges", label: this.t("cleanupTabPurges"), count: purges.length, tone: "mute" }] : [])];
    const tab = this.viewTabOf("journal", tabs, "plans"), top = `${this.planHeader()}${this.mergeNote && tab === "plans" ? this.notice("info", this.mergeNote) : ""}`;
    const page = { id: "journal", tab, tabs, refresh: "data-journal-refresh", at: this.loadedAt("journal"), loading: this.journal === null, top, alert: top, items: [] };
    if (this.journalError) return this.worklist({ ...page, state: this.notice("err", this.journalError) });
    if (tab === "devices") return this.goneListNew(page);
    if (tab === "activity") return this.activityListNew(page);
    if (tab !== "plans") return this.worklist({ ...page, body: this.purgeJournalCard() });
    if (this.journal === null) return this.worklist({ ...page, state: this.skeleton("loading") });
    const side = `${this.planMonthsCard(plans)}${this.planGoneCard(removed)}`;
    if (!plans.length) return this.worklist({ ...page, side, body: `<div class="panel"><div class="emptymsg mute"><ha-icon icon="mdi:clipboard-text-outline"></ha-icon><strong>${this.t("journalEmpty")}</strong>${this.t("journalEmptyNext")}<button type="button" class="btn" data-jump="repair">${this.t("repair")}</button></div></div>` });
    // What ran since, or is gone, cannot stay picked.
    const free = new Set(plans.filter(p => this.mergeable(p)).map(p => p.plan_id));
    if (this.mergeSel) for (const id of [...this.mergeSel]) if (!free.has(id)) this.mergeSel.delete(id);
    const picked = this.mergeSel?.size || 0, list = this.selOnlyOn("journal", picked) ? items.filter(item => this.mergeSel.has(item.id)) : items;
    const options = (get, label) => [...new Set(items.flatMap(get))].filter(Boolean).map(x => [x, label(x)]).sort((a, b) => a[1].localeCompare(b[1], this.lang)), some = list => (list.length > 1 ? list : []);
    return this.worklist({
      ...page, items: list, side, title: this.t("jrnTitle"), hint: this.t("jrnHint"), groupLabel: "sortStatus", sub: n("you") ? this.tCount("jrnSub", n("you")) : this.t("jrnSub0"),
      cells: PLAN_STEPS.map(step => ({ n: n(step), name: this.t(`jrn_${step}`), sub: this.t(`jrnSub_${step}`), tone: { you: n("you") ? "warn" : "ok", watch: "mute", done: "ok" }[step], filter: `step|${step}` })),
      filters: [
        { name: "kind", label: "jrnKind", all: this.t("jrnAllKinds"), multi: true, options: some(options(item => item.kinds, k => (TEXT.en[`actKind_${k}`] ? this.t(`actKind_${k}`) : k))) },
        { name: "status", label: "sortStatus", all: this.t("journalAllStatus"), multi: true, options: some(options(item => [item.status], x => this.t(`plan_status_${x}`))) },
        { name: "follow", label: "journalColFollow", all: this.t("journalAllFollow"), multi: true, options: options(item => [item.follow], x => this.t(`fu_${x}`)) },
        { name: "origin", label: "sortKind", all: this.t("journalAllOrigin"), multi: true, options: plans.some(p => p.via === "mcp") ? [["ai_open", this.t("journalOriginAiOpen")], ["ai", this.t("journalOriginAi")], ["panel", this.t("journalOriginPanel")]] : [] },
      ],
      filterFns: { step: (item, v) => item.step === v, kind: (item, v) => item.kinds.includes(v), status: (item, v) => item.status === v, follow: (item, v) => item.follow === v, origin: (item, v) => (v === "panel" ? item.plan.via !== "mcp" : v === "ai" ? item.plan.via === "mcp" : this.aiProposal(item.plan)) },
      sorts: [{ key: "date", label: "journalColDate", dir: "desc", get: item => item.date }, { key: "count", label: "jrnCount", dir: "desc", get: item => item.count }],
      picking: picked > 0, bulk: free.size ? shown => this.planBar(picked, num, shown) : undefined,
    });
  }

  planBar(picked, num, shown) {
    const all = this.selTools("journal", picked, "data-merge-clear", this.wlPickAll(shown, item => this.mergeSel?.has(item.id), item => (this.mergeSel ||= new Set()).add(item.id)));
    return `<div class="toolbar${picked ? "" : " nosel"}">${all}<span class="toolgap"></span>${picked ? `<button type="button" class="btn" data-merge ${picked >= 2 && picked <= 10 && !this.cleanupBusy ? "" : "disabled"}${picked > 10 ? ` title="${this.esc(this.t("mergeTooMany"))}"` : ""}>${this.t("mergeButton", { count: num(picked) })}</button><button type="button" class="btn dangersoft" data-merge-delete ${this.cleanupBusy ? "disabled" : ""}>${this.t("deleteSelectedPlans", { count: num(picked) })}</button>` : `<small class="u-dim">${this.t("jrnPick")}</small>`}</div>`;
  }

  planPoint(plan) {
    const id = plan.plan_id, step = this.planStep(plan), follow = this.followupState(plan), status = plan.status || "dry_run", open = this.isOpenPreview(plan), stale = this.planStale(plan), kinds = this.planKinds(plan) || [];
    const names = plan.names || (plan.objects || []).slice(0, 5).map(x => this.findObject(`entity:${x}`)?.name || x), title = this.planTitle(plan), short = ["partial", "aborted", "partially_undone"].includes(status);
    const total = plan.summary?.total ?? 0, done = plan.done_count ?? 0, count = kinds.reduce((sum, [, n]) => sum + n, 0) || Math.max(done, (plan.objects || []).length, open ? total : 0);
    const say = follow === "regression" ? this.t("jrnSayBack") : open ? this.t(stale ? "planStale" : plan.via === "mcp" ? "jrnSayAi" : "jrnSayOpen") : status === "partial" ? this.t("jrnSayPart", { n: this.formatNumber(done), total: this.formatNumber(total) }) : short || step === "watch" ? (follow === "watching" ? this.t("fu_watching") : this.t(`plan_status_${status}`)) : "";
    const shown = names.slice(0, 2).join(", ") + (count > 2 && names.length ? ` +${this.formatNumber(count - Math.min(2, names.length))}` : "");
    const tail = plan.kind_counts ? shown : this.t("planSummary", { total, ok: plan.summary?.ok ?? 0, review: plan.summary?.review ?? 0, blocked: plan.summary?.blocked ?? 0 });
    return {
      id, plan, step, group: this.t(`jrn_${step}`), status, follow, kinds: kinds.map(([kind]) => kind), count, date: plan.created_at || "", icon: kinds.length === 1 ? PLAN_ICON[kinds[0][0]] || "mdi:delete-outline" : "mdi:clipboard-text-clock-outline",
      tone: follow === "regression" ? "red" : step === "you" || short ? "warn" : step === "watch" ? "mute" : "ok", name: title, search: `${title} ${names.join(" ")} ${(plan.objects || []).join(" ")} ${this.formatDate(plan.created_at)}`,
      line: this.esc([say, tail].filter(Boolean).join(" · ")), value: this.relTime(plan.finished_at || plan.created_at),
      box: this.mergeable(plan) ? `<input type="checkbox" class="selbox" data-merge-sel="${this.esc(id)}" ${this.mergeSel?.has(id) ? "checked" : ""} aria-label="${this.esc(title)}">` : "",
      menu: () => this.rowMenuHtml([
        ["mdi:open-in-new", "jrnGo", `data-plan-open="${this.esc(id)}"`],
        stale ? ["mdi:refresh", "jrnGoAgain", `data-plan-renew="${this.esc(id)}"`] : null,
        follow === "regression" ? ["mdi:check", "fuMarkDone", `data-followup-done="${this.esc(id)}"`] : null,
        this.mergeable(plan) ? ["mdi:delete-outline", "deletePlan", `data-plan-delete="${this.esc(id)}"`] : null,
      ].filter(Boolean)),
      detail: () => this.planPointDetail(plan, { id, follow, status, open, stale, names, count, done, total }),
    };
  }

  planPointDetail(plan, { id, follow, status, open, stale, names, count, done, total }) {
    const n = x => this.formatNumber(x), since = follow === "regression" ? this.planSince(plan) : null;
    const what = follow === "regression" ? this.t("jrnBack") : open ? this.t(plan.via === "mcp" ? "jrnOpenAi" : "jrnOpen") : status === "running" ? this.t("jrnRunning") : status === "backup" ? this.t("jrnBackup") : status === "partial" ? this.t("jrnPart", { n: n(done), total: n(total) }) : status === "aborted" ? this.t("jrnStopped")
      : status === "undone" ? this.t("jrnUndoneWhat") : status === "partially_undone" ? this.t("jrnPartUndoneWhat") : follow === "watching" ? this.t("jrnWatching") : follow === "clean" ? this.t("jrnClean") : follow === "acknowledged" ? this.t("jrnAck") : this.t("jrnDoneWhat");
    const means = follow === "regression" ? this.t("jrnBackMeans") : stale ? this.t("planStaleHint") : open ? this.t("jrnOpenMeans") : ["partial", "aborted"].includes(status) ? this.t("jrnWhy") : "";
    const undone = status === "undone", until = follow === "watching" && plan.followup_until ? this.esc(this.formatDate(plan.followup_until)) : "";
    const found = !since || since.list?.length === 0 ? "" : `<div class="fxq"><h3>${this.t("jrnBackList")}</h3>${since.error ? `<p>${this.esc(this.t("jrnBackFail", { error: since.error }))}</p>` : !since.list ? this.skeleton("loading") : since.list.map(x => { const key = this.keyOfId(x.object_id), label = `fu_class_${x.classification}`; return this.wlLine((key && this.findObject(key).name) || x.object_id, this.t(TEXT.en[label] ? label : x.classification), "", key ? `data-object="${this.esc(key)}"` : ""); }).join("")}</div>`;
    const touched = names.length ? `<div class="fxq"><h3>${this.t("jrnTouched")}</h3>${names.map(name => this.wlLine(name, "")).join("")}${count > names.length ? `<p>${this.t("fxMoreN", { n: n(count - names.length) })}</p>` : ""}</div>` : "";
    return {
      what: this.esc(what), means: this.esc(means),
      action: stale ? `<button type="button" class="btn primary" data-plan-renew="${this.esc(id)}" ${this.cleanupBusy ? "disabled" : ""}>${this.t("jrnGoAgain")}</button>` : `<button type="button" class="btn primary" data-plan-open="${this.esc(id)}">${this.t("jrnGo")}</button>`,
      facts: [[this.t(open ? "jrnMadeAt" : "jrnRanAt"), this.esc(this.formatDate(open ? plan.created_at : plan.finished_at || plan.created_at))], [this.t("fuUntil"), until], [this.t("jrnBy"), this.t(plan.via === "mcp" ? "viaMcp" : "jrnByYou")], [this.t("jrnUndo"), open ? "" : `${this.t(undone ? "jrnAlready" : plan.undoable ? "jrnYes" : "jrnNo")}${plan.file_snapshot_dropped && !undone ? `. ${this.esc(this.t("snapshotDropped"))}` : ""}`]],
      extra: `${found}${touched}`,
    };
  }

  // The key of an object that is only named by its id; "" when it is gone.
  keyOfId(id) { return ["entity", "automation", "script", "scene", "device", "config_entry", "dashboard"].map(type => `${type}:${id}`).find(key => this.findObject(key)) || ""; }

  // What failed since a plan is only in the plan itself: read once for each scan, when its entry is opened.
  planSince(plan) {
    const key = `${plan.plan_id}|${this.data?.meta?.scanned_at || ""}`, all = (this._planSince ||= {});
    if (all[key]) return all[key];
    const state = (all[key] = { list: null, error: "" });
    this.defer(async () => {
      try { state.list = (await this._hass.callWS({ type: "ha_housekeeper/plan_detail", plan_id: plan.plan_id })).followup?.new || []; } catch (err) { state.error = this.errText(err); }
      if (this.view === "journal") this.render();
    }, 0);
    return state;
  }

  planMonthsCard(plans) {
    const now = new Date(), months = Array.from({ length: PLAN_MONTHS }, (_, i) => ({ at: new Date(now.getFullYear(), now.getMonth() - PLAN_MONTHS + 1 + i, 1), n: 0 }));
    for (const p of plans) { const at = p.finished_at && p.status !== "undone" ? new Date(p.finished_at) : null, month = at && months.find(m => m.at.getFullYear() === at.getFullYear() && m.at.getMonth() === at.getMonth()); if (month) month.n += p.done_count || 0; }
    const sum = months.reduce((n, m) => n + m.n, 0), max = Math.max(1, ...months.map(m => m.n));
    if (!sum) return "";
    const figure = this.ovFigure(this.tCount("jrnObjects", sum), this.t("jrnHalfYear")), word = (m, month) => this.formatter(`jrn${month}`, lang => new Intl.DateTimeFormat(lang, { month })).format(m.at);
    const say = m => `${word(m, "long")}: ${this.tCount("jrnObjects", m.n)}`;
    const chart = months.filter(m => m.n).length < 2 ? "" : `<div class="cx" role="img" aria-label="${this.esc(months.map(say).join(", "))}"><div class="cx-plot">${[[0, max], [100, 0]].map(([top, v]) => `<span class="cx-grid" style="top:${top}%"><small>${this.formatNumber(v)}</small></span>`).join("")}<div class="cx-bars even">${months.map(m => `<span style="height:${((100 * m.n) / max).toFixed(1)}%"></span>`).join("")}</div>${this.ovHits(months.map((m, i) => [(100 * i) / PLAN_MONTHS, (100 * (i + 1)) / PLAN_MONTHS, say(m)]))}</div><div class="cx-x even">${months.map(m => `<span>${this.esc(word(m, "short"))}</span>`).join("")}</div></div>`;
    return this.wlCard(this.t("jrnMonths"), this.t("jrnMonthsSub"), `<div class="ovcbody">${figure}${chart}</div>`);
  }

  planGoneCard(removed) {
    const gone = removed.filter(d => !this.goneBack(d)).sort((a, b) => (a.at < b.at ? 1 : -1));
    if (!gone.length) return "";
    return this.wlCard(this.t("jrnGone"), this.t("jrnGoneSub"), `${gone.slice(0, 3).map(d => this.wlLine(d.name || d.object_id, this.t(`goneKind_${d.kind}`), `<small>${this.esc(this.relTime(d.at))}</small>`)).join("")}<button type="button" class="fxall" data-jump="journal" data-jump-tab="devices">${this.t("jrnGoneAll", { n: this.formatNumber(removed.length) })}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`);
  }
}

Object.assign(TEXT.de, {
  jrnDone_replace_references: "Verweise auf {n} Entitäten ersetzt", jrnDone_replace_references1: "Verweise auf 1 Entität ersetzt", jrnPlan_replace_references: "Verweise auf {n} Entitäten ersetzen", jrnPlan_replace_references1: "Verweise auf 1 Entität ersetzen",
  jrnDone_trim_history: "Verlauf von {n} Entitäten gekürzt", jrnDone_trim_history1: "Verlauf von 1 Entität gekürzt", jrnPlan_trim_history: "Verlauf von {n} Entitäten kürzen", jrnPlan_trim_history1: "Verlauf von 1 Entität kürzen",
  jrnDone_add_label: "Label bei {n} Entitäten ergänzt", jrnDone_add_label1: "Label bei 1 Entität ergänzt", jrnPlan_add_label: "Label bei {n} Entitäten ergänzen", jrnPlan_add_label1: "Label bei 1 Entität ergänzen",
  jrnDone_set_area: "Bereich bei {n} Objekten gesetzt", jrnDone_set_area1: "Bereich bei 1 Objekt gesetzt", jrnPlan_set_area: "Bereich bei {n} Objekten setzen", jrnPlan_set_area1: "Bereich bei 1 Objekt setzen",
  jrnDone_set_exposure: "Freigabe von {n} Entitäten geändert", jrnDone_set_exposure1: "Freigabe von 1 Entität geändert", jrnPlan_set_exposure: "Freigabe von {n} Entitäten ändern", jrnPlan_set_exposure1: "Freigabe von 1 Entität ändern",
  jrnDone_set_expose_new: "Automatische Freigabe bei {n} Assistenten abgeschaltet", jrnDone_set_expose_new1: "Automatische Freigabe bei 1 Assistenten abgeschaltet", jrnPlan_set_expose_new: "Automatische Freigabe bei {n} Assistenten abschalten", jrnPlan_set_expose_new1: "Automatische Freigabe bei 1 Assistenten abschalten",
  jrnDone_other: "{n} Änderungen", jrnDone_other1: "1 Änderung", jrnPlan_other: "{n} Änderungen vorbereitet", jrnPlan_other1: "1 Änderung vorbereitet",
  jrnDone_disable_entity: "{n} Entitäten deaktiviert", jrnDone_disable_entity1: "1 Entität deaktiviert", jrnPlan_disable_entity: "{n} Entitäten deaktivieren", jrnPlan_disable_entity1: "1 Entität deaktivieren",
  jrnDone_remove_entity: "{n} Entitäten entfernt", jrnDone_remove_entity1: "1 Entität entfernt", jrnPlan_remove_entity: "{n} Entitäten entfernen", jrnPlan_remove_entity1: "1 Entität entfernen",
  jrnDone_disable_device: "{n} Geräte deaktiviert", jrnDone_disable_device1: "1 Gerät deaktiviert", jrnPlan_disable_device: "{n} Geräte deaktivieren", jrnPlan_disable_device1: "1 Gerät deaktivieren",
  jrnDone_remove_device: "{n} Geräte entfernt", jrnDone_remove_device1: "1 Gerät entfernt", jrnPlan_remove_device: "{n} Geräte entfernen", jrnPlan_remove_device1: "1 Gerät entfernen",
  jrnDone_forget_device: "{n} Geräte vergessen", jrnDone_forget_device1: "1 Gerät vergessen", jrnPlan_forget_device: "{n} Geräte vergessen", jrnPlan_forget_device1: "1 Gerät vergessen",
  jrnDone_rename_entity: "{n} Entitäten umbenannt", jrnDone_rename_entity1: "1 Entität umbenannt", jrnPlan_rename_entity: "{n} Entitäten umbenennen", jrnPlan_rename_entity1: "1 Entität umbenennen",
  jrnDone_migrate_meter: "{n} Zähler gewechselt", jrnDone_migrate_meter1: "1 Zähler gewechselt", jrnPlan_migrate_meter: "{n} Zähler wechseln", jrnPlan_migrate_meter1: "1 Zähler wechseln",
  jrnDone_purge_statistics: "{n} Statistiken gelöscht", jrnDone_purge_statistics1: "1 Statistik gelöscht", jrnPlan_purge_statistics: "{n} Statistiken löschen", jrnPlan_purge_statistics1: "1 Statistik löschen",
  jrnDone_delete_backup: "{n} Backups gelöscht", jrnDone_delete_backup1: "1 Backup gelöscht", jrnPlan_delete_backup: "{n} Backups löschen", jrnPlan_delete_backup1: "1 Backup löschen",
  jrnDone_delete_automation: "{n} Automationen gelöscht", jrnDone_delete_automation1: "1 Automation gelöscht", jrnPlan_delete_automation: "{n} Automationen löschen", jrnPlan_delete_automation1: "1 Automation löschen",
  jrnDone_refactor_automation: "{n} Automationen umgebaut", jrnDone_refactor_automation1: "1 Automation umgebaut", jrnPlan_refactor_automation: "{n} Automationen umbauen", jrnPlan_refactor_automation1: "1 Automation umbauen",
  jrnDone_repair_counter: "{n} Sensoren berichtigt", jrnDone_repair_counter1: "1 Sensor berichtigt", jrnPlan_repair_counter: "{n} Sensoren berichtigen", jrnPlan_repair_counter1: "1 Sensor berichtigen",
  jrnDone_set_entity_state: "{n} Entitäten umgestellt", jrnDone_set_entity_state1: "1 Entität umgestellt", jrnPlan_set_entity_state: "{n} Entitäten umstellen", jrnPlan_set_entity_state1: "1 Entität umstellen",
  jrnDone_remove_resource: "{n} Karten-Ressourcen entfernt", jrnDone_remove_resource1: "1 Karten-Ressource entfernt", jrnPlan_remove_resource: "{n} Karten-Ressourcen entfernen", jrnPlan_remove_resource1: "1 Karten-Ressource entfernen",
  jrnDone_reload_integration: "{n} Integrationen neu geladen", jrnDone_reload_integration1: "1 Integration neu geladen", jrnPlan_reload_integration: "{n} Integrationen neu laden", jrnPlan_reload_integration1: "1 Integration neu laden",
  jrnDone_remove_helper: "{n} Helfer gelöscht", jrnDone_remove_helper1: "1 Helfer gelöscht", jrnPlan_remove_helper: "{n} Helfer löschen", jrnPlan_remove_helper1: "1 Helfer löschen",
  jrnDone_import_helper: "{n} Helfer angelegt", jrnDone_import_helper1: "1 Helfer angelegt", jrnPlan_import_helper: "{n} Helfer anlegen", jrnPlan_import_helper1: "1 Helfer anlegen",
  jrnNothing: "Nichts geändert", jrnPair: "{a}, {b}", jrnMore: "{a} und mehr", jrnUndone: "{a}, dann zurückgenommen", jrnPartUndone: "{a}, teilweise zurückgenommen", jrnOld: "Plan vom {date}",
  jrn_you: "Wartet auf dich", jrn_watch: "Wird beobachtet", jrn_done: "Abgeschlossen", jrnSub_you: "Vorschauen, Vorschläge, Rückfälle", jrnSub_watch: "Fällt danach etwas aus?", jrnSub_done: "Ausgeführt und geprüft",
  jrnTitle: "Was Housekeeper geändert hat", jrnHint: "In jeder Gruppe das Neueste zuerst", jrnSub: "{n} Pläne warten auf dich.", jrnSub1: "Ein Plan wartet auf dich.", jrnSub0: "Nichts wartet auf dich.", jrnKind: "Art der Änderung", jrnAllKinds: "Alle Arten", jrnCount: "Zahl der Objekte",
  jrnSayBack: "Danach ist etwas ausgefallen", jrnSayAi: "Vorschlag einer KI", jrnSayOpen: "Noch nicht ausgeführt", jrnSayPart: "{n} von {total} erledigt",
  jrnBack: "Seit diesem Plan ist etwas ausgefallen oder fehlerhaft.", jrnBackMeans: "Sieh nach, ob es am Plan liegt. Wenn nicht, markier ihn als erledigt.", jrnBackList: "Seitdem aufgefallen", jrnBackFail: "Was ausgefallen ist, ließ sich nicht laden: {error}",
  jrnOpen: "Du hast das vorbereitet, aber nicht bestätigt. Ausgeführt ist noch nichts.", jrnOpenAi: "Eine KI hat das vorgeschlagen. Ausgeführt ist noch nichts.", jrnOpenMeans: "Im Plan bestätigst oder verwirfst du es.",
  jrnRunning: "Der Plan läuft gerade.", jrnBackup: "Vor den Änderungen läuft gerade das Backup.", jrnWatching: "Erledigt. Housekeeper achtet noch darauf, ob danach etwas ausfällt.", jrnClean: "Erledigt, und danach ist nichts ausgefallen.", jrnAck: "Erledigt. Was danach aufgefallen ist, hast du abgehakt.", jrnDoneWhat: "Der Plan wurde ausgeführt.",
  jrnPart: "{n} von {total} Änderungen sind erledigt, die übrigen gingen nicht.", jrnStopped: "Der Plan wurde abgebrochen, bevor alles erledigt war.", jrnUndoneWhat: "Der Plan wurde ausgeführt und danach zurückgenommen.", jrnPartUndoneWhat: "Ein Teil des Plans wurde zurückgenommen, der Rest gilt weiter.", jrnWhy: "Woran es lag, steht im Plan.",
  jrnPick: "Nur Vorschauen lassen sich zusammenführen oder löschen.", fuUntil: "Beobachtet bis", jrnGo: "Plan öffnen", jrnGoAgain: "Neu prüfen", jrnTouched: "Betrifft", jrnRanAt: "Ausgeführt", jrnMadeAt: "Vorbereitet", jrnBy: "Von", jrnByYou: "dir", jrnUndo: "Zurück möglich", jrnYes: "Ja", jrnNo: "Nein", jrnAlready: "Schon zurückgenommen",
  jrnMonths: "Was erledigt wurde", jrnMonthsSub: "Objekte je Monat, ohne Zurückgenommenes", jrnObjects: "{n} Objekte", jrnObjects1: "1 Objekt", jrnHalfYear: "in sechs Monaten", jrnGone: "Endgültig weg", jrnGoneSub: "Lässt sich nicht zurückholen", jrnGoneAll: "Alle {n} ansehen",
  actKind_repair_counter: "Sensorwerte berichtigt", actKind_set_entity_state: "Entität umgestellt", actKind_set_exposure: "Freigabe geändert", actKind_set_expose_new: "Automatische Freigabe abgeschaltet", actKind_remove_resource: "Karten-Ressource entfernt", actKind_reload_integration: "Integration neu geladen", actKind_remove_helper: "Helfer gelöscht",
});
Object.assign(TEXT.en, {
  jrnDone_replace_references: "References to {n} entities replaced", jrnDone_replace_references1: "References to 1 entity replaced", jrnPlan_replace_references: "Replace references to {n} entities", jrnPlan_replace_references1: "Replace references to 1 entity",
  jrnDone_trim_history: "History of {n} entities trimmed", jrnDone_trim_history1: "History of 1 entity trimmed", jrnPlan_trim_history: "Trim the history of {n} entities", jrnPlan_trim_history1: "Trim the history of 1 entity",
  jrnDone_add_label: "Label added to {n} entities", jrnDone_add_label1: "Label added to 1 entity", jrnPlan_add_label: "Add a label to {n} entities", jrnPlan_add_label1: "Add a label to 1 entity",
  jrnDone_set_area: "Area set for {n} objects", jrnDone_set_area1: "Area set for 1 object", jrnPlan_set_area: "Set the area of {n} objects", jrnPlan_set_area1: "Set the area of 1 object",
  jrnDone_set_exposure: "Exposure of {n} entities changed", jrnDone_set_exposure1: "Exposure of 1 entity changed", jrnPlan_set_exposure: "Change the exposure of {n} entities", jrnPlan_set_exposure1: "Change the exposure of 1 entity",
  jrnDone_set_expose_new: "Automatic exposure switched off for {n} assistants", jrnDone_set_expose_new1: "Automatic exposure switched off for 1 assistant", jrnPlan_set_expose_new: "Switch off automatic exposure for {n} assistants", jrnPlan_set_expose_new1: "Switch off automatic exposure for 1 assistant",
  jrnDone_other: "{n} changes", jrnDone_other1: "1 change", jrnPlan_other: "{n} changes prepared", jrnPlan_other1: "1 change prepared",
  jrnDone_disable_entity: "{n} entities disabled", jrnDone_disable_entity1: "1 entity disabled", jrnPlan_disable_entity: "Disable {n} entities", jrnPlan_disable_entity1: "Disable 1 entity",
  jrnDone_remove_entity: "{n} entities removed", jrnDone_remove_entity1: "1 entity removed", jrnPlan_remove_entity: "Remove {n} entities", jrnPlan_remove_entity1: "Remove 1 entity",
  jrnDone_disable_device: "{n} devices disabled", jrnDone_disable_device1: "1 device disabled", jrnPlan_disable_device: "Disable {n} devices", jrnPlan_disable_device1: "Disable 1 device",
  jrnDone_remove_device: "{n} devices removed", jrnDone_remove_device1: "1 device removed", jrnPlan_remove_device: "Remove {n} devices", jrnPlan_remove_device1: "Remove 1 device",
  jrnDone_forget_device: "{n} devices forgotten", jrnDone_forget_device1: "1 device forgotten", jrnPlan_forget_device: "Forget {n} devices", jrnPlan_forget_device1: "Forget 1 device",
  jrnDone_rename_entity: "{n} entities renamed", jrnDone_rename_entity1: "1 entity renamed", jrnPlan_rename_entity: "Rename {n} entities", jrnPlan_rename_entity1: "Rename 1 entity",
  jrnDone_migrate_meter: "{n} meters replaced", jrnDone_migrate_meter1: "1 meter replaced", jrnPlan_migrate_meter: "Replace {n} meters", jrnPlan_migrate_meter1: "Replace 1 meter",
  jrnDone_purge_statistics: "{n} statistics deleted", jrnDone_purge_statistics1: "1 statistic deleted", jrnPlan_purge_statistics: "Delete {n} statistics", jrnPlan_purge_statistics1: "Delete 1 statistic",
  jrnDone_delete_backup: "{n} backups deleted", jrnDone_delete_backup1: "1 backup deleted", jrnPlan_delete_backup: "Delete {n} backups", jrnPlan_delete_backup1: "Delete 1 backup",
  jrnDone_delete_automation: "{n} automations deleted", jrnDone_delete_automation1: "1 automation deleted", jrnPlan_delete_automation: "Delete {n} automations", jrnPlan_delete_automation1: "Delete 1 automation",
  jrnDone_refactor_automation: "{n} automations reworked", jrnDone_refactor_automation1: "1 automation reworked", jrnPlan_refactor_automation: "Rework {n} automations", jrnPlan_refactor_automation1: "Rework 1 automation",
  jrnDone_repair_counter: "{n} sensors corrected", jrnDone_repair_counter1: "1 sensor corrected", jrnPlan_repair_counter: "Correct {n} sensors", jrnPlan_repair_counter1: "Correct 1 sensor",
  jrnDone_set_entity_state: "{n} entities switched", jrnDone_set_entity_state1: "1 entity switched", jrnPlan_set_entity_state: "Switch {n} entities", jrnPlan_set_entity_state1: "Switch 1 entity",
  jrnDone_remove_resource: "{n} card resources removed", jrnDone_remove_resource1: "1 card resource removed", jrnPlan_remove_resource: "Remove {n} card resources", jrnPlan_remove_resource1: "Remove 1 card resource",
  jrnDone_reload_integration: "{n} integrations reloaded", jrnDone_reload_integration1: "1 integration reloaded", jrnPlan_reload_integration: "Reload {n} integrations", jrnPlan_reload_integration1: "Reload 1 integration",
  jrnDone_remove_helper: "{n} helpers deleted", jrnDone_remove_helper1: "1 helper deleted", jrnPlan_remove_helper: "Delete {n} helpers", jrnPlan_remove_helper1: "Delete 1 helper",
  jrnDone_import_helper: "{n} helpers created", jrnDone_import_helper1: "1 helper created", jrnPlan_import_helper: "Create {n} helpers", jrnPlan_import_helper1: "Create 1 helper",
  jrnNothing: "Nothing changed", jrnPair: "{a}, {b}", jrnMore: "{a} and more", jrnUndone: "{a}, then undone", jrnPartUndone: "{a}, partly undone", jrnOld: "Plan of {date}",
  jrn_you: "Waiting for you", jrn_watch: "Being watched", jrn_done: "Finished", jrnSub_you: "Previews, proposals, setbacks", jrnSub_watch: "Does anything fail afterwards?", jrnSub_done: "Carried out and checked",
  jrnTitle: "What Housekeeper changed", jrnHint: "The newest first in each group", jrnSub: "{n} plans are waiting for you.", jrnSub1: "One plan is waiting for you.", jrnSub0: "Nothing is waiting for you.", jrnKind: "Kind of change", jrnAllKinds: "All kinds", jrnCount: "Number of objects",
  jrnSayBack: "Something failed afterwards", jrnSayAi: "Proposed by an AI", jrnSayOpen: "Not carried out yet", jrnSayPart: "{n} of {total} done",
  jrnBack: "Since this plan something has failed or shows errors.", jrnBackMeans: "Check whether the plan is the reason. If not, mark it as done.", jrnBackList: "Noticed since", jrnBackFail: "What failed could not be loaded: {error}",
  jrnOpen: "You prepared this but did not confirm it. Nothing has been carried out yet.", jrnOpenAi: "An AI proposed this. Nothing has been carried out yet.", jrnOpenMeans: "You confirm or discard it in the plan.",
  jrnRunning: "The plan is running right now.", jrnBackup: "The backup before the changes is running right now.", jrnWatching: "Done. Housekeeper still watches whether anything fails afterwards.", jrnClean: "Done, and nothing failed afterwards.", jrnAck: "Done. You ticked off what was noticed afterwards.", jrnDoneWhat: "The plan was carried out.",
  jrnPart: "{n} of {total} changes are done, the others did not work.", jrnStopped: "The plan was stopped before everything was done.", jrnUndoneWhat: "The plan was carried out and undone afterwards.", jrnPartUndoneWhat: "Part of the plan was undone, the rest still holds.", jrnWhy: "The plan says what the reason was.",
  jrnPick: "Only previews can be merged or deleted.", fuUntil: "Watched until", jrnGo: "Open the plan", jrnGoAgain: "Check again", jrnTouched: "Affects", jrnRanAt: "Carried out", jrnMadeAt: "Prepared", jrnBy: "By", jrnByYou: "you", jrnUndo: "Can be undone", jrnYes: "Yes", jrnNo: "No", jrnAlready: "Already undone",
  jrnMonths: "What was done", jrnMonthsSub: "Objects per month, without what was undone", jrnObjects: "{n} objects", jrnObjects1: "1 object", jrnHalfYear: "in six months", jrnGone: "Gone for good", jrnGoneSub: "Cannot be brought back", jrnGoneAll: "Show all {n}",
  actKind_repair_counter: "Sensor values corrected", actKind_set_entity_state: "Entity switched", actKind_set_exposure: "Exposure changed", actKind_set_expose_new: "Automatic exposure switched off", actKind_remove_resource: "Card resource removed", actKind_reload_integration: "Integration reloaded", actKind_remove_helper: "Helper deleted",
});
