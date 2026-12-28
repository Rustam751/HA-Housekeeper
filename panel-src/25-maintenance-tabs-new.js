// MaintenanceTabsMixin: the tabs Updates and Blueprints of Maintenance as points in the shared frame (33-worklist.js), beside the
// backups in 25-maintenance-new.js. Everything comes from what the server sends anyway; the former cards are in 24-maintenance.js and 38-blueprints.js.
const MTU_ICONS = { system: "mdi:home-assistant", app: "mdi:apps", hacs: "mdi:puzzle-outline", device: "mdi:devices" };
const MTU_CHECKS = { backup: "mdi:backup-restore", disk: "mdi:harddisk", repairs: "mdi:wrench-outline", failed_entries: "mdi:power-plug-off-outline", broken: "mdi:link-off", config_files: "mdi:file-alert-outline", config: "mdi:file-cog-outline" };
const MTU_LEVEL = { red: "now", warn: "soon" }, MT_RANK = { now: 0, soon: 1, good: 2 };
const MTB_ICONS = { missing: "mdi:file-question-outline", broken: "mdi:file-alert-outline", unused: "mdi:file-code-outline" };

class MaintenanceTabsMixin {
  mtSorted(points) { return points.map((p, i) => [p, i]).sort((a, b) => MT_RANK[a[0].level] - MT_RANK[b[0].level] || a[1] - b[1]).map(([p]) => p); }

  mtUpdates(page, goals, items) {
    const p = this.preflight, n = p?.state?.updates?.length || 0, first = items.filter(i => i.check && i.level !== "good").length;
    return this.worklist({
      ...page, title: this.t("mtuTitle"), at: this.loadedAt("preflight"), loading: this.preflightLoading, refresh: "data-pf-refresh", top: goals, items: this.preflightError ? [] : items,
      state: this.preflightError ? this.notice("err", this.preflightError) : p ? "" : this.skeleton("preflightLoading"),
      sub: `${this.t("updatesTab")}: ${[n ? this.t("mtuOpen", { n: this.formatNumber(n) }) : first ? "" : this.t("fxAllFine"), first ? this.tCount("mtuFirst", first) : ""].filter(Boolean).join(", ")}`,
      levels: { now: this.t("mtuNow"), soon: this.t("mtuSoon"), good: this.t("mtGood") },
      filters: [{ name: "group", label: "updColGroup", all: this.t("updAllGroups"), options: Object.keys(MTU_ICONS).filter(g => items.some(i => i.group === g)).map(g => [g, this.t(`updGroup_${g}`)]) }],
      filterFns: { group: (i, v) => i.group === v }, side: p ? `${this.mtuBefore(p)}${this.mtuAfter(p.watch)}` : "",
    });
  }

  // What to look at before an update, the updates themselves, and the groups that are up to date. Without an update nothing has
  // to be cleared first: then only the card beside the list names the checks.
  mtuPoints(p) {
    const s = p.state || {}, updates = s.updates || [], cfg = this.configCheck;
    const checks = updates.length ? (p.checks || []).filter(c => MTU_LEVEL[c.level]).map(c => this.mtuCheck(c, s)) : [];
    if (cfg && (!cfg.valid || cfg.warnings)) checks.push({ id: "check:config", check: true, level: cfg.valid ? "soon" : "now", icon: MTU_CHECKS.config, name: this.t(cfg.valid ? "mtuT_configWarn" : "mtuT_config"), line: this.t("mtuBefore"),
      what: `<span class="cfgout">${this.esc(String((cfg.valid ? cfg.warnings : cfg.errors) || "").slice(0, 600))}</span>`, means: cfg.valid ? "" : this.t("mtuM_config"), action: `<button type="button" class="btn primary" data-config-check ${this.configChecking ? "disabled" : ""}>${this.t("mtuCfgAgain")}</button>` });
    const current = Object.keys(MTU_ICONS).filter(g => !updates.some(u => u.group === g)).map(g => ({ id: `current:${g}`, group: g, level: "good", icon: MTU_ICONS[g], name: this.t(g === "system" ? "mtuSystem" : `updGroup_${g}`), line: this.t("mtuCurrent"), what: this.t(`updCurrent_${g}`) }));
    return this.mtSorted([...checks, ...updates.map(u => this.mtuUpdate(u, p.watch)), ...current]);
  }

