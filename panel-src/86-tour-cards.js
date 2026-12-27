// TourCardsMixin: the open card of the new cleanup tour, one column: what is known about the object, right below it the
// answers as buttons: one click answers the card and the next one shows. What a card offers and what an answer does come
// from ``fcCardFacts``, ``fcAnswers`` and the ways behind them, the same as in the classic form.
Object.assign(TEXT.de, {
  tourObject: "Alles zu diesem Objekt", tourMoreWays: "Weitere Möglichkeiten", tourPlanTag: "wird vorgemerkt", tourPageTag: "öffnet eine eigene Seite", tourHaTag: "öffnet Home Assistant", tourSkip: "Überspringen", tourTakeBack: "Antwort zurücknehmen", tourFinal: "Das ist schon ausgeführt oder eingestellt und lässt sich hier nicht zurücknehmen.", tourAnsweredAt: "Beantwortet am {date}", tourUntil: "Kommt am {date} wieder.", tourToOpen: "Weiter mit den offenen Karten", tourKeys: "Zahlentasten 1 bis {n} antworten", tourWrongShort: "Housekeeper liegt falsch, der Befund verschwindet", tourNoteShort: "Künftig nicht mehr melden", tourFactLast: "Letzte Meldung", tourFactLimit: "Limit", tourFactPause: "Längste Pause bisher", tourLimitDefault: "Standard", tourLimitOwn: "selbst gesetzt", tourPauseNone: "nicht bekannt",
  tourRestAsk: "In wie vielen Tagen soll Housekeeper wieder fragen?", tourRestWhen: "Am {date}. In Home Assistant ändert sich nichts.", tourRestOne: "Nur diese {n}", tourRestN: "{n} Befunde", tourRestN1: "{n} Befund",
  tourWentAway: "Angemeldet? Housekeeper sieht nach, sobald du zurück bist.", tourWentLook: "Housekeeper sieht nach …", tourWentOpen: "Noch offen: Home Assistant wartet weiter auf die Anmeldung.",
  tourNormalYes: "Ja, das ist normal", tourNormalHint: "Setzt die Notiz „{note}“. Housekeeper meldet das Gerät dann nicht mehr.", tourOtherNote: "Andere Notiz", tourAllNormal: "Alle {n} sind normal", tourAllNormalTitle: "Sind alle {n} Geräte normal?", tourAllNormalText: "Diese {n} Geräte bekommen die Notiz „{note}“ und werden dann nicht mehr gemeldet: {names}.",
});
Object.assign(TEXT.en, {
  tourObject: "Everything about this object", tourMoreWays: "More options", tourPlanTag: "added to the plan", tourPageTag: "opens a page of its own", tourHaTag: "opens Home Assistant", tourSkip: "Skip", tourTakeBack: "Take the answer back", tourFinal: "This has been carried out or set already and cannot be taken back here.", tourAnsweredAt: "Answered on {date}", tourUntil: "Comes back on {date}.", tourToOpen: "Go on with the open cards", tourKeys: "Number keys 1 to {n} answer", tourWrongShort: "Housekeeper is wrong, the finding goes away", tourNoteShort: "Not reported any more from now on", tourFactLast: "Last report", tourFactLimit: "Limit", tourFactPause: "Longest pause so far", tourLimitDefault: "Default", tourLimitOwn: "set by you", tourPauseNone: "not known",
  tourRestAsk: "In how many days should Housekeeper ask again?", tourRestWhen: "On {date}. Nothing changes in Home Assistant.", tourRestOne: "Only these {n}", tourRestN: "{n} findings", tourRestN1: "{n} finding",
  tourWentAway: "Logged in? Housekeeper looks as soon as you are back.", tourWentLook: "Housekeeper is looking …", tourWentOpen: "Still open: Home Assistant is still waiting for the login.",
  tourNormalYes: "Yes, that is normal", tourNormalHint: "Sets the note “{note}”. Housekeeper then no longer reports the device.", tourOtherNote: "Another note", tourAllNormal: "All {n} are normal", tourAllNormalTitle: "Are all {n} devices normal?", tourAllNormalText: "These {n} devices get the note “{note}” and are then no longer reported: {names}.",
});
const TOUR_ALL_MOST = 200, TOUR_NAMES = 18, TOUR_ASK_FROM = 50; // the history keeps the targets of an entry up to 200
const TOUR_GUARD_MS = 400; // a second click this soon was meant for the card before

class TourCardsMixin {
  // The middle of a stage: an answered card, the open one, or what the stage says when no card is left.
  tourBody(n, at) {
    this._tourCard = null;
    if (this.fcQueueRun && this.fcPlanKey) return this.fcPlanBlock();
    if (at?.entry) return this.tourDoneCard(at);
    if (at?.unit) return `${this.fcPlanBlock()}${this.tourFindingCard(n, at)}`;
    if (at?.often) return this.tourSuggestionCard(at);
    if (at?.rule) return this.tourKindCard(at);
    const error = n === 4 && this.round?.error ? this.notice("warn", this.round.error) : "";
    if (at?.safe) return `${error}${this.tourSafeCard(at)}`;
    return at?.row ? `${error}${this.tourRoundCard(at)}` : null;
  }

