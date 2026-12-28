// SettingsPagesMixin: the settings as pages behind a grouped sidebar; on a phone the sidebar is a list and a page stands alone.
// Mixed into the panel in 99-register.js.
// Addresses and jumps from before the settings had pages.
const SETTINGS_OLD_IDS = { info: "help" };
const SETTINGS_EVENTS = ["critical_finding", "backup_overdue", "quarantine_expired", "followup_regression", "integration_down", "reminder_due"];
// Options that are no number, with what counts while nothing is saved.
const OPTION_CHOICES = { outage_scan_mode: "auto", refresh_recorder_views: true, hide_comes_and_goes: true };
// Which options stand on which page; these pages share one bar to save.
const OPTION_PAGES = {
  scan: ["scan_interval_hours", "outage_scan_mode", "watch_hours", "refresh_recorder_views"],
  limits: [...OUTAGE_OPTION_KEYS, "low_battery_percent", "stale_hours", "mqtt_silent_days", "hide_comes_and_goes", "unused_automation_days", "orphan_stat_days"],
  data: ["history_days"],
};

class SettingsPagesMixin {
  // Choosing a page by any way opens it; only the gear and "‹ Settings" lead to the list a phone starts with.
  get settingsTab() { return this._settingsTab; }

  set settingsTab(id) { this._settingsTab = SETTINGS_OLD_IDS[id] || id; this.settingsList = false; }

  // The groups of the sidebar. A page is [id, name, line below its title, what is set now, chip, tone of the chip].
  settingsMenu() {
    const m = this.data?.meta || {}, p = this.prefs, mcp = m.mcp || {}, t = (key, args) => this.t(key, args);
    const first = text => text.charAt(0).toUpperCase() + text.slice(1);
    const limits = OPTION_PAGES.limits, changed = limits.filter(key => String(this.savedOption(key) ?? this.optionDefault(key)) !== String(this.optionDefault(key))).length;
    const notify = [m.notify_safety, m.notify, m.notify_policies], on = notify.filter(Boolean).length;
    const bytes = Object.values(m.storage || {}).reduce((sum, file) => sum + (file.bytes || 0), 0);
    const mode = p.mode || "auto", update = this.housekeeperUpdate();
    return [
      [t("navGroupSecurity"), [
        ["protection", t("setTabProtection"), "", t(`modeBadge_${m.protection || "read_only"}`)],
        ["mcp", t("setTabMcp"), "", first(mcp.enabled ? t(mcp.write ? "mcpBarWrite" : "mcpBarRead") : t("setOff")), mcp.enabled ? t("setOn") : "", mcp.write ? "warn" : "ok"],
      ]],
      [t("setGroupCheck"), [
        ["scan", t("setTabScan"), t("setHintScan"), first(m.scan_interval_hours ? t("setEveryHours", { n: m.scan_interval_hours }) : t("setManual"))],
        ["limits", t("setTabLimits"), t("setHintLimits"), changed ? t("setLimitsSum", { n: changed, m: limits.length }) : t("setLimitsStd")],
      ]],
      [t("setGroupNotify"), [
        ["notify", t("notifyTitle"), "", on ? t("setNotifySum", { n: on, m: notify.length }) : first(t("setOff"))],
        ["events", t("setTabEvents"), "", t("setEventsSum", { n: SETTINGS_EVENTS.length })],
      ]],
      [t("setGroupUi"), [
        ["view", t("setTabView"), t("setHintView"), `${t(`view_${p.view}`)} · ${t("pagesSect")}: ${t(`fxSet_${p.pages === "classic" ? "classic" : "new"}`)}`],
        ["look", t("setTabLook"), t("setHintLook"), `${t(`scheme${first(p.scheme || "standard")}`)} · ${t(`mode${first(mode)}`)}`],
        ["behave", t("behavior"), t("setHintBehave"), `${t("startView")}: ${t(p.startView || "overview")}`],
      ]],
      ["Housekeeper", [
        ["data", t("setTabData"), "", bytes ? this.formatBytes(bytes) : ""],
        ["integration", t("integration"), "", t("setIntegrationSum")],
        ["help", t("setTabHelp"), "", m.version ? `${t("version")} ${m.version}` : "", update.title === "hkUpdateAvailable" ? t("hkUpdateAvailable") : "", "warn"],
      ]],
    ];
  }

