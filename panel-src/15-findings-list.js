// The new findings page: what to do by level, the open finding beside the list, the cards at the side.
// It shows the same findings, filters and menus as the classic page (15-findings.js); a setting chooses between them.
const FX_LEVELS = ["now", "soon", "whenever"];

class FindingsListMixin {
  // One setting for all rebuilt pages.
  isClassic() { return this.prefs?.pages === "classic"; }

  // The new page is the one on screen: not the classic one, not the list inside the cleanup, not the page of an object.
  fxOn() { return this.view === "findingsNav" && !this.selected && !this.isClassic() && !this.fcWizOn(); }

  // The room of the page (without the sidebar of Home Assistant): one, two or three columns.
  // The layout in use stays a little below its limit: a scrollbar that comes and goes with it would make it flip for ever.
  fxLayout(width, now = "") {
    const slack = mode => (now === mode ? 24 : 0);
    return width >= 1600 - slack("wide") ? "wide" : width >= 900 - (now ? slack("split") : 0) ? "split" : "single";
  }
  fxMode() { return this._fxMode || "split"; }

  // One column with an open finding: it stands alone, like a page of its own.
  fxAlone() { return Boolean(this.findOpen) && Boolean(this.data) && this.fxOn() && this.fxMode() === "single"; }

  // Measures after every render and draws again only when the number of columns changes.
  fxWatch(root) {
    const shell = this.fxOn() || this.wlOn() ? root.querySelector?.(".shell") : null;
    this._fxObserver?.disconnect?.();
    if (!shell?.getBoundingClientRect) return;
    const measure = () => {
      const width = shell.getBoundingClientRect().width;
      if (!width || !shell.isConnected) return;
      const mode = this.fxLayout(width, this._fxMode);
      if (mode !== this.fxMode()) { this._fxMode = mode; this.render(); }
    };
    // The open finding sticks below the bar at the top, however high that is.
    shell.style?.setProperty?.("--fx-top", `${(root.querySelector(".stickyhead")?.offsetHeight || 0) + 12}px`);
    if (globalThis.ResizeObserver) { this._fxObserver ||= new globalThis.ResizeObserver(() => this._fxMeasure?.()); this._fxMeasure = measure; this._fxObserver.observe(shell); }
    measure();
  }

  // The entries of the list in the order they are shown: a chain once at its cause, leftovers of one rule as a bundle.
  fxEntries(list = this.visibleFindings()) {
    const st = this.lv.findings || { q: "", f: {} }, listed = Object.values(st.f || {}).some(v => this.lfList(v).length);
    // Asked for the findings of a cause, an update or a stage, the list shows every one of them.
    const whole = Boolean(this.findingCause || this.findingCorr || this.findingFollowers || this.findingAfter || this.findingStage);
    const plain = !this.findingStatus && !st.q && !listed && !this.findingHeld && !this.findingOutages && (!this.findingFilter || this.findingFilter.startsWith("topic:"));
    const shown = new Set(list.map(f => f.key));
    const points = whole ? list : list.filter(f => { const head = this.chainHead(f); return !head || (!plain && !shown.has(head.finding_key)); });
    const level = f => { const l = this.entryLevel(f); return FX_LEVELS.includes(l) ? l : "whenever"; };
    const bundles = new Map(), entries = [];
    for (const f of points) {
      const entry = { id: f.key, level: level(f), finding: f };
      if (!whole && !this.findingStatus && !st.q && entry.level === "whenever" && this.findingTopic(f) === "unneeded") {
        const first = bundles.get(f.rule_id);
        if (first) { first.id = `bundle:${f.rule_id}`; (first.bundle ||= [first.finding]).push(f); delete first.finding; continue; }
        bundles.set(f.rule_id, entry);
      }
      entries.push(entry);
    }
    return FX_LEVELS.flatMap(l => entries.filter(e => e.level === l));
  }

  fxMembers(entry) { return entry.bundle || [entry.finding]; }
  fxCount(entries) { return entries.reduce((n, e) => n + this.fxMembers(e).length, 0); }
  fxPoints(n) { return this.tCount("fxPoints", n); }

