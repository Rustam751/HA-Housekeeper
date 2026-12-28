// The card "Key facts" of an object: what the head, the statement and the lists of its page do not say already.
// The recorder values come on request (the same load as the recorder view). Mixed into the panel in 99-register.js.
Object.assign(TEXT.de, {
  knownModel: "Modell", knownVia: "Angeschlossen über", knownEntities: "Entitäten", knownEntitiesHidden: "{n} versteckt oder deaktiviert",
  knownAgain: "Wieder aufgetaucht", knownAgainText: "Wurde am {date} vergessen und ist wieder da", knownLife: "Lebenslauf", knownLifeText: "{n} Schritte, mehr im Reiter „Verlauf“", knownCreated: "Angelegt", knownModified: "Geändert",
  knownAvail: "Verfügbarkeit", knownAvailText: "{pct} % in {days} Tagen", knownShared: "{n} gemeinsame Ausfälle, längster {longest}", knownKind: "Art", knownCustom: "Benutzerdefiniert", knownCore: "Kern", knownVersion: "Version {v}",
  knownScope: "Geräte, Entitäten", knownScopeBad: "{n} nicht verfügbar", knownRecShare: "Anteil am Recorder", knownRecText: "mindestens {n} Einträge pro Tag", knownRecShareOf: "etwa {share} % aller Einträge",
  knownMode: "Zustand", knownModeText: "{state} · Modus „{mode}“", knownOn: "An", knownOff: "Aus", knownRuns: "Läufe", knownRunsText: "{runs} Läufe, {errors} mit Fehler", knownRunsCond: "Bedingung hielt in {n} Fällen an", knownDuration: "Dauer", knownDurationText: "im Mittel {mean}, höchstens {max}",
  knownStructure: "Struktur", knownStructureText: "{t} Auslöser, {c} Bedingungen, {a} Aktionen", knownStructureScript: "{a} Aktionen", knownBlueprint: "Herkunft", knownBlueprintText: "Blueprint „{name}“",
  knownRefs: "Verweist auf", knownCalledBy: "Aufgerufen von", knownLastTriggered: "Zuletzt ausgelöst",
  knownLoad: "Recorder-Werte laden", knownLoading: "Wird geladen …",
  knownRunning: "Zustand", knownDevice: "Gerät", knownAttrs: "Eigenschaften", knownUnit: "Einheit", knownClass: "Geräteklasse", knownStateClass: "Zustandsklasse",
  knownWriteRate: "Schreibrate", knownRate: "{n} Einträge pro Tag", knownRank: "Platz {n} der lautesten", knownShare: "etwa {share} % aller Einträge", knownExcluded: "Wird nicht aufgezeichnet (Recorder-Filter)", knownQuiet: "Nicht unter den {n} lautesten Entitäten",
  knownUsedIn: "Verwendet in", knownUsedNone: "Nirgends verwendet", knownAssist: "Für Assistenten", knownAssistYes: "Freigegeben für {list}", knownAssistNo: "Nicht freigegeben",
  knownIgnoredYes: "Der Befund ist ausgeblendet", knownLog: "Logbuch", knownLogLine: "{n} Einträge, zuletzt „{title}“ am {date}", knownLogOne: "„{title}“ am {date}", knownCorr: "Zeitlicher Zusammenhang",
});
Object.assign(TEXT.en, {
  knownModel: "Model", knownVia: "Connected via", knownEntities: "Entities", knownEntitiesHidden: "{n} hidden or disabled",
  knownAgain: "Came back", knownAgainText: "Was forgotten on {date} and is back", knownLife: "Life", knownLifeText: "{n} steps, more in the tab “History”", knownCreated: "Created", knownModified: "Modified",
  knownAvail: "Availability", knownAvailText: "{pct} % in {days} days", knownShared: "{n} shared outages, longest {longest}", knownKind: "Kind", knownCustom: "Custom", knownCore: "Core", knownVersion: "Version {v}",
  knownScope: "Devices, entities", knownScopeBad: "{n} unavailable", knownRecShare: "Share of the recorder", knownRecText: "at least {n} records a day", knownRecShareOf: "about {share} % of all records",
  knownMode: "State", knownModeText: "{state} · mode “{mode}”", knownOn: "On", knownOff: "Off", knownRuns: "Runs", knownRunsText: "{runs} runs, {errors} with an error", knownRunsCond: "The condition stopped it {n} times", knownDuration: "Duration", knownDurationText: "{mean} on average, {max} at most",
  knownStructure: "Structure", knownStructureText: "{t} triggers, {c} conditions, {a} actions", knownStructureScript: "{a} actions", knownBlueprint: "Origin", knownBlueprintText: "Blueprint “{name}”",
  knownRefs: "Refers to", knownCalledBy: "Called by", knownLastTriggered: "Last triggered",
  knownLoad: "Load recorder values", knownLoading: "Loading …",
  knownRunning: "State", knownDevice: "Device", knownAttrs: "Properties", knownUnit: "Unit", knownClass: "Device class", knownStateClass: "State class",
  knownWriteRate: "Write rate", knownRate: "{n} records a day", knownRank: "Rank {n} of the loudest", knownShare: "about {share} % of all records", knownExcluded: "Not recorded (recorder filter)", knownQuiet: "Not among the {n} loudest entities",
  knownUsedIn: "Used in", knownUsedNone: "Used nowhere", knownAssist: "For assistants", knownAssistYes: "Exposed to {list}", knownAssistNo: "Not exposed",
  knownIgnoredYes: "The finding is hidden", knownLog: "Logbook", knownLogLine: "{n} entries, latest “{title}” on {date}", knownLogOne: "“{title}” on {date}", knownCorr: "Connection in time",
});

