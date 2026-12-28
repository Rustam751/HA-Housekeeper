// JournalTabsNewMixin: the tabs "Removed and deleted" and "Activity" of the journal in the shared frame (33-worklist.js).
// The classic tables are in 36-lifecycle.js and 86-activity.js, which also loads the activity and takes an entry back.
const GONE_ICON = { device: "mdi:devices", entity: "mdi:shape-outline", automation: "mdi:robot-outline", statistics: "mdi:database-remove-outline", backup: "mdi:backup-restore", resource: "mdi:puzzle-outline" };
const ACT_TONE = { decision: "blue", mark: "mute", plan: "ok", note: "mute", auto: "warn" };

class JournalTabsNewMixin {
  goneListNew(page) {
    if (!this.removed) return this.worklist({ ...page, state: this.skeleton("loading") });
    const month = at => (at ? this.formatter("gnMonth", lang => new Intl.DateTimeFormat(lang, { month: "long", year: "numeric" })).format(new Date(at)) : "–");
    const items = this.removed.map(d => this.gonePoint(d, month(d.at)));
    for (const item of items) item.detail = () => this.gonePointDetail(item, items);
    const back = items.filter(x => x.back).length, of = g => items.filter(x => x.kind === g).length, groups = [...new Set(items.map(x => x.kind))].sort((a, b) => of(b) - of(a));
    const side = groups.length > 1 ? this.wlCard(this.t("gnKinds"), this.t("gnKindsSub"), groups.map(g => this.wlLine(this.t(`goneGroup_${g}`), "", `<span class="pill mute">${this.formatNumber(of(g))}</span>`, `data-wl-filter="kind|${g}"`)).join("")) : "";
    return this.worklist({
      ...page, items, side, title: this.t("gnTitle"), hint: this.t("hlHint"), groupLabel: "hlNewest", empty: this.t("lifeRemovedNone"),
      sub: items.length ? this.t("gnSub", { n: this.formatNumber(items.length), m: this.formatNumber(back) }) : "",
      cells: items.length ? [
        { n: back, name: this.t("gnBack"), sub: this.t("gnBackSub"), tone: "ok", filter: "undo|yes" },
        { n: items.length - back, name: this.t("jrnGone"), sub: this.t("jrnGoneSub"), tone: "warn", filter: "undo|no" },
        { n: items.filter(x => x.note).length, name: this.t("gnNote"), sub: this.t("gnNoteSub"), tone: "mute", filter: "note|yes" },
      ] : null,
      filters: [
        { name: "kind", label: "lifeColKind", all: this.t("lifeAllKinds"), multi: true, options: groups.map(g => [g, this.t(`goneGroup_${g}`)]) },
        { name: "undo", label: "goneColUndo", all: this.t("lifeAllUndo"), options: [["yes", this.t("gnBack")], ["no", this.t("jrnGone")]] },
        { name: "note", label: "lifeColNote", all: this.t("lifeAllKinds"), options: items.some(x => x.note) ? [["yes", this.t("gnNote")]] : [] },
      ],
      filterFns: { kind: (x, v) => x.kind === v, undo: (x, v) => (v === "yes") === x.back, note: x => Boolean(x.note) },
      foot: items.length ? `<div class="fxfoot"><span>${this.t("gnFoot")}</span></div>` : "",
    });
  }

  // Whether the plan can still bring it back: the kind of the step allows it, and the plan has kept what it needs.
  goneBack(d, plan = (this.journal || []).find(p => p.plan_id === d.plan_id)) { return !d.irreversible && plan?.undoable !== false; }

  gonePoint(d, group) {
    const plan = (this.journal || []).find(p => p.plan_id === d.plan_id), back = this.goneBack(d, plan), kind = this.t(`goneKind_${d.kind}`);
    // The logbook entry that was written when the device was removed (or one the person added to it).
    const note = d.group === "device" ? this.notesList().find(x => x.target === `device:${d.object_id}`) : null;
    return {
      id: `${d.plan_id || ""}|${d.kind}|${d.object_id}`, d, plan, note, back, group, kind: d.group, icon: GONE_ICON[d.group] || "mdi:delete-outline", tone: back ? "ok" : "warn", name: d.name || d.object_id,
      search: [d.name, d.object_id, kind, note?.title].filter(Boolean).join(" "), line: this.esc([kind, note?.title].filter(Boolean).join(" · ")), value: this.relTime(d.at), unit: this.t(back ? "gnUnitYes" : "gnUnitNo"), figure: this.relTime(d.at),
      menu: () => this.rowMenuHtml([plan ? ["mdi:open-in-new", "lifeOpenPlan", `data-plan-open="${this.esc(d.plan_id)}"`] : null, note ? ["mdi:notebook-outline", "noteEdit", `data-note-edit="${this.esc(note.id)}"`] : null].filter(Boolean)),
    };
  }

