// The plan as a wizard: Review, Confirm, Run, Result. The stage follows from the state of the plan, nothing is stored.
// Mixed into the panel in 99-register.js; the plan card itself is built in 18-cleanup.js.
Object.assign(TEXT.de, {
  stepPrepare: "Vorbereitung", stepPrepareHint: "Speicherplatz und laufende Backups", stepCheck: "Datenbank auf Schäden prüfen", stepRead: "Aktuellen Stand einlesen", stepWork: "Änderungen ausführen", stepVerifyRun: "Ergebnis prüfen", runStepOf: "Schritt {n} von {total} · läuft seit {time}", runTook: "Dauer {time}", runSecs: "{n} s", runMins: "{n} min", checkReads: "Die ganze Datenbank wird gelesen. Das dauert höchstens {limit}, danach geht es ohne Ergebnis weiter.", checkFresh: "Übersprungen: Die Prüfung vom {date} war ohne Fehler.", checkSlow: "Übersprungen: Die letzte Prüfung dauerte {time}. Sie läuft nach dem Plan im Hintergrund.", checkTimeout: "Ohne Ergebnis weiter. Die Prüfung läuft im Hintergrund zu Ende.", checkBusy: "Übersprungen: Eine andere Prüfung läuft noch.", checkFailed: "Die Prüfung war nicht möglich.", runNothingYet: "Noch ist nichts geändert. Du kannst die Seite verlassen, der Plan läuft weiter.", runWorking: "{done} von {total} erledigt. „Abbrechen“ hält nach dem laufenden Eintrag an.", runWorkingOne: "Die Änderung läuft gerade. Du kannst die Seite verlassen.",
  wzLabel: "Schritte des Plans", wzReview: "Prüfen", wzConfirm: "Bestätigen", wzRun: "Ausführen", wzResult: "Ergebnis",
  wzSumEntries: "{n} Einträge", wzSumEntriesOne: "1 Eintrag", stepNOfM: "Schritt {n} von {total}", stepShown: "angezeigt", wzSumRun: "{done} von {total} erledigt", wzIdleTitle: "Nichts auszuführen", wzIdleBlocked: "Alle {n} Einträge sind blockiert. Die Gründe stehen bei den Einträgen.", wzIdleBlockedOne: "Der Eintrag ist blockiert. Den Grund siehst du beim Eintrag.", wzIdleFirstDisable: "Entfernen geht erst nach der Quarantäne: zuerst deaktivieren, nach {days} Tagen entfernen.", wzDisableInstead: "Stattdessen deaktivieren",
  wzIdleNothingTitle: "Nichts zu ändern", wzIdleNothing: "Housekeeper hat geprüft und nichts gefunden, das sich ändern ließe. Du musst nichts tun.", verdictNothing: "Nichts zu ändern", wzIdleNone: "Dieser Plan enthält keine ausführbare Aktion.", wzBack: "Zurück", planReadyTitle: "Bereit zum Ausführen", planDiscard: "Plan verwerfen",
});
Object.assign(TEXT.en, {
  stepPrepare: "Preparation", stepPrepareHint: "Free space and running backups", stepCheck: "Check the database for damage", stepRead: "Read the current state", stepWork: "Carry out the changes", stepVerifyRun: "Check the result", runStepOf: "Step {n} of {total} · running for {time}", runTook: "Took {time}", runSecs: "{n} s", runMins: "{n} min", checkReads: "The whole database is read. This takes {limit} at most, then the plan goes on without a result.", checkFresh: "Skipped: the check of {date} found no errors.", checkSlow: "Skipped: the last check took {time}. It runs in the background after the plan.", checkTimeout: "Went on without a result. The check finishes in the background.", checkBusy: "Skipped: another check is still running.", checkFailed: "The check was not possible.", runNothingYet: "Nothing has been changed yet. You can leave the page, the plan goes on.", runWorking: "{done} of {total} done. “Cancel” stops after the current entry.", runWorkingOne: "The change is running. You can leave the page.",
  wzLabel: "Steps of the plan", wzReview: "Review", wzConfirm: "Confirm", wzRun: "Run", wzResult: "Result",
  wzSumEntries: "{n} entries", wzSumEntriesOne: "1 entry", stepNOfM: "Step {n} of {total}", stepShown: "shown", wzSumRun: "{done} of {total} done", wzIdleTitle: "Nothing to run", wzIdleBlocked: "All {n} entries are blocked. The reasons are shown with the entries.", wzIdleBlockedOne: "The entry is blocked. Its reason is shown with the entry.", wzIdleFirstDisable: "Removing has to wait for the quarantine: disable it first, remove it after {days} days.", wzDisableInstead: "Disable instead",
  wzIdleNothingTitle: "Nothing to change", wzIdleNothing: "Housekeeper checked and found nothing that could be changed. You do not need to do anything.", verdictNothing: "Nothing to change", wzIdleNone: "This plan holds no action that can run.", wzBack: "Back", planReadyTitle: "Ready to run", planDiscard: "Discard plan",
});