  // The pages one can open here, for the search: "Integration" leads to Home Assistant.
  settingsPages() { return this.settingsMenu().flatMap(([, pages]) => pages).filter(([id]) => id !== "integration"); }

  settingsPage() { return this.settingsPages().some(([id]) => id === this.settingsTab) ? this.settingsTab : "protection"; }

  settingsView() {
    const id = this.settingsPage(), menu = this.settingsMenu(), [, title, sub] = menu.flatMap(([, pages]) => pages).find(p => p[0] === id);
    const item = ([page, name, , now, chip, tone]) => {
      const out = page === "integration", inner = `<span class="n">${this.esc(name)}<small>${this.esc(now)}</small></span>${chip ? `<span class="pill ${tone}">${this.esc(chip)}</span>` : ""}`;
      return out ? `<button type="button" class="spitem" role="link" data-ha-path="/config/integrations/integration/ha_housekeeper">${inner}<ha-icon icon="mdi:open-in-new"></ha-icon></button>`
        : `<button type="button" class="spitem" data-set-tab="${page}"${page === id ? ' aria-current="page"' : ""}>${inner}<ha-icon class="go" icon="mdi:chevron-right"></ha-icon></button>`;
    };
    const nav = `<nav class="spnav" aria-label="${this.esc(this.t("settings"))}">${menu.map(([name, pages]) => `<div class="spgrp"><h2>${this.esc(name)}</h2>${pages.map(item).join("")}</div>`).join("")}</nav>`;
    const own = ["protection", "mcp", "notify", "events"].includes(id); // one card that carries the title itself
    const head = own ? "" : `<div class="sptitle"><h2>${this.esc(title)}</h2>${sub ? `<p>${sub}</p>` : ""}</div>`;
    return `<div class="setpage${this.settingsList ? "" : " open"}">${nav}<div class="spbody"><button type="button" class="spback" data-set-back>‹ ${this.t("settings")}</button>${head}${this.settingsPageBody(id)}</div></div>`;
  }

  settingsPageBody(id) {
    if (OPTION_PAGES[id] && !this.data) return `${this.optionsMessage ? `<p class="factnote" role="status">${this.esc(this.optionsMessage)}</p>` : ""}${this.skeleton("loading")}`;
    const body = {
      protection: () => this.protectionCard(), mcp: () => this.mcpCard(), scan: () => this.scanPage(), limits: () => this.limitsPage(), notify: () => this.notifyCard(), events: () => this.eventsCard(),
      view: () => this.viewCard() + this.pagesCard(), look: () => `${this.schemeCard()}<div class="sppair">${this.readabilityCard()}<div class="stack">${this.modeCard()}${this.languageCard()}</div></div>`,
      behave: () => this.behaviorCard() + this.sidebarCard(), data: () => this.dataPage(), help: () => this.helpPage(),
    }[id]();
    return body + (OPTION_PAGES[id] ? this.optionBar() : "");
  }

  settingsCard(title, body, sub = "") { return `<section class="panel"><div class="panelhead"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ""}</div></div>${body}</section>`; }

  // A part that repeats or explains: closed, and it stays as the person left it.
  settingsFold(id, label, body, open = false) { return `<details class="spfold"${this.foldOpen(id, open) ? " open" : ""}><summary data-set-fold="${id}">${label}</summary>${body}</details>`; }

  optionDefault(key) { return key in OPTION_CHOICES ? OPTION_CHOICES[key] : OPTION_FIELDS.find(f => f[0] === key)?.[4]; }

  savedOption(key) { return this.data?.meta?.[key] ?? OPTION_CHOICES[key]; }

