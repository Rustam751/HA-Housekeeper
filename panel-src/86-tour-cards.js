// TourCardsMixin: the open card of the new cleanup tour. In the middle what is known about the object, beside it the
// answers as buttons: one click answers the card and the next one shows. What a card offers and what an answer does come
// from ``fcCardFacts``, ``fcAnswers`` and the ways behind them, the same as in the classic form.
Object.assign(TEXT.de, {
  tourObject: "Alles zu diesem Objekt", tourMoreWays: "Weitere Möglichkeiten", tourPlanTag: "wird vorgemerkt", tourPageTag: "öffnet eine eigene Seite", tourHaTag: "öffnet Home Assistant", tourSkip: "Überspringen", tourTakeBack: "Antwort zurücknehmen", tourFinal: "Das ist schon ausgeführt oder eingestellt und lässt sich hier nicht zurücknehmen.", tourAnsweredAt: "Beantwortet am {date}", tourUntil: "Kommt am {date} wieder.", tourToOpen: "Weiter mit den offenen Karten", tourKeys: "Zahlentasten 1 bis {n} antworten",
});
Object.assign(TEXT.en, {
  tourObject: "Everything about this object", tourMoreWays: "More options", tourPlanTag: "added to the plan", tourPageTag: "opens a page of its own", tourHaTag: "opens Home Assistant", tourSkip: "Skip", tourTakeBack: "Take the answer back", tourFinal: "This has been carried out or set already and cannot be taken back here.", tourAnsweredAt: "Answered on {date}", tourUntil: "Comes back on {date}.", tourToOpen: "Go on with the open cards", tourKeys: "Number keys 1 to {n} answer",
});
const TOUR_GUARD_MS = 400; // a second click this soon was meant for the card before

class TourCardsMixin {
  // The middle of a stage: an answered card, the open one, or what the stage says when no card is left.
  tourBody(n, at) {
    this._tourCard = null;
    if (this.fcQueueRun && this.fcPlanKey) return this.fcPlanBlock();
    if (at?.entry) return this.tourDoneCard(at);
    if (!at?.unit) return null;
    return `${this.fcPlanBlock()}${this.tourFindingCard(n, at)}`;
  }

  tourFindingCard(n, at) {
    const card = this.fcCardFacts(n, at.unit), { f, obj, key, keys, many, main, facts, since, asked, titled } = card;
    const answers = this.fcAnswers({ ...card, checkMay: "" }), t = (k, p) => this.t(k, p);
    const chips = many && !main ? "" : this.fixChips({ ...f, impact: null }, obj || {}, { since, outage: this.outageRule(f) && Boolean(since), cause: null, own: false, asked: Boolean(asked) });
    const fix = answers.fix.slice(0, FIX_SHOWN), over = answers.fix.slice(FIX_SHOWN);
    const groups = [{ id: "sort", name: t("fixGroupSort"), sub: t("fixGroupSortSub"), rows: answers.sort }, { id: "fix", name: t("fixGroupFix"), sub: t("fixGroupFixShort"), rows: fix }];
    if (fix.some(e => e.rec)) groups.reverse();
    return this.tourCard({
      anim: `${n}:${keys.join()}`, card: { n, key, keys, f, many, critical: answers.critical }, icon: at.icon, name: titled.plain, fresh: at.fresh, line: card.objLine, chips, what: facts.what, may: facts.may,
      chart: many && !main ? "" : this.fxChart(f), lists: facts.lists, object: obj ? key : "", groups, over, menu: answers.more([]), rec: answers.rec, skip: true,
    });
  }

