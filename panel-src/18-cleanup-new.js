// CleanupNewMixin: the cleanup in the shared frame (33-worklist.js): one list of what can go, what is switched off first and what still waits.
// The former page, the recorder data and the making of a plan are in 18-cleanup.js.
const CLEANUP_STEPS = ["remove", "disable", "wait"], CLEANUP_TONE = { remove: "ok", disable: "warn", wait: "mute" };
// Where the tabs of the former page are now: links, the address and the search still name them.
const CLEANUP_WAYS = { entities: { step: "disable" }, devices: { step: "disable", type: "device" }, quarantine: { reason: "held" }, provided: { reason: "not_provided" } };

class CleanupNewMixin {
  // A link into the cleanup, given by a former tab; ``ready`` narrows the quarantine to what is over.
  cleanupInto(tab, ready = false) {
    if (["stats", "unused"].includes(tab)) return this.jumpInto("cleanup", { tab });
    const way = { ...CLEANUP_WAYS[tab], ...(ready && { step: "remove" }) };
    // A part with nothing in it shows the page as it is instead of an empty list.
    const any = this.data && this.cleanupPoints().some(item => Object.entries(way).every(([name, value]) => item[name] === value));
    this.jumpInto("cleanup", any ? way : {});
  }

  cleanupViewNew() {
    this.ensureJournal();
    // An address that names a former tab.
    if (CLEANUP_WAYS[this.viewTab?.cleanup]) this.cleanupInto(this.viewTab.cleanup);
    const all = this.cleanupPoints(), n = step => all.filter(item => item.step === step).length, num = v => this.formatNumber(v), limit = this.data.meta.quarantine_days ?? 14;
    const stats = (this.data.orphaned_statistics || []).length, unused = this.unreferencedRows().length, purges = this.purges || [];
    const tabs = [{ id: "way", label: this.t("cunTab"), count: n("remove") + n("disable"), tone: "warn" }, { id: "stats", label: this.t("orphanStats"), count: stats, tone: "mute" }, { id: "unused", label: this.t("unreferenced"), count: unused, tone: "mute" }];
    const tab = this.viewTabOf("cleanup", tabs, "way"), head = `${this.planHeader()}${tab === "way" && this.releaseMessage ? this.notice("info", this.releaseMessage) : ""}`, page = { id: "cleanup", tab, tabs, scan: true, top: head, alert: head };
    if (tab !== "way") {
      this.unrefTab = tab === "stats" ? "statistics" : "entities";
      this._embedUnref = true;
      const body = this.unreferencedView();
      this._embedUnref = false;
      const pointer = tab === "stats" && purges.length ? `<p class="factnote pad">${this.t("purgesInJournal", { n: purges.length })} <button class="link" data-jump="journal" data-jump-tab="purges">${this.t("purgesInJournalLink")}</button></p>` : "";
      return this.worklist({ ...page, items: [], body: `${pointer}${body}` });
    }
    // What waits, or is gone since, cannot stay picked.
    const free = new Set(all.filter(item => item.step !== "wait").map(item => item.oid));
    for (const id of [...this.cleanupSel]) if (!free.has(id)) this.cleanupSel.delete(id);
    const picked = this.cleanupSel.size, items = this.selOnlyOn("cleanup", picked) ? all.filter(item => this.cleanupSel.has(item.oid)) : all;
    const options = (get, label) => [...new Set(all.map(get))].sort().map(x => [x, label(x)]), types = options(item => item.type, x => this.t(x)), integs = options(item => item.integ, x => x);
    return this.worklist({
      ...page, items, title: this.t("cunTitle"), hint: this.t("cunHint"), empty: this.t("cleanupNone"), groupLabel: "cunStep",
      sub: this.t("cunSub", { a: num(n("remove")), b: num(n("disable")) }),
      cells: CLEANUP_STEPS.map(step => ({ n: n(step), name: this.t(`cun_${step}`), sub: this.t(`cunSub_${step}`, { days: num(limit) }), tone: CLEANUP_TONE[step], filter: `step|${step}` })),
      filters: [{ name: "integ", label: "sortIntegration", all: this.t("allIntegrations"), options: integs.length > 1 ? integs : [] }, { name: "type", label: "sortType", all: this.t("allTypes"), options: types.length > 1 ? types : [] }, { name: "reason", label: "cleanupColReason", all: this.t("cleanupAllClasses"), options: options(item => item.reason, x => this.cleanupReason(x)) }],
      filterFns: { step: (item, v) => item.step === v, integ: (item, v) => item.integ === v, type: (item, v) => item.type === v, reason: (item, v) => item.reason === v },
      sorts: [{ key: "since", label: "sortSince", dir: "desc", get: item => item.since }, { key: "certainty", label: "sortCertainty", dir: "desc", get: item => item.sure }],
      picking: picked > 0, bulk: free.size > 1 || picked ? shown => this.cleanupBar(all, shown) : undefined,
      side: `${this.cleanupFromCard(all)}${this.cleanupSoonCard(all)}${this.cleanupBackCard()}`,
    });
  }