class PlanWizardMixin {
  // 0 review, 1 confirm, 2 run (also while the check afterwards is still pending), 3 result.
  planStage(plan, confirming) {
    if (plan.status === "dry_run") return confirming ? 1 : 0;
    if (plan.status === "backup" || plan.status === "running") return 2;
    if (plan.status === "executed" && !plan.verification) return 2;
    return 3;
  }

  // The steps the backend notes while a plan runs, with how long each took; plans from before have none.
  runSteps(plan) { return plan.run?.steps || []; }

  runTime(seconds) {
    const s = Math.max(0, Math.round(seconds));
    if (s < 60) return this.t("runSecs", { n: s || "<1" });
    return this.t("runMins", { n: s % 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : s / 60 });
  }

  runSince(at) { return Math.max(0, ((Date.parse(this.planProgress?.now) || Date.now()) - Date.parse(at)) / 1000); }

  runStepName(step) { return this.t({ prepare: "stepPrepare", check: "stepCheck", backup: "stepBackup", read: "stepRead", work: "stepWork", verify: "stepVerifyRun" }[step.id]); }

  // What runs now, in one line: the foot of the plan, the head of the stage and the screen reader use it.
  runNow(plan) {
    const list = this.runSteps(plan).filter(s => s.state !== "skipped" || s.id === "check"), at = list.findIndex(s => s.state === "current");
    return at < 0 ? null : { step: list[at], n: at + 1, total: list.length };
  }

  runFoot(plan) {
    const now = this.runNow(plan);
    if (!now) return "";
    if (["prepare", "check", "backup", "read"].includes(now.step.id)) return this.t("runNothingYet");
    const p = this.planProgress;
    return p?.total > 1 ? this.t("runWorking", { done: this.formatNumber(p.done), total: this.formatNumber(p.total) }) : this.t("runWorkingOne");
  }

  runStepNote(plan, step, old) {
    const time = s => this.runTime(s);
    if (step.state === "todo") return "";
    if (step.id === "prepare") return step.state === "failed" ? old.stepBackup.note || "" : this.t("stepPrepareHint");
    if (step.id === "backup") return old.stepBackup.note || "";
    if (step.id === "check") {
      if (step.state === "current") return [step.bytes ? this.formatBytes(step.bytes) : "", this.t("checkReads", { limit: time(step.limit) })].filter(Boolean).join(" · ");
      if (step.state === "failed") return old.stepBackup.note || "";
      if (step.why === "fresh") return this.t("checkFresh", { date: this.formatDate(step.checked_at) });
      if (step.why === "slow") return this.t("checkSlow", { time: time(step.took) });
      return { timeout: this.t("checkTimeout"), busy: this.t("checkBusy"), failed: this.t("checkFailed"), unsupported: this.t("dnNoCheck") }[step.why] || "";
    }
    if (step.id === "work") {
      const only = plan.actions.length === 1 ? plan.actions[0].counter?.counts : null;
      if (step.state === "failed") return old.stepRun.note || "";
      return only ? this.t("rangeChanges", { states: this.formatNumber(only.states || 0), short: this.formatNumber(only.short_term || 0), long: this.formatNumber(only.long_term || 0) }) : "";
    }
    return "";
  }

  runRows(plan, old) {
    return this.runSteps(plan).map(step => {
      const live = step.state === "current", took = live ? this.runSince(step.at) : step.seconds;
      const recent = live && step.id === "work" ? plan.actions.filter(a => a.result?.state === "done").slice(-3).reverse() : [];
      const bar = !live ? "" : step.id === "check" && step.limit ? this.progressBar(took / step.limit) : step.id === "work" && this.planProgress?.total > 1 ? this.planProgressBar() : "";
      return { id: step.id, name: this.runStepName(step), state: step.state, note: this.runStepNote(plan, step, old), time: took === undefined ? "" : this.runTime(took),
        extra: `${bar}${recent.length ? `<ul class="items">${recent.map(a => `<li><span class="ok">✓</span><span>${this.esc(a.name || a.object_id)}</span></li>`).join("")}</ul>` : ""}` };
    });
  }