  // Stage 2 asks whether it is normal: "Yes" is the note "offline on purpose" with one click, the other kinds fold open.
  tourNormalAnswers(answers, key, keys) {
    if (!answers.sort.some(e => e.id === "mark")) return;
    const mark = answers.sort.find(e => e.id === "mark");
    Object.assign(mark, { name: this.esc(this.t("tourOtherNote")), hint: "", short: "" });
    answers.sort.unshift({ id: "normal1", rec: mark.rec, icon: "mdi:check-circle-outline", name: this.esc(this.t("tourNormalYes")), hint: this.t("tourNormalHint", { note: this.t("mark_expected_offline") }), short: this.t("tourNormalHint", { note: this.t("mark_expected_offline") }), run: () => this.tourNormal(key, keys) });
    mark.rec = false;
  }

  async tourNormal(key, keys) {
    if (this.markForm && this.fcMarkCtx) this.markForm = this.fcMarkCtx = null;
    this.fcMarkOpen(key, keys);
    return this.fcMarkQuick("expected_offline"); // where it fails, the note stays open with the reason
  }

  // The devices of stage 2 that can take the note: not the suggestions, not what was skipped.
  tourNormalUnits() { return this.fcUnits(2).filter(u => { const o = this.findObject(this.findingKey(u[0])); return o?.object_type === "device" && this.fcCanMark(o); }).slice(0, TOUR_ALL_MOST); }

  tourAllNormal() {
    const units = this.tourNormalUnits(), n = this.formatNumber(units.length), names = units.map(u => this.findObject(this.findingKey(u[0])).name || u[0].object_id);
    if (!units.length) return;
    const said = `${names.slice(0, 30).join(", ")}${names.length > 30 ? ` ${this.t("moreItems", { count: this.formatNumber(names.length - 30) })}` : ""}`;
    this.confirmAsk(this.t("tourAllNormalText", { n, note: this.t("mark_expected_offline"), names: said }), () => this.onlyOnce("tourAllNormal", () => this.tourAllNormalRun(units)), { title: this.t("tourAllNormalTitle", { n }), yes: this.t("tourAllNormal", { n }), danger: false });
  }

  // One note per device, one entry in the history for all that got it, so one "Undo" takes them all back.
  async tourAllNormalRun(units) {
    const done = [], targets = [];
    let last = null;
    this._tourBusy = "*";
    try {
      for (const unit of units) {
        const key = this.findingKey(unit[0]);
        this.openMark(key, "", "", true, true);
        const m = this.markForm;
        m.kind = "expected_offline"; this.markDefaults(m);
        this.markForm = null;
        try { await this._hass.callWS({ ...this.markMessage(m), source: "cleanup" }); done.push(...unit.map(f => f.key)); targets.push(key); } catch (err) { last = err; }
      }
    } finally { this._tourBusy = ""; }
    if (targets.length) this.fcNotify(this.fcLogAdd({ stage: 2, action: "mark", key: done[0], keys: done, targets, n: done.length, name: this.t("fcLogSeveral", { n: targets.length }) }));
    if (done.includes(this.fcFocus)) this.fcFocus = "";
    try { await this.refreshData(); } catch (err) { this.failed(err); }
    if (last) this.failed(last);
    this.render();
  }

  // A suggestion of stage 2: what falls out often gets a note for these times.
  tourSuggestionCard(at) {
    const r = this.oftenRowOf(at.often), info = at.often.often?.info || {}, t = (k, p) => this.t(k, p), when = this.oftenWindow(info), obj = this.findObject(r.link), group = r.key.startsWith("group:"), keys = [r.key];
    this.fcCardCtx = { n: 2, keys, f: { key: r.key, object_id: r.title }, key: r.link || r.key };
    const what = t(group ? "fcSugGroup" : r.type === "device" ? "fcSugDevice" : "fcSugEntity", { when: when ? t("fcSugWhen", when) : "", facts: "" });
    const { rows: [take, no], more } = this.fcOftenAnswers(r, Boolean(when));
    const chips = [when ? "" : this.fixChip("clock-outline", r.pattern), info.episodes ? this.fixChip("chart-timeline-variant", t("fcInfoEpisodes", { n: this.formatNumber(info.episodes), days: at.often.often.days || "" })) : "", info.mean_seconds ? this.fixChip("timer-outline", t("fcInfoMean", { span: this.spanText(info.mean_seconds / 3600) })) : ""].join("");
    const line = [obj && !group ? this.fcObjectLine(obj) : this.esc(r.id), r.note ? this.esc(r.note) : ""].filter(Boolean).join(" · ");
    const sort = [{ ...take, action: "", short: take.effect, run: () => this.fcTake([r.key]) }, { ...no, action: "", run: () => this.fcNoThanks(r.key) }];
    return this.tourCard({ anim: `2:${r.key}`, card: { n: 2, key: r.link || r.key, keys, f: { key: r.key }, many: false }, icon: at.icon, name: r.title, line, chips, what, may: take.hint, object: obj ? r.link : "", groups: [{ id: "sort", name: t("fixGroupSort"), sub: t("fixGroupSortSub"), rows: sort }], menu: more, skip: true });
  }

