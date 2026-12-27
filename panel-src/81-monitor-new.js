// MonitorNewMixin: the home functions in the shared frame (33-worklist.js): what does not work now, and what it relies on.
// The former page, the form and the whole history of one function are in 81-monitor.js.
class MonitorNewMixin {
  monitorViewNew() {
    const all = this.monitorFunctions(), page = { id: "monitor", tab: "list", tabs: [], at: this.data?.meta?.scanned_at, scan: true };
    // A link names a state (the overview, an old address): it opens that level, once.
    if (this.monitorFilter) {
      this.wlLevel = { problem: "now", unverified: "soon" }[this.monitorFilter] || "good"; this.wlOpen = this.monitorFilter = ""; this._wlFor = "monitor|list";
      Object.assign(this.lvState("wl_monitor_list", "rank", "asc"), { q: "", f: {} });
    }
    const add = `<button type="button" class="btn" data-monitor-add><ha-icon icon="mdi:plus"></ha-icon>${this.t("monitorAdd")}</button>`;
    if (!all.length) return this.worklist({ ...page, headExtra: add, items: [], state: `<div class="emptymsg"><ha-icon icon="mdi:home-heart"></ha-icon>${this.t("monitorEmpty")}</div>` });
    const rank = { now: 0, soon: 1, good: 2 }, items = all.map(x => this.monitorPoint(x)).sort((a, b) => rank[a.level] - rank[b.level] || a.off - b.off || a.name.localeCompare(b.name, this.lang));
    const n = level => items.filter(item => item.level === level).length, bad = n("now"), open = n("soon");
    return this.worklist({
      ...page, items, headExtra: add, title: this.t("mfTitle"), hint: this.t("mfHint"),
      sub: bad ? this.tCount("monitorOverviewProblem", bad) : open ? this.tCount("monitorOverviewUnknown", open) : this.t("fxAllFine"),
      levels: { now: this.t("mfNow"), soon: this.t("mfSoon"), good: this.t("mfGood") },
      sorts: [{ key: "problem", label: "monitorColLastProblem", dir: "desc", get: item => item.last }],
      side: this.monitorSharedCard(all),
    });
  }

  monitorName(key) { return key ? this.findObject(key)?.name || (key.startsWith("config_entry:") && this.apPausedItem(key.slice(13))?.title) || key : ""; }

  monitorPoint(x) {
    const off = x.enabled === false || x.state === "disabled", unresolved = !off && x.incident_open && x.state === "unverified", level = off ? "good" : x.state === "problem" || x.incident_open ? "now" : x.state === "unverified" ? "soon" : "good";
    const key = unresolved ? x.last_problem_key : x.reason_key, reason = unresolved ? this.monitorReason(x.last_problem_reason) : this.apMonitorReason(key, x.reason), cause = [this.monitorName(key), reason].filter(Boolean).join(": ");
    const since = level === "now" && x.problem_since ? this.monitorDuration((Date.now() - Date.parse(x.problem_since)) / 1000) : "", last = x.last_problem_at ? Date.parse(x.last_problem_at) : 0;
    return {
      id: x.id, level, off, last, icon: "mdi:home-heart", name: x.name, search: [x.name, x.description, cause].join(" "),
      ...(off ? { tone: "mute", pill: this.t("mfOff") } : level === "now" && !since ? { pill: this.t("monitorProblem") } : level === "soon" ? { pill: this.t("monitorUnverified") } : {}),
      value: since || (level === "good" ? this.t("monitorOk") : ""), unit: since ? this.t("mfFor") : this.tCount("monitorHistObjects", x.members.length),
      line: this.esc(off ? this.t("mfOffLine") : level !== "good" ? cause : last ? `${this.t("monitorLastProblemLine")} ${this.agoText(x.last_problem_at)}` : this.t("mfNever")),
      menu: () => this.rowMenuHtml([["mdi:history", "mfHistory", `data-monitor-open="${this.esc(x.id)}"`], ["mdi:pencil-outline", "monitorEdit", `data-monitor-edit="${this.esc(x.id)}"`]]),
      detail: () => this.monitorPointDetail(x, { level, off, unresolved, key, reason, since }),
    };
  }

