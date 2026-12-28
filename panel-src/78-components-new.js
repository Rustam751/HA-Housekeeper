// ComponentsNewMixin: apps and integrations. The page begins with what is to do, out of all four kinds and each thing once; a tile
// opens the list of its kind and closes it again. Numbers and exports are those of 78-components.js, the frame is the one of 33-worklist.js.
const COMP_STEPS = ["bad", "look", "update", "open", "ok", "end", "off"], COMP_TODO = ["bad", "look", "update"], COMP_TONE = { bad: "red", look: "warn", update: "warn", open: "mute", ok: "mute", end: "mute", off: "mute" };
const COMP_BARS = 6, COMP_ENTRIES = 8, COMP_SEG = { ok: "ok", bad: "red", look: "warn", update: "warn" };

class ComponentsNewMixin {
  componentsViewNew({ apps, core, custom, repos, hacsSt, open, tabs }) {
    const points = { apps: this.compPoints("apps", { apps, repos }), core: this.compPoints("core", { ints: core, repos }), custom: this.compPoints("custom", { ints: custom, repos }), hacs: this.compPoints("hacs", { repos }) };
    // Without an answer of HACS nobody knows whether all of it is up to date.
    const missing = Boolean(hacsSt && (!hacsSt.data || hacsSt.error)), todo = this.compTodo(points), sub = this.compSub(todo, points, missing);
    const st = this.sysState(open === "hacs" ? "hacs" : "storage"), back = open === "todo" ? "" : `<div><button type="button" class="cpback" data-view-tab="components|todo"><ha-icon icon="mdi:arrow-left"></ha-icon>${this.t("cpnBack", { n: this.formatNumber(todo.length) })}</button></div>`;
    const page = { id: "components", tab: open, tabs: [], top: `${this.compTilesNew(tabs, points, open)}${back}`, sub, at: st.at, loading: st.loading, refresh: `data-sys-refresh="${open === "hacs" ? "hacs" : "storage"}"`, items: [] };
    if (open === "todo") return this.compStart(page, { todo, points, hacsSt, missing });
    if (open === "hacs" && !hacsSt.data) return this.worklist({ ...page, state: hacsSt.error ? this.notice("err", hacsSt.error) : this.skeleton("hacsLoading") });
    const items = points[open], use = open === "core" ? null : this.usageParts(items, x => x.use), cols = this.wlCols(this.compColumns(open, items));
    for (const x of items) x.viz = () => cols.viz(x);
    const flows = open === "core" || open === "custom" ? this.compFlowsCard() : "", wide = this.fxMode() === "wide";
    const exported = open === "apps" ? this.compAppExport(this.usageParts(apps, a => this.usageOfApp(a)), a => items.find(x => x.source === a)?.load || null)
      : open === "hacs" ? this.compHacsExport(this.usageParts(repos, r => this.usageOfRepo(r))) : this.compIntExport(open === "custom" ? this.usageParts(custom, g => this.usageOfDomain(g.domain, g.entries)) : null);
    const steps = COMP_STEPS.filter(step => items.some(x => x.step === step)), kinds = [...new Set(items.map(x => x.kind).filter(Boolean))];
    const by = (key, label, dir = "desc") => (items.some(x => x[key] !== null && x[key] !== undefined && x[key] !== "") ? [{ key, label, dir, get: x => x[key] ?? null }] : []);
    return this.worklist({
      ...page, items, axis: cols.axis, title: this.t(`cpnTitle_${open}`), hint: this.t(`cpnHint_${open}`), groupLabel: "sysColState", groupTone: Object.fromEntries(COMP_STEPS.map(step => [this.compGroup(step, open), COMP_TONE[step]])),
      empty: this.t(open === "apps" ? "compNoApps" : open === "hacs" ? "hacsNone" : "compNoIntegrations"),
      note: st.error ? this.notice("err", st.error) : "", side: `${this.compCards(open, items, repos)}${wide ? flows : ""}`, below: wide ? "" : flows,
      sorts: [...by("ents", "entities"), ...by("devices", "compColDevices"), ...by("version", "compColVersion", "asc"), ...(use ? [use.sort] : []), ...by("avail", "compColAvail", "asc"), ...by("cpu", "sysColCpu"), ...by("ram", "sysColRam"), ...by("bytes", open === "apps" ? "sysColData" : "sysColSize")],
      filters: [
        { name: open === "hacs" ? "step" : "state", label: "sysColState", all: this.t("ovFilterState"), options: steps.map(step => [step, this.compGroup(step, open)]) },
        ...(open === "hacs" ? [{ name: "state", label: "hacsColState", all: this.t("allStatus"), options: [["removed", this.t("hacsStateRemoved")], ["update", this.t("hacsStateUpdate")], ["archived", this.t("hacsStateArchived")], ["archused", this.t("hacsStateArchUsed")]] },
          { name: "kind", label: "hacsColKind", all: this.t("allKinds"), options: kinds.map(k => [k, this.hacsKind({ category: k })]) }] : []),
        ...(items.some(x => x.hacs) ? [{ name: "hacs", label: "compFilterHacs", all: this.t("compFilterHacs"), options: [["update", this.t("compFilterUpdate")], ["hacs", this.t("compFilterViaHacs")]] }] : []),
        ...(use ? [use.filter] : []),
      ],
      filterFns: { ...(use ? { usage: use.fn } : {}), step: (x, v) => x.step === v, kind: (x, v) => x.kind === v, hacs: (x, v) => (v === "update" ? Boolean(x.hacs?.pending_update) : Boolean(x.hacs)),
        state: (x, v) => (open !== "hacs" ? x.step === v : v === "removed" ? Boolean(x.source.removed) : v === "update" ? Boolean(x.source.pending_update) : v === "archused" ? this.archUsed(x.source) : Boolean(x.source.archived)) },
      exporter: { name: exported.exportName, header: exported.header, rows: shown => shown.map(x => exported.rows(x.source)) },
    });
  }