  // Stage 4, what nothing uses: all names in view, one click marks them all.
  tourSafeCard(at) {
    const rows = at.safe, keys = at.keys, t = (k, p) => this.t(k, p), n = this.formatNumber(rows.length), found = keys.map(k => this.findingByKey(k)), oldest = found.map(f => f?.first_detected_at).filter(Boolean).sort()[0];
    this.fcCardCtx = { n: 4, keys, f: found[0] || { key: keys[0], object_id: "" }, key: "" };
    const { rows: [pick, single], rec } = this.fcRoundCollectAnswers(rows);
    const fix = [{ ...pick, action: "", body: "", plan: true, run: () => this.fcRoundPick(keys, t("fcLogSeveral", { n: rows.length })) }, { ...single, action: "", run: () => { this.round.single = true; this.render(); } }];
    return this.tourCard({
      anim: "4:collect", card: { n: 4, key: "", keys, f: { key: keys[0] }, many: true }, icon: at.icon, name: at.name, fresh: at.fresh, line: this.esc(this.fcRoundKind(rows)), chips: "", what: t("fcRoundCollectIs", { n }), may: oldest ? t("fcRoundCollectOld", { age: this.agoText(oldest) }) : "",
      body: `<div class="trnames">${this.fcRowList("objects", rows.map(r => this.fcRow(`${r.object_type}:${r.object_id}`, this.fcIcon(r.object_type), "mute", r.name, [t(r.object_type), r.kind === "disable_entity" ? t("fcRoundHint_disable_entity") : ""].filter(Boolean).join(" · "))), TOUR_NAMES)}</div>`, object: "", groups: [{ id: "fix", name: t("fixGroupFix"), sub: t("fixGroupFixShort"), rows: fix }], menu: [this.fcOwnPageItem(keys)], rec, skip: true,
    });
  }

  // Stage 5, one kind of what can wait: its names, and the time that holds for both buttons, all kinds or only this one.
  tourKindCard(at) {
    const t = (k, p) => this.t(k, p), num = v => this.formatNumber(v), total = this.stageCount(5), n = at.count, days = this.tourRestDays || this.fc.later_days || 90;
    this.fcCardCtx = { n: 5, keys: ["rest:5"], f: { key: "", object_id: "" }, key: "" };
    const rows = at.found.map(f => { const key = this.findingKey(f), obj = this.findObject(key); return this.fcRow(key, this.fcIcon(obj?.object_type || f.object_type), "mute", obj?.name || f.object_id, f.first_detected_at ? t("fcSince", { age: this.agoText(f.first_detected_at) }) : ""); });
    const followers = at.found.reduce((sum, f) => sum + this.fcFollowers(f), 0), used = this.usedWords(at.found);
    const lead = `<p class="trwhen">${t("tourRestAsk")}</p><div class="seg" role="group" aria-label="${this.esc(t("tourRestAsk"))}">${[...new Set([30, 90, 180, 365, days])].sort((a, b) => a - b).map(d => `<button type="button" class="chip${d === days ? " active" : ""}" data-tour-days="${d}" aria-pressed="${d === days}">${t("decideDays", { n: d })}</button>`).join("")}</div><p class="trwhy">${t("tourRestWhen", { date: this.tourDate(days) })}</p>`;
    const one = { id: "restkind", icon: at.icon, name: this.esc(t("tourRestOne", { n: num(n) })), hint: at.name, short: at.name, run: () => this.tourKindLater(at, days) };
    const all = { id: "restall", rec: true, icon: "mdi:clock-outline", name: this.esc(this.tCount("fcLaterGo", total)), hint: "", run: () => this.fcLater(days) };
    return this.tourCard({
      anim: at.id, card: { n: 5, key: "", keys: at.keys, f: { key: "" }, many: true }, icon: at.icon, name: at.name, line: this.esc(this.tCount("tourRestN", n)), chips: "", what: t(used || followers ? "fcRestIs" : "fcRestIsFree"), may: followers ? this.tCount("fcRestHang", followers) : "",
      body: `<div class="trnames">${this.fcRowList("objects", rows, TOUR_NAMES)}</div>`, object: "", lead, groups: [{ id: "sort", name: t("fixGroupSort"), sub: t("fixGroupSortSub"), rows: n === total ? [all] : [all, one] }],
    });
  }

  tourKindLater(at, days) {
    const run = () => this.onlyOnce("tourKindLater", () => this.fcLaterRun(days, at.count, [5], { rule: at.rule, key: at.key, name: at.name }));
    if (at.count < TOUR_ASK_FROM) return run();
    this.confirmAsk(this.tCount("fcLaterConfirm", at.count, { days }), run, { title: at.name, yes: this.t("fcLaterYes"), danger: false });
  }

