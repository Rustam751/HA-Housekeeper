// GraphNewMixin: the dependencies with a start that says where most hangs together, and an object between what it comes from and
// what uses it. The graph itself is that of 20-graph.js, the frame the one of 33-worklist.js.
const GF_LOGIC = ["automation", "script", "scene", "dashboard"], GF_TOP = 8, GF_DEVICES = 5, GF_SHOWN = 8, GF_WAY = 5;
const GF_LISTED = ["entity", "device", "area", "floor", "label", "config_entry", "integration", "automation", "script", "scene", "dashboard", "app"];
// The groups at each side in their order; `rest` takes what fits nowhere else, so that no connection is lost.
const GF_LEFT = ["trigger", "condition", "startedBy", "shows", "device", "integration", "area", "app", "restLeft"];
const GF_RIGHT = ["controls", "triggers", "conditionFor", "targetedBy", "shownOn", "gives", "inside", "hangs", "restRight"];

class GraphNewMixin {
  graphNew() {
    const item = this.graphSelected, find = `<div class="panel searchpanel"><div class="search">${this.pickerBox("graph", this.t("searchObject"), 'id="graphQuery"')}</div></div>`;
    const page = { id: "graph", tab: "main", tabs: [], items: [], scan: true, side: "" };
    // The line of the head belongs to pages with cards at their side; here it stands on both.
    const show = p => { const html = this.worklist({ ...page, ...p }); this._wlHead.sub = this.t("gfwSub"); return html; };
    if (!item) { const start = this.graphStart(); return show({ top: find, ...start }); }
    const key = this.objectKey(item), graph = this.useGraph();
    return show({ top: `${find}${this.graphWay(item)}`, body: `<div class="stack">${this.graphHead(item, key, graph)}${graph ? `${this.graphBar(item, key)}${this.graphPanel(item, key)}` : this.graphFlow(item, key)}</div>` });
  }

  // Whoever calls or shows an automation, a script or a scene names its entity: those connections belong to it as well.
  edgesInto(key) {
    const at = key.indexOf(":"), own = this.edgesTo(key);
    return ["automation", "script", "scene"].includes(key.slice(0, at)) ? [...own, ...this.edgesTo(`entity${key.slice(at)}`).filter(e => USAGE_RELATIONS.includes(e.relation) && e.source !== key)] : own;
  }

  // The object a connection leads to. A script without an entity of its own is still there.
  graphObject(key) {
    const id = key.slice(key.indexOf(":") + 1), type = id.split(".")[0];
    return this.findObject(key) || (key.startsWith("entity:") && ["automation", "script", "scene"].includes(type) && this.findObject(`${type}:${id}`)) || null;
  }

  // Only what the inventory lists can be missing from it; a tag or a file of the configuration never stands there.
  isGone(key) {
    const at = key.indexOf(":"), id = key.slice(at + 1);
    return GF_LISTED.includes(key.slice(0, at)) || (this.data.findings || []).some(f => f.affected_object === id && /missing/.test(f.rule_id));
  }

  // How many use an object, each counted once however many places it has.
  userCount(key) { return new Set(this.edgesInto(key).filter(e => USAGE_RELATIONS.includes(e.relation)).map(e => e.source)).size; }