  compGroup(step, tab) { return this.t(step === "ok" && tab === "hacs" ? "hacsStateCurrent" : `cpn_${step}`); }

  // What is to do out of all four kinds, the most important first. An integration from HACS stands among the custom ones already.
  compTodo(points) {
    const own = new Set(points.custom.map(x => x.source.domain)), list = [];
    for (const from of ["core", "custom", "apps", "hacs"]) for (const x of points[from]) {
      if (!COMP_TODO.includes(x.step) || (from === "hacs" && x.kind === "integration" && own.has(x.source.domain))) continue;
      const kind = from === "hacs" ? this.hacsKind(x.source) : this.t({ apps: "app", core: "originKindCore", custom: "originKindCustom" }[from]);
      list.push({ ...x, from, line: this.esc(x.short), mark: ` <span class="pill mute">${this.esc(kind)}</span>` });
    }
    return list.sort((a, b) => COMP_TODO.indexOf(a.step) - COMP_TODO.indexOf(b.step));
  }

  compSay(counts) { return COMP_TODO.filter(step => counts[step]).map(step => [step, this.tCount({ bad: "cpnSayBad", look: "cpnSayLook", update: "cpnSubUpdates" }[step], counts[step])]); }
  compTally(list) { const by = {}; for (const x of list) by[x.step] = (by[x.step] || 0) + 1; return by; }

  // The line of the head: it promises only what is known.
  compSub(todo, points, missing) {
    const all = [...points.apps, ...points.core, ...points.custom, ...points.hacs], open = this.compTally(all).open;
    if (todo.length) return this.compSay(this.compTally(todo)).map(([, text]) => text).join(" · ");
    if (open) return this.tCount("cpnSayOpen", open);
    return !all.length ? "" : missing ? (points.core.length + points.custom.length ? this.t("cpnSubFine") : "") : this.t("cpnAllFine");
  }

  // The four kinds with the numbers of the classic tiles: how many, how they stand, and what of it wants something.
  compTilesNew(tabs, points, open) {
    const tile = tab => {
      const list = points[tab.id], by = this.compTally(list), known = tab.count !== null, off = by.off ? this.tCount("cpnSayOff", by.off) : "", state = tab.id === "hacs" ? this.sysState("hacs") : null;
      // What does not run and has an update counts for both, as before; in the list it stands once.
      const say = this.compSay({ ...by, update: list.filter(x => x.pending).length }).map(([step, text]) => (step === "bad" ? `<em>${text}</em>` : text));
      const runs = tab.id === "apps" && by.off ? this.t("cpnRunning", { n: this.formatNumber(list.filter(x => x.source.state === "started").length) }) : "";
      const text = !known ? this.t(state?.error ? "cpnHacsFails" : "sysReading") : !list.length ? "" : say.length ? say.join(" · ") : by.open ? this.tCount("cpnSayOpen", by.open) : (off && runs ? `${runs} · ${off}` : off) || (by.end ? this.tCount("cpnSayEnd", by.end) : this.t(tab.id === "hacs" ? "cpnAllNew" : "cpnAllRuns"));
      return { id: tab.id, icon: tab.icon, label: tab.label, title: tab.hint, text, n: tab.count || 0, known, icontone: by.bad ? "red" : "mute", seg: COMP_STEPS.filter(step => by[step]).map(step => [COMP_SEG[step] || "mute", by[step]]) };
    };
    return this.wlTiles("components", tabs.map(tile), open);
  }

  // The start: what is to do, and below it how much there is besides.
  compStart(page, { todo, points, hacsSt, missing }) {
    const st = this.sysState("storage"), wide = this.fxMode() === "wide", flows = this.compFlowsCard(), froms = ["core", "custom", "apps", "hacs"].filter(from => todo.some(x => x.from === from)), label = { core: "compTabCore", custom: "compTabCustom", apps: "compTabApps", hacs: "compTabHacs" };
    const some = points.apps.length + points.core.length + points.custom.length + points.hacs.length, fine = page.sub === this.t("cpnAllFine");
    const hacs = !missing ? "" : hacsSt.error ? this.notice("err", `${this.t("cpnHacsFails")}: ${hacsSt.error}`) : this.notice("info", this.t("cpnHacsWaits"));
    return this.worklist({
      ...page, items: todo, loading: st.loading || Boolean(hacsSt?.loading), refresh: `data-sys-refresh="storage${hacsSt ? " hacs" : ""}"`, title: this.t("cpnTodo"), hint: this.t("cpnTodoHint"), groupLabel: "sysColState", groupTone: Object.fromEntries(COMP_TODO.map(step => [this.compGroup(step), COMP_TONE[step]])),
      empty: this.t(fine ? "cpnAllFine" : some ? "cpnNoTodo" : "compNoIntegrations"), note: `${hacs}${st.error ? this.notice("err", st.error) : ""}`, foot: this.compRest(points, todo.length),
      filters: [{ name: "from", label: "hacsColKind", all: this.t("allKinds"), options: froms.map(from => [from, this.t(label[from])]) }], filterFns: { from: (x, v) => x.from === v },
      side: `${wide ? flows : ""}${this.compSpaceCard(points)}`, below: wide ? "" : flows,
    });
  }