  monitorPointDetail(x, { level, off, unresolved, key, reason, since }) {
    const a = this.monitorLoaded(x)?.availability, vars = { name: this.esc(x.name), object: `<b>${this.esc(this.monitorName(key))}</b>`, reason: this.esc(reason) };
    const what = off ? "mfWhatOff" : unresolved ? "mfWhatUnresolved" : level === "now" ? "mfWhatProblem" : level === "soon" ? "mfWhatUnknown" : "mfWhatOk";
    const button = off ? [`data-monitor-edit="${this.esc(x.id)}"`, "monitorEdit"] : level !== "good" && this.findObject(key) ? [`data-object="${this.esc(key)}"`, "decOpenObject"] : null;
    const members = x.members.map(m => {
      const object = this.findObject(m.object_key), [tone, word] = { problem: ["red", "monitorProblem"], unverified: ["warn", "monitorUnverified"], disabled: ["mute", "monitorDisabled"] }[m.state] || ["ok", "monitorOk"];
      const sub = [m.state && m.state !== "ok" ? this.apMonitorReason(m.object_key, m.reason) : "", m.required ? "" : this.t("monitorAdditional"), ...(m.rules || []).map(rule => this.monitorRuleText(rule, object))].filter(Boolean).join(" · ");
      return this.wlLine(this.monitorName(m.object_key), sub, `<span class="pill ${tone}">${this.t(word)}</span>`, object ? `data-object="${this.esc(m.object_key)}"` : "");
    }).join("");
    const seen = a?.observed_seconds, share = seen ? this.sysPercent(Math.floor((a.ok_seconds / seen) * 1000) / 10) : "";
    return {
      figure: since ? `${since} ${this.t("mfFor")}` : "", what: [x.description ? this.esc(x.description) : "", this.t(key || !["mfWhatProblem", "mfWhatUnknown", "mfWhatUnresolved"].includes(what) ? what : "mfWhatBare", vars)],
      means: off ? "" : level === "now" ? this.t("mfMeansProblem", vars) : level === "soon" ? this.t("mfMeansUnknown") : "",
      action: button ? `<button type="button" class="btn primary" ${button[0]}>${this.t(button[1])}</button>` : "",
      chart: `<div class="fxq mfdays"><h3>${this.t("monitorAvail")}</h3>${seen ? this.monitorDays(a) : `<p>${this.t(a || this.monitorHistory[x.id].entries ? "monitorAvailNone" : "monitorHistoryLoading")}</p>`}</div>`,
      facts: [
        [this.t("monitorAvailOkDays", { days: a?.window_days }), share],
        [this.t("monitorAvailProblem"), a?.problem_seconds ? this.esc(`${this.monitorDuration(a.problem_seconds)}, ${this.t(a.incidents === 1 ? "monitorAvailIncidents" : "monitorAvailIncidentsN", { n: a.incidents })}`) : ""],
        [this.t("monitorAvailLongest"), a?.problem_seconds && a.incidents > 1 ? this.esc(this.monitorDuration(a.longest_seconds)) : ""],
        [this.t("monitorAvailUnknown"), a?.unknown_seconds ? this.esc(this.monitorDuration(a.unknown_seconds)) : ""],
        [this.t("mfNotify"), this.t(x.notify ? "setOn" : "setOff")],
      ],
      extra: members ? `<div class="fxq"><h3>${this.t("mfRelies")}</h3>${members}</div>` : "",
    };
  }