  // Where a check leads: [label, attribute] of its button; the finding itself where there is just one.
  mtuWay(c, s) {
    const loose = c.check === "config_files" ? this.looseFinding(s.config_files || []) : null, one = c.check === "broken" && s.broken.length === 1 ? s.broken[0].key : loose?.key;
    if (one) return ["mtuGoFinding", `data-fix-open="${this.esc(one)}"`];
    return { backup: ["pfOpenBackup", 'data-jump="maintenance" data-jump-tab="backup"'], disk: ["mtuGoDisk", 'data-jump="storage"'], repairs: ["mtuGoRepairs", 'data-ha-path="/config/repairs"'], failed_entries: ["mtuGoEntries", 'data-ha-path="/config/integrations"'] }[c.check] || ["mtuGoFindings", 'data-view="findingsNav"'];
  }

  mtuBackup(b) { return !b?.available ? this.t("pf_backup_unavailable") : b.level === "external" ? this.t("pf_backup_external") : b.age_hours === null || b.age_hours === undefined ? this.t("pf_backup_none") : this.t("pf_backup_ok", { hours: Math.round(b.age_hours) }); }

  mtuCheck(c, s) {
    const list = { repairs: s.repairs, failed_entries: s.failed_entries, broken: s.broken }[c.check] || [], nameOf = i => i.title || i.name || i.issue_id || i.object_id, level = MTU_LEVEL[c.level], [label, attr] = this.mtuWay(c, s);
    const what = c.check === "backup" ? this.esc(this.mtuBackup(s.backup)) : c.check === "disk" ? this.t("pf_disk_text", { free: this.formatBytes(s.disk?.free) }) : c.check === "config_files" ? this.looseFilesText(s.config_files || []) : "";
    const keyOf = i => (i.entry_id ? `config_entry:${i.entry_id}` : ""), row = i => { const key = keyOf(i), go = i.key ? `data-fix-open="${this.esc(i.key)}"` : key && this.findObject(key) ? `data-object="${this.esc(key)}"` : ""; return this.wlLine(nameOf(i), "", go ? '<ha-icon icon="mdi:chevron-right"></ha-icon>' : "", go); };
    return {
      id: `check:${c.check}`, check: true, level, icon: MTU_CHECKS[c.check] || "mdi:alert-outline", name: list.length ? this.tCount(`mtuT_${c.check}`, list.length) : this.t(`mtuT_${c.check}`), line: [this.t("mtuBefore"), this.esc(list.slice(0, 2).map(nameOf).join(", "))].filter(Boolean).join(" · "),
      what, means: c.check === "config_files" ? "" : this.t(`mtuM_${c.check}`), action: `<button type="button" class="btn primary" ${attr}>${this.t(label)}</button>`,
      extra: list.length ? `<div class="fxq"><h3>${this.t("mtbUsers")}</h3>${list.slice(0, 5).map(row).join("")}${list.length > 5 ? `<p>${this.t("fxMoreN", { n: this.formatNumber(list.length - 5) })}</p>` : ""}</div>` : "",
    };
  }