  // What runs without a word, and apart from it what is switched off or does not say: nobody shall take that for running.
  compRest(points, more) {
    const lists = [["apps", "compTabApps"], ["core", "compTabCore"], ["custom", "compTabCustom"]], n = v => this.formatNumber(v), count = step => lists.map(([id, label]) => [label, points[id].filter(x => x.step === step).length]).filter(([, k]) => k), sum = list => list.reduce((t, [, k]) => t + k, 0);
    const ok = count("ok"), off = sum(count("off")), open = sum(count("open"));
    if (!ok.length && !off && !open) return "";
    const lines = [ok.length ? `${ok.map(([label, k]) => `${this.t(label)}: ${n(k)}`).join(" · ")}. ${this.t("cpnRestHint")}` : "", [off ? this.t("cpnRestOff", { n: n(off) }) : "", open ? this.t("cpnRestOpen", { n: n(open) }) : ""].filter(Boolean).join(" ")].filter(Boolean);
    return `<div class="cpfine"><ha-icon icon="${ok.length ? "mdi:check-circle-outline" : "mdi:information-outline"}" class="${ok.length ? "" : "mute"}"></ha-icon><div>${ok.length ? `<strong>${this.tCount(more ? "cpnRest" : "cpnRestAll", sum(ok))}</strong>` : ""}${lines.map(line => `<p>${line}</p>`).join("")}</div></div>`;
  }

  // The columns of a list: [[title, item => HTML]]; one that nobody can fill is left out.
  compColumns(tab, items) {
    const text = v => (v || v === 0 ? this.esc(String(v)) : null), num = v => (v ? this.formatNumber(v) : null), known = key => items.some(x => x[key] !== null && x[key] !== undefined);
    const bar = key => { const max = Math.max(0, ...items.map(x => x[key] || 0)); return x => (x[key] === null || x[key] === undefined ? null : `${this.esc(this.formatBytes(x[key]))}${this.wlBar((100 * x[key]) / (max || 1))}`); };
    const version = [this.t("compColVersion"), x => text(x.version)], devices = [this.t("compColDevices"), x => num(x.devices)];
    if (tab === "apps") return [version, ...(known("ram") ? [[this.t("sysColRam"), bar("ram")]] : []), ...(known("bytes") ? [[this.t("sysColData"), bar("bytes")]] : [])];
    if (tab === "core") return [[this.t("compColEntries"), x => num(x.source.entries.length)], devices, ...(known("avail") ? [[this.t("compColAvail"), x => this.compShare(x.avail) || null]] : [])];
    if (tab === "custom") return [version, devices, ...(known("bytes") ? [[this.t("sysColSize"), bar("bytes")]] : [])];
    return [[this.t("hacsColKind"), x => this.esc(this.hacsKind(x.source))], [this.t("hacsColInstalled"), x => text(x.version)]];
  }
  compShare(v) { return v === null || v === undefined ? "" : `${this.formatNumber(Math.round(v * 10) / 10)} %`; }

  // The line of a row; what stands in the columns follows only where a narrow list has none.
  compLine(said, columns) {
    const text = list => list.filter(Boolean).join(" · "), more = text(columns), first = text(said);
    return `${this.esc(first)}${more ? `<span class="wlnarrow">${first ? " · " : ""}${this.esc(more)}</span>` : ""}`;
  }

  // The points of one tile: what does not run first, then by name.
  compPoints(tab, { apps, ints, repos }) {
    const load = new Map((this.sysState("storage").data?.apps || []).map(a => [a.slug, a]));
    const list = tab === "apps" ? apps.map(a => this.compAppPoint(a, load.get(a.object_id) || null)) : tab === "hacs" ? repos.map(r => this.compRepoPoint(r)) : ints.map(g => this.compIntPoint(g, repos.find(r => r.category === "integration" && r.domain === g.domain)));
    for (const x of list) { x.group = this.compGroup(x.step, tab); x.tone = COMP_TONE[x.step]; }
    return list.sort((a, b) => COMP_STEPS.indexOf(a.step) - COMP_STEPS.indexOf(b.step) || a.name.localeCompare(b.name, this.lang));
  }

  compFrom(versions) { return versions?.available_version && versions.installed_version && versions.available_version !== versions.installed_version ? `${versions.installed_version} → ${versions.available_version}` : ""; }

  // A button that only leads somewhere, with the line that says so.
  compGo(label, attr, hint = "cpnGoHint", primary = true) { return `<button type="button" class="btn${primary ? " primary" : ""}" ${attr}>${this.t(label)}</button>${hint ? `<p>${this.t(hint)}</p>` : ""}`; }
  compHacsPath(r) { return `data-ha-path="${this.esc(`/hacs/repository/${encodeURIComponent(r.id)}`)}"`; }