  cleanupReason(reason) { return this.t({ held: "cunInHold", not_provided: "cleanupTabProvided", lifeless: "cunLifeless", asked: "cunAsked" }[reason] || reason); }

  // Everything the list holds, in the order of the way: { step remove|disable|wait, integ, type, reason, kind (of the action), oid }.
  cleanupPoints() {
    const limit = this.data.meta.quarantine_days ?? 14, devices = this.deviceCandidates(), dead = new Set(devices.map(r => r.item.object_id)), ofDevice = new Map();
    for (const f of this.data.findings) if (!f.ignored && f.rule_id.startsWith("device.") && !ofDevice.has(f.object_id)) ofDevice.set(f.object_id, f);
    // The entities of a device that is a suggestion itself stand with it, unless they are picked.
    const alone = r => !dead.has(r.item.device_id) || this.cleanupSel.has(r.item.object_id);
    const rows = [...this.quarantineRows("entity"), ...this.quarantineRows("device"), ...this.notProvidedRows().map(r => ({ ...r, gone: true })), ...this.cleanupCandidates("disable_entity").filter(alone), ...devices.map(r => ({ ...r, finding: ofDevice.get(r.item.object_id) || null }))];
    // What another page picked to be switched off is shown although nothing speaks against it here.
    const known = new Set(rows.map(r => r.item.object_id));
    for (const id of this.cleanupAsked || []) {
      const item = !known.has(id) && this.cleanupSel.has(id) && (this.findObject(`device:${id}`) || this.findObject(`entity:${id}`));
      if (item && item.status !== "disabled") rows.push({ item, finding: null, asked: true });
    }
    return rows.map(r => this.cleanupPoint(r, limit)).sort((a, b) => CLEANUP_STEPS.indexOf(a.step) - CLEANUP_STEPS.indexOf(b.step) || a.at - b.at || a.name.localeCompare(b.name, this.lang));
  }

  cleanupPoint(r, limit) {
    const x = r.item, q = r.quarantine, f = r.finding, device = x.object_type === "device", id = this.objectKey(x), key = this.esc(id), name = x.name || x.object_id;
    const held = q ? this.daysSince(q.since) : 0, left = q ? Math.max(0, limit - held) : 0, step = left ? "wait" : q || r.gone ? "remove" : "disable", since = q ? q.since : f?.first_detected_at || "";
    const kind = step === "disable" ? (device ? "disable_device" : "disable_entity") : device ? (x.removal_supported === false ? "forget_device" : "remove_device") : "remove_entity";
    const reason = q ? "held" : r.gone ? "not_provided" : r.asked ? "asked" : device ? "lifeless" : f.classification, integ = this.objectIntegrations(id)[0] || "–";
    return {
      id, oid: x.object_id, step, group: this.t(`cun_${step}`), kind, reason, integ, type: x.object_type, since, at: Date.parse(since) || Infinity, sure: f?.confidence ?? null, object: id,
      icon: device ? "mdi:devices" : "mdi:shape-outline", tone: CLEANUP_TONE[step], name, search: [name, x.object_id, integ, x.manufacturer, x.model].filter(Boolean).join(" "),
      line: this.esc([integ === "–" ? "" : integ, q && !left ? this.t("cunHoldOver") : this.cleanupReason(reason), device && !q ? (r.count ? this.tCount("deviceEntities", r.count) : this.t("deviceNoEntities")) : ""].filter(Boolean).join(" · ")),
      ...(left ? { pill: this.tCount("cunLeft", left) } : { value: this.relTime(since) }),
      box: left ? "" : `<input type="checkbox" class="selbox" data-sel="${this.esc(x.object_id)}" ${this.cleanupSel.has(x.object_id) ? "checked" : ""} aria-label="${this.esc(name)}">`,
      menu: () => this.cleanupMenu(r, id, step, kind),
      detail: () => this.cleanupDetail(r, { id, key, step, kind, integ, held, left, limit, since }),
    };
  }

