// WorklistMixin: the shared frame of the rebuilt pages. Tabs, three levels, the list of points and the open point beside it.
// A page only brings its points and the cards at its side; the look and the behaviour are those of the findings page
// (15-findings-list.js), whose measuring of the columns this page shares.
const WL_LEVELS = ["now", "soon", "good"], WL_TONE = { now: "red", soon: "warn", good: "ok" };
const WL_CELL = { red: "now", warn: "soon", ok: "fine", mute: "whenever" };
// The pages whose forms stand in the place of the list: what is open there.
const WL_FORMS = { persons: ["phoneSwap", "personLeaves"], monitor: ["monitorForm", "monitorSelected"], reminders: ["remDraft"], changes: ["noteDraft"], journal: ["journalNote"], repair: ["repairTask"], exceptions: ["excForm", "vacOpen"] };
// The tab with the list on the pages that others lead to by its parts.
const WL_HOME = { journal: "plans", exceptions: "list" }; // the pages with tiles open the first one that holds something

class WorklistMixin {
  // A page in the new form is on screen: not the classic one, not the page of an object, not an assistant over the full width.
  wlOn() { return REBUILT_VIEWS.includes(this.view) && this.view !== "findingsNav" && !this.selected && !this.isClassic() && !this.fcWizOn() && !this.bpOpen && !(this.view === "inventory" && this.xp?.open) && !(WL_FORMS[this.view] || []).some(key => this[key]); }
  // Leads to one part of such a list. What was looked for there before is taken away: it would hide what the jump speaks of.
  jumpInto(view, { tab = "", ...parts } = {}) {
    if (this.isClassic()) return;
    const home = WL_HOME[view], open = tab || home || "", id = `wl_${view}_${open}`, f = Object.fromEntries(Object.entries(parts).filter(([, value]) => value).map(([name, value]) => [name, [value]]));
    (this.viewTab ||= {})[view] = open;
    this.wlOpen = this._wlFor = this.wlLevel = ""; this.wlPick = false; this.pages = {};
    if (!open || (home && open !== home)) return;
    if (this.lv[id]) { Object.assign(this.lv[id], { q: "", f }); this.persistLv(id); } else (this._lfPending ||= {})[id] = f;
  }
  wlAlone() { return Boolean(this.wlOpen) && Boolean(this.data) && this.wlOn() && this.fxMode() === "single"; }