  // What is on screen: typed or chosen but not saved yet, else what is saved.
  optionValue(key) { return this.optDraft?.[key] ?? this.savedOption(key); }

  setOption(key, value) {
    const draft = { ...this.optDraft }, same = OPTION_LIMITS[key] && value !== "" ? Number(value) === Number(this.savedOption(key)) : value === this.savedOption(key);
    if (same) delete draft[key]; else draft[key] = value;
    this.optDraft = draft; this.optionsMessage = "";
  }

  optionRow(key) {
    const [, title, hint, unit, standard] = OPTION_FIELDS.find(f => f[0] === key), [min, max] = OPTION_LIMITS[key], value = this.optionValue(key) ?? "";
    return `<div class="oprow"><div><strong><label for="opt-${key}">${this.t(title)}</label></strong><small id="opt-${key}-hint">${this.t(hint)}</small></div>
      <div class="opctl"><input id="opt-${key}" type="number" data-opt="${key}" min="${min}" max="${max}" step="1" value="${this.esc(value)}" aria-describedby="opt-${key}-hint"><span>${this.t(unit)}</span></div>
      <div class="opstd"><em data-conv="${key}">${this.optConversion(unit, value)}</em><span>${this.t("optDefault", { n: this.formatNumber(standard), min: this.formatNumber(min), max: this.formatNumber(max) })}</span><button type="button" data-opt-reset="${key}" ${String(value) === String(standard) ? "hidden" : ""}>${this.t("optToDefault")}</button></div></div>`;
  }

  optionSwitch(key, title, hint) {
    return `<div class="oprow sw"><div><strong>${this.t(title)}</strong><small>${this.t(hint)}</small></div><input class="policyswitch" type="checkbox" role="switch" aria-label="${this.esc(this.t(title))}" data-opt-switch="${key}" ${this.optionValue(key) ? "checked" : ""}></div>`;
  }

  scanPage() {
    const mode = this.optionValue("outage_scan_mode"), modes = ["auto", "interval", "off"].map(k => `<option value="${k}" ${mode === k ? "selected" : ""}>${this.t(`outageScan_${k}`)}</option>`).join("");
    const after = `<div class="oprow"><div><strong><label for="opt-outage-scan">${this.t("outageScanTitle")}</label></strong><small>${this.t("outageScanHint")}</small></div><select id="opt-outage-scan" data-opt-select="outage_scan_mode">${modes}</select></div>`;
    return this.settingsCard(this.t("setWhen"), this.optionRow("scan_interval_hours") + after + this.optionRow("watch_hours"))
      + this.settingsCard(this.t("loadGroupTitle"), this.optionSwitch("refresh_recorder_views", "refreshViewsTitle", "refreshViewsHint")) + this.scanCoverageCard() + this.scanTimingCard();
  }

  limitsPage() {
    const rows = (...keys) => keys.map(key => this.optionRow(key)).join("");
    return this.settingsCard(this.t("optGroupOutage"), `<div class="opsteps" data-opt-steps>${this.outageStrip()}</div>${rows(...OUTAGE_OPTION_KEYS)}`, this.t("optGroupOutageHint"))
      + this.settingsCard(this.t("setDevices"), rows("low_battery_percent", "stale_hours", "mqtt_silent_days") + this.optionSwitch("hide_comes_and_goes", "comesGoesTitle", "comesGoesHint"))
      + this.settingsCard(this.t("setCleanup"), rows("unused_automation_days", "orphan_stat_days"));
  }

  // The four times of an outage in a row, each in the largest unit that reads well.
  outageStrip() {
    const say = hours => { const [n, unit] = hours >= 48 ? [hours / 24, "unitDays"] : hours >= 1 ? [hours, "unitHours"] : [hours * 60, "unitMinutes"]; return `${this.formatNumber(Math.round(n * 10) / 10)} ${this.t(unit)}`; };
    return OUTAGE_OPTION_KEYS.map((key, i) => {
      const raw = this.optionValue(key), hours = Number(raw) / (i ? 1 : 60);
      return `<span style="--c:var(--hk-${["gray", "amber", "amber", "red"][i]})"><b>${raw === "" || !Number.isFinite(hours) ? "–" : say(hours)}</b>${this.t(OPTION_FIELDS.find(f => f[0] === key)[1])}</span>`;
    }).join("");
  }