  gonePointDetail({ d, plan, note, back }, items) {
    const same = d.plan_id ? items.filter(x => x.d.plan_id === d.plan_id && x.d !== d) : [], more = same.length - 5;
    return {
      group: this.t(back ? "gnBack" : "jrnGone"), what: this.esc(this.t(`goneKind_${d.kind}`)), means: this.t(back ? "gnYes" : "jrnGoneSub"),
      action: plan ? `<button type="button" class="btn primary" data-plan-open="${this.esc(d.plan_id)}">${this.t("lifeOpenPlan")}</button>` : "",
      facts: [[this.t("lifeColWhen"), this.esc(this.formatDate(d.at))], [this.t("gnId"), `<code>${this.esc(d.object_id)}</code>`], [this.t("gnPlan"), plan ? this.esc(this.planTitle(plan)) : ""]],
      extra: `${note ? `<div class="fxq"><h3>${this.t("actFilter_note")}</h3>${this.wlLine(note.title, note.note, "", `data-note-edit="${this.esc(note.id)}"`)}</div>` : ""}${same.length ? `<div class="fxq"><h3>${this.t("gnSame")}</h3>${same.slice(0, 5).map(x => this.wlLine(x.name, this.t(`goneKind_${x.d.kind}`), "", `data-wl-show="${this.esc(x.id)}"`)).join("")}${more > 0 ? `<p>${this.t("fxMoreN", { n: this.formatNumber(more) })}</p>` : ""}</div>` : ""}`,
    };
  }

  // The whole record at once, so the figures, the search and what runs out are right without loading more.
  activityListNew(page) {
    if (this.activityState && !this.activityState.all) this.activityState = null; // the page of the classic form
    this.ensureActivity();
    const s = this.activityState || { items: [], loading: true }, own = { ...page, tabs: page.tabs.map(x => (x.id === "activity" ? { ...x, count: undefined } : x)), at: s.loadedAt || null, loading: s.loading };
    if (s.error) return this.worklist({ ...own, state: `<div class="pad">${this.notice("err", s.error)}<button type="button" class="btn" data-act-retry>${this.t("actRetry")}</button></div>` });
    if (s.loading && !s.items.length) return this.worklist({ ...own, state: this.skeleton("loading") });
    const plans = new Map((this.journal || []).map(p => [p.plan_id, p])), all = s.items.map(e => this.actPoint(e, plans)), of = kind => all.filter(x => x.kind === kind);
    for (const item of all) item.detail = () => this.actPointDetail(item, all);
    const st = this.lvState("wl_journal_activity", "rank", "asc"), picked = this.lfList(st.f.kind), auto = of("auto");
    if (st.sort !== "rank") for (const item of all) item.value = item.figure; // without the heads of the days
    return this.worklist({
      ...own, items: picked.includes("auto") ? all : all.filter(x => x.kind !== "auto"), side: `${this.actSoonCard(all)}${this.actAutoCard(auto)}`,
      title: this.t("acTitle"), hint: this.t("hlHint"), groupLabel: "hlNewest", empty: `${this.t("actEmpty")} ${this.t("actEmptyNext")}`, sub: this.t("acSub"), exportId: all.length ? "wl_journal_activity" : "",
      cells: all.length ? ["decision", "mark", "plan", "note"].map(kind => ({ n: of(kind).length, name: this.t(`actFilter_${kind}`), sub: this.t(`acSub_${kind}`), tone: "mute", filter: `kind|${kind}` })) : null,
      filters: [{ name: "kind", label: "lifeColKind", all: this.t("lifeAllKinds"), multi: true, options: ACTIVITY_FILTERS.filter(k => k !== "all" && of(k).length && (k !== "auto" || picked.includes(k))).map(k => [k, this.t(`actFilter_${k}`)]) }],
      filterFns: { kind: (x, v) => x.kind === v },
      exporter: { name: "activity", header: ["at", "kind", "action", "name", "key", "reason", "until", "user", "source"], rows: rows => rows.map(({ e, name, verb }) => [e.at, e.kind, verb, name, e.key || "", e.reason || "", e.until || "", e.by_name || "", e.source || ""]) },
    });
  }