  cleanupMenu(r, id, step, kind) {
    const key = this.esc(id), q = r.quarantine;
    if (r.finding) return this.rowMenu(r.finding);
    return this.rowMenuHtml([
      q?.plan_id && !this.cleanupRunning() ? ["mdi:lock-open-variant-outline", "releaseAction", `data-release="${key}"`] : null,
      q && this.canMoreInfo(r.item.object_id) && r.item.object_type === "entity" ? ["mdi:information-outline", "openEntity", `data-more-info="${this.esc(r.item.object_id)}"`] : null,
      step === "remove" && kind === "remove_device" ? ["mdi:delete-outline", "actForgetDevice", `data-cu-do="${key}|forget_device"`] : null,
      ["mdi:open-in-new", "hiddenObjectOpen", `data-object="${key}"`],
    ].filter(Boolean));
  }

  cleanupDetail(r, { id, key, step, kind, integ, held, left, limit, since }) {
    const x = r.item, q = r.quarantine, f = r.finding, device = x.object_type === "device", days = n => this.formatNumber(n);
    const users = this.fcUsers(id), shown = users.slice(0, 5).map(u => this.findObject(u.source)?.name || u.source);
    const members = device ? this.data.objects.filter(o => o.object_type === "entity" && o.device_id === x.object_id) : [];
    const what = q ? this.tCount("cunHeld", held) : f ? this.esc(this.fcPlainParts(f, id, x).what) : this.t(r.asked ? "cunAskedWhat" : members.length ? "cunLifelessWhat" : "deviceNoEntities");
    const asks = this.releaseConfirm === id ? `<div class="setrow">${this.releaseControl(q)}</div>` : "";
    const free = !q ? "" : !q.plan_id ? `<p>${this.t("releaseByHand")}</p>` : asks || (this.cleanupRunning() ? "" : `<button type="button" class="btn primary" data-release="${key}">${this.t("releaseAction")}</button><p>${this.t("cunFreeHint")}</p>`);
    const go = `<button type="button" class="btn primary" data-cu-do="${key}" ${this.cleanupBusy ? "disabled" : ""}>${this.t(kind === "forget_device" ? "cunForget" : step === "remove" ? "cunRemove" : "cunDisable")}</button><p>${this.t("cunLook")}</p>`;
    if (kind === "remove_entity" && step === "remove") this.ensureHistRows([x.object_id]);
    const own = step !== "remove" || kind === "forget_device" ? "" : device ? this.recorderChoice(true, false) : this.recorderOwn(x, kind);
    const at = { remove: 3, disable: 1, wait: 2 }[step], stage = (label, i) => ({ label, state: i < at ? "done" : i === at ? "cur" : "todo" });
    const quarantine = q || (step === "disable" && limit), way = [stage(this.t("cunWayFound"), 0), ...(q || step === "disable" ? [stage(this.t("cunWayOff"), 1)] : []), ...(quarantine ? [stage(this.tCount("cunWayWait", limit), 2)] : []), stage(this.t("cunWayGone"), 3)];
    const list = members.slice(0, 20).map(o => this.wlLine(o.name || o.object_id, this.t(o.status), "", `data-object="${this.esc(this.objectKey(o))}"`)).join("");
    return {
      what, means: step === "wait" ? this.tCount("cunMeansWait", left) : step === "remove" ? this.t("cunMeansRemove") : limit ? this.tCount("cunMeansOff", limit) : this.t("cunMeansOff0"),
      action: step === "wait" ? free : `${go}${asks}`,
      chart: `<div class="fxq"><h3>${this.t("cunWay")}</h3>${this.stepper(way, this.t("cunWay"))}</div>${own ? `<div class="fxq"><h3>${this.t("recChoiceLabel")}</h3>${own}</div>` : ""}`,
      facts: [[this.t("sortIntegration"), this.esc(integ)], [this.t(q ? "cunOffSince" : "sortSince"), since ? this.esc(this.formatDate(since)) : ""], [this.t("sortCertainty"), f?.confidence == null ? "" : `${Math.round(f.confidence * 100)} %`],
        [this.t("cunUsed"), users.length ? this.esc(`${shown.join(", ")}${users.length > shown.length ? ` +${days(users.length - shown.length)}` : ""}`) : this.t("cunUnused")], [this.t("chId"), `<span class="mono">${this.esc(x.object_id)}</span>`]],
      extra: list ? `<div class="fxq"><h3>${this.t("cunMembers")}</h3>${list}${members.length > 20 ? `<p>${this.t("fxMoreN", { n: days(members.length - 20) })}</p>` : ""}</div>` : "",
    };
  }