  dataPage() {
    return this.settingsCard(this.t("setKeep"), this.optionRow("history_days"))
      + this.settingsCard(this.t("setKeptTitle"), `${this.storedFiles(this.data?.meta || {})}<p class="factnote">${this.t("setPrivacy")}</p>`, `${this.t("setKeptHint")} ${this.t("storeHintBytes")}`);
  }

  optionBarText() { const n = Object.keys(this.optDraft || {}).length; return this.t(n === 1 ? "setUnsaved1" : "setUnsaved", { n }); }

  // One bar for the pages with options: it stays in view while something is not saved, also on the next of these pages.
  optionBar() {
    const busy = this.optSaving ? "disabled" : "";
    return `<div class="spsave" data-opt-bar ${Object.keys(this.optDraft || {}).length ? "" : "hidden"}><span role="status"><strong data-opt-count>${this.optionBarText()}</strong><small data-opt-note${this.optionsMessage ? ' class="bad"' : ""}>${this.esc(this.optionsMessage || this.t("setReloadNote"))}</small></span><button type="button" class="btn quiet" data-opts-drop ${busy}>${this.t("setDiscard")}</button><button type="button" class="btn primary" data-opts-save ${busy}>${this.t("saveOptions")}</button></div>`;
  }

  // "168 h" read as "= 7 days": only where the unit is minutes or hours and the number is large enough to say more.
  optConversion(unit, value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "";
    const round = x => this.formatNumber(Math.round(x * 10) / 10);
    if (unit === "unitMinutes" && n >= 60) return this.t("optConvHours", { n: round(n / 60) });
    if (unit === "unitHours" && n >= 24) return n === 24 ? this.t("optConvDay") : this.t("optConvDays", { n: round(n / 24) });
    return "";
  }

  async saveOptions() {
    const draft = this.optDraft || {}, changes = {}, stop = text => { this.optionsMessage = text; this.render(); };
    if (this.optSaving || !Object.keys(draft).length) return;
    for (const [key, value] of Object.entries(draft)) {
      if (!OPTION_LIMITS[key]) { changes[key] = value; continue; }
      const [min, max] = OPTION_LIMITS[key], n = Number(value);
      // The value may stand on another of the pages: say which one it is.
      if (value === "" || !Number.isInteger(n) || n < min || n > max) return stop(`${this.t(OPTION_FIELDS.find(f => f[0] === key)[1])}: ${this.t("optionsInvalid")}`);
      changes[key] = n;
    }
    const steps = OUTAGE_OPTION_KEYS.map((key, i) => Number(this.optionValue(key) ?? NaN) / (i ? 1 : 60));
    if (OUTAGE_OPTION_KEYS.some(key => key in changes) && steps.every(Number.isFinite) && !steps.every((x, i) => i === 0 || steps[i - 1] < x)) return stop(this.t("optionsOrder"));
    this.optSaving = true; this.render();
    try {
      await this._hass.callWS({ type: "ha_housekeeper/set_options", ...changes });
      this.optSaving = false; this.optDraft = {}; this.optionsMessage = this.t("optionsSaved");
      this.data = null; // the integration reloads; fetch again once it is back
      this.render();
      setTimeout(() => this.reloadAfterOptions(), 4000);
    } catch (err) { this.optSaving = false; stop(err?.code === "busy" ? this.t("optionsBusy") : err?.code === "thresholds_order" ? this.t("optionsOrder") : this.errText(err)); }
  }