  // The plan page shows the same six stages as the assistant (the first two are done by then) and, under them, the steps the backend runs in the stage that is shown.
  // The stage that is on is shown at first; a click on a stage that is done, on or failed shows that one instead, until the plan moves on.
  planTrack(plan, stage, confirming) {
    const steps = Object.fromEntries(this.planSteps(plan, confirming).map(s => [s.id, s]));
    const groups = [["wzReview", ["stepSelect", "stepAnalysis", "stepConfirm"]], ["wzRun", ["stepBackup", "stepRun"]], ["wzResult", ["stepVerify"]]];
    const total = plan.actions.length, done = plan.actions.filter(a => a.result?.state === "done").length;
    const now = this.runNow(plan), took = this.runSteps(plan).reduce((sum, s) => sum + (s.seconds || 0), 0);
    const summary = [
      this.t(total === 1 ? "wzSumEntriesOne" : "wzSumEntries", { n: this.formatNumber(total) }),
      now && stage === 2 ? this.t("runStepOf", { n: now.n, total: now.total, time: this.runTime(this.runSince(plan.run.started_at)) })
        : stage >= 2 ? [this.t("wzSumRun", { done: this.formatNumber(done), total: this.formatNumber(total) }), took ? this.t("runTook", { time: this.runTime(took) }) : ""].filter(Boolean).join(" · ") : "",
      "",
    ];
    // The confirm dialog is part of the review: the plan shows three stages, the backend runs four.
    const shown = Math.max(0, stage - 1);
    const states = groups.map(([, ids], i) => {
      const list = ids.map(id => steps[id]);
      return list.some(x => x.state === "failed") ? "fail" : shown > i || (stage === 3 && i === 2 && list.every(x => x.state === "done")) ? "done" : shown === i ? "cur" : "todo";
    });
    const failedAt = states.indexOf("fail"), fallback = failedAt >= 0 ? failedAt : shown;
    const picked = this._planShow && this._planShow.id === plan.plan_id && this._planShow.at === stage && states[this._planShow.stage] !== "todo" ? this._planShow.stage : fallback;
    const names = this.stageNames();
    const items = [
      { label: names[0], state: "done" },
      ...groups.map(([name], i) => ({ label: this.t(name), state: states[i], attrs: states[i] === "todo" ? undefined : `data-plan-stage="${i}"`, note: i === picked ? this.t("stepShown") : "" })),
    ];
    const detail = ([name, ids], i) => {
      const word = state => this.t(`step${{ done: "Done", current: "Current", todo: "Todo", skipped: "Skipped", failed: "Failed" }[state]}`);
      const subs = name === "wzRun" && this.runSteps(plan).length ? this.runRows(plan, steps).map(row => `<li class="s-${row.state}"><span class="d" aria-hidden="true"></span><span><span class="strow"><b>${this.esc(row.name)}</b><span class="sr-only">: ${word(row.state)}</span>${row.time ? `<span class="sttime">${this.esc(row.time)}</span>` : ""}</span>${row.note ? `<small>${this.esc(row.note)}</small>` : ""}${row.extra}</span></li>`).join("") : ids.map(id => steps[id]).map(step => {
        const live = step.id === "stepRun" && step.state === "current";
        const recent = live ? plan.actions.filter(a => a.result?.state === "done").slice(-3).reverse() : [];
        const extra = live ? `${this.planProgressBar()}${recent.length ? `<ul class="items">${recent.map(a => `<li><span class="ok">✓</span><span>${this.esc(a.name || a.object_id)}</span></li>`).join("")}</ul>` : ""}` : "";
        return `<li class="s-${step.state}"><span class="d" aria-hidden="true"></span><span><b>${this.t(step.id)}</b><span class="sr-only">: ${word(step.state)}</span>${step.note ? `<small>${this.esc(step.note)}</small>` : ""}${extra}</span></li>`;
      }).join("");
      return `<div class="stdetail"${i === picked ? "" : " hidden"}><p class="sthead"><b>${this.t(name)}</b>${summary[i] ? `<small>${this.esc(summary[i])}</small>` : ""}</p><ul class="stsubs">${subs}</ul></div>`;
    };
    const backup = plan.backup ? `<p class="factnote">${this.t("backupRestoreHint")}</p>` : "";
    return `${this.stepper(items, this.t("wzLabel"))}<div${now ? "" : ' aria-live="polite"'}>${groups.map(detail).join("")}</div>${backup}`;
  }

  // The rows of a plan come in pages like every other long list.
  planRowsShown(plan, rowList, texts = []) {
    // One search box for the plan on screen: its text is dropped when another plan opens.
    if (this._planqFor !== plan.plan_id) { this._planqFor = plan.plan_id; this.lvState("planrows", "", "asc").q = ""; }
    const found = this.searchList("planrows", rowList.map((html, i) => ({ html, text: texts[i] || "" })), r => r.text);
    const pg = this.paginate(`planrows-${plan.plan_id}`, found.rows.map(r => r.html));
    return found.bar + found.none + pg.rows.join("") + pg.footer;
  }

  planProgressBar() {
    const p = this.planProgress;
    if (!p?.total) return "";
    return this.progressBar(p.done / p.total);
  }

  progressBar(part) {
    const share = Math.max(0, Math.min(100, Math.round(part * 100)));
    return `<div class="wzprog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${share}"><i style="width:${share}%"></i></div>`;
  }

  bindPlanWizard(root) {
    root.querySelectorAll("[data-plan-filter]").forEach(el => el.onclick = () => { this.planFilter = el.dataset.planFilter; this.render(); });
    root.querySelectorAll("[data-plan-stage]").forEach(el => el.onclick = () => {
      if (!this.plan) return;
      this._planShow = { id: this.plan.plan_id, stage: Number(el.dataset.planStage), at: this.planStage(this.plan, Boolean(this.confirmation)) };
      this.render();
    });
    root.querySelector("[data-plan-back]")?.addEventListener("click", () => { this.confirmation = null; this.confirmWord = ""; this.render(); });
  }
}
