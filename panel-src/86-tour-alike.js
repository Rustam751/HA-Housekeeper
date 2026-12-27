// TourAlikeMixin: one answer of the tour for all cards that are alike: the same finding on the same kind of object of the
// same integration. The tick is off on every new card; each of the others can be left out.
Object.assign(TEXT.de, {
  tourAlike: "Auch für {n} ähnliche übernehmen", tourAlikeOne: "Auch für „{name}“ übernehmen", tourAlikeSub: "Derselbe Befund, dieselbe Integration ({name})", tourAskAll: "Was soll mit allen {n} passieren?", tourAskBoth: "Was soll mit beiden passieren?",
  staleDays: "Tage", tourLimitGo: "Limit auf {n} Tage ändern", tourLimitGo1: "Limit auf {n} Tag ändern", tourLimitHint: "Passt, wenn der Sensor bewusst selten meldet.", tourLimitOther: "Anderes Limit eingeben", tourLimitWait: "Housekeeper scannt gerade. Versuch es gleich noch einmal.",
  tourAlikeOwn: "Nur für das geöffnete Objekt", tourAlikeSort: "Gilt für die Antworten unter „Einordnen“.", tourAlikeConfirm: "„{answer}“ gilt dann für {n} Karten. Du kannst die Antwort als Ganzes zurücknehmen.",
});
Object.assign(TEXT.en, {
  tourAlike: "Also for {n} alike", tourAlikeOne: "Also for “{name}”", tourAlikeSub: "The same finding, the same integration ({name})", tourAskAll: "What should happen with all {n}?", tourAskBoth: "What should happen with both?",
  staleDays: "days", tourLimitGo: "Change the limit to {n} days", tourLimitGo1: "Change the limit to {n} day", tourLimitHint: "Fits when the sensor reports rarely on purpose.", tourLimitOther: "Enter another limit", tourLimitWait: "Housekeeper is scanning. Try again in a moment.",
  tourAlikeOwn: "For the open object only", tourAlikeSort: "Holds for the answers under “Sort it out”.", tourAlikeConfirm: "“{answer}” then holds for {n} cards. You can take the answer back as a whole.",
});

class TourAlikeMixin {
  // The integration behind a finding; "" where it is not known.
  tourIntegration(f) { return this.objectIntegrations(this.findingKey(f))[0] || ""; }

  // The findings one answer can hold for, the one of the card first. A sensor that is to be looked at is not alike one whose
  // limit is only too short, and neither is one whose own limit would be far from that of the card: a single long silence
  // or pause would set the limit of all.
  tourAlike(card, open = this.tourCards(this.fcWiz.step).open) {
    const own = card?.unit?.length === 1 ? card.unit[0] : null, name = own ? this.tourIntegration(own) : "";
    if (!own || !name || card.skipped || ![1, 3].includes(this.fcWiz?.step)) return own ? [own] : [];
    const type = f => this.findObject(this.findingKey(f))?.object_type, act = f => (f.rule_id === "entity.stale" ? this.fcStaleRec(f, this.findingKey(f)).act : "");
    const days = f => this.tourLimitDays([f]), near = f => own.rule_id !== "entity.stale" || Math.max(days(f), days(own)) <= FC_STALE_LONG * Math.min(days(f), days(own));
    const alike = f => f.rule_id === own.rule_id && f !== own && type(f) === type(own) && this.tourIntegration(f) === name && act(f) === act(own) && near(f);
    return [own, ...open.filter(c => !c.skipped && c.unit?.length === 1 && alike(c.unit[0])).map(c => c.unit[0])].slice(0, TOUR_ALL_MOST);
  }

  // What is ticked, of what is alike now; a card that was not open before begins without the tick.
  tourPicked(alike) {
    const own = alike[0];
    if (!this.tourAlikeState || this.tourAlikeState.key !== own?.key) this.tourAlikeState = { key: own?.key, on: false, picked: new Set() };
    const s = this.tourAlikeState;
    return s.on ? alike.filter(f => f === own || s.picked.has(f.key)) : alike.slice(0, 1);
  }

  tourAlikeSet(on) {
    const c = this._tourCard;
    if (!c?.alike || this.tourHeld(c)) return this.render();
    this.tourAlikeState = { key: c.key1, on, picked: new Set(on ? c.alike : []) };
    this.render();
  }

  tourAlikeOne(key, on) {
    const s = this.tourAlikeState;
    if (!s?.on || this.tourHeld()) return this.render();
    if (on) s.picked.add(key); else s.picked.delete(key);
    const list = () => this.shadowRoot?.querySelector?.(".tralikes"), top = list()?.scrollTop;
    this.render();
    if (top) list().scrollTop = top; // a long list stays where it was
  }