  helpPage() {
    const m = this.data?.meta || {}, update = this.housekeeperUpdate(), doc = name => `${REPO_URL}/blob/main/${name}${this.lang === "de" ? ".de" : ""}.md`;
    const facts = [m.version ? `${this.t("version")} ${this.esc(m.version)}` : "", m.ha_version ? `Home Assistant ${this.esc(m.ha_version)}` : "", m.object_count === undefined ? "" : `${this.formatNumber(m.object_count)} ${this.t("objects")}`, m.scanned_at ? `${this.t("lastScan")}: ${this.formatDate(m.scanned_at)}` : ""].filter(Boolean).join(" · ");
    const link = (icon, href, label) => `<a class="row" href="${href}" target="_blank" rel="noopener noreferrer"><span class="tile mute"><ha-icon icon="mdi:${icon}"></ha-icon></span><span class="row-text"><strong>${label}</strong></span><ha-icon icon="mdi:open-in-new"></ha-icon></a>`;
    const act = (attr, icon, label, hint) => `<button type="button" class="row" ${attr}><span class="tile mute"><ha-icon icon="mdi:${icon}"></ha-icon></span><span class="row-text"><strong>${this.t(label)}</strong><small>${this.t(hint)}</small></span></button>`;
    const give = (icon, href, label) => `<a class="btn" href="${href}" target="_blank" rel="noopener noreferrer"><ha-icon icon="mdi:${icon}"></ha-icon>${label}</a>`;
    return `<section class="panel"><div class="sphead"><span class="logo"><ha-icon icon="mdi:broom"></ha-icon></span><div><h2>Housekeeper</h2><p>${facts}</p><p>${this.t("aboutIntroSafe")}</p></div>${this.data && update.tone === "ok" ? `<span class="pill ok" title="${this.esc(this.t(update.hint))}">${this.t(update.title)}</span>` : ""}</div>${this.data && update.tone !== "ok" ? this.housekeeperUpdateRows() : ""}</section>
      <div class="sppair">${this.settingsCard(this.t("setHelpTitle"), link("book-open-outline", doc("docs/USER-GUIDE"), this.t("setGuide")) + link("format-list-bulleted", doc("CHANGELOG"), this.t("changelog")) + link("bug-outline", `${REPO_URL}/issues`, this.t("reportIssue")) + act("data-diag-copy", "content-copy", "diagCopy", "diagCopyHint") + act("data-diagnostics", "download", "diagDownload", "diagHint"))}
      ${this.settingsCard(this.t("supportTitle"), `<p class="sptext">${this.t("supportText")}</p><div class="spgive">${give("star-outline", REPO_URL, this.t("supportStar"))}${give("coffee-outline", "https://buymeacoffee.com/bertel2020", "Buy Me a Coffee")}${give("heart-outline", "https://ko-fi.com/bertel2020", "Ko-fi")}${give("credit-card-outline", "https://paypal.me/RobertoMartins", "PayPal")}</div>`)}</div>`;
  }

  openSettingsPage(id) {
    this.settingsTab = id; this.optionsMessage = "";
    this.render();
    this.scrollIntoView?.({ block: "start" });
    // On a phone the list is gone and the way back has the focus, else the entry keeps it.
    for (const at of [`[data-set-tab="${id}"]`, "[data-set-back]"]) this.shadowRoot?.querySelector?.(at)?.focus?.({ preventScroll: true });
  }

  // On a phone the list and an open page take turns; the width is the one of the styles.
  settingsPhone() { return Boolean(globalThis.matchMedia?.("(max-width:870px)")?.matches); }

  settingsAlone() { return this.view === "settings" && !this.selected && !this.settingsList && this.settingsPhone(); }

  settingsBack() {
    const from = this.settingsPage();
    this.settingsTab = "protection"; this.settingsList = true; this.optionsMessage = "";
    this.render();
    this.scrollIntoView?.({ block: "start" });
    this.shadowRoot?.querySelector?.(`[data-set-tab="${from}"]`)?.focus?.({ preventScroll: true });
  }

