// MaintenanceNewMixin: Maintenance in the shared frame (33-worklist.js). The backups come as points, one for each cause;
// the updates and the blueprints are in 25-maintenance-tabs-new.js. The former page is in 24-maintenance.js and 25-backup.js.
const BH_ICONS = { setup: "mdi:calendar-clock", newest: "mdi:backup-restore", last_run: "mdi:timeline-clock-outline", targets: "mdi:harddisk", remote_age: "mdi:cloud-outline", content: "mdi:archive-outline", size: "mdi:chart-bar", retention: "mdi:archive-clock-outline", space: "mdi:harddisk", encryption: "mdi:key-variant", emergency_kit: "mdi:lifebuoy", restore_test: "mdi:clipboard-check-outline", plan_backups: "mdi:broom", own_backups: "mdi:broom", external: "mdi:export" };
const BH_LEVEL = { problem: "now", note: "soon" };
const BH_ATTEST = { targets: "bhAttestTargets", encryption: "bhAttestEnc", emergency_kit: "mtKitMark", restore_test: "bhAttestMark" };
const BH_DAYS = 14;

class MaintenanceNewMixin {
  maintenanceViewNew(tabs, goals) {
    const tab = this.viewTabOf("maintenance", tabs, "backup"), b = this.backup, points = b?.available ? this.bhPoints(b) : [];
    const updates = this.preflight ? this.mtuPoints(this.preflight) : [], blueprints = this.blueprints?.domains ? this.mtbPoints() : [];
    // Each tile counts the points to look at, not what is behind them.
    const lists = { backup: b?.available ? points : null, updates: this.preflight ? updates : null, blueprints: this.blueprints?.domains ? blueprints : null }, fails = { backup: this.backupError || b?.available === false, updates: this.preflightError, blueprints: this.blueprintsError };
    const page = { id: "maintenance", tab, tiles: tabs.map(t => this.wlPointTile({ id: t.id, icon: t.icon, label: t.label }, lists[t.id], { why: fails[t.id] ? "wlTileFails" : "sysReading", more: t.id === "blueprints" && this.blueprints?.domains ? this.mtbMore(blueprints) : 0 })) };
    if (tab !== "backup") return tab === "updates" ? this.mtUpdates(page, goals, updates) : this.mtBlueprints(page, goals, blueprints);
    const state = this.backupError ? this.notice("err", this.backupError) : !b ? this.skeleton("backupLoading") : !b.available ? `<div class="emptymsg">${this.t("backupUnavailable")}</div>` : "";
    const items = state ? [] : points, first = items.find(item => item.level !== "good");
    return this.worklist({
      ...page, title: this.t("mtTitle"), at: this.loadedAt("backup"), loading: this.backupLoading, refresh: "data-bh-refresh", state, top: goals, items,
      sub: `${this.t("backupsTab")}: ${first ? first.name : this.t("fxAllFine")}`,
      levels: { now: this.t("mtNow"), soon: this.t("mtSoon"), good: this.t("mtGood") },
      side: state ? "" : `${this.bhDayCard(b)}${this.bhSizes(b)}`,
      below: state ? "" : `${this.bhBackups(b.backups)}${this.bkcFold()}`,
    });
  }

  // The checks as points: what goes wrong together is one point, and backups made elsewhere silence what looks for own ones.
  bhPoints(b) {
    const by = Object.fromEntries(b.checks.map(c => [c.id, c])), bad = id => Boolean(BH_LEVEL[by[id]?.level]);
    const external = Boolean(by.external), merged = new Set();
    if (bad("newest") && bad("last_run")) merged.add("last_run");
    if (bad("encryption") && bad("emergency_kit")) merged.add("emergency_kit");
    const asks = ["setup", "newest"].find(bad);
    const points = b.checks.filter(c => !merged.has(c.id) && !(external && ["setup", "newest", "last_run"].includes(c.id))).map(c => {
      const others = c.id === "newest" && merged.has("last_run") ? [by.last_run] : c.id === "encryption" && merged.has("emergency_kit") ? [by.emergency_kit] : [];
      return this.bhPoint(c, others, !external && c.id === asks);
    });
    const rank = { now: 0, soon: 1, good: 2 };
    return points.map((p, i) => [p, i]).sort((x, y) => rank[x[0].level] - rank[y[0].level] || x[1] - y[1]).map(([p]) => p);
  }

