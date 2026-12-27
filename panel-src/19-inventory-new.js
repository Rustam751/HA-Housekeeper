// InventoryNewMixin: the inventory with its table as before, and beside it what the open object is, where it belongs and who uses it.
// The table, its filters and the card of the types are in 19-inventory.js, the frame in 33-worklist.js.
const INV_LINES = 6, AREA_BARS = 6;

class InventoryNewMixin {
  // The area of an object: its own, else that of its device. An automation takes it from its entity in the registry.
  areaIdOf(item) {
    const twin = ["automation", "script", "scene"].includes(item.object_type) ? this.findObject(`entity:${item.object_id}`) : null;
    return item.area_id || twin?.area_id || (item.device_id && this.findObject(`device:${item.device_id}`)?.area_id) || "";
  }

  // [[id, name, how many]], the largest first.
  areaCounts() {
    return this.memo("areaCounts", [this.lang], () => {
      const by = new Map();
      for (const item of this.invObjects()) { const id = this.areaIdOf(item); if (id) by.set(id, (by.get(id) || 0) + 1); }
      return [...by].map(([id, n]) => [id, this.findObject(`area:${id}`)?.name || id, n]).sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1], this.lang));
    });
  }

  // The areas to filter by; one that no longer exists leaves the filter, or the list would stay empty with nothing to see why.
  get areaList() {
    const f = this.invState().f, set = this.isClassic() ? [] : this.lfList(f.area);
    if (!set.length) return set;
    const known = new Set(this.areaCounts().map(([id]) => id)), kept = set.filter(id => known.has(id));
    if (kept.length < set.length) { if (kept.length) f.area = kept; else delete f.area; }
    return kept;
  }

  // rows: what the filters leave; types: the card with the ring; table(open, tight): the list as on the classic page.
  inventoryNew({ rows, types, table }) {
    this._wlId = "inventory";
    const areas = this.areaCounts(), phone = this.fxMode() === "single", n = this.invObjects().length;
    const card = phone || !areas.length ? "" : this.wlCard(this.t("ivnAreas"), this.t("ivnAreasSub"), areas.slice(0, AREA_BARS).map(([id, name, count]) => this.wlBy(name, this.formatNumber(count), (100 * count) / areas[0][2], "", `area|${id}`)).join(""));
    return this.wlBeside({
      id: "inventory", list: "inventory", scan: true, whatLabel: "ivnWhat", sub: rows.length === n ? this.tCount("ivnSub", n) : this.t("ivnSubOf", { n: this.formatNumber(rows.length), m: this.formatNumber(n) }),
      rows, idOf: item => this.objectKey(item), point: item => this.invPoint(item), above: `<div class="ivntop${card ? "" : " one"}">${types}${card}</div>`, table,
    });
  }

  // A line that leads to another object: inside the list where it is part of it, else to its page.
  objectLine(key, sub) {
    const item = this.graphObject(key), id = key.slice(key.indexOf(":") + 1);
    if (!item && !this.isGone(key)) return this.wlLine(id, sub || this.t(key.split(":")[0]), "");
    if (item) key = this.objectKey(item);
    if (!item) return this.wlLine(id, sub || this.t("ivnGone"), `<span class="pill red">${this.t("ivnMissing")}</span>`);
    const listed = this.view === "inventory" && this.memo("invKeys", [], () => new Set(this.invObjects().map(o => this.objectKey(o)))).has(key);
    return this.wlLine(item.name || id, sub || this.t(item.object_type), '<ha-icon icon="mdi:chevron-right"></ha-icon>', `${listed ? "data-wl-show" : "data-object"}="${this.esc(key)}"`);
  }

  objectLines(label, lines, key) {
    if (!lines.length) return "";
    const more = lines.length - INV_LINES;
    return `<div class="fxq"><h3>${this.t(label)}</h3>${lines.slice(0, INV_LINES).map(([k, sub]) => this.objectLine(k, sub)).join("")}${more > 0 ? `<p><button type="button" class="link" data-object="${this.esc(key)}">${this.t("fxMoreN", { n: this.formatNumber(more) })}</button></p>` : ""}</div>`;
  }

  // One neighbour once, however many places connect the two; the first place says how.
  neighbours(edges, end) { const seen = new Map(); for (const e of edges) if (!seen.has(e[end])) seen.set(e[end], e.relation); return [...seen]; }

  // What the entry beside the table says about one object.
  invPoint(item) {
    const key = this.objectKey(item), type = item.object_type, device = item.device_id ? this.findObject(`device:${item.device_id}`) : null, usage = e => USAGE_RELATIONS.includes(e.relation);
    const users = this.neighbours(this.edgesInto(key).filter(usage), "source"), needs = this.neighbours(this.edgesFrom(key).filter(usage), "target");
    const gives = this.neighbours(this.edgesFrom(key).filter(e => ["PROVIDES", "OWNS"].includes(e.relation)), "target"), hangs = this.neighbours(this.edgesFrom(key).filter(e => e.relation === "CONNECTED"), "target"), inside = this.neighbours(this.edgesFrom(key).filter(e => e.relation === "CONTAINS"), "target");
    const area = this.findObject(`area:${this.areaIdOf(item)}`)?.name || "", entry = this.findObject(`config_entry:${item.config_entry_id || item.config_entry_ids?.[0]}`), integ = item.integration_name || entry?.integration_name || this.objectIntegrations(key)[0] || "";
    const broken = (this.data.findings || []).filter(f => this.brokenEntityFinding(f) && this.findingKey(f) === key), tone = this.tone(item.status), calm = tone === "ok" && !broken.length;
    const from = device && device.name ? device.name : type === "device" ? integ : "", since = item.status_since ? this.formatDate(item.status_since) : "";
    const known = [...new Set(broken.map(f => f.affected_object))], hint = broken.map(f => f.suggestions?.[0]).find(Boolean);
    const what = [this.t(area ? "ivnIsIn" : "ivnIs", { type: this.t(this.isHelper(item) ? "helperKind" : type), area }), from ? this.t("ivnFrom", { name: from }) : "",
      type === "entity" ? (users.length ? this.tCount("ivnUsed", users.length) : this.t("ivnUnused")) : needs.length ? this.tCount("ivnNeeds", needs.length) : ""].filter(Boolean).join(" ");
    const action = known.length ? `<button type="button" class="btn primary" data-act-replace="${this.esc(known[0])}"${hint ? ` data-repl-new="${this.esc(hint)}"` : ""}>${this.t("rpnReplace")}</button><p>${this.t("rpnReplaceHint")}</p>`
      : item.status === "orphaned" && ["entity", "device"].includes(type) ? `<button type="button" class="btn primary" data-jump="cleanup" data-jump-tab="${type === "device" ? "devices" : "entities"}">${this.t("ivnCleanup")}</button>`
        : `<button type="button" class="btn" data-graph-open="${this.esc(key)}"><ha-icon icon="mdi:source-fork"></ha-icon>${this.t("ivnGraph")}</button>`;
    return {
      name: item.name || item.object_id, icon: ICONS[type] || "mdi:help-circle-outline", group: this.t(type), tone: known.length ? "red" : calm ? "mute" : tone, pill: known.length ? this.t("missingReferences") : calm ? "" : this.statusLabel(item.status), object: key,
      what: this.esc(what), means: known.length ? this.esc(this.t("ivnBroken", { names: known.slice(0, 3).join(", ") + (known.length > 3 ? ` +${this.formatNumber(known.length - 3)}` : "") })) : calm || !since ? "" : this.esc(this.t("ivnState", { status: this.statusLabel(item.status), date: since })),
      action, menu: () => this.rowMenuHtml(this.objectRowMenu({ key })),
      facts: [[this.t("chId"), `<span class="mono">${this.esc(item.object_id)}</span>`], [this.t("sortIntegration"), this.esc(integ)], [this.t("ivnModel"), type === "device" ? this.esc([item.manufacturer, item.model].filter(Boolean).join(" ")) : ""], [this.t("compColVersion"), this.esc(item.integration_version || item.version || "")],
        [this.t("reason"), !calm && this.invReason(item) ? this.esc(this.t(item.reason)) : ""], [this.t("label"), this.esc((item.labels || []).map(id => this.findObject(`label:${id}`)?.name || id).join(", "))]],
      extra: this.objectLines("ivnUsers", users.map(([k, r]) => [k, [this.t(k.split(":")[0]), this.t(`relIn_${r}`)].join(" · ")]), key)
        + this.objectLines("ivnUses", needs.map(([k]) => [k, this.graphObject(k) ? this.t(k.split(":")[0]) : ""]), key)
        + this.objectLines("gfw_app", hangs.map(([k]) => [k, ""]), key)
        + this.objectLines("ivnGives", gives.map(([k]) => { const n = k.startsWith("entity:") ? this.userCount(k) : 0; return [k, n ? `${this.t("entity")} · ${this.tCount("ivnUsed", n)}` : this.t(k.split(":")[0])]; }), key)
        + this.objectLines("ivnInside", inside.map(([k]) => [k, ""]), key),
    };
  }
}

