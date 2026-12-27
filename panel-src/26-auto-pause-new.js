// AutoPauseNewMixin: the auto-pause in the shared frame (33-worklist.js): what does not come back by itself stands first.
// The former page, its texts and every action (data-ap-…) are in 26-auto-pause.js.
const AP_LOG_FIRST = 5;

class AutoPauseNewMixin {
  autoPauseViewNew() {
    this.ensureAutoPause();
    const a = this.autoPause, page = { id: "autopause", tab: "list", tabs: [], loading: this.apLoading, refresh: "data-ap-refresh" };
    if (this.apError || !a) return this.worklist({ ...page, items: [], state: this.apError ? this.notice("err", this.apError) : this.skeleton("relLoading") });
    const s = a.settings, sel = (this.apSel ||= new Set()), held = new Set(a.paused.map(p => p.entry_id));
    for (const id of [...sel]) if (!held.has(id)) sel.delete(id);
    const all = [...a.paused.map(p => this.apPausedPoint(p, a)), ...a.candidates.filter(c => !held.has(c.entry_id)).map(c => this.apServicePoint(c, a))].sort((x, y) => x.order - y.order || y.share - x.share || x.name.localeCompare(y.name, this.lang));
    const items = this.selOnlyOn("autopause", sel.size) ? all.filter(item => sel.has(item.id)) : all, n = a.paused.length;
    const kinds = [["failing", "apFFailing"], ["never", "apNever"], ["house", "apHousePill"]].filter(([k]) => all.some(item => item.kinds.includes(k)));
    const picker = this.apPickOpen ? `<section class="panel apmore${this._picker?.name === "autopause" && this._picker.open ? " ovvis" : ""}"><div class="panelhead"><div><h2>${this.t("apManual")}</h2><p>${this.t("apManualHint")}</p></div><button type="button" class="iconbtn" data-ap-pick aria-label="${this.esc(this.t("close"))}" title="${this.esc(this.t("close"))}"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="apmanual">${this.pickerBox("autopause", this.t("apPick"))}</div></section>` : "";
    return this.worklist({
      ...page, items, title: this.t("apnTitle"), hint: this.t("apnHint"), empty: this.t("apNoWatched"), top: picker,
      headExtra: `<button type="button" class="btn" data-ap-pick aria-pressed="${Boolean(this.apPickOpen)}"><ha-icon icon="mdi:pause-circle-outline"></ha-icon>${this.t("apnByHand")}</button>`,
      sub: [n ? this.t(n === 1 ? "relApPaused_1" : "relApPaused_n", { n: this.formatNumber(n) }) : this.t("apnNone"), s.enabled ? "" : this.t("apnAutoOff")].filter(Boolean).join(" "),
      levels: { now: this.t("apnNow"), soon: this.t("apnSoon"), good: this.t("apnGood") },
      filters: [{ name: "kind", label: "sysColState", all: this.t("apFAll"), options: kinds.map(([k, label]) => [k, this.t(label)]) }],
      filterFns: { kind: (item, v) => item.kinds.includes(v) },
      picking: sel.size > 0, bulk: n > 1 || sel.size ? () => this.apSelBar() : undefined,
      side: `${this.apSettingsCard(a)}${this.apLogCard(a)}`,
    });
  }

  apSelBar() {
    const n = this.apSel.size, item = (mode, icon, label) => `<button type="button" class="menuitem" data-ap-bulk="${mode}"><ha-icon icon="${icon}"></ha-icon><span>${this.t(label, { n: this.formatNumber(n) })}</span></button>`;
    const menu = n ? `<details class="rowmenu actmenu"><summary class="btn primary">${this.t("actMenu")}<ha-icon icon="mdi:chevron-down"></ha-icon></summary><div class="menupop">${item("try", "mdi:refresh", "apTryNowN")}${item("resume", "mdi:play-circle-outline", "apEndN")}${item("never", "mdi:cancel", "apNeverN")}</div></details>` : "";
    return `<div class="toolbar${n ? "" : " nosel"}">${this.selTools("autopause", n, "data-ap-selclear", { attr: "data-ap-selall", label: this.t("selAllOfList", { count: this.formatNumber(this.autoPause.paused.length) }) })}<span class="toolgap"></span>${menu}</div>`;
  }

  apButton(attr, label, hint) { return `<button type="button" class="btn primary" ${attr}>${this.t(label)}</button>${hint ? `<p>${this.t(hint)}</p>` : ""}`; }