  // The entry that is open. One that left the list (decided, fixed, filtered away) makes room for the one now in its place.
  // Three columns never leave the middle empty: without a choice the first entry of the page stands there.
  fxCurrent(entries, first = entries[0]) {
    let at = this.findOpen ? entries.findIndex(e => e.id === this.findOpen || this.fxMembers(e).some(f => f.key === this.findOpen)) : -1;
    if (at < 0 && this.findOpen) {
      // A follow-up is no entry of its own: its cause opens.
      const f = this.findingByKey(this.findOpen), head = f && this.chainHead(f)?.finding_key;
      at = head ? entries.findIndex(e => e.id === head) : -1;
      // One that never stood here (a link, a reload) opens nothing instead of a finding nobody asked for.
      if (at < 0 && this._fxSeen === this.findOpen) at = Math.min(this._fxAt ?? 0, entries.length - 1);
    }
    if (this.findOpen) this._fxSeen = this.findOpen = entries[at]?.id || "";
    else if (this.fxMode() === "wide" && first) at = entries.indexOf(first);
    if (at >= 0) this._fxAt = at;
    return entries[at] || null;
  }

  // The findings of the list; "only the selected ones" narrows it.
  fxShown(visible = this.visibleFindings()) { return this.selOnlyOn("findings", this.findSel.size) ? visible.filter(f => this.findSel.has(f.key)) : visible; }

  // To the next or the previous entry; the page of the list goes along.
  fxStep(delta) {
    const entries = this.fxEntries(this.fxShown()), now = this.fxCurrent(entries, entries[((this.pages.findings || 1) - 1) * this.pageSize]), at = Math.max(0, Math.min(entries.length - 1, (now ? entries.indexOf(now) : -1) + delta));
    if (!entries[at]) return;
    this.findOpen = entries[at].id;
    this.pages.findings = Math.floor(at / this.pageSize) + 1;
    this.render();
    const arrow = this.shadowRoot?.querySelector?.(`[data-fx-go="${delta}"]`);
    (arrow && !arrow.disabled ? arrow : this.shadowRoot?.querySelector?.(".fxdet h2"))?.focus?.({ preventScroll: true });
  }

  fxOpen(id) {
    if (this.fxMode() === "single" && !this.findOpen) this._fxScroll = this.rememberScroll();
    this.findOpen = id;
    this.render();
    if (this.fxMode() === "single") this.scrollIntoView?.({ block: "start" });
    this.shadowRoot?.querySelector?.(".fxdet h2")?.focus?.({ preventScroll: true });
  }

  fxClose() {
    const id = this.findOpen;
    this.findOpen = "";
    this.render();
    if (this.fxMode() === "single") this.restoreScroll(this._fxScroll || 0, true);
    [...(this.shadowRoot?.querySelectorAll?.(".fxgo") || [])].find(el => el.dataset.fxOpen === id)?.focus?.({ preventScroll: true });
  }

  // The line below the title: how much is open, what is new, and what waits for an answer.
  fxHeadLine() {
    const n = this.entryTotal(), sets = this.visit?.at ? this.visitSets() : null;
    const link = (status, text) => `<button type="button" class="link" data-fstatus="${status}">${this.esc(text)}</button>`;
    const parts = [this.esc(n ? this.tCount("fxOpen", n) : this.t("fxAllFine"))];
    const news = sets?.all.size ? this.fxListed("new") : 0;
    if (news) parts.push(link("new", this.t("fxNewSince", { n: this.formatNumber(news), date: this.fxDay(this.visit.at) })));
    for (const [status, label] of [["due", "stateDue"], ["inwork", "freshInwork"]]) { const k = this.fxListed(status); if (k) parts.push(link(status, `${this.t(label)} (${this.formatNumber(k)})`)); }
    const scanned = this.data.meta?.scanned_at;
    if (scanned) parts.push(`<span class="fxscan" title="${this.esc(this.formatDate(scanned))}">${this.t("lastScanAgo", { ago: this.agoText(scanned) })}</span>`);
    return `<span class="sub fxsub">${parts.join(" · ")}</span>`;
  }

