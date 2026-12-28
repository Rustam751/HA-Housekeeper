// RepairNewMixin: the page "Repair" in the shared frame (33-worklist.js): what was found, with the tool for each of it.
// The assistants, the page of one sensor and the check are in 44-exchange.js, 83-replace-wizard.js and 56-sensor-errors.js.
const REPAIR_KIND = { values: ["mdi:chart-line-variant", "repairTaskCounter"], refs: ["mdi:swap-horizontal", "repairTaskReplace"], devices: ["mdi:devices", "repairTaskExchange"] };

class RepairNewMixin {
  // A jump to the wrong values. With none known the card beside the list looks for them.
  repairInto() {
    this.repairTask = null; this.counterOpen = ""; this.su = null;
    this.jumpInto("repair", { tab: "values" });
  }

  repairViewNew() {
    this.ensureJournal(); this.ensureSensorWatch(); this.followRepairs();
    if (this.repairTask === "repair_counter" && !(this.counterOpen && this.su)) this.repairTask = null; // a repaired sensor closed itself: back in the list
    const head = this.planHeader();
    if (this.repairTask) {
      const sensor = this.repairTask === "repair_counter", card = sensor ? this.counterCard() : this.repairTask === "exchange_device" ? this.exchangeCard() : this.rwCard();
      const back = sensor ? this.sensorCrumbs() : `<div class="crumbs"><button type="button" class="btn" data-repair-task="${this.esc(this.repairTask)}"><ha-icon icon="mdi:arrow-left"></ha-icon>${this.t("repair")}</button></div>`;
      return `<div class="stack">${head}${back}${this.stepsBar(0)}${card}</div>`;
    }
    const all = this.repairPoints(), scan = this.counterScan, unknown = kind => kind === "values" && !scan?.available, asked = this._wlFor ? null : all.find(item => item.id === this.wlOpen);
    const tiles = Object.entries(REPAIR_KIND).map(([id, [icon, label]]) => ({ id, icon, label: this.t(label), n: all.filter(item => item.kind === id).length, tone: "warn", text: this.t(!unknown(id) ? `rpnSub_${id}` : scan ? "rpnNoRecorder" : "counterNotChecked"), ...(unknown(id) && { value: "–" }) }));
    const tab = this.wlTileOf("repair", tiles, asked?.kind), items = all.filter(item => item.kind === tab), top = `${head}${this.counterError ? this.notice("err", this.counterError) : ""}`, types = item => (item.types || []);
    const html = this.worklist({
      id: "repair", tab, tiles, scan: true, top, alert: top, items, title: this.t(REPAIR_KIND[tab][1]), hint: this.t("rpnHint"), empty: this.t(unknown(tab) ? (scan ? "rpnNoRecorder" : "rpnNoneYet") : `rpnNone_${tab}`), flat: true,
      sub: this.tCount("rpnSub", all.length),
      filters: tab === "values" ? [{ name: "type", label: "rpnType", all: this.t("counterAllKinds"), options: ["jump", "dip", "spike"].filter(k => items.some(item => types(item).includes(k))).map(k => [k, this.t(`serrType_${k}`)]) }] : [],
      filterFns: { type: (item, v) => types(item).includes(v) },
      side: tab === "values" ? `${this.repairCheckCard()}${this.repairSensorCard()}` : this.repairStartCard(tab),
    });
    if (tab === "values" && scan?.available && !this._wlFull) this.serrSeen();
    return html;
  }