  bhPoint(c, others, offersExternal) {
    const checks = [c, ...others], levels = checks.map(x => BH_LEVEL[x.level] || "good"), level = levels.includes("now") ? "now" : levels.includes("soon") ? "soon" : "good";
    const bad = level !== "good", unknown = c.level === "unknown", outside = c.id === "external";
    const forms = checks.filter(x => BH_ATTEST[x.id] && x.level !== "unknown"), v = c.values || {};
    const entries = [
      ...forms.map(x => ["mdi:check", x.values?.at ? (x.id === "emergency_kit" ? "mtKitMark" : "bhAttestAgain") : BH_ATTEST[x.id], `data-bh-open="${x.id}"`]),
      offersExternal ? ["mdi:export", "bhExternalOpen", 'data-bh-open="external"'] : null,
      outside ? ["mdi:undo-variant", "bhExternalClear", 'data-bh-clear="external"'] : null,
      checks.some(x => x.id === "last_run") ? ["mdi:timeline-clock-outline", "bhHistory", 'data-jump="checklog" data-jump-cl="backup/last_run"'] : null,
      ["mdi:open-in-new", "mtOpenBackups", 'data-ha-path="/config/backup"'],
    ].filter(Boolean);
    const open = [...forms, ...(offersExternal ? [{ id: "external" }] : [])].find(x => x.id === this.bhForm);
    const guide = c.id === "restore_test" ? `<details class="bhguide"><summary>${this.t("bhGuideTitle")}</summary><p class="factnote">${this.t("bhGuideSteps")}</p></details>` : "";
    return {
      id: c.id, level, icon: BH_ICONS[c.id] || "mdi:help-circle-outline", name: bad ? this.bhTitle(c) : this.t(`bh_${c.id}`), line: this.bhText(c),
      value: c.id === "newest" && Number.isFinite(v.age_hours) ? this.bhAge(v.age_hours) : "",
      ...(unknown || outside ? { pill: this.t(unknown ? "mtUnknown" : "bhExternalPill"), tone: "mute" } : {}),
      what: checks.map(x => this.bhText(x)), means: bad ? this.t(`mtMeans_${c.id}`) : "", action: bad ? this.bhAction(c) : "", facts: this.bhFacts(c, others),
      extra: `${open ? this.bhFormHtml(open) : ""}${offersExternal && open?.id !== "external" ? `<div class="fxq"><p>${this.t("bhExternalAsk")}</p><p><button type="button" class="link" data-bh-open="external">${this.t("bhExternalOpen")}</button></p></div>` : ""}${guide}`, menu: this.rowMenuHtml(entries), forms: [...forms.map(x => x.id), ...(offersExternal ? ["external"] : [])],
    };
  }

  // A headline that says what is wrong, not which check found it.
  bhTitle(c) {
    const v = c.values || {};
    switch (c.id) {
      case "setup": return this.t(c.level === "problem" ? "mtT_setup" : "mtT_setupNote");
      case "newest": return Number.isFinite(v.age_hours) ? this.t("mtT_newest", { age: this.bhAge(v.age_hours, true) }) : this.t("mtT_none");
      case "last_run": return this.t(v.failed_attempt ? "mtT_last_run" : "mtT_agents");
      case "content": return this.t(c.level === "problem" ? "mtT_content" : "mtT_contentDb");
      case "size": return this.t(v.ratio < 1 ? "mtT_sizeSmall" : "mtT_size");
      case "space": return this.t(c.level === "problem" ? "mtT_spaceFull" : "mtT_space");
      case "encryption": return this.t(v.configured ? "mtT_encOpen" : "mtT_encryption");
      case "restore_test": return this.t(v.at ? "mtT_restoreOld" : "mtT_restore_test");
      default: return this.t(`mtT_${c.id}`);
    }
  }