  apPausedPoint(p, a) {
    const id = this.esc(p.entry_id), name = this.apLabel(p), now = Date.now(), total = a.schedule.offsets.length, since = this.apSpan(now - Date.parse(p.since)), manual = p.reason === "manual", done = Math.min(p.done, total);
    const next = !p.exhausted && p.next ? this.t("apNext", { span: this.apSpan(Math.max(0, Date.parse(p.next) - now)) }) : "", cause = this.t(manual ? "apReasonManual" : "apReasonAuto", { n: this.formatNumber(p.failures || 0) });
    return {
      id: p.entry_id, level: p.exhausted ? "now" : "soon", order: p.exhausted ? 0 : 1, share: 0, kinds: [], icon: "mdi:pause-circle-outline", name, search: `${name} ${p.name || ""} ${p.domain}`, value: since, unit: this.t("apPaused"), figure: `${since} · ${this.t("apPaused")}`,
      line: this.esc([p.exhausted ? this.t("apExhausted") : next ? `${this.t("apTry", { n: Math.min(done + 1, total), total })}, ${next}` : "", manual ? cause : ""].filter(Boolean).join(" · ")),
      box: `<input type="checkbox" class="selbox" data-ap-sel="${id}" ${this.apSel?.has(p.entry_id) ? "checked" : ""} aria-label="${this.esc(name)}">`,
      menu: () => this.rowMenuHtml([["mdi:refresh", "apTryNow", `data-ap-try="${id}"`], ["mdi:play-circle-outline", "apEnd", `data-ap-end="${id}"`], ["mdi:cancel", "apNever", `data-ap-never="${id}"`]]),
      detail: () => ({
        what: this.t(manual ? "apnWhatManual" : "apnWhatAuto"), means: this.t(p.exhausted ? "apnMeansSpent" : "apnMeansPaused"), action: this.apButton(`data-ap-try="${id}"`, "apTryNow", "apnTryHint"),
        chart: `<div class="fxq"><h3>${this.t("apnTries")}</h3><div class="aptries" aria-hidden="true">${a.schedule.offsets.map((_, i) => `<i class="${i < done ? "miss" : i === done && next ? "next" : ""}"></i>`).join("")}</div><p>${this.esc([this.t("apnTried", { n: this.formatNumber(done), total: this.formatNumber(total) }), next].filter(Boolean).join(", "))}</p></div>`,
        facts: [[this.t("apLogWho"), this.apName(p.entry_id, p.name || p.domain)], [this.t("apnSince"), this.esc(this.formatDate(p.since))], [this.t("apnCause"), this.esc(cause)]],
      }),
    };
  }

  apServicePoint(c, a) {
    const id = this.esc(c.entry_id), name = this.apLabel(c), s = a.settings, bad = !c.excluded && c.state !== "loaded", tries = c.window || 0, share = s.attempts ? tries / s.attempts : 0, n = this.formatNumber(tries), limit = this.formatNumber(s.attempts), hours = s.hours;
    const count = bad && s.attempts ? this.t("apWindow", { n, limit, hours }) : "", state = this.entryStateLabel(c.state);
    return {
      id: c.entry_id, level: bad ? "soon" : "good", order: bad ? 2 : c.excluded ? 4 : 3, share, icon: `mdi:cloud-${bad ? "alert" : "check"}-outline`, name, search: `${name} ${c.name || ""} ${c.domain}`,
      kinds: [!c.excluded && (tries > 0 || bad) ? "failing" : "", c.excluded ? "never" : "", c.house_function ? "house" : ""].filter(Boolean),
      ...(c.excluded ? { tone: "mute", pill: this.t("apNeverPill") } : bad ? { pill: state } : { value: this.t("apRunning") }),
      line: this.esc([this.apSource(c), count, bad && !s.enabled ? this.t("apnAutoOff") : "", !bad && !c.excluded && tries ? this.tCount("apBack", tries, { hours }) : "", c.house_function ? this.t("apHousePill") : ""].filter(Boolean).join(" · ")),
      menu: () => this.rowMenuHtml([!c.excluded && this.apCanPause(c.entry_id) ? ["mdi:pause-circle-outline", "apSend", `data-ap-send="${id}"`] : null, c.excluded ? ["mdi:undo", "apAllow", `data-ap-allow="${id}"`] : ["mdi:cancel", "apNever", `data-ap-never="${id}"`]].filter(Boolean)),
      detail: () => ({
        what: bad ? this.t("apnWhatBad", { state: this.esc(state) }) : this.t(c.excluded ? "apnWhatNever" : "apnWhatRuns"),
        means: !bad ? "" : s.enabled && !(c.house_function && !s.house_functions) ? this.t("apnMeansBad", { limit, hours }) : this.t(s.enabled ? "apHouseHint" : "apnMeansOff"),
        action: c.excluded ? this.apButton(`data-ap-allow="${id}"`, "apAllow") : bad && this.apCanPause(c.entry_id) ? this.apButton(`data-ap-send="${id}"`, "apDo", "apnPauseHint") : "",
        chart: count ? `<div class="fxq"><h3>${this.t("apnUntil")}</h3>${this.wlBar(share * 100, "warn")}<p>${this.esc(count)}</p></div>` : "",
        facts: [[this.t("apLogWho"), this.apName(c.entry_id, c.name || c.domain)], [this.t("apFFailing"), bad ? "" : tries ? this.esc(this.tCount("apBack", tries, { hours })) : ""], [this.t("apHousePill"), c.house_function ? this.t("apHouseFn") : ""]],
      }),
    };
  }