  // How many points a status lists: a follow-up whose cause has the same status counts with it.
  fxListed(status) {
    const list = this.data.findings.filter(f => (status === "new" ? this.visitSets().all.has(f.key) : status === "inwork" ? this.inWork(f) : !f.ignored && f.resurfaced)), keys = new Set(list.map(f => f.key));
    return list.filter(f => !keys.has(this.chainHead(f)?.finding_key)).length;
  }

  fxDay(iso) { return new Date(iso).toLocaleDateString(this.lang, { weekday: "short", day: "numeric", month: "short" }); }

  findingsPage() {
    this.dropCleanupLabel();
    this._fxWant = "";
    if (this._impactOnce) { this.visibleFindings(); if (this.lv.findings) { this.lv.findings.f.impact = this._impactOnce; this.persistLv("findings"); } this._impactOnce = ""; }
    this.ensureSeries(); this.ensureCorrelations();
    const all = this.sortedFindings(true).filter(f => this.statusMatch(f)), visible = this.visibleFindings();
    this._findAll = visible.map(f => f.key);
    const sorted = this.fxShown(visible);
    this.findingsExporter();
    // "Technical" and "One by one" are the table: it needs the room, so nothing opens beside it on its own.
    const table = this.findingStatus !== "fixed" && (this.findTech() || this.showFollowers);
    // The table turns its own, longer list of pages.
    const entries = this.fxEntries(sorted), pg = table ? { rows: entries, footer: "" } : this.paginate("findings", entries), mode = this.fxMode();
    const current = this.findingStatus === "fixed" || (table && !this.findOpen) ? null : this.fxCurrent(entries, pg.rows[0]);
    const top = `${this.foldOpen("findings_help", false) ? this.findingsHelp() : ""}${this.viewAskCard()}${this.decisionNotice()}`;
    if (mode === "single" && current) return `<div class="fxpage alone">${this.fxDetail(current, entries)}</div>`;
    const list = this.fxList({ all, sorted, entries, pg, table, current });
    const side = this.fxSide(), detail = current ? this.fxDetail(current, entries) : "";
    const cols = mode === "wide" && detail ? "wide" : mode === "single" ? "single" : "split";
    return `<div class="fxpage ${cols}${table ? " table" : ""}">${top}${this.fxLevels()}${this.fxHintCards(all)}<div class="fxcols"><div class="fxmain">${list}</div>${detail}${cols === "wide" || !detail ? `<div class="fxside">${side}</div>` : ""}</div></div>`;
  }

  // The suggestions and the incidents a row of the card at the side has opened: tables, so they take the whole width.
  fxHintCards(all) {
    const after = all.filter(f => this.corr?.by_key?.[f.key]);
    return `${this.foldOpen("often", false) ? this.oftenCard() : ""}${this.foldOpen("corr", false) ? this.corrGroupsCard(after.length, after.filter(f => this.isOutageFollower(f)).length) : ""}`;
  }

  fxLevels() {
    if (!this.entryTotal()) return "";
    const on = this.findingStatus ? "" : this.findingLevel;
    return `<div class="panel fxlv" role="group" aria-label="${this.esc(this.t("sortImpact"))}">${FX_LEVELS.map(l => { const n = this.levelCount(l); return `<button type="button" class="${l}${n ? "" : " zero"}" data-flevel="${l}" aria-pressed="${on === l}"><b>${this.formatNumber(n)}</b><strong>${this.t(`level_${l}`)}</strong><small>${this.t(`fxLv_${l}`)}</small></button>`; }).join("")}</div>`;
  }

