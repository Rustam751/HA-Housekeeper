// SettingsMixin: methods of the panel element, mixed into the class in 99-register.js.
class SettingsMixin {
  segment(pref, options) {
    return `<div class="seg">${options.map(([value, label, dot]) => `<button class="chip ${String(this.prefs[pref]) === String(value) ? "active" : ""}" data-pref="${pref}|${value}" aria-pressed="${String(this.prefs[pref]) === String(value)}">${dot ? `<span class="swatch" style="background:${dot}"></span>` : ""}${label}</button>`).join("")}</div>`;
  }

  // The languages as a list: automatic, then each one by its own name (a language still being translated says so).
  languageSelect() {
    const options = [["auto", this.t("langAuto")], ...LANGUAGES.map(l => [l.code, l.status === "community" ? `${l.name} (${this.t("langCommunity")})` : l.name])];
    return `<select data-pref-select="language" aria-label="${this.esc(this.t("setLanguage"))}">${options.map(([v, l]) => `<option value="${this.esc(v)}" ${String(this.prefs.language) === v ? "selected" : ""}>${this.esc(l)}</option>`).join("")}</select>`;
  }

  // A browser and a user profile with nothing saved, and a young installation with a first scan: it starts in the simple view and asks once.
  // An installation with older findings keeps the full view, whoever never saved a preference.
  firstContact() {
    if (!this._freshPrefs || !this._userPrefsEmpty || this._contactDone || !this.data?.meta?.scanned_at) return;
    this._contactDone = true;
    const week = 7 * 864e5, old = (this.data.findings || []).some(f => { const at = Date.parse(f.first_detected_at || f.first_seen_at); return Number.isFinite(at) && Date.now() - at > week; });
    if (old) return;
    this.prefs = { ...this.prefs, view: "simple", details: false, viewAsked: false };
    this.savePrefs();
    this.render();
  }

  // The question after the first scan, and later the hint when the simple view is widened by hand again and again.
  viewAskCard() {
    if (!this.isSimple()) return "";
    const first = !this.prefs.viewAsked;
    if (!first && !(this.prefs.moreUses >= 3)) return "";
    const btn = (kind, label, cls = "btn") => `<button type="button" class="${cls}" data-view-ask="${kind}">${this.t(label)}</button>`;
    return `<div class="panel fcoffer viewask" role="status"><ha-icon icon="mdi:eye-settings-outline"></ha-icon><span class="fctext"><strong>${this.t(first ? "viewAskTitle" : "viewMoreTitle")}</strong> ${this.t(first ? "viewAskText" : "viewMoreText")}</span>${btn("full", "viewAskFull", "btn primary")}${btn(first ? "stay" : "never", first ? "viewAskStay" : "viewMoreNever")}</div>`;
  }

  answerViewAsk(kind) {
    if (kind === "full") this.setPref("view", "full");
    this.prefs = { ...this.prefs, viewAsked: true, moreUses: kind === "stay" ? this.prefs.moreUses : -1 };
    this.savePrefs();
    this.render();
  }

  showTech() { return this.prefs.details !== false; }

  isSimple() { return this.prefs.view === "simple"; }

  // The groups of the bar in the current view. The simple view lists fewer pages; the page that is open joins its own group.
  navGroups() {
    if (!this.isSimple()) return NAV_GROUPS;
    const groups = SIMPLE_NAV_GROUPS.map(([label, views]) => [label, [...views]]);
    const home = NAV_GROUPS.find(([, views]) => views.includes(this.view));
    if (home && !groups.some(([, views]) => views.includes(this.view))) {
      const own = groups.find(([label]) => label === home[0]);
      if (own) own[1].push(this.view); else groups.push([home[0], [this.view]]);
    }
    return groups;
  }

  // The view of the settings, built like the protection mode: one option card per view with its pages, what it leaves out, the switch for the technical details, and what changes.
  viewCard() {
    const simple = SIMPLE_NAV_GROUPS.flatMap(([, views]) => views), all = NAV_GROUPS.flatMap(([, views]) => views);
    // a group that goes entirely is named, of a group that stays in part only the pages that go
    const left = NAV_GROUPS.flatMap(([label, views]) => views.every(v => !simple.includes(v)) ? [label] : views.filter(v => !simple.includes(v)));
    const icons = { simple: "mdi:eye-outline", full: "mdi:view-dashboard-outline" };
    const chips = (keys, cls) => `<span class="viewchips">${keys.length ? keys.map(k => `<i class="${cls}">${this.esc(this.t(k))}</i>`).join("") : `<i>${this.t("modeNothing")}</i>`}</span>`;
    const shows = { simple, full: ["viewAllPages", "viewAllColumns", "viewAllMenus"] }, hides = { simple: left, full: [] };
    const options = VIEWS.map(v => `<label class="modeopt${v === this.prefs.view ? " on" : ""}"><input type="radio" name="hk-view" value="${v}" data-view-radio ${v === this.prefs.view ? "checked" : ""}><span class="tile ${v === this.prefs.view ? "ok" : "mute"}"><ha-icon icon="${icons[v]}"></ha-icon></span><span class="row-text"><strong>${this.t(`view_${v}`)}</strong><small>${this.t(`viewText_${v}`)}</small><span class="modelbl">${this.t("viewShows")}</span>${chips(shows[v], "okchip")}<span class="modelbl">${this.t("viewHidden")}</span>${chips(hides[v], "nochip")}${v === "simple" ? `<small>${this.t("viewReach")}</small>` : ""}</span></label>`).join("");
    const row = key => `<tr><td>${this.t(`viewCmp_${key}`)}</td><td>${this.t(`viewCmpS_${key}`, { n: simple.length, g: SIMPLE_NAV_GROUPS.length })}</td><td>${this.t(`viewCmpF_${key}`, { n: all.length, g: NAV_GROUPS.length })}</td></tr>`;
    return `<section class="panel modepanel"><div class="panelhead"><div><h2>${this.t("viewScope")}</h2><p>${this.t("viewHint")}</p></div><span class="pill mute">${this.t(`view_${this.prefs.view}`)}</span></div>
      <div class="modeopts" role="radiogroup" aria-label="${this.esc(this.t("viewLabel"))}">${options}</div>
      <p class="sect">${this.t("detailsSect")}</p>
      <label class="optswitch viewdet"><input class="policyswitch" type="checkbox" role="switch" data-pref-switch="details" ${this.prefs.details ? "checked" : ""}><span><strong>${this.t("detailsTitle")}</strong><small>${this.t("detailsHint")}</small></span></label>
      ${this.settingsFold("viewcmp", this.t("viewCmpTitle"), `<div class="tablewrap lt viewcmp" tabindex="0" role="group" aria-label="${this.esc(`${this.t("view_simple")} / ${this.t("view_full")}`)}"><table><thead><tr><th scope="col"></th><th scope="col">${this.t("view_simple")}</th><th scope="col">${this.t("view_full")}</th></tr></thead><tbody>${["bar", "overview", "findings", "menu", "detail"].map(row).join("")}</tbody></table></div>`)}
      <p class="modefoot"><ha-icon icon="mdi:information-outline"></ha-icon><span>${this.t("viewFoot")}</span></p></section>`;
  }