Object.assign(TEXT.de, {
  ivnSub: "{n} Objekte", ivnSub1: "1 Objekt", ivnSubOf: "{n} von {m} Objekten", ivnAreas: "Nach Bereich", ivnAreasSub: "Ein Klick zeigt nur diesen Bereich", ivnWhat: "Was ist das?",
  ivnIs: "{type}.", ivnIsIn: "{type} im Bereich {area}.", ivnFrom: "Kommt von {name}.", ivnUsed: "{n} Stellen nutzen es.", ivnUsed1: "1 Stelle nutzt es.", ivnUnused: "Housekeeper findet keine Stelle, die es nutzt.", ivnNeeds: "Nutzt {n} Objekte.", ivnNeeds1: "Nutzt 1 Objekt.",
  ivnBroken: "{names} gibt es nicht mehr. Der Teil, der darauf verweist, bleibt wirkungslos.", ivnState: "{status}, beobachtet seit {date}.", ivnGone: "gibt es nicht mehr", ivnMissing: "fehlt",
  ivnCleanup: "Unter Bereinigen ansehen", ivnGraph: "Verbindungen ansehen", ivnModel: "Modell", ivnUsers: "Verwendet von", ivnUses: "Nutzt", ivnGives: "Liefert", ivnInside: "Darin",
});
Object.assign(TEXT.en, {
  ivnSub: "{n} objects", ivnSub1: "1 object", ivnSubOf: "{n} of {m} objects", ivnAreas: "By area", ivnAreasSub: "A click shows only this area", ivnWhat: "What is this?",
  ivnIs: "{type}.", ivnIsIn: "{type} in the area {area}.", ivnFrom: "Comes from {name}.", ivnUsed: "{n} places use it.", ivnUsed1: "1 place uses it.", ivnUnused: "Housekeeper finds no place that uses it.", ivnNeeds: "Uses {n} objects.", ivnNeeds1: "Uses 1 object.",
  ivnBroken: "{names} no longer exists. The part that refers to it has no effect.", ivnState: "{status}, observed since {date}.", ivnGone: "no longer exists", ivnMissing: "missing",
  ivnCleanup: "Look at it in Clean up", ivnGraph: "Look at the connections", ivnModel: "Model", ivnUsers: "Used by", ivnUses: "Uses", ivnGives: "Provides", ivnInside: "Inside",
});
