// DataflowNewMixin: access and data flow in the shared frame (33-worklist.js): what is new or may do more comes first, then the
// ways in from outside. The former page with its tables is in 73-system.js, where the texts of levels and reasons come from too.
const ACC_ORDER = { high: 0, medium: 1, low: 2 };

class DataflowNewMixin {
  dataflowViewNew() {
    const st = this.sysEnsure("dataflow"), r = st.data, page = { id: "dataflow", at: st.at, loading: st.loading, refresh: 'data-sys-refresh="dataflow"' };
    this.accOldTabs();
    const names = { sys: "accTabSys", apps: "accAppsTitle", inbound: "accInTitle" };
    const icons = { sys: "mdi:puzzle-outline", apps: "mdi:apps", inbound: "mdi:web" }, tiles = (lists, why) => Object.entries(lists).map(([id, items]) => this.wlPointTile({ id, icon: icons[id], label: this.t(names[id]) }, items, { why }));
    if (st.error || !r) { const none = { sys: null, apps: null, inbound: null }; return this.worklist({ ...page, tiles: tiles(none, st.error ? "wlTileFails" : "sysReading"), tab: this.viewTabOf("dataflow", Object.keys(none).map(id => ({ id })), "sys"), items: [], state: st.error ? this.notice("err", st.error) : this.skeleton("accLoading") }); }
    const lists = { sys: this.accEntryPoints(r), ...(r.apps_available ? { apps: this.accAppPoints(r) } : {}), inbound: this.accWayPoints(r) }, tabs = tiles(lists);
    const tab = this.viewTabOf("dataflow", tabs, "sys"), items = lists[tab], inbound = tab === "inbound";
    this._wlId = `wl_dataflow_${tab}`; // the bars show the filter of this list, which is drawn after them
    return this.worklist({
      ...page, tiles: tabs, tab, items, sub: this.t("accSub", { n: this.formatNumber(lists.sys.length), out: this.formatNumber(lists.sys.filter(item => item.out).length) }),
      title: this.t(inbound ? "accWaysTitle" : "accChanged"), hint: this.t(inbound ? "accWaysHint" : tab === "apps" ? "accAppsHint" : "accEntriesHint"), empty: this.t(inbound ? "accInNone" : tab === "apps" ? "accNoneApps" : "wlNothing"),
      levels: inbound ? { now: this.t("accLvUnsafe"), soon: this.t("accLvOpen"), good: this.t("accLvSetUp") } : { now: this.t("accLvNow"), soon: this.t(tab === "apps" ? "accLvSoonApp" : "accLvSoon"), good: this.t("accLvGood") },
      ...this[{ sys: "accSysOptions", apps: "accAppOptions", inbound: "accWayOptions" }[tab]](items, r),
    });
  }

  // The former tabs "cloud" and "webhooks" still stand in links: they open what they showed.
  accOldTabs() {
    const want = this.viewTab?.dataflow;
    if (want !== "cloud" && want !== "hooks") return;
    this.viewTab = { ...this.viewTab, dataflow: want === "hooks" ? "inbound" : "sys" };
    if (want === "cloud") Object.assign(this.lvState("wl_dataflow_sys", "rank", "asc"), { q: "", f: { flow: ["out"] } });
  }

  accSorted(items) { return items.map((item, i) => [item, i]).sort(([a, i], [b, j]) => WL_LEVELS.indexOf(a.level) - WL_LEVELS.indexOf(b.level) || a.order - b.order || i - j).map(([item]) => item); }
  accLevel(x, off = false) { return x.known ? "good" : x.change ? (x.risk === "high" ? "now" : "soon") : off ? "soon" : "good"; }
  accNews(x) { return x.change ? this.t(x.change === "new" ? "accNewPill" : "accRaisedPill") : ""; }
  accMeantRow(id, known, kind) { return [known ? "mdi:undo-variant" : "mdi:check-circle-outline", known ? "accUnknown" : "expoIsMeant", `data-acc-known="${this.esc(id)}|${known ? 0 : 1}|${kind}"`]; }
  accMeantButton(id, kind) { return `<div class="fxdo"><button type="button" class="btn primary" data-acc-known="${this.esc(id)}|1|${kind}">${this.t("expoIsMeant")}</button><p>${this.t("accMeantHint")}</p></div>`; }
  accOpenButton(path, hint) { return `<div class="fxdo"><button type="button" class="btn primary" ${path}>${this.t("openInHA")}</button><p>${this.t(hint)}</p></div>`; }
  accKnownText(x) { return x.known ? this.t("accKnownSince", { date: this.formatDay(x.known.at) }) + (x.known.reason ? ` · ${x.known.reason}` : "") : ""; }