  // What is referred to but no longer exists: target -> its findings, the most wanted first. The dependencies count the same.
  missingRefs() {
    const missing = new Map();
    for (const f of this.openFindings()) if (!f.watching && this.brokenEntityFinding(f)) missing.set(f.affected_object, [...(missing.get(f.affected_object) || []), f]);
    return new Map([...missing].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])));
  }

  // What Housekeeper can repair here, the wrong values first: { kind values|refs|devices, … } for the list.
  repairPoints() {
    const open = this.openFindings().filter(f => !f.watching);
    const sensors = this.counterScan?.available ? this.counterScan.items.map(item => ({ item, f: this.serrWorst(item) })).sort((a, b) => this.serrRank(b.f, b.item.unit) - this.serrRank(a.f, a.item.unit)) : [];
    return [
      ...sensors.map(({ item, f }) => this.repairValue(item, f)),
      ...[...this.missingRefs()].map(([id, list]) => this.repairRef(id, list)),
      ...open.filter(f => f.rule_id === "device.down").map(f => this.repairDevice(f)),
    ].map(item => ({ ...item, group: this.t(REPAIR_KIND[item.kind][1]), tone: "warn" }));
  }

  repairValue(item, f) {
    const id = item.statistic_id, unit = item.unit || "", more = item.findings.length - 1, shift = this.serrShift(f, unit), change = this.serrChange(f), measure = f.type === "spike", v = this.serrValues(f), num = x => this.esc(this.serrNum(x, unit));
    const open = `data-serr-open="${this.esc(id)}"`, known = this.findObject(`entity:${id}`) ? `entity:${id}` : "";
    const said = this.t(f.type === "jump" ? "serrWhatJump" : "serrWhatValue", { was: this.serrNum(v.was, unit), right: this.serrNum(v.right, unit) });
    return {
      id: `s:${id}`, kind: "values", types: [...new Set(item.findings.map(x => x.type))], icon: "mdi:chart-line-variant", name: item.name, search: [item.name, id, ...item.findings.map(x => this.t(`serrType_${x.type}`))].join(" "), object: known,
      line: this.esc([this.t(`serrType_${f.type}`), this.serrSpan(f), more ? this.t("serrMore", { count: this.formatNumber(more) }) : ""].filter(Boolean).join(" · ")), value: shift,
      menu: () => this.rowMenuHtml([["mdi:chart-bar", "serrOpen", open], ["mdi:eye-off-outline", "rpnRight", `data-serr-ignore="${this.esc(id)}" data-name="${this.esc(item.name)}"`]]),
      detail: () => ({
        what: [this.t(`serrHow_${f.type}`), `${this.esc(said)}.`], means: change ? this.t(measure ? "rpnMeansDay" : "rpnMeansUse") : f.effect ? this.t(measure ? "serrNoExtreme" : "serrNoImpact") : "",
        action: `<button type="button" class="btn primary" ${open}>${this.t("rpnFix")}</button><p>${this.t("rpnFixHint")}</p>`,
        chart: change ? `<div class="fxq"><h3>${this.esc(change.effect ? this.serrEffectLabel(f.effect) : this.t("rpnValue"))}</h3><p class="rpnow"><span><small>${this.t("rpnNow")}</small><b class="dswas">${num(change.was)}</b></span><ha-icon icon="mdi:arrow-right"></ha-icon><span><small>${this.t("rpnThen")}</small><b class="dsnow">${num(change.right)}</b></span></p></div>` : "",
        facts: [[this.t("rpnWhen"), this.esc(this.serrSpan(f))], [this.t("rpnCount"), this.formatNumber(item.findings.length)], [this.t("chId"), `<span class="mono">${this.esc(id)}</span>`]],
      }),
    };
  }

  // One entity that is gone, with every place that still names it.
  repairRef(id, list) {
    const users = [...new Set(list.map(f => this.findingKey(f)))].map(key => ({ key, item: this.findObject(key) })), name = u => u.item?.name || u.key.slice(u.key.indexOf(":") + 1), names = users.map(name);
    const suggest = list.map(f => f.suggestions?.[0]).find(Boolean), replace = `data-act-replace="${this.esc(id)}"${suggest ? ` data-repl-new="${this.esc(suggest)}"` : ""}`, since = list.map(f => f.first_detected_at).filter(Boolean).sort()[0];
    return {
      id: `m:${id}`, kind: "refs", icon: "mdi:link-variant-off", name: id, search: `${id} ${names.join(" ")}`, value: this.tCount("rpnPlaces", users.length),
      line: this.esc(this.t("rpnStillIn", { names: names.slice(0, 2).join(", ") + (names.length > 2 ? ` +${this.formatNumber(names.length - 2)}` : "") })),
      // The decisions of a finding are about one place; with several each is decided at its own.
      menu: () => (list.length === 1 ? this.rowMenu(list[0]) : this.rowMenuHtml([["mdi:swap-horizontal", "actReplaceThis", replace]])),
      detail: () => ({
        what: this.tCount("rpnGone", users.length, { name: `<b>${this.esc(id)}</b>` }), means: this.t("rpnGoneMeans"),
        action: `<button type="button" class="btn primary" ${replace}>${this.t("rpnReplace")}</button><p>${this.t("rpnReplaceHint")}</p><p class="factnote">${this.t("rwSamePoint")}</p>`,
        facts: [[this.t("sortSince"), since ? this.esc(this.formatDate(since)) : ""], [this.t("rpnSuggest"), suggest ? `<span class="mono">${this.esc(suggest)}</span>` : ""]],
        extra: `<div class="fxq"><h3>${this.t("rpnPlacesTitle")}</h3>${users.slice(0, 20).map(u => this.wlLine(name(u), this.t(u.key.split(":")[0]), "", u.item ? `data-object="${this.esc(u.key)}"` : "")).join("")}${users.length > 20 ? `<p>${this.t("fxMoreN", { n: this.formatNumber(users.length - 20) })}</p>` : ""}</div>`,
      }),
    };
  }

  repairDevice(f) {
    const key = `device:${f.object_id}`, x = this.findObject(key) || { object_type: "device", object_id: f.object_id, name: f.object_id }, model = [x.manufacturer, x.model].filter(Boolean).join(" ");
    const members = this.data.objects.filter(o => o.object_type === "entity" && o.device_id === f.object_id).length, count = members ? this.tCount("deviceEntities", members) : "";
    return {
      id: `d:${f.object_id}`, kind: "devices", icon: "mdi:devices", name: x.name || f.object_id, search: `${x.name} ${model} ${f.object_id}`, object: key, line: this.esc([model, count].filter(Boolean).join(" · ")), value: f.first_detected_at ? this.relTime(f.first_detected_at) : "",
      menu: () => this.rowMenu(f),
      detail: () => ({
        what: this.esc(this.fcPlainParts(f, key, x).what), means: this.t("rpnDeviceMeans"),
        action: `<button type="button" class="btn primary" data-act-exchange="${this.esc(f.object_id)}">${this.t("rpnExchange")}</button><p>${this.t("rpnExchangeHint")}</p><p class="factnote">${this.t("rwSamePoint")}</p>`,
        facts: [[this.t("sortSince"), f.first_detected_at ? this.esc(this.formatDate(f.first_detected_at)) : ""], [this.t("device"), this.esc(model)], [this.t("objColEntities"), members ? this.formatNumber(members) : ""]],
      }),
    };
  }

  // The tool without a finding, for example before something is rebuilt.
  repairStartCard(tab) {
    const refs = tab === "refs", text = refs ? ["rpnStartRefs", "rpnStartRefsSub", "rpnStartRefsGo", "rpnReplaceSub"] : ["rpnStartDev", "rpnStartDevSub", "rpnStartDevGo", "rpnExchangeSub"];
    return this.wlCard(this.t(text[0]), this.t(text[1]), `<div class="ovcbody"><button type="button" class="btn" data-repair-task="${refs ? "replace_wizard" : "exchange_device"}">${this.t(text[2])}</button><p class="factnote">${this.t(text[3])}</p></div>`);
  }

  // The values of a sensor nobody complained about.
  repairSensorCard() {
    if (this.counterScan?.available === false) return "";
    const search = `<details class="howto serrother" data-lmenu="serrother"${this._listMenu === "serrother" ? " open" : ""}><summary>${this.t("rpnAnySensor")}</summary>${this.pickerBox("counter", this.t("monitorSearch"), `aria-label="${this.esc(this.t("serrPick"))}"`)}<small class="u-dim">${this.t("serrOtherHint")}</small></details>`;
    return this.wlCard(this.t("rpnStartVal"), "", search).replace("wlcard", `wlcard${this._picker?.name === "counter" && this._picker.open ? " ovvis" : ""}`);
  }

  // The check for wrong values: how it stands, the weekly switch and what the person took for right.
  repairCheckCard() {
    const w = this.sensorWatch, s = this.counterScan;
    if (s && !s.available) return this.wlCard(this.t("rpnCheck"), "", `<p class="factnote pad">${this.t("counterNoRecorder")}</p>`);
    const run = w?.running, live = run ? this.t(run.total ? "serrProgress" : "counterScanning", { done: this.formatNumber(run.done), total: this.formatNumber(run.total) }) : this.counterLoading ? this.t("counterScanning") : "";
    const when = live || (s && this.counterScanAt ? this.t("serrChecked", { when: this.relTime(new Date(this.counterScanAt).toISOString()), count: this.formatNumber(s.checked) }) : this.t(w || this.counterError ? "counterNotChecked" : "counterScanning"));
    const go = live ? `<button type="button" class="btn" data-counter-cancel>${this.t("counterCancel")}</button>` : `<button type="button" class="btn" data-counter-scan>${this.t("rpnCheckNow")}</button>`;
    const weekly = w ? `<label class="optswitch serrweekly"><input class="policyswitch" type="checkbox" role="switch" data-serr-weekly ${w.enabled ? "checked" : ""}><span><strong>${this.t("serrWeekly")}</strong><small>${this.t("rpnWeeklySub")}</small></span></label>` : "";
    const how = `<details class="howto"><summary>${this.t("rpnHow")}</summary><ul>${["jump", "dip", "spike"].map(k => `<li><strong>${this.t(`serrType_${k}`)}:</strong> ${this.t(`serrHow_${k}`)}</li>`).join("")}${s?.cycles ? `<li>${this.esc(this.tCount("counterCycles", s.cycles))}</li>` : ""}<li>${this.t("serrHowBackup")}</li></ul></details>`;
    const hidden = (w?.hidden || []).length ? `<details class="howto"><summary>${this.t("serrHiddenTitle")} (${this.formatNumber(w.hidden.length)})</summary>${w.hidden.map(i => this.wlLine(i.name, i.statistic_id, `<span class="link">${this.t("showFinding")}</span>`, `data-serr-unignore="${this.esc(i.statistic_id)}"`)).join("")}</details>` : "";
    return this.wlCard(this.t("rpnCheck"), "", `<div class="rpcheck"><span role="status">${this.esc(when)}</span>${go}</div>${weekly}${hidden}${how}`);
  }
}