  fxList({ all, sorted, entries, pg, table, current }) {
    const fixed = this.findingStatus === "fixed", filters = this.findingFilterFields(all), n = this.fxCount(entries);
    this._findGroups = Object.fromEntries(entries.filter(e => e.bundle).map(e => [e.id, e.bundle.map(f => f.key)]));
    const st = this.lv.findings, open = !st.q && !Object.values(st.f || {}).some(Boolean) && !this.findingFilter;
    const tab = table ? this.findingsTablePart(sorted, all, open, !this.showFollowers) : null;
    const pickBar = this.findSelBar(table ? tab.pageItems : pg.rows.flatMap(e => this.fxMembers(e)), "");
    const picking = this.fxPick || this.findSel.size > 0;
    const menu = this.listMenu(!this.showFollowers, Boolean(tab?.nodes.length));
    // The list has no column heads to sort by: the order within a level is chosen here.
    if (!table) {
      menu.rows = [this.menuItem("data-fx-pick", this.t("fxPick"), Boolean(this.fxPick)), ...menu.rows];
      menu.groups = [...menu.groups, [`<div class="menuhead">${this.t("sortBy")}</div>`, ...["impact|sortImpact|desc", "since|sortSince|desc", "name|sortName|asc"].map(x => { const [key, label, dir] = x.split("|"); return this.menuItem(`data-lsort="findings|${key}|${dir}"`, this.t(label), st.sort === key); })]];
    }
    const title = this.findingStatus ? (this.findingStatus === "new" ? this.t("freshNew") : this.findingStatus === "inwork" ? this.t("freshInwork") : this.findingStatus === "due" ? this.t("stateDue") : this.t(`state_${this.findingStatus}`)) : this.findingLevel ? this.t(`level_${this.findingLevel}`) : this.t("fxTodo");
    const rows = pg.rows.map((e, i) => `${!this.findingStatus && e.level !== pg.rows[i - 1]?.level ? this.fxGroupHead(e.level, entries) : ""}${this.fxRow(e, e === current)}`).join("");
    const clear = !this.findingStatus && !this.entryTotal(), quiet = clear ? this.fxQuiet().length : 0;
    const empty = `<div class="emptymsg"><ha-icon icon="mdi:check-circle-outline"></ha-icon>${this.findingStatus === "new" && this.visit?.at ? this.t("visitNothing", { date: this.formatDate(this.visit.at) }) : all.length ? this.noMatches("findings") : this.findingLevel && !this.findingStatus && this.entryTotal() ? this.esc(this.t("levelEmpty", { level: this.t(`level_${this.findingLevel}`) })) : !clear ? this.t("noFindings") : `<strong>${this.t("fxNothing")}</strong>${quiet ? `<span>${this.esc(this.tCount("fxNothingQuiet", quiet))}</span>` : ""}`}</div>`;
    const body = fixed ? this.fixedList() : table ? `${pickBar}${tab.items.length ? tab.html() : empty}${tab.footer}` : `${entries.length ? `<div class="fxrows">${rows}</div>` : empty}${pg.footer}${picking && entries.length ? `<div class="fxselbar">${pickBar}</div>` : ""}`;
    // Search, filters and view stand in the head of the list; an empty page has nothing to search.
    const bar = fixed || (!all.length && !this.findingStatus) ? "" : this.listBar("findings", { table: true, dense: table, note: false, sorts: this.findingSorts(), filters, hits: sorted.length, menu: { ...menu, icon: "mdi:tune-variant" } });
    const decisions = ["known", "snoozed", "hidden"].includes(this.findingStatus) ? `<button type="button" class="link" data-goto-decisions>${this.t("decAllLink")} <ha-icon icon="mdi:chevron-right"></ha-icon></button>` : "";
    return `<section class="panel fxlist${picking ? " sel" : ""}${this.findTech() ? "" : " nodetails"}"><div class="panelhead fxhead"><div><h2>${this.esc(title)}</h2>${fixed ? "" : `<p role="status">${this.esc(clear ? this.t("fxNoPoints") : this.fxPoints(n))}</p>`}</div>${decisions}${bar}</div>${this.statusNote()}${fixed ? "" : this.findingNote(filters)}${body}${this.leftoverNote()}${this.fxFoot()}</section>`;
  }

  fxGroupHead(level, entries) {
    const n = this.fxCount(entries.filter(e => e.level === level));
    return `<h3 class="foldhd todogrp${level === "now" ? " red" : ""}">${this.t(`level_${level}`)} <span class="pill ${this.levelTone(level)}">${this.formatNumber(n)}</span></h3>`;
  }