  mtuUpdate(u, watch) {
    const group = this.t(`mtuG_${u.group}`), has = u.installed ?? "–", gets = u.latest ?? "–", pill = u.in_progress ? "updRunning" : u.blocked ? "mtuBlocked" : u.auto_update ? "updAuto" : "";
    const means = u.blocked ? this.t("mtuM_blocked") : u.auto_update ? this.t("mtuM_auto") : u.group === "system" && watch?.hours > 0 ? this.tCount("mtuM_watch", watch.hours) : "", notes = typeof u.release_url === "string" && u.release_url.startsWith("https://");
    return {
      id: `update:${u.entity_id || u.name}`, group: u.group, level: "soon", icon: MTU_ICONS[u.group] || "mdi:package-up", name: u.name, line: `${group} · ${this.esc(this.t("mtuHas", { v: has }))}`, value: gets, ...(pill ? { pill: this.t(pill), tone: u.blocked ? "warn" : "mute" } : {}),
      search: [u.name, u.installed, u.latest, u.release_summary].join(" "), what: [this.esc(this.t("mtuWhat", { old: has, new: gets })), u.release_summary ? this.esc(u.release_summary) : ""], means,
      action: `<button type="button" class="btn primary" data-ha-path="${u.blocked ? "/hacs" : "/config/updates"}">${this.t(u.blocked ? "mtuGoHacs" : "mtuGoUpdate")}</button><p>${this.t("mtuHint")}</p>`,
      facts: [[this.t("updColGroup"), group], [this.t("mtuInstalled"), this.esc(has)], [this.t("mtuLatest"), this.esc(gets)]],
      menu: () => this.rowMenuHtml([notes ? ["mdi:text-box-outline", "updNotes", `href="${this.esc(u.release_url)}"`] : null, ["mdi:open-in-new", "updOpenHa", 'data-ha-path="/config/updates"']]),
    };
  }

  // All checks at a glance. One that is not in order leads to its point in the list, or without one to where it is put right.
  mtuBefore(p) {
    const s = p.state || {}, pending = (s.updates || []).length > 0, cfg = this.configCheck, busy = this.configChecking;
    const sign = (tone, text) => `<span class="mtsign">${text ? `<small>${this.esc(text)}</small>` : ""}<span class="tile ${tone}"><ha-icon icon="${{ ok: "mdi:check", mute: "mdi:export", red: "mdi:close-octagon-outline" }[tone] || "mdi:alert-outline"}"></ha-icon></span></span>`;
    const rows = (p.checks || []).map(c => {
      const bad = MTU_LEVEL[c.level], said = c.check === "backup" && s.backup?.age_hours != null && c.level !== "info" ? this.t(s.backup.age_hours < 48 ? "agoHours" : "agoDays", { n: Math.round(s.backup.age_hours / (s.backup.age_hours < 48 ? 1 : 24)) }) : c.check === "disk" ? this.t("pf_disk_text", { free: this.formatBytes(s.disk?.free) }) : c.count ? this.formatNumber(c.count) : "";
      return this.wlLine(this.t(`pf_${c.check}`), c.level === "info" ? this.mtuBackup(s.backup) : "", sign(bad ? c.level : c.level === "info" ? "mute" : "ok", said), !bad ? "" : pending ? `data-wl-show="check:${c.check}"` : this.mtuWay(c, s)[1]);
    }).join("");
    const bad = cfg && (!cfg.valid || cfg.warnings), text = busy ? this.t("pfConfigRunning") : this.configCheckError || (!cfg ? this.t("mtuCfgNone") : bad ? this.t(cfg.valid ? "mtuT_configWarn" : "mtuT_config") : this.t("pfConfigOk", { time: this.formatDate(cfg.at) }));
    const state = busy || (!cfg && !this.configCheckError) ? "" : sign(this.configCheckError ? "warn" : !cfg.valid ? "red" : cfg.warnings ? "warn" : "ok", "");
    return this.wlCard(this.t("mtuBefore"), this.t("mtuBeforeSub"), `${rows}${this.wlLine(this.t("pf_config"), text, state, bad && !busy ? 'data-wl-show="check:config"' : "")}<button type="button" class="fxall" data-config-check title="${this.esc(this.t("pfConfigHint"))}" ${busy ? 'disabled aria-busy="true"' : ""}>${this.t(cfg ? "mtuCfgAgain" : "mtuCfgRun")}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`);
  }