  // The sidebar stays where it was scrolled to; a page opened anew brings its entry into view.
  keepSidebar(nav) {
    if (!nav) return;
    nav.scrollTop = this._spTop || 0;
    const id = this.settingsPage(), at = nav.querySelector?.("[aria-current]");
    if (this._spShown !== id && at?.getBoundingClientRect && nav.scrollHeight > nav.clientHeight) {
      const box = nav.getBoundingClientRect(), entry = at.getBoundingClientRect();
      nav.scrollTop += entry.bottom > box.bottom ? entry.bottom - box.bottom : Math.min(0, entry.top - box.top);
    }
    this._spShown = id; this._spTop = nav.scrollTop;
    nav.onscroll = () => { this._spTop = nav.scrollTop; };
  }

  bindSettings(root) {
    const all = (selector, bind) => root.querySelectorAll(selector).forEach(bind);
    // The sidebar sticks below the bar at the top, however high that is.
    root.querySelector(".setpage")?.style?.setProperty?.("--fx-top", `${(root.querySelector(".stickyhead")?.offsetHeight || 0) + 12}px`);
    this.keepSidebar(root.querySelector(".spnav"));
    all("[data-set-tab]", el => el.onclick = () => this.openSettingsPage(el.dataset.setTab));
    all(".spitem", el => {
      el.onkeydown = ev => {
        const items = [...root.querySelectorAll(".spitem")], at = items.indexOf(el);
        const next = { ArrowDown: items[(at + 1) % items.length], ArrowUp: items[(at - 1 + items.length) % items.length], Home: items[0], End: items[items.length - 1] }[ev.key];
        if (next) { ev.preventDefault(); next.focus(); }
      };
    });
    all("[data-set-back]", el => el.onclick = () => this.settingsBack());
    all("[data-set-fold]", el => el.onclick = () => { this.folds = { ...this.folds, [el.dataset.setFold]: !el.parentElement.open }; });
    // Typing must not rebuild the page: only what follows from the number is written anew.
    all("[data-opt]", el => el.oninput = () => {
      const key = el.dataset.opt, field = OPTION_FIELDS.find(f => f[0] === key), one = (selector, write) => { const node = root.querySelector(selector); if (node) write(node); };
      this.setOption(key, el.value);
      one(`[data-conv="${key}"]`, node => { node.textContent = this.optConversion(field[3], el.value); });
      one(`[data-opt-reset="${key}"]`, node => { node.hidden = String(el.value) === String(field[4]); });
      one("[data-opt-steps]", node => { node.innerHTML = this.outageStrip(); });
      one("[data-opt-bar]", node => { node.hidden = !Object.keys(this.optDraft).length; });
      one("[data-opt-count]", node => { node.textContent = this.optionBarText(); });
      one("[data-opt-note]", node => { node.textContent = this.t("setReloadNote"); node.className = ""; });
    });
    all("[data-opt-switch]", el => el.onchange = () => { this.setOption(el.dataset.optSwitch, el.checked); this.render(); });
    all("[data-opt-select]", el => el.onchange = () => { this.setOption(el.dataset.optSelect, el.value); this.render(); });
    all("[data-opt-reset]", el => el.onclick = () => {
      const input = root.querySelector(`[data-opt="${el.dataset.optReset}"]`);
      if (input) { input.value = this.optionDefault(el.dataset.optReset); input.oninput(); input.focus(); }
    });
    all("[data-opts-save]", el => el.onclick = () => this.saveOptions());
    all("[data-opts-drop]", el => el.onclick = () => { this.optDraft = {}; this.optionsMessage = ""; this.render(); });
    all("[data-sidebar-switch]", el => el.onchange = () => { this.sidebarDraft = el.checked; this.optionsMessage = ""; this.render(); });
    all("[data-sidebar-save]", el => el.onclick = () => this.saveSidebar());
  }
}

