// HistoryTabMixin: the tab "History" of an object: its logbook, the plans of the journal that touched it, what Housekeeper
// noticed and the life of a device, as one list. Mixed into the panel in 99-register.js.
Object.assign(TEXT.de, {
  tabHistory: "Verlauf", histPlan: "Plan", histPlansLoading: "Journal wird geladen …",
  histNoticedNone: "Noch nichts bemerkt.",
  histSeen: "Beobachtet seit", histFinding: "Befund erkannt: {kind}", histQuarantine: "In Quarantäne seit {days} Tagen", histOpenNow: "Zurzeit", histUnstable: "Instabil im Zeitfenster der Zuverlässigkeit", histFlapping: "Flatternd im Zeitfenster der Zuverlässigkeit",
});
Object.assign(TEXT.en, {
  tabHistory: "History", histPlan: "Plan", histPlansLoading: "Loading the journal …",
  histNoticedNone: "Nothing noticed yet.",
  histSeen: "Observed since", histFinding: "Finding detected: {kind}", histQuarantine: "In quarantine for {days} days", histOpenNow: "Right now", histUnstable: "Unstable in the reliability window", histFlapping: "Flapping in the reliability window",
});

class HistoryTabMixin {
  // The plans of the journal that name this object (the journal list carries the object IDs of each plan).
  plansOf(item) { return (this.journal || []).filter(p => (p.objects || []).includes(item.object_id)); }

  historyCount(item) {
    const key = this.objectKey(item);
    return this.notesList().filter(n => n.target === key).length + this.plansOf(item).length;
  }

  // What the scan, the registry and the reliability say about the object over time: dated lines newest first, the undated ones on top.
  noticedLines(item, key) {
    const t = (k, v) => this.t(k, v), device = item.object_type === "device", dated = [], open = [];
    const add = (at, text, icon) => { if (at) dated.push({ at, text, icon }); };
    if (!device) add(item.status_since, t("histSeen"), "mdi:eye-outline");
    const finding = this.data.findings.find(f => this.findingKey(f) === key);
    if (finding?.first_detected_at) add(finding.first_detected_at, t("histFinding", { kind: t(finding.classification) }));
    const quarantined = device ? null : this.quarantineOf(item.object_id);
    if (quarantined) add(quarantined.since, t("histQuarantine", { days: this.daysSince(quarantined.since) }));
    if (this.realTime(item.created_at)) add(item.created_at, t("propCreated"), "mdi:plus");
    if (this.realTime(item.modified_at)) add(item.modified_at, t("propModified"), "mdi:pencil-outline");
    if (item.object_type === "entity") {
      add(item.last_changed, t("propLastChanged"), "mdi:swap-horizontal");
      add(item.last_reported || item.last_updated, t("propLastReported"), "mdi:message-text-clock-outline");
      const stable = this.stabilityOf(item);
      if (stable?.info) open.push({ text: t(stable.info.level === "flapping" ? "histFlapping" : "histUnstable"), tone: stable.info.level === "flapping" ? "red" : "warn" });
    }
    const again = device ? (this.data.recurring_devices || []).find(r => r.device_id === item.object_id) : null;
    if (again) add(again.forgotten_at, t("knownAgainText", { date: this.formatDate(again.forgotten_at) }));
    dated.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    return [...open, ...dated];
  }