  // One object of stage 4: mark or merge it, later, or keep it.
  tourRoundCard(at) {
    const r = at.row, finding = this.findingByKey(r.finding_key), link = `${r.object_type}:${r.object_id}`, obj = this.findObject(link), keys = at.keys, t = (k, p) => this.t(k, p), merge = r.kind === "merge", safe = r.group === "safe" && !merge;
    this.fcCardCtx = { n: 4, keys, f: finding || { key: r.finding_key, object_id: r.object_id }, key: link };
    const { first, sort: [later, keep], rec } = this.fcRoundAnswers(r), since = finding?.first_detected_at || "";
    const lead = merge ? { ...first, body: "", leaves: t("fixEffPage") } : { ...first, action: "", body: "", short: first.effect, plan: true, run: () => this.fcRoundPick(keys, r.name) };
    const sort = [{ ...later, action: "", short: later.effect, run: () => this.fcRoundLater(r.finding_key) }, { ...keep, action: "", run: () => this.fcRoundKeep(r.finding_key, link, r.name) }];
    const groups = [{ id: "fix", name: t("fixGroupFix"), sub: t("fixGroupFixShort"), rows: [lead] }, { id: "sort", name: t("fixGroupSort"), sub: t("fixGroupSortSub"), rows: sort }];
    if (!first.rec) groups.reverse();
    const chips = [since ? this.fixChip("calendar-search", t("fcSince", { age: this.agoText(since) })) : "", safe ? this.fixChip("link-variant-off", t("fcRoundUnused")) : ""].join("");
    const reasons = merge || safe ? "" : (r.reasons || []).filter(x => x !== "config_rewrite").map(x => t(`reason_${x}`)).join(" ");
    return this.tourCard({
      anim: `4:${r.finding_key}`, card: { n: 4, key: link, keys, f: finding || { key: r.finding_key }, many: false }, icon: at.icon, name: r.name, fresh: at.fresh, line: this.fcObjectLine(obj) || this.esc(r.object_id), chips, what: merge ? t("roundDuplicateOf", { name: r.duplicate_of || "?" }) : t(safe ? "fcRoundOneSafe" : "fcRoundOneLook"), may: reasons,
      lists: obj && !safe ? [this.fcUsersList(link, obj, finding ? [finding] : [])] : [], object: obj ? link : "", groups, menu: [this.fcOwnPageItem(keys)], rec, skip: true,
    });
  }

  tourFindingCard(n, at) {
    const card = this.fcCardFacts(n, at.unit), { f, obj, key, keys, many, main, facts, since, asked, titled } = card;
    const answers = this.fcAnswers({ ...card, checkMay: "" }), t = (k, p) => this.t(k, p);
    const stale = f.rule_id === "entity.stale" && !(many && !main);
    const chips = many && !main ? "" : this.fixChips({ ...f, impact: null }, obj || {}, { since: stale ? "" : since, outage: this.outageRule(f) && Boolean(since), cause: null, own: false, asked: Boolean(asked) });
    const device = n === 2 && obj?.object_type === "device";
    if (device) this.tourNormalAnswers(answers, key, keys);
    const alike = this.tourAlike(at), picked = this.tourPicked(alike);
    if (stale) this.tourLimitAnswers(answers, picked, keys);
    const fix = answers.fix.slice(0, FIX_SHOWN), over = answers.fix.slice(FIX_SHOWN);
    const groups = [{ id: "sort", name: t("fixGroupSort"), sub: t("fixGroupSortSub"), rows: answers.sort }, { id: "fix", name: t("fixGroupFix"), sub: t("fixGroupFixShort"), rows: fix }];
    if (fix.some(e => e.rec)) groups.reverse();
    // A login is nothing to wait for: how long it has been open is no reason, only what hangs on it is one.
    const login = f.rule_id === "config_entry.reauth", rec = login && answers.rec?.act === "fix" && this.fcCovered(f) < 5 ? { ...answers.rec, body: "" } : answers.rec;
    return this.tourCard({
      anim: `${n}:${keys.join()}`, card: { n, key, keys, f, many, critical: answers.critical || picked.some(x => this.findingCritical(x)), key1: alike[0]?.key, alike: alike.length > 1 ? alike.map(x => x.key) : null, picked: picked.map(x => x.key) }, alike, picked, icon: at.icon, name: n === 2 && asked ? card.question.replace("\u0001", titled.plain) : titled.plain, fresh: at.fresh, line: card.objLine, chips, what: facts.what, may: facts.may, facts: stale ? this.tourStaleFacts(f) : [],
      chart: many && !main ? "" : this.fxChart(f), lists: facts.lists, object: obj ? key : "", groups, over, menu: answers.more([]), rec, skip: true, went: login ? this.tourWentHtml(f.key) : "", login,
    });
  }

  // The way to a new login leads to Home Assistant: from then on the card says that Housekeeper looks again, and how that went.
  tourLeave() {
    const c = this._tourCard, obj = c && this.findObject(this.findingKey(c.f));
    if (!c?.login) return;
    this.tourWent = { key: c.f.key, stage: c.n, name: obj?.name || c.f.object_id, state: "away" };
    this.render();
  }

  tourWentHtml(key) {
    const went = this.tourWent?.key === key ? this.tourWent.state : "";
    if (!went) return "";
    const [tone, text] = { away: ["info", "tourWentAway"], look: ["info", "tourWentLook"], open: ["warn", "tourWentOpen"], error: ["warn", "fixLiveError"] }[went];
    return `<div class="trwent">${this.notice(tone, this.t(text))}<button type="button" class="btn" data-tour-look${went === "look" || this.busy ? " disabled" : ""}><ha-icon icon="mdi:magnify"></ha-icon>${this.t("fcRecheckBtn")}</button></div>`;
  }

  // A quick look whether Home Assistant still asks for the login; only when it does not, a scan, which closes the finding.
  async tourLook() {
    const went = this.tourWent;
    if (!went || went.state === "look" || this.busy) return;
    went.state = "look"; this.render();
    let result;
    try { ({ result } = await this._hass.callWS({ type: "ha_housekeeper/fix_check", finding_key: went.key })); } catch (err) { result = err?.code === "not_found" ? "gone" : "error"; }
    if (this.tourWent !== went) return;
    if (!["open", "error"].includes(result)) {
      // Not in the latest scan any more: that one is only fetched.
      await this.load(result !== "gone");
      if (this.tourWent !== went) return;
      result = this.error ? "error" : "open";
    }
    went.state = result;
    this.render();
  }

