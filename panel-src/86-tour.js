// TourMixin: the cleanup tour in its new form, over the whole width. At the left the cards of the stage, those still to be
// answered and those that are; beside them the open card. Stages, answers, history and undo are those of the classic form
// (85-first-cleanup.js), which stays under Settings › View, so both show the same record.
Object.assign(TEXT.de, {
  tourLeft: "noch {n} von {m} Karten", tourLeftNone: "Alle {m} Karten beantwortet", tourLeftNone1: "Die Karte ist beantwortet", tourCardsLabel: "Karten", tourFold: "Karten (noch {n})", tourDoneHead: "Beantwortet", tourMore: "{n} weitere anzeigen", tourSkippedTag: "übersprungen", tourOneCases: "Einzelne Fälle", tourSkippedHead: "Übersprungen", tourSilentFor: "still seit {span}",
});
Object.assign(TEXT.en, {
  tourLeft: "{n} of {m} cards left", tourLeftNone: "All {m} cards answered", tourLeftNone1: "The card is answered", tourCardsLabel: "Cards", tourFold: "Cards ({n} left)", tourDoneHead: "Answered", tourMore: "Show {n} more", tourSkippedTag: "skipped", tourOneCases: "Single cases", tourSkippedHead: "Skipped", tourSilentFor: "silent for {span}",
});
const TOUR_OPEN_ROWS = 40, TOUR_DONE_ROWS = 20;

class TourMixin {
  tourOn() { return !this.isClassic() && this.fcWizOn() && !this.selected && !this.fcWiz?.look; }

  // The skipped cards of a stage of findings, built and ordered like those of ``fcUnits``.
  tourSkippedUnits(n) {
    const skipped = this.fcSkipKeys(n);
    if (!skipped.size) return [];
    const away = new Set(this.fcLogGet().filter(e => e.stage === n && ["pick", "ran"].includes(e.action)).flatMap(e => e.keys || [e.key]));
    const list = this.stageOpen(n).filter(f => skipped.has(f.key) && !away.has(f.key)).sort((a, b) => this.impactScore(b) - this.impactScore(a) || a.key.localeCompare(b.key)), units = new Map();
    for (const f of list) { const id = n === 3 ? this.ownerKey(f) : f.key; (units.get(id) || units.set(id, []).get(id)).push(f); }
    return [...units.values()];
  }

  tourUnitCard(n, unit, skipped) {
    const many = unit.length > 1, key = many ? this.ownerKey(unit[0]) : this.findingKey(unit[0]), obj = this.findObject(key);
    const sub = many ? this.t("fcLogN", { n: this.formatNumber(unit.length) }) : this.fcPlainParts(unit[0], key, obj).what;
    return { id: `${n}:${n === 3 ? this.ownerKey(unit[0]) : unit[0].key}`, keys: unit.map(f => f.key), key: unit[0].key, unit, icon: this.fcIcon(obj?.object_type), name: obj?.name || unit[0].object_id, sub, skipped, fresh: this.fcIsNew(unit) };
  }

  tourOftenCard(x, skipped) {
    const r = this.oftenRowOf(x);
    return { id: `2:${r.key}`, keys: [r.key], key: r.key, often: x, icon: r.key.startsWith("group:") ? "mdi:devices" : this.fcIcon(r.type), name: r.title, sub: r.pattern, skipped };
  }

  // Stage 4: what nothing uses is one card until it is gone through one by one; ``null`` while the round loads.
  tourRoundCards() {
    const queue = this.fcRoundQueue();
    if (!queue) return null;
    const skipKeys = this.fcSkipKeys(4), waiting = this.fcRoundOpen().filter(r => r.group !== "blocked" && !this.round.picked.has(r.finding_key) && skipKeys.has(r.finding_key));
    const one = (r, skipped) => ({ id: `4:${r.finding_key}`, keys: [r.finding_key], key: r.finding_key, row: r, icon: this.fcIcon(r.object_type), name: r.name, sub: r.kind === "merge" ? this.t("roundDuplicateOf", { name: r.duplicate_of || "?" }) : this.t(`fcRoundHint_${r.kind}`), skipped, fresh: this.fcIsNew([this.findingByKey(r.finding_key)]) });
    const cards = (rows, skipped) => {
      const safe = this.fcRoundSafe(rows), together = safe.length >= 2 && !this.round.single ? safe : [];
      const all = together.length ? [{ id: `4:safe${skipped ? ":skipped" : ""}`, keys: together.map(r => r.finding_key), key: together[0].finding_key, safe: together, icon: "mdi:playlist-remove", name: this.t("fcRoundCollectName", { n: this.formatNumber(together.length) }), sub: this.fcRoundKind(together), skipped, fresh: this.fcIsNew(together.map(r => this.findingByKey(r.finding_key))) }] : [];
      return [...all, ...rows.filter(r => !together.includes(r)).map(r => one(r, skipped))];
    };
    return [...cards(queue, false), ...cards(waiting, true)];
  }