  // The switch and its limits. The numbers fold away: they are set once.
  apSettingsCard(a) {
    const s = a.settings, box = (key, label, on) => `<input class="policyswitch" type="checkbox" role="switch" aria-label="${this.esc(this.t(label))}" data-ap-setting="${key}" ${on ? "checked" : ""}>`;
    const limits = this.fold("ap_settings", { tone: "mute", title: this.t("apnLimits"), sub: "" }, this.apLimits(s, Math.round(a.schedule.end_hours / 24)), false);
    return `<section class="panel apmore apset">${this.wlLine(this.t("apSwitch"), this.t("apSettingsSub", { a: s.attempts, h: s.hours }), box("enabled", "apSwitch", s.enabled))}${this.wlLine(this.t("apnHouse"), this.t("apHouseHint"), box("house_functions", "apHouse", s.house_functions))}${limits}</section>`;
  }

  apLogCard(a) {
    if (!a.log.length) return "";
    const rows = this.apLogAll ? a.log : a.log.slice(0, AP_LOG_FIRST), tone = { paused: "warn", back: "ok", exhausted: "red" };
    const more = a.log.length > AP_LOG_FIRST ? `<button type="button" class="fxall" data-ap-log aria-expanded="${Boolean(this.apLogAll)}">${this.t(this.apLogAll ? "historyLess" : "showAll")}<ha-icon icon="mdi:chevron-${this.apLogAll ? "up" : "down"}"></ha-icon></button>` : "";
    return this.wlCard(this.t("apnLog"), "", `${rows.map(l => this.wlLine(l[2] || this.t("apUnnamed"), this.formatDate(l[0]), `<span class="pill ${tone[l[1]] || "mute"}">${this.esc(this.t(`apLog_${l[1]}`))}</span>`)).join("")}${more}`);
  }
}

Object.assign(TEXT.de, {
  apnTitle: "Dienste, die Daten von außen holen", apnHint: "Was dauernd scheitert, wird pausiert und später wieder versucht", apnNow: "Kommt von selbst nicht wieder", apnSoon: "Pausiert oder startet nicht", apnGood: "Läuft oder wird nie pausiert",
  apnByHand: "Von Hand pausieren", apnNone: "Nichts ist pausiert.", apnAutoOff: "Die Automatik ist aus.", apnTries: "Versuche", apnTried: "{n} von {total} gescheitert", apnTryHint: "Klappt es, endet die Pause sofort.", apnPauseHint: "Housekeeper versucht es danach in Abständen wieder.",
  apnWhatAuto: "Die Einrichtung ist immer wieder gescheitert. Deshalb hat Housekeeper die Integration pausiert.", apnWhatManual: "Du hast die Integration von Hand pausiert.", apnMeansSpent: "Housekeeper versucht es nicht mehr von selbst. Sieh nach, ob es ein Update gibt oder sich beim Anbieter etwas geändert hat.", apnMeansPaused: "Ihre Werte fehlen so lange. Housekeeper versucht es von selbst wieder.",
  apnWhatBad: "Die Integration läuft nicht. Zustand: {state}.", apnWhatNever: "Diese Integration pausiert Housekeeper nie von selbst. Das hast du so festgelegt.", apnWhatRuns: "Die Integration läuft.", apnMeansBad: "Bei {limit} Fehlversuchen in {hours} Std. wird sie pausiert.", apnMeansOff: "Die Automatik ist aus. Du kannst sie von Hand pausieren.",
  apnSince: "Pausiert seit", apnCause: "Auslöser", apnUntil: "Bis zur Pause", apnLimits: "Grenzwerte", apnHouse: "Auch bei Hausfunktionen", apnLog: "Zuletzt passiert",
});
Object.assign(TEXT.en, {
  apnTitle: "Services that fetch data from outside", apnHint: "What keeps failing is paused and tried again later", apnNow: "Does not come back by itself", apnSoon: "Paused or does not start", apnGood: "Runs or is never paused",
  apnByHand: "Pause by hand", apnNone: "Nothing is paused.", apnAutoOff: "The automatic pause is off.", apnTries: "Tries", apnTried: "{n} of {total} failed", apnTryHint: "If it works, the pause ends at once.", apnPauseHint: "Housekeeper tries it again at intervals.",
  apnWhatAuto: "Setting it up failed again and again. That is why Housekeeper paused the integration.", apnWhatManual: "You paused the integration by hand.", apnMeansSpent: "Housekeeper no longer tries by itself. Check whether there is an update or something changed at the provider.", apnMeansPaused: "Its values are missing meanwhile. Housekeeper tries again by itself.",
  apnWhatBad: "The integration does not run. State: {state}.", apnWhatNever: "Housekeeper never pauses this integration by itself. That is what you chose.", apnWhatRuns: "The integration runs.", apnMeansBad: "At {limit} failed attempts within {hours} h it is paused.", apnMeansOff: "The automatic pause is off. You can pause it by hand.",
  apnSince: "Paused since", apnCause: "Cause", apnUntil: "Until the pause", apnLimits: "Limits", apnHouse: "Home functions too", apnLog: "What happened last",
});