  // The findings that hang on the outage of this one: open ones, each once.
  fxFollows(f) {
    const cause = this.causeList().find(c => c.finding_key === f.key);
    return cause ? [...new Set(this.chainKeys(cause))].filter(k => k !== f.key).map(k => this.findingByKey(k)).filter(x => x && !x.ignored) : [];
  }

  fxNames(list, max = 2) {
    const names = list.slice(0, max).map(f => this.findObject(this.findingKey(f))?.name || f.object_id).join(", ");
    return list.length > max ? this.t("fxNamesMore", { names, n: this.formatNumber(list.length - max) }) : names;
  }

  fxTitle(entry) {
    return entry.bundle ? this.t("fxBundle", { n: this.formatNumber(entry.bundle.length), kind: this.reasonLabel(this.findingReason(entry.bundle[0])) }) : this.findingRowContent(entry.finding).title;
  }

  // What the main button says: the way Housekeeper recommends, or that it is still to be decided.
  fxAdvice(entry) { return entry.bundle ? this.t("fxCheckAll") : this.adviceWhat(entry.finding) || this.t("fxDecide"); }

  fxRow(entry, on = false) {
    const f = this.fxMembers(entry)[0], id = this.esc(entry.id), title = this.fxTitle(entry), content = entry.bundle ? null : this.findingRowContent(f);
    const object = this.findObject(this.findingKey(f)), tone = this.levelTone(this.findingStatus === "quiet" ? "watch" : entry.level);
    const follows = entry.bundle ? 0 : this.fxFollows(f).length;
    const news = this.visit?.at && this.fxMembers(entry).some(x => this.visitSets().all.has(x.key));
    const picked = this.fxMembers(entry).filter(x => this.findSel.has(x.key)).length;
    const box = `<input type="checkbox" class="selbox" ${entry.bundle ? `data-fsel-group="${id}"` : `data-fsel="${id}"`} ${picked === this.fxMembers(entry).length ? "checked" : ""} aria-label="${this.esc(title)}">`;
    const sub = entry.bundle ? this.esc(this.fxNames(entry.bundle)) : [content.subtitle, follows ? this.esc(this.tCount("fxFollows", follows)) : ""].filter(Boolean).join(" · ");
    const oldest = entry.bundle ? entry.bundle.map(x => x.first_detected_at).filter(Boolean).sort()[0] : f.first_detected_at;
    const area = entry.bundle || !object ? "" : this.areaName(object);
    const safe = !entry.bundle && f.reach === "safety" ? `<span class="fxsafe"><ha-icon icon="mdi:shield-alert-outline"></ha-icon>${this.t("fxSafety")}</span>` : "";
    const pill = f.ignored ? "" : `<span class="pill ${tone}">${this.esc(f.watching ? this.t("state_quiet") : this.fxAdvice(entry))}</span>`;
    return `<div class="fxrow${on ? " on" : ""}${f.ignored ? " dim" : ""}" data-fx-row="${id}"><span class="fxlead">${this.tile(object?.object_type || "entity", tone)}${box}</span><button type="button" class="fxgo" data-fx-open="${id}"${on ? ' aria-current="true"' : ""}><span class="row-text"><strong><span>${this.esc(title)}</span>${news ? `<i class="fxnew" role="img" aria-label="${this.esc(this.t("freshNew"))}" title="${this.esc(this.t("freshNew"))}"></i>` : ""}${safe}</strong><small>${sub}</small></span></button><span class="fxarea">${this.esc(area)}</span><span class="fxpill">${pill}</span><span class="fxage" title="${this.esc(oldest ? this.formatDate(oldest) : "")}">${this.esc(this.relTime(oldest))}</span>${entry.bundle ? '<span class="fxnomenu"></span>' : this.rowMenu(f)}</div>`;
  }