  // What follows an update: the watch (on, running, or off), with the way to its results.
  mtuAfter(watch) {
    if (!watch) return "";
    const on = watch.hours > 0, now = on && watch.active, left = now ? Math.max(0, Math.ceil((Date.parse(now.until) - Date.now()) / 3600000)) : 0;
    const body = now ? `<div class="pad"><p class="factnote">${this.t("pfAfterRunning", { what: this.watchWhat(now), hours: left, n: this.formatNumber(now.new) })}</p></div><button type="button" class="fxall" data-watch-go="${this.esc(now.id || "")}">${this.t("watchGo")}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`
      : this.wlLine(on ? this.tCount("mtuWatch", watch.hours) : this.t("mtuWatchOff"), this.t(on ? "mtuWatchSub" : "pfAfterOff"), `<span class="pill ${on ? "ok" : "mute"}">${this.t(on ? "mtuOn" : "navStOff")}</span>`);
    return this.wlCard(this.t("mtuAfter"), this.t("mtuAfterSub"), body);
  }

  mtbMore(items) {
    const b = this.blueprints, files = b.domains.reduce((sum, d) => sum + d.total, 0);
    return Math.max(0, files - b.unused - b.broken) + Math.max(0, b.unused - items.filter(i => i.kind === "unused").length);
  }

  mtBlueprints(page, goals, items) {
    const b = this.blueprints, first = items.find(i => i.level !== "good"), files = b ? b.domains.reduce((sum, d) => sum + d.total, 0) : 0, used = b ? Math.max(0, files - b.unused - b.broken) : 0;
    const kinds = ["missing", "broken", "unused"].filter(k => items.some(i => i.kind === k)), domains = (b?.domains || []).filter(d => items.some(i => i.domain === d.domain));
    return this.worklist({
      ...page, title: this.t("mtTitle"), at: this.loadedAt("blueprints"), loading: !b && !this.blueprintsError, refresh: "data-bp-refresh", top: goals, items: this.blueprintsError ? [] : items, empty: this.t("bpNone"),
      state: this.blueprintsError ? this.notice("err", this.blueprintsError) : b ? "" : this.skeleton("loading"),
      // The server names only what is unused or broken; the ones in use are a number.
      more: b ? this.mtbMore(items) : 0,
      sub: `${this.t("bpTab")}: ${first ? first.name : this.t("fxAllFine")}`, levels: { now: this.t("mtbNow"), soon: this.t("mtbSoon"), good: this.t("mtGood") },
      filters: [{ name: "kind", label: "bpColKind", all: this.t("bpAllKinds"), options: kinds.length > 1 ? kinds.map(k => [k, this.t({ missing: "bpMissing", broken: "bpBroken", unused: "bpUnused" }[k])]) : [] }, { name: "domain", label: "bpColDomain", all: this.t("bpAllDomains"), options: domains.length > 1 ? domains.map(d => [d.domain, this.t(d.domain)]) : [] }],
      filterFns: { kind: (i, v) => i.kind === v, domain: (i, v) => i.domain === v }, side: b ? this.mtbCards(b, files, used) : "",
    });
  }