  compMenu(key, r) {
    const obj = this.findObject(key), path = obj ? this.haPath(obj) : null;
    return this.rowMenuHtml([
      obj ? ["mdi:information-outline", "hacsOpenDetails", `data-object="${this.esc(key)}"`] : null, path ? ["mdi:home-outline", "openInHA", `data-ha-path="${this.esc(path)}"`] : null,
      ...(r ? [["mdi:open-in-new", "hacsOpenInHacs", this.compHacsPath(r)], ["mdi:github", "intHacsGitHub", `href="${this.esc(`https://github.com/${r.full_name}`)}"`]] : []),
    ].filter(Boolean).concat(r && this.archMenu(r) ? [null, this.archMenu(r)] : []));
  }

  // Why something from HACS wants a look: removed there, no longer maintained but in use, never set up, or a card nobody shows.
  compLook(r, use) { return r?.removed && !r.removed.ignored ? "removed" : r && this.archOpen(r) ? "archived" : use?.key === "idle" ? "idle" : r?.category === "plugin" && use?.key === "none" ? "none" : ""; }

  // One word on what no longer counts, because you ignored it or know about it.
  compNoted(r) { return r?.removed?.ignored ? this.t("hacsStateRemovedIgnored") : r?.archived ? [this.t("hacsStateArchived"), r.known ? this.t("archKnown") : ""].filter(Boolean).join(", ") : ""; }

  compIntPoint(g, repo) {
    const key = `integration:${g.domain}`, use = g.custom ? this.usageOfDomain(g.domain, g.entries) : null, broken = g.entries.filter(e => e.status === "problem"), look = this.compLook(repo, use), hacs = g.hacs || repo || null;
    const off = g.entries.length > 0 && g.entries.every(e => e.status === "disabled" || e.status === "ignored"), step = broken.length ? "bad" : look ? "look" : hacs?.pending_update ? "update" : off ? "off" : "ok";
    const why = broken.length ? this.problemWhy(broken[0]) : null, since = broken.map(e => e.status_since).filter(Boolean).sort()[0], days = since ? this.daysSince(since) : null, n = v => this.formatNumber(v);
    const version = g.version ? `${this.t("compColVersion")} ${g.version}` : "", said = why ? [why.text, g.entries.length > 1 ? this.t("cpnOf", { n: n(broken.length), m: n(g.entries.length) }) : ""] : look ? [this.t(`cpnLook_${look}`)] : [off ? this.t(g.status) : "", g.domain === g.name ? "" : g.domain, this.compNoted(repo)];
    const columns = [g.custom ? version : g.entries.length > 1 ? this.t("compEntries", { n: n(g.entries.length) }) : "", g.devices ? this.tCount("cpnDevices", g.devices) : "", g.custom ? (g.bytes === null ? "" : this.formatBytes(g.bytes)) : g.avail === null ? "" : `${this.t("compColAvail")} ${this.compShare(g.avail)}`];
    return {
      id: key, object: key, source: g, step, use, hacs, name: g.name, icon: g.custom ? "mdi:puzzle-plus-outline" : "mdi:puzzle-outline", search: `${g.name} ${g.domain} ${g.entries.map(e => e.name || "").join(" ")}`,
      ents: g.entities, devices: g.devices, version: g.version || "", avail: g.avail, bytes: g.bytes, pending: Boolean(hacs?.pending_update), line: this.compLine(said, columns), short: (step === "update" ? [version] : said).filter(Boolean).join(" · "),
      ...(step === "bad" ? (days === null ? {} : !days ? { value: this.t("ovToday"), unit: "" } : { value: n(days), unit: this.t(days === 1 ? "cpnDay" : "cpnDays") }) : step === "update" ? { value: hacs.available_version || "", unit: this.t("cpnNew") } : { value: n(g.entities), unit: this.t(g.entities === 1 ? "entity" : "entities") }),
      menu: () => this.compMenu(key, repo), detail: () => this.compIntDetail(g, { key, repo, use, hacs, broken, why, look, off, step }),
    };
  }

  compIntDetail(g, { key, repo, use, hacs, broken, why, look, off, step }) {
    const esc = v => this.esc(v), name = g.name, path = this.haPath(this.findObject(key) || { object_type: "integration", domain: g.domain }), users = use?.sources || this.usageSources(g.domain);
    const ids = new Set(broken.map(e => e.object_id)), parts = broken.length ? this.data.objects.filter(o => (o.object_type === "entity" && ids.has(o.config_entry_id)) || (o.object_type === "device" && (o.config_entry_ids || []).some(id => ids.has(id)))).map(o => this.objectKey(o)) : [];
    const hurt = broken.length ? this.fcUsers(this.objectKey(broken[0]), parts.concat(broken.map(e => this.objectKey(e)))).map(u => this.findObject(u.source)?.name || u.source) : [];
    const what = why ? broken.map(e => esc(`${g.entries.length > 1 ? `${e.name || e.object_id}: ` : ""}${this.problemWhy(e).text}`)) : look ? esc(this.t(`cpnWhat_${look}`, { name, reason: repo?.removed?.reason || "–" })) : step === "update" ? esc(this.t("cpnWhatUpdate", { name })) : off ? this.t(g.entries.some(e => e.status === "ignored") ? "cpnWhatIdle" : "cpnWhatOff") : esc(this.tCount("cpnWhatRuns", g.entities));
    const means = why ? [why.app ? this.t("whyAppNote") : this.t(broken.some(e => e.device_count) ? "cpnMeansDevices" : "cpnMeansValues"), hurt.length ? esc(this.t("cpnHurt", { names: this.compNames(hurt) })) : ""] : look ? this.t(look === "idle" ? "usageX_idle" : look === "archived" ? "archRiskInt" : "hacsTodoHint1") : "";
    const action = why ? (why.app ? this.compGo("whyOpenApp", `data-object="${esc(this.objectKey(why.app))}"`, "") : broken[0].reauth && path ? this.compGo("cpnLogin", `data-ha-path="${esc(path)}"`) : this.compGo("whyOpenEntry", `data-object="${esc(this.objectKey(broken[0]))}"`, ""))
      : look === "idle" ? this.compGo("cpnSetUp", 'data-ha-path="/config/integrations/dashboard"') : repo && (look || step === "update") ? this.compGo(look ? "hacsOpenInHacs" : "cpnSeeUpdate", this.compHacsPath(repo)) : "";
    return {
      figure: "", what, means, action, extra: `${this.compEntriesPart(g, key)}${this.compSteps(repo)}${this.compUsers(users, use, key)}`,
      facts: [[this.t("compColOrigin"), [this.t(g.custom ? "originKindCustom" : "originKindCore"), g.hacs || repo ? "HACS" : ""].filter(Boolean).join(" · ")], [this.t("compColVersion"), esc(this.compFrom(hacs) || g.version || "")], [this.t("entities"), this.formatNumber(g.entities)], [this.t("compColDevices"), g.devices ? this.formatNumber(g.devices) : ""], [this.t("compColAvail"), this.compShare(g.avail)],
        [this.t("sysColSize"), g.bytes === null ? "" : esc(this.formatBytes(g.bytes))], [this.t("entryError"), esc([...new Set(broken.map(e => e.error).filter(Boolean))].join("; ")), true], [this.t("hacsColState"), esc(this.compNoted(repo))], ["Domain", `<span class="mono">${esc(g.domain)}</span>`]],
    };
  }

  compNames(names) { const list = [...new Set(names)]; return `${list.slice(0, 5).join(", ")}${list.length > 5 ? ` +${this.formatNumber(list.length - 5)}` : ""}`; }

  compEntriesPart(g, key) {
    if (!g.entries.length) return "";
    const list = [...g.entries].sort((a, b) => (COMP_RANK[b.status] ?? 1) - (COMP_RANK[a.status] ?? 1) || String(a.name).localeCompare(String(b.name), this.lang));
    const rows = list.slice(0, COMP_ENTRIES).map(e => this.wlLine(e.name || g.name, [this.tCount("cpnEntities", e.entity_count || 0), e.device_count ? this.tCount("cpnDevices", e.device_count) : ""].filter(Boolean).join(" · "), this.pill(e.status), `data-object="${this.esc(this.objectKey(e))}"`)).join("");
    const more = list.length - COMP_ENTRIES;
    return `<div class="fxq"><h3>${this.t("compColEntries")}</h3>${rows}${more > 0 ? `<p><button type="button" class="link" data-object="${this.esc(key)}">${this.t("fxMoreN", { n: this.formatNumber(more) })}</button></p>` : ""}</div>`;
  }

  // What to do about something HACS took out of its list.
  compSteps(r) {
    if (!r?.removed || r.removed.ignored) return "";
    return `<div class="fxq"><h3>${this.t("hacsWhatTitle")}</h3><ol class="factnote">${[1, 2, 3, 4].map(n => `<li>${this.t(`hacsStep${n}`)}</li>`).join("")}</ol><p><button type="button" class="link" data-ha-path="/config/repairs">${this.t("hacsOpenRepairs")}</button></p></div>`;
  }

  // Who uses it, or that nothing was found and what that means; where Housekeeper cannot tell it says nothing.
  compUsers(users, use, key, label = "ivnUsers") {
    if (users.length) return this.objectLines(label, users.map(o => [this.objectKey(o), this.t(o.object_type)]), key);
    return use && ["none", "nolink"].includes(use.key) ? `<div class="fxq"><h3>${this.t(`usage_${use.key}`)}</h3><p class="fxexact">${this.t(`usageX_${use.why}`)}</p></div>` : "";
  }

  compAppPoint(a, load) {
    const key = this.objectKey(a), running = a.state === "started", use = this.usageOfApp(a), said = running ? "cpnAppRuns" : { stopped: "cpnAppStopped", error: "cpnAppFailed", startup: "cpnAppStarting" }[a.state] || "cpnAppUnknown", step = a.state === "error" ? "bad" : a.update_available ? "update" : running ? "ok" : a.state === "stopped" ? "off" : "open", known = v => v !== null && v !== undefined;
    const cpu = known(load?.cpu_percent) ? this.sysAppCpu(load) : "", ram = known(load?.memory_usage) ? this.sysAppRam(load) : "", data = known(load?.size_bytes) ? this.formatBytes(load.size_bytes) : "", path = this.haPath(a);
    const versions = { installed_version: a.version, available_version: a.update_available ? a.version_latest : "" }, state = this.t(running ? "sysAppRunning" : a.state === "stopped" ? "sysAppStopped" : said), version = a.version ? `${this.t("compColVersion")} ${a.version}` : "";
    return {
      id: key, object: key, source: a, load, step, use, name: a.name || a.object_id, icon: "mdi:apps", search: `${a.name} ${a.object_id}`, version: a.version || "", cpu: load?.cpu_percent, ram: load?.memory_usage, bytes: load?.size_bytes,
      pending: Boolean(a.update_available), line: this.compLine([state], [version, ram ? `${this.formatBytes(load.memory_usage)} ${this.t("sysColRam")}` : "", data ? `${data} ${this.t("sysColData")}` : ""]), short: [state, step === "update" ? version : ""].filter(Boolean).join(" · "),
      ...(step === "update" ? { value: a.version_latest || "", unit: this.t("cpnNew") } : running && cpu ? { value: cpu, unit: this.t("sysColCpu") } : {}),
      menu: () => this.compMenu(key),
      detail: () => ({
        figure: "", what: [this.t(said), a.update_available ? this.esc(this.t("cpnWhatUpdate", { name: a.name || a.object_id })) : ""], means: running ? "" : this.t(use.sources.some(s => s.status === "problem") ? "cpnAppNeeded" : a.state === "error" ? "cpnAppFailedHint" : a.state === "stopped" ? "cpnAppOnDemand" : "cpnAppLater"),
        action: a.update_available && path ? this.compGo("cpnSeeUpdate", `data-ha-path="${this.esc(path)}"`) : "", extra: this.compUsers(use.sources, use, key, "cpnHangs"),
        facts: [[this.t("compColVersion"), this.esc(this.compFrom(versions) || a.version || "")], [this.t("sysColCpu"), cpu], [this.t("sysColRam"), ram], [this.t("sysColData"), data], ["Slug", `<span class="mono">${this.esc(a.object_id)}</span>`]],
      }),
    };
  }

  compRepoPoint(r) {
    const key = this.hacsPage(r), use = this.usageOfRepo(r), look = this.compLook(r, use), step = look ? "look" : r.pending_update ? "update" : r.removed || r.archived ? "end" : "ok", kind = this.hacsKind(r), name = r.name || r.full_name;
    const said = look ? this.t(`cpnLook_${look}`) : use?.key === "used" ? this.usageNote(use) : r.full_name, version = r.installed_version ? `${this.t("compColVersion")} ${r.installed_version}` : "";
    return {
      id: `repository:${r.id}`, object: key, source: r, step, use, kind: r.category, name, icon: { integration: "mdi:puzzle-plus-outline", theme: "mdi:palette-outline", plugin: "mdi:cards-outline" }[r.category] || "mdi:store-outline", search: `${name} ${r.full_name}`, version: r.installed_version || "",
      pending: Boolean(r.pending_update), line: this.compLine([said, look ? "" : this.compNoted(r)], [kind, version]), short: step === "update" ? version : said,
      ...(r.pending_update ? { value: r.available_version || "", unit: this.t("cpnNew") } : { value: "", unit: this.t(r.removed || r.archived ? "cpn_end" : "hacsStateCurrent") }),
      menu: () => this.compMenu(key, r),
      detail: () => ({
        figure: "", what: [look ? this.esc(this.t(`cpnWhat_${look}`, { name, reason: r.removed?.reason || "–" })) : r.pending_update ? "" : this.t(r.removed || r.archived ? "cpnRepoEnd" : "cpnRepoFine"), r.pending_update ? this.esc(this.t("cpnWhatUpdate", { name })) : ""],
        means: !look ? "" : this.t(look === "idle" ? "usageX_idle" : look === "none" ? "cpnCardNone" : look === "archived" ? (r.category === "plugin" ? "archRiskCard" : "archRiskInt") : "hacsTodoHint1"),
        action: this.compGo(r.pending_update && !look ? "cpnSeeUpdate" : "hacsOpenInHacs", this.compHacsPath(r), look || r.pending_update ? "cpnGoHint" : "", Boolean(look || r.pending_update)), extra: `${this.compSteps(r)}${this.compUsers(use?.sources || [], use, key)}`,
        facts: [[this.t("hacsColKind"), this.esc(kind)], [this.t("compColVersion"), this.esc(this.compFrom(r) || r.installed_version || "")], [this.t("hacsColState"), this.t(this.hacsState(r).key) + (r.known ? `, ${this.t("archKnown")}` : "")], [this.t("cpnSource"), `<span class="mono">${this.esc(r.full_name)}</span>`]],
      }),
    };
  }

  compTop(list, key, title, sub, text, foot = "") { const top = list.filter(x => x[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, COMP_BARS); return top.length > 1 ? this.wlCard(this.t(title), this.t(sub), top.map(x => this.wlBy(x.name, text(x[key]), (100 * x[key]) / top[0][key])).join("") + (foot ? `<p class="factnote">${foot}</p>` : "")) : ""; }
  compSpaceCard(points) {
    const list = [...points.apps, ...points.custom], sum = list.reduce((n, x) => n + (x.bytes || 0), 0);
    return this.compTop(list, "bytes", "cpnSpace", "cpnSpaceSub", v => this.formatBytes(v), sum ? this.t("cpnSpaceSum", { size: this.formatBytes(sum) }) : "");
  }

  compCards(tab, items, repos) {
    if (tab === "core") return this.compTop(items, "ents", "cpnMost", "cpnMostSub", v => this.formatNumber(v));
    if (tab !== "hacs") return "";
    const by = new Map(); for (const r of repos) by.set(r.category, (by.get(r.category) || 0) + 1);
    const list = [...by].sort((a, b) => b[1] - a[1]).slice(0, COMP_BARS);
    return list.length > 1 ? this.wlCard(this.t("cpnKinds"), this.t("cpnKindsSub"), list.map(([k, n]) => this.wlBy(this.hacsKind({ category: k }), this.formatNumber(n), (100 * n) / list[0][1], "", `kind|${k}`)).join("")) : "";
  }

  // What Home Assistant still waits for: information, no finding.
  compFlowsCard() {
    const flows = this.sysState("flows").data?.flows || [];
    if (!flows.length) return "";
    const rows = (this.compAllFlows ? flows : flows.slice(0, COMP_ENTRIES)).map(f => this.wlLine(f.name, f.kind === "reconfigure" ? this.t("flowReconfigure") : this.t("flowDiscovered", { source: f.source }), `<span class="pill mute">${this.t(f.kind === "reconfigure" ? "flowPillReconfigure" : "flowPillDiscovered")}</span>`, 'data-ha-path="/config/integrations"')).join("");
    return this.wlCard(this.t("flowsTitle"), this.plainText(this.t("flowsNote")), `${rows}${this.wlMoreButton("compAllFlows", flows.length, COMP_ENTRIES)}`);
  }
}

Object.assign(TEXT.de, {
  cpnSpaceSum: "Zusammen {size}", cpnRunning: "{n} laufen",
  cpnSubFine: "Keine Integration meldet ein Problem", cpnSubUpdates: "{n} Updates", cpnSubUpdates1: "1 Update",
  cpn_bad: "Läuft nicht", cpn_look: "Ansehen", cpn_update: "Update da", cpn_open: "Zustand unklar", cpn_ok: "Läuft", cpn_end: "Keine Updates mehr", cpn_off: "Ausgeschaltet",
  cpnTitle_apps: "Deine Apps", cpnHint_apps: "Mit CPU, Arbeitsspeicher und Daten", cpnTitle_core: "Core-Integrationen", cpnHint_core: "Von Home Assistant mitgeliefert", cpnTitle_custom: "Custom-Integrationen", cpnHint_custom: "Selbst installiert, mit eigener Version", cpnTitle_hacs: "Aus HACS installiert", cpnHint_hacs: "Integrationen, Karten und Themes",
  cpnOf: "{n} von {m} Einträgen", cpnDays: "Tage", cpnDay: "Tag", cpnNew: "neu", cpnDevices: "{n} Geräte", cpnDevices1: "1 Gerät", cpnEntities: "{n} Entitäten", cpnEntities1: "1 Entität", cpnSource: "Quelle", cpnHangs: "Hängt daran",
  cpnLook_removed: "Aus HACS entfernt, bekommt keine Updates mehr", cpnLook_archived: "Wird nicht mehr gepflegt, aber noch benutzt", cpnLook_idle: "Installiert, aber nicht eingerichtet", cpnLook_none: "Auf keinem Dashboard gefunden",
  cpnWhat_removed: "HACS hat {name} aus seiner Liste genommen. Grund: {reason}", cpnWhat_archived: "{name} ist archiviert. Es kommen keine Updates mehr, und du benutzt es noch.", cpnWhat_idle: "{name} ist installiert, läuft aber nicht.", cpnWhat_none: "Kein Dashboard nutzt {name}.",
  cpnWhatUpdate: "Für {name} gibt es eine neuere Version.", cpnWhatOff: "Alle Einträge sind ausgeschaltet.", cpnWhatIdle: "Kein Eintrag ist aktiv, sie sind ignoriert oder ausgeschaltet.", cpnWhatRuns: "Läuft und liefert {n} Entitäten.", cpnWhatRuns1: "Läuft und liefert 1 Entität.", cpnRepoFine: "Installiert und auf dem neuesten Stand.", cpnRepoEnd: "Installiert. Es kommen keine Updates mehr.",
  cpnMeansDevices: "Ihre Geräte reagieren bis dahin womöglich nicht.", cpnMeansValues: "Ihre Werte fehlen bis dahin womöglich.", cpnHurt: "Daran hängen: {names}.", cpnCardNone: "Housekeeper erkennt nicht jede Verwendung. Prüf es kurz, bevor du etwas entfernst.",
  hacsTodoHint1: "Es läuft weiter, bekommt aber keine Updates mehr.", cpnAppRuns: "Die App läuft.", cpnAppStopped: "Die App ist gestoppt.", cpnAppFailed: "Die App wurde mit einem Fehler beendet.", cpnAppFailedHint: "Das Protokoll der App in Home Assistant nennt meist den Grund.", cpnAppStarting: "Die App startet gerade.", cpnAppUnknown: "Home Assistant meldet nicht, ob die App läuft.", cpnAppLater: "Der Stand kann sich gleich ändern. Aktualisiere die Seite in ein paar Minuten.", cpnAppOnDemand: "Das ist in Ordnung, wenn du sie nur bei Bedarf startest.", cpnAppNeeded: "Eine Integration, die vermutlich an ihr hängt, läuft gerade nicht.",
  cpnLogin: "Neu anmelden", cpnSetUp: "Einrichten", cpnSeeUpdate: "Update ansehen", cpnGoHint: "Öffnet Home Assistant. Housekeeper ändert hier nichts.",
  cpnMost: "Liefert am meisten", cpnMostSub: "Entitäten je Integration", cpnSpace: "Am meisten Platz", cpnSpaceSub: "Apps und Custom-Integrationen zusammen", cpnKinds: "Nach Art", cpnKindsSub: "Ein Klick zeigt nur diese Art",
  cpnTodo: "Zu tun", cpnTodoHint: "Aus allen vier Arten, jedes nur einmal, das Wichtigste zuerst", cpnBack: "Zurück zu „Zu tun“ ({n})", cpnAllFine: "Alles läuft und ist aktuell", cpnNoTodo: "Hier ist gerade nichts zu tun.",
  cpnSayBad: "{n} laufen nicht", cpnSayBad1: "1 läuft nicht", cpnSayLook: "{n} zum Ansehen", cpnSayLook1: "1 zum Ansehen", cpnSayOpen: "{n} mit unklarem Zustand", cpnSayOpen1: "1 mit unklarem Zustand", cpnSayOff: "{n} ausgeschaltet", cpnSayOff1: "1 ausgeschaltet", cpnSayEnd: "{n} ohne weitere Updates", cpnSayEnd1: "1 ohne weitere Updates", cpnAllRuns: "Alles läuft", cpnAllNew: "Alles aktuell",
  cpnRest: "{n} weitere laufen ohne Auffälligkeit", cpnRest1: "1 weitere läuft ohne Auffälligkeit", cpnRestAll: "{n} laufen ohne Auffälligkeit", cpnRestAll1: "1 läuft ohne Auffälligkeit", cpnRestHint: "Die Kacheln oben zeigen sie alle.", cpnRestOff: "Ausgeschaltet: {n}.", cpnRestOpen: "Zustand unklar: {n}.",
  cpnHacsWaits: "HACS wird noch gelesen. Was von dort kommt, fehlt hier noch.", cpnHacsFails: "HACS lässt sich nicht lesen",
});
Object.assign(TEXT.en, {
  cpnSpaceSum: "{size} together", cpnRunning: "{n} running",
  cpnSubFine: "No integration reports a problem", cpnSubUpdates: "{n} updates", cpnSubUpdates1: "1 update",
  cpn_bad: "Does not run", cpn_look: "Have a look", cpn_update: "Update available", cpn_open: "State unclear", cpn_ok: "Runs", cpn_end: "No more updates", cpn_off: "Switched off",
  cpnTitle_apps: "Your apps", cpnHint_apps: "With CPU, memory and data", cpnTitle_core: "Core integrations", cpnHint_core: "Part of Home Assistant", cpnTitle_custom: "Custom integrations", cpnHint_custom: "Installed by you, with a version of their own", cpnTitle_hacs: "Installed from HACS", cpnHint_hacs: "Integrations, cards and themes",
  cpnOf: "{n} of {m} entries", cpnDays: "days", cpnDay: "day", cpnNew: "new", cpnDevices: "{n} devices", cpnDevices1: "1 device", cpnEntities: "{n} entities", cpnEntities1: "1 entity", cpnSource: "Source", cpnHangs: "Depends on it",
  cpnLook_removed: "Removed from HACS, gets no more updates", cpnLook_archived: "No longer maintained, but still in use", cpnLook_idle: "Installed, but not set up", cpnLook_none: "Found on no dashboard",
  cpnWhat_removed: "HACS took {name} out of its list. Reason: {reason}", cpnWhat_archived: "{name} is archived. There are no more updates, and you still use it.", cpnWhat_idle: "{name} is installed but does not run.", cpnWhat_none: "No dashboard uses {name}.",
  cpnWhatUpdate: "There is a newer version of {name}.", cpnWhatOff: "All entries are switched off.", cpnWhatIdle: "No entry is active, they are ignored or switched off.", cpnWhatRuns: "Runs and provides {n} entities.", cpnWhatRuns1: "Runs and provides 1 entity.", cpnRepoFine: "Installed and up to date.", cpnRepoEnd: "Installed. There are no more updates.",
  cpnMeansDevices: "Its devices may not respond until then.", cpnMeansValues: "Its values may be missing until then.", cpnHurt: "These depend on it: {names}.", cpnCardNone: "Housekeeper does not recognise every use. Have a quick look before you remove anything.",
  hacsTodoHint1: "It keeps running but gets no more updates.", cpnAppRuns: "The app is running.", cpnAppStopped: "The app is stopped.", cpnAppFailed: "The app ended with an error.", cpnAppFailedHint: "The log of the app in Home Assistant usually names the reason.", cpnAppStarting: "The app is starting.", cpnAppUnknown: "Home Assistant does not report whether the app runs.", cpnAppLater: "This may change soon. Refresh the page in a few minutes.", cpnAppOnDemand: "That is fine if you only start it when you need it.", cpnAppNeeded: "An integration that probably depends on it does not run at the moment.",
  cpnLogin: "Sign in again", cpnSetUp: "Set up", cpnSeeUpdate: "Look at the update", cpnGoHint: "Opens Home Assistant. Housekeeper changes nothing here.",
  cpnMost: "Provides the most", cpnMostSub: "Entities per integration", cpnSpace: "Takes the most space", cpnSpaceSub: "Apps and custom integrations together", cpnKinds: "By kind", cpnKindsSub: "A click shows only this kind",
  cpnTodo: "To do", cpnTodoHint: "From all four kinds, each only once, the most important first", cpnBack: "Back to “To do” ({n})", cpnAllFine: "Everything runs and is up to date", cpnNoTodo: "There is nothing to do here right now.",
  cpnSayBad: "{n} do not run", cpnSayBad1: "1 does not run", cpnSayLook: "{n} to look at", cpnSayLook1: "1 to look at", cpnSayOpen: "{n} in an unclear state", cpnSayOpen1: "1 in an unclear state", cpnSayOff: "{n} switched off", cpnSayOff1: "1 switched off", cpnSayEnd: "{n} without further updates", cpnSayEnd1: "1 without further updates", cpnAllRuns: "Everything runs", cpnAllNew: "All up to date",
  cpnRest: "{n} more run without anything to note", cpnRest1: "1 more runs without anything to note", cpnRestAll: "{n} run without anything to note", cpnRestAll1: "1 runs without anything to note", cpnRestHint: "The tiles above show them all.", cpnRestOff: "Switched off: {n}.", cpnRestOpen: "State unclear: {n}.",
  cpnHacsWaits: "HACS is still being read. What comes from there is missing here for now.", cpnHacsFails: "HACS cannot be read",
});
