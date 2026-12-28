// CleanupNewMixin: the cleanup in the shared frame (33-worklist.js): a tile for each job, below it the list of that job.
// The former page, the recorder data and the making of a plan are in 18-cleanup.js; the tiles carry the names of its tabs.
const CLEANUP_STEPS = ["remove", "disable", "wait"], CLEANUP_TONE = { remove: "ok", disable: "warn", wait: "mute" };

class CleanupNewMixin {
  // A link into the cleanup, given by a tile; ``ready`` narrows the quarantine to what is over.
  cleanupInto(tab, ready = false) {
    this.jumpInto("cleanup", { tab, ...(ready && this.cleanupPoints().some(item => item.reason === "held" && item.step === "remove") && { step: "remove" }) });
  }

  // The job a point belongs to.
  cleanupTask(item) { return item.reason === "held" ? "quarantine" : item.reason === "not_provided" ? "provided" : item.type === "device" ? "devices" : "entities"; }

  cleanupTilesNew(all) {
    const n = v => this.formatNumber(v), of = id => all.filter(item => this.cleanupTask(item) === id).length, held = of("quarantine"), ready = all.filter(item => item.reason === "held" && item.step === "remove").length;
    const unused = this.unreferencedRows(), kept = this.data.meta.recorder_available ? unused.filter(o => o.has_statistics).length : 0, days = this.data.meta.quarantine_days ?? 14;
    return [
      { id: "entities", icon: "mdi:shape-outline", label: this.t("cleanupTabEntities"), text: this.t("cleanupTileEntitiesHint"), n: of("entities"), tone: "warn" },
      { id: "devices", icon: "mdi:devices", label: this.t("cleanupTabDevices"), text: this.t("cleanupTileDevicesHint"), n: of("devices"), tone: "warn" },
      { id: "quarantine", icon: "mdi:archive-clock-outline", label: this.t("cleanupTabQuarantine"), text: held ? [ready ? this.t("cuReady", { n: n(ready) }) : "", held - ready ? this.tCount("cuWaits", held - ready) : ""].filter(Boolean).join(", ") : this.t("cleanupTileQuarantineHint", { days: n(days) }), n: held, tone: ready ? "ok" : "mute", seg: [["ok", ready], ["mute", held - ready]] },
      { id: "provided", icon: "mdi:package-variant-closed-remove", label: this.t("cleanupTabProvided"), text: this.t("cuProvidedSub"), n: of("provided"), tone: "warn" },
      { id: "stats", icon: "mdi:database-remove-outline", label: this.t("orphanStats"), text: this.t("cleanupTileStatsHint"), n: (this.data.orphaned_statistics || []).length, tone: "mute" },
      { id: "unused", icon: "mdi:link-variant-off", label: this.t("unreferenced"), text: kept ? this.t("cuUnusedStats", { n: n(kept) }) : this.t("cuUnusedSub"), n: unused.length, tone: "mute" },
    ];
  }