  graphFigures() {
    return this.memo("graphFigures", [this.lang], () => {
      const most = [], uses = [], devices = [], name = o => o.name || o.object_id, order = (a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0]), this.lang);
      for (const o of this.data.objects) {
        const key = this.objectKey(o);
        if (o.object_type === "entity") { const n = this.userCount(key); if (n > 1) most.push([o, n]); }
        else if (GF_LOGIC.includes(o.object_type) && o.object_type !== "scene") { const n = new Set(this.edgesFrom(key).filter(e => USAGE_RELATIONS.includes(e.relation)).map(e => e.target)).size; if (n) uses.push([o, n]); }
        else if (o.object_type === "device") { const n = this.impact(o, key)?.hits.length || 0; if (n) devices.push([o, n]); }
      }
      return { most: most.sort(order).slice(0, GF_TOP), uses: uses.sort(order).slice(0, GF_TOP), devices: devices.sort(order).slice(0, GF_DEVICES) };
    });
  }

  graphPlace(item) { return [this.t(this.isHelper(item) ? "helperKind" : item.object_type), this.findObject(`area:${this.areaIdOf(item)}`)?.name || ""].filter(Boolean).join(" · "); }

  // Nothing chosen yet: where most hangs together, what points at nothing, and what a silent device would take along.
  graphStart() {
    const { most, uses, devices } = this.graphFigures(), gone = [...this.missingRefs()], card = (id, title, sub, body) => (body ? `<div data-gf-card="${id}">${this.wlCard(this.t(title), sub, body)}</div>` : "");
    const bars = list => list.map(([o, n]) => `<button type="button" class="wlby gfby" data-graph="${this.esc(this.objectKey(o))}"><span><b>${this.esc(o.name || o.object_id)}</b><small>${this.esc(this.graphPlace(o))}</small></span><strong>${this.formatNumber(n)}</strong>${this.wlBar((100 * n) / list[0][1])}</button>`).join("");
    const lost = gone.slice(0, GF_SHOWN).map(([id, list]) => { const users = [...new Set(list.map(f => this.findingKey(f)))]; return this.wlLine(id, this.t("gfwWanted", { name: this.compNames(users.map(k => this.findObject(k)?.name || k)) }), `<span class="pill red">${this.t("ivnMissing")}</span>`, `data-graph="${this.esc(users[0])}"`); }).join("");
    const side = card("gone", "gfwGone", this.tCount("gfwGoneSub", gone.length), lost && `${lost}<button type="button" class="fxall" data-jump="repair" data-jump-tab="refs">${this.t("gfwRepair")}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`)
      + card("device", "gfwDevice", this.t("gfwDeviceSub"), devices.map(([o, n]) => this.wlLine(o.name || o.object_id, this.findObject(`area:${this.areaIdOf(o)}`)?.name || "", `<b>${this.formatNumber(n)}</b>`, `data-graph="${this.esc(this.objectKey(o))}"`)).join(""));
    const main = card("most", "gfwMost", this.t("gfwMostSub"), bars(most)) + card("uses", "gfwUses", this.t("gfwUsesSub"), bars(uses));
    return { body: main ? `<div class="gftwo">${main}</div>` : `<div class="panel"><div class="emptymsg"><ha-icon icon="mdi:graph-outline"></ha-icon>${this.t("graphHint")}</div></div>`, side };
  }

  // The way here: where it began, the objects passed, the one that is open. The oldest are left out of sight, not forgotten.
  graphWay(item) {
    const from = this.graphOrigin, chev = '<ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>', trail = this.graphTrail, first = Math.max(0, trail.length - GF_WAY + 1);
    const home = from ? `<ha-icon icon="mdi:arrow-left"></ha-icon>` : "", label = from ? this.t("backToName", { name: from.selected ? from.selected.name : this.t(from.view) }) : this.t("gfwStart");
    const passed = trail.slice(first).map((o, i) => `${chev}<button type="button" data-gf-at="${first + i}">${this.esc(o.name || o.object_id)}</button>`).join("");
    return `<nav class="gfway" aria-label="${this.esc(this.t("gfwWay"))}"><button type="button" data-gf-at="home">${home}${this.esc(label)}</button>${first ? `${chev}<span>…</span>` : ""}${passed}${chev}<b aria-current="page">${this.esc(item.name || item.object_id)}</b></nav>`;
  }

  graphHead(item, key, graph) {
    const tone = this.tone(item.status);
    const toggle = graph ? "" : this.canGraph() ? `<div class="seg" role="group" aria-label="${this.esc(this.t("graphMode"))}">${[["list", "graphList"], ["graph", "graphGraph"]].map(([mode, label]) => `<button type="button" class="btn ${mode === "list" ? "primary" : ""}" data-pref="graphMode|${mode}" aria-pressed="${mode === "list"}">${this.t(label)}</button>`).join("")}</div>` : "";
    return `<div class="panel pathcard">${this.tile(item.object_type, tone === "ok" ? "" : tone)}<div><h2>${this.esc(item.name || item.object_id)} ${this.pill(item.status)}</h2><small>${this.esc(this.graphPlace(item))}</small></div><div class="gfacts">${toggle}<button type="button" class="btn" data-object="${this.esc(key)}">${this.t("details")}</button></div></div>`;
  }

  // The group an edge belongs to, seen from the object; `out`: it leaves the object.
  graphGroup(edge, out, logic, kind) {
    const r = edge.relation, type = (out ? edge.target : edge.source).split(":")[0];
    if (logic) {
      if (out && r === "TRIGGERS_ON") return "trigger";
      if (out && r === "USES_AS_CONDITION") return "condition";
      if (out && r === "SHOWS") return "shows";
      if (out && (r === "TARGETS" || r === "CALLS")) return "controls";
      if ((r === "TARGETS" || r === "CALLS") && kind !== "automation") return "startedBy"; // an automation may as well be switched off by it
    }
    if (!out) {
      const uses = { TRIGGERS_ON: "triggers", USES_AS_CONDITION: "conditionFor", TARGETS: "targetedBy", CALLS: "targetedBy", SHOWS: "shownOn", CONNECTED: "hangs" }[r];
      if (uses) return uses;
      if (["PROVIDES", "OWNS"].includes(r) && ["device", "config_entry"].includes(type)) return type === "device" ? "device" : "integration";
      if (r === "CONTAINS" && ["area", "floor"].includes(type)) return "area";
    } else if (r === "CONNECTED") return "app";
    else if (["PROVIDES", "OWNS", "CONTAINS"].includes(r)) return r === "CONTAINS" ? "inside" : "gives";
    // As in the graph: what it uses and what it comes from at the left, who uses it and what it leads to at the right.
    return out === USAGE_RELATIONS.includes(r) ? "restLeft" : "restRight";
  }

  graphGroups(item, key) {
    const logic = GF_LOGIC.includes(item.object_type), groups = new Map();
    const put = (id, other, says, sure, place) => { const g = groups.get(id) || new Map(), n = g.get(other) || { key: other, says: [], sure: false, places: 0, at: [] }; n.places++; if (place) n.at.push(place); n.sure ||= sure; if (!n.says.includes(says)) n.says.push(says); groups.set(id, g.set(other, n)); };
    const say = (r, way) => (TEXT.en[`rel${way}_${r}`] ? this.t(`rel${way}_${r}`) : r);
    for (const e of this.edgesInto(key)) put(this.graphGroup(e, false, logic, item.object_type), e.source, say(e.relation, "In"), !e.confidence || e.confidence === "certain", e.location);
    for (const e of this.edgesFrom(key)) put(this.graphGroup(e, true, logic), e.target, say(e.relation, "Out"), !e.confidence || e.confidence === "certain", e.location);
    const area = this.areaIdOf(item); // often only the device has one
    if (area && !logic && !groups.has("area") && this.findObject(`area:${area}`)) put("area", `area:${area}`, "", true);
    return groups;
  }

  graphNode(n, id) {
    const o = this.graphObject(n.key), type = n.key.split(":")[0], name = o?.name || n.key.slice(n.key.indexOf(":") + 1), maybe = n.sure ? "" : this.t("probable");
    if (!o && !this.isGone(n.key)) return `<div class="gfnode">${this.tile(type, "")}<span><b>${this.esc(name)}</b><small>${this.t(type)}</small></span></div>`;
    if (!o) return `<div class="gfnode gone" data-gone="${this.esc(n.key)}"><span class="tile red"><ha-icon icon="mdi:link-variant-off"></ha-icon></span><span><b>${this.esc(name)}</b><small>${this.t("ivnGone")}</small></span><span class="pill red">${this.t("ivnMissing")}</span></div>`;
    const tone = this.tone(o.status), users = id === "gives" && type === "entity" ? this.userCount(n.key) : 0;
    const at = [...new Set((n.at || []).filter(p => p !== "runtime_extraction").map(p => this.spotName(p)))], spots = at.length > 2 ? `${at.slice(0, 2).join(", ")} +${this.formatNumber(at.length - 2)}` : at.join(", ");
    const small = [this.t(this.isHelper(o) ? "helperKind" : type), id.startsWith("rest") ? n.says.join(", ") : "", spots || (n.places > 1 ? this.t("relPlaces", { n: this.formatNumber(n.places) }) : ""), users ? this.tCount("ivnUsed", users).replace(/[.。]$/, "") : "", maybe].filter(Boolean).join(" · ");
    return `<button type="button" class="gfnode${n.sure ? "" : " maybe"}" data-graph="${this.esc(this.objectKey(o))}" aria-label="${this.esc([name, small, n.says.join(", ")].filter(Boolean).join(", "))}">${this.tile(type, tone === "ok" ? "" : tone)}<span><b>${this.esc(name)}</b><small${at.length > 2 ? ` title="${this.esc(at.join(", "))}"` : ""}>${this.esc(small)}</small></span>${tone === "ok" ? "" : this.pill(o.status)}</button>`;
  }

  // From left to right: what it comes from or reacts to, the object, what it does or who uses it.
  graphFlow(item, key) {
    const logic = GF_LOGIC.includes(item.object_type), groups = this.graphGroups(item, key), open = this._gfOpen?.key === key ? this._gfOpen : null;
    const part = id => {
      const list = [...(groups.get(id)?.values() || [])];
      if (!list.length) return "";
      const all = list.length <= GF_SHOWN || open?.all || open?.[id], label = this.t(id.startsWith("rest") ? "gfwRest" : `gfw_${id}`);
      return `<div class="gfgroup" data-gf-group="${id}" role="group" aria-label="${this.esc(label)}"><h3>${label} <span class="pill mute">${this.formatNumber(list.length)}</span></h3>${(all ? list : list.slice(0, GF_SHOWN)).map(n => this.graphNode(n, id)).join("")}${all ? "" : `<button type="button" class="link" data-gf-more="${id}">${this.t("fxMoreN", { n: this.formatNumber(list.length - GF_SHOWN) })}</button>`}</div>`;
    };
    const left = GF_LEFT.map(part).join(""), right = GF_RIGHT.map(part).join(""), none = text => `<p class="factnote">${this.t(text)}</p>`, arrow = '<ha-icon class="gfarrow" icon="mdi:arrow-right" aria-hidden="true"></ha-icon>';
    const m = ["entity", "device", "config_entry", "integration"].includes(item.object_type) ? this.impact(item, key) : null;
    // Uses that the count of a failure leaves out, such as a person with its tracker: no reason to say that nobody would notice.
    const others = m && !m.hits.length ? new Set([...m.scope].flatMap(k => this.edgesTo(k).filter(e => USAGE_RELATIONS.includes(e.relation) && !m.scope.has(e.source)).map(e => e.source))).size : 0;
    const sure = m?.certain || 0, maybe = m?.probable || 0, says = !m ? "" : sure && maybe ? this.t("gfwBoth", { n: this.formatNumber(sure), m: this.formatNumber(maybe) }) : sure ? this.tCount("gfwSure", sure) : maybe ? this.tCount("gfwMaybe", maybe) : others ? this.tCount("ivnUsed", others) : this.t("gfwNobody");
    const tone = this.tone(item.status), self = `<div class="gfself">${this.tile(item.object_type, tone === "ok" ? "" : tone)}<b>${this.esc(item.name || item.object_id)}</b><small class="mono">${this.esc(item.object_id)}</small>${says ? `<p>${this.esc(says)}</p>` : ""}</div>`;
    const near = new Set(GF_RIGHT.flatMap(id => [...(groups.get(id)?.keys() || [])])), far = (m?.hits || []).filter(h => !near.has(h.key)), shown = far.length <= GF_SHOWN || open?.all || open?.far ? far : far.slice(0, GF_SHOWN);
    const lines = shown.map(h => { const o = this.findObject(h.key); return this.wlLine(o?.name || h.key.slice(h.key.indexOf(":") + 1), this.t(h.key.split(":")[0]), `<span class="pill ${h.certain ? "red" : "warn"}">${this.t(h.certain ? "certain" : "probable")}</span>`, o ? `data-graph="${this.esc(h.key)}"` : ""); }).join("");
    const more = shown.length < far.length ? `<p class="factnote"><button type="button" class="link" data-gf-more="far">${this.t("fxMoreN", { n: this.formatNumber(far.length - shown.length) })}</button></p>` : "";
    return `<section class="panel gfflow"><div class="panelhead"><div><h2>${this.t(logic ? "gfwTitleLogic" : "gfwTitle")}</h2><p>${this.t("gfwHint")}</p></div></div><div class="gfcols"><div class="gfcol">${left || none(logic ? "gfwNoCause" : this.isHelper(item) ? "gfwNoOrigin" : "gfwUnknown")}</div>${arrow}${self}${arrow}<div class="gfcol">${right || none(item.object_type === "dashboard" ? "gfwOnlyShows" : logic ? "gfwNoAction" : "gfwNoUse")}</div></div></section>${lines ? `<div data-gf-card="far">${this.wlCard(this.t("gfwFar"), this.t("gfwFarSub"), lines + more)}</div>` : ""}`;
  }

  // After a step the focus goes to what came up: the clicked box is gone with the old page.
  graphFocus(selector = ".wlpage .pathcard h2", at = 0) {
    const el = this.isClassic() ? null : this.shadowRoot?.querySelectorAll?.(selector)?.[at];
    if (!el?.focus) return;
    if (!el.matches("button")) el.setAttribute("tabindex", "-1");
    el.focus();
  }

  // After a scan the objects are new ones: the way keeps those that still exist.
  graphRenew() {
    const now = o => (o ? this.findObject(this.objectKey(o)) || null : null);
    this.graphTrail = this.graphTrail.map(now).filter(Boolean);
    if (this.graphSelected) this.graphSelected = now(this.graphSelected) || this.graphTrail.pop() || null;
    if (this.graphOrigin?.selected) Object.assign(this.graphOrigin, { selected: now(this.graphOrigin.selected), trail: (this.graphOrigin.trail || []).map(now).filter(Boolean) });
  }

  bindGraphNew(root) {
    root.querySelectorAll("[data-gf-more]").forEach(el => el.onclick = () => { const key = this.objectKey(this.graphSelected); this._gfOpen = { ...(this._gfOpen?.key === key ? this._gfOpen : { key }), [el.dataset.gfMore]: true }; this.render(); this.graphFocus(el.dataset.gfMore === "far" ? '[data-gf-card="far"] .wlline' : `[data-gf-group="${el.dataset.gfMore}"] .gfnode`, GF_SHOWN); });
    root.querySelectorAll("[data-gf-at]").forEach(el => el.onclick = () => {
      if (el.dataset.gfAt === "home") { this.graphTrail = []; this.graphBack(); return; }
      const at = Number(el.dataset.gfAt), obj = this.graphTrail[at];
      if (!obj) return;
      this.graphTrail.length = at; this.graphSelected = obj; this.graphLimit = GRAPH_NODE_STEP; this.render(); this.graphFocus();
    });
  }
}