  // One way to go for each point: here where Housekeeper can do it, else the backup page of Home Assistant.
  bhAction(c) {
    if (c.id === "own_backups") return `<button type="button" class="btn primary" data-bkc-open>${this.t("bhOwnOpen")}</button><p>${this.t("mtTidyHint")}</p>`;
    if (c.id === "emergency_kit" || c.id === "restore_test") return `<button type="button" class="btn primary" data-bh-open="${c.id}" aria-expanded="${this.bhForm === c.id}">${this.t(c.values?.at ? "bhAttestAgain" : BH_ATTEST[c.id])}</button><p>${this.t(c.id === "restore_test" ? "mtTestHint" : "mtKitHint")}</p>`;
    return `<button type="button" class="btn primary" data-ha-path="/config/backup">${this.t("mtOpenBackups")}</button><p>${this.t(c.id === "encryption" ? "mtEncHint" : "mtOpenHint")}</p>`;
  }

  bhFacts(c, others) {
    const v = c.values || {}, bad = Boolean(BH_LEVEL[c.level]), size = n => (Number.isFinite(n) ? this.esc(this.formatBytes(n)) : "");
    const set = (this.backup?.checks || []).find(x => x.id === "setup")?.values?.agents;
    switch (c.id) {
      case "newest": return [["mtF_set", v.recurrence ? this.t(`bhRec_${v.recurrence}`) : ""], ["mtF_age", Number.isFinite(v.age_hours) ? this.bhAge(v.age_hours) : "", bad], ["mtF_limit", Number.isFinite(v.limit_hours) ? this.bhAge(v.limit_hours) : ""]].map(([k, ...r]) => [this.t(k), ...r]);
      case "targets": return [[this.t("mtF_set"), set?.length ? this.bhAgents(set) : ""], [this.t("mtF_arrived"), this.bhAgents([...(v.local || []), ...(v.remote || [])]), bad]];
      case "size": return [[this.t("bhColSize"), size(v.size), bad], [this.t("mtF_expected"), size(v.expected)]];
      case "space": return [[this.t("bhTileFree"), size(v.free), bad], [this.t("mtF_need"), size(v.need)]];
      case "encryption": return others.map(kit => [this.t("bh_emergency_kit"), this.bhText(kit), true]);
      default: return [];
    }
  }

  bhPointOf(kind) { return (this.backup?.available ? this.bhPoints(this.backup) : []).find(p => p.forms.includes(kind))?.id || ""; }

  // The last 14 days and whether a backup was made. The list holds only the newest ones, so it starts at the oldest of them; where one
  // is made every day, at the oldest automatic one (the retention deletes those, a manual one stays), and today is still open.
  bhDays(list, now = new Date(), daily = false) {
    const day = x => { const d = new Date(x.date); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }, all = (list || []).filter(x => !x.own && x.date && this.bhContent(x) !== "apps");
    const have = new Set(all.map(day)), from = all.filter(x => !daily || x.automatic !== false).map(day).filter(Number.isFinite);
    if (!from.length) return [];
    const oldest = Math.min(...from), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return Array.from({ length: BH_DAYS }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - BH_DAYS + 1 + i)).filter(d => d.getTime() >= oldest).map(d => ({ day: d, ok: have.has(d.getTime()), open: daily && d.getTime() === today && !have.has(today) }));
  }

  bhDayCard(b) {
    // A day without a backup is a miss only where one is made every day.
    const daily = b.checks.find(c => c.id === "newest")?.values?.recurrence === "daily", days = this.bhDays(b.backups, new Date(), daily), got = days.filter(d => d.ok).length;
    if (days.length < 3 || b.checks.some(c => c.id === "external")) return "";
    const cells = days.map(d => { const text = `${this.shortDate(d.day)}: ${this.t(d.ok ? "mtDayYes" : "mtDayNo")}`; return `<span title="${this.esc(text)}"><i class="${d.ok ? "ok" : daily && !d.open ? "miss" : ""}"><ha-icon icon="mdi:${d.ok ? "check" : daily && !d.open ? "close" : "minus"}"></ha-icon></i><small>${d.day.getDate()}</small><span class="sr-only">${this.esc(text)}</span></span>`; });
    return this.wlCard(this.t("mtDays"), "", `<div class="ovcbody">${this.ovFigure(this.t("mtDaysOf", { n: this.formatNumber(got), m: this.formatNumber(days.filter(d => !d.open).length) }))}<div class="wldays">${cells.join("")}</div></div>`);
  }
}