  // The objects that more than one function relies on, the most used first. A function that is off counts for nothing.
  monitorSharedCard(all) {
    const uses = new Map();
    for (const x of all) if (x.enabled !== false) for (const m of x.members) uses.set(m.object_key, [...(uses.get(m.object_key) || []), x.name]);
    const shared = [...uses].filter(([, names]) => names.length > 1).sort((a, b) => b[1].length - a[1].length || this.monitorName(a[0]).localeCompare(this.monitorName(b[0]), this.lang)).slice(0, 8);
    if (!shared.length) return "";
    return this.wlCard(this.t("mfShared"), this.t("mfSharedSub"), shared.map(([key, names]) => this.wlLine(this.monitorName(key), names.join(", "), `<span class="pill mute">${this.t("mfSharedN", { n: this.formatNumber(names.length) })}</span>`, this.findObject(key) ? `data-object="${this.esc(key)}"` : "")).join(""));
  }
}

Object.assign(TEXT.de, {
  mfTitle: "Was im Haus funktionieren muss", mfHint: "Fällt ein Teil davon aus, steht die Funktion oben", mfNow: "Funktioniert gerade nicht vollständig", mfSoon: "Stand nicht feststellbar", mfGood: "Kein Defekt bekannt oder ausgeschaltet",
  mfOff: "Überwachung aus", mfOffLine: "Wird nicht geprüft, bis du sie wieder einschaltest", mfFor: "beeinträchtigt", mfNever: "Bisher keine Störung bekannt", mfHistory: "Ganzer Verlauf", mfNotify: "Mitteilung bei Problemen", mfRelies: "Worauf sie sich verlässt",
  mfWhatProblem: "{object}: {reason}. „{name}“ arbeitet deshalb nicht vollständig.", mfWhatUnresolved: "Zuletzt belegt war {object}: {reason}. Ob das noch so ist, ließ sich beim letzten Scan nicht feststellen.", mfWhatUnknown: "{object}: {reason}. Housekeeper kann deshalb nicht sagen, ob „{name}“ funktioniert.", mfWhatBare: "{reason}", mfWhatOff: "Die Überwachung ist ausgeschaltet. Unter „Bearbeiten“ schaltest du sie wieder ein.", mfWhatOk: "Bei keinem Objekt, auf das es ankommt, ist ein Defekt bekannt.",
  mfMeansProblem: "Bis das behoben ist, kannst du dich auf „{name}“ nicht verlassen.", mfMeansUnknown: "Ein Ausfall ist damit nicht belegt. Nach dem nächsten vollständigen Scan steht der Stand wieder fest.",
  mfShared: "Daran hängt viel", mfSharedSub: "Fällt das aus, sind mehrere Funktionen betroffen", mfSharedN: "{n} Funktionen",
});
Object.assign(TEXT.en, {
  mfTitle: "What has to work in your home", mfHint: "If a part of it fails, the function is at the top", mfNow: "Does not work fully right now", mfSoon: "State cannot be told", mfGood: "No known fault or switched off",
  mfOff: "Not monitored", mfOffLine: "Not checked until you switch it on again", mfFor: "impaired", mfNever: "No fault known so far", mfHistory: "Whole history", mfNotify: "Notification for problems", mfRelies: "What it relies on",
  mfWhatProblem: "{object}: {reason}. That is why “{name}” does not work fully.", mfWhatUnresolved: "Last confirmed was {object}: {reason}. The last scan could not tell whether this is still so.", mfWhatUnknown: "{object}: {reason}. That is why Housekeeper cannot tell whether “{name}” works.", mfWhatBare: "{reason}", mfWhatOff: "Monitoring is switched off. “Edit” switches it on again.", mfWhatOk: "No object that matters here has a known fault.",
  mfMeansProblem: "Until this is fixed you cannot rely on “{name}”.", mfMeansUnknown: "This does not prove a failure. The next complete scan settles the state again.",
  mfShared: "Much depends on this", mfSharedSub: "If it fails, several functions are affected", mfSharedN: "{n} functions",
});