  // How the rebuilt pages look: the new form or the previous one, for all of them together.
  pagesCard() {
    const now = this.prefs.pages === "classic" ? "classic" : "new", views = ["overview", ...REBUILT_VIEWS];
    const option = (id, icon, text) => `<button type="button" class="modeopt${id === now ? " on" : ""}" data-pref="pages|${id}" aria-pressed="${id === now}"><span class="tile ${id === now ? "ok" : "mute"}"><ha-icon icon="${icon}"></ha-icon></span><span class="row-text"><strong>${this.t(`fxSet_${id}`)}</strong><small>${this.t(text)}</small></span></button>`;
    return `<section class="panel"><div class="panelhead"><div><h2>${this.t("pagesTitle")}</h2><p>${this.t("pagesSub")}</p></div><span class="pill mute">${this.t(`fxSet_${now}`)}</span></div>
      <div class="modeopts" role="group" aria-label="${this.esc(this.t("pagesTitle"))}">${option("new", "mdi:file-document-outline", "pagesNewText")}${option("classic", "mdi:view-dashboard-outline", "pagesClassicText")}</div>
      ${this.settingsFold("pagesfor", this.t("pagesCount", { n: views.length }), `<span class="viewchips">${views.map(v => `<i>${this.esc(this.t(v))}</i>`).join("")}</span>`)}</section>`;
  }

  // Scheme and mode as tiles: the scheme tile shows its own colors in the mode that is on screen.
  lookTile(pref, value, label, inner) {
    return `<button class="tilebtn" data-pref="${pref}|${value}" aria-pressed="${String(this.prefs[pref]) === String(value)}">${inner}<span>${label}</span></button>`;
  }

  schemeCard() {
    const dark = this.isDark();
    const mini = scheme => {
      const c = SCHEMES[scheme][dark ? "dark" : "light"], bar = (w, col) => `<i style="width:${w}%;background:${col}"></i>`;
      return `<span class="schemeprev" aria-hidden="true" style="background:${c.bg};border-color:${c.border}"><span class="sp-card" style="background:${c.surface};border-color:${c.border}"><b style="background:${c.accent}"></b>${bar(60, c.text)}${bar(35, c.muted)}</span><span class="sp-row"><em style="background:${c.positive}"></em><em style="background:${c.warning}"></em><em style="background:${c.danger}"></em><u style="background:${c.accent}"></u></span></span>`;
    };
    const schemes = [["standard", "schemeStandard"], ["housekeeper", "schemeHousekeeper"], ["modern", "schemeModern"], ["aurora", "schemeAurora"], ["honey", "schemeHoney"], ["lagoon", "schemeLagoon"], ["emerald", "schemeEmerald"], ["frost", "schemeFrost"], ["midnight", "schemeMidnight"], ["olive", "schemeOlive"]].map(([id, key]) => this.lookTile("scheme", id, this.t(key), mini(id))).join("");
    return this.settingsCard(this.t("colorScheme"), `<div class="tiles schemetiles">${schemes}</div>`);
  }

  modeCard() {
    const modes = [["auto", "modeAuto", "mdi:theme-light-dark"], ["light", "modeLight", "mdi:white-balance-sunny"], ["dark", "modeDark", "mdi:weather-night"]].map(([id, key, icon]) => this.lookTile("mode", id, this.t(key), `<ha-icon icon="${icon}"></ha-icon>`)).join("");
    return this.settingsCard(this.t("colorMode"), `<div class="tiles">${modes}</div>`, this.t("colorModeHint"));
  }

  languageCard() {
    return this.settingsCard(this.t("setLanguage"), `<div class="setrow"><div>${this.t("setLanguage")}</div>${this.languageSelect()}</div>`, this.t("setLanguageHint"));
  }

  // Font size, density and motion; sits beside the mode and the language.
  readabilityCard() {
    const row = (label, hint, control) => `<div class="setrow stackrow"><div>${label}${hint ? `<small>${hint}</small>` : ""}</div>${control}</div>`;
    return `<section class="panel"><div class="panelhead"><h2>${this.t("setReadability")}</h2></div>
      ${row(this.t("fontSize"), "", this.segment("size", [["small", this.t("fontSmall")], ["normal", this.t("fontNormal")], ["large", this.t("fontLarge")]]))}
      ${row(this.t("density"), "", this.segment("density", [["normal", this.t("densityNormal")], ["compact", this.t("densityCompact")]]))}
      ${row(this.t("motion"), this.t("motionHint"), this.segment("motion", [["auto", this.t("motionAuto")], ["reduced", this.t("motionReduced")]]))}</section>`;
  }

  // The sidebar entry is a setting of the whole installation, so it saves with its own button; saving reloads the integration.
  sidebarCard() {
    const saved = this.data?.meta?.show_in_sidebar !== false, on = this.sidebarDraft ?? saved;
    return `<section class="panel"><div class="panelhead"><h2>${this.t("optGroupSidebar")}</h2></div>
      <div class="row static"><span class="tile ${on ? "ok" : "mute"}"><ha-icon icon="mdi:dock-left"></ha-icon></span><span class="row-text"><strong>${this.t("optSidebarTitle")}</strong><small>${this.t("optSidebarHint")}</small></span><input class="policyswitch" type="checkbox" role="switch" aria-label="${this.esc(this.t("optSidebarTitle"))}" data-sidebar-switch ${on ? "checked" : ""}></div>
      ${on !== saved ? `<div class="setrow"><small>${this.esc(this.optionsMessage || "")}</small><button class="btn primary" data-sidebar-save>${this.t("saveOptions")}</button></div>` : ""}</section>`;
  }