  // What an integration reaches, as the filter and the bars count it: the kinds of access, and location and camera by their entities.
  accKinds(e) { return [...new Set([...e.access.map(a => a.kind), ...(e.gps ? ["location"] : []), ...(e.camera ? ["camera"] : [])])]; }

  accEntryPoints(r) {
    return this.accSorted((r.entries || []).map(e => {
      const labels = this.accAccessLabels(e), risk = this.t(`accRisk_${e.risk}`), off = Boolean(e.disabled && labels.length), level = this.accLevel(e, off), key = `config_entry:${e.entry_id}`;
      const path = `data-ha-path="${this.esc(`/config/integrations/integration/${encodeURIComponent(e.domain)}`)}"`;
      return {
        id: e.entry_id, level, order: ACC_ORDER[e.risk], icon: this.accIcon(e), name: e.title || e.domain, e, out: Boolean(e.external), kinds: this.accKinds(e), object: this.findObject(key) ? key : "",
        line: this.esc(labels.join(", ") || this.t(e.external ? "accLineOut" : "accLineNone")), value: risk, unit: this.accNews(e) || (e.disabled ? this.t("accDisabled") : e.known ? this.t("expoMeant") : ""),
        search: [e.title, e.domain, ...labels, ...e.flows.map(f => this.t(`accFlow_${f}`))].join(" "),
        menu: () => this.rowMenuHtml([this.accMeantRow(e.entry_id, e.known, "entry"), ["mdi:open-in-new", "openInHA", path]]),
        detail: () => ({
          figure: `${this.t("accColRisk")}: ${risk}`,
          what: [this.esc(labels.length ? this.t("accHas", { list: labels.join(", ") }) : this.t("accHasNone")), this.t(e.external ? "accGoesOut" : "accStaysIn")],
          means: [e.known ? "" : e.change ? this.t(e.change === "new" ? "accNewMeans" : "accRaisedMeans") : off ? this.t("accOffMeans") : e.risk === "high" ? this.t("accHighMeans") : "", e.access.some(a => a.kind === "custom_code") ? this.t("accFindA_custom") : ""],
          actionHtml: e.known ? "" : e.change ? this.accMeantButton(e.entry_id, "entry") : off ? this.accOpenButton(path, "accOffHint") : "",
          facts: [[this.t("accColRisk"), this.esc(this.accEntryWhy(e) || risk), level === "now"], [this.t("accColState"), this.esc(this.accKnownText(e))], [this.t("accSince"), e.change ? this.esc(this.formatDay(e.change_at)) : ""], [this.t("accColFlow"), this.esc(e.flows.map(f => this.t(`accFlow_${f}`)).join(", "))], [this.t("accColTarget"), e.external ? this.esc(this.accTarget(e).join(", ")) : ""], [this.t("accColIot"), e.iot_class ? this.esc(this.accIot(e)) : ""], ["Domain", this.esc(e.domain)]],
        }),
      };
    }));
  }

  accTarget(e) {
    const named = e.access.filter(a => a.kind === "cloud_api" || a.kind === "cloud").map(a => `${this.t(`accKind_${a.kind}`)}${a.detail ? ` (${a.detail})` : ""}`);
    return named.length ? named : [this.t("accExternal")];
  }
  accIot(e) { return TEXT.en[`accIot_${e.iot_class}`] ? this.t(`accIot_${e.iot_class}`) : e.iot_class || ""; }