  // The object an entry is about: a decision names its finding (rule|object|affected), a note its type and ID.
  actTarget(e) {
    const key = e.key || "", id = e.kind === "plan" ? "" : key.includes("|") ? key.split("|")[1] : key.replace(/^[a-z_]+:/, "");
    return { id, object: !id ? "" : this.findObject(key) ? key : this.keyOfId(id) };
  }

  actPoint(e, plans) {
    const plan = e.kind === "plan" ? plans.get(e.key) : null, verb = this.activityVerb(e).replace(/\s*:$/, ""), target = this.actTarget(e), date = new Date(e.at), clock = this.formatter("acClock", lang => new Intl.DateTimeFormat(lang, { timeStyle: "short" })).format(date), group = this.activityDay(e.at);
    const name = plan ? this.planTitle(plan) : e.name || (target.object && this.findObject(target.object)?.name) || target.id || (e.count ? this.tCount("actCount", e.count) : verb);
    const undo = e.undo && e.undo.type !== "plan" && e.action !== "undo";
    return {
      id: e.id, e, plan, verb, target, undo, group, kind: e.kind, tone: ACT_TONE[e.kind] || "mute", icon: this.activityIcon(e), name, value: clock, figure: `${group}, ${clock}`,
      search: [name, verb, e.key, e.reason, e.by_name, ...(plan?.names || [])].filter(Boolean).join(" "),
      line: this.esc([name === verb ? "" : verb, e.until ? this.t("actUntil", { date: this.actDate(e.until) }) : "", e.reason ? this.quote(e.reason) : "", (plan?.names || []).slice(0, 2).join(", ")].filter(Boolean).join(" · ")),
      menu: () => (plan ? this.rowMenuHtml([["mdi:open-in-new", "lifeOpenPlan", `data-plan-open="${this.esc(e.key)}"`]]) : undo ? this.rowMenuHtml([["mdi:undo", "actUndo", `data-act-undo="${this.esc(e.id)}"`]]) : ""),
    };
  }
  actDate(iso) { return this.formatter("acDate", lang => new Intl.DateTimeFormat(lang, { dateStyle: "medium" })).format(new Date(iso)); }

  actPointDetail({ e, plan, verb, target, undo }, all) {
    const same = all.filter(x => x.e !== e && (e.kind === "plan" ? x.kind === "plan" && x.e.key === e.key : target.id && x.target.id === target.id));
    return {
      group: this.t(e.kind === "plan" ? "gnPlan" : `act_${e.kind}`), what: this.esc(verb), means: plan ? this.t("acPlan") : e.until ? this.esc(this.t("acUntil", { date: this.formatDate(e.until) })) : undo ? this.t("acUndo") : "",
      action: plan ? `<button type="button" class="btn primary" data-plan-open="${this.esc(e.key)}">${this.t("lifeOpenPlan")}</button>` : undo ? `<button type="button" class="btn" data-act-undo="${this.esc(e.id)}"><ha-icon icon="mdi:undo"></ha-icon>${this.t("acUndoBtn")}</button>` : "",
      facts: [[this.t("lifeColWhen"), this.esc(this.formatDate(e.at))], [this.t("jrnBy"), this.esc(e.by_name || "")], [this.t("acFrom"), e.source ? this.esc(this.t(`actSource_${e.source}`)) : ""], [this.t("acReason"), this.esc(e.reason || "")], [this.t("acNote"), e.backfilled ? this.t("actTakenOver") : ""]],
      extra: same.length ? `<div class="fxq"><h3>${this.t(e.kind === "plan" ? "acSamePlan" : "acSame")}</h3>${same.slice(0, 5).map(x => this.wlLine(x.verb, x.figure, "", x.kind === "auto" ? "" : `data-wl-show="${this.esc(x.id)}"`)).join("")}</div>` : "", object: target.object,
    };
  }