  // What is not in the list, each with its number and the way to it.
  fxFoot() {
    const link = (status, n) => `<button type="button" class="link${this.findingStatus === status ? " on" : ""}" data-fstatus="${status}" aria-pressed="${this.findingStatus === status}">${this.t(`state_${status}`)} (${this.formatNumber(n)})</button>`;
    const count = s => (s === "quiet" ? this.quietCount() : s === "fixed" ? this.doneCount() : this.statusCount(s));
    const some = list => list.map(s => [s, count(s)]).filter(([s, n]) => n || this.findingStatus === s).map(([s, n]) => link(s, n));
    const rest = ["snoozed", "hidden", "fixed"], more = some(rest), open = this.folds?.shelf || rest.includes(this.findingStatus);
    const parts = [...some(["quiet", "known"]), ...(!more.length ? [] : open ? more : [`<button type="button" class="link" data-shelf-more aria-expanded="false">${this.t("shelfMore")}<ha-icon icon="mdi:chevron-down"></ha-icon></button>`])];
    return parts.length ? `<div class="fxfoot"><span>${this.t("fxNotHere")}</span>${parts.join("")}</div>` : "";
  }

  // The open finding: what is wrong, what that means, what to do, and what hangs on it.
  fxDetail(entry, entries) {
    const at = entries.indexOf(entry), mode = this.fxMode(), f = this.fxMembers(entry)[0], key = this.findingKey(f), obj = this.findObject(key);
    const nav = (delta, icon, label, off) => `<button type="button" class="iconbtn" data-fx-go="${delta}" aria-label="${this.esc(this.t(label))}" title="${this.esc(this.t(label))}" ${off ? "disabled" : ""}><ha-icon icon="${icon}"></ha-icon></button>`;
    const close = mode === "split" ? `<button type="button" class="iconbtn" data-fx-close aria-label="${this.esc(this.t("close"))}" title="${this.esc(this.t("close"))}"><ha-icon icon="mdi:close"></ha-icon></button>` : "";
    const back = mode === "single" ? `<button type="button" class="btn" data-fx-close><ha-icon icon="mdi:arrow-left"></ha-icon>${this.t("findingsNav")}</button>` : "";
    const head = `<div class="fxdh">${back}<span>${this.t("fxPos", { n: this.formatNumber(at + 1), m: this.formatNumber(entries.length) })}</span><span class="fxnav">${nav(-1, "mdi:chevron-up", "fxPrev", at <= 0)}${nav(1, "mdi:chevron-down", "fxNext", at >= entries.length - 1)}${entry.bundle ? "" : this.rowMenu(f)}${close}</span></div>`;
    const parts = this.fcPlainParts(f, key, obj), tone = this.levelTone(this.findingStatus === "quiet" ? "watch" : entry.level);
    const oldest = entry.bundle ? entry.bundle.map(x => x.first_detected_at).filter(Boolean).sort()[0] : f.first_detected_at;
    const title = `<div class="fxdt">${this.tile(obj?.object_type || "entity", tone)}<div><h2 tabindex="-1">${this.esc(this.fxTitle(entry))}</h2><p>${this.impactChip(this.findingStatus === "quiet" ? "watch" : entry.level)}${oldest ? `<span title="${this.esc(this.formatDate(oldest))}">${this.esc(this.t("fxFound", { age: this.relTime(oldest) }))}</span>` : ""}${entry.bundle ? "" : `<span>${this.esc(this.objectPlace(key))}</span>`}</p></div></div>`;
    const sect = (label, ...lines) => { const list = lines.filter(Boolean); return list.length ? `<div class="fxq"><h3>${this.t(label)}</h3>${list.map(x => `<p>${x}</p>`).join("")}</div>` : ""; };
    const exact = entry.bundle ? "" : this.findingRowContent(f).subtitle;
    const facts = `${sect("ratingWhat", this.esc(parts.what), exact && this.plainText(exact) !== parts.what ? `<span class="fxexact">${exact}</span>` : "")}${sect("fxMeans", this.esc(this.reachLine(f)), this.esc(parts.may), f.rule_id.endsWith(".rejected") ? this.esc(this.t("cause_invalid_config")) : "")}`;
    const members = entry.bundle ? `<div class="fxmembers">${entry.bundle.slice(0, this.folds?.fx_members ? undefined : 50).map(x => this.findingRow(x, false, false)).join("")}${this.moreFold("fx_members", entry.bundle.length - 50)}</div>` : "";
    const follows = entry.bundle ? [] : this.fxFollows(f), shown = follows.slice(0, 20);
    const below = follows.length ? `<details class="fxfl" data-fx-fold ${this.folds?.fx_follows === false ? "" : "open"}><summary>${this.esc(this.t("fxFallsOut", { n: this.formatNumber(follows.length) }))}<ha-icon icon="mdi:chevron-down"></ha-icon></summary>${shown.map(x => { const o = this.findObject(this.findingKey(x)); return `<button type="button" data-object="${this.esc(this.findingKey(x))}"><span>${this.esc(o?.name || x.object_id)}</span><span>${this.esc(o ? this.t(o.object_type) : "")}</span></button>`; }).join("")}${follows.length > shown.length ? `<p>${this.t("fxMoreN", { n: this.formatNumber(follows.length - shown.length) })}</p>` : ""}</details>` : "";
    return `<section class="panel fxdet" aria-label="${this.esc(this.fxTitle(entry))}">${head}<div class="fxdb">${title}${facts}${entry.bundle ? "" : this.fxChart(f)}${this.fxDo(entry, f)}</div>${members}${below}${entry.bundle || !obj ? "" : `<button type="button" class="fxall" data-object="${this.esc(key)}">${this.t("fxAll")}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`}</section>`;
  }