  // The integration reloads after options are saved: ask again until it answers, instead of one try after a fixed wait.
  async reloadAfterOptions() {
    this.optionsMessage = "";
    for (let i = 0; i < 6 && !this._gone; i++) {
      await this.load(false);
      if (this.data) return;
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }

  async saveSidebar() {
    try {
      await this._hass.callWS({ type: "ha_housekeeper/set_options", show_in_sidebar: this.sidebarDraft });
      this.sidebarDraft = undefined; this.optionsMessage = this.t("optionsSaved");
      this.data = null; // the integration reloads; fetch again once it is back
      this.render();
      setTimeout(() => this.reloadAfterOptions(), 4000);
    } catch (err) { this.optionsMessage = err?.code === "busy" ? this.t("optionsBusy") : this.errText(err); this.render(); }
  }

  behaviorCard() {
    const p = this.prefs;
    const row = (label, control) => `<div class="setrow"><div>${label}</div>${control}</div>`;
    const select = (key, options) => `<select data-pref-select="${key}" aria-label="${this.esc(this.t(key === "startView" ? "startView" : "pageSizeSetting"))}">${options.map(([v, l]) => `<option value="${v}" ${String(p[key]) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    return `<section class="panel"><div class="panelhead"><h2>${this.t("setStartLists")}</h2></div>
      ${row(this.t("startView"), select("startView", START_VIEWS.map(v => [v, this.t(v)])))}
      ${row(this.t("pageSizeSetting"), select("pageSize", PAGE_SIZES.map(n => [n, n])))}
      <div class="setrow quietreset"><small>${this.t("prefsNote")}</small><button class="btn quiet" data-pref-reset>${this.t("resetPrefs")}</button></div></section>`;
  }

  // The decisions about findings that are away right now: they rest and hold again when the finding comes back. Each one
  // in the shape of a finding, from its key (rule|object|affected), with what was decided and when it was last seen.
  restingDecisions() {
    return (this.data?.resting_decisions || []).map(d => {
      const [rule_id, object_id = "", affected_object = ""] = d.key.split("|");
      return { key: d.key, rule_id, object_id, affected_object, ignored: true, ignored_by: "user", resting: true, seen: d.seen, ignore_info: { kind: d.kind, reason: d.reason, until: d.until } };
    });
  }

  // What a decision does right now: hides its finding, is due again, rests (finding away), has rested a month (still
  // needed?) or belongs to an object that is gone.
  decisionNow(f) {
    if (!f.resting) return f.ignored ? "hides" : "due";
    if (!this.findObject(this.findingKey(f))) return "gone";
    const days = f.seen ? Math.floor((Date.now() - Date.parse(f.seen)) / 864e5) : null;
    return days !== null && days >= MARK_QUIET_DAYS ? "quiet" : "rests";
  }

  // Every decision about a finding: the ones that hide it, the ones whose time ran out, and those resting while it is away.
  decisionList() { return [...(this.data?.findings || []).filter(f => (f.ignored && f.ignored_by === "user") || (f.resurfaced && !f.ignored)), ...this.restingDecisions()]; }

  // What was left out under the rules or under the ways in from outside is listed there.
  keptElsewhere() {
    const kept = this.data?.policy_decisions || {};
    const where = [["rules", "polKeptRules", 'data-jump="policies" data-jump-tab="violations" data-policy-hidden-on'], ["inbound", "polKeptInbound", 'data-jump="dataflow"']]
      .filter(([k]) => kept[k]).map(([k, text, jump]) => `${this.tCount(text, kept[k])} <button type="button" class="link" ${jump}>${this.t("polKeptShow")}</button>`).join(" · ");
    return where ? `<p class="factnote pad">${where}</p>` : "";
  }

  // What the notes do right now: how many findings each hides, and the days without an outage after which one asks whether it is still needed.
  marksNow() {
    const count = new Map();
    for (const f of this.data?.findings || []) if (f.ignored_by === "mark") { const owner = this.markOwner(f); if (owner) count.set(owner, (count.get(owner) || 0) + 1); }
    const hides = o => count.get(this.objectKey(o)) || 0;
    return { hides, quiet: o => (!o.mark_due && !hides(o) ? this.markQuietDays(o) : null) };
  }

  // The findings with a status of their own, as a list: the ones whose time ran out (due) first, then the ones that hide
  // their finding, then the resting ones under a head of their own. Marks, rules and labels have their own cards.
  statusCard() {
    const list = this.decisionList();
    const sel = (this.decSel ||= new Set());
    for (const key of [...sel]) if (!list.some(f => f.key === key)) sel.delete(key);
    const state = f => (f.ignored ? this.decidedState(f) : "due"), now = f => this.decisionNow(f);
    const objectName = f => this.findObject(this.findingKey(f))?.name || f.object_id;
    const until = f => (f.ignore_info?.until ? this.t("decideUntil", { date: this.formatDate(f.ignore_info.until) }) : f.ignored ? this.t("decideForever") : "");
    const quietDays = f => Math.floor((Date.now() - Date.parse(f.seen)) / 864e5);
    const nowText = f => ({ hides: this.t("decNowHides"), due: this.t("decNowDue"), rests: this.t("decNowRests"), quiet: this.t("decNowQuiet", { n: this.formatNumber(quietDays(f)) }), gone: this.t("decNowGone") })[now(f)];
    const nowTone = { hides: "mute", due: "warn", rests: "mute", quiet: "warn", gone: "warn" };
    const sorts = [{ key: "name", label: "hidColObject", dir: "asc", get: objectName }, { key: "finding", label: "hidColFinding", dir: "asc", get: f => this.findingTitle(f) }, { key: "until", label: "decColUntil", dir: "asc", get: f => f.ignore_info?.until || "9999" }];
    const filters = [
      { name: "state", label: "decColStatus", all: this.t("decAllStates"), options: ["known", "snoozed", "hidden", "due"].map(s => [s, this.t(s === "due" ? "dueLabel" : `state_${s}`)]) },
      { name: "now", label: "decColEffect", all: this.t("decNowAll"), options: ["hides", "due", "rests", "quiet", "gone"].filter(n => list.some(f => now(f) === n)).map(n => [n, this.t(`decNowFilter_${n}`)]) },
    ];
    const st = this.lvState("decided", "name", "asc");
    this.setExporter("decided", "finding-status", [this.t("hidColObject"), "ID", this.t("hidColFinding"), this.t("decColStatus"), this.t("decideReason"), this.t("decColUntil"), this.t("decColNow")], () => refined.map(f => [objectName(f), f.object_id, this.findingTitle(f), this.t(state(f) === "due" ? "dueLabel" : `state_${state(f)}`), f.ignore_info?.reason || "", until(f), nowText(f)]));
    const sorted = this.refine("decided", this.selOnlyOn("decided", sel.size) ? list.filter(f => sel.has(f.key)) : list, { text: f => [objectName(f), f.object_id, this.findingTitle(f), f.ignore_info?.reason].join(" "), filters: { state: (f, v) => state(f) === v, now: (f, v) => now(f) === v }, sorts, tie: f => f.key });
    const bar = list.length >= 6 || st.q || Object.values(st.f).some(Boolean) ? this.listBar("decided", { sorts, filters, hits: sorted.length }) : "";
    const refined = [...sorted.filter(f => !f.ignored), ...sorted.filter(f => f.ignored && !f.resting), ...sorted.filter(f => f.resting)];
    const pg = this.paginate("decided", refined);
    st.shown = refined.length;
    const tone = { known: "ok", snoozed: "warn", hidden: "mute", due: "warn" };
    const item = (icon, label, attr) => `<button type="button" class="menuitem" ${attr}><ha-icon icon="${icon}"></ha-icon>${this.t(label)}</button>`;
    const menu = f => {
      const key = this.findingKey(f), object = this.findObject(key);
      const open = object ? item("mdi:open-in-new", "decOpenObject", `data-object="${this.esc(key)}"`) : "";
      const change = item(FSEL_ICONS.status, f.ignored ? "fselStatusChange" : "fselStatus", `data-decide-open="${this.esc(f.key)}" data-decide-preset="${f.ignore_info?.kind || "keep"}"`);
      const back = f.ignored && !f.resting ? item("mdi:eye-outline", "showFinding", `data-ignore="${this.esc(f.key)}" data-ignore-value="0"`) : item("mdi:delete-outline", "decRemove", `data-ignore="${this.esc(f.key)}" data-ignore-value="0" data-ignore-ask`);
      return `<details class="rowmenu"><summary aria-label="${this.esc(this.t("rowMenu"))}"><ha-icon icon="mdi:dots-vertical"></ha-icon></summary><div class="menupop">${open}${change}<hr class="menusep">${back}</div></details>`;
    };
    const visible = pg.rows.map(f => f.key);
    const columns = [
      { key: "sel", label: "selectPage", narrow: true, sortable: false,
        allBox: () => { const n = visible.filter(k => sel.has(k)).length; return `<input type="checkbox" class="selbox" data-dec-page ${n && n === visible.length ? "checked" : ""} ${n && n < visible.length ? "data-partial" : ""} aria-label="${this.esc(this.t("selectPage"))}">`; },
        cell: f => `<input type="checkbox" class="selbox" data-dec-sel="${this.esc(f.key)}" ${sel.has(f.key) ? "checked" : ""} aria-label="${this.esc(objectName(f))}">` },
      { key: "name", label: "hidColObject", sortKeys: ["finding"], cell: f => { const key = this.findingKey(f), object = this.findObject(key); return `<div class="statcell">${this.tile(object?.object_type || key.split(":")[0], f.resting ? "mute" : this.tone(f.classification))}<div>${object ? `<button type="button" class="link strong" data-object="${this.esc(key)}">${this.esc(objectName(f))}</button>` : `<code>${this.esc(f.object_id)}</code>`}<small class="muted u-block">${this.esc(this.findingTitle(f))}</small></div></div>`; } },
      { key: "until", label: "decColStatus", cell: f => `<span class="pill ${tone[state(f)]}">${this.t(state(f) === "due" ? "dueLabel" : `state_${state(f)}`)}</span>${until(f) ? `<small class="muted u-block">${this.esc(until(f))}</small>` : ""}` },
      { key: "reason", label: "markColReason", sortable: false, cell: f => (f.ignore_info?.reason ? this.esc(f.ignore_info.reason) : "–") },
      { key: "now", label: "decColNow", sortable: false, cell: f => `<span class="pill ${nowTone[now(f)]}">${this.esc(nowText(f))}</span>${f.resting && f.seen && now(f) !== "gone" ? `<small class="muted u-block">${this.esc(this.t("decLastSeen", { when: this.formatDate(f.seen) }))}</small>` : ""}` },
      { key: "menu", label: "rowMenu", menu: true, narrow: true, sortable: false, cell: menu },
    ];
    const restN = refined.filter(f => f.resting).length;
    let table = refined.length ? this.listTable("decided", columns, pg.rows, { cls: "objs", rowAttrs: f => `class="static${f.resting ? " restrow" : ""}${now(f) === "due" ? " duerow" : ""}"${f.resting ? ' data-rest="1"' : ""}`, after: f => (this.decide?.key === f.key ? `<tr class="static"><td colspan="${columns.length}"><div class="pad">${this.decideForm(f)}</div></td></tr>` : "") }) : "";
    // The resting ones stand under a head of their own: they do nothing right now.
    table = table.replace(/<tr class="static restrow/, `<tr class="static grprow"><td colspan="${columns.length}">${this.t("decRestHead", { n: this.formatNumber(restN) })}</td></tr>$&`);
    const n = sel.size;
    const tools = list.length ? `<div class="toolbar${n ? "" : " nosel"}">${this.selTools("decided", n, "data-dec-clear")}<span class="toolgap"></span>${n ? `<button type="button" class="btn" data-dec-remove><ha-icon icon="mdi:delete-outline"></ha-icon>${this.t("decRemoveN", { n: this.formatNumber(n) })}</button>` : ""}</div>` : "";
    const body = refined.length ? table : `<div class="emptymsg">${list.length ? this.noMatches("decided") : `<ha-icon icon="mdi:check-circle-outline"></ha-icon>${this.t("decStatusNone")}`}</div>`;
    return `<section class="panel" id="hk-sec-status"><div class="panelhead"><div><h2>${this.t("decStatusTitle")} (${this.formatNumber(list.length)})</h2><p>${this.t("decStatusHint")}</p></div></div>${bar}${tools}${body}${pg.footer}${this.keptElsewhere()}</section>`;
  }

  // Every mark, also one that hides nothing right now: what it says, when it applies and what it does at the moment.
  marksCard() {
    const list = (this.data?.objects || []).filter(o => o.mark);
    const keyOf = o => `${o.object_type}:${o.object_id}`, { hides, quiet } = this.marksNow(), isQuiet = o => quiet(o) !== null;
    const effect = o => (o.mark_due ? this.t("markEffDue") : o.mark.kind === "keep" ? this.t("markEffKeep") : hides(o) ? this.tCount("markEffHides", hides(o)) : isQuiet(o) ? this.t("markEffQuiet", { n: this.formatNumber(quiet(o)) }) : this.t("markEffNone"));
    const sorts = [{ key: "name", label: "hidColObject", dir: "asc", get: o => o.name || o.object_id }, { key: "kind", label: "markKind", dir: "asc", get: o => this.markName(o.mark) }, { key: "review", label: "markReview", dir: "asc", get: o => o.mark.until || "9999" }];
    // One filter for each column it narrows: the kind, the date of the review, the effect.
    const filters = [
      { name: "kind", label: "markColKind", all: this.t("decAllMarks"), options: ["expected_offline", "seasonal", "spare", "keep", "replaced"].filter(k => list.some(o => o.mark.kind === k)).map(k => [k, this.t(`mark_${k}`)]) },
      { name: "review", label: "markColReview", all: this.t("markAllReviews"), options: [["due", this.t("decReviewDueShort")]] },
      { name: "effect", label: "decColEffect", all: this.t("decNowAll"), options: list.some(isQuiet) ? [["quiet", this.t("markQuietFilter")]] : [] },
    ];
    const st = this.lvState("marks", "name", "asc");
    this.setExporter("marks", "marks", [this.t("hidColObject"), "ID", this.t("type"), this.t("markKind"), this.t("markReason"), this.t("markReview"), this.t("decColEffect")], () => refined.map(o => [o.name || o.object_id, o.object_id, this.t(o.object_type), this.markName(o.mark), o.mark.reason || "", o.mark.until ? this.formatDate(o.mark.until) : "", effect(o)]));
    const sorted = this.refine("marks", this.selOnlyOn("marks", (this.markSel ||= new Set()).size) ? list.filter(o => (this.markSel ||= new Set()).has(keyOf(o))) : list, { text: o => [o.name, o.object_id, o.mark.reason, this.t(`mark_${o.mark.kind}`)].join(" "), filters: { kind: (o, v) => o.mark.kind === v, review: (o, v) => v === "due" && Boolean(o.mark_due), effect: (o, v) => v === "quiet" && isQuiet(o) }, sorts, tie: o => keyOf(o) });
    const bar = list.length >= 6 || st.q || Object.values(st.f).some(Boolean) ? this.listBar("marks", { sorts, filters, hits: sorted.length }) : "";
    const refined = [...sorted.filter(o => o.mark_due), ...sorted.filter(o => !o.mark_due && isQuiet(o)), ...sorted.filter(o => !o.mark_due && !isQuiet(o))];
    const pg = this.paginate("marks", refined);
    st.shown = refined.length;
    const sel = (this.markSel ||= new Set());
    for (const key of [...sel]) if (!list.some(o => keyOf(o) === key)) sel.delete(key);
    const visible = pg.rows.map(keyOf);
    const menu = o => {
      const key = keyOf(o), item = (icon, label, attr) => `<button type="button" class="menuitem" ${attr}><ha-icon icon="${icon}"></ha-icon>${this.t(label)}</button>`;
      return `<details class="rowmenu"><summary aria-label="${this.esc(this.t("rowMenu"))}"><ha-icon icon="mdi:dots-vertical"></ha-icon></summary><div class="menupop">${item("mdi:open-in-new", "decOpenObject", `data-object="${this.esc(key)}"`)}${item(FSEL_ICONS.mark, "markChange", `data-watch-mark="${this.esc(key)}"`)}<hr class="menusep">${item("mdi:bookmark-remove-outline", "markClear", `data-mark-clear="${this.esc(key)}"`)}</div></details>`;
    };
    const columns = [
      { key: "sel", label: "selectPage", narrow: true, sortable: false,
        allBox: () => { const n = visible.filter(k => sel.has(k)).length; return `<input type="checkbox" class="selbox" data-mark-page ${n && n === visible.length ? "checked" : ""} ${n && n < visible.length ? "data-partial" : ""} aria-label="${this.esc(this.t("selectPage"))}">`; },
        cell: o => `<input type="checkbox" class="selbox" data-mark-sel="${this.esc(keyOf(o))}" ${sel.has(keyOf(o)) ? "checked" : ""} aria-label="${this.esc(o.name || o.object_id)}">` },
      { key: "name", label: "hidColObject", cell: o => `<div class="statcell">${this.tile(o.object_type, o.mark_due ? "warn" : "mute")}<div><button type="button" class="link strong" data-object="${this.esc(keyOf(o))}">${this.esc(o.name || o.object_id)}</button><small class="muted u-block">${this.esc(this.t(o.object_type))}</small></div></div>` },
      { key: "kind", label: "markColKind", cell: o => `<strong>${this.esc(this.markName(o.mark))}</strong>${o.mark.window || o.mark.target || o.mark.auto_clear ? `<small class="muted u-block">${this.esc([o.mark.window ? this.windowLine(o.mark) : "", o.mark.auto_clear ? this.t("markAutoClearLine") : "", o.mark.target ? `→ ${o.mark.target}` : ""].filter(Boolean).join(" · "))}</small>` : ""}` },
      { key: "reason", label: "markColReason", sortable: false, cell: o => (o.mark.reason ? this.esc(o.mark.reason) : "–") },
      { key: "review", label: "markColReview", cell: o => (o.mark.until ? this.esc(this.formatDay(o.mark.until)) : this.t("markNever")) },
      { key: "effect", label: "decColEffect", sortable: false, cell: o => (!o.mark_due && hides(o) ? `<button type="button" class="pill mute linkpill" data-mark-hidden="${this.esc(keyOf(o))}" title="${this.esc(this.t("markShowHidden"))}">${this.esc(effect(o))}</button>` : `<span class="pill ${o.mark_due || isQuiet(o) ? "warn" : "mute"}">${this.esc(effect(o))}</span>`) },
      { key: "menu", label: "rowMenu", menu: true, narrow: true, sortable: false, cell: menu },
    ];
    const table = refined.length ? this.listTable("marks", columns, pg.rows, { cls: "objs", rowAttrs: o => `class="static${o.mark_due ? " duerow" : ""}"` }) : "";
    const n = sel.size, bulk = this.markBulk;
    const bulkItem = (icon, label, attr) => `<button type="button" class="menuitem" ${attr}><ha-icon icon="${icon}"></ha-icon><span>${this.t(label, { n: this.formatNumber(n) })}</span></button>`;
    const bulkMenu = n ? `<div class="fbtns"><details class="rowmenu actmenu"><summary class="btn primary">${this.t("actMenu")}<ha-icon icon="mdi:chevron-down"></ha-icon></summary><div class="menupop">${bulkItem("mdi:calendar-refresh-outline", "marksReviewN", 'data-mark-bulk="review"')}${bulkItem("mdi:swap-horizontal", "marksKindN", 'data-mark-bulk="kind"')}${bulkItem("mdi:bookmark-remove-outline", "marksRemoveN", "data-mark-bulk-remove")}</div></details></div>` : "";
    const tools = list.length ? `<div class="toolbar${n ? "" : " nosel"}">${this.selTools("marks", n, "data-mark-selclear")}<span class="toolgap"></span>${bulkMenu}</div>${n && bulk ? this.markBulkForm(bulk, n) : ""}` : "";
    const body = refined.length ? table : `<div class="emptymsg">${list.length ? this.noMatches("marks") : `<ha-icon icon="mdi:bookmark-outline"></ha-icon>${this.t("decMarksNone")}`}</div>`;
    const pickerOpen = this._picker?.name === "markadd" && this._picker.open;
    return `<section class="panel${pickerOpen ? " ovvis" : ""}" id="hk-sec-marks"><div class="panelhead"><div><h2>${this.t("decMarksTitle")} (${this.formatNumber(list.length)})</h2><p>${this.t("decMarksHint")}</p></div><div class="apmanual">${this.pickerBox("markadd", this.t("marksSet"))}</div></div>${bar}${tools}${body}${pg.footer}</section>`;
  }

  // The form under the toolbar of the notes: a new review date or a new kind for all picked notes at once.
  markBulkForm(b, n) {
    const days = [30, 90, 180, 365, 0].map(d => `<option value="${d}" ${Number(b.days) === d ? "selected" : ""}>${d ? this.t("decideDays", { n: d }) : this.t("markNever")}</option>`).join("");
    const cancel = "data-mark-bulkcancel", save = `<button type="submit" class="btn primary">${this.t("saveOptions")}</button>`;
    if (b.kind === "review") {
      return `<form class="actionarea" data-mark-bulkform>${this.actionHead(this.tCount("marksReviewTitle", n), cancel)}
        <div class="statusrow"><select data-mark-bulkdays aria-label="${this.esc(this.t("markReview"))}">${days}</select></div>
        ${this.actionFoot(cancel, save)}</form>`;
    }
    const kinds = this.markKindsFor(new Map([...this.markSel].map(k => [k, k])));
    const kind = b.markKind && kinds.includes(b.markKind) ? b.markKind : kinds[0];
    return `<form class="actionarea" data-mark-bulkform>${this.actionHead(this.tCount("marksKindTitle", n), cancel)}
      <div class="statusrow"><select data-mark-bulkkind aria-label="${this.esc(this.t("markKind"))}">${kinds.map(k => `<option value="${k}" ${kind === k ? "selected" : ""}>${this.t(`mark_${k}`)}</option>`).join("")}</select></div>
      ${this.actionFoot(cancel, save)}</form>`;
  }

  // Numbers only, no names, ids or attributes: safe to attach to an issue on GitHub.
  diagnosticsData() {
    const m = this.data?.meta || {}, count = (list, pick) => list.reduce((acc, x) => { const k = pick(x); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
    const { storage, database } = m;
    return {
      housekeeper: m.version, home_assistant: m.ha_version, scanned_at: m.scanned_at, preliminary: Boolean(m.preliminary),
      scan_interval_hours: m.scan_interval_hours, history_days: m.history_days, watch_hours: m.watch_hours, recorder_available: m.recorder_available,
      object_count: m.object_count, type_counts: m.type_counts, status_counts: m.status_counts, edge_count: (this.data?.edges || []).length,
      findings_by_rule: count(this.data?.findings || [], f => f.rule_id), findings_by_classification: count(this.data?.findings || [], f => f.classification),
      policies_on: this.policies ? this.policies.rules.filter(r => r.enabled).map(r => r.id) : null,
      storage: storage || null, database: database || null,
      hacs_housekeeper: m.hacs_housekeeper || null,
      panel: { language: this.lang, size: this.prefs?.size, mode: this.prefs?.mode, scheme: this.prefs?.scheme, page_size: this.pageSize },
      ai_access: { enabled: Boolean(m.mcp?.enabled), write: Boolean(m.mcp?.write), auto_off_hours: m.mcp?.auto_off_hours || 0 },
      browser: globalThis.navigator?.userAgent || null, recent_errors: this._recentErrors || [],
    };
  }

  // The few lines an issue needs, ready to paste: versions, browser or app, language and the last errors.
  issueText(ai = null) {
    const d = this.diagnosticsData();
    const mode = !d.ai_access.enabled ? "off" : d.ai_access.write ? "on, with changes" : "on, read-only";
    const aiLine = `**AI access:** ${mode}${ai ? `, ${ai.calls_24h} calls and ${ai.changes_24h} changes in 24 hours` : ""}\n`;
    const errors = d.recent_errors.length ? d.recent_errors.map(e => `- ${e.at} ${e.where}: ${e.message}`).join("\n") : "- none";
    return `**HA-Housekeeper:** ${d.housekeeper || "?"}\n**Home Assistant:** ${d.home_assistant || "?"}\n**Browser / app:** ${d.browser || "?"}\n**Language:** ${d.panel.language}\n${aiLine}**Recent panel errors:**\n${errors}\n`;
  }

  async copyIssueText() {
    let ai = null;
    try { ai = await this._hass.callWS({ type: "ha_housekeeper/mcp_audit", limit: 1 }); } catch (_) { /* the line is shorter without counts */ }
    try { await this.copyText(this.issueText(ai)); this.toast(this.t("diagCopied")); } catch (err) { this.failed(err); }
  }

  storedFiles(m) {
    const files = m.storage || {};
    const known = new Set(STORE_GROUPS.flatMap(([, names]) => names));
    const groups = STORE_GROUPS.map(([group, names]) => [group, names.filter(name => files[name])]);
    const other = Object.keys(files).filter(name => !known.has(name)).sort();
    if (other.length) groups.push(["other", other]);
    const all = Object.values(files);
    if (!all.length) return `<p class="factnote">${this.t("storeNone")}</p>`;
    const total = all.reduce((sum, item) => sum + (item.bytes || 0), 0);
    const items = groups.flatMap(([group, names]) => names.map(name => ({ name, group, ...files[name] })));
    const title = f => (this.t(`store_${f.name}`) === `store_${f.name}` ? f.name : this.t(`store_${f.name}`));
    const text = f => (this.t(`storeText_${f.name}`) === `storeText_${f.name}` ? "" : this.t(`storeText_${f.name}`, { days: m.history_days ?? 30 }));
    const groupName = f => this.t(`storeGroup_${f.group}`);
    const facts = `<div class="facts"><div class="fact"><span>${this.t("storeTotal")}</span><b>${this.formatBytes(total)}</b></div><div class="fact"><span>${this.t("storeCount")}</span><b>${this.formatNumber(all.length)}</b></div></div>`;
    const table = this.sysList("storedfiles", items, {
      sort: "group", dir: "asc", cls: "sto", tie: f => f.name, exportName: "stored-files",
      sorts: [{ key: "group", label: "stoColGroup", dir: "asc", get: f => groups.findIndex(([g]) => g === f.group) }, { key: "name", label: "stoColFile", dir: "asc", get: title }, { key: "size", label: "stoColSize", dir: "desc", get: f => f.bytes || 0 }, { key: "changed", label: "stoColChanged", dir: "desc", get: f => f.changed || 0 }],
      text: f => [title(f), f.name, text(f), groupName(f)].join(" "),
      filters: [{ name: "group", label: "stoColGroup", all: this.t("stoAllGroups"), options: groups.filter(([, n]) => n.length).map(([g]) => [g, this.t(`storeGroup_${g}`)]) }],
      filterFns: { group: (f, v) => f.group === v },
      columns: [
        { key: "name", label: "stoColFile", dir: "asc", cell: f => `<strong>${this.esc(title(f))}</strong>${text(f) ? `<small>${text(f)}</small>` : ""}` },
        { key: "group", label: "stoColGroup", dir: "asc", cell: f => this.esc(groupName(f)) },
        { key: "size", label: "stoColSize", dir: "desc", cell: f => this.formatBytes(f.bytes || 0) },
        { key: "changed", label: "stoColChanged", dir: "desc", cell: f => (f.changed ? this.esc(this.formatDate(new Date(f.changed * 1000).toISOString())) : "–") },
      ],
      header: [this.t("stoColFile"), "ID", this.t("stoColGroup"), this.t("stoColSize"), this.t("stoColChanged")], rows: f => [title(f), f.name, groupName(f), f.bytes || 0, f.changed ? new Date(f.changed * 1000).toISOString() : ""],
    });
    return facts + table;
  }

  // The state of this installation as HACS knows it: { tone, title, hint }, the last two as text keys.
  housekeeperUpdate() {
    const m = this.data?.meta || {}, h = m.hacs_housekeeper;
    const sameVersion = (left, right) => Boolean(left && right && String(left).replace(/^v/i, "") === String(right).replace(/^v/i, ""));
    const newerVersion = (candidate, current) => {
      const parts = value => /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/i.exec(String(value || ""))?.slice(1, 4).map(Number);
      const a = parts(candidate), b = parts(current);
      if (!a || !b) return false;
      return a.some((value, index) => value !== b[index] && a.slice(0, index).every((before, at) => before === b[at]) && value > b[index]);
    };
    let tone = "mute", title = "hkUpdateUnknown", hint = "hkUpdateUnknownHint";
    if (!m.hacs_available) [title, hint] = ["hkUpdateNoHacs", "hkUpdateNoHacsHint"];
    else if (!h) [title, hint] = ["hkUpdateUntracked", "hkUpdateUntrackedHint"];
    else if (h.installed_kind === "commit" && h.available_version) [tone, title, hint] = ["warn", "hkUpdateCommit", "hkUpdateCommitHint"];
    else if (h.blocked) [tone, title, hint] = ["warn", "hkUpdateBlocked", "hkUpdateBlockedHint"];
    else if (h.pending_update || newerVersion(h.available_version, m.version)) [tone, title, hint] = ["warn", "hkUpdateAvailable", "hkUpdateAvailableHint"];
    else if (m.version && h.installed_version && !sameVersion(m.version, h.installed_version)) [tone, title, hint] = ["warn", "hkUpdateMismatch", "hkUpdateMismatchHint"];
    else if (sameVersion(m.version, h.available_version)) [tone, title, hint] = ["ok", "hkUpdateCurrent", "hkUpdateCurrentHint"];
    return { tone, title, hint };
  }

  // Shown under the head of "Help and info" unless everything agrees: what is known, and what to do.
  housekeeperUpdateRows() {
    const m = this.data?.meta || {}, h = m.hacs_housekeeper, { tone, title, hint } = this.housekeeperUpdate();
    const fact = (label, value) => `<div class="fact"><span>${this.t(label)}</span><b>${this.esc(value || "–")}</b></div>`;
    const facts = [fact("hkUpdateLoaded", m.version), h ? fact("hkUpdateHacsInstalled", h.installed_version) : "", h ? fact("hkUpdateLatest", h.available_version) : "", h?.last_fetched ? fact("hkUpdateChecked", this.formatDate(h.last_fetched)) : ""].join("");
    const open = h?.id ? `<button class="btn" data-ha-path="${this.esc(`/hacs/repository/${encodeURIComponent(h.id)}`)}"><ha-icon icon="mdi:open-in-new"></ha-icon>${this.t("intHacsOpen")}</button>` : "";
    return `<div class="row"><span class="tile ${tone}"><ha-icon icon="mdi:${tone === "warn" ? "alert-outline" : "information-outline"}"></ha-icon></span><span class="row-text"><strong>${this.t(title)}</strong><small>${this.t(hint)}</small></span>${open}</div>${h ? `<div class="facts">${facts}</div>` : ""}`;
  }

  // The phones are read when the card is shown, once per scan: which ones there are is no matter of the inventory.
  ensureSafetyNotify() {
    const scan = this.data?.meta?.scanned_at || "";
    if (!this._hass || this._safetyNotifyScan === scan) return;
    this._safetyNotifyScan = scan;
    setTimeout(() => this.loadSafetyNotify(), 0);
  }

  // Behind the taps that are still on their way: an answer from before them would undo them on the screen.
  loadSafetyNotify() {
    const step = this._safetyStep; // of now: a tap that comes while this one waits is sent after it
    this._safetyQueue = (this._safetyQueue || Promise.resolve()).catch(() => {}).then(async () => {
      try {
        const now = await this._hass.callWS({ type: "ha_housekeeper/safety_notify_get" });
        this.safetyNotifyFailed = false;
        if (step === this._safetyStep) this.safetyNotify = now; // a tap in between brings its own answer
      } catch (_) { this.safetyNotifyFailed = true; }
      const retried = this.safetyRetrying;
      this.safetyRetrying = false;
      // The button goes with the message: the focus moves on to the switch.
      const focused = retried && !this.safetyNotifyFailed && this.shadowRoot?.activeElement?.matches?.("[data-safety-retry]");
      this.render();
      if (focused) this.shadowRoot.querySelector("[data-safety-notify]")?.focus({ preventScroll: true });
    });
    return this._safetyQueue;
  }

  retrySafetyNotify() {
    if (this.safetyRetrying) return;
    this.safetyRetrying = true;
    this.render();
    this.loadSafetyNotify();
  }

  safetyNotifyRows() {
    this.ensureSafetyNotify();
    const s = this.safetyNotify, on = Boolean(s ? s.enabled : this.data?.meta?.notify_safety), label = this.esc(this.t("snLabel"));
    const note = (tone, icon, text) => `<div class="snote"><div class="notice ${tone}"><ha-icon icon="mdi:${icon}"></ha-icon><span>${text}</span></div></div>`;
    const head = `<div class="row mcprow"><span class="tile ${on ? "ok" : "mute"}"><ha-icon icon="mdi:shield-alert-outline"></ha-icon></span><span class="row-text"><strong>${label}</strong><small>${this.t("snDetail")}</small></span><input class="policyswitch" type="checkbox" role="switch" aria-label="${label}" data-safety-notify ${on ? "checked" : ""} ${s ? "" : "disabled"}></div>`;
    const line = (text, button = "") => `<div class="fcoffer stest"><span class="fctext"><small>${this.t(text)}</small></span>${button}</div>`;
    const load = this.safetyNotifyFailed ? line(this.safetyRetrying ? "snLoading" : "snLoadFailed", `<button type="button" class="btn" data-safety-retry ${this.safetyRetrying ? 'aria-disabled="true"' : ""}><ha-icon icon="mdi:refresh"></ha-icon>${this.t("actRetry")}</button>`) : s ? "" : line("snLoading");
    if (!s || !on) return head + load;
    const phones = s.phones || [], reached = phones.some(p => p.chosen && p.available);
    const rows = phones.map(p => `<label class="row politem sphone"><span class="tile ${!p.available ? "warn" : p.chosen ? "ok" : "mute"}"><ha-icon icon="mdi:${p.available ? "cellphone" : "cellphone-off"}"></ha-icon></span><span class="row-text"><strong>${this.esc(p.name)}</strong><small>${this.t(p.available ? "snPhone" : "snGone")}</small></span><input type="checkbox" class="selbox" data-safety-phone="${this.esc(p.id)}" aria-label="${this.esc(p.name)}" ${p.chosen ? "checked" : ""}></label>`).join("");
    const notes = (!phones.length ? note("warn", "alert-outline", this.t("snNoPhone")) : !reached ? note("warn", "alert-outline", this.t("snNone")) : "")
      + (this.data?.meta?.outage_scan_mode === "off" ? note("warn", "alert-outline", this.t("snScansOff")) : "")
      + (s.open ? note("", "information-outline", this.t("snAlready", { n: this.formatNumber(s.open) })) : "")
      + (this.safetyTest ? note(this.safetyTest.failed.length ? "warn" : "", this.safetyTest.failed.length ? "alert-outline" : "information-outline", this.safetyTest.failed.length ? this.t("snFailed", { names: this.esc(this.safetyTest.failed.join(", ")) }) : this.t("snSent")) : "");
    const foot = phones.length ? `<div class="fcoffer stest"><span class="fctext"><small>${this.t("snPrivacy")}</small></span><button type="button" class="btn" data-safety-test ${!reached ? "disabled" : this.safetyTesting ? 'aria-disabled="true"' : ""}><ha-icon icon="mdi:send"></ha-icon>${this.t("snTest")}</button></div>` : "";
    return head + load + rows + notes + foot;
  }

  // One change after the other: two quick taps must not overtake each other on the way.
  setSafetyNotify(change) {
    const phones = (this.safetyNotify?.phones || []).map(p => (p.id === change.phone ? { ...p, chosen: change.chosen } : p));
    this.safetyNotify = { ...this.safetyNotify, phones, enabled: change.enabled ?? this.safetyNotify?.enabled };
    this.safetyTest = null;
    const { enabled } = this.safetyNotify, chosen = phones.filter(p => p.chosen).map(p => p.id), step = this._safetyStep = (this._safetyStep || 0) + 1;
    this.render();
    this._safetyQueue = (this._safetyQueue || Promise.resolve()).catch(() => {}).then(async () => {
      try {
        const now = await this._hass.callWS({ type: "ha_housekeeper/safety_notify_set", enabled, phones: chosen });
        if (this.data?.meta) this.data.meta.notify_safety = now.enabled;
        if (step === this._safetyStep) this.safetyNotify = now;
      } catch (err) { this.safetyNotify = null; this.safetyNotifyFailed = false; this._safetyNotifyScan = null; this.failed(err); }
      this.render();
    });
    return this._safetyQueue;
  }

  async testSafetyNotify() {
    if (this.safetyTesting) return;
    this.safetyTesting = true; this.safetyTest = null; this.render();
    try {
      await this._safetyQueue?.catch(() => {});
      const { failed } = await this._hass.callWS({ type: "ha_housekeeper/safety_notify_test" });
      this.safetyTest = { failed: failed.map(id => this.safetyNotify?.phones?.find(p => p.id === id)?.name || id) };
    } catch (err) { this.failed(err); }
    this.safetyTesting = false; this.render();
  }

  // What Housekeeper tells on its own: a safety outage (also to phones), a new broken reference, a new violation of a rule. All off until switched on.
  notifyCard() {
    const row = (about, on, label, detail) => `<div class="row"><span class="tile ${on ? "ok" : "mute"}"><ha-icon icon="mdi:bell-outline"></ha-icon></span><span class="row-text"><strong>${this.t(label)}</strong><small>${this.t(detail)}</small></span><input class="policyswitch" type="checkbox" role="switch" aria-label="${this.esc(this.t(label))}" data-notify="${about}" ${on ? "checked" : ""}></div>`;
    const m = this.data?.meta || {};
    return `<section class="panel"><div class="panelhead"><div><h2>${this.t("notifyTitle")}</h2><p>${this.t("notifyHint")}</p></div></div>${this.safetyNotifyRows()}${row("references", Boolean(m.notify), "notifyLabel", "notifyDetail")}${row("policies", Boolean(m.notify_policies), "notifyPolLabel", "notifyPolDetail")}</section>`;
  }
}