  /* The page of one tab.
     id, tab, tabs [{ id, label, count (to look at; 0 and unknown stay empty), tone }] (none: no tab bar); sub, at, loading, refresh (data attribute), exportId (a page exporter): the head.
     scan: the button of the head scans again. headExtra: more buttons there, in front.
     cells: [{ n, name, sub, tone, filter "name|value" }]: figures over the list that filter it, for a page without levels.
     body: ready HTML instead of a list (a tab that keeps its content), with `side` beside its cards. state: HTML while there is nothing to list (loading, an error).
     items: [{ id, level now|soon|good, icon, name, line, viz, value, unit, what, means, action, menu, chart, facts [[label, value, bad]],
       extra, group, box, search, plus what the filters read }], already in the order of their weight. more: how many the server left out.
     tiles: the tiles of the page instead of its tabs (wlTiles). They count and lead, so there is no row of levels or figures; what these said
     stands in the heads of the groups (`levels`, or `say` { group: sentence }). always: the boxes stand there at once. flat: no heads.
     levels: a sentence for each level; without them the rows are grouped by `group` (groupTone: { group: tone } for its number). goodName: what the third level is called here.
     title, hint, listHint, axis, sorts, filters, filterFns, exporter, picking, bulk, pending (its data is not there yet), menuRows, windows, top, side, below, foot, alert (also over an entry that stands alone): optional HTML and options of the list. */
  worklist(p) {
    const key = `${p.id}|${p.tab}`, asked = !this._wlFor;
    // Another page or tab starts closed; what the address asked for (no page yet) stays open.
    // While the page loads its tab may still change: nothing is closed then.
    if (this._wlFor !== key && !p.state && !p.pending) { if (this._wlFor) { this.wlOpen = ""; this.wlLevel = ""; this.wlPick = false; } this._wlFor = key; }
    this.wlHeadOf(p);
    if (!p.picking && this.selOnly?.[p.id]) this.selOnly[p.id] = false; // with nothing picked "only the picked" ends, so the next pick does not narrow the list
    this._wlNav = []; this._wlFull = false; this._wlGoodName = p.goodName || ""; this._wlPicking = Boolean(p.picking);
    const tabs = p.tabs?.length ? `<div class="wltabs">${this.viewTabBar(p.id, p.tabs.map(t => ({ ...t, count: t.count || undefined })), p.tab)}${p.windows && !p.body ? `<div class="wlwin">${p.windows}</div>` : ""}</div>` : "";
    const tiles = p.tiles ? `${this.wlTiles(p.id, p.tiles, p.tab)}${p.windows && !p.body ? `<div class="wlwin">${p.windows}</div>` : ""}` : "";
    const frame = (inner, cls = "") => `<div class="fxpage wlpage${cls}">${tabs}${tiles}${inner}</div>`;
    if (p.body) return p.side ? frame(`${p.top || ""}<div class="fxcols"><div class="fxmain">${p.body}</div><div class="fxside">${p.side}</div></div>`, this.fxMode() === "single" ? " single" : " split") : frame(`${p.top || ""}${p.body}`);
    if (p.state) return frame(`${p.top || ""}<div class="panel">${p.state}</div>`);
    const mode = this.fxMode(), id = `wl_${p.id}_${p.tab}`, st = this.lvState(id, "rank", "asc"), at = new Map(p.items.map((item, i) => [item, i]));
    const sorts = [{ key: "rank", label: p.levels ? "sortImpact" : p.groupLabel || "sortImpact", dir: "asc", get: item => at.get(item) }, { key: "name", label: "sortName", dir: "asc", get: item => item.name }, ...(p.sorts || [])];
    if (st.sort === "rank") st.dir = "asc"; // the order of the weight has no other way round
    const filtered = this.refine(id, p.items, { text: item => item.search || item.name, filters: p.filterFns || {}, sorts, tie: item => item.id });
    const shown = p.levels && this.wlLevel ? filtered.filter(item => item.level === this.wlLevel) : filtered;
    if (p.exporter) { this.setExporter(id, p.exporter.name, p.exporter.header, () => p.exporter.rows(shown)); this._exporters[id].narrowed = Boolean(p.levels && this.wlLevel); }
    const open = Object.values(st.f).some(v => this.lfList(v).length), ranked = st.sort === "rank", narrowed = Boolean(st.q.trim() || open || this.wlLevel);
    const todo = p.items.some(item => item.level !== "good");
    // What is in order is folded on a phone, unless it is all there is or somebody looks for it.
    const foldable = Boolean(p.levels) && ranked && !narrowed && todo, unfolded = !foldable || this.foldOpen("wl_good", mode !== "single");
    let nav = unfolded ? shown : shown.filter(item => item.level !== "good");
    if (this.wlOpen && !nav.some(item => item.id === this.wlOpen) && shown.some(item => item.id === this.wlOpen)) nav = shown;
    if (asked) this.wlTurn(id, (unfolded ? shown : shown.filter(item => item.level !== "good")).map(item => item.id));
    const pg = this.paginate(id, unfolded ? shown : shown.filter(item => item.level !== "good"));
    const current = this.wlCurrent(nav, pg.rows[0]);
    this._wlNav = nav; this._wlId = id; this._wlRows = pg.rows;
    if (mode === "single" && current) { this._wlFull = true; return `<div class="fxpage wlpage alone">${p.alert || ""}${this.wlDetail(p, current, nav)}</div>`; }
    const list = this.wlList(p, { id, st, sorts, shown, pg, current, ranked, narrowed, foldable, unfolded });
    const side = p.side || "", detail = current ? this.wlDetail(p, current, nav) : "", wide = mode === "wide" && (detail || side), bare = !detail && !side;
    const cols = mode === "single" || bare ? "single" : wide && detail && side ? "wide" : "split";
    return frame(`${p.top || ""}${p.tiles ? "" : p.levels ? this.wlLevels(p) : p.cells ? this.wlCells(p.cells, st) : ""}<div class="fxcols"><div class="fxmain">${list}${p.below || ""}</div>${detail}${side && (!detail || cols === "wide") ? `<div class="fxside">${side}</div>` : ""}</div>`, ` ${cols}`);
  }

  // The list turns to the page the open entry stands on.
  wlTurn(list, ids) { const at = this.wlOpen ? ids.indexOf(this.wlOpen) : -1; if (at >= 0) this.pages[list] = Math.floor(at / this.pageSize) + 1; }

  wlHeadOf(p) { this._wlHead = { sub: p.state || (p.body && !p.side && !p.tiles) ? "" : p.sub || "", at: p.at || null, loading: Boolean(p.loading), refresh: p.refresh || "", hint: p.refreshHint || "", exportId: p.state ? "" : p.exportId || "", scan: Boolean(p.scan), extra: p.headExtra || "" }; }

