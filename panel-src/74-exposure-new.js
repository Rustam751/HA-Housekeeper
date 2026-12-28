// ExposureNewMixin: the exposures in the shared frame (33-worklist.js): what stands out about what voice assistants and bridges
// may reach, and a table of who may do what. The former page, the lists of the assistants and the plans are in 30-exposure.js.
const EXPO_MEANT_KINDS = ["google_without_pin", "alias_duplicate", "sensitive_exposed", "diagnostic_exposed", "auto_expose", "llm_exposed"]; // as in exposure_known.py
const EXPO_ICONS = { google_without_pin: "mdi:lock-open-alert-outline", alias_duplicate: "mdi:microphone-outline", webhook_orphan: "mdi:webhook", llm_exposed: "mdi:cloud-outline", stale_exposed: "mdi:link-variant-off", auto_expose: "mdi:plus-circle-outline", diagnostic_exposed: "mdi:stethoscope" };
const EXPO_SHOWN = 20, EXPO_HA_PATH = "/config/voice-assistants/expose";

class ExposureNewMixin {
  exposureViewNew() {
    this.ensureExposure();
    const r = this.exposure, page = { id: "exposure", at: this.exposureAt, loading: this.exposureLoading, refresh: "data-expo-refresh" };
    const first = { id: "findings", label: this.t("expoTabFindings") };
    if (this.exposureError || !r) return this.worklist({ ...page, tabs: [first], tab: "findings", items: [], state: this.exposureError ? this.notice("err", this.exposureError) : this.skeleton("expoLoading") });
    const sources = this.expoSources(r), live = sources.filter(s => s.status === "ok"), off = sources.filter(s => s.status !== "ok"), items = this.expoPoints(r), due = items.filter(item => item.level !== "good");
    const tabs = [{ ...first, count: due.length, tone: due.some(item => item.level === "now") ? "red" : due.length ? "warn" : "" }, ...live.map(s => ({ id: s.id, label: s.label }))];
    const tab = this.viewTabOf("exposure", tabs, "findings"), source = live.find(s => s.id === tab);
    if (source) return this.worklist({ ...page, tabs, tab, items: [], body: this.expoSourceTab(r, source) });
    return this.worklist({
      ...page, tabs, tab, items, goodName: this.t("expoFyi"), title: this.t("expoTitle"), hint: this.t("expoTitleHint"), empty: this.t("expoNone"),
      sub: live.length ? this.t("expoSub", { n: this.formatNumber(r.exposed_total), list: live.map(s => s.label).join(", ") }) : "",
      levels: { now: this.t("expoLvNow"), soon: this.t("expoLvSoon"), good: this.t("expoLvGood") },
      filters: live.length > 1 ? [{ name: "assistant", label: "expoColAssistants", all: this.t("expoAllAlso"), options: live.map(s => [s.id, s.label]) }] : [],
      filterFns: { assistant: (item, v) => item.assistants.includes(v) },
      side: live.length ? this.expoGridCard(r, live) : "",
      foot: this.howCounted("expoFootnote"),
      below: off.length ? `<p class="factnote">${this.esc(off.map(s => `${s.label}: ${this.t(s.status === "inactive" ? "expoInactive" : s.status === "off" ? "expoOff" : "expoUnavailable")}`).join(" · "))}</p>` : "",
    });
  }

  // The findings as points. What only may be meant so is no task, unless something was added to what was meant so.
  expoPoints(r) {
    return r.findings.map(f => {
      const level = f.known ? "good" : f.kind === "google_without_pin" ? "now" : f.level === "warn" || f.added ? "soon" : "good", list = f.items || [];
      const names = f.domain || (list.length ? list.map(x => x.name) : f.assistants ? f.assistants.map(id => this.expoAssistantName(id)) : (f.integrations || []).map(x => x.title || x.domain));
      const line = [f.alias ? this.t("expoAliasAt", { alias: f.alias, assistant: this.expoAssistantName(f.assistant) }) : "", [].concat(names).slice(0, 5).join(", ")].filter(Boolean).join(" · ");
      const what = f.kind === "webhook_orphan" ? "expoUnitHook" : f.kind === "auto_expose" ? "expoUnitAssistant" : f.kind === "llm_exposed" ? "expoUnitEntry" : "expoUnitEntity";
      return {
        id: f.id, level, name: this.t(`expoKind_${f.kind}`), icon: EXPO_ICONS[f.kind] || "mdi:shield-alert-outline", line: this.esc(line), value: this.formatNumber(f.count), unit: this.tCount(what, f.count), pill: f.known ? this.t("expoMeant") : "",
        search: [this.t(`expoKind_${f.kind}`), f.alias, f.domain, ...list.flatMap(x => [x.name, x.entity_id]), ...(f.integrations || []).map(x => x.title)].join(" "),
        assistants: [...new Set([...list.flatMap(x => x.assistants || []), ...(f.assistants || []), ...(f.assistant ? [f.assistant] : []), ...(f.kind === "llm_exposed" ? ["conversation"] : [])])],
        menu: f.kind === "webhook_orphan" ? "" : () => this.rowMenuHtml([this.expoMeantRow(f, Boolean(f.known)), ["mdi:open-in-new", "openInHA", `data-ha-path="${EXPO_HA_PATH}"`]].filter(Boolean)),
        detail: () => this.expoDetail(f),
      };
    }).sort((a, b) => WL_LEVELS.indexOf(a.level) - WL_LEVELS.indexOf(b.level));
  }