class KnownMixin {
  // One line of the details: label and value (ready HTML); `tone` red marks the value.
  knownLine(tone, label, value) { return `<dt>${label}</dt><dd${tone === "red" ? ' class="bad"' : ""}>${value}</dd>`; }

  knownLoadRecorder(id, type = "entity") {
    if (!this.storms && !this.stormsLoading) this.loadStorms();
    if (type === "entity" && !this.entityRec?.[id]?.data && !this.entityRec?.[id]?.loading) this.loadEntityRecorder(id);
  }

  knownQuarantine(id) {
    const q = this.quarantineOf(id);
    return q ? this.knownLine("warn", this.t("quarantine"), `${this.t("quarantineFact", { date: this.formatDate(q.since), days: this.daysSince(q.since) })}<span class="factaction">${this.releaseControl(q)}</span>`) : "";
  }

  knownWhen(label, value) { return value ? this.knownLine("mute", this.t(label), `${this.esc(this.formatDate(value))}<small>${this.esc(this.relTime(value))}</small>`) : ""; }

  // What the head, the statement and the lists of the page do not say already.
  knownEntity(item, key) {
    const id = item.object_id, t = (k, v) => this.t(k, v);
    const finding = this.data.findings.find(f => this.findingKey(f) === key);
    this.ensureExposure();
    const out = [];
    if (item.state !== null && item.state !== undefined) out.push(this.knownLine("mute", t("knownRunning"), this.esc(item.unit && !this.isPlace(item) ? `${item.state} ${item.unit}` : this.shownState(item))));
    out.push(this.knownWhen("propLastChanged", item.last_changed), this.knownWhen("propLastReported", item.last_changed ? item.last_reported || item.last_updated : ""), this.knownWhen("since", item.status_since));
    const expo = this.exposure;
    if (expo && !this.exposureError) {
      const hit = (expo.exposed_entities || []).find(e => e.entity_id === id);
      if (hit) out.push(this.knownLine("mute", t("knownAssist"), t("knownAssistYes", { list: this.esc(hit.assistants.map(a => this.expoAssistantName(a)).join(", ")) })));
      else if ((expo.exposed_total || 0) <= (expo.exposed_entities || []).length) out.push(this.knownLine("mute", t("knownAssist"), t("knownAssistNo")));
    }
    out.push(this.knownQuarantine(id));
    const corr = finding ? this.corrLine(finding.key) : "";
    if (corr) out.push(this.knownLine("mute", t("knownCorr"), this.esc(corr)));
    if (!this.recorderOpen(item)) out.push(this.recorderFacts(item));
    return out;
  }