  // Everything known over time in one list, newest first: own entries, plans, and what Housekeeper noticed. An entry and a
  // plan open with a click; the chips show one kind.
  historyEntries(item, key) {
    const t = (k, v) => this.t(k, v), out = [];
    for (const n of this.notesList().filter(n => n.target === key)) {
      const by = n.source === "housekeeper" ? t("noteSrcHk") : n.source === "agent" ? t("noteSrcAgent") : "";
      out.push({ kind: "note", at: n.at, icon: "mdi:notebook-outline", tone: "blue", text: n.title, sub: [t("noteDetailTitle"), by, n.note].filter(Boolean).join(" · "), attr: `data-note-edit="${this.esc(n.id)}"` });
    }
    for (const p of this.plansOf(item)) {
      const follow = this.followupState(p), sum = t("planSummary", { total: p.summary?.total ?? 0, ok: p.summary?.ok ?? 0, review: p.summary?.review ?? 0, blocked: p.summary?.blocked ?? 0 });
      out.push({ kind: "plan", at: p.created_at, icon: "mdi:clipboard-text-clock-outline", text: t("histPlan"), sub: [sum, follow ? t(`fu_${follow}`) : ""].filter(Boolean).join(" · "), attr: `data-plan-open="${this.esc(p.plan_id)}"`,
        pill: `<span class="pill ${p.status === "verified" ? "ok" : p.status === "dry_run" ? "mute" : "warn"}">${t(`plan_status_${p.status || "dry_run"}`)}</span>` });
    }
    const life = item.object_type === "device" ? this.life?.get(item.object_id) : null;
    for (const s of life?.steps || []) out.push({ kind: "seen", at: s.at, icon: { discovered: "mdi:magnify", quarantine: "mdi:timer-sand", disabled: "mdi:power-plug-off-outline", removed: "mdi:delete-outline", replaced: "mdi:swap-horizontal" }[s.kind] || "mdi:circle-small", tone: s.kind === "removed" ? "red" : ["quarantine", "disabled"].includes(s.kind) ? "warn" : "", html: this.lifeStepText(s) });
    if (life?.unstable) out.push({ kind: "seen", icon: "mdi:alert-outline", tone: "warn", text: t(life.unstable === "flapping" ? "histFlapping" : "histUnstable") });
    for (const l of this.noticedLines(item, key)) out.push({ kind: "seen", at: l.at, icon: l.icon || "mdi:alert-outline", tone: l.tone, text: l.text });
    // What has no date is how it is now and stands on top.
    return out.sort((a, b) => (a.at ? Date.parse(a.at) : Infinity) === (b.at ? Date.parse(b.at) : Infinity) ? 0 : (b.at ? Date.parse(b.at) : Infinity) - (a.at ? Date.parse(a.at) : Infinity));
  }

  historyTab(item, key = this.objectKey(item)) {
    const all = this.historyEntries(item, key), kinds = [["note", "noteDetailTitle"], ["plan", "opHistPlans"], ["seen", "opHistNoticed"]].map(([id, label]) => [id, label, all.filter(e => e.kind === id).length]).filter(([, , n]) => n);
    const want = this.histKind?.key === key ? this.histKind.kind : "", open = kinds.some(([id]) => id === want) ? want : "";
    const chip = (id, label, n) => `<button type="button" class="chip" data-hist-kind="${this.esc(`${id}|${key}`)}" aria-pressed="${open === id}">${this.t(label)} ${this.formatNumber(n)}</button>`;
    const chips = kinds.length > 1 ? `<div class="dchips">${chip("", "opHistAll", all.length)}${kinds.map(k => chip(...k)).join("")}</div>` : "";
    const row = e => {
      const tag = e.attr ? "button" : "div";
      return `<${tag} class="row dev"${e.attr ? ` type="button" ${e.attr}` : ""}><span class="tile ${e.tone || "mute"}"><ha-icon icon="${e.icon}"></ha-icon></span><span class="row-text"><strong>${e.html || this.esc(e.text)}</strong>${e.sub ? `<small>${this.esc(e.sub)}</small>` : ""}</span><span class="dwhen">${e.at ? `${this.esc(this.relTime(e.at))}<small>${this.esc(this.formatDate(e.at))}</small>` : this.esc(this.t("histOpenNow"))}${e.pill || ""}</span></${tag}>`;
    };
    const pg = this.paginate(`hist-${key}-${open}`, all.filter(e => !open || e.kind === open).map(row));
    const waits = this.journal === null || this.journal === undefined || (item.object_type === "device" && !this.life?.get(item.object_id));
    const editing = this.noteDraft?.detailKey === key;
    const add = `<button type="button" class="btn primary" data-note-add-for="${this.esc(key)}"><ha-icon icon="mdi:plus"></ha-icon>${this.t("noteAddHere")}</button>`;
    // The editor stands alone: a click on another entry would throw away what is being written.
    if (editing) return `<section class="panel"><div class="panelhead"><h2>${this.t("tabHistory")}</h2></div>${this.noteEditor(true)}</section>`;
    return `<section class="panel"><div class="panelhead"><h2>${this.t("tabHistory")}</h2>${add}</div>${chips}${pg.rows.join("")}${pg.footer}${waits ? `<p class="factnote" role="status">${this.t("histPlansLoading")}</p>` : all.length ? "" : `<div class="emptymsg"><ha-icon icon="mdi:eye-outline"></ha-icon>${this.t("histNoticedNone")}</div>`}</section>`;
  }

  bindHistoryTab(root) {
    root.querySelectorAll("[data-hist-kind]").forEach(el => el.onclick = () => { const [kind, ...key] = el.dataset.histKind.split("|"); this.histKind = { kind, key: key.join("|") }; this.render(); });
  }
}