  // The bar of the picks: one button for each step, so that switching off and removing never end up in one plan.
  cleanupBar(all, shown) {
    const n = this.cleanupSel.size, of = step => all.filter(item => item.step === step && this.cleanupSel.has(item.oid)), off = of("disable"), gone = of("remove"), num = v => this.formatNumber(v);
    const free = shown.filter(item => item.step !== "wait").map(item => item.oid), max = Math.max(off.length, gone.length);
    this._cleanupAll = free;
    this._cleanupVisible = (this._wlRows || []).filter(item => item.step !== "wait").map(item => item.oid);
    const button = (step, list, tone) => (list.length ? `<button type="button" class="btn ${tone}" data-cu-make="${step}" ${this.cleanupBusy ? "disabled" : ""}>${this.t(step === "remove" ? "cunRemoveN" : "cunDisableN", { n: num(list.length) })}</button>` : "");
    return `<div class="toolbar${n ? "" : " nosel"}">${this.selTools("cleanup", n, "data-sel-clear", free.every(id => this.cleanupSel.has(id)) ? null : { attr: "data-sel-all", label: this.t("selAllOfList", { count: num(free.length) }) }, max > MAX_PLAN_ACTIONS ? { label: this.t("selOverMax", { n: num(max), max: MAX_PLAN_ACTIONS }), over: true } : {})}<span class="toolgap"></span>${gone.length ? this.recorderChoice(true, gone.some(item => item.type === "entity")) : ""}${button("disable", off, "primary")}${button("remove", gone, "dangersoft")}</div>`;
  }

  cleanupMake(step) { return this.createPlan(this.cleanupPoints().filter(item => item.step === step && this.cleanupSel.has(item.oid))); }

  cleanupFromCard(all) {
    const by = new Map();
    for (const item of all) if (item.integ !== "–") by.set(item.integ, (by.get(item.integ) || 0) + 1);
    const top = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
    return by.size > 1 ? this.wlCard(this.t("cunFrom"), this.t("cunFromSub"), top.map(([name, n]) => this.wlBy(name, this.formatNumber(n), (100 * n) / top[0][1], "", `integ|${name}`)).join("")) : "";
  }

  cleanupSoonCard(all) {
    const next = all.filter(item => item.step === "wait").slice(0, 5);
    return next.length ? this.wlCard(this.t("cunSoon"), this.t("cunSoonSub"), next.map(item => this.wlLine(item.name, item.integ, `<span class="pill mute">${this.esc(item.pill)}</span>`, `data-wl-show="${this.esc(item.id)}"`)).join("")) : "";
  }

  cleanupBackCard() {
    const list = this.data.recurring_devices || [];
    return list.length ? this.wlCard(this.t("recurringTitle"), this.t("cunBackSub"), list.slice(0, this.folds?.cu_back ? undefined : 10).map(d => { const key = `device:${d.device_id}`; return this.wlLine(d.name || d.device_id, this.t("recurringSince", { date: this.formatDate(d.forgotten_at), domains: (d.domains || []).join(", ") || "–" }), "", this.findObject(key) ? `data-object="${this.esc(key)}"` : ""); }).join("") + this.moreFold("cu_back", list.length - 10)) : "";
  }

  bindCleanupNew(root) {
    root.querySelectorAll("[data-cu-do]").forEach(el => el.onclick = () => { const [id, kind] = el.dataset.cuDo.split("|"), item = this.cleanupPoints().find(x => x.id === id); if (item) this.createPlan([{ ...item, kind: kind || item.kind }]); });
    root.querySelectorAll("[data-cu-make]").forEach(el => el.onclick = () => this.cleanupMake(el.dataset.cuMake));
  }
}