  // The cards of a stage as the list at the left shows them: open ones in the order of the tour with the skipped at the
  // end, and the answers, the newest first. An entry that answered no card (follow-ups, "do not delete") is in the history only.
  tourCards(n) {
    let open, loading = false;
    if (n === 4) { open = this.tourRoundCards(); if (!open) { open = []; loading = true; } }
    else if (n === 5) open = this.tourKinds();
    else {
      const waiting = n === 2 ? this.fcSkipped(2) : null, often = n === 2 ? this.oftenSuggestions?.() || [] : [];
      open = [...often.filter(x => !waiting.has(x.key)).map(x => this.tourOftenCard(x, false)), ...this.fcUnits(n).map(u => this.tourUnitCard(n, u, false)), ...often.filter(x => waiting.has(x.key)).map(x => this.tourOftenCard(x, true)), ...this.tourSkippedUnits(n).map(u => this.tourUnitCard(n, u, true))];
    }
    if ([1, 3].includes(n)) open = this.tourGroups(open).flatMap(g => g.cards);
    const done = this.fcLogGet().filter(e => e.stage === n && e.action !== "skip" && e.n !== 0).reverse().map(entry => this.tourDoneRow(entry));
    return { open, done, loading };
  }

  // The open cards of the stages 1 and 3 by what is the matter, from two of a kind on; the rest are single cases, what was
  // skipped comes last. A group stands where its first card would, so the most important card of the stage stays the first.
  tourGroups(open) {
    const rule = c => (c.unit?.length === 1 ? c.unit[0].rule_id : ""), count = new Map(), groups = new Map();
    for (const c of open) if (!c.skipped && rule(c)) count.set(rule(c), (count.get(rule(c)) || 0) + 1);
    for (const c of open) {
      const id = c.skipped ? "skipped" : count.get(rule(c)) > 1 ? rule(c) : "one";
      if (!groups.has(id)) groups.set(id, { id, name: id === "skipped" ? this.t("tourSkippedHead") : id === "one" ? this.t("tourOneCases") : this.tourKindName(c.unit[0]), cards: [] });
      groups.get(id).cards.push(c);
    }
    const skipped = groups.get("skipped");
    if (skipped) { groups.delete("skipped"); groups.set("skipped", skipped); }
    return [...groups.values()];
  }

  // What tells a card of a group from the others: the device or the area, and how long a sensor has been silent.
  tourRowSub(c) {
    const f = c.unit[0], o = this.findObject(this.findingKey(f)), device = o?.object_type === "entity" && o.device_id ? this.findObject(`device:${o.device_id}`) : null;
    const place = (device?.name && device.name !== c.name ? device.name : "") || (o ? this.areaName(o) : ""), idle = f.rule_id === "entity.stale" && f.evidence?.[0]?.idle_hours;
    return [place, idle ? this.t("tourSilentFor", { span: this.spanText(idle) }) : ""].filter(Boolean).join(" · ");
  }