  expoMeantRow(f, known, entityId = "") {
    return EXPO_MEANT_KINDS.includes(f.kind) ? [known ? "mdi:undo-variant" : "mdi:check-circle-outline", known ? "accUnknown" : "expoIsMeant", `data-expo-known="${this.esc(f.id)}|${known ? 0 : 1}|${this.esc(entityId)}"`] : null;
  }

  expoDetail(f) {
    const plan = f.known ? null : EXPO_PLAN_KINDS[f.kind], advice = this.t(`expoAdvice_${f.kind}`), busy = this.planBusy ? 'disabled aria-busy="true"' : "";
    const button = plan ? `<button type="button" class="btn primary" data-expo-plan="${f.kind}" ${busy}>${this.t(plan.label)}</button>` : f.kind === "alias_duplicate" && !f.known ? `<button type="button" class="btn primary" data-ha-path="${EXPO_HA_PATH}">${this.t("expoOpenNames")}</button>` : "";
    const all = [...(f.items || [])].sort((a, b) => Number(Boolean(a.known)) - Number(Boolean(b.known))), list = this.expoAll === f.id ? all : all.slice(0, EXPO_SHOWN), one = EXPO_ROW_MENU[f.kind] && f.kind !== "alias_duplicate" ? EXPO_ROW_MENU[f.kind] : () => [];
    const rows = list.map(item => {
      const menu = [...one(item, v => this.esc(v)), this.expoMeantRow(f, item.known, item.entity_id)].filter(Boolean);
      return `<li><button type="button" class="link" data-object="entity:${this.esc(item.entity_id)}">${this.esc(item.name || item.entity_id)}</button><small>${this.esc([item.entity_id, this.areaName(this.findObject(`entity:${item.entity_id}`) || {}), this.expoAssistantList(item.assistants), item.known && !f.known ? this.t("expoMeant") : ""].filter(Boolean).join(" · "))}</small>${menu.length ? this.rowMenuHtml(menu) : ""}</li>`;
    });
    const more = all.length > list.length ? `<button type="button" class="link" data-expo-all="${this.esc(f.id)}">${this.t("showAll")} (${this.formatNumber(all.length)})</button>` : f.count > all.length && all.length ? `<p class="factnote">${this.t("expoMore", { n: this.formatNumber(f.count - all.length) })}</p>` : "";
    return {
      what: [this.esc(this.expoFindingText(f.open_assistants?.length ? { ...f, assistants: f.open_assistants } : f)), f.added ? this.esc(this.tCount("expoAdded", f.open)) : ""],
      means: [this.t(`expoMean_${f.kind}`), button ? "" : f.known ? this.t("expoMeantSince", { date: this.formatDay(f.known.at) }) : f.kind === "llm_exposed" ? this.t("expoAdvice_llm_exposed") : advice],
      actionHtml: button ? `<div class="fxdo">${button}<p>${advice}</p></div>` : "",
      facts: (f.integrations || []).map(i => [i.title || i.domain, this.esc(this.t(`expoTarget_${i.target}`))]),
      extra: rows.length ? `<div class="fxq"><h3>${this.t("expoAffected")}</h3><ul class="wlitems">${rows.join("")}</ul>${more}</div>` : "",
    };
  }

  // Who may reach what: the kinds that open the house or show it, for each assistant that works. Counted by the server.
  expoGridCard(r, live) {
    const n = v => (v ? this.formatNumber(v) : "–"), google = "cloud.google_assistant";
    const body = (r.reach || []).map(k => `<tr><th scope="row">${this.t(`expoSens_${k.kind}`)}</th>${live.map(s => `<td>${n(k.counts[s.id])}${s.id === google && k.no_pin ? `<small class="bad">${this.t("expoNoPin", { n: this.formatNumber(k.no_pin) })}</small>` : ""}</td>`).join("")}</tr>`).join("");
    return this.wlCard(this.t("expoGrid"), this.t("expoGridSub"), `<div class="wlgridbox" role="region" tabindex="0" aria-label="${this.esc(this.t("expoGrid"))}"><table class="wlgrid"><thead><tr><td></td>${live.map(s => `<th scope="col">${this.esc(s.label.replace(" Assistant", ""))}</th>`).join("")}</tr></thead><tbody>${body}<tr class="sum"><th scope="row">${this.t("expoGridAll")}</th>${live.map(s => `<td>${n(s.count)}</td>`).join("")}</tr></tbody></table></div>`);
  }

  // Say that a finding, or one entity of it, is meant so, or take that back; the page reads again.
  async setExposureKnown(finding, known, entityId = "") {
    try { await this._hass.callWS({ type: "ha_housekeeper/exposure_known", finding, known, entity_id: entityId }); }
    catch (err) { this.failed(err); return; }
    await this.loadExposure();
  }