  // What is put off or noted for a time. Only the newest word on a thing counts: an older one may have been taken back since.
  actSoonCard(all) {
    const seen = new Set(), now = Date.now(), soon = [];
    for (const x of all) {
      const key = x.e.key || "", first = !key || !seen.has(key);
      if (key && x.kind !== "note") seen.add(key);
      if (first && (key || x.undo) && ["decision", "mark"].includes(x.kind) && Date.parse(x.e.until) > now) soon.push(x);
    }
    if (!soon.length) return "";
    return this.wlCard(this.t("acSoon"), this.t("acSoonSub"), soon.sort((a, b) => Date.parse(a.e.until) - Date.parse(b.e.until)).slice(0, 4).map(x => this.wlLine(x.name, x.verb, `<small>${this.esc(this.actDate(x.e.until))}</small>`, `data-wl-show="${this.esc(x.id)}"`)).join(""));
  }

  actAutoCard(auto) {
    if (!auto.length) return "";
    return this.wlCard(this.t("acAuto"), this.t("acAutoSub"), `${auto.slice(0, 3).map(x => this.wlLine(x.name, x.e.action === "lifted" ? this.t("acLifted") : x.verb, `<small>${this.esc(this.relTime(x.e.at))}</small>`)).join("")}<button type="button" class="fxall" data-wl-filter="kind|auto">${this.t("acAutoShow")}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`);
  }
}

Object.assign(TEXT.de, {
  gnTitle: "Was Pläne weggenommen haben", gnSub: "{n} entfernt oder gelöscht, davon {m} rückholbar.", gnBack: "Rückholbar", gnBackSub: "Zurück geht es im Plan", gnNote: "Mit Logbuch-Eintrag", gnNoteSub: "Dazu steht etwas im Logbuch",
  gnUnitYes: "rückholbar", gnUnitNo: "endgültig", gnYes: "Du kannst es im Plan zurückholen, solange sich nichts geändert hat.", gnId: "Kennung", gnPlan: "Plan", gnSame: "Im selben Plan", gnKinds: "Nach Art", gnKindsSub: "Antippen filtert die Liste",
  gnFoot: "Was länger als ein Jahr her ist oder nicht zu den 300 jüngsten Plänen gehört, fällt aus dem Journal und damit aus dieser Liste.",
  acTitle: "Was getan wurde", acSub: "Entscheidungen, Objekt-Notizen, Pläne und Logbuch.", acSub_decision: "Zu Befunden", acSub_mark: "Zu Geräten und Entitäten", acSub_plan: "Ausgeführt oder zurückgenommen", acSub_note: "Geschrieben oder gelöscht",
  acPlan: "Was der Plan geändert hat und ob es zurückgeht, steht im Plan.", acUntil: "Das gilt bis {date}.", acUndo: "Du kannst das zurücknehmen.", acUndoBtn: "Rückgängig machen", acFrom: "Über", acReason: "Grund", acNote: "Hinweis", acSame: "Zum selben Objekt", acSamePlan: "Zum selben Plan",
  acSoon: "Läuft ab", acSoonSub: "Danach meldet sich Housekeeper wieder", acAuto: "Von selbst passiert", acAutoSub: "Ohne dein Zutun, nicht in der Liste", acAutoShow: "In der Liste zeigen", acLifted: "Wieder da, weil es schlimmer wurde", actCount1: "1 Befund",
});
Object.assign(TEXT.en, {
  gnTitle: "What plans took away", gnSub: "{n} removed or deleted, {m} of them can come back.", gnBack: "Can come back", gnBackSub: "The plan undoes it", gnNote: "With a logbook entry", gnNoteSub: "The logbook says something about it",
  gnUnitYes: "can come back", gnUnitNo: "for good", gnYes: "You can bring it back in the plan, as long as nothing has changed.", gnId: "ID", gnPlan: "Plan", gnSame: "In the same plan", gnKinds: "By kind", gnKindsSub: "Tap to filter the list",
  gnFoot: "What is older than a year or not among the 300 newest plans leaves the journal, and so this list.",
  acTitle: "What was done", acSub: "Decisions, object notes, plans and logbook.", acSub_decision: "About findings", acSub_mark: "About devices and entities", acSub_plan: "Run or undone", acSub_note: "Written or deleted",
  acPlan: "The plan says what it changed and whether that can be undone.", acUntil: "This holds until {date}.", acUndo: "You can take this back.", acUndoBtn: "Undo", acFrom: "Through", acReason: "Reason", acNote: "Note", acSame: "About the same object", acSamePlan: "About the same plan",
  acSoon: "Runs out", acSoonSub: "Housekeeper speaks up again after that", acAuto: "Happened by itself", acAutoSub: "Without you, not in the list", acAutoShow: "Show in the list", acLifted: "Back because it got worse", actCount1: "1 finding",
});