  /* A page that keeps its own table: a row opens beside it instead of on another page.
     list (the id of its list state), rows (all that the filters leave, in their order), idOf(row), point(row): the entry as in `items` above,
     worked out only for the open one. above, side: HTML. table(id, tight): HTML with the open row marked; tight: it shares its width with the entry.
     A row carries `wlRowAttrs(id, open, name)`. */
  wlBeside(p) {
    const key = `${p.id}|`, mode = this.fxMode();
    if (this._wlFor !== key) { if (this._wlFor) this.wlOpen = ""; this._wlFor = key; }
    this.wlHeadOf(p); this.wlLevel = ""; this.wlPick = this._wlPicking = this._wlFull = false; this._wlGoodName = "";
    const nav = p.rows.map(row => ({ id: p.idOf(row) })), at = Math.max(0, ((this.pages[p.list] || 1) - 1) * this.pageSize), current = this.wlCurrent(nav, nav[at] || nav[0]);
    this._wlNav = nav; this._wlId = p.list;
    const detail = current ? this.wlDetail({ id: p.id, whatLabel: p.whatLabel }, Object.assign(current, p.point(p.rows[nav.indexOf(current)]), { id: current.id }), nav) : "";
    if (mode === "single" && detail) { this._wlFull = true; return `<div class="fxpage wlpage alone">${detail}</div>`; }
    const wide = mode === "wide" && detail && p.side, cols = mode === "single" || (!detail && !p.side) ? "single" : wide ? "wide" : "split";
    return `<div class="fxpage wlpage ${cols}">${p.above || ""}<div class="fxcols"><div class="fxmain">${p.table(current?.id || "", Boolean(detail) && mode !== "wide")}</div>${detail}${p.side && (!detail || wide) ? `<div class="fxside">${p.side}</div>` : ""}</div></div>`;
  }
  wlRowAttrs(id, open, name) { return `data-wl-row="${this.esc(id)}" data-wl-open="${this.esc(id)}" tabindex="0" role="button" aria-label="${this.esc(name)}"${id === open ? ' aria-current="true"' : ""}`; }

  wlCount(p, level) { return p.items.filter(item => item.level === level).length + (level === "good" ? p.more || 0 : 0); }
  wlLevelName(level) { return level === "good" ? this._wlGoodName || this.t("wlGood") : this.t(`level_${level}`); }

  wlLevels(p) {
    const cells = WL_LEVELS.map(l => { const n = this.wlCount(p, l); return `<button type="button" class="${l === "good" ? "whenever" : l}${n ? "" : " zero"}" data-wl-level="${l}" aria-pressed="${this.wlLevel === l}"><b>${this.formatNumber(n)}</b><strong>${this.wlLevelName(l)}</strong><small>${this.esc(p.levels[l])}</small></button>`; });
    return `<div class="panel fxlv" role="group" aria-label="${this.esc(this.t("sortImpact"))}">${cells.join("")}</div>`;
  }

  // The figures of a page without levels. The next page has its own, so nothing is kept. Without `filter` a figure only tells (`value` in words).
  wlCells(cells, st) {
    const text = c => `<b>${this.esc(c.value ?? this.formatNumber(c.n))}</b><strong>${this.esc(c.name)}</strong><small>${this.esc(c.sub)}</small>`;
    const cell = c => { if (!c.filter) return `<div class="${WL_CELL[c.tone] || "whenever"}"${c.title ? ` title="${this.esc(c.title)}"` : ""}>${text(c)}</div>`; const [name, value] = c.filter.split("|"); return `<button type="button" class="${WL_CELL[c.tone] || "whenever"}${c.n ? "" : " zero"}" data-wl-filter="${this.esc(c.filter)}" aria-pressed="${this.lfList(st.f[name]).includes(value)}">${text(c)}</button>`; };
    return `<div class="panel fxlv wlcells${cells.length === 4 ? " four" : ""}" style="--n:${cells.length}"${cells.some(c => c.filter) ? ` role="group" aria-label="${this.esc(this.t("wlFigures"))}"` : ""}>${cells.map(cell).join("")}</div>`;
  }