  cleanupViewNew() {
    this.ensureJournal();
    const all = this.cleanupPoints(), num = v => this.formatNumber(v), tiles = this.cleanupTilesNew(all), asked = !this._wlFor && this.wlOpen ? all.find(item => item.id === this.wlOpen) : null;
    const tab = this.wlTileOf("cleanup", tiles, asked ? this.cleanupTask(asked) : ""), tile = tiles.find(t => t.id === tab), embed = ["stats", "unused"].includes(tab), n = step => all.filter(item => item.step === step).length;
    const head = `${this.planHeader()}${!embed && this.releaseMessage ? this.notice("info", this.releaseMessage) : ""}`, page = { id: "cleanup", tab, tiles, scan: true, top: head, alert: head, sub: this.tCount("cunSub", n("remove"), { a: num(n("remove")), b: num(n("disable")) }) };
    if (embed) {
      const purges = this.purges || [];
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
    // What another page picked stands here whatever job it belongs to.
    const mine = all.filter(item => this.cleanupTask(item) === tab || this.cleanupSel.has(item.oid)), picked = this.cleanupSel.size, held = tab === "quarantine";
    const kept = this.selOnlyOn("cleanup", picked) ? mine.filter(item => this.cleanupSel.has(item.oid)) : mine, items = tab === "provided" ? this.cleanupByDevice(kept) : tab === "entities" ? kept.map(item => ({ ...item, group: this.cleanupReason(item.reason) })).sort((a, b) => a.group.localeCompare(b.group, this.lang)) : kept;
    const options = (get, label) => { const list = [...new Set(mine.map(get))].sort().map(x => [x, label(x)]); return list.length > 1 ? list : []; };
    this._wlId = `wl_cleanup_${tab}`; // the bars show the filter of this list, which is drawn after them
    return this.worklist({
      ...page, items, title: tile.label, hint: this.t({ entities: "cleanupTileEntitiesHint", devices: "cleanupTileDevicesHint", quarantine: "cleanupTileQuarantineHint", provided: "cleanupTileProvidedHint" }[tab], { days: num(this.data.meta.quarantine_days ?? 14) }), empty: this.t("cuEmpty"),
      flat: tab === "devices" || tab === "provided", groupLabel: { entities: "cleanupColReason", quarantine: "cunStep" }[tab] || "sortSince", groupTone: { [this.t("cun_remove")]: "ok", [this.t("cun_wait")]: "mute" }, say: held ? { [this.t("cun_remove")]: this.t("cunHoldOver") } : {},
      filters: [{ name: "integ", label: "sortIntegration", all: this.t("allIntegrations"), options: options(item => item.integ, x => x) }, ...(held ? [{ name: "type", label: "sortType", all: this.t("allTypes"), options: options(item => item.type, x => this.t(x)) }, { name: "step", label: "cunStep", all: this.t("cleanupAllReadiness"), options: options(item => item.step, x => this.t(`cun_${x}`)) }] : []), ...(tab === "entities" ? [{ name: "reason", label: "cleanupColReason", all: this.t("cleanupAllClasses"), options: options(item => item.reason, x => this.cleanupReason(x)) }] : [])],
      filterFns: { step: (item, v) => item.step === v, integ: (item, v) => item.integ === v, type: (item, v) => item.type === v, reason: (item, v) => item.reason === v },
      sorts: [{ key: "since", label: "sortSince", dir: "desc", get: item => item.since }, { key: "certainty", label: "sortCertainty", dir: "desc", get: item => item.sure }],
      always: true, picking: mine.some(item => item.box), bulk: mine.some(item => item.box) ? shown => this.cleanupBar(all, shown) : undefined, // the job here is to choose, so the boxes stand there at once
      side: `${this.cleanupFromCard(mine)}${held ? this.cleanupSoonCard(mine) : ""}${tab === "devices" ? this.cleanupBackCard() : ""}`,
    });
  }

  // Several entities of one device and one integration stand in one row, which picks them together: a filter by integration then holds.
  cleanupByDevice(points) {
    const by = new Map();
    this._devPicks = {};
    for (const item of points) { const o = item.type === "entity" && item.reason === "not_provided" && this.findObject(item.id), dev = o?.device_id && this.findObject(`device:${o.device_id}`); if (dev) { const key = `${item.integ}:${dev.object_id}`; (by.get(key) || by.set(key, { dev, items: [] }).get(key)).items.push(item); } }
    const rows = new Map(points.map(item => [item, item]));
    for (const [pick, { dev, items }] of by) if (items.length > 1) {
      const key = this.objectKey(dev), [first, ...rest] = items, ids = items.map(item => item.oid), id = `all:${pick}`; // the device itself may be a point, too
      this._devPicks[pick] = ids;
      rest.forEach(item => rows.delete(item));
      rows.set(first, {
        ...first, id, members: items, name: dev.name || dev.object_id, icon: "mdi:devices", object: key, search: [dev.name, dev.manufacturer, dev.model, ...items.map(item => item.search)].filter(Boolean).join(" "),
        line: this.esc([first.integ === "–" ? "" : first.integ, this.tCount("deviceEntities", items.length)].filter(Boolean).join(" · ")), box: this.deviceRowBox(pick),
        menu: () => this.rowMenuHtml([["mdi:open-in-new", "hiddenObjectOpen", `data-object="${this.esc(key)}"`]]),
        detail: () => ({
          what: this.t("cuDeviceGone", { n: this.formatNumber(items.length) }), means: this.t("cunMeansRemove"),
          action: `<button type="button" class="btn primary" data-cu-do="${this.esc(id)}" ${this.cleanupBusy ? "disabled" : ""}>${this.t("cuRemoveAll", { n: this.formatNumber(items.length) })}</button><p>${this.t("cunLook")}</p>`,
          facts: [[this.t("sortIntegration"), this.esc(first.integ)], [this.t("sortSince"), first.since ? this.esc(this.formatDate(first.since)) : ""]],
          extra: `<div class="fxq"><h3>${this.t("cunMembers")}</h3>${items.map(item => `<div class="wlline"><label class="cupick">${item.box}<span><b>${this.esc(item.name)}</b><small>${this.esc(item.oid)}</small></span></label></div>`).join("")}</div>`,
        }),
      });
    }
    return [...rows.values()];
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
    const each = list => list.flatMap(item => item.members || [item]).filter(item => item.step !== "wait").map(item => item.oid), free = each(shown), leave = gone.filter(item => item.kind === "remove_device"), max = Math.max(off.length, gone.length);
    this._cleanupAll = free;
    this._cleanupVisible = each(this._wlRows || []);
    const button = (step, list, tone) => (list.length ? `<button type="button" class="btn ${tone}" data-cu-make="${step}" ${this.cleanupBusy ? "disabled" : ""}>${this.t(step === "remove" ? "cunRemoveN" : "cunDisableN", { n: num(list.length) })}</button>` : "");
    return `<div class="toolbar${n ? "" : " nosel"}">${this.selTools("cleanup", n, "data-sel-clear", free.length < 2 || free.every(id => this.cleanupSel.has(id)) ? null : { attr: "data-sel-all", label: this.t("selAllOfList", { count: num(free.length) }) }, max > MAX_PLAN_ACTIONS ? { label: this.t("selOverMax", { n: num(max), max: MAX_PLAN_ACTIONS }), over: true } : {})}<span class="toolgap"></span>${gone.length ? this.recorderChoice(true, gone.some(item => item.type === "entity")) : ""}${button("disable", off, "primary")}${leave.length ? `<button type="button" class="btn" data-cu-make="forget" ${this.cleanupBusy ? "disabled" : ""}>${this.t("cuForgetN", { n: num(leave.length) })}</button>` : ""}${button("remove", gone, "dangersoft")}</div>`;
  }

  // forget: only the devices of the choice, which stay known to their integration.
  cleanupMake(step) {
    const picked = this.cleanupPoints().filter(item => this.cleanupSel.has(item.oid));
    return this.createPlan(step === "forget" ? picked.filter(item => item.step === "remove" && item.kind === "remove_device").map(item => ({ ...item, kind: "forget_device" })) : picked.filter(item => item.step === step));
  }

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
    root.querySelectorAll("[data-cu-do]").forEach(el => el.onclick = () => { const [id, kind] = el.dataset.cuDo.split("|"), all = this.cleanupPoints(), item = all.find(x => x.id === id), many = id.startsWith("all:") && this._devPicks?.[id.slice(4)]; if (many) this.createPlan(all.filter(x => many.includes(x.oid))); else if (item) this.createPlan([{ ...item, kind: kind || item.kind }]); });
    root.querySelectorAll("[data-cu-make]").forEach(el => el.onclick = () => this.cleanupMake(el.dataset.cuMake));
  }
}