Object.assign(TEXT.de, {
  cunTab: "Aufräumen", cunTitle: "Was du nicht mehr brauchst", cunHint: "Erst deaktivieren, dann entfernen", cunSub: "{a} können jetzt weg, {b} zuerst deaktivieren.", cunStep: "Nächster Schritt",
  cun_remove: "Kann jetzt weg", cun_disable: "Zuerst deaktivieren", cun_wait: "Wartet in Quarantäne", cunSub_remove: "Quarantäne vorbei oder nicht mehr geliefert", cunSub_disable: "Verwaist oder ohne Lebenszeichen", cunSub_wait: "Frist: {days} Tage",
  cunInHold: "In Quarantäne", cunHoldOver: "Quarantäne vorbei", cunLeft: "noch {n} Tage", cunLeft1: "noch 1 Tag", cunLifeless: "Keine Entität arbeitet", cunAsked: "Von dir ausgewählt", cunLifelessWhat: "Keine Entität dieses Geräts arbeitet noch.", cunAskedWhat: "Du hast das auf einer anderen Seite zum Deaktivieren ausgewählt.", cunHeld: "Seit {n} Tagen deaktiviert.", cunHeld1: "Seit 1 Tag deaktiviert.",
  cunMeansWait: "Entfernen geht in {n} Tagen. Fehlt dir bis dahin etwas, holst du es zurück.", cunMeansWait1: "Entfernen geht morgen. Fehlt dir bis dahin etwas, holst du es zurück.", cunMeansRemove: "Es verschwindet aus Home Assistant. Ob es ein Zurück gibt, sagt dir die Vorschau.", cunMeansOff: "Deaktivieren löscht nichts. Fehlt nach {n} Tagen nichts, kannst du es entfernen.", cunMeansOff1: "Deaktivieren löscht nichts. Fehlt nach 1 Tag nichts, kannst du es entfernen.", cunMeansOff0: "Deaktivieren löscht nichts. Danach kannst du es entfernen.",
  cunDisable: "Deaktivieren …", cunRemove: "Entfernen …", cunForget: "Gerät vergessen …", cunDisableN: "{n} deaktivieren …", cunRemoveN: "{n} entfernen …", cunLook: "Du siehst zuerst eine Vorschau. Geändert wird erst nach deiner Bestätigung.", cunFreeHint: "Danach ist es wieder aktiv wie vorher.",
  cunWay: "Der Weg", cunWayFound: "Gefunden", cunWayOff: "Deaktivieren", cunWayWait: "{n} Tage warten", cunWayWait1: "1 Tag warten", cunWayGone: "Entfernen", cunOffSince: "Deaktiviert seit", cunUsed: "Verwendet von", cunUnused: "keine bekannte Verwendung", cunMembers: "Entitäten dieses Geräts",
  cunFrom: "Woher es kommt", cunFromSub: "Ein Klick zeigt nur diese Integration", cunSoon: "Bald frei", cunSoonSub: "Danach kannst du es entfernen", cunBackSub: "Vergessen und wieder aufgetaucht: vermutlich ist es in der Integration noch eingerichtet",
});
Object.assign(TEXT.en, {
  cunTab: "Clean up", cunTitle: "What you no longer need", cunHint: "Disable first, then remove", cunSub: "{a} can go now, {b} to disable first.", cunStep: "Next step",
  cun_remove: "Can go now", cun_disable: "Disable first", cun_wait: "Waits in quarantine", cunSub_remove: "Quarantine over or no longer provided", cunSub_disable: "Orphaned or without a sign of life", cunSub_wait: "Period: {days} days",
  cunInHold: "In quarantine", cunHoldOver: "Quarantine over", cunLeft: "{n} days to go", cunLeft1: "1 day to go", cunLifeless: "No entity works", cunAsked: "Picked by you", cunLifelessWhat: "No entity of this device works any more.", cunAskedWhat: "You picked this on another page to be disabled.", cunHeld: "Disabled for {n} days.", cunHeld1: "Disabled for 1 day.",
  cunMeansWait: "It can be removed in {n} days. If you miss anything until then, you take it back.", cunMeansWait1: "It can be removed tomorrow. If you miss anything until then, you take it back.", cunMeansRemove: "It disappears from Home Assistant. The preview tells you whether there is a way back.", cunMeansOff: "Disabling deletes nothing. If nothing is missing after {n} days, you can remove it.", cunMeansOff1: "Disabling deletes nothing. If nothing is missing after 1 day, you can remove it.", cunMeansOff0: "Disabling deletes nothing. After that you can remove it.",
  cunDisable: "Disable …", cunRemove: "Remove …", cunForget: "Forget device …", cunDisableN: "Disable {n} …", cunRemoveN: "Remove {n} …", cunLook: "You see a preview first. Nothing changes before you confirm.", cunFreeHint: "After that it is active again as before.",
  cunWay: "The way", cunWayFound: "Found", cunWayOff: "Disable", cunWayWait: "Wait {n} days", cunWayWait1: "Wait 1 day", cunWayGone: "Remove", cunOffSince: "Disabled since", cunUsed: "Used by", cunUnused: "no known use", cunMembers: "Entities of this device",
  cunFrom: "Where it comes from", cunFromSub: "A click shows only this integration", cunSoon: "Soon free", cunSoonSub: "After that you can remove it", cunBackSub: "Forgotten and back again: it is probably still set up in the integration",
});