  accSysOptions(items) {
    const count = new Map(), n = v => this.formatNumber(v), all = Math.max(1, items.length), out = items.filter(item => item.out).length;
    for (const item of items) for (const kind of item.kinds) count.set(kind, (count.get(kind) || 0) + 1);
    const kinds = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), most = kinds[0]?.[1] || 1, risks = ["high", "medium", "low"].map(v => [v, this.t(`accRisk_${v}`)]);
    const bars = kinds.map(([kind, c]) => this.wlBy(this.t(`accKind_${kind}`), n(c), (100 * c) / most, "", `access|${kind}`)).join("");
    return {
      side: `${bars ? this.wlCard(this.t("accCardAccess"), this.t("accCardAccessSub"), bars) : ""}${items.length ? this.wlCard(this.t("accCardFlow"), this.t("accTapFilter"), this.wlBy(this.t("accFlowOut"), n(out), (100 * out) / all, "", "flow|out") + this.wlBy(this.t("accFlowHome"), n(items.length - out), (100 * (items.length - out)) / all, "", "flow|home")) : ""}`,
      filters: [
        { name: "access", label: "accColAccess", all: this.t("accAllAccess"), options: kinds.map(([kind]) => [kind, this.t(`accKind_${kind}`)]) },
        { name: "flow", label: "accColFlow", all: this.t("accFlowAll"), options: [["out", this.t("accFlowOut")], ["home", this.t("accFlowHome")]] },
        { name: "risk", label: "accColRisk", all: this.t("accAllRisks"), options: risks },
        { name: "state", label: "accColState", all: this.t("accAllStates"), options: [["new", this.t("accStNew")], ["disabled", this.t("accDisabled")], ["known", this.t("accStKnown")], ["custom", this.t("accKind_custom_code")]] },
      ],
      filterFns: { access: (item, v) => item.kinds.includes(v), flow: (item, v) => item.out === (v === "out"), risk: (item, v) => item.e.risk === v, state: (item, v) => this.accStateFn(item.e, v) },
      sorts: [{ key: "risk", label: "accColRisk", dir: "asc", get: item => item.order }],
      exporter: {
        name: "access", header: [this.t("accColIntegration"), "Domain", this.t("accColAccess"), this.t("accColTarget"), this.t("accColIot"), this.t("accColFlow"), this.t("accColRisk"), this.t("accColState")],
        rows: list => list.map(({ e }) => [e.title, e.domain, this.accAccessLabels(e).join("; "), e.external ? this.accTarget(e).join("; ") : "", this.accIot(e), e.flows.map(f => this.t(`accFlow_${f}`)).join("; "), this.t(`accRisk_${e.risk}`), [this.accNews(e), e.known ? this.t("accStKnown") : "", e.disabled ? this.t("accDisabled") : ""].filter(Boolean).join("; ")]),
      },
      foot: this.howCounted("accFootnote"),
      below: this.sysState("dataflow").data.apps_available ? "" : `<p class="factnote">${this.t("accAppsNoSupervisor")}</p>`,
    };
  }

  // The apps. One the Supervisor did not answer for is "not checked": no level, and nothing to decide.
  accAppPoints(r) {
    return this.accSorted((r.apps || []).map(a => {
      const rights = a.access.map(x => this.accAppRight(x)), risk = a.risk ? this.t(`accRisk_${a.risk}`) : this.t("accAppUncheckedShort"), level = this.accLevel(a), key = `app:${a.slug}`, state = this.t(a.state === "started" ? "sysAppRunning" : "sysAppStopped");
      const path = `data-ha-path="${this.esc(`/hassio/addon/${encodeURIComponent(a.slug)}/info`)}"`;
      return {
        id: a.slug, level, order: ACC_ORDER[a.risk] ?? 3, icon: "mdi:package-variant-closed", name: a.name, a, object: this.findObject(key) ? key : "",
        line: this.esc(rights.join(", ") || this.t(a.checked ? "accAppNoRights" : "accAppUnchecked")), value: risk, unit: this.accNews(a) || (a.known ? this.t("expoMeant") : state), search: [a.name, a.slug, ...rights].join(" "),
        menu: () => this.rowMenuHtml([a.risk ? this.accMeantRow(a.slug, a.known, "app") : null, ["mdi:open-in-new", "openInHA", path]].filter(Boolean)),
        detail: () => ({
          figure: a.risk ? `${this.t("accColRisk")}: ${risk}` : risk,
          what: !a.checked ? this.t("accAppUnchecked") : rights.length ? this.tCount("accAppHas", rights.length) : this.t("accWhyLowApp"),
          means: a.known ? "" : a.change ? this.t(a.change === "new" ? "accNewMeans" : "accRaisedMeans") : a.risk === "high" ? this.t("accAppHighMeans") : "",
          actionHtml: a.change && !a.known ? this.accMeantButton(a.slug, "app") : "",
          facts: [...a.access.map(x => [this.accAppRight(x), this.t(`accRisk_${x.level}`), x.level === "high" && level === "now"]), [this.t("accColState"), this.esc(this.accKnownText(a))], [this.t("accSince"), a.change ? this.esc(this.formatDay(a.change_at)) : ""], [this.t("sysColState"), state], [this.t("accColOrigin"), this.esc(this.accOriginText(a))], [this.t("appVersion"), this.esc(a.version || "")]],
        }),
      };
    }));
  }

  accOriginText(a) { return [a.origin ? this.t(`accOrigin_${a.origin}`) : "", a.stage ? this.t(`accStage_${a.stage}`) : ""].filter(Boolean).join(" · "); }

  accAppOptions(items) {
    const levels = [["high", "red"], ["medium", "warn"], ["low", ""], ["none", ""]].map(([v, tone]) => [v, items.filter(item => (item.a.risk || "none") === v).length, tone]).filter(x => x[1]), name = v => (v === "none" ? this.t("accAppUncheckedShort") : this.t(`accRisk_${v}`));
    return {
      side: items.length ? this.wlCard(this.t("accCardApps"), this.t("accTapFilter"), levels.map(([v, c, tone]) => this.wlBy(name(v), this.formatNumber(c), (100 * c) / items.length, tone, `risk|${v}`)).join("")) : "",
      filters: [
        { name: "state", label: "sysColState", all: this.t("objAllStatus"), options: [["on", this.t("sysAppRunning")], ["off", this.t("sysAppStopped")]] },
        { name: "origin", label: "accColOrigin", all: this.t("allOrigins"), options: [...new Set(items.map(item => item.a.origin).filter(Boolean))].map(o => [o, this.t(`accOrigin_${o}`)]) },
        { name: "risk", label: "accColRisk", all: this.t("accAllRisks"), options: levels.map(([v]) => [v, name(v)]) },
      ],
      filterFns: { state: (item, v) => (v === "on") === (item.a.state === "started"), origin: (item, v) => item.a.origin === v, risk: (item, v) => (item.a.risk || "none") === v },
      exporter: { name: "app-rights", header: [this.t("accColApp"), "Slug", this.t("sysColState"), this.t("accColOrigin"), this.t("accColRights"), this.t("accColRisk")], rows: list => list.map(({ a }) => [a.name, a.slug, a.state || "", this.accOriginText(a), a.access.map(x => this.accAppRight(x)).join("; "), a.risk ? this.t(`accRisk_${a.risk}`) : ""]) },
      foot: this.howCounted("accFootnote"),
    };
  }

  // The ways in: how Home Assistant itself is reached, the cloud, tunnels, proxies and VPNs, and each automation a webhook starts.
  accWayPoints(r) {
    const ways = (r.inbound || []).filter(i => i.kind !== "webhooks").map((i, n) => {
      const http = i.kind.startsWith("http_"), text = http ? this.accHttpText(i) : this.t(`accIn_${i.kind}`), state = this.t(`accInState_${i.state}`), unsafe = i.state === "unsafe";
      const path = i.slug ? `/hassio/addon/${encodeURIComponent(i.slug)}/info` : i.kind === "nabu_casa" ? "/config/cloud/account" : i.domain ? `/config/integrations/integration/${encodeURIComponent(i.domain)}` : "";
      const form = i.key && !this.polEx?.bulk && this.polEx?.keys[0] === i.key ? `<div class="wlform">${this.polExemptForm("accHttpExempt")}</div>` : "";
      return {
        id: http || i.kind === "nabu_casa" ? i.kind : `${i.kind}:${i.slug || `${i.domain}:${n}`}`, key: i.key || "", level: unsafe ? "now" : "good", order: n, icon: i.kind === "vpn" ? "mdi:vpn" : i.kind === "nabu_casa" ? "mdi:cloud-outline" : i.kind === "mcp_server" ? "mdi:connection" : "mdi:earth",
        name: http ? this.t(`accHttp_${i.kind}`) : i.name, line: this.esc(text), unit: state, pill: unsafe ? state : "", tone: unsafe ? "red" : "", search: `${i.name} ${text}`, row: [text, state],
        menu: () => (http ? this.accHttpMenu(i) : path ? this.rowMenuHtml([["mdi:open-in-new", "openInHA", `data-ha-path="${this.esc(path)}"`]]) : ""),
        detail: () => ({
          pill: "", figure: unsafe ? "" : state, what: this.esc(text), means: [unsafe ? this.t(`accMean_${i.kind}`) : i.kind === "nabu_casa" && i.state === "on" ? this.t("accMean_nabu_casa") : "", i.ignore_info ? this.esc(this.polDecision(i)) : ""],
          actionHtml: form || (unsafe && i.kind !== "http_trusted_networks" ? `<div class="fxdo"><button type="button" class="btn primary" data-ha-path="/config/network">${this.t("accHttpNetwork")}</button><p>${this.t(`accDo_${i.kind}`)}</p></div>` : ""),
          facts: [[this.t("accInColWay"), this.t(`accInKind_${http ? "http" : i.kind}`)]],
        }),
      };
    });
    const hooks = (r.webhooks || []).map((w, n) => {
      const open = !w.local_only && w.enabled !== false, state = this.t(w.enabled === false ? "accDisabled" : w.local_only ? "accHookLocal" : "accHookOpen"), what = this.t(w.local_only ? "accHookIn" : "accHookOut"), key = `automation:${w.object_id}`;
      return {
        id: w.object_id, level: open ? "soon" : "good", order: 100 + n, icon: "mdi:webhook", name: w.name, line: this.esc(this.t(w.local_only ? "accHookLineIn" : "accHookLineOut")), unit: open ? this.t("accHookShort") : state, search: `${w.name} ${w.object_id} webhook`, row: [what, state], object: this.findObject(key) ? key : "",
        menu: () => this.rowMenuHtml([["mdi:information-outline", "decOpenObject", `data-object="${this.esc(key)}"`]]),
        detail: () => ({ figure: state, what, means: open ? this.t("accHookMeans") : "", facts: [[this.t("accColMethods"), this.esc(w.methods.join(", ") || this.t("accAnyMethod"))], ["ID", this.esc(w.object_id)]] }),
      };
    });
    return this.accSorted([...ways, ...hooks]);
  }

  accWayOptions() {
    return {
      exporter: { name: "inbound", header: [this.t("accInColWay"), this.t("accInColWhat"), this.t("accInColState")], rows: list => list.map(item => [item.name, ...item.row]) },
      foot: `<p class="factnote">${this.t("accInNote")}</p>`,
    };
  }
}

