// ObjectPageMixin: the overview of an object. One statement says how it stands (with its cause, the next step and the
// buttons), below it what uses it or what it holds, beside it the details. Mixed into the panel in 99-register.js.
Object.assign(TEXT.de, {
  opValue: "Wert", opPlaceHidden: "Standort, wird nicht gezeigt",
  opAttrsHidden: "{n} Attribute sind verborgen, weil sie einen Standort oder Zugangsdaten enthalten können.", opAttrsHidden1: "1 Attribut ist verborgen, weil es einen Standort oder Zugangsdaten enthalten kann.",
  opFine: "Alles in Ordnung", opGone: "{id} gibt es nicht mehr", opNoIntegration: "Kein Zustand, weil die Integration nicht läuft", opWaits: "Wartet auf die Integration", opMeans: "Was heißt das?", opDo: "Was tun?",
  opAffected: "Betroffen", opVia: "über {names}", opInArea: "In diesem Bereich", opAreaDirect: "Ohne die Geräte und Entitäten darin", opShowEntry: "Integration ansehen", opCard: "Karte {n}", opAttrs: "Attribute", opCopyJson: "Als JSON kopieren", opDiagram: "Als Diagramm", opRemoveHa: "In Home Assistant löschen", opOffFirst: "Zuerst deaktivieren und abwarten", opOffFirstX: "So siehst du, ob doch etwas fehlt.", opAreaStay: "Sie haben danach keinen Bereich mehr.", opHistAll: "Alle", opHistNoticed: "Bemerkt", opHistPlans: "Pläne",
});
Object.assign(TEXT.en, {
  opValue: "Value", opPlaceHidden: "Location, not shown",
  opAttrsHidden: "{n} attributes are hidden because they may hold a location or credentials.", opAttrsHidden1: "1 attribute is hidden because it may hold a location or credentials.",
  opFine: "Everything is fine", opGone: "{id} no longer exists", opNoIntegration: "No state, because the integration is not running", opWaits: "Waiting for the integration", opMeans: "What does it mean?", opDo: "What to do?",
  opAffected: "Affected", opVia: "through {names}", opInArea: "In this area", opAreaDirect: "Without the devices and entities in it", opShowEntry: "Show integration", opCard: "Card {n}", opAttrs: "Attributes", opCopyJson: "Copy as JSON", opDiagram: "As a diagram", opRemoveHa: "Delete it in Home Assistant", opOffFirst: "Disable it first and wait", opOffFirstX: "This shows whether something is missing after all.", opAreaStay: "They have no area afterwards.", opHistAll: "All", opHistNoticed: "Noticed", opHistPlans: "Plans",
});

const OP_ICON = { ok: "mdi:check", warn: "mdi:alert-circle", red: "mdi:alert-outline", mute: "mdi:minus-circle", violet: "mdi:help-circle" };

// Where somebody is stays out of the panel, and so do tokens: the entities whose state is a place, and the attributes that carry one.
const PLACE_ENTITY = /^(person|device_tracker|zone|geo_location)\.|geocoded|_gps(_|$)|(^|[._])(latitude|longitude|geolocation|breitengrad|laengengrad)(_|$)|_(location|standort|adresse|street_address|home_address)$/;
const PLACE_ATTR = /latitude|longitude|altitude|gps|location|geocod|coordinate|^(?!.*(ip|mac)_?address).*address|^(in_)?zones?$/i;
const TOKEN_ATTR = /token|passw|secret|credential|api_?key|access_?key|private_?key|auth_?sig/i;
const TOKEN_VALUE = /[?&](access_)?(token|authsig|api_?key)=/i;
const PLACE_SAFE_ATTRS = new Set(["friendly_name", "icon", "device_class", "state_class", "unit_of_measurement", "source_type", "battery", "battery_level", "supported_features", "restored", "editable"]); // all that is shown of an entity that is a place

class ObjectPageMixin {
  isPlace(o) { return PLACE_ENTITY.test(o.object_id) || o.platform === "proximity" || ["latitude", "longitude"].some(k => k in (o.attributes || {})); }

  // The state as it may be shown: of a place only that it is away or unknown.
  shownState(o) { return this.isPlace(o) && !["unavailable", "unknown", null, undefined, ""].includes(o.state) ? this.t("opPlaceHidden") : o.state; }