  /* The parts of a page as tiles: { id, icon, label, text (ready HTML), n, tone, value (words instead of the number), known (false: no number), seg [[tone, share]], title }.
     The number, the sentence and the bar say how each part stands; one is open. */
  wlTiles(page, tiles, open) {
    const four = tiles.length === 4, bar = t => (t.seg || [[t.tone, t.n]]).filter(([, share]) => share).map(([tone, share]) => `<i class="${tone}" style="flex:${share}"></i>`).join("") || (t.known === false ? "" : `<i class="${t.value ? "mute" : "ok"}" style="flex:1"></i>`);
    const tile = t => `<button type="button" class="cptile" aria-pressed="${open === t.id}" data-view-tab="${page}|${t.id}"${t.title ? ` title="${this.esc(t.title)}"` : ""}><span class="tile ${t.icontone || (t.n ? t.tone : t.value ? "mute" : "ok")}"><ha-icon icon="${t.icon}"></ha-icon></span><strong>${this.esc(t.label)}</strong><small>${t.text || ""}</small>${t.known === false ? "" : `<b${t.value ? ' class="say"' : ""}>${t.value ? this.esc(t.value) : this.formatNumber(t.n)}</b>`}<span class="cpseg" aria-hidden="true">${bar(t)}</span></button>`;
    return `<div class="cptiles${four ? " four" : ""}" style="--n:${four ? 4 : 3}" role="group" aria-label="${this.esc(this.t(page))}">${tiles.map(tile).join("")}</div>`;
  }

  // The tile of a list of points. points: null while they are not known, `why` then says so. more: how many in order the list leaves out.
  wlPointTile(tab, points, { why = "sysReading", more = 0 } = {}) {
    if (!points) return { ...tab, n: 0, tone: "mute", value: "–", text: this.t(why) };
    const of = level => points.filter(x => x.level === level).length, now = of("now"), soon = of("soon"), say = (n, key) => (n ? this.t(key, { n: this.formatNumber(n) }) : "");
    return { ...tab, n: now + soon, tone: now ? "red" : "warn", seg: [["red", now], ["warn", soon], ["ok", of("good") + more]], text: now + soon ? [now ? `<em>${say(now, "wlTileNow")}</em>` : "", say(soon, "wlTileSoon")].filter(Boolean).join(" · ") : this.t("wlTileFine") };
  }

  // The open tile: on the way in the one that holds what was asked for, then the chosen one, else the first with something in it.
  // Who works through one tile stays there, also when it runs empty.
  wlTileOf(view, tiles, asked = "") {
    const [seen, at] = (this._wlFor || "").split("|"), here = seen === view && tiles.some(t => t.id === at);
    if (asked && !here) { (this.viewTab ||= {})[view] = asked; this._wlFor = ""; }
    return this.viewTabOf(view, tiles, here ? at : (tiles.find(t => t.n) || tiles[0]).id);
  }

  // The open point; one that is gone makes room for the one now in its place. Three columns never leave the middle empty.
  wlCurrent(items, first) {
    let at = this.wlOpen ? items.findIndex(item => item.id === this.wlOpen) : -1;
    if (at < 0 && this.wlOpen && this._wlSeen === this.wlOpen) at = Math.min(this._wlAt ?? 0, items.length - 1);
    if (this.wlOpen) this._wlSeen = this.wlOpen = items[at]?.id || "";
    if (at < 0 && this.fxMode() === "wide" && first) at = items.indexOf(first);
    if (at >= 0) this._wlAt = at;
    return items[at] || null;
  }