Object.assign(TEXT.de, {
  gfwSub: "Was hängt womit zusammen?", gfwStart: "Start", gfwWay: "Weg", gfwHint: "Ein Klick auf einen Kasten geht dorthin weiter", gfwTitle: "Woher es kommt und wer es nutzt", gfwTitleLogic: "Was hineingeht und was passiert",
  gfwMost: "Daran hängt am meisten", gfwMostSub: "So viele Stellen nutzen es", gfwUses: "Nutzt am meisten", gfwUsesSub: "So viele Objekte braucht es", gfwGone: "Zeigt ins Leere", gfwGoneSub: "{n} Ziele gibt es nicht mehr", gfwGoneSub1: "1 Ziel gibt es nicht mehr", gfwWanted: "Gesucht von {name}", gfwRepair: "Unter Reparieren ansehen", gfwDevice: "Wenn dieses Gerät ausfällt", gfwDeviceSub: "So viele Stellen merken es",
  gfw_trigger: "Auslöser", gfw_condition: "Bedingungen", gfw_startedBy: "Wird gestartet von", gfw_shows: "Zeigt", gfw_device: "Gerät", gfw_integration: "Integration", gfw_area: "Bereich", gfw_app: "Hängt an",
  gfw_controls: "Steuert", gfw_triggers: "Löst aus", gfw_conditionFor: "Ist Bedingung für", gfw_targetedBy: "Wird gesteuert von", gfw_shownOn: "Wird gezeigt auf", gfw_gives: "Liefert", gfw_inside: "Darin", gfw_hangs: "Hängt daran", gfwRest: "Weitere Verbindungen",
  gfwSure: "Fällt es aus, merken das {n} Stellen.", gfwSure1: "Fällt es aus, merkt das 1 Stelle.", gfwMaybe: "Fällt es aus, merken das wahrscheinlich {n} Stellen.", gfwMaybe1: "Fällt es aus, merkt das wahrscheinlich 1 Stelle.", gfwBoth: "Fällt es aus, merken das {n} Stellen sicher und {m} wahrscheinlich.", gfwNobody: "Fällt es aus, merkt es keine bekannte Stelle.",
  gfwNoCause: "Kein Auslöser bekannt.", gfwNoOrigin: "Direkt in Home Assistant angelegt.", gfwUnknown: "Keine Herkunft bekannt.", tag: "NFC-Tag", gfwOnlyShows: "Ein Dashboard zeigt nur an.", gfwNoAction: "Kein gesteuertes Objekt bekannt.", gfwNoUse: "Housekeeper findet keine Stelle, die es nutzt.", gfwFar: "Merken es über Umwege", gfwFarSub: "Sie nutzen etwas, das von hier kommt",
});
Object.assign(TEXT.en, {
  gfwSub: "What is connected to what?", gfwStart: "Start", gfwWay: "Way", gfwHint: "A click on a box goes on to it", gfwTitle: "Where it comes from and who uses it", gfwTitleLogic: "What goes in and what happens",
  gfwMost: "Most depends on these", gfwMostSub: "How many places use it", gfwUses: "These need the most", gfwUsesSub: "How many objects it needs", gfwGone: "Points at nothing", gfwGoneSub: "{n} targets no longer exist", gfwGoneSub1: "1 target no longer exists", gfwWanted: "Wanted by {name}", gfwRepair: "Look at it in Repair", gfwDevice: "If this device fails", gfwDeviceSub: "How many places notice",
  gfw_trigger: "Triggers", gfw_condition: "Conditions", gfw_startedBy: "Started by", gfw_shows: "Shows", gfw_device: "Device", gfw_integration: "Integration", gfw_area: "Area", gfw_app: "Depends on",
  gfw_controls: "Controls", gfw_triggers: "Triggers", gfw_conditionFor: "Is a condition for", gfw_targetedBy: "Controlled by", gfw_shownOn: "Shown on", gfw_gives: "Provides", gfw_inside: "Inside", gfw_hangs: "Depends on it", gfwRest: "More connections",
  gfwSure: "If it fails, {n} places notice.", gfwSure1: "If it fails, 1 place notices.", gfwMaybe: "If it fails, {n} places probably notice.", gfwMaybe1: "If it fails, 1 place probably notices.", gfwBoth: "If it fails, {n} places notice for certain and {m} probably.", gfwNobody: "If it fails, no known place notices.",
  gfwNoCause: "No trigger known.", gfwNoOrigin: "Created directly in Home Assistant.", gfwUnknown: "No origin known.", tag: "NFC tag", gfwOnlyShows: "A dashboard only shows things.", gfwNoAction: "No controlled object known.", gfwNoUse: "Housekeeper finds no place that uses it.", gfwFar: "Notice it indirectly", gfwFarSub: "They use something that comes from here",
});