  // After each load of the findings: the one whose login was opened is gone, by the look of the card or a scan in the background.
  tourWentSettle() {
    const went = this.tourWent;
    if (!went || this.data?.meta?.preliminary || (this.data?.findings || []).some(f => f.key === went.key)) return;
    this.tourWent = null;
    if (!this.fc?.state) return;
    this.fcLogAdd({ stage: went.stage, key: went.key, keys: [went.key], n: 1, action: "fixed", name: went.name });
    this.toast(this.t("fcRecheckDone"));
  }

  // The figures that decide whether a silent sensor is out or only slow: its last report, the limit, the longest pause.
  tourStaleFacts(f) {
    const ev = f.evidence?.[0] || {}, t = (k, p) => this.t(k, p), days = h => (h < 48 ? this.spanText(h) : t("decideDays", { n: this.formatNumber(Math.round(h / 24)) }));
    const own = this.findObject(this.findingKey(f))?.stale_override != null, last = Date.parse(ev.last_activity);
    return [
      { label: t("tourFactLast"), value: (Number.isFinite(last) && this.agoText(ev.last_activity)) || t("tourPauseNone"), sub: Number.isFinite(last) ? new Date(last).toLocaleDateString(this.lang) : "" },
      ev.limit_hours ? { label: t("tourFactLimit"), value: days(ev.limit_hours), sub: t(own ? "tourLimitOwn" : "tourLimitDefault") } : null,
      { label: t("tourFactPause"), value: ev.longest_pause_hours ? days(ev.longest_pause_hours) : t("tourPauseNone"), sub: "" },
    ].filter(Boolean);
  }