Object.assign(TEXT.de, {
  setTabProtection: "Schutzmodus", setTabMcp: "KI-Zugriff", setTabScan: "Scan", setTabLimits: "Grenzwerte", setTabEvents: "Ereignisse", setTabLook: "Darstellung", setTabData: "Gespeicherte Daten", setTabHelp: "Hilfe und Info",
  setGroupCheck: "Prüfen", setGroupNotify: "Melden", setGroupUi: "Oberfläche",
  setHintScan: "Wann Housekeeper prüft und wie sehr er dein System dabei belastet.", setHintLimits: "Ab wann etwas ein Befund wird. Gilt für alle Nutzer.",
  setHintView: "Wie viel du siehst und wie die Seiten aufgebaut sind. Gilt für dein Benutzerprofil.", setHintLook: "Farben, Schrift und Sprache. Gilt für dein Benutzerprofil.", setHintBehave: "Womit das Panel startet und wo es erscheint.",
  setLimitsSum: "{n} von {m} geändert", setLimitsStd: "Alles auf Standard", setNotifySum: "{n} von {m} an", setEventsSum: "{n} Ereignisse für Automationen", setIntegrationSum: "Öffnet Home Assistant",
  setWhen: "Wann geprüft wird", setDevices: "Sensoren und Geräte", setCleanup: "Aufräumen", setKeep: "Aufbewahren", setStartLists: "Start und Listen",
  setUnsaved: "{n} Änderungen noch nicht gespeichert", setUnsaved1: "1 Änderung noch nicht gespeichert", setReloadNote: "Housekeeper lädt nach dem Speichern kurz neu.", setDiscard: "Verwerfen",
  setHelpTitle: "Hilfe", setGuide: "Anleitung", supportTitle: "Unterstützen", supportText: "Housekeeper ist ein kostenloses Hobbyprojekt. Wenn es dir hilft, freue ich mich über einen Stern oder einen Kaffee.", supportStar: "Stern auf GitHub",
  viewScope: "Umfang", pagesTitle: "Aufbau der Seiten", pagesSub: "Unabhängig von „Einfach“ und „Vollständig“.", pagesNewText: "Zeigt zuerst, was zu tun ist, und daneben die Einzelheiten.", pagesClassicText: "Die bisherigen Seiten mit Kacheln und Tabellen.", pagesCount: "Gilt für {n} Seiten",
  mcpLimits: "Grenzen", mcpLimitsHint: "Was eine KI höchstens darf und wann der Zugriff endet.",
});
Object.assign(TEXT.en, {
  setTabProtection: "Protection mode", setTabMcp: "AI access", setTabScan: "Scan", setTabLimits: "Limits", setTabEvents: "Events", setTabLook: "Appearance", setTabData: "Stored data", setTabHelp: "Help and info",
  setGroupCheck: "Checking", setGroupNotify: "Messages", setGroupUi: "Interface",
  setHintScan: "When Housekeeper checks and how much load it puts on your system.", setHintLimits: "From when something becomes a finding. Applies to all users.",
  setHintView: "How much you see and how the pages are laid out. Applies to your user profile.", setHintLook: "Colors, font and language. Applies to your user profile.", setHintBehave: "What the panel starts with and where it appears.",
  setLimitsSum: "{n} of {m} changed", setLimitsStd: "All at their defaults", setNotifySum: "{n} of {m} on", setEventsSum: "{n} events for automations", setIntegrationSum: "Opens Home Assistant",
  setWhen: "When it checks", setDevices: "Sensors and devices", setCleanup: "Cleanup", setKeep: "Retention", setStartLists: "Start and lists",
  setUnsaved: "{n} changes not saved yet", setUnsaved1: "1 change not saved yet", setReloadNote: "Housekeeper reloads briefly after saving.", setDiscard: "Discard",
  setHelpTitle: "Help", setGuide: "User guide", supportTitle: "Support", supportText: "Housekeeper is a free hobby project. If it helps you, I am happy about a star or a coffee.", supportStar: "Star on GitHub",
  viewScope: "Scope", pagesTitle: "Page layout", pagesSub: "Independent of “Simple” and “Full”.", pagesNewText: "Shows first what to do, with the details beside it.", pagesClassicText: "The previous pages with tiles and tables.", pagesCount: "Applies to {n} pages",
  mcpLimits: "Limits", mcpLimitsHint: "What an AI may do at most and when the access ends.",
});