  // The main button carries the advice and opens the page Fix; it changes nothing by itself.
  fxDo(entry, f) {
    if (entry.bundle) return `<div class="fxdo"><button type="button" class="btn primary" data-fix-many-keys="${this.esc(JSON.stringify(entry.bundle.map(x => x.key)))}">${this.t("fxCheckAll")}</button><p>${this.t("fxCheckAllHint")}</p></div>`;
    if (f.ignored) return "";
    // "Later" and "Fine as is" have buttons of their own below: as advice they are said in the line, not on the main button.
    const key = this.esc(f.key), what = this.adviceWhat(f), own = ["snooze", "keep", "ignore"].some(k => what === this.t(`decideKind_${k}`));
    return `<div class="fxdo"><button type="button" class="btn primary" data-fix-open="${key}">${this.esc(own || !what ? this.t("fxDecide") : what)}</button><p>${own ? `${this.esc(this.rowAdvice(f))}. ` : ""}${this.t("fxDoHint")}</p><div><button type="button" class="btn" data-quick-later="${key}" title="${this.esc(this.t("fxLaterHint"))}">${this.t("decideKind_snooze")}</button><button type="button" class="btn" data-decide-open="${key}" data-decide-preset="keep">${this.t("decideKind_keep")}</button></div></div>`;
  }

  bindFindingsPage(root) {
    if (!this.fxOn()) return;
    const rows = [...root.querySelectorAll(".fxgo")];
    root.querySelectorAll("[data-fx-row]").forEach(el => el.onclick = ev => { if (ev.target.closest("input, a, summary, .menupop, [data-obj-link], [data-jump], .fxlead")) return; this.fxOpen(el.dataset.fxRow); });
    rows.forEach((el, i) => el.addEventListener("keydown", ev => {
      const next = ev.key === "ArrowDown" ? rows[i + 1] : ev.key === "ArrowUp" ? rows[i - 1] : null;
      if (next) { ev.preventDefault(); next.focus(); }
    }));
    root.querySelectorAll("[data-fx-go]").forEach(el => el.onclick = () => this.fxStep(Number(el.dataset.fxGo)));
    root.querySelectorAll("[data-fx-close]").forEach(el => el.onclick = () => this.fxClose());
    root.querySelectorAll("[data-fx-hint]").forEach(el => el.onclick = () => {
      const id = el.dataset.fxHint, open = !this.foldOpen(id, false);
      this.folds = { ...this.folds, [id]: open };
      this.render();
      // Its card opens above the list, on a phone out of sight.
      if (open) this.shadowRoot?.querySelector?.(`.fxpage [data-fold="${id}"]`)?.scrollIntoView?.({ block: "nearest" });
    });
    root.querySelector("[data-fx-pick]")?.addEventListener("click", () => { this.fxPick = !this.fxPick; if (!this.fxPick) this.findSel.clear(); this.render(); });
    root.querySelector("[data-fx-fold]")?.addEventListener("toggle", ev => { (this.folds ||= {}).fx_follows = ev.target.open; });
  }
}