  // The card, from top to bottom: what is the matter (with the figures ``facts`` that decide it), "What should happen?",
  // then what else is known.
  tourCard({ anim, card, icon, name, fresh, line, chips, what, may, facts = [], chart = "", lists = [], body = "", object, groups, over = [], menu = [], rec, skip, lead = "", foot = "", went = "", login = false, alike = [], picked = [] }) {
    const t = (k, p) => this.t(k, p), esc = v => this.esc(v), id = card.keys.join();
    const all = groups.flatMap(g => g.rows), recEntry = all.find(e => e.rec && !e.off) || null;
    const numbered = [...(recEntry ? [recEntry] : []), ...groups.flatMap(g => g.rows.filter(e => e !== recEntry))];
    this._tourCard = { ...card, id, login, entries: [...numbered, ...over], numbered };
    // The ways of a finding come a moment after its card: a click or key on its way was meant for the order before.
    const order = numbered.map(e => e.id).join("\n");
    if (this._tourOrder?.id === id && this._tourOrder.order !== order) this._tourSaid = Date.now();
    this._tourOrder = { id, order };
    const isNew = fresh ? `<span class="fixchip new"><ha-icon icon="mdi:new-box"></ha-icon>${t("fcNewPill")}</span>` : "";
    const figures = facts.length ? `<dl class="trfacts">${facts.map(x => `<div><dt>${esc(x.label)}</dt><dd>${esc(x.value)}${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</dd></div>`).join("")}</dl>` : "";
    const head = `<div class="trhead"><div class="trname"><span class="fcii fcii-blue"><ha-icon icon="${icon}"></ha-icon></span><div><h3 tabindex="-1">${esc(name)}</h3>${line ? `<span class="objline">${line}</span>` : ""}</div>${this.tourAbout(object)}</div>${chips || isNew ? `<div class="fixchips">${chips}${isNew}</div>` : ""}<p class="trwhat">${esc(what)}</p>${may ? `<p class="trmay">${esc(may)}</p>` : ""}${figures}</div>`;
    const btn = e => this.tourButton(e, numbered.indexOf(e) + 1, e === recEntry);
    // The recommended answer with its reason, else the reason why none is.
    const why = rec?.body && rec.body !== recEntry?.hint ? `<p class="trwhy">${recEntry ? "" : `<b>${esc(t("fcRecLabel"))}: ${esc(rec.head)}</b> `}${esc(rec.body)}</p>` : "";
    const first = recEntry ? `<div class="trrec"><small class="fceyebrow">${t("fcRecLabel")}</small>${btn(recEntry)}${why}</div>` : why;
    const rest = groups.map(g => ({ ...g, rows: g.rows.filter(e => e !== recEntry) })).filter(g => g.rows.length).map(g => `<div class="trgrp"><div class="fixgrp"><span class="eb">${esc(g.name)}</span><small>${esc(g.sub)}</small></div><div class="trlines">${g.rows.map(btn).join("")}</div></div>`).join("");
    const open = over.some(e => this.tourOpenId() === e.id) || this.tourMoreOn === id;
    const items = menu.map(m => `<button type="button" class="trans" ${m.attrs}><ha-icon icon="${m.icon}"></ha-icon><span><b>${esc(m.name)}</b><small>${esc(m.hint)}</small></span></button>`).join("");
    const more = over.length || menu.length ? `<details class="trmoreways" data-tour-ways="${esc(id)}"${open ? " open" : ""}><summary>${t("tourMoreWays")}</summary>${over.map(btn).join("")}${items}</details>` : "";
    const skipBtn = skip ? `<button type="button" class="btn quiet trskip" data-tour-skip>${t("tourSkip")}</button>` : "";
    const keysHint = numbered.length > 1 ? `<small class="trkeys">${t("tourKeys", { n: Math.min(9, numbered.length) })}</small>` : "";
    const question = picked.length > 2 ? t("tourAskAll", { n: this.formatNumber(picked.length) }) : t(picked.length === 2 ? "tourAskBoth" : "fcAsk");
    const both = this.tourAlikeHtml(alike, picked, Boolean(recEntry && !this.tourForAll(recEntry)));
    const ask = `<section class="trask${this._tourBusy === "*" ? " busy" : ""}" aria-label="${esc(question)}"${this._tourBusy === "*" ? ' aria-busy="true"' : ""}><h4>${esc(question)}</h4>${both}${lead}${first}${went}${rest}${more}<div class="trfoot">${skipBtn}${keysHint}</div>${foot}</section>`;
    const rows = lists.map(l => `<div class="trlistbox"><h4>${esc(l.head)}</h4>${l.note ? `<p>${esc(l.note)}</p>` : ""}${l.rows.length ? this.fcRowList(l.id, l.rows) : ""}</div>`).join("");
    const below = `${chart}${body}${rows}`;
    return `<section class="panel fccard trcard${this.fcAnim(anim)}"><!--tourbar-->${head}${ask}${below ? `<div class="trrest">${below}</div>` : ""}</section>`;
  }

  // The way to the page of the object, beside its name; a phone shows the icon only.
  tourAbout(key) { return key ? `<button type="button" class="trabout" data-object="${this.esc(key)}"><ha-icon icon="mdi:information-outline"></ha-icon><span>${this.t("tourObject")}</span></button>` : ""; }

  // What an answer is on the card: a plan to mark, a form that folds open, another button of the panel (it leaves the
  // card or opens a page), or a decision that holds at once.
  tourKind(e) {
    if (e.off) return "off";
    if (e.run) return e.plan ? "plan" : "run";
    if (e.kind) return "decide";
    if (e.id === "mark" || e.id === "unknown" || e.body) return "fold";
    if (/^<button[^>]*data-fc-plan=/.test(e.action || "")) return "plan";
    return /^<(button|a)\b[^>]*>/.test(e.action || "") ? "other" : "fold";
  }

  // Which form of the card is open; the note and the rule for "unknown" have a state of their own.
  tourOpenId() {
    const c = this._tourCard;
    if (this.markForm && this.fcMarkCtx) return "mark";
    if (this.excForm?.here && c?.keys.includes(this.excForm.fcKey)) return "unknown";
    return this.tourFold && this.tourFold.card === c?.id ? this.tourFold.id : "";
  }

  // What one click does, in a few words beside the name of the answer: when it comes back, what it changes, where it leads.
  tourHint(e) {
    if (this._tourCard.picked?.length > 1 && !this.tourForAll(e)) return this.t("tourAlikeOwn");
    if (e.id === "mark") return e.hint ? this.t("tourNoteShort") : "";
    if (!e.kind) return e.short || this.fixShort(e.hint); // the first sentence; the whole text is the tooltip
    if (e.kind === "ignore") return this.t("tourWrongShort");
    const days = this.tourHintDays(e);
    return days ? this.t("tourUntil", { date: this.tourDate(days) }).replace(/[.。]$/, "") : e.hint;
  }

  tourHintDays(e) { return e.kind === "snooze" ? this.fc?.later_days || 90 : this.keepDays(this._tourCard.critical); }

  // The same in full, as the tooltip.
  tourHintFull(e) {
    if (!e.kind) return [e.hint, e.leaves].filter(Boolean).join(" ");
    const count = Math.max(this._tourCard.keys.length, this._tourCard.picked?.length || 0), many = count > 1, n = this.formatNumber(count);
    if (e.kind === "ignore") return this.t(many ? "fcIgnoreHintMany" : "fcIgnoreHint", { n });
    const days = this.tourHintDays(e);
    if (!days) return e.hint;
    return this.t(e.kind === "snooze" ? (many ? "fcLaterHintAll" : "fcLaterHint") : many ? "fcKeepHintMany" : "fcKeepHint", { n, date: this.tourDate(days) });
  }

  tourDate(days) { return new Date(Date.now() + days * 864e5).toLocaleDateString(this.lang); }

  tourButton(e, num, rec) {
    const kind = this.tourKind(e), open = kind === "fold" && this.tourOpenId() === e.id, hint = this.tourHint(e);
    const tag = kind === "plan" ? `<em>${this.t("tourPlanTag")}</em>` : kind === "off" ? `<em>${this.t("fcOffRow")}</em>` : kind === "other" && (e.effect === "tab" || e.leaves) ? `<em${rec ? "" : ' class="sr-only"'}>${this.t(e.effect === "tab" ? "tourHaTag" : "tourPageTag")}</em>` : "";
    const digit = num && num <= 9 ? `<kbd aria-hidden="true">${num}</kbd>` : "";
    const end = kind === "fold" ? `<ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon>` : kind === "other" ? `<ha-icon icon="mdi:arrow-right"></ha-icon>` : "";
    const inner = `<ha-icon icon="${e.icon}"></ha-icon><span><b>${e.name}</b>${hint ? `<small>${this.esc(hint)}</small>` : ""}${tag}</span>${digit}${end}`;
    const full = this.tourHintFull(e), own = `class="trans${rec && !open ? " rec" : ""}"${full && full !== hint ? ` title="${this.esc(full)}"` : ""} data-tour-answer="${this.esc(e.id)}"`;
    if (kind === "other") {
      // The button of another part of the panel keeps what it does; only its look is the one of the card.
      const [, tag0, attrs] = e.action.match(/^<(button|a)\b([^>]*)>/);
      return `<${tag0} ${own} data-tour-way${attrs.replace(/\s(class|title)="[^"]*"/g, "")}>${inner}</${tag0}>`;
    }
    const extra = kind === "fold" ? ` aria-expanded="${open}"` : kind === "plan" ? ` data-tour-plan${this.planBusy ? " disabled" : ""}` : kind === "off" ? ' aria-disabled="true"' : "";
    return `<button type="button" ${own}${extra}>${inner}</button>${open ? `<div class="trform">${this.tourForm(e)}</div>` : ""}`;
  }

  // The form of an answer that asks for more than a click.
  tourForm(e) {
    if (e.id === "mark" && this.markForm) return this.fcMarkBody(this.markForm);
    if (e.id === "unknown") return this.excFormHtml(this.excForm);
    const action = e.action && !e.off ? (e.effect === "queue" ? this.fixFootBtn(e.action, this.esc(this.t("fcQueueBtn", { label: String(e.name).replace(/<[^>]*>/g, "") }))) : /^<button/.test(e.action) ? this.fixFootBtn(e.action, this.fixLabel(e.action)) : e.action) : "";
    // A way that is only advice is done by the person; Housekeeper looks afterwards.
    if (!e.body && !action) return `<div class="mbtns"><button type="button" class="btn" data-fc-recheck="${this.esc(this._tourCard.f.key)}">${this.t("fcRecheckBtn")}</button></div>`;
    return `${e.body || ""}${action ? `<div class="mbtns">${action}</div>` : ""}`;
  }

  // Too soon after the last answer, or while an answer to this card is being saved.
  tourHeld(card = this._tourCard) {
    return Date.now() - (this._tourSaid || 0) < TOUR_GUARD_MS || Boolean(this._tourBusy && (this._tourBusy === "*" || this._tourBusy === card?.id)) || Boolean(this.markForm?.busy);
  }

  // Answers the open card as a click on its button does. True when the answer was taken or its form opened.
  async tourAnswer(id) {
    const card = this._tourCard, e = card?.entries.find(x => x.id === id), kind = e && this.tourKind(e);
    if (!e || kind === "off" || this.tourHeld(card)) return false;
    if (kind === "other") { const el = this.shadowRoot?.querySelector?.(`[data-tour-answer="${id.replace(/["\\]/g, "\\$&")}"]`); el?.click?.(); return Boolean(el); }
    if (kind === "fold") { await this.tourFoldSet(e); return true; }
    if (kind === "plan" && this.planBusy) return false;
    if (card.picked?.length > 1 && this.tourForAll(e)) { await this.tourRunPicked(card, e.name, () => (e.run ? e.run(card) : this.onlyOnce("fcDecide", () => this.fcDecide(card.picked, e.kind, null, true)))); return true; }
    this._tourSaid = Date.now(); this._tourWant = "";
    this._tourBusy = card.id;
    try { await this.tourAnswerRun(card, e, kind); } finally { if (this._tourBusy === card.id) this._tourBusy = ""; }
    // The heading of the next card has the focus, also when a key gave the answer: a second Enter answers nothing.
    if (!card.keys.includes(this.tourAt(this.fcWiz?.step)?.key)) this.tourShow(true);
    return true;
  }

  async tourAnswerRun(card, e, kind) {
    if (e.run) await e.run(card);
    else if (kind === "plan") {
      const attr = name => (e.action.match(new RegExp(`${name}="([^"]*)"`))?.[1] || "").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      this.fcQueueAdd(attr("data-key") || card.key, JSON.parse(attr("data-fc-plan")), attr("data-label") || String(e.name).replace(/<[^>]*>/g, ""));
    } else await this.onlyOnce("fcDecide", () => this.fcDecide(card.keys, e.kind));
  }

  async tourFoldSet(e) {
    const c = this._tourCard, open = this.tourOpenId() === e.id;
    this.tourFold = null; this.decide = null;
    if (this.excForm?.here) this.excForm = null;
    if (e.id === "mark") return this.fcMarkOpen(c.key, c.keys); // it closes when it was open
    this.markForm = null; this.fcMarkCtx = null;
    if (!open && e.id === "unknown") return this.excUnknownOpen(c.f.key, c.keys);
    if (!open) this.tourFold = { card: c.id, id: e.id };
    this.render();
  }

  // The number keys answer the open card. Not while something else has the keyboard: a field, a dialog, the search, a menu,
  // another part of Home Assistant.
  tourKey(ev) {
    if (!this.tourOn() || !(this.fcWiz.step >= 1 && this.fcWiz.step <= 5) || !this._tourCard || this.fcWiz.history || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || ev.repeat || ev.defaultPrevented || !/^[1-9]$/.test(String(ev.key))) return false;
    const path = ev.composedPath?.() || [], from = path[0];
    if (!path.includes(this) && from?.localName !== "body") return false;
    if (from?.isContentEditable || (from?.matches?.("input,textarea,select") && !from.matches("[data-tour-alike],[data-tour-alike-one]"))) return false;
    if (this.quickOpen || this.quickShown || this.menuOpen || this.navOpen || this.confirmState || this.activeModal() || this.shadowRoot?.querySelector?.("details.rowmenu[open]")) return false;
    const e = this._tourCard.numbered[Number(ev.key) - 1];
    if (!e || this.tourKind(e) === "off") return false;
    ev.preventDefault(); ev.stopPropagation();
    this.tourAnswer(e.id);
    return true;
  }

  tourSkip() {
    const c = this._tourCard, list = this.tourCards(this.fcWiz.step), at = this.tourAt(this.fcWiz.step, list);
    if (!c || this.tourHeld(c)) return;
    this._tourSaid = Date.now(); this._tourWant = "";
    if (!at?.skipped) this.fcLogAdd({ stage: this.fcWiz.step, key: c.keys[0], keys: c.keys, action: "skip" });
    this.decide = null; this.markForm = null; this.fcMarkCtx = null; this.tourFold = null; this.fcFocus = "";
    this.render();
    this.tourShow(true);
  }

  // An answered card: what was said, until when it holds, and the way to take it back. Looking at it changes nothing.
  tourDoneCard({ entry, icon, name, answer, final }) {
    const t = (k, p) => this.t(k, p), esc = v => this.esc(v), f = this.findingByKey(entry.key) || this.findingByKey(entry.keys?.[0]), info = f?.ignored ? f.ignore_info || {} : {};
    const whole = entry.action === "later_all", key = whole ? "" : entry.object || (f ? this.findingKey(f) : ""), obj = this.findObject(key), decided = ["keep", "later", "hidden"].includes(entry.action);
    const day = v => new Date(v).toLocaleDateString(this.lang), at = Date.parse(entry.at) ? t("tourAnsweredAt", { date: day(entry.at) }) : "";
    const until = (decided || whole) && info.until ? t("tourUntil", { date: day(info.until) }) : "", reason = decided && info.reason ? info.reason : "";
    const names = (entry.keys || []).length > 1 ? (entry.keys || []).map(k => this.findingByKey(k)).filter(Boolean).map(x => { const k = this.findingKey(x), o = this.findObject(k); return this.fcRow(k, this.fcIcon(o?.object_type), "mute", o?.name || x.object_id, this.fcShortSaid(x)); }) : [];
    const edit = decided && f?.ignored ? `<button type="button" class="btn" data-fc-edit="${esc(entry.id)}">${t("fcEdit")}</button>` : "";
    const back = final ? `<p class="factnote">${t("tourFinal")}</p>` : `<button type="button" class="btn" data-fc-undo="${esc(entry.id)}"><ha-icon icon="mdi:undo"></ha-icon>${t("tourTakeBack")}</button>`;
    return `<section class="panel fccard trcard trsaid${this.fcAnim(`done:${entry.id}`)}"><!--tourbar--><div class="trhead"><div class="trname"><span class="fcii fcii-green"><ha-icon icon="${icon}"></ha-icon></span><div><h3 tabindex="-1">${esc(name)}</h3><span class="objline">${esc(at)}</span></div>${this.tourAbout(obj ? key : "")}</div><p class="trwhat">✓ ${esc(answer)}</p>${[reason, until].filter(Boolean).map(x => `<p class="trmay">${esc(x)}</p>`).join("")}</div><section class="trask"><div class="mbtns">${final ? "" : back}${edit}</div>${final ? back : ""}<div class="trfoot"><button type="button" class="btn quiet" data-tour-go>${t("tourToOpen")}</button></div></section>${names.length ? `<div class="trrest">${this.fcRowList(`said:${entry.id}`, names)}</div>` : ""}</section>`;
  }

  bindTourCards(root) {
    // The buttons of other parts of the panel are bound there.
    root.querySelectorAll("[data-tour-answer]:not([data-tour-way])").forEach(el => el.onclick = () => this.tourAnswer(el.dataset.tourAnswer));
    root.querySelectorAll("[data-tour-way]").forEach(el => el.addEventListener("click", ev => { if (this.tourHeld()) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true));
    root.querySelectorAll("[data-tour-way][data-ha-path]").forEach(el => el.addEventListener("click", () => this.tourLeave()));
    root.querySelector("[data-tour-look]")?.addEventListener("click", () => this.tourLook());
    root.querySelector("[data-tour-limit]")?.addEventListener("submit", ev => { ev.preventDefault(); this.tourLimitSet(Math.round(Number(ev.target.querySelector("[data-tour-limit-days]").value))); });
    root.querySelector("[data-tour-alike]")?.addEventListener("change", ev => this.tourAlikeSet(ev.target.checked));
    root.querySelectorAll("[data-tour-alike-one]").forEach(el => el.addEventListener("change", () => this.tourAlikeOne(el.dataset.tourAlikeOne, el.checked)));
    root.querySelector("[data-tour-allnormal]")?.addEventListener("click", () => this.tourAllNormal());
    root.querySelectorAll("[data-tour-days]").forEach(el => el.addEventListener("click", () => { this.tourRestDays = Number(el.dataset.tourDays); this.render(); }));
    root.querySelector("[data-tour-skip]")?.addEventListener("click", () => this.tourSkip());
    root.querySelector("[data-tour-go]")?.addEventListener("click", () => { this.tourDone = ""; this.render(); this.tourShow(true); });
    root.querySelectorAll("[data-tour-ways]").forEach(el => el.addEventListener("toggle", () => { this.tourMoreOn = el.open ? el.dataset.tourWays : ""; }));
  }
}