  knownDevice(item) {
    const id = item.object_id, t = (k, v) => this.t(k, v), out = [], life = this.life?.get(id);
    if (life?.unstable) out.push(this.knownLine("warn", t("stability"), `<span class="pill ${life.unstable === "flapping" ? "red" : "warn"}">${t(life.unstable === "flapping" ? "relFlapping" : "relUnstable")}</span>`));
    const hidden = this.deviceEntityCounts(id).all.filter(o => o.disabled_by || o.hidden_by).length;
    if (hidden) out.push(this.knownLine("mute", t("knownEntities"), t("knownEntitiesHidden", { n: hidden })));
    if (item.sw_version) out.push(this.knownLine("mute", t("propFirmware"), this.esc(item.sw_version)));
    if (item.hw_version) out.push(this.knownLine("mute", t("propHardware"), this.esc(item.hw_version)));
    const via = item.via_device_id ? this.findObject(`device:${item.via_device_id}`) : null;
    if (via) out.push(this.knownLine("mute", t("knownVia"), this.propLink(this.objectKey(via), via.name)));
    out.push(this.knownWhen("since", item.status_since), this.knownQuarantine(id));
    const again = (this.data.recurring_devices || []).find(r => r.device_id === id);
    if (again) out.push(this.knownLine("warn", t("knownAgain"), t("knownAgainText", { date: this.esc(this.formatDate(again.forgotten_at)) })));
    return out;
  }

  knownEntry(item) {
    const id = item.object_id, t = (k, v) => this.t(k, v);
    const ents = (this.data.objects || []).filter(o => o.object_type === "entity" && o.config_entry_id === id);
    const bad = ents.filter(o => ["unavailable", "orphaned"].includes(o.status)).length, state = [];
    const row = this.reliability?.available ? this.reliabilityRow(item) : null;
    if (row && row.availability !== null && row.availability !== undefined) {
      const rtone = row.availability >= 99.5 ? "ok" : row.availability >= 95 ? "warn" : "red";
      state.push(this.knownLine(rtone, t("relFactAvail", { days: this.reliability.window_days }), `${this.formatNumber(row.availability)} %${row.shared_outages ? `<small>${t("knownShared", { n: row.shared_outages, longest: this.relDuration(row.longest_outage) })}</small>` : ""}`));
    }
    const origin = [];
    const kind = [item.custom ? t("knownCustom") : t("knownCore"), item.integration_version ? t("knownVersion", { v: this.esc(item.integration_version) }) : ""].filter(Boolean).join(" · ");
    origin.push(this.knownLine("mute", t("knownKind"), kind));
    if (this.realTime(item.created_at)) origin.push(this.knownLine("mute", t("knownCreated"), `${this.esc(this.formatDate(item.created_at))}${this.realTime(item.modified_at) ? `<small>${t("knownModified")}: ${this.esc(this.formatDate(item.modified_at))}</small>` : ""}`));
    const scope = [this.knownLine("mute", t("knownScope"), `${this.rmCount("rmDev", item.device_count ?? 0)} · ${this.rmCount("rmEnt", item.entity_count ?? ents.length)}${bad ? `<small>${t("knownScopeBad", { n: bad })}</small>` : ""}`)];
    const rec = [];
    const storms = this.data.meta.recorder_available && this.storms?.available && !this.storms.busy ? this.storms : null;
    if (storms) {
      const mine = (storms.entities || []).filter(e => e.entry_id === id);
      if (mine.length) {
        const perDay = mine.reduce((sum, e) => sum + e.per_day, 0), share = storms.per_day ? Math.round((1000 * perDay) / storms.per_day) / 10 : null;
        rec.push(this.knownLine(share >= 10 ? "warn" : "mute", t("knownRecShare"), `${t("knownRecText", { n: this.formatNumber(perDay) })}${share !== null ? `<small>${t("knownRecShareOf", { share: this.formatNumber(share) })}</small>` : ""}`));
      }
    }
    return [...state, ...scope, ...origin, ...rec, this.knownWhen("since", item.status_since)];
  }