Object.assign(TEXT.de, {
  pagesSect: "Seiten", pagesHint: "„Neu“ zeigt zuerst, was zu tun ist, und daneben die Einzelheiten. „Klassisch“ bringt die bisherigen Seiten mit Kacheln und Tabellen zurück.", pagesFor: "Gilt für:", fxSet_new: "Neu", fxSet_classic: "Klassisch",
  fxOpen: "{n} offene Punkte", fxOpen1: "1 offener Punkt", fxAllFine: "Alles in Ordnung", fxNewSince: "{n} neu oder schlechter seit {date}", fxPoints: "{n} Punkte, das Wichtigste zuerst", fxPoints1: "1 Punkt", fxNoPoints: "Keine offenen Punkte", fxTodo: "Zu tun", fxNothing: "Nichts zu tun", fxNothingQuiet: "{n} Ausfälle sind noch frisch. Housekeeper wartet noch ab.", fxNothingQuiet1: "1 Ausfall ist noch frisch. Housekeeper wartet noch ab.",
  fxLv_now: "Etwas, das du brauchst, funktioniert nicht", fxLv_soon: "Kaputt, aber im Alltag merkst du wenig", fxLv_whenever: "Stört gerade nicht",
  fxPick: "Auswählen", fxNamesMore: "{names} und {n} weitere", fxBundle: "{n} × {kind}", fxCheckAll: "Gesammelt prüfen", fxCheckAllHint: "Du siehst alle zusammen und entscheidest einmal für alle oder einzeln.", fxDecide: "Behandeln",
  fxFollows: "{n} Folgen", fxFollows1: "1 Folge", fxSafety: "Sicherheit", fxNotHere: "Nicht in der Liste:", fxPos: "{n} von {m}", fxPrev: "Vorheriger Befund", fxNext: "Nächster Befund", fxFound: "erkannt {age}", fxMeans: "Was heißt das für dich?",
  fxDoHint: "Öffnet die Seite „Beheben“. Geändert wird erst, was du dort bestätigst.", fxLaterHint: "30 Tage zurückstellen", fxFallsOut: "Hängt daran ({n})", fxMoreN: "und {n} weitere", fxAll: "Alle Einzelheiten",
});
Object.assign(TEXT.en, {
  pagesSect: "Pages", pagesHint: "“New” shows first what to do, with the details beside it. “Classic” brings back the previous pages with tiles and tables.", pagesFor: "Applies to:", fxSet_new: "New", fxSet_classic: "Classic",
  fxOpen: "{n} open points", fxOpen1: "1 open point", fxAllFine: "Everything is fine", fxNewSince: "{n} new or worse since {date}", fxPoints: "{n} points, the most important first", fxPoints1: "1 point", fxNoPoints: "No open points", fxTodo: "To do", fxNothing: "Nothing to do", fxNothingQuiet: "{n} outages are still recent. Housekeeper is waiting for now.", fxNothingQuiet1: "1 outage is still recent. Housekeeper is waiting for now.",
  fxLv_now: "Something you need does not work", fxLv_soon: "Broken, but you hardly notice it day to day", fxLv_whenever: "Not in the way right now",
  fxPick: "Select", fxNamesMore: "{names} and {n} more", fxBundle: "{n} × {kind}", fxCheckAll: "Check together", fxCheckAllHint: "You see all of them together and decide once for all or one by one.", fxDecide: "Handle",
  fxFollows: "{n} follow-ups", fxFollows1: "1 follow-up", fxSafety: "Safety", fxNotHere: "Not in the list:", fxPos: "{n} of {m}", fxPrev: "Previous finding", fxNext: "Next finding", fxFound: "found {age}", fxMeans: "What does that mean for you?",
  fxDoHint: "Opens the page “Fix”. Nothing changes until you confirm it there.", fxLaterHint: "Put off for 30 days", fxFallsOut: "Depends on it ({n})", fxMoreN: "and {n} more", fxAll: "All details",
});