  // The attributes as they may be shown, also inside of nested ones.
  shownAttributes(o) {
    const place = this.isPlace(o), secret = (k, v) => PLACE_ATTR.test(k) || TOKEN_ATTR.test(k) || (typeof v === "string" ? TOKEN_VALUE.test(v) : v !== null && typeof v === "object" && Object.entries(v).some(([key, value]) => secret(key, value)));
    return Object.fromEntries(Object.entries(o.attributes || {}).filter(([k, v]) => (!place || PLACE_SAFE_ATTRS.has(k)) && !secret(k, v)));
  }

  // "actions[0].target" as "Action 1", a place in a dashboard as "Card 2"; anything else as it is written.
  spotName(location) {
    const text = String(location || "");
    if (/^(triggers?|conditions?|actions?|sequence)[[/]\d/.test(text)) return this.sourceSpot(text).split(" · ")[0];
    const card = [...text.matchAll(/cards[[/](\d+)/g)][0];
    return /^views[[/]/.test(text) && card ? this.t("opCard", { n: Number(card[1]) + 1 }) : text;
  }

  // The places of one relation in words: up to two by name, else how many.
  spotNames(places) {
    const names = [...new Set(places.filter(p => p && p !== "runtime_extraction").map(p => this.spotName(p)))];
    return names.length > 2 ? this.t("relPlaces", { n: this.formatNumber(names.length) }) : names.join(", ");
  }

  opQ(label, text) { return text ? `<div class="fxq"><h3>${this.t(label)}</h3><p>${text}</p></div>` : ""; }

  // The statement on top. Without a problem one green line; else the reason as the title, the way to it and what to do.
  stateCard(item, key) {
    const d = this.diagnose(item), rating = this.ratingBlock(item, key), step = ACTION_TYPES.includes(item.object_type) ? this.nextStepBand(item, key) : "";
    if (!d && !rating) return "";
    const f = rating?.finding, tone = f && (!d || ["ok", "mute"].includes(d.tone)) ? "warn" : d.tone;
    const head = (title, sub) => `<div class="fxdt"><span class="tile ${tone}"><ha-icon icon="${OP_ICON[tone] || OP_ICON.ok}"></ha-icon></span><div><h2>${this.esc(title)}</h2>${sub ? `<p>${sub}</p>` : ""}</div></div>`;
    if (!f && ["ok", "mute"].includes(tone)) return `<section class="panel dv only"><div class="fxdb">${head(tone === "ok" && !this.polObjectCard(item) ? this.t("opFine") : this.statusLabel(item.status), `<span>${this.esc(d.cause)}</span>`)}</div></section>`;
    const entry = item.object_type === "entity" && item.config_entry_id ? this.findObject(`config_entry:${item.config_entry_id}`) : null;
    const entryDown = entry && !entry.disabled_by && (entry.state || "not_loaded") !== "loaded" && ["unavailable", null, undefined].includes(item.state) && !item.disabled_by;
    const gone = f?.classification === "broken_reference" && String(f.affected_object || "").includes(".") && this.missingEntities(key).length === 1 ? f.affected_object : "";
    const down = item.object_type === "config_entry" && !item.disabled_by && item.source !== "ignore" ? (item.reauth ? this.t("entryReauth") : (item.state || "loaded") !== "loaded" ? this.t(`cs_${item.state}`) : "") : "";
    // The chain already says how integration, device and entity stand; the rows below name what else is off.
    const rows = d?.rows || [], chain = entryDown ? rows.slice(0, item.device_id ? 2 : 1) : [], state = this.t("runtimeState");
    const error = entryDown ? entry.error : item.object_type === "config_entry" ? item.error : "";
    const off = rows.filter(r => !chain.includes(r) && !["ok", "mute"].includes(r.tone) && r.value !== error && !(entryDown && r.label === state) && !(down && r.label === this.t("status")) && !(gone && !r.extra && String(r.value).startsWith(gone)));
    // An object that is active but not well is named by what is off, not by its status.
    const lead = !f && this.tone(item.status) === "ok" && !entryDown && !down ? off.find(r => !r.link) : null;
    if (lead) off.splice(off.indexOf(lead), 1);
    const title = entryDown ? this.t("opNoIntegration") : down || (gone ? this.t("opGone", { id: gone }) : f ? this.findingTitle(f) : lead ? lead.value : this.statusLabel(item.status));
    const since = !f && !lead && item.status_since ? `<span>${this.esc(this.relTime(item.status_since))} (${this.esc(this.formatDate(item.status_since))})</span>` : "";
    const link = r => (r.link && this.findObject(r.link) ? `<button type="button" class="link" data-object="${this.esc(r.link)}">${this.esc(r.value)}</button>` : `<b>${this.esc(r.value)}</b>`);
    const chainHtml = chain.length ? `<ol class="dchain">${[...chain.map(r => [r.label, link(r), r.tone, r.badge]), [this.t("entity"), `<b>${this.esc(item.name)}</b>`, "mute", this.t("noState")]].map(([a, b, t, s]) => `<li><small>${this.esc(a)}</small>${b}<em class="${t}"><ha-icon icon="${{ ok: "mdi:check-circle", red: "mdi:close-circle", warn: "mdi:alert-circle" }[t] || "mdi:minus-circle"}"></ha-icon>${this.esc(s)}</em></li>`).join("")}</ol>` : "";
    const checks = off.length ? `<div class="checks">${off.map(r => this.checkRow(r)).join("")}</div>` : "";
    // Loading the integration anew is offered where its own page offers it.
    const reload = entryDown ? this.fixItems(entry, this.objectKey(entry)).items.find(it => it.attr.startsWith("data-act-reload")) : null;
    const entryButtons = entryDown && !step ? `<div class="dact"><button type="button" class="btn primary" data-object="${this.esc(this.objectKey(entry))}">${this.t("opShowEntry")}</button>${reload ? `<button type="button" class="btn" ${reload.attr}><ha-icon icon="${reload.icon}"></ha-icon>${reload.label}</button>` : ""}</div>` : "";
    const fix = !step && f?.key && ACTION_TYPES.includes(item.object_type) ? `<div class="dact"><button type="button" class="btn${entryButtons ? "" : " primary"}" data-fix-open="${this.esc(f.key)}">${this.t("actEdit")}</button></div>` : "";
    return `<section class="panel dv"><div class="fxdb">${head(title, `${rating?.sub || ""}${since}`)}${chainHtml}${checks}
      ${this.opQ("entryError", error && !d.cause.includes(error) ? this.esc(error) : "")}${this.opQ("opMeans", [d?.cause ? this.esc(d.cause) : "", ...(rating?.why || [])].filter(Boolean).join("</p><p>"))}${this.opQ("opDo", step ? "" : this.esc(d?.hint || ""))}${step}${entryButtons}${fix}</div></section>`;
  }

  checkRow(r) {
    const icon = { ok: "mdi:check-circle", warn: "mdi:alert-circle", red: "mdi:close-circle", mute: "mdi:minus-circle", violet: "mdi:help-circle" };
    return `<div class="check ${r.tone}"><ha-icon icon="${icon[r.tone] || icon.ok}"></ha-icon><b>${this.esc(r.label)}</b>${r.link && this.findObject(r.link) ? `<button type="button" class="linkbtn val" data-object="${this.esc(r.link)}">${this.esc(r.value)}</button>` : `<span class="val">${this.esc(r.value)}${r.extra ? ` · ${r.extra}` : ""}</span>`}${r.badge ? `<i class="pill ${r.tone}">${this.esc(r.badge)}</i>` : ""}</div>`;
  }

  // One line of a list: a known object opens; `pill` is ready HTML.
  opRow(key, note, pill = "", tone = "") {
    const obj = this.findObject(key), name = obj?.name || key.split(":").slice(1).join(":");
    return `<div class="row${obj ? "" : " static"}" ${obj ? `data-object="${this.esc(key)}" tabindex="0" role="button" aria-label="${this.esc(name)}"` : ""}>${this.tile(obj?.object_type || key.split(":")[0], tone)}<span class="row-text"><strong>${this.esc(name)}</strong><small>${this.esc(note)}</small></span>${pill}</div>`;
  }

  opList(id, title, rows, foot = "") {
    if (!rows.length) return "";
    const pg = this.paginate(id, rows);
    return `<section class="panel duse"><div class="panelhead"><h2>${this.t(title)} (${this.formatNumber(rows.length)})</h2></div>${pg.rows.join("")}${pg.footer}${foot ? `<div class="dfoot">${foot}</div>` : ""}</section>`;
  }

  // Off first, then by name; what is fine carries no pill.
  opSorted(objects) {
    const bad = o => (this.tone(o.status) === "red" ? 0 : this.tone(o.status) === "warn" ? 1 : 2);
    return [...objects].sort((a, b) => bad(a) - bad(b) || String(a.name || a.object_id).localeCompare(String(b.name || b.object_id)));
  }

  opObject(o, note) {
    const tone = this.tone(o.status), off = ["red", "warn"].includes(tone);
    return this.opRow(this.objectKey(o), note, off ? this.pill(o.status) : "", off ? tone : "");
  }

  usedNote(key) {
    const n = new Set(this.edgesTo(key).filter(e => USAGE_RELATIONS.includes(e.relation)).map(e => e.source)).size;
    return n ? this.tCount("usagePlaces", n) : this.t("knownUsedNone");
  }

  // What uses the object or something it owns, as rows: directly with the kind of use, else through which of its parts.
  userRows(item, key) {
    const m = this.impact(item, key);
    return (m?.hits || []).map(h => {
      const edges = this.edgesFrom(h.key).filter(e => m.scope.has(e.target) && USAGE_RELATIONS.includes(e.relation)), own = edges.filter(e => e.target === key);
      const via = [...new Set(edges.filter(e => e.target !== key).map(e => this.findObject(e.target)?.name || e.target.split(":").slice(1).join(":")))];
      const spots = this.spotNames(own.map(e => e.location));
      const how = own.length ? `${[...new Set(own.map(e => this.t(`relIn_${e.relation}`)))].join(", ")}${spots ? ` (${spots})` : ""}` : this.t("opVia", { names: via.length > 2 ? `${via.slice(0, 2).join(", ")} +${via.length - 2}` : via.join(", ") });
      return this.opRow(h.key, `${this.t(h.key.split(":")[0])} · ${how}`, h.certain ? "" : `<span class="pill warn">${this.t("probable")}</span>`);
    });
  }

  removalLink(item) { return this.removalOf(item) ? `<button type="button" class="link" data-removal>${this.t("rmTitle")}</button>` : ""; }

  // What an automation, script, scene or dashboard refers to: the missing first, then what is off.
  refsCard(item, key) {
    if (!["automation", "script", "scene", "dashboard"].includes(item.object_type)) return "";
    const refs = new Map(), add = (target, place) => (refs.get(target) || refs.set(target, []).get(target)).push(place);
    this.edgesFrom(key).filter(e => USAGE_RELATIONS.includes(e.relation)).forEach(e => add(e.target, e.location));
    const lost = this.data.findings.filter(f => this.findingKey(f) === key && f.rule_id.includes(".missing_") && f.affected_object), kinds = new Map();
    for (const f of lost) {
      const known = [...refs.keys()].find(k => k.split(":").slice(1).join(":") === f.affected_object), target = known || `${f.rule_id.split(".missing_")[1]}:${f.affected_object}`;
      if (!known) add(target, f.evidence?.[0]?.location);
      kinds.set(target, this.t(f.rule_id.split(".")[1]));
    }
    const note = (target, places) => [kinds.get(target) || this.t(target.split(":")[0]), this.spotNames(places)].filter(Boolean).join(" · ");
    const missing = [...refs].filter(([k]) => kinds.has(k)).map(([k, p]) => this.opRow(k, note(k, p), `<span class="pill red">${this.t("missing")}</span>`, "red"));
    const known = this.opSorted([...refs.keys()].filter(k => !kinds.has(k)).map(k => this.findObject(k)).filter(Boolean)).map(o => this.opObject(o, note(this.objectKey(o), refs.get(this.objectKey(o)) || [])));
    const other = [...refs].filter(([k]) => !kinds.has(k) && !this.findObject(k)).map(([k, p]) => this.opRow(k, note(k, p)));
    return this.opList(`oprefs-${key}`, "knownRefs", [...missing, ...known, ...other]);
  }

  // The entities of a device with what they say right now; from six on with search, filter and sort.
  deviceEntities(id) {
    const list = this.data.objects.filter(o => o.object_type === "entity" && o.device_id === id), said = o => (["unavailable", "unknown", null, undefined, ""].includes(o.state) || this.isPlace(o) ? "" : `${o.state}${o.unit ? ` ${o.unit}` : ""}`);
    if (!list.length) return "";
    const rows = list.map(o => ({ key: `entity:${o.object_id}`, type: "entity", name: o.name || o.object_id, sub: o.object_id, tone: this.tone(o.status), state: o.status, stateLabel: this.statusLabel(o.status), pill: this.pill(o.status), value: said(o), used: this.usedNote(`entity:${o.object_id}`) }));
    const extras = [{ key: "value", label: "opValue", get: r => r.value, cell: r => (r.value ? this.esc(r.value) : '<span class="muted novalue">–</span>') }, { key: "used", label: "usageCol", get: r => r.used, cell: r => `<span class="muted">${this.esc(r.used)}</span>` }];
    return `<section class="panel duse dents"><div class="panelhead"><h2>${this.t("propEntities")} (${this.formatNumber(list.length)})</h2></div>${this.objectTable(`members-${id}`, rows, { extras, menu: true, stripe: true, sort: "status" })}</section>`;
  }

  // Without the technical details the attributes stand folded at the end.
  plainAttributes(item) {
    if (this.showTech() || !Object.keys(this.shownAttributes(item)).length) return "";
    return `<section class="panel">${this.fold("op_attrs", { title: this.t("opAttrs"), count: this.formatNumber(Object.keys(this.shownAttributes(item)).length) }, this.attributesList(item), false)}</section>`;
  }

  // The lists below the statement: what a device, an integration or an area holds, and what uses the object.
  contentCards(item, key) {
    const type = item.object_type, all = this.data.objects, id = item.object_id;
    const part = o => (o.object_type === "device" ? [this.t("device"), [o.manufacturer, o.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ") : `${o.object_id} · ${this.usedNote(this.objectKey(o))}`);
    const rows = list => this.opSorted(list).map(o => this.opObject(o, part(o)));
    const users = this.userRows(item, key), foot = this.removalLink(item);
    if (type === "area") {
      const devices = all.filter(o => o.object_type === "device" && o.area_id === id), inside = new Set(devices.map(d => d.object_id));
      const entities = all.filter(o => o.object_type === "entity" && o.area_id === id && !inside.has(o.device_id));
      return this.opList(`oparea-${id}`, "opInArea", [...rows(devices), ...rows(entities)], users.length ? "" : foot) + this.opList(`opuse-${key}`, "intUsedTitle", users, foot);
    }
    if (type === "config_entry") {
      const parts = [...rows(all.filter(o => o.object_type === "device" && (o.config_entry_ids || []).includes(id))), ...rows(all.filter(o => o.object_type === "entity" && o.config_entry_id === id))];
      if (item.status === "problem") return this.opList(`opall-${id}`, "opAffected", [...parts, ...users], foot);
      return this.opList(`opall-${id}`, "intMembersTitle", parts, users.length ? "" : foot) + this.opList(`opuse-${key}`, "intUsedTitle", users, foot);
    }
    const parts = type === "device" ? this.deviceEntities(id) : "";
    const refs = this.refsCard(item, key);
    if (users.length || refs || !this.impact(item, key)) return parts + refs + this.opList(`opuse-${key}`, "intUsedTitle", users, foot);
    return `${parts}<section class="panel"><div class="panelhead"><h2>${this.t("intUsedTitle")}</h2></div><p class="factnote">${this.t("impactNoneText")} ${this.t("impactLimits")}</p>${foot ? `<div class="dfoot">${foot}</div>` : ""}</section>`;
  }

  // The attributes as a table; the JSON goes to the clipboard.
  attributesCard(item) {
    if (!Object.keys(item.attributes || {}).length) return "";
    const shown = this.shownAttributes(item), n = Object.keys(shown).length;
    return `<section class="panel dside"><div class="panelhead"><h2>${this.t("opAttrs")} (${this.formatNumber(n)})</h2><button type="button" class="btn" data-copy-id="${this.esc(JSON.stringify(shown, null, 2))}"><ha-icon icon="mdi:content-copy"></ha-icon>${this.t("opCopyJson")}</button></div>${this.attributesList(item)}</section>`;
  }
  attributesList(item) {
    const show = v => (v !== null && typeof v === "object" ? JSON.stringify(v) : String(v));
    const shown = Object.entries(this.shownAttributes(item)), hidden = Object.keys(item.attributes || {}).length - shown.length;
    return `<dl class="wlfacts">${shown.map(([k, v]) => `<dt>${this.esc(k)}</dt><dd><code>${this.esc(show(v))}</code></dd>`).join("")}</dl>${hidden ? `<p class="factnote">${this.tCount("opAttrsHidden", hidden)}</p>` : ""}`;
  }

  overviewPanel(item, key) {
    // Without a tab "Actions" the findings of the object are decided here.
    const decide = ACTION_TYPES.includes(item.object_type) ? "" : this.actionsCard(item, key);
    const side = `${this.knownCard(item, key)}${this.recorderOpen(item) ? this.entityRecorderCard(item) : ""}`;
    return `<div class="detailgrid${side ? "" : " one"}"><div class="stack">${this.stateCard(item, key)}${decide}${this.cardSourcesCard(item)}${this.polObjectCard(item)}${this.contentCards(item, key)}${this.plainAttributes(item)}</div>${side ? `<div class="stack">${side}</div>` : ""}</div>`;
  }
}