  // Red is only what stops an automation or a script right now. A blueprint nobody uses does no harm.
  mtbPoints() {
    const points = this.bpItems().map(i => {
      const b = i.raw, n = b.count || 0, level = i.kind === "missing" || n ? "now" : i.kind === "broken" ? "soon" : "good", file = i.path.split("/").pop(), kind = this.t(i.domain), name = i.kind === "unused" ? i.title : this.t(`mtbT_${i.kind}`, { file }), source = typeof b.source_url === "string" && /^https?:\/\//.test(b.source_url) ? this.esc(b.source_url) : "";
      const user = u => { const key = `${u.id.split(".")[0]}:${u.id}`, there = this.findObject(key); return this.wlLine(u.name, this.t("mtbStopped"), there ? '<ha-icon icon="mdi:chevron-right"></ha-icon>' : "", there ? `data-object="${this.esc(this.objectKey(there))}"` : ""); };
      return {
        id: `blueprint:${i.domain}/${i.path}`, kind: i.kind, domain: i.domain, level, icon: MTB_ICONS[i.kind], name, line: `${kind} · ${this.esc(b.author || i.path)}`, value: n ? this.formatNumber(n) : "", unit: n ? this.t("mtbHit") : "", ...(i.kind === "unused" ? { pill: this.t("mtbUnused"), tone: "mute" } : {}), search: `${name} ${i.path}`,
        what: [this.t(i.kind === "unused" ? "bpHint_unused" : `mtbW_${i.kind}`), b.description ? this.esc(b.description) : ""], means: this.t(i.kind === "broken" && !n ? "mtbM_free" : `mtbM_${i.kind}`),
        action: `<button type="button" class="btn primary" data-ha-path="/config/blueprint/dashboard">${this.t("mtbGo")}</button>`,
        facts: [[this.t("bpColKind"), this.esc(kind)], [this.t("bpDetAuthor"), this.esc(b.author || "")], [this.t("bpDetSource"), source ? `<a href="${source}" target="_blank" rel="noopener noreferrer">${source}</a>` : ""], [this.t("bpDetPath"), `<code>${this.esc(i.path)}</code>`]],
        extra: `${n ? `<div class="fxq"><h3>${this.t("mtbUsers")}</h3>${(b.users || []).slice(0, 5).map(user).join("")}${n > 5 ? `<p>${this.t("fxMoreN", { n: this.formatNumber(n - 5) })}</p>` : ""}</div>` : ""}<button type="button" class="fxall" data-bp-open="${this.esc(`${i.domain}/${i.path}`)}">${this.t("mtbFull")}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`,
        menu: () => this.rowMenuHtml([["mdi:open-in-new", "updOpenHa", 'data-ha-path="/config/blueprint/dashboard"']]),
      };
    });
    return this.mtSorted(points.sort((a, b) => a.name.localeCompare(b.name, this.lang)));
  }

  mtbCards(b, files, used) {
    if (!files) return "";
    const row = (name, n) => this.wlBy(name, this.formatNumber(n), (100 * n) / files), domains = b.domains.filter(d => d.total);
    return this.wlCard(this.t("mtbCard"), this.tCount("mtbFiles", files), `${row(this.t("mtbUsed"), used)}${row(this.t("mtbIdle"), b.unused)}${b.broken ? row(this.t("mtbBad"), b.broken) : ""}`) + (domains.length > 1 ? this.wlCard(this.t("mtbFor"), "", domains.map(d => row(this.t(d.domain), d.total)).join("")) : "");
  }
}