Object.assign(TEXT.de, {
  cuEmpty: "Hier ist nichts zu tun.", cuReady: "{n} bereit", cuWaits: "{n} warten noch", cuWaits1: "1 wartet noch", cuProvidedSub: "Die Integration kennt sie nicht mehr", cuUnusedSub: "Nur ein Hinweis", cuUnusedStats: "Nur ein Hinweis, {n} mit Statistik", cuForgetN: "{n} vergessen …", cuRemoveAll: "Alle {n} entfernen …", cuDeviceGone: "{n} Entitäten dieses Geräts liefert ihre Integration nicht mehr.",
  cunSub: "{a} können jetzt weg, {b} zuerst deaktivieren.", cunSub1: "{a} kann jetzt weg, {b} zuerst deaktivieren.", cunStep: "Nächster Schritt",
  cun_remove: "Kann jetzt weg", cun_disable: "Zuerst deaktivieren", cun_wait: "Wartet in Quarantäne",
  cunInHold: "In Quarantäne", cunHoldOver: "Quarantäne vorbei", cunLeft: "noch {n} Tage", cunLeft1: "noch 1 Tag", cunLifeless: "Keine Entität arbeitet", cunAsked: "Von dir ausgewählt", cunLifelessWhat: "Keine Entität dieses Geräts arbeitet noch.", cunAskedWhat: "Du hast das auf einer anderen Seite zum Deaktivieren ausgewählt.", cunHeld: "Seit {n} Tagen deaktiviert.", cunHeld1: "Seit 1 Tag deaktiviert.",
  cunMeansWait: "Entfernen geht in {n} Tagen. Fehlt dir bis dahin etwas, holst du es zurück.", cunMeansWait1: "Entfernen geht morgen. Fehlt dir bis dahin etwas, holst du es zurück.", cunMeansRemove: "Es verschwindet aus Home Assistant. Ob es ein Zurück gibt, sagt dir die Vorschau.", cunMeansOff: "Deaktivieren löscht nichts. Fehlt nach {n} Tagen nichts, kannst du es entfernen.", cunMeansOff1: "Deaktivieren löscht nichts. Fehlt nach 1 Tag nichts, kannst du es entfernen.", cunMeansOff0: "Deaktivieren löscht nichts. Danach kannst du es entfernen.",
  cunDisable: "Deaktivieren …", cunRemove: "Entfernen …", cunForget: "Gerät vergessen …", cunDisableN: "{n} deaktivieren …", cunRemoveN: "{n} entfernen …", cunLook: "Du siehst zuerst eine Vorschau. Geändert wird erst nach deiner Bestätigung.", cunFreeHint: "Danach ist es wieder aktiv wie vorher.",
  cunWay: "Der Weg", cunWayFound: "Gefunden", cunWayOff: "Deaktivieren", cunWayWait: "{n} Tage warten", cunWayWait1: "1 Tag warten", cunWayGone: "Entfernen", cunOffSince: "Deaktiviert seit", cunUsed: "Verwendet von", cunUnused: "keine bekannte Verwendung", cunMembers: "Entitäten dieses Geräts",
  cunFrom: "Woher es kommt", cunFromSub: "Ein Klick zeigt nur diese Integration", cunSoon: "Bald frei", cunSoonSub: "Danach kannst du es entfernen", cunBackSub: "Vergessen und wieder aufgetaucht: vermutlich ist es in der Integration noch eingerichtet",
});
Object.assign(TEXT.en, {
  cuEmpty: "Nothing to do here.", cuReady: "{n} ready", cuWaits: "{n} still wait", cuWaits1: "1 still waits", cuProvidedSub: "The integration no longer knows them", cuUnusedSub: "A hint only", cuUnusedStats: "A hint only, {n} with statistics", cuForgetN: "Forget {n} …", cuRemoveAll: "Remove all {n} …", cuDeviceGone: "The integration no longer provides {n} entities of this device.",
  cunSub: "{a} can go now, {b} to disable first.", cunSub1: "{a} can go now, {b} to disable first.", cunStep: "Next step",
  cun_remove: "Can go now", cun_disable: "Disable first", cun_wait: "Waits in quarantine",
  cunInHold: "In quarantine", cunHoldOver: "Quarantine over", cunLeft: "{n} days to go", cunLeft1: "1 day to go", cunLifeless: "No entity works", cunAsked: "Picked by you", cunLifelessWhat: "No entity of this device works any more.", cunAskedWhat: "You picked this on another page to be disabled.", cunHeld: "Disabled for {n} days.", cunHeld1: "Disabled for 1 day.",
  cunMeansWait: "It can be removed in {n} days. If you miss anything until then, you take it back.", cunMeansWait1: "It can be removed tomorrow. If you miss anything until then, you take it back.", cunMeansRemove: "It disappears from Home Assistant. The preview tells you whether there is a way back.", cunMeansOff: "Disabling deletes nothing. If nothing is missing after {n} days, you can remove it.", cunMeansOff1: "Disabling deletes nothing. If nothing is missing after 1 day, you can remove it.", cunMeansOff0: "Disabling deletes nothing. After that you can remove it.",
  cunDisable: "Disable …", cunRemove: "Remove …", cunForget: "Forget device …", cunDisableN: "Disable {n} …", cunRemoveN: "Remove {n} …", cunLook: "You see a preview first. Nothing changes before you confirm.", cunFreeHint: "After that it is active again as before.",
  cunWay: "The way", cunWayFound: "Found", cunWayOff: "Disable", cunWayWait: "Wait {n} days", cunWayWait1: "Wait 1 day", cunWayGone: "Remove", cunOffSince: "Disabled since", cunUsed: "Used by", cunUnused: "no known use", cunMembers: "Entities of this device",
  cunFrom: "Where it comes from", cunFromSub: "A click shows only this integration", cunSoon: "Soon free", cunSoonSub: "After that you can remove it", cunBackSub: "Forgotten and back again: it is probably still set up in the integration",
});