  bindExposureNew(root) {
    root.querySelectorAll("[data-expo-known]").forEach(el => el.addEventListener("click", ev => { ev.stopPropagation(); const [id, on, entity] = el.dataset.expoKnown.split("|"); this.setExposureKnown(id, on === "1", entity); }));
    root.querySelectorAll("[data-expo-all]").forEach(el => el.addEventListener("click", () => { this.expoAll = el.dataset.expoAll; this.render(); }));
  }
}

Object.assign(TEXT.de, {
  expoFyi: "Zur Kenntnis", expoTitle: "Was solltest du wissen?", expoTitleHint: "Was Assistenten sehen und steuern dürfen", expoSub: "{n} Entitäten freigegeben für {list}",
  expoLvNow: "Jemand könnte ohne PIN öffnen", expoLvSoon: "Stört oder ist übrig geblieben", expoLvGood: "In Ordnung, wenn du es so willst",
  expoIsMeant: "Das ist gewollt", expoMeant: "gewollt", expoMeantSince: "Du hast das am {date} als gewollt markiert. Kommt etwas dazu, meldet sich der Punkt wieder.", expoAdded: "{n} Einträge sind dazugekommen, seit du das als gewollt markiert hast.", expoAdded1: "1 Eintrag ist dazugekommen, seit du das als gewollt markiert hast.",
  expoAffected: "Betroffen", expoAliasAt: "„{alias}“ bei {assistant}", expoUnitEntity: "Entitäten", expoUnitEntity1: "Entität", expoUnitHook: "Webhooks", expoUnitHook1: "Webhook", expoUnitAssistant: "Assistenten", expoUnitAssistant1: "Assistent", expoUnitEntry: "Integrationen", expoUnitEntry1: "Integration",
  expoGrid: "Wer darf an was?", expoGridSub: "Freigegebene Entitäten je Assistent", expoGridAll: "Alle zusammen", expoNoPin: "{n} ohne PIN",
  expoMean_google_without_pin: "Wer Google in deiner Wohnung oder durch ein Fenster zuruft, kann damit öffnen.", expoMean_alias_duplicate: "Sagst du den Namen, trifft der Assistent vielleicht das falsche Gerät.", expoMean_webhook_orphan: "Das ist der Rest einer entfernten Integration. Die Adressen nehmen noch Nachrichten an, aber niemand verarbeitet sie.",
  expoMean_stale_exposed: "Der Assistent bietet Dinge an, die es nicht mehr gibt oder die aus sind.", expoMean_sensitive_exposed: "Über den Assistenten lässt sich damit öffnen, entschärfen oder erfahren, wer zu Hause ist.", expoMean_diagnostic_exposed: "Der Assistent kennt mehr Namen als nötig und versteht dich dadurch schlechter.",
  expoMean_auto_expose: "Kaufst du ein neues Gerät, kann der Assistent es sofort steuern, auch ein Schloss.", expoMean_llm_exposed: "Der Anbieter sieht damit, wie deine Räume heißen und was gerade an ist.",
});
Object.assign(TEXT.en, {
  expoFyi: "Good to know", expoTitle: "What should you know?", expoTitleHint: "What assistants may see and control", expoSub: "{n} entities exposed to {list}",
  expoLvNow: "Someone could open without a PIN", expoLvSoon: "Gets in the way or is left over", expoLvGood: "Fine if you want it that way",
  expoIsMeant: "This is meant so", expoMeant: "meant so", expoMeantSince: "You said on {date} that this is meant so. If something is added, it shows up again.", expoAdded: "{n} entries were added since you said that this is meant so.", expoAdded1: "1 entry was added since you said that this is meant so.",
  expoAffected: "Affected", expoAliasAt: "“{alias}” at {assistant}", expoUnitEntity: "entities", expoUnitEntity1: "entity", expoUnitHook: "webhooks", expoUnitHook1: "webhook", expoUnitAssistant: "assistants", expoUnitAssistant1: "assistant", expoUnitEntry: "integrations", expoUnitEntry1: "integration",
  expoGrid: "Who may reach what?", expoGridSub: "Exposed entities per assistant", expoGridAll: "All together", expoNoPin: "{n} without PIN",
  expoMean_google_without_pin: "Whoever calls out to Google in your home or through a window can open with it.", expoMean_alias_duplicate: "When you say the name, the assistant may pick the wrong device.", expoMean_webhook_orphan: "This is left over from a removed integration. The addresses still take messages, but nothing handles them.",
  expoMean_stale_exposed: "The assistant offers things that are gone or switched off.", expoMean_sensitive_exposed: "Through the assistant one can open, disarm or learn who is at home.", expoMean_diagnostic_exposed: "The assistant knows more names than needed and understands you less well.",
  expoMean_auto_expose: "When you buy a new device, the assistant can control it at once, even a lock.", expoMean_llm_exposed: "The provider sees what your rooms are called and what is on right now.",
});