Object.assign(TEXT.de, {
  mtuTitle: "Zu tun", mtuOpen: "{n} offen", mtuFirst: "vorher {n} Punkte ansehen", mtuFirst1: "vorher einen Punkt ansehen", mtuNow: "Erst klären, dann aktualisieren", mtuSoon: "Updates und was du vorher ansiehst",
  mtuG_system: "System", mtuG_app: "App", mtuG_hacs: "HACS", mtuG_device: "Gerät", mtuSystem: "Home Assistant und Betriebssystem", mtuCurrent: "Alles ist aktuell", mtuHas: "installiert {v}", mtuWhat: "Version {new} ist verfügbar, installiert ist {old}.", mtuInstalled: "Installiert", mtuLatest: "Verfügbar", mtuBlocked: "blockiert",
  mtuM_blocked: "HACS kann dieses Update nicht installieren. Sieh dort nach, woran es liegt.", mtuM_auto: "Dieses Update installiert sich selbst. Du musst nichts tun.", mtuM_watch: "Danach beobachtet Housekeeper {n} Stunden lang, ob etwas ausfällt.", mtuM_watch1: "Danach beobachtet Housekeeper eine Stunde lang, ob etwas ausfällt.",
  mtuGoUpdate: "Updates in Home Assistant öffnen", mtuGoHacs: "HACS öffnen", mtuHint: "Housekeeper installiert selbst nichts.", mtuGoFinding: "Befund ansehen", mtuGoFindings: "Befunde ansehen", mtuGoDisk: "Speicher ansehen", mtuGoRepairs: "Reparaturen öffnen", mtuGoEntries: "Integrationen öffnen",
  mtuT_backup: "Kein frisches Backup", mtuT_disk: "Wenig freier Speicher", mtuT_repairs: "{n} offene Reparaturen", mtuT_repairs1: "Eine offene Reparatur", mtuT_failed_entries: "{n} Integrationen starten nicht", mtuT_failed_entries1: "Eine Integration startet nicht", mtuT_broken: "{n} Verweise zeigen ins Leere", mtuT_broken1: "Ein Verweis zeigt ins Leere", mtuT_config_files: "Problem mit Konfigurationsdateien", mtuT_config: "Die Konfiguration ist ungültig", mtuT_configWarn: "Die Konfiguration hat Warnungen",
  mtuM_backup: "Geht beim Update etwas schief, fehlt dir der Weg zurück.", mtuM_disk: "Ein Update braucht Platz zum Herunterladen und Entpacken.", mtuM_repairs: "Manche davon weisen auf etwas hin, das nach dem Update nicht mehr geht.", mtuM_failed_entries: "Nach dem Update lässt sich schwer sagen, ob es daran liegt oder der Fehler schon da war.", mtuM_broken: "Behebst du das vorher, fallen neue Fehler nach dem Update sofort auf.", mtuM_config: "Home Assistant würde damit nur im Wiederherstellungsmodus starten.",
  mtuBefore: "Vor dem Update", mtuBeforeSub: "Damit du im Notfall zurückkannst", mtuCfgNone: "Noch nicht geprüft", mtuCfgRun: "Konfiguration prüfen", mtuCfgAgain: "Konfiguration erneut prüfen", mtuAfter: "Nach dem Update", mtuAfterSub: "Gilt für Home Assistant, Betriebssystem und Supervisor", mtuWatch: "{n} Stunden beobachten", mtuWatch1: "Eine Stunde beobachten", mtuWatchSub: "Housekeeper meldet, was seitdem ausfällt", mtuWatchOff: "Keine Beobachtung", mtuOn: "an",
  mtbNow: "Automationen oder Skripte laufen nicht", mtbSoon: "Stört gerade niemanden", mtbT_missing: "{file} fehlt", mtbT_broken: "{file} lädt nicht", mtbUnused: "ungenutzt", mtbHit: "betroffen", mtbUsers: "Betroffen", mtbStopped: "Läuft nicht",
  mtbW_missing: "Die Datei gibt es nicht mehr.", mtbW_broken: "Home Assistant kann die Datei nicht laden.", mtbM_missing: "Was darauf aufbaut, läuft nicht, bis du die Datei wieder importierst oder ein anderes Blueprint wählst.", mtbM_broken: "Was darauf aufbaut, läuft nicht, bis die Datei repariert ist.", mtbM_free: "Im Moment benutzt sie niemand, deshalb fällt nichts aus.", mtbM_unused: "Es stört nicht. Brauchst du es nicht mehr, kannst du es in Home Assistant löschen.",
  mtbGo: "Blueprints in Home Assistant öffnen", mtbFull: "Eingaben und Datei ansehen", mtbCard: "Deine Blueprints", mtbFiles: "{n} Dateien", mtbFiles1: "Eine Datei", mtbUsed: "In Benutzung", mtbIdle: "Ungenutzt", mtbBad: "Lädt nicht", mtbFor: "Wofür",
});
Object.assign(TEXT.en, {
  mtuTitle: "To do", mtuOpen: "{n} open", mtuFirst: "look at {n} points first", mtuFirst1: "look at one point first", mtuNow: "Clear this first, then update", mtuSoon: "Updates and what to look at before",
  mtuG_system: "System", mtuG_app: "App", mtuG_hacs: "HACS", mtuG_device: "Device", mtuSystem: "Home Assistant and operating system", mtuCurrent: "Everything is up to date", mtuHas: "installed {v}", mtuWhat: "Version {new} is available, {old} is installed.", mtuInstalled: "Installed", mtuLatest: "Available", mtuBlocked: "blocked",
  mtuM_blocked: "HACS cannot install this update. Look there for the reason.", mtuM_auto: "This update installs itself. You do not have to do anything.", mtuM_watch: "Afterwards Housekeeper watches for {n} hours whether something fails.", mtuM_watch1: "Afterwards Housekeeper watches for one hour whether something fails.",
  mtuGoUpdate: "Open the updates in Home Assistant", mtuGoHacs: "Open HACS", mtuHint: "Housekeeper itself installs nothing.", mtuGoFinding: "Look at the finding", mtuGoFindings: "Look at the findings", mtuGoDisk: "Look at the storage", mtuGoRepairs: "Open the repairs", mtuGoEntries: "Open the integrations",
  mtuT_backup: "No fresh backup", mtuT_disk: "Little free space", mtuT_repairs: "{n} open repairs", mtuT_repairs1: "One open repair", mtuT_failed_entries: "{n} integrations do not start", mtuT_failed_entries1: "One integration does not start", mtuT_broken: "{n} references lead nowhere", mtuT_broken1: "One reference leads nowhere", mtuT_config_files: "Problem with configuration files", mtuT_config: "The configuration is invalid", mtuT_configWarn: "The configuration has warnings",
  mtuM_backup: "If something goes wrong during the update, you have no way back.", mtuM_disk: "An update needs space to download and unpack.", mtuM_repairs: "Some of them point to something that will no longer work after the update.", mtuM_failed_entries: "After the update it is hard to tell whether it is the cause or the error was there before.", mtuM_broken: "If you fix this first, new errors stand out right after the update.", mtuM_config: "Home Assistant would only start in recovery mode with it.",
  mtuBefore: "Before the update", mtuBeforeSub: "So you can go back in an emergency", mtuCfgNone: "Not checked yet", mtuCfgRun: "Check the configuration", mtuCfgAgain: "Check the configuration again", mtuAfter: "After the update", mtuAfterSub: "Applies to Home Assistant, the operating system and the Supervisor", mtuWatch: "Watch for {n} hours", mtuWatch1: "Watch for one hour", mtuWatchSub: "Housekeeper reports what fails from then on", mtuWatchOff: "No watch", mtuOn: "on",
  mtbNow: "Automations or scripts do not run", mtbSoon: "Bothers nobody right now", mtbT_missing: "{file} is missing", mtbT_broken: "{file} does not load", mtbUnused: "unused", mtbHit: "affected", mtbUsers: "Affected", mtbStopped: "Does not run",
  mtbW_missing: "The file no longer exists.", mtbW_broken: "Home Assistant cannot load the file.", mtbM_missing: "What builds on it does not run until you import the file again or choose another blueprint.", mtbM_broken: "What builds on it does not run until the file is repaired.", mtbM_free: "Nobody uses it at the moment, so nothing fails.", mtbM_unused: "It does no harm. If you no longer need it, you can delete it in Home Assistant.",
  mtbGo: "Open the blueprints in Home Assistant", mtbFull: "Look at the inputs and the file", mtbCard: "Your blueprints", mtbFiles: "{n} files", mtbFiles1: "One file", mtbUsed: "In use", mtbIdle: "Unused", mtbBad: "Does not load", mtbFor: "Used for",
});