Object.assign(TEXT.de, {
  accTabSys: "Integrationen", accSub: "{n} Integrationen, {out} davon tauschen Daten nach außen aus", accChanged: "Was hat sich geändert?", accEntriesHint: "Zugriff und Datenfluss jeder Integration", accWaysTitle: "Welche Wege führen herein?", accWaysHint: "Alles, womit man dein Home Assistant von außen erreicht",
  accLvNow: "Neu oder mehr Rechte, Risiko hoch", accLvSoon: "Neu mit weniger Rechten oder abgeschaltet", accLvSoonApp: "Neu oder mehr Rechte, Risiko mittel", accLvGood: "Nichts zu prüfen", accLvUnsafe: "Der Zugang ist unsicher", accLvOpen: "Aus dem Internet auslösbar", accLvSetUp: "Eingerichtet und in Ordnung",
  accMeantHint: "Dann meldet sich der Punkt erst wieder, wenn mehr Rechte dazukommen.", accOffHint: "Brauchst du sie nicht mehr, entferne sie dort.", accSince: "Neu seit",
  accLineOut: "Tauscht Daten nach außen aus", accLineNone: "Kein besonderer Zugriff", accHas: "Diese Integration hat Zugriff auf: {list}.", accHasNone: "Diese Integration hat keinen besonderen Zugriff.", accGoesOut: "Sie tauscht Daten mit einem Dienst außerhalb deines Hauses aus.", accStaysIn: "Ein Datenfluss nach außen ist nicht erkannt.",
  accNewMeans: "Das ist in den letzten 14 Tagen dazugekommen. Hast du es selbst eingerichtet, ist alles gut.", accRaisedMeans: "Hier gibt es seit Kurzem mehr Rechte, meist nach einem Update.", accOffMeans: "Sie ist abgeschaltet, der Zugriff ist aber noch eingerichtet.", accHighMeans: "Hoch heißt nicht gefährlich. Ein Funkstick oder die Handy-App brauchen diesen Zugriff.", accAppHighMeans: "Hoch heißt nicht gefährlich. Manche Apps brauchen diese Rechte für ihre Aufgabe.",
  accAppHas: "Diese App hat {n} besondere Rechte.", accAppHas1: "Diese App hat 1 besonderes Recht.", accCardAccess: "Woran sie dürfen", accCardAccessSub: "Integrationen je Zugriff. Antippen filtert.", accCardFlow: "Wohin die Daten gehen", accTapFilter: "Antippen filtert.", accCardApps: "Rechte der Apps", accFlowOut: "Auch nach außen", accFlowHome: "Nur im Haus", accFlowAll: "Datenfluss: alle",
  accMean_http_external_url: "Wer die Leitung mithört, zum Beispiel in einem fremden WLAN, kann dein Passwort lesen.", accMean_http_proxies: "Home Assistant kann dann nicht sicher wissen, von wo eine Anmeldung kommt. Auch Sperren nach falschen Passwörtern greifen nicht zuverlässig.", accMean_http_trusted_networks: "Jemand aus diesem Netz kommt ohne Passwort hinein.", accMean_nabu_casa: "Der Fernzugriff ist verschlüsselt und in Ordnung, solange du ihn nutzt.",
  accDo_http_external_url: "Trage dort eine Adresse mit https ein.", accDo_http_proxies: "Trage nur die Adresse deines eigenen Proxys ein.",
  accHookLineIn: "Automation, nur aus dem Heimnetz auslösbar", accHookLineOut: "Automation, aus dem Internet auslösbar", accHookIn: "Diese Automation lässt sich nur aus deinem Netz auslösen.", accHookOut: "Wer die Adresse des Webhooks kennt, kann diese Automation von überall auslösen.", accHookMeans: "Kommt der Aufruf nur von Geräten im Haus, stell den Auslöser auf „nur lokal“.", accHookShort: "offen",
});
Object.assign(TEXT.en, {
  accTabSys: "Integrations", accSub: "{n} integrations, {out} of them exchange data with the outside", accChanged: "What has changed?", accEntriesHint: "Access and data flow of each integration", accWaysTitle: "Which ways lead in?", accWaysHint: "Everything that reaches your Home Assistant from outside",
  accLvNow: "New or more rights, risk high", accLvSoon: "New with fewer rights, or switched off", accLvSoonApp: "New or more rights, risk medium", accLvGood: "Nothing to check", accLvUnsafe: "The access is unsafe", accLvOpen: "Can be triggered from the internet", accLvSetUp: "Set up and in order",
  accMeantHint: "Then this only shows up again when more rights are added.", accOffHint: "If you no longer need it, remove it there.", accSince: "New since",
  accLineOut: "Exchanges data with the outside", accLineNone: "No special access", accHas: "This integration has access to: {list}.", accHasNone: "This integration has no special access.", accGoesOut: "It exchanges data with a service outside your home.", accStaysIn: "No data flow to the outside was found.",
  accNewMeans: "This was added in the last 14 days. If you set it up yourself, all is well.", accRaisedMeans: "There are more rights here since recently, mostly after an update.", accOffMeans: "It is switched off, but the access is still set up.", accHighMeans: "High does not mean dangerous. A radio stick or the phone app need this access.", accAppHighMeans: "High does not mean dangerous. Some apps need these rights for their job.",
  accAppHas: "This app has {n} special rights.", accAppHas1: "This app has 1 special right.", accCardAccess: "What they may reach", accCardAccessSub: "Integrations per kind of access. Tap to filter.", accCardFlow: "Where the data goes", accTapFilter: "Tap to filter.", accCardApps: "Rights of the apps", accFlowOut: "Also to the outside", accFlowHome: "Only in the home", accFlowAll: "Data flow: all",
  accMean_http_external_url: "Whoever listens in on the line, for example in someone else's Wi-Fi, can read your password.", accMean_http_proxies: "Home Assistant then cannot tell for sure where a login comes from. Bans after wrong passwords do not work reliably either.", accMean_http_trusted_networks: "Someone from this network gets in without a password.", accMean_nabu_casa: "The remote access is encrypted and fine as long as you use it.",
  accDo_http_external_url: "Enter an address with https there.", accDo_http_proxies: "Enter only the address of your own proxy.",
  accHookLineIn: "Automation, can only be triggered from the home network", accHookLineOut: "Automation, can be triggered from the internet", accHookIn: "This automation can only be triggered from your network.", accHookOut: "Whoever knows the address of the webhook can trigger this automation from anywhere.", accHookMeans: "If only devices in your home call it, set the trigger to “local only”.", accHookShort: "open",
});
