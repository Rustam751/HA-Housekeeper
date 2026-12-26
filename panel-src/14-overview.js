// OverviewMixin: methods of the panel element, mixed into the class in 99-register.js.
Object.assign(TEXT.de, {
  ovNeeds: "{n} Dinge brauchen dich jetzt", ovNeeds1: "Eine Sache braucht dich jetzt", ovOf100: "von 100", ovChecked: "{n} Objekte geprüft", ovActBackup: "Backup prüfen", ovNextLine: "Nächster Termin: {what}, {when}",
  ovTodo: "Zu tun", ovTodoSub: "Das Wichtigste zuerst",
});
Object.assign(TEXT.en, {
  ovNeeds: "{n} things need you now", ovNeeds1: "One thing needs you now", ovOf100: "of 100", ovChecked: "{n} objects checked", ovActBackup: "Check the backup", ovNextLine: "Next date: {what}, {when}",
  ovTodo: "To do", ovTodoSub: "The most important first",
});
const OV_JOB_ROWS = 5; // rows of one group of the to-do card before "n more"

class OverviewMixin {
  // Hours since the last scan when it is clearly overdue for the configured interval, else null.
  staleScan() {
    const m = this.data?.meta;
    if (!m?.scanned_at) return null;
    const hours = (Date.now() - new Date(m.scanned_at).getTime()) / 3.6e6;
    const interval = Number(m.scan_interval_hours) || 0;
    if (!Number.isFinite(hours)) return null;
    if (interval > 0 ? hours > interval * 1.5 + 1 : hours > 24 * 7) return { hours: Math.round(hours), interval };
    return null;
  }

  // Shown while the backend treats scans as preliminary because Home Assistant is still starting: the step it is in,
  // the time left of the warm-up and, once that is over, the progress of the final scan.
  warmupBanner() {
    if (!this.data?.meta?.preliminary) return "";
    return `<div class="panel u-mb14 wmx" data-warmup>${this.warmupInner()}</div>`;
  }

  // Said once per browser: outages are graded by how long they last, and only medium and high show on the overview.
  levelsBanner() {
    let seen = false;
    try { seen = globalThis.localStorage?.getItem("ha_housekeeper.levels_hint_urgency") === "1"; } catch (_) { seen = false; }
    if (seen || this.data?.meta?.preliminary) return "";
    return `<div class="panel u-mb14" data-levels-hint><div class="row levelsrow"><span class="tile mute"><ha-icon icon="mdi:stairs-up"></ha-icon></span><span class="row-text"><strong>${this.t("levelsHintTitle")}</strong><small>${this.t("levelsHintText")}</small></span><span class="levelsbtns"><button class="btn" data-levels-go>${this.t("levelsHintSettings")}</button><button class="btn quiet" data-levels-ok>${this.t("levelsHintOk")}</button></span></div></div>`;
  }

  // A scan that failed, or none that succeeded for a long time: the counts shown then come from an older scan.
  healthBanner() {
    const h = this.data?.meta?.scan_health;
    if (!h || !["failed", "stale"].includes(h.state)) return "";
    const last = h.last_success_at ? this.formatDate(h.last_success_at) : "–";
    const text = h.state === "failed" ? this.t("healthFailed", { phase: h.failed_phase || "–", last }) : this.t("healthStale", { last });
    const more = h.state === "failed" ? [this.t("healthTries", { n: h.consecutive_failures }), h.error].filter(Boolean).join(" · ") : this.t("healthStaleHint");
    return `<div class="panel u-mb14" data-scan-health><div class="row"><span class="tile ${h.state === "failed" ? "red" : "warn"}"><ha-icon icon="mdi:heart-broken-outline"></ha-icon></span><span class="row-text"><strong>${this.esc(text)}</strong><small class="u-m0">${this.esc(more)}</small></span></div></div>`;
  }