  wlList(p, { id, st, sorts, shown, pg, current, ranked, narrowed, foldable, unfolded }) {
    const calm = Boolean(p.levels) && p.calm !== false && !p.items.some(item => item.level !== "good"), picking = Boolean(p.bulk !== undefined && (this.wlPick || p.picking));
    const title = this.wlLevel && p.levels ? this.wlLevelName(this.wlLevel) : calm ? this.t("fxAllFine") : p.title;
    const menu = {
      rows: p.bulk !== undefined && !p.always ? [this.menuItem("data-wl-pick", this.t("fxPick"), picking)] : [],
      groups: [[`<div class="menuhead">${this.t("sortBy")}</div>`, ...sorts.map(s => this.menuItem(`data-lsort="${id}|${s.key}|${s.dir}"`, this.t(s.label), st.sort === s.key))], ...(p.menuRows?.length ? [p.menuRows] : [])],
    };
    const bar = p.items.length > 5 || narrowed ? this.listBar(id, { table: true, dense: true, sorts: [], filters: (p.filters || []).filter(f => f.options.length), hits: shown.length, menu }) : "", small = !bar && p.items.length ? this.viewMenu(id, { dense: true, ...menu }) : ""; // a short list needs no search, but its menu
    const head = item => (p.levels ? item.level : item.group);
    const rows = pg.rows.map((item, i) => `${ranked && head(item) !== (pg.rows[i - 1] && head(pg.rows[i - 1])) ? this.wlGroupHead(p, head(item), shown, foldable) : ""}${this.wlRow(p, item, item === current)}`).join("");
    const good = foldable && !unfolded && shown.some(item => item.level === "good") ? this.wlGroupHead(p, "good", shown, true) : "";
    const more = p.more && unfolded && (!this.wlLevel || this.wlLevel === "good") ? `<div class="fxfoot"><span>${this.esc(this.t("wlMore", { n: this.formatNumber(p.more) }))}</span></div>` : "";
    const empty = p.items.length ? this.noMatches(id) : `<ha-icon icon="mdi:check-circle-outline"></ha-icon>${this.esc(p.empty || this.t("wlNothing"))}`;
    const axis = p.axis && shown.length ? `<div class="wlrow wlaxis" aria-hidden="true"><span class="fxlead"></span><span class="fxgo"></span><span class="wlviz">${p.axis}</span></div>` : "";
    return `<section class="panel fxlist wllist${picking ? " sel" : ""}${p.items.some(item => item.viz) ? " viz" : ""}${this.isDenseList(id) ? " dense" : ""}"><div class="panelhead"><div><h2>${this.esc(title)}</h2>${p.hint ? `<p>${this.esc(p.hint)}</p>` : ""}</div>${this.wlLevel ? `<button type="button" class="link" data-wl-level="${this.wlLevel}">${this.t("showAll")}</button>` : ""}${small}</div>${p.note || ""}${bar}${axis}${shown.length ? `<div class="fxrows">${rows}${good}</div>` : `<div class="emptymsg">${empty}</div>`}${more}${pg.footer}${p.foot || ""}${picking && p.bulk ? `<div class="fxselbar">${this.wlMade(p.bulk, shown)}</div>` : ""}</section>`;
  }

  wlGroupHead(p, key, shown, foldable) {
    if (p.flat) return "";
    const n = p.levels ? (this.lv[this._wlId]?.q || Object.keys(this.lv[this._wlId]?.f || {}).length ? shown.filter(item => item.level === key).length : this.wlCount(p, key)) : shown.filter(item => item.group === key).length;
    const name = p.levels ? this.wlLevelName(key) : key, tone = p.levels ? WL_TONE[key] : p.groupTone?.[key] || (p.cells ? "mute" : "warn"), said = p.tiles && (p.say || p.levels)?.[key], say = said ? `<small class="wlsay">${this.esc(said)}</small>` : "", inner = `${this.esc(name)} <span class="pill ${tone}">${this.formatNumber(n)}</span>`;
    if (key !== "good" || !foldable) return `<h3 class="foldhd todogrp${key === "now" || (!p.levels && tone === "red") ? " red" : ""}">${inner}${say}</h3>`;
    const open = this.foldOpen("wl_good", this.fxMode() !== "single");
    return `<h3 class="foldhd todogrp wlfold"><button type="button" data-fold="wl_good" aria-expanded="${open}">${inner}${say}<ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon></button></h3>`;
  }

  // What only the visible rows need (menu, bars) may come as a function; so may the details of a point (`detail`).
  // The chip that picks every entry the list shows at the moment (pick: how one is ticked), also those behind a fold.
  wlPickAll(shown, picked, pick) {
    const list = (shown || []).filter(item => item.box);
    this._wlAll = () => list.forEach(pick);
    return { attr: "data-wl-all", label: this.t("selAllOfList", { count: this.formatNumber(list.length) }), disabled: list.every(picked) };
  }

  wlMade(part, arg) { return (typeof part === "function" ? part(arg) : part) || ""; }
  wlTone(item) { return item.tone || WL_TONE[item.level] || "warn"; }
  wlTile(item) { return `<span class="tile ${this.wlTone(item)}"><ha-icon icon="${item.icon}"></ha-icon></span>`; }

  wlRow(p, item, on) {
    const id = this.esc(item.id);
    return `<div class="fxrow wlrow${on ? " on" : ""}" data-wl-row="${id}"><span class="fxlead">${this.wlTile(item)}${p.bulk !== undefined && item.box ? item.box : ""}</span><button type="button" class="fxgo" data-wl-open="${id}"${on ? ' aria-current="true"' : ""}><span class="row-text"><strong><span>${this.esc(item.name)}</span>${item.mark || ""}</strong><small>${item.line || ""}</small></span></button>${item.viz ? `<span class="wlviz">${this.wlMade(item.viz)}</span>` : ""}<span class="wlval">${item.pill ? `<span class="pill ${this.wlTone(item)}">${this.esc(item.pill)}</span>` : `<b>${this.esc(item.value ?? "")}</b><small>${this.esc(item.unit || "")}</small>`}</span>${this.wlMade(item.menu) || '<span class="fxnomenu"></span>'}</div>`;
  }