  // Stage 5: what can wait, one card for each kind of finding, the largest first.
  tourKinds() {
    const kinds = new Map();
    for (const f of this.stageOpen(5)) kinds.set(f.rule_id, [...(kinds.get(f.rule_id) || []), f]);
    const sorted = [...kinds].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)), most = sorted[0]?.[1].length || 1;
    return sorted.map(([rule, found]) => ({ id: `5:${rule}`, keys: [`rest:${rule}`], key: `rest:${rule}`, rule, found, count: found.length, share: Math.round((100 * found.length) / most), icon: this.fcIcon(found[0].object_type), name: this.tourKindName(found[0]), sub: "", skipped: false }));
  }

  // The kind of a finding without naming its object.
  tourKindName(f) {
    const text = this.t(f.rule_id), sub = f.rule_id.split(".")[1] || f.rule_id;
    return text === f.rule_id ? this.t(sub) : text;
  }

  // How many cards an answer stands for: a note for several devices or suggestions, the kinds put off in stage 5.
  tourEntryCards(e) {
    if (e.cards > 0) return e.cards;
    if (e.stage === 2 && e.action === "mark") return Math.max(1, e.keys?.length || 1);
    if (e.action === "later_all") return Math.max(1, new Set((e.keys || []).map(k => this.findingByKey(k)?.rule_id).filter(Boolean)).size);
    return 1;
  }

  tourDoneRow(entry) {
    // An answer for several objects without a name of its own is not named after the first of them.
    const many = !entry.name && (entry.action === "later_all" || (entry.n ?? 1) > 1), whole = many && entry.action === "later_all" ? this.t("fcStage5") : many ? this.t("fcLogN", { n: this.formatNumber(entry.n ?? 1) }) : "";
    const f = this.findingByKey(entry.key || entry.keys?.[0]), obj = this.findObject(entry.object || (f ? this.findingKey(f) : entry.key));
    return { id: `done:${entry.id}`, entry, icon: this.fcIcon(obj?.object_type), name: entry.name || whole || obj?.name || f?.object_id || this.t("fcLogN", { n: this.formatNumber(entry.n ?? 1) }), answer: this.fcEntryLabel(entry), final: FC_FINAL_ACTIONS.includes(entry.action) };
  }

  // The card that is open: the one that was, as long as it is in the list, else the first that is not skipped. It is
  // remembered by its finding, so a scan that brings another order leaves it open.
  tourAt(n, list = this.tourCards(n)) {
    const said = this.tourDone ? list.done.find(c => c.id === this.tourDone) : null;
    if (said) return said;
    this.tourDone = "";
    // An answer taken back: its card opens as soon as the stage names it again, which may be after the next answer of the server.
    if (this._tourWant && list.open.some(c => c.keys.includes(this._tourWant))) { this.fcFocus = this._tourWant; this._tourWant = ""; }
    const at = list.open.find(c => c.keys.includes(this.fcFocus)) || list.open.find(c => !c.skipped && this._tourAfter?.includes(c.key)) || list.open.find(c => !c.skipped) || null;
    // The card after this one is the next to open, also when the person began in the middle of the list.
    if (at) { this.fcFocus = at.key; this._tourAfter = list.open.slice(list.open.indexOf(at) + 1).map(c => c.key); }
    return at;
  }

  tourOpen(id) {
    const n = this.fcWiz?.step, list = this.tourCards(n), card = [...list.open, ...list.done].find(c => c.id === id);
    if (!card) return;
    this.tourDone = card.entry ? id : ""; this._tourWant = "";
    if (!card.entry) { this.fcFocus = card.key; if (n === 4) this.fcNewAt = { id, stage: 4, key: card.key }; }
    this.decide = null; this.markForm = null; this.fcMarkCtx = null; this.tourFold = null; this.tourListOn = false;
    this.render();
    this.tourShow(true);
  }

  // The button that led to another page is gone with the page before: the heading of the new one takes the focus, so the
  // keyboard goes on from there. A focus that is somewhere stays.
  tourFocusBack() {
    if (!this._tourFocus || !this.shadowRoot?.querySelector?.(".fccard,.trhero")) return;
    this._tourFocus = false;
    if (!this.shadowRoot.activeElement) this.tourShow(true);
  }

  // Brings the open card into view where its top is not, and the focus to its heading.
  tourShow(focus = false) {
    const card = this.shadowRoot?.querySelector?.(".fccard,.trhero"), top = card?.getBoundingClientRect?.().top;
    if (!card) return;
    if (top < 60 || top > (globalThis.innerHeight || 800) * 0.6) card.scrollIntoView?.({ block: "start" });
    const head = focus && card.querySelector("h3,h2");
    if (head) { head.setAttribute("tabindex", "-1"); head.focus({ preventScroll: true }); }
  }

  // ``group``: the heading above the row says what is the matter, or that it was skipped.
  tourRow(c, at, group = "") {
    const tag = group === "skipped" ? "" : c.fresh ? `<span class="pill warn">${this.t("fcNewPill")}</span>` : c.skipped ? `<span class="pill mute">${this.t("tourSkippedTag")}</span>` : "";
    const mark = c.entry ? `<span class="fcii fcii-green"><ha-icon icon="mdi:check"></ha-icon></span>` : `<span class="fcii fcii-mute"><ha-icon icon="${c.icon}"></ha-icon></span>`;
    const sub = c.entry ? c.answer : group && !["one", "skipped"].includes(group) ? this.tourRowSub(c) : c.sub, share = c.share ? `<i class="trshare"><i style="width:${c.share}%"></i></i>` : "", count = c.count ? `<em>${this.formatNumber(c.count)}</em>` : "";
    return `<li><button type="button" class="trrow${c.entry ? " done" : ""}" data-tour-open="${this.esc(c.id)}"${at?.id === c.id ? ' aria-current="true"' : ""}>${mark}<span><b>${this.esc(c.name)}</b>${sub ? `<small>${this.esc(sub)}</small>` : ""}${share}</span>${tag}${count}</button></li>`;
  }

  // Rows up to a number, the rest on a click; the open card is always among them.
  tourRows(which, cards, limit, at) {
    const all = this.tourAll === which || cards.length <= limit, shown = all ? cards : cards.slice(0, limit), beyond = !all && at && cards.indexOf(at) >= limit ? at : null;
    const more = all ? "" : `<button type="button" class="link trmore" data-tour-more="${which}">${this.t("tourMore", { n: this.formatNumber(cards.length - limit) })}</button>`;
    const rows = [...shown, ...(beyond ? [beyond] : [])], groups = which === "open" && [1, 3].includes(this.fcWiz?.step) ? this.tourGroups(cards) : [];
    if (!groups.length || (groups.length === 1 && groups[0].id === "one")) return `<ul class="trrows">${rows.map(c => this.tourRow(c, at)).join("")}</ul>${more}`;
    const drawn = new Set(rows);
    return `${groups.map(g => { const mine = g.cards.filter(c => drawn.has(c)); return mine.length ? `<h3 class="trgh"><span>${this.esc(g.name)}</span><em>${this.formatNumber(g.cards.length)}</em></h3><ul class="trrows">${mine.map(c => this.tourRow(c, at, g.id)).join("")}</ul>` : ""; }).join("")}${more}`;
  }

  tourList(n, list, at) {
    const left = list.open.length, answered = list.done.reduce((c, x) => c + this.tourEntryCards(x.entry), 0), total = left + answered, pct = list.loading ? 0 : total ? Math.round((100 * answered) / total) : 100, num = v => this.formatNumber(v);
    const said = n === 5 && left ? this.tCount("fcRestHead", this.stageCount(5)) : list.loading ? this.t("loading") : left ? this.t("tourLeft", { n: num(left), m: num(total) }) : total ? this.tCount("tourLeftNone", total, { m: num(total) }) : this.t("fcNothing");
    const bar = `<div class="tourbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-valuetext="${this.esc(said)}" aria-label="${this.esc(this.t("fcProgress"))}"><i style="width:${pct}%"></i></div>`;
    const open = left ? this.tourRows("open", list.open, TOUR_OPEN_ROWS, at) : "", done = list.done.length ? `<h3>${this.t("tourDoneHead")}</h3>${this.tourRows("done", list.done, TOUR_DONE_ROWS, at)}` : "";
    const normal = n === 2 ? this.tourNormalUnits().length : 0, all = normal > 1 ? `<div class="trallbtn"><button type="button" class="btn" data-tour-allnormal><ha-icon icon="mdi:check-all"></ha-icon>${this.t("tourAllNormal", { n: num(normal) })}</button></div>` : "";
    const where = `${this.t(this.fcWord("fcStageOf", "fcShortStep"), { n: this.fcNumber(n) })}`;
    return `<aside class="panel trlist${this.tourListOn ? " on" : ""}" aria-label="${this.esc(this.t("tourCardsLabel"))}"><button type="button" class="trfold" data-tour-list aria-expanded="${Boolean(this.tourListOn)}"><b>${this.t(`fcStage${n}`)}</b><span>${list.loading ? said : this.t("tourFold", { n: num(left) })}</span><ha-icon icon="mdi:chevron-${this.tourListOn ? "up" : "down"}"></ha-icon></button><div class="trlead"><small class="fceyebrow">${where}</small><h2>${this.t(`fcStage${n}`)}</h2><p>${this.t(`fcStage${n}Hint`)}</p><p class="trleft">${said}</p></div>${bar}<div class="trall">${open}${all}${done}</div></aside>`;
  }

  // The page of a stage: the head row, the list and the open card; ``body`` is the card, ``foot`` the way on where it has none.
  tourFrame({ n, error, top, body, foot, list, at }) {
    return `<div class="stack fcstack tourpage">${error}${top}${this.fcEditPanel()}<div class="trwrap"><div class="trcols">${this.tourList(n, list, at)}<div class="trbody">${body.replace("<!--tourbar-->", "")}${foot}</div></div></div></div>`;
  }

  bindTour(root) {
    this.bindTourCards(root);
    root.querySelectorAll("[data-tour-open]").forEach(el => el.onclick = () => this.tourOpen(el.dataset.tourOpen));
    root.querySelectorAll("[data-tour-more]").forEach(el => el.onclick = () => { this.tourAll = el.dataset.tourMore; this.render(); });
    root.querySelectorAll("[data-tour-list]").forEach(el => el.onclick = () => { this.tourListOn = !this.tourListOn; this.render(); });
  }
}