  // The card of the start notice: the four steps, progress and time side by side, one line of names or advice.
  warmupInner() {
    const w = this._warm || {}, st = this.scanStatus;
    const left = w.until ? Math.max(0, Math.round((w.until - Date.now()) / 1000)) : 0;
    // The wait is as long as the most that was left when the box first drew: the bar fills from there.
    w.maxLeft = Math.max(w.maxLeft || 0, left);
    const clock = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} ${this.t("warmupMin")}`;
    const bar = (frac, tone = "") => `<span class="wbar"><i class="${tone}" style="width:${Math.round(Math.min(1, Math.max(0, frac)) * 100)}%"></i></span>`;
    const pair = (label, value, frac, tone) => `<div><div class="wcap"><span>${label}</span><span>${value}</span></div>${bar(frac, tone)}</div>`;
    const head = `<div class="wtop"><ha-icon icon="mdi:timer-sand"></ha-icon><strong>${this.t("warmupTitle")}</strong></div>`;
    if (!w.known && !w.booting) return `<div class="wph" style="--wt:-${Date.now() % 2000}ms">${head}<div class="wline">${this.t("warmupAsking")}</div></div>`;
    const scanning = !w.booting && !left;
    const at = w.booting ? 0 : scanning ? 3 : w.settling ? 2 : 1;
    const steps = ["warmupS1", "warmupS2", "warmupS3", "warmupS4"].map((k, n) => `<li class="${n < at ? "done" : n === at ? "on" : ""}"><i>${n < at ? "✓" : ""}</i>${this.t(k)}</li>`).join("");
    const total = w.total || 0, done = Math.min(w.done || 0, total);
    let body = "", line = "";
    if (w.booting) {
      // The server says how long Home Assistant has been loading; the clock runs on from there between two answers.
      const since = Number.isFinite(w.bootSeconds) ? `<span>${this.esc(this.t("warmupSince", { x: clock(w.bootSeconds + Math.round((Date.now() - w.bootAt) / 1000)) }))}</span>` : "";
      body = `<div class="wduo"><div><div class="wcap"><span>${this.t("warmupBooting")}</span>${since}</div><span class="wbar ind"><i></i></span></div><div></div></div>`; line = this.t("warmupBootLine");
    }
    else if (scanning) {
      const order = ["registries", "devices", "automations", "finalizing"], phase = st?.running ? order.indexOf(st.phase) : -1;
      const percent = st?.running ? st.progress : 0;
      body = `<div class="wduo">${pair(`${this.t(phase >= 0 ? `warmupPhase_${order[phase]}` : "warmupPhase_start")}${phase >= 0 ? ` <b>${phase + 1}/${order.length}</b>` : ""}`, `${percent} %`, percent / 100)}<div></div></div>`;
      line = this.t("warmupAfter");
    } else {
      // The first few names; a click unfolds the rest (the box is redrawn every second, so the click is caught on the box, see 90-panel.js).
      const all = w.names || [], shown = this._warmAll ? all : all.slice(0, WARMUP_NAMES_SHOWN);
      const names = shown.map(n => `<span class="pill">${this.esc(n)}</span>`).join("");
      const toggle = all.length > WARMUP_NAMES_SHOWN ? ` <button type="button" class="link" data-warm-all>${this.esc(this._warmAll ? this.t("warmupFewer") : `+${all.length - WARMUP_NAMES_SHOWN}`)}</button>` : "";
      const more = toggle + ((w.pending || 0) > all.length ? ` +${w.pending - all.length}` : "");
      // Once nothing is loading any more, what is still not set up will not be (it fails or waits for something else): the bar is full.
      const loaded = w.settling ? this.t("warmupLoadedAll", { done: this.formatNumber(done) }) : this.t("warmupLoaded", { done: this.formatNumber(done), total: this.formatNumber(total) });
      body = `<div class="wduo">${pair(loaded, w.settling ? "100 %" : total ? `${Math.round((done / total) * 100)} %` : "", w.settling ? 1 : total ? done / total : 0, w.settling ? "g" : "")}${w.settling ? pair(this.t("warmupBuffer"), `<b>${clock(left)}</b>`, 1 - left / 60) : pair(this.t("warmupWait"), `<b>${clock(left)}</b>`, 1 - left / (w.maxLeft || 300))}</div>`;
      line = w.settling
        ? ((w.pending || 0) > 0 ? this.t("warmupBlip", { name: this.esc((w.names || [])[0] || "") }) : this.t("warmupLocked"))
        : `${names ? `${this.t("warmupNames")} ${names}${more} · ` : ""}${this.t("warmupLocked")} ${this.t("warmupEarly")}`;
    }
    // The notice is redrawn every second; the offset keeps the animations in step with the clock instead of restarting.
    return `<div class="wph" style="--wt:-${Date.now() % 2000}ms">${head}<ol class="wtr">${steps}</ol>${body}<div class="wline">${line}</div></div>`;
  }

  // Counts the warm-up down in the banner without rebuilding the page; every few seconds the backend is asked for the step.
  startWarmupTicker(meta) {
    this._warm = { booting: Boolean(meta.warmup_booting), until: Date.now() + (Number(meta.warmup_seconds_left) || 0) * 1000, pending: 0, settling: false, known: false };
    if (this._warmTick) return;
    let n = 0, asking = false;
    const draw = () => { const box = this.shadowRoot?.querySelector?.("[data-warmup]"); if (box) box.innerHTML = this.warmupInner(); };
    const ask = async () => {
      if (asking || this._gone || !this._hass) return;
      asking = true;
      try {
        const s = await this._hass.callWS({ type: "ha_housekeeper/status" });
        this.scanStatus = s;
        const w = s.warmup || {};
        this._warm = { ...this._warm, booting: Boolean(w.booting), bootSeconds: Number.isFinite(w.boot_seconds) ? w.boot_seconds : null, bootAt: Date.now(), until: Date.now() + (Number(w.seconds_left) || 0) * 1000, pending: Number(w.pending) || 0, settling: Boolean(w.settling), names: w.names || [], done: Number(w.done) || 0, total: Number(w.total) || 0, known: true };
        draw();
        // The final scan is in: take it at once, the notice goes away by itself.
        if (w.preliminary === false && !s.running && !this.busy) { this.stopWarmupTicker(); await this.load(false); this.toast?.(`${this.t("warmupDoneToast")}${await this.startToastNote()}`, false, 30000); }
      } catch (_) { /* the next tick asks again */ } finally { asking = false; }
    };
    ask();
    this._warmTick = window.setInterval(() => {
      if (this._gone || !this.data?.meta?.preliminary) { this.stopWarmupTicker(); return; }
      if (++n % 3 === 0) ask();
      draw();
    }, 1000);
  }

  // What the start took, for the toast that ends the notice: the whole start and the slowest integration; empty when it is not known.
  async startToastNote() {
    try {
      const result = await this._hass.callWS({ type: "ha_housekeeper/starts" });
      this.sysState("starts").data = result;
      const last = result?.starts?.[0];
      if (!last || !Number.isFinite(last.boot_s) || Date.now() - Date.parse(last.at) > 15 * 60 * 1000) return "";
      const slow = this.startSlowest(last);
      const parts = [this.t("warmupDoneTook", { x: this.startClock(last.boot_s) }), slow ? this.t("warmupDoneSlow", { name: this.startName(slow), s: this.startSeconds(slow.seconds) }) : ""];
      return ` ${parts.filter(Boolean).join(", ")}.`;
    } catch (_) { return ""; }
  }

  stopWarmupTicker() {
    if (this._warmTick) window.clearInterval(this._warmTick);
    this._warmTick = null;
    this._warm = null;
    this._warmAll = false;
  }

  // What to do now, most urgent first: outages (integrations and devices that are down) and new critical findings, then an
  // overdue scan and the backup, then removals that are ready. Rows without data are left out.
  todoItems() {
    const items = [], m = this.data.meta;
    const monitored = (this.monitorFunctions?.() || []).filter(item => item.enabled !== false);
    const impaired = monitored.filter(item => item.state === "problem" || item.incident_open);
    const uncertain = monitored.filter(item => item.state === "unverified" && !item.incident_open);
    if (impaired.length) {
      const first = impaired[0], key = first.state === "unverified" ? first.last_problem_key : first.reason_key, object = key ? this.findObject(key) : null;
      const uncovered = impaired.some(item => !(this.data.findings || []).some(f => !f.ignored && this.findingKey(f) === (item.state === "unverified" ? item.last_problem_key : item.reason_key)));
      items.push({ key: "monitor_problem", area: uncovered ? "state" : "findings", tone: "red", icon: "mdi:home-alert-outline", text: this.tCount("monitorOverviewProblem", impaired.length), hintText: `${first.name} · ${first.incident_open && first.state === "unverified" ? `${this.t("monitorOverviewUnresolved")}: ${this.monitorReason(first.last_problem_reason)}` : [object?.name || key, this.apMonitorReason(first.reason_key, first.reason)].filter(Boolean).join(" · ")} · ${this.t("monitorFindingAt", { date: this.formatDate(first.scanned_at) })}`, view: "monitor", filter: "problem" });
    }
    if (uncertain.length) items.push({ key: "monitor_unknown", area: "state", tone: "warn", icon: "mdi:home-question-outline", text: this.tCount("monitorOverviewUnknown", uncertain.length), hintText: uncertain[0].last_verified_at ? this.t("monitorLastVerified", { date: this.formatDate(uncertain[0].last_verified_at) }) : this.t("monitorNeverVerified"), view: "monitor", filter: "unverified" });
    const reauth = this.reauthFindings();
    if (reauth.length) {
      const names = reauth.map(f => this.findObject(`config_entry:${f.object_id}`)?.name || f.object_id);
      // The follow-ups are not named: the jump shows the requests for a login, not what hangs below them.
      items.push({ key: "reauth", area: "findings", tone: "red", icon: "mdi:key-alert-outline", text: reauth.length === 1 ? this.t("todoReauthOne", { name: names[0] }) : this.t("todoReauthMany", { n: reauth.length }), hintText: reauth.length > 1 ? names.slice(0, 3).join(", ") + (names.length > 3 ? ", …" : "") : this.t("secSumReauthSub"), pill: this.t("todoReauthPill"), view: "findingsNav", filter: "config_entry.reauth" });
    }
    const hacsGone = this.data.meta?.hacs_removed || [];
    if (hacsGone.length) items.push({ key: "hacs_removed", area: "care", tone: "warn", icon: "mdi:store-alert-outline", text: hacsGone.length === 1 ? this.t("hacsTodoOne", { name: hacsGone[0].name || hacsGone[0].id }) : this.t("hacsTodoMany", { n: hacsGone.length }), hintText: [hacsGone.length > 1 ? hacsGone.slice(0, 3).map(r => r.name || r.id).join(", ") + (hacsGone.length > 3 ? ", …" : "") : hacsGone[0].reason, this.t("hacsTodoHint")].filter(Boolean).join(" · "), pill: this.t("hacsTodoPill"), jump: 'data-jump="components" data-jump-tab="hacs" data-jump-lf="hacsrepos|state|removed"' });
    this.ensurePreflight();
    const updates = this.preflight?.state?.updates || [];
    if (updates.length) items.push({ key: "updates", area: "care", tone: "warn", icon: "mdi:package-up", text: this.t(updates.length === 1 ? "todoUpdates_1" : "todoUpdates_n", { n: this.formatNumber(updates.length) }), hintText: updates.slice(0, 3).map(u => u.name).join(", ") + (updates.length > 3 ? ", …" : ""), jump: 'data-jump="maintenance" data-jump-tab="updates"' });
    const aiPlans = this.aiProposalsTodo();
    if (aiPlans) items.push(aiPlans);
    // Urgent is an outage to look at now (something critical or active hangs on it); "when you get to it" is open.
    const urgent = this.countedOutages("high"), other = this.countedOutages("medium");
    if (urgent.length) items.push({ key: "outages", area: "findings", tone: "red", icon: "mdi:source-branch", label: "actOutages", hintText: this.outagesHint(urgent), count: urgent.length, jump: 'data-jump="findingsNav" data-filter="" data-jump-outages="high"' });
    if (other.length) items.push({ key: "outages_open", area: "findings", tone: "warn", icon: "mdi:source-branch", label: "actOutagesOpen", hintText: this.outagesHint(other), count: other.length, jump: 'data-jump="findingsNav" data-filter="" data-jump-outages="medium"' });
    // A missing target is no outage: its callers are jobs of the topic Broken references, "Fix all n" is at the target.
    const targets = this.countedTargets();
    if (targets.length) items.push({ key: "missing_targets", area: "findings", tone: "warn", icon: "mdi:link-variant-off", label: "actMissingTargets", hintText: this.outagesHint(targets), count: targets.length, jump: 'data-jump="findingsNav" data-filter="topic:broken_references"' });
    // Each row lands on what it counts: one plan with a setback opens itself, several the journal filtered to them.
    const regressions = this.data.regressions || [];
    if (regressions.length) items.push({ key: "followup", area: "findings", tone: "red", icon: "mdi:history", label: "actFollowup", hint: "actFollowupHint", count: regressions.length, jump: regressions.length === 1 ? `data-plan-open="${this.esc(regressions[0].plan_id)}"` : 'data-jump="journal" data-jump-tab="plans" data-jump-lf="journal|follow|regression"' });
    const due = (this.data.reminders || []).filter(r => r.state === "due").length;
    if (due) items.push({ key: "reminders", area: "care", tone: "warn", icon: "mdi:wrench-clock", label: "actReminders", hint: "actRemindersHint", count: due, jump: 'data-jump="reminders" data-jump-lf="reminders|state|due"' });
    // A missed criterion is a finding of its automation: counted and shown as those findings, hidden ones left out.
    const missed = (this.data.findings || []).filter(f => f.rule_id === "automation.goal_missed" && !f.ignored).length;
    if (missed) items.push({ key: "criteria", area: "care", tone: "warn", icon: "mdi:target", label: "actCriteria", hint: "actCriteriaHint", count: missed, jump: 'data-jump="findingsNav" data-filter="automation.goal_missed"' });
    // A nearly full disk, from the light read of the overview; red from 90 % takes points off the ring like any urgent topic.
    this.ensureSysLight();
    const disk = this.sysLight?.disk;
    if (disk?.percent >= SYS_WARN_PERCENT) {
      const tone = disk.percent >= SYS_RED_PERCENT ? "red" : "warn";
      items.push({ key: "disk", area: "state", tone, icon: "mdi:harddisk", label: tone === "red" ? "todoDiskFull" : "todoDiskNear", hintText: this.t("todoDiskHint", { pct: this.sysPercent(disk.percent), free: this.formatBytes(disk.free ?? 0) }), view: "storage" });
    }
    const stale = this.staleScan();
    if (stale) {
      const age = stale.hours >= 48 ? this.tCount("daysValue", Math.round(stale.hours / 24)) : `${stale.hours} h`;
      items.push({ key: "stale", area: "state", tone: "warn", icon: "mdi:clock-alert-outline", text: stale.interval > 0 ? this.t("staleScan", { age, hours: stale.interval }) : this.t("staleScanManual", { age }), scan: true });
    }
    // Only real problems are listed; notes such as "emergency kit not confirmed" stay on the Maintenance card.
    const problems = this.backup?.available && this.backup.overall === "problem" ? this.backup.checks.filter(c => c.level === "problem") : [];
    const dbProblems = this.dbHealth?.available ? this.dbHealth.findings.filter(f => f.level === "problem") : [];
    if (dbProblems.length) items.push({ key: "db", area: "state", tone: "red", icon: "mdi:database-alert-outline", label: "todoDbProblem", hintText: dbProblems.map(f => this.t(`dbKind_${f.kind}`)).join(", "), view: "recorder" });
    if (problems.length) items.push({ key: "backup", area: "state", tone: "red", icon: "mdi:backup-restore", label: "todoBackupProblem", count: problems.length, hintText: problems.map(c => this.t(`bh_${c.id}`)).join(", "), jump: 'data-jump="maintenance" data-jump-tab="backup"' });
    const limit = m.quarantine_days ?? 14;
    const ready = (this.data.quarantine || []).filter(q => this.daysSince(q.since) >= limit).length;
    if (ready) items.push({ key: "quarantine", area: "care", tone: "warn", icon: "mdi:archive-clock-outline", label: "actQuarantine", hint: "actQuarantineHint", count: ready, jump: 'data-jump="cleanup" data-jump-tab="quarantine" data-jump-lf="cleanup|readiness|ready"' });
    this.ensureGoals();
    this.ensurePolicies(); // the menu counts need both
    for (const g of (this.goals?.goals || []).filter(x => x.state === "missed")) {
      items.push({ key: `goal_${g.id}`, area: "care", tone: "warn", icon: "mdi:target", text: this.goalName(g.id), hintText: `${this.goalNow(g)} · ${g.limit === 0 && g.unit === "count" ? this.t("goalAllowedNone") : this.t("goalAllowed", { limit: this.goalAmount(g, g.limit) })}`, pill: this.t("goalMissedPill"), view: GOAL_JUMPS[g.id]?.view || "policies", jump: this.goalJump(g.id) });
    }
    const rulesDue = this.data?.meta?.exception_rules_due || 0;
    if (rulesDue) items.push({ key: "rules_due", area: "care", tone: "warn", icon: "mdi:calendar-alert-outline", label: "excTodoDue", hint: "excTodoHint", count: rulesDue, jump: 'data-jump="exceptions" data-jump-tab="rules"' });
    this.ensureAutoPause();
    items.push(...this.apTodoItems(), ...this.serrTodoItems());
    return items;
  }

  // The open requests for a new login: one pinned row of the to-do card, so that the entries of the list leave them out.
  reauthFindings() { return (this.data?.findings || []).filter(f => f.rule_id === "config_entry.reauth" && !f.ignored); }

  // Quarantined objects whose waiting time is over.
  readyQuarantine() {
    const limit = this.data?.meta?.quarantine_days ?? 14;
    return (this.data?.quarantine || []).filter(q => this.daysSince(q.since) >= limit).length;
  }

  // The foot of the to-do card: how many goals are met and where the limits are set, and what changed since the last visit.
  todoFoot() {
    const r = this.goals, visit = this.sinceVisitLine();
    const goals = r?.goals?.length ? `<small>${this.goalsLine()} · <button class="link" data-goals-settings>${this.t("goalsAdjust")}</button></small>` : "";
    const last = this.monitorLastProblemLine();
    return goals || visit || last ? `<div class="pad todofoot">${goals}${last}${visit}</div>` : "";
  }

  // Not a to-do: which monitored function was impaired last, while none is now. It does not count for the health ring.
  monitorLastProblemLine() {
    const items = (this.monitorFunctions?.() || []).filter(item => item.enabled !== false);
    if (items.some(item => item.state === "problem" || item.incident_open)) return "";
    const last = items.filter(item => item.last_problem_at).sort((a, b) => b.last_problem_at.localeCompare(a.last_problem_at))[0];
    return last ? `<small>${this.t("monitorLastProblemLine")}: <button class="link" data-monitor-last="${this.esc(last.id)}">${this.esc(last.name)}</button> · ${this.agoText(last.last_problem_at)}</small>` : "";
  }

  // The rows of the to-do card in the three groups the headline names: urgent (red), open (the rest outside maintenance)
  // and maintenance. Every row is counted once, so the headline and the card add up.
  todoGroups(items = this.todoItems()) {
    const red = items.filter(i => i.tone === "red").sort((a, b) => (b.key === "monitor_problem") - (a.key === "monitor_problem"));
    return { red, open: items.filter(i => i.tone !== "red" && i.area !== "care"), care: items.filter(i => i.tone !== "red" && i.area === "care") };
  }

  todoName(it) { return `${it.text || this.t(it.label)}${it.count !== undefined ? ` (${this.formatNumber(it.count)})` : ""}`; }

  // The names of the urgent rows: one or two in full, more as the first and a number. Each is a button to its row.
  statusNames(jobs) {
    const name = j => `<button type="button" class="headlink" data-todo-go="${this.esc(j.key)}" title="${this.esc(this.t("statusTasksJump"))}">${this.esc(j.name)}</button>`;
    if (jobs.length < 2) return jobs.map(name).join("");
    return jobs.length === 2 ? this.t("statusAnd", { a: name(jobs[0]), b: name(jobs[1]) }) : this.t("statusMoreUrgent", { first: name(jobs[0]), n: this.formatNumber(jobs.length - 1) });
  }

  // The rows of the to-do card. What to look at now and when you get to it stands one by one, so the rows that only count
  // outages and missing targets are left out here; the ring and the sensors still use them.
  ovJobs() {
    const groups = this.todoGroups(), pinned = new Set(this.reauthFindings().map(f => f.object_id));
    const own = items => items.filter(i => !["outages", "outages_open", "missing_targets"].includes(i.key)).map(item => ({ key: item.key, name: this.todoName(item), item }));
    const entries = this.findingEntries().filter(e => !(pinned.has(e.finding?.object_id) && e.finding?.rule_id === "config_entry.reauth") && !(e.cause?.kind === "integration_down" && pinned.has(e.cause.object_id)) && !(e.finding?.rule_id === "config_entry.not_loaded" && this.apPausedItem(e.finding.object_id)) && e.finding?.rule_id !== "automation.goal_missed");
    const at = level => entries.filter(e => this.levelOf(e.cause || e.finding) === level).map(entry => ({ key: entry.cause ? `cause:${entry.cause.id}` : `finding:${entry.finding.key || this.findingKey(entry.finding)}`, name: entry.cause ? entry.cause.name : this.findingRowContent(entry.finding).title, entry }));
    return { now: [...own(groups.red), ...at("now")], soon: [...own(groups.open), ...at("soon")], care: own(groups.care) };
  }

  ovEntry(entry, chip = false) { return entry.cause ? this.overviewCause(entry.cause, chip) : this.overviewFinding(entry.finding, chip); }

  // The answer first: does something need you, what, and the way there. The ring stands beside it; its colour follows the sentence.
  verdictCard(jobs, health, next) {
    const n = jobs.now.length, tone = n ? "red" : jobs.soon.length || health.tone === "warn" ? "warn" : "ok", first = jobs.now[0];
    const rest = [jobs.soon.length ? this.t("statusPartOpen", { n: this.formatNumber(jobs.soon.length) }) : "", jobs.care.length ? this.t("statusPartCare", { n: this.formatNumber(jobs.care.length) }) : ""].filter(Boolean).join(this.t("statusJoin"));
    const line = n ? [this.statusNames(jobs.now), rest ? this.esc(this.t("statusAlso", { what: rest })) : ""].filter(Boolean).join(" · ") : [this.esc(rest), next ? this.esc(this.t("ovNextLine", { what: next.text, when: this.ovWhen(next.at) })) : ""].filter(Boolean).join(" · ");
    const target = first?.item ? this.todoTarget(first.item) : first ? `data-todo-go="${this.esc(first.key)}"` : "";
    const act = !first || first.item?.scan ? "" : `<button type="button" class="btn primary" ${target}>${this.t({ backup: "ovActBackup", reauth: "todoReauthPill" }[first.key] || "ovLook")}</button>`;
    const scanned = this.data.meta.scanned_at, busy = this.busy || this.cleanupRunning();
    const label = `${this.t(health.label)} · ${this.t("pointsOf100", { n: this.formatNumber(health.percent) })} · ${this.t("healthWhy")}`;
    return `<section class="ovverdict ${tone}"><button type="button" class="ovring" style="--p:${health.percent}" data-health-why aria-expanded="${Boolean(this.healthWhy)}" aria-label="${this.esc(label)}" title="${this.esc(this.t("healthTip", { affected: health.affected, base: health.base }))}"><span><b>${Math.floor(health.percent)}</b><small>${this.t("ovOf100")}</small></span><i><ha-icon icon="mdi:${tone === "red" ? "exclamation-thick" : tone === "warn" ? "eye-outline" : "check-bold"}"></ha-icon></i></button>
      <div class="ovsay"><h1>${this.esc(n ? this.tCount("ovNeeds", n) : this.t(tone === "warn" ? "statusNothingUrgent" : "statusAllGood"))}</h1>${line ? `<p>${line}</p>` : ""}<p class="ovmeta"><button type="button" class="link" data-jump="inventory" data-status="" data-type="${RATED_TYPE}">${this.esc(this.t("ovChecked", { n: this.formatNumber(health.base) }))}</button>${scanned ? ` · <span title="${this.esc(this.formatDate(scanned))}">${this.esc(this.t("lastScanAgo", { ago: this.agoText(scanned) }))}</span>` : ""}</p></div>
      <div class="ovact">${act}<button type="button" class="btn${act ? "" : " primary"}" data-action="scan" ${busy ? 'disabled aria-busy="true"' : ""} title="${this.esc(this.t("scanHint"))}">${this.scanButtonInner()}</button></div></section>${this.healthWhy ? this.healthWhyCard(health) : ""}`;
  }

  // The calculation behind the ring: the rated objects, minus the weight of each object with a finding, by its worst level,
  // scaled to 100 points.
  healthWhyCard(health) {
    const row = (label, value, cls = "") => `<div class="row ${cls}"><span>${label}</span><span>${value}</span></div>`;
    const lines = [row(this.t("whyStart"), this.formatNumber(health.base))];
    for (const l of health.lines) {
      const label = `<button type="button" class="link" data-why-level="${l.level}" title="${this.esc(this.t("whyOpenLevel"))}">${this.tCount("whyLevel", l.n, { level: this.t(`level_${l.level}`), weight: this.t(`whyWeight_${l.level}`) })}</button>`;
      lines.push(row(label, l.points ? `− ${this.formatNumber(l.points)}` : "0", l.points ? "minus" : "minus mute"));
    }
    lines.push(row(this.t("whyTotal"), health.load ? `− ${this.formatNumber(health.load)}` : "0", "total"));
    lines.push(row(this.t("whyShare"), this.t("pointsOf100", { n: this.formatNumber(health.percent) })));
    const groups = [["red", "level_now"], ["open", "level_soon"], ["care", "group_care"]].map(([g, label]) => `<p><b class="why-${g}">${this.t(label)}</b> ${this.t(`whyGroup_${g}`)}</p>`).join("");
    return `<div class="healthwhy" role="region" aria-label="${this.esc(this.t("healthWhy"))}"><div class="whygroups"><strong>${this.t("whyHeadTitle")}</strong>${groups}</div><strong>${this.t("whyRingTitle")}</strong><small>${this.t("whyRingIntro")}</small>${lines.join("")}<small>${this.t("whyNote")}</small></div>`;
  }

  // A number with its noun, so that the rows count what they say: "8 integrations".
  todoCount(it) {
    const unit = ({ outages: "outages", followup: "followup", reminders: "reminders", criteria: "criteria", critical: "critical", backup: "backup", quarantine: "quarantine" })[it.key];
    return unit ? `${this.formatNumber(it.count)} ${this.t(`unit_${unit}_${it.count === 1 ? "1" : "n"}`)}` : this.formatNumber(it.count);
  }

  // Where a row of the to-do card leads.
  todoTarget(it) {
    return it.jump || `data-jump="${it.view}"${it.filter !== undefined ? ` data-filter="${it.filter}"` : ""}${it.type ? ` data-type="${it.type}"` : ""}${it.status ? ` data-status="${it.status}"` : ""}`;
  }

  // What to do, the most important first: now, when you get to it, and maintenance (never urgent, folded while something
  // else is open). Long groups end in a link to the rest; with nothing to do there is no card.
  todoCard(jobs = this.ovJobs(), notes = "") {
    if (!jobs.now.length && !jobs.soon.length && !jobs.care.length) return "";
    const itemRow = it => {
      const inner = `<span class="tile ${it.tone}"><ha-icon icon="${it.icon}"></ha-icon></span><span class="row-text"><strong>${this.esc(it.text || this.t(it.label))}</strong>${it.hint || it.hintText ? `<small>${this.esc(it.hintText || this.t(it.hint))}</small>` : ""}</span>`;
      if (it.scan) return `<div class="row todo" data-todo="${it.key}">${inner}<button class="btn" data-action="scan">${this.t("scan")}</button></div>`;
      const pill = it.count !== undefined ? this.todoCount(it) : it.pill;
      return `<button class="row todo" data-todo="${it.key}" ${this.todoTarget(it)}>${inner}${pill ? `<span class="pill ${it.tone}">${this.esc(pill)}</span>` : ""}</button>`;
    };
    const row = (j, tone) => (j.item ? itemRow(j.item) : `<div class="ovjob ${tone}" data-todo="${this.esc(j.key)}" tabindex="-1">${this.ovEntry(j.entry)}</div>`);
    const more = list => (list.length > OV_JOB_ROWS ? `<button type="button" class="row ovmore" data-jump="findingsNav" data-filter="">${this.esc(this.t("ovBatMore", { n: this.formatNumber(list.length - OV_JOB_ROWS) }))}<ha-icon icon="mdi:chevron-right"></ha-icon></button>` : "");
    const group = (list, tone, label) => (list.length ? `<h3 class="foldhd todogrp ${tone === "red" ? "red" : "open"}">${this.t(label)} <span class="pill ${tone}">${this.formatNumber(list.length)}</span></h3>${list.slice(0, OV_JOB_ROWS).map(j => row(j, tone)).join("")}${more(list)}` : "");
    const urgent = jobs.now.length + jobs.soon.length, open = this.foldOpen("todo_care", !urgent);
    const care = jobs.care.length ? `<h3 class="foldhd todogrp care"><button type="button" class="todofold" data-fold="todo_care" aria-expanded="${open}"><ha-icon icon="mdi:chevron-${open ? "down" : "right"}"></ha-icon>${this.t("areaCare")} <span class="pill warn">${this.formatNumber(jobs.care.length)}</span><small>${this.t("areaCareSub")}</small></button></h3>${open ? jobs.care.map(j => row(j, "warn")).join("") : ""}` : "";
    const all = `<button class="link" data-jump="findingsNav">${this.t("allFindings")} (${this.formatNumber(this.entryTotal())}) <ha-icon icon="mdi:chevron-right"></ha-icon></button>`;
    return `<section class="panel ovtodo" aria-labelledby="hk-todo" id="hk-todo-card" tabindex="-1"><div class="panelhead"><div><h2 id="hk-todo">${this.t("ovTodo")}</h2><p>${this.t("ovTodoSub")}</p></div>${all}</div>${group(jobs.now, "red", "level_now")}${group(jobs.soon, "warn", "level_soon")}${care}${notes}</section>`;
  }

  // The comparison with the previous scan is fetched once per data set; the overview shows it when it is there.
  ensureTrend() {
    if (this._trendFor === this.data || !this._hass?.callWS) return;
    this._trendFor = this.data;
    this.loadTrend(this.data);
  }

  async loadTrend(data) {
    try {
      const result = await this._hass.callWS({ type: "ha_housekeeper/compare", baseline: "previous" });
      if (this.data !== data) return;
      this.trend = result?.available === true ? result : null;
      this.render(); // the status number counts new critical findings, in every view
    } catch (_) { if (this.data === data) this.trend = null; }
  }

  // What changed since the last visit of this browser: new and gone findings against the state kept then.
  sinceVisit() {
    if (this._visit !== undefined) return this._visit;
    this._visit = null;
    const keys = this.data.findings.filter(f => !f.ignored && !this.isQuiet(f)).map(f => this.findingKey(f));
    let saved = null;
    try { saved = JSON.parse(globalThis.localStorage?.getItem("ha_housekeeper.visit") || "null"); } catch (_) { saved = null; }
    const now = Date.now();
    if (saved && Array.isArray(saved.keys) && now - saved.at >= 30 * 60000) {
      const before = new Set(saved.keys), nowSet = new Set(keys);
      this._visit = { at: saved.at, added: keys.filter(k => !before.has(k)).length, gone: saved.keys.filter(k => !nowSet.has(k)).length };
    }
    if (!saved || now - saved.at >= 30 * 60000) { try { globalThis.localStorage?.setItem("ha_housekeeper.visit", JSON.stringify({ at: now, keys })); } catch (_) { /* no storage */ } }
    return this._visit;
  }

  sinceVisitLine() {
    const v = this.sinceVisit();
    if (!v || (!v.added && !v.gone)) return "";
    const parts = [v.added ? this.tCount("visitAdded", v.added) : "", v.gone ? this.t("visitGone", { n: this.formatNumber(v.gone) }) : ""].filter(Boolean).join(", ");
    return `<small class="visitline"><ha-icon icon="mdi:history"></ha-icon>${this.t("visitSince", { ago: this.agoText(new Date(v.at).toISOString()) })}: ${parts}</small>`;
  }

  // Ways into the findings that are no job: new since the last visit, due again, watched, no longer provided; then goals and visit.
  ovNotes() {
    const open = this.openFindings(), fresh = this.visitSets().all.size, due = open.filter(f => f.resurfaced).length, quiet = this.quietCount(), gone = this.leftoverCount();
    const link = (n, key, jump) => (n ? `<button type="button" class="link" ${jump}>${this.esc(this.t(key, { n: this.formatNumber(n) }))}</button>` : "");
    const links = [
      link(fresh, "overviewNew", 'data-jump="findingsNav" data-jump-status="new"'), link(due, "overviewDue", 'data-jump="findingsNav" data-jump-status="due"'),
      link(quiet, "overviewQuiet", 'data-jump="findingsNav" data-jump-status="quiet"'), link(gone, "overviewProvided", 'data-jump="cleanup" data-jump-tab="provided"'),
    ].filter(Boolean).join(" · ");
    return `${links ? `<p class="ovlinks">${links}</p>` : ""}${this.todoFoot()}`;
  }

  // The questions in their order: is all well, what is to do, how did it develop and what comes, how is each area.
  overview() {
    this.ensureTrend(); this.ensureSeries(); this.ensureBackup();
    const simple = this.isSimple(), jobs = this.ovJobs(), next = this.ovNextItems(), notes = this.ovNotes(), todo = this.todoCard(jobs, notes);
    const side = simple ? "" : `${this.trendChart()}${this.nextCard(next)}`, charts = simple ? "" : `${this.startsChart()}${this.loadChart()}${this.databaseChart()}`;
    return `${this.viewAskCard()}${this.levelsBanner()}<div class="ovwrap"><div class="ovpage${todo ? "" : " calm"}${simple ? " simple" : ""}">${this.verdictCard(jobs, this.health(), next[0])}${this.watchBand()}${this.scanCoverageLine()}
      <div class="ovmid">${todo}${side ? `<div class="ovside">${side}</div>` : ""}</div>${simple ? this.hiddenNotesCard() : ""}${this.areasCard(simple, todo ? "" : notes)}${charts ? `<div class="ovcharts">${charts}</div>` : ""}</div></div>`;
  }

  // The simple view leaves pages out of the bar; what they would have shown in the bar (a failing function, a paused check, a rule violated) is listed here,
  // so the severity does not depend on the view. A click opens the page; it stays in the bar while it is open.
  hiddenNotesCard() {
    if (!this.data) return "";
    const { counts, status } = this.navFigures();
    const listed = new Set(SIMPLE_NAV_GROUPS.flatMap(([, views]) => views));
    const rows = Object.keys({ ...counts, ...status }).filter(view => NAV_ICONS[view] && !listed.has(view) && view !== "settings").flatMap(view => {
      const st = status[view];
      if (st) return st.tone === "red" || st.tone === "warn" ? [[view, st.tone, st.text, st.hint]] : [];
      return typeof counts[view] === "number" && counts[view] > 0 ? [[view, "warn", this.formatNumber(counts[view]), this.navCountHint(view, counts[view])]] : [];
    });
    if (!rows.length) return "";
    return `<section class="panel"><div class="panelhead"><div><h2>${this.t("hiddenNotesTitle")}</h2><p>${this.t("hiddenNotesHint")}</p></div></div>${rows.map(([view, tone, text, hint]) => `<button class="row" data-jump="${view}"><span class="tile ${tone}"><ha-icon icon="${NAV_ICONS[view]}"></ha-icon></span><span class="row-text"><strong>${this.t(view)}</strong><small>${this.esc(hint)}</small></span><span class="pill ${tone}">${this.esc(text)}</span></button>`).join("")}</section>`;
  }

  // Disk, memory and CPU with their history; read once per data set with a command that walks no folder.
  ensureSysLight() {
    if (this._sysLightFor === this.data || !this._hass?.callWS) return;
    this._sysLightFor = this.data;
    this.loadSysLight(this.data);
  }

  async loadSysLight(data) {
    try {
      const result = await this._hass.callWS({ type: "ha_housekeeper/system_light" });
      if (this.data !== data) return;
      this.sysLight = result;
      this.render(); // the to-do list and the ring count a nearly full disk, in every view
    } catch (_) { if (this.data === data) this.sysLight = null; }
  }
}