  wlDetail(p, point, items) {
    const item = point.detail ? { ...point, ...point.detail() } : point, at = items.indexOf(point), mode = this.fxMode(), tone = this.wlTone(item);
    const nav = (delta, icon, label, off) => `<button type="button" class="iconbtn" data-wl-go="${delta}" aria-label="${this.esc(this.t(label))}" title="${this.esc(this.t(label))}" ${off ? "disabled" : ""}><ha-icon icon="${icon}"></ha-icon></button>`;
    const close = mode === "split" ? `<button type="button" class="iconbtn" data-wl-close aria-label="${this.esc(this.t("close"))}" title="${this.esc(this.t("close"))}"><ha-icon icon="mdi:close"></ha-icon></button>` : "";
    const back = mode === "single" ? `<button type="button" class="btn" data-wl-close><ha-icon icon="mdi:arrow-left"></ha-icon>${this.t(p.id)}</button>` : "";
    const head = `<div class="fxdh">${back}<span>${this.t("fxPos", { n: this.formatNumber(at + 1), m: this.formatNumber(items.length) })}</span><span class="fxnav">${nav(-1, "mdi:chevron-up", "wlPrev", at <= 0)}${nav(1, "mdi:chevron-down", "wlNext", at >= items.length - 1)}${this.wlMade(item.menu)}${close}</span></div>`;
    const sect = (label, text) => ([].concat(text).some(Boolean) ? `<div class="fxq"><h3>${this.t(label)}</h3>${[].concat(text).filter(Boolean).map(x => `<p>${x}</p>`).join("")}</div>` : "");
    const facts = (item.facts || []).filter(f => f && f[1] !== "" && f[1] !== null && f[1] !== undefined);
    const list = facts.length ? `<div class="fxq"><h3>${this.t("wlFacts")}</h3><dl class="wlfacts">${facts.map(([a, b, bad]) => `<dt>${this.esc(a)}</dt><dd${bad ? ' class="bad"' : ""}>${b}</dd>`).join("")}</dl></div>` : "";
    const figure = item.figure ?? [item.value, item.unit].filter(Boolean).join(" ");
    const title = `<div class="fxdt">${this.wlTile(item)}<div><h2 tabindex="-1">${this.esc(item.name)}</h2><p><span class="pill ${tone}">${this.esc(item.tone && item.pill ? item.pill : p.levels ? this.wlLevelName(item.level) : item.group)}</span>${figure ? `<span>${this.esc(figure)}</span>` : ""}</p></div></div>`;
    return `<section class="panel fxdet wldet" aria-label="${this.esc(item.name)}">${head}<div class="fxdb">${title}${sect(p.whatLabel || "ratingWhat", item.what)}${sect("fxMeans", item.means)}${item.action ? `<div class="fxdo">${item.action}</div>` : ""}${item.actionHtml || ""}${item.chart || ""}${list}${item.extra || ""}</div>${item.object ? `<button type="button" class="fxall" data-object="${this.esc(item.object)}">${this.t("fxAll")}<ha-icon icon="mdi:chevron-right"></ha-icon></button>` : ""}</section>`;
  }

  // The head of the page: one line that says how it stands, and one button, which reads the data of this page again.
  wlHeadLine() { return this._wlHead?.sub ? `<span class="sub">${this.esc(this._wlHead.sub)}</span>` : ""; }
  wlHeadActions() {
    const { at, loading, refresh, hint, exportId, scan, extra } = this._wlHead || {};
    if (!refresh && !scan && !extra) return "";
    const stand = loading ? this.t("sysReading") : at ? this.t("sysAsOf", { time: this.formatDate(at) }) : "";
    const again = scan ? this.headActions("", "").replace(/^<div[^>]*>|<\/div>$/g, "") : !refresh ? "" : `<button type="button" class="btn" ${refresh} title="${this.esc(hint || this.t("sysRefreshHint"))}" ${loading ? 'disabled aria-busy="true"' : ""}><ha-icon icon="mdi:refresh" class="${loading ? "spin" : ""}"></ha-icon>${this.t("sysRefresh")}</button>`;
    return `<div class="head-actions">${stand ? `<span class="scanago">${this.esc(stand)}</span>` : ""}${extra || ""}${exportId ? this.exportMenu(exportId) : ""}${again}</div>`;
  }