  // The card: what is known in the middle, "What should happen?" beside it. In the document the answers follow the two
  // sentences, so a phone and a screen reader meet them first; the grid puts them at the right where there is room.
  tourCard({ anim, card, icon, name, fresh, line, chips, what, may, chart = "", lists = [], body = "", object, groups, over = [], menu = [], rec, skip, foot = "" }) {
    const t = (k, p) => this.t(k, p), esc = v => this.esc(v), id = card.keys.join();
    const all = groups.flatMap(g => g.rows), recEntry = all.find(e => e.rec && !e.off) || null;
    const numbered = [...(recEntry ? [recEntry] : []), ...groups.flatMap(g => g.rows.filter(e => e !== recEntry))];
    this._tourCard = { ...card, id, entries: [...numbered, ...over], numbered };
    const isNew = fresh ? `<span class="fixchip new"><ha-icon icon="mdi:new-box"></ha-icon>${t("fcNewPill")}</span>` : "";
    const head = `<div class="trhead"><div class="trname"><span class="fcii fcii-blue"><ha-icon icon="${icon}"></ha-icon></span><div><h3 tabindex="-1">${esc(name)}</h3>${line ? `<span class="objline">${line}</span>` : ""}</div></div>${chips || isNew ? `<div class="fixchips">${chips}${isNew}</div>` : ""}<p class="trwhat">${esc(what)}</p>${may ? `<p class="trmay">${esc(may)}</p>` : ""}</div>`;
    const btn = e => this.tourButton(e, numbered.indexOf(e) + 1, e === recEntry);
    // The recommended answer with its reason, else the reason why none is.
    const why = rec?.body && rec.body !== recEntry?.hint ? `<p class="trwhy">${recEntry ? "" : `<b>${esc(t("fcRecLabel"))}: ${esc(rec.head)}</b> `}${esc(rec.body)}</p>` : "";
    const first = recEntry ? `<div class="trrec"><small class="fceyebrow">${t("fcRecLabel")}</small>${btn(recEntry)}${why}</div>` : why;
    const rest = groups.map(g => ({ ...g, rows: g.rows.filter(e => e !== recEntry) })).filter(g => g.rows.length).map(g => `<div class="trgrp"><div class="fixgrp"><span class="eb">${esc(g.name)}</span><small>${esc(g.sub)}</small></div>${g.rows.map(btn).join("")}</div>`).join("");
    const open = over.some(e => this.tourOpenId() === e.id) || this.tourMoreOn === id;
    const items = menu.map(m => `<button type="button" class="trans" ${m.attrs}><ha-icon icon="${m.icon}"></ha-icon><span><b>${esc(m.name)}</b><small>${esc(m.hint)}</small></span></button>`).join("");
    const more = over.length || menu.length ? `<details class="trmoreways" data-tour-ways="${esc(id)}"${open ? " open" : ""}><summary>${t("tourMoreWays")}</summary>${over.map(btn).join("")}${items}</details>` : "";
    const skipBtn = skip ? `<button type="button" class="btn quiet trskip" data-tour-skip>${t("tourSkip")}</button>` : "";
    const keysHint = numbered.length > 1 ? `<small class="trkeys">${t("tourKeys", { n: Math.min(9, numbered.length) })}</small>` : "";
    const ask = `<section class="trask" aria-label="${esc(t("fcAsk"))}"><h4>${t("fcAsk")}</h4>${first}${rest}${more}<div class="trfoot">${skipBtn}${keysHint}</div>${foot}</section>`;
    const rows = lists.map(l => `<div class="trlistbox"><h4>${esc(l.head)}</h4>${l.note ? `<p>${esc(l.note)}</p>` : ""}${l.rows.length ? this.fcRowList(l.id, l.rows) : ""}</div>`).join("");
    const about = object ? `<button type="button" class="btn quiet" data-object="${esc(object)}"><ha-icon icon="mdi:information-outline"></ha-icon>${t("tourObject")}</button>` : "";
    return `<section class="panel fccard trcard${this.fcAnim(anim)}"><!--tourbar-->${head}${ask}<div class="trrest">${chart}${body}${rows}${about}</div></section>`;
  }