Object.assign(TEXT.de, {
  rpnHint: "Jeder Schritt mit Vorschau und Bestätigung", rpnSub: "{n} Dinge lassen sich hier beheben.", rpnSub1: "Eine Sache lässt sich hier beheben.", rpnType: "Fehlerart",
  rpnNoneYet: "Falsche Werte wurden noch nicht gesucht.", rpnNone_values: "Keine falschen Werte gefunden.", rpnNone_refs: "Alle Verweise zeigen auf etwas, das es gibt.", rpnNone_devices: "Alle Geräte melden sich.",
  rpnSub_values: "Falsche Werte in Zählern und Messwerten", rpnSub_refs: "Verweise auf etwas, das es nicht mehr gibt", rpnSub_devices: "Geräte, die sich nicht mehr melden", rpnNoRecorder: "Ohne Recorder nicht prüfbar",
  rpnRight: "Ist richtig so, nicht mehr melden", rpnFix: "Werte ansehen und korrigieren …", rpnFixHint: "Du siehst vorher und nachher. Geändert wird erst nach deiner Bestätigung.", rpnMeansUse: "Der Verbrauch in dieser Zeit und jede Summe darüber stimmen nicht.", rpnMeansDay: "Höchst- und Tiefstwert dieses Tages stimmen nicht.",
  rpnValue: "Wert", rpnNow: "jetzt", rpnThen: "danach", rpnWhen: "Wann", rpnCount: "Fehler",
  rpnPlaces: "{n} Stellen", rpnPlaces1: "1 Stelle", rpnStillIn: "Steht noch in {names}", rpnGone: "{name} gibt es nicht mehr. {n} Stellen verweisen noch darauf.", rpnGone1: "{name} gibt es nicht mehr. Eine Stelle verweist noch darauf.", rpnGoneMeans: "Dort passiert nichts oder das Falsche.",
  rpnReplace: "Ersatz auswählen …", rpnReplaceHint: "Danach stellt Housekeeper alle Stellen in einem Zug um. Du siehst vorher eine Vorschau.", rpnSuggest: "Vorschlag", rpnPlacesTitle: "Steht noch in",
  rpnDeviceMeans: "Prüf zuerst Batterie und Strom. Erst wenn es wirklich defekt ist, lohnt der Tausch.", rpnExchange: "Gerät austauschen …", rpnExchangeHint: "Name, Bereich, Verlauf und Verweise gehen auf das neue Gerät über. Du siehst vorher eine Vorschau.",
  rpnStartRefs: "Ohne Befund ersetzen", rpnStartRefsSub: "Etwa beim Wechsel eines Zählers, einer Integration oder des Handys", rpnStartRefsGo: "Entität oder Aktion wählen …", rpnReplaceSub: "Verweise umstellen, bei Entitäten auch Statistik und ID übernehmen.", rpnStartDev: "Ohne Befund austauschen", rpnStartDevSub: "Wenn du ein Gerät gegen ein neues tauschst", rpnStartDevGo: "Geräte wählen …", rpnExchangeSub: "Name, Bereich, Verlauf und Verweise gehen auf das neue Gerät über.", rpnStartVal: "Ohne Befund prüfen", rpnAnySensor: "Werte eines Sensors prüfen",
  rpnCheck: "Suche nach falschen Werten", rpnCheckNow: "Jetzt prüfen", rpnWeeklySub: "Neue Fehler stehen dann hier und auf der Übersicht.", rpnHow: "So wird gesucht",
});
Object.assign(TEXT.en, {
  rpnHint: "Every step with a preview and your confirmation", rpnSub: "{n} things can be repaired here.", rpnSub1: "One thing can be repaired here.", rpnType: "Kind of error",
  rpnNoneYet: "Nobody has looked for wrong values yet.", rpnNone_values: "No wrong values found.", rpnNone_refs: "Every reference points to something that exists.", rpnNone_devices: "Every device reports.",
  rpnSub_values: "Wrong values in counters and measurements", rpnSub_refs: "References to something that is gone", rpnSub_devices: "Devices that no longer report", rpnNoRecorder: "Cannot be checked without a recorder",
  rpnRight: "This is right, stop reporting it", rpnFix: "Look at the values and correct them …", rpnFixHint: "You see before and after. Nothing changes until you confirm.", rpnMeansUse: "The consumption of this time and every total above it are wrong.", rpnMeansDay: "The highest and lowest value of this day are wrong.",
  rpnValue: "Value", rpnNow: "now", rpnThen: "after", rpnWhen: "When", rpnCount: "Errors",
  rpnPlaces: "{n} places", rpnPlaces1: "1 place", rpnStillIn: "Still in {names}", rpnGone: "{name} no longer exists. {n} places still refer to it.", rpnGone1: "{name} no longer exists. One place still refers to it.", rpnGoneMeans: "Nothing happens there, or the wrong thing.",
  rpnReplace: "Choose a replacement …", rpnReplaceHint: "Housekeeper then switches all places in one go. You see a preview first.", rpnSuggest: "Suggestion", rpnPlacesTitle: "Still in",
  rpnDeviceMeans: "Check battery and power first. Only a device that is really broken is worth exchanging.", rpnExchange: "Exchange the device …", rpnExchangeHint: "Name, area, history and references move to the new device. You see a preview first.",
  rpnStartRefs: "Replace without a finding", rpnStartRefsSub: "For example when changing a meter, an integration or your phone", rpnStartRefsGo: "Pick an entity or action …", rpnReplaceSub: "Switch references, for entities also take over statistics and ID.", rpnStartDev: "Exchange without a finding", rpnStartDevSub: "When you swap a device for a new one", rpnStartDevGo: "Pick the devices …", rpnExchangeSub: "Name, area, history and references move to the new device.", rpnStartVal: "Check without a finding", rpnAnySensor: "Check the values of a sensor",
  rpnCheck: "Search for wrong values", rpnCheckNow: "Check now", rpnWeeklySub: "New errors then show here and on the overview.", rpnHow: "How the search works",
});