  wlShow(id) {
    if (this.fxMode() === "single" && !this.wlOpen) this._wlScroll = this.rememberScroll();
    this.wlOpen = id;
    this.render();
    if (this.fxMode() === "single") this.scrollIntoView?.({ block: "start" });
    this.shadowRoot?.querySelector?.(".fxdet h2")?.focus?.({ preventScroll: true });
  }

  wlClose() {
    const id = this.wlOpen;
    this.wlOpen = "";
    this.render();
    if (this.fxMode() === "single") this.restoreScroll(this._wlScroll || 0, true);
    [...(this.shadowRoot?.querySelectorAll?.("[data-wl-open]") || [])].find(el => el.dataset.wlOpen === id)?.focus?.({ preventScroll: true });
  }

  // To the next or the previous point; the page of the list goes along.
  wlStep(delta) {
    const items = this._wlNav || [], now = this.wlOpen ? items.findIndex(item => item.id === this.wlOpen) : this._wlAt ?? -1, at = Math.max(0, Math.min(items.length - 1, now + delta));
    if (!items[at]) return;
    this.wlOpen = items[at].id;
    this.pages[this._wlId] = Math.floor(at / this.pageSize) + 1;
    this.render();
    const arrow = this.shadowRoot?.querySelector?.(`[data-wl-go="${delta}"]`);
    (arrow && !arrow.disabled ? arrow : this.shadowRoot?.querySelector?.(".fxdet h2"))?.focus?.({ preventScroll: true });
  }