  knownAutomation(item, key) {
    const t = (k, v) => this.t(k, v);
    const script = item.object_type === "script";
    const state = [this.knownLine("mute", t("knownMode"), t("knownModeText", { state: t(item.state === "on" || (script && item.status !== "disabled") ? "knownOn" : "knownOff"), mode: this.esc(item.mode || "single") }))];
    state.push(item.last_triggered ? this.knownWhen("knownLastTriggered", item.last_triggered) : script ? "" : this.knownLine("mute", t("knownLastTriggered"), t("never")));
    const row = this.runs ? this.runsRow(item) : null;
    if (row) {
      state.push(this.knownLine(row.errors ? "warn" : "ok", t("knownRuns"), `${t("knownRunsText", { runs: `${this.formatNumber(row.runs)}${row.lower_bound ? "+" : ""}`, errors: this.formatNumber(row.errors) })}${row.conditions ? `<small>${t("knownRunsCond", { n: this.formatNumber(row.conditions) })}</small>` : ""}<small>${this.runsTrend(row)}</small>`));
      state.push(this.knownLine("mute", t("knownDuration"), t("knownDurationText", { mean: this.runsDuration(row.mean_ms), max: this.runsDuration(row.max_ms) })));
    }
    const build = [];
    if (item.action_count || item.trigger_count || item.condition_count) build.push(this.knownLine("mute", t("knownStructure"), script ? t("knownStructureScript", { a: item.action_count || 0 }) : t("knownStructureText", { t: item.trigger_count || 0, c: item.condition_count || 0, a: item.action_count || 0 })));
    if (item.blueprint) build.push(this.knownLine("mute", t("knownBlueprint"), t("knownBlueprintText", { name: this.esc(String(item.blueprint)) })));
    const use = [];
    const by = {};
    for (const e of this.edgesTo(key)) { const type = e.source.split(":")[0]; if (["script", "scene", "automation"].includes(type)) by[type] = (by[type] || 0) + 1; }
    const called = Object.entries(by).map(([type, n]) => `${this.formatNumber(n)} ${t(type)}`).join(", ");
    if (called) use.push(this.knownLine("mute", t("knownCalledBy"), called));
    return [...state, ...build, ...use, this.knownWhen("since", item.status_since)];
  }

  // Every other object: since when it is known, and for an area how much is in it.
  knownOther(item, key) {
    const t = (k, v) => this.t(k, v), out = [];
    if (item.object_type === "area") {
      const devices = new Set(this.data.objects.filter(o => o.object_type === "device" && o.area_id === item.object_id).map(o => o.object_id));
      const entities = this.data.objects.filter(o => o.object_type === "entity" && (o.area_id === item.object_id || (!o.area_id && devices.has(o.device_id)))).length;
      out.push(this.knownLine("mute", t("knownScope"), `${this.rmCount("rmDev", devices.size)} · ${this.rmCount("rmEnt", entities)}`));
      if (!this.impact(item, key)?.hits.length) out.push(this.knownLine("mute", t("knownUsedIn"), `${t("knownUsedNone")}<small>${t("opAreaDirect")}</small>`));
    }
    out.push(this.knownWhen("since", item.status_since), this.knownQuarantine(item.object_id));
    return out;
  }

  // The details beside the statement, and the button for the recorder values where they matter.
  knownCard(item, key) {
    const type = item.object_type, t = (k, v) => this.t(k, v);
    const lines = { entity: () => this.knownEntity(item, key), device: () => this.knownDevice(item), config_entry: () => this.knownEntry(item), automation: () => this.knownAutomation(item, key), script: () => this.knownAutomation(item, key) }[type]?.() || this.knownOther(item, key);
    const needLoad = this.data.meta.recorder_available && type === "config_entry" && !this.storms?.available && !this.stormsError;
    if (needLoad) lines.push(this.knownLine("mute", t("knownRecShare"), `<button type="button" class="link" data-known-load="${this.esc(item.object_id)}" data-known-type="${type}" ${this.stormsLoading ? 'disabled aria-busy="true"' : ""}>${t(this.stormsLoading ? "knownLoading" : "knownLoad")}</button>`));
    const finding = type === "entity" ? this.data.findings.find(f => this.findingKey(f) === key) : null;
    const note = type === "entity" && item.status === "unavailable" && !finding && (this.data.meta.outage_info_minutes || 0) > 0 ? `<p class="factnote">${t("belowThreshold", { span: `${this.data.meta.outage_info_minutes} ${t("unitMin")}` })}</p>` : "";
    const rows = lines.filter(Boolean).join("");
    return rows || note ? `<section class="panel dside"><div class="panelhead"><h2>${t("facts")}</h2></div>${rows ? `<dl class="wlfacts">${rows}</dl>` : ""}${note}</section>` : "";
  }

  bindKnown(root) {
    root.querySelectorAll("[data-known-load]").forEach(el => el.onclick = () => this.knownLoadRecorder(el.dataset.knownLoad, el.dataset.knownType));
  }
}