Object.assign(TEXT.de, {
  mtTitle: "Zu prüfen", mtNow: "Hier fehlt dir der Schutz", mtSoon: "Macht das Wiederherstellen sicherer", mtGood: "Hier ist nichts zu tun", mtUnknown: "Nicht prüfbar",
  mtOpenBackups: "Backups in Home Assistant öffnen", mtOpenHint: "Öffnet die Backup-Seite von Home Assistant. Housekeeper ändert dort nichts.", mtTidyHint: "Springt zum Aufräumen unten auf dieser Seite. Gelöscht wird erst, was du dort auswählst.",
  mtEncHint: "Öffnet die Backup-Seite von Home Assistant. Schaltest du die Verschlüsselung ein, sichere danach das Emergency Kit: Ohne den Schlüssel darin lässt sich kein Backup öffnen.",
  mtKitMark: "Emergency Kit als gesichert markieren", mtKitHint: "Lade das Emergency Kit auf der Backup-Seite von Home Assistant herunter, lege es außerhalb dieses Systems ab und halte es hier fest.", mtTestHint: "Hält fest, wann du es zuletzt getestet hast. Housekeeper spielt selbst nie ein Backup ein.",
  mtT_setup: "Backups sind nicht eingerichtet", mtT_setupNote: "Automatische Backups haben kein Ziel", mtT_newest: "Seit {age} kein neues Backup", mtT_none: "Es gibt noch kein Backup", mtT_last_run: "Das letzte automatische Backup ist gescheitert", mtT_agents: "Das Backup kam nicht überall an",
  mtT_targets: "Keine Kopie außer Haus", mtT_remote_age: "Die Kopie außer Haus ist veraltet", mtT_content: "Das neueste Backup ist unvollständig", mtT_contentDb: "Im Backup fehlt die Datenbank", mtT_size: "Das neueste Backup ist auffällig groß", mtT_sizeSmall: "Das neueste Backup ist auffällig klein",
  mtT_retention: "Alte Backups werden nie gelöscht", mtT_space: "Der Platz für Backups wird knapp", mtT_spaceFull: "Das nächste Backup passt nicht mehr", mtT_encryption: "Backups sind nicht verschlüsselt", mtT_encOpen: "Das neueste Backup ist nicht verschlüsselt", mtT_emergency_kit: "Emergency Kit noch nicht gesichert",
  mtT_restore_test: "Wiederherstellen noch nie getestet", mtT_restoreOld: "Wiederherstellen lange nicht getestet", mtT_plan_backups: "Backups zu alten Bereinigungen fehlen", mtT_own_backups: "Viele alte Housekeeper-Backups",
  mtMeans_setup: "Fällt das System aus, lässt sich nichts wiederherstellen, was nach dem letzten Backup kam.", mtMeans_newest: "Fällt das System heute aus, fehlen dir alle Änderungen seit dem letzten Backup.", mtMeans_last_run: "Scheitert auch der nächste Lauf, wird dein letztes Backup immer älter.", mtMeans_targets: "Geht der Datenträger kaputt, sind auch die Backups weg.",
  mtMeans_remote_age: "Geht das System kaputt, bleibt dir nur die alte Kopie.", mtMeans_content: "Was fehlt, lässt sich aus diesem Backup nicht wiederherstellen.", mtMeans_size: "Vielleicht fehlt etwas darin, oder etwas ist stark gewachsen. Ein Blick in das Backup lohnt sich.", mtMeans_retention: "Die Backups sammeln sich an, bis der Speicher voll ist.",
  mtMeans_space: "Ist kein Platz mehr da, scheitert das nächste Backup.", mtMeans_encryption: "Wer an die Datei kommt, kann alles darin lesen, auch Zugangsdaten.", mtMeans_emergency_kit: "Geht der Schlüssel mit dem System verloren, lässt sich kein verschlüsseltes Backup mehr öffnen.", mtMeans_restore_test: "Nur ein Test zeigt, ob ein Backup im Ernstfall wirklich hilft.",
  mtMeans_plan_backups: "Was diese Bereinigungen entfernt haben, lässt sich nicht mehr aus ihrem Backup holen.", mtMeans_own_backups: "Sie belegen Platz, und Home Assistant räumt sie nicht von selbst weg.",
  mtF_set: "Eingestellt", mtF_age: "Alter des neuesten", mtF_limit: "Erlaubt sind", mtF_arrived: "Angekommen", mtF_expected: "Erwartet etwa", mtF_need: "Gebraucht werden etwa",
  mtDays: "Tag für Tag", mtDaysOf: "An {n} von {m} Tagen", mtDayYes: "Backup vorhanden", mtDayNo: "kein Backup",
});
Object.assign(TEXT.en, {
  mtTitle: "To check", mtNow: "You are not protected here", mtSoon: "Makes a restore safer", mtGood: "Nothing to do here", mtUnknown: "Cannot be checked",
  mtOpenBackups: "Open the backups in Home Assistant", mtOpenHint: "Opens the backup page of Home Assistant. Housekeeper changes nothing there.", mtTidyHint: "Jumps to the tidy-up at the foot of this page. Only what you pick there is deleted.",
  mtEncHint: "Opens the backup page of Home Assistant. When you turn on encryption, save the emergency kit afterwards: without the key in it no backup can be opened.",
  mtKitMark: "Mark the emergency kit as saved", mtKitHint: "Download the emergency kit on the backup page of Home Assistant, keep it outside this system and note it here.", mtTestHint: "Notes when you last tested it. Housekeeper itself never restores a backup.",
  mtT_setup: "Backups are not set up", mtT_setupNote: "Automatic backups have no target", mtT_newest: "No new backup for {age}", mtT_none: "There is no backup yet", mtT_last_run: "The last automatic backup failed", mtT_agents: "The backup did not reach every target",
  mtT_targets: "No copy away from home", mtT_remote_age: "The copy away from home is out of date", mtT_content: "The newest backup is incomplete", mtT_contentDb: "The backup lacks the database", mtT_size: "The newest backup is unusually large", mtT_sizeSmall: "The newest backup is unusually small",
  mtT_retention: "Old backups are never deleted", mtT_space: "Room for backups is getting short", mtT_spaceFull: "The next backup no longer fits", mtT_encryption: "Backups are not encrypted", mtT_encOpen: "The newest backup is not encrypted", mtT_emergency_kit: "Emergency kit not saved yet",
  mtT_restore_test: "Restoring was never tested", mtT_restoreOld: "Restoring was not tested for a long time", mtT_plan_backups: "Backups of old clean-ups are missing", mtT_own_backups: "Many old Housekeeper backups",
  mtMeans_setup: "If the system fails, nothing made after the last backup can be restored.", mtMeans_newest: "If the system fails today, you lose every change since the last backup.", mtMeans_last_run: "If the next run fails too, your last backup keeps getting older.", mtMeans_targets: "If the disk breaks, the backups are gone too.",
  mtMeans_remote_age: "If the system breaks, only the old copy is left.", mtMeans_content: "What is missing cannot be restored from this backup.", mtMeans_size: "Something may be missing in it, or something has grown a lot. The backup is worth a look.", mtMeans_retention: "The backups pile up until the storage is full.",
  mtMeans_space: "Without room the next backup fails.", mtMeans_encryption: "Whoever gets the file can read everything in it, credentials included.", mtMeans_emergency_kit: "If the key is lost with the system, no encrypted backup can be opened any more.", mtMeans_restore_test: "Only a test shows whether a backup really helps when it matters.",
  mtMeans_plan_backups: "What these clean-ups removed can no longer be taken from their backup.", mtMeans_own_backups: "They take up room, and Home Assistant does not delete them by itself.",
  mtF_set: "Set up", mtF_age: "Age of the newest", mtF_limit: "Allowed", mtF_arrived: "Arrived at", mtF_expected: "Expected about", mtF_need: "Needed about",
  mtDays: "Day by day", mtDaysOf: "On {n} of {m} days", mtDayYes: "backup made", mtDayNo: "no backup",
});