  bindWorklist(root) {
    if (!this.wlOn()) return;
    const rows = [...root.querySelectorAll("[data-wl-open]")];
    root.querySelectorAll("[data-wl-row]").forEach(el => el.onclick = ev => { if (ev.target.closest("input, a, summary, .menupop, .fxlead, [data-obj-link], [data-jump]") || (el.tagName === "TR" && ev.target.closest("button"))) return; this.wlShow(el.dataset.wlRow); });
    rows.forEach((el, i) => el.addEventListener("keydown", ev => {
      if (el.tagName === "TR") { // a row of a table is no native button; its boxes and menus keep their keys
        if (ev.target !== el) return;
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); this.wlShow(el.dataset.wlOpen); return; }
      }
      const next = ev.key === "ArrowDown" ? rows[i + 1] : ev.key === "ArrowUp" ? rows[i - 1] : null;
      if (next) { ev.preventDefault(); next.focus(); }
    }));
    root.querySelectorAll("[data-wl-go]").forEach(el => el.onclick = () => this.wlStep(Number(el.dataset.wlGo)));
    root.querySelectorAll("[data-wl-show]").forEach(el => el.onclick = () => { // a card names one point of the list, which a filter may hide
      const id = el.dataset.wlShow, st = this.lv[this._wlId];
      if (st && !(this._wlNav || []).some(item => item.id === id)) { st.q = ""; st.f = {}; this.wlLevel = ""; this.selOnly = {}; this.persistLv(this._wlId); }
      this.wlShow(id);
      const at = (this._wlNav || []).findIndex(item => item.id === id), page = Math.floor(at / this.pageSize) + 1; // the list turns to the page it stands on
      if (at >= 0 && (this.pages[this._wlId] || 1) !== page) { this.pages[this._wlId] = page; this.render(); }
    });
    root.querySelectorAll("[data-wl-more]").forEach(el => el.onclick = () => { this[el.dataset.wlMore] = !this[el.dataset.wlMore]; this.render(); });
    root.querySelectorAll("[data-wl-all]").forEach(el => el.onclick = () => { this._wlAll?.(); this.render(); });
    root.querySelectorAll("[data-wl-close]").forEach(el => el.onclick = () => this.wlClose());
    root.querySelectorAll("[data-wl-level]").forEach(el => el.onclick = () => { const l = el.dataset.wlLevel; this.wlLevel = this.wlLevel === l ? "" : l; this.wlOpen = ""; this.pages = {}; this.render(); });
    root.querySelectorAll("[data-wl-filter]").forEach(el => el.onclick = () => { const [name, value] = el.dataset.wlFilter.split("|"), st = this.lv[this._wlId]; if (!st) return; if (el.closest?.(".fxside")) this.clCheck = ""; const on = this.lfList(st.f[name]).includes(value); if (on) delete st.f[name]; else st.f[name] = [value]; this.persistLv(this._wlId); this.wlOpen = ""; this.wlLevel = ""; this.pages = {}; this.render(); });
    root.querySelector("[data-wl-pick]")?.addEventListener("click", () => {
      // Switched off, the choice goes with it: it would keep the boxes on screen.
      const on = this.wlPick || this._wlPicking, chosen = { recorder: this.excludeSel, policies: this.polSel, batteries: this.batSel, autopause: this.apSel, reminders: this.remSel, cleanup: this.cleanupSel, journal: this.mergeSel }[this.view];
      this.wlPick = !on;
      if (on) { chosen?.clear(); this.batBulk = null; if (this.view === "exceptions") { for (const set of [this.excSel, this.decSel, this.markSel]) set?.clear(); this.markBulk = null; } }
      this.render();
    });
  }

  // One bar among others: a name, its number and the share of the largest. With `filter` ("name|value") a click narrows the list.
  wlBy(name, value, share, tone = "", filter = "", sub = "") {
    const on = filter && this.lfList(this.lv[this._wlId]?.f?.[filter.split("|")[0]]).includes(filter.split("|")[1]);
    const inner = `<span>${this.esc(name)}</span><b>${this.esc(value)}</b>${this.wlBar(share, tone)}${sub ? `<small>${this.esc(sub)}</small>` : ""}`;
    return filter ? `<button type="button" class="wlby" data-wl-filter="${this.esc(filter)}" aria-pressed="${on}">${inner}</button>` : `<div class="wlby">${inner}</div>`;
  }
  // Under a card that shows the first few: the button for the rest, and back again. `flag` is the property of the panel that remembers it.
  wlMoreButton(flag, all, few, open = this[flag]) { return all > few ? `<button type="button" class="fxall" data-wl-more="${flag}" aria-expanded="${Boolean(open)}">${open ? this.t("historyLess") : `${this.t("showAll")} (${this.formatNumber(all)})`}<ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon></button>` : ""; }
  wlBar(share, tone = "") { return `<span class="wlbar" aria-hidden="true"><i class="${tone}" style="width:${Math.max(1, Math.min(100, share || 0)).toFixed(1)}%"></i></span>`; }
  // Columns of a list: [[title, item => ready HTML]]. `axis` names them over the list, `viz(item)` fills them for one row; a narrow list has none.
  wlCols(cols) {
    const row = cells => `<span class="wlfields" style="--c:${cols.length}">${cells.map(c => `<span>${c}</span>`).join("")}</span>`;
    return { axis: row(cols.map(([title]) => this.esc(title))), viz: item => row(cols.map(([, make]) => make(item) ?? "–")) };
  }
  // The rest of a shortened list: a button that shows it, and folds it away again. rest: how many are left out.
  moreFold(id, rest) {
    if (rest <= 0) return "";
    const open = Boolean(this.folds?.[id]);
    return `<div class="fxfoot"><button type="button" class="link" data-fold="${id}" aria-expanded="${open}">${open ? this.t("dnLess") : this.t("fxMoreN", { n: this.formatNumber(rest) })}<ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon></button></div>`;
  }

  // One line of a card or of the details: a name, a sentence below it and something at its end (ready HTML). With `attr` it is a button.
  wlLine(name, sub, right = "", attr = "") {
    const inner = `<span><b>${this.esc(name)}</b>${sub ? `<small>${this.esc(sub)}</small>` : ""}</span>${right}`;
    return attr ? `<button type="button" class="wlline" ${attr}>${inner}</button>` : `<div class="wlline">${inner}</div>`;
  }
  wlCard(title, sub, body) { return `<section class="panel ovchart wlcard"><div class="panelhead"><div><h2>${this.esc(title)}</h2>${sub ? `<p>${this.esc(sub)}</p>` : ""}</div></div>${body}</section>`; }
}

Object.assign(TEXT.de, { wlGood: "In Ordnung", wlFacts: "Einzelheiten", wlPrev: "Vorheriger Eintrag", wlNext: "Nächster Eintrag", wlMore: "{n} weitere, hier nicht einzeln gezeigt", wlNothing: "Hier ist nichts.", wlFigures: "Zahlen zum Filtern", quickCtrl: "Strg K", wlTileNow: "{n} jetzt", wlTileSoon: "{n} bei Gelegenheit", wlTileFine: "Nichts zu tun", wlTileFails: "Lässt sich nicht lesen" });
Object.assign(TEXT.en, { wlGood: "In order", wlFacts: "Details", wlPrev: "Previous entry", wlNext: "Next entry", wlMore: "{n} more, not listed one by one here", wlNothing: "Nothing here.", wlFigures: "Figures to filter by", quickCtrl: "Ctrl K", wlTileNow: "{n} now", wlTileSoon: "{n} when you get to it", wlTileFine: "Nothing to do", wlTileFails: "Cannot be read" });