  // The tick above the answers; ``sortOnly``: the recommended answer is none that holds for several.
  tourAlikeHtml(alike, picked, sortOnly) {
    if (alike.length < 2) return "";
    const t = (k, p) => this.t(k, p), esc = v => this.esc(v), on = this.tourAlikeState.on, others = alike.slice(1), name = f => this.findObject(this.findingKey(f))?.name || f.object_id;
    const domain = this.tourIntegration(alike[0]), entry = this.findObject(`config_entry:${this.findObject(this.findingKey(alike[0]))?.config_entry_id}`), integration = entry?.domain === domain ? entry.integration_name || domain : domain;
    const text = others.length === 1 ? t("tourAlikeOne", { name: name(others[0]) }) : t("tourAlike", { n: this.formatNumber(others.length) });
    const chosen = new Set(picked), list = on ? `<div class="tralikes" role="group" aria-label="${esc(text)}">${others.map(f => `<label><input type="checkbox" data-tour-alike-one="${esc(f.key)}"${chosen.has(f) ? " checked" : ""}><span>${esc(name(f))}</span>${this.tourRowSub({ unit: [f], name: name(f) }) ? `<small>${esc(this.tourRowSub({ unit: [f], name: name(f) }))}</small>` : ""}</label>`).join("")}</div>` : "";
    return `<div class="tralike"><label><input type="checkbox" data-tour-alike="1"${on ? " checked" : ""}><span><b>${esc(text)}</b><small>${esc(t("tourAlikeSub", { name: integration }))}${sortOnly ? ` ${esc(t("tourAlikeSort"))}` : ""}</small></span></label>${on && others.length > 1 ? list : ""}</div>`;
  }

  // The limit suggested for silent sensors in whole days, as it is said and as it is set.
  tourLimitDays(findings) { return Math.min(365, Math.ceil(this.staleSuggestion(findings).hours / 24)); }

  // The limit on the card: recommended, it is one click with the value in its name, another value folds open below. It
  // changes Housekeeper only, so it stands with the answers that sort out.
  tourLimitAnswers(answers, picked, keys) {
    const at = answers.fix.findIndex(e => e.id === "limit");
    if (at < 0) return;
    const [e] = answers.fix.splice(at, 1), t = (k, p) => this.t(k, p), found = picked.length ? picked : keys.map(k => this.findingByKey(k)).filter(f => f?.rule_id === "entity.stale"), days = this.tourLimitDays(found);
    const body = `<form class="polform" data-tour-limit><span class="unitfield"><input type="number" min="1" max="365" required data-tour-limit-days value="${days}" aria-label="${this.esc(t("staleDays"))}"><span>${t("staleDays")}</span></span><button type="submit" class="btn primary">${t("staleSet")}</button></form>`;
    const own = { ...e, id: e.rec ? "limitown" : "limit", rec: false, all: true, name: this.esc(t(e.rec ? "tourLimitOther" : "fcStaleHead")), hint: e.rec ? "" : e.hint, body, action: "", effect: "" };
    if (!e.rec) { answers.sort.push(own); return; }
    answers.rec = null; // its reason is what the button says
    answers.sort.unshift({ ...e, all: true, name: this.esc(this.tCount("tourLimitGo", days)), hint: t("tourLimitHint"), body: "", action: "", run: c => this.tourLimitRun(days, c) }, own);
  }

  // ``c``: the card that was answered; another may be on screen by now.
  tourLimitRun(days, c) {
    const keys = c.picked?.length ? c.picked : c.keys.filter(k => this.findingByKey(k)?.rule_id === "entity.stale");
    return this.fcStaleSetMany(keys, days * 24, Boolean(c.picked?.length));
  }

  // The value of the form.
  async tourLimitSet(days) {
    const c = this._tourCard;
    if (!c || this.tourHeld(c) || !(days >= 1 && days <= 365)) return;
    await this.tourRunPicked(c, this.tCount("tourLimitGo", days), () => { this.tourFold = null; return this.tourLimitRun(days, c); });
  }

  // Whether an answer holds for all that are ticked, or for the open object only.
  tourForAll(e) { return Boolean(e.kind || e.all); }

  // Runs an answer for what is ticked. Many are asked about once more; while they are saved no card can be answered.
  async tourRunPicked(card, name, run) {
    const n = card.picked?.length || 1;
    const go = async () => {
      this._tourSaid = Date.now(); this._tourWant = ""; this._tourBusy = n > 1 ? "*" : card.id;
      if (n > 1) this.render(); // the card says that it is being saved
      try { await run(); } finally { this._tourBusy = ""; }
      const next = this.tourAt(this.fcWiz?.step);
      if (!card.keys.includes(next?.key)) this.tourAlikeState = null;
      this.render();
      if (!card.keys.includes(next?.key)) this.tourShow(true);
    };
    if (n < TOUR_ASK_FROM) return go();
    const answer = String(name).replace(/<[^>]*>/g, "");
    this.confirmAsk(this.t("tourAlikeConfirm", { answer, n: this.formatNumber(n) }), go, { title: answer, yes: answer, danger: false });
  }
}