  // What an answer is on the card: a plan to mark, a form that folds open, another button of the panel (it leaves the
  // card or opens a page), or a decision that holds at once.
  tourKind(e) {
    if (e.off) return "off";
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

  // What one click does, said under the name of the answer: when it comes back, what it changes, where it leads.
  tourHint(e) {
    if (!e.kind) return e.short || this.fixShort(e.hint); // the first sentence; the whole text is the tooltip
    const { keys, critical } = this._tourCard, many = keys.length > 1, n = this.formatNumber(keys.length);
    if (e.kind === "ignore") return this.t(many ? "fcIgnoreHintMany" : "fcIgnoreHint", { n });
    const days = e.kind === "snooze" ? this.fc?.later_days || 90 : this.keepDays(critical);
    if (!days) return e.hint;
    return this.t(e.kind === "snooze" ? (many ? "fcLaterHintAll" : "fcLaterHint") : many ? "fcKeepHintMany" : "fcKeepHint", { n, date: this.tourDate(days) });
  }

  tourDate(days) { return new Date(Date.now() + days * 864e5).toLocaleDateString(this.lang); }

  tourButton(e, num, rec) {
    const kind = this.tourKind(e), open = kind === "fold" && this.tourOpenId() === e.id, hint = this.tourHint(e);
    const tag = kind === "plan" ? `<em>${this.t("tourPlanTag")}</em>` : kind === "off" ? `<em>${this.t("fcOffRow")}</em>` : kind === "other" && (e.effect === "tab" || e.leaves) ? `<em>${this.t(e.effect === "tab" ? "tourHaTag" : "tourPageTag")}</em>` : "";
    const digit = num && num <= 9 ? `<kbd aria-hidden="true">${num}</kbd>` : "";
    const end = kind === "fold" ? `<ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon>` : kind === "other" ? `<ha-icon icon="mdi:arrow-right"></ha-icon>` : "";
    const inner = `<ha-icon icon="${e.icon}"></ha-icon><span><b>${e.name}</b>${hint ? `<small>${this.esc(hint)}</small>` : ""}${tag}</span>${digit}${end}`;
    const full = [e.hint, e.leaves].filter(Boolean).join(" "), own = `class="trans${rec && !open ? " rec" : ""}"${!e.kind && full !== hint ? ` title="${this.esc(full)}"` : ""} data-tour-answer="${this.esc(e.id)}"`;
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

  // Answers the open card as a click on its button does. True when the answer was taken or its form opened.
  async tourAnswer(id) {
    const card = this._tourCard, e = card?.entries.find(x => x.id === id), kind = e && this.tourKind(e);
    if (!e || kind === "off" || Date.now() - (this._tourSaid || 0) < TOUR_GUARD_MS) return false;
    if (kind === "other") { const el = this.shadowRoot?.querySelector?.(`[data-tour-answer="${id.replace(/["\\]/g, "\\$&")}"]`); el?.click?.(); return Boolean(el); }
    if (kind === "fold") { await this.tourFoldSet(e); return true; }
    if (kind === "plan" && this.planBusy) return false;
    this._tourSaid = Date.now();
    if (kind === "plan") {
      const attr = name => (e.action.match(new RegExp(`${name}="([^"]*)"`))?.[1] || "").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      this.fcQueueAdd(attr("data-key") || card.key, JSON.parse(attr("data-fc-plan")), attr("data-label") || String(e.name).replace(/<[^>]*>/g, ""));
    } else if (e.run) await e.run();
    else await this.onlyOnce("fcDecide", () => this.fcDecide(card.keys, e.kind));
    // The heading of the next card has the focus, also when a key gave the answer: a second Enter answers nothing.
    if (!card.keys.includes(this.tourAt(this.fcWiz?.step)?.key)) this.tourShow(true);
    return true;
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
    if (!this.tourOn() || !this._tourCard || this.fcWiz.history || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || ev.repeat || ev.defaultPrevented || !/^[1-9]$/.test(String(ev.key))) return false;
    const path = ev.composedPath?.() || [], from = path[0];
    if (!path.includes(this) && from?.localName !== "body") return false;
    if (from?.isContentEditable || from?.matches?.("input,textarea,select")) return false;
    if (this.quickOpen || this.quickShown || this.menuOpen || this.navOpen || this.confirmState || this.activeModal() || this.shadowRoot?.querySelector?.("details.rowmenu[open]")) return false;
    const e = this._tourCard.numbered[Number(ev.key) - 1];
    if (!e || this.tourKind(e) === "off") return false;
    ev.preventDefault(); ev.stopPropagation();
    this.tourAnswer(e.id);
    return true;
  }

  tourSkip() {
    const c = this._tourCard, list = this.tourCards(this.fcWiz.step), at = this.tourAt(this.fcWiz.step, list);
    if (!c || Date.now() - (this._tourSaid || 0) < TOUR_GUARD_MS) return;
    this._tourSaid = Date.now();
    if (!at?.skipped) this.fcLogAdd({ stage: this.fcWiz.step, key: c.keys[0], keys: c.keys, action: "skip" });
    this.decide = null; this.markForm = null; this.fcMarkCtx = null; this.tourFold = null; this.fcFocus = "";
    this.render();
    this.tourShow(true);
  }

  // An answered card: what was said, until when it holds, and the way to take it back. Looking at it changes nothing.
  tourDoneCard({ entry, icon, name, answer, final }) {
    const t = (k, p) => this.t(k, p), esc = v => this.esc(v), f = this.findingByKey(entry.key || entry.keys?.[0]), info = f?.ignored ? f.ignore_info || {} : {};
    const key = entry.object || (f ? this.findingKey(f) : ""), obj = this.findObject(key), decided = ["keep", "later", "hidden"].includes(entry.action);
    const day = v => new Date(v).toLocaleDateString(this.lang), at = Date.parse(entry.at) ? t("tourAnsweredAt", { date: day(entry.at) }) : "";
    const until = decided && info.until ? t("tourUntil", { date: day(info.until) }) : "", reason = decided && info.reason ? info.reason : "";
    const names = (entry.keys || []).length > 1 ? (entry.keys || []).map(k => this.findingByKey(k)).filter(Boolean).map(x => { const k = this.findingKey(x), o = this.findObject(k); return this.fcRow(k, this.fcIcon(o?.object_type), "mute", o?.name || x.object_id, this.fcShortSaid(x)); }) : [];
    const edit = decided && f?.ignored ? `<button type="button" class="btn" data-fc-edit="${esc(entry.id)}">${t("fcEdit")}</button>` : "";
    const back = final ? `<p class="factnote">${t("tourFinal")}</p>` : `<button type="button" class="btn" data-fc-undo="${esc(entry.id)}"><ha-icon icon="mdi:undo"></ha-icon>${t("tourTakeBack")}</button>`;
    const about = obj ? `<button type="button" class="btn quiet" data-object="${esc(key)}"><ha-icon icon="mdi:information-outline"></ha-icon>${t("tourObject")}</button>` : "";
    return `<section class="panel fccard trcard trsaid${this.fcAnim(`done:${entry.id}`)}"><!--tourbar--><div class="trhead"><div class="trname"><span class="fcii fcii-green"><ha-icon icon="${icon}"></ha-icon></span><div><h3 tabindex="-1">${esc(name)}</h3><span class="objline">${esc(at)}</span></div></div><p class="trwhat">✓ ${esc(answer)}</p>${[reason, until].filter(Boolean).map(x => `<p class="trmay">${esc(x)}</p>`).join("")}</div><section class="trask"><div class="mbtns">${final ? "" : back}${edit}</div>${final ? back : ""}<div class="trfoot"><button type="button" class="btn quiet" data-tour-go>${t("tourToOpen")}</button></div></section><div class="trrest">${names.length ? this.fcRowList(`said:${entry.id}`, names) : ""}${about}</div></section>`;
  }

  bindTourCards(root) {
    // The buttons of other parts of the panel are bound there.
    root.querySelectorAll("[data-tour-answer]:not([data-tour-way])").forEach(el => el.onclick = () => this.tourAnswer(el.dataset.tourAnswer));
    root.querySelector("[data-tour-skip]")?.addEventListener("click", () => this.tourSkip());
    root.querySelector("[data-tour-go]")?.addEventListener("click", () => { this.tourDone = ""; this.render(); this.tourShow(true); });
    root.querySelectorAll("[data-tour-ways]").forEach(el => el.addEventListener("toggle", () => { this.tourMoreOn = el.open ? el.dataset.tourWays : ""; }));
  }
}
