// TourPagesMixin: the first and the last page of the cleanup tour in its new form. The start says how much matters, which
// steps belong to it and what comes first; the end what was answered, what comes back when and what is still open.
Object.assign(TEXT.de, {
  tourImportant: ", {n} Karten davon sind wichtig", tourImportant1: ", {n} Karte davon ist wichtig", tourStartSub: "Nichts passiert von allein. Du entscheidest bei jeder Karte und kannst jederzeit pausieren.",
  tourScope: "Umfang", tourScopeAll: "Alles", tourGo: "Los, {n} Karten", tourGo1: "Los, {n} Karte", tourStepOut: "nicht dabei",
  tourFirstHead: "Das kommt zuerst", tourFirstSub: "Tippe eine Karte an, um mit ihr zu beginnen.", tourTrend: "Offene Befunde", tourPassMark: "Letzter Durchgang, {date}", tourBesides: "Außerdem",
  tourLastDone: "erledigt", tourLastLeft: "liegen gelassen", tourBefore: "vorher", tourNow: "jetzt offen", tourFreshSince: "{n} neu seit Beginn", tourFreshSince1: "{n} neu seit Beginn",
  tourAnswers: "Deine {n} Antworten", tourAnswers1: "Deine Antwort", tourAnswersNone: "Noch nichts beantwortet", tourAnswersAll: "Alle Antworten ansehen und ändern",
  tourSum_fixed: "Erledigt", tourSum_picked: "Vorgemerkt, noch nicht ausgeführt", tourSum_note: "Notiz gesetzt",
  tourWhen: "Wann kommt etwas wieder?", tourWhenSoon: "Bei den nächsten Scans", tourWhenFixed: "Housekeeper prüft, ob das Erledigte läuft.", tourWhenPass: "Guter Zeitpunkt für den nächsten Durchgang.", tourWhenBack: "{n} Befunde stehen wieder an.", tourWhenBack1: "{n} Befund steht wieder an.", tourWhenMore: "Später", tourWhenRest: "{n} weitere Befunde stehen dann nach und nach an.", tourWhenRest1: "{n} weiterer Befund steht dann an.",
  tourOpenHead: "Noch offen", tourToFirst: "Zur ersten Karte",
});
Object.assign(TEXT.en, {
  tourImportant: ", {n} cards matter", tourImportant1: ", {n} card matters", tourStartSub: "Nothing happens on its own. You decide on each card and can pause at any time.",
  tourScope: "Scope", tourScopeAll: "Everything", tourGo: "Start, {n} cards", tourGo1: "Start, {n} card", tourStepOut: "not included",
  tourFirstHead: "This comes first", tourFirstSub: "Tap a card to begin with it.", tourTrend: "Open findings", tourPassMark: "Last pass, {date}", tourBesides: "Also",
  tourLastDone: "done", tourLastLeft: "left open", tourBefore: "before", tourNow: "open now", tourFreshSince: "{n} new since the start", tourFreshSince1: "{n} new since the start",
  tourAnswers: "Your {n} answers", tourAnswers1: "Your answer", tourAnswersNone: "Nothing answered yet", tourAnswersAll: "See and change all answers",
  tourSum_fixed: "Done", tourSum_picked: "Marked, not carried out yet", tourSum_note: "Note set",
  tourWhen: "When does something come back?", tourWhenSoon: "With the next scans", tourWhenFixed: "Housekeeper checks whether what is done works.", tourWhenPass: "A good time for the next pass.", tourWhenBack: "{n} findings are due again.", tourWhenBack1: "{n} finding is due again.", tourWhenMore: "Later", tourWhenRest: "{n} more findings are due then, one after the other.", tourWhenRest1: "{n} more finding is due then.",
  tourOpenHead: "Still open", tourToFirst: "To the first card",
});
const TOUR_FIRST = 4, TOUR_TREND_DAYS = 90, TOUR_BACK_ROWS = 4, TOUR_PASS_DAYS = 30;
// The kinds of answers in the order of the bar: [sum, text].
const TOUR_SUMS = [["fixed", "tourSum_fixed"], ["later", "fcLater"], ["note", "tourSum_note"], ["keep", "fcKeep"], ["wrong", "fcLogHidden"], ["declined", "fcNoThanks"]];

class TourPagesMixin {
  // The open findings per day, as the list counts them; a day that did not store the figure is left out.
  tourPoints() {
    const points = (this.series?.points || []).filter(p => p.entry_topics).map(p => [Date.parse(p.at), Object.values(p.entry_topics).reduce((a, b) => a + b, 0)]);
    const since = points.length ? points[points.length - 1][0] - TOUR_TREND_DAYS * 864e5 : 0;
    return points.filter(([t]) => t >= since);
  }

  // When the findings answered in this pass come back, by day.
  tourBack() {
    const keys = new Set(this.fcLogGet().filter(e => !["skip", "pick"].includes(e.action)).flatMap(e => e.keys || [e.key])), days = new Map();
    for (const f of this.data?.findings || []) {
      const until = keys.has(f.key) && f.ignored ? Date.parse(f.ignore_info?.until) : NaN;
      if (!Number.isFinite(until)) continue;
      const day = new Date(until).toLocaleDateString(this.lang), at = days.get(day);
      if (at) { at.n += 1; at.at = Math.min(at.at, until); } else days.set(day, { date: day, at: until, n: 1 });
    }
    return [...days.values()].sort((a, b) => a.at - b.at);
  }

  // The answers of this pass in cards. What is marked for a plan is told apart: nothing has happened to it yet.
  tourSums() {
    const log = this.fcLogGet().filter(e => e.action !== "skip" && e.n !== 0), count = (...actions) => log.filter(e => actions.includes(e.action)).length;
    const ran = new Set(log.filter(e => e.action === "ran").flatMap(e => e.keys || [e.key]));
    return {
      fixed: count(...FC_FINAL_ACTIONS), picked: log.filter(e => e.action === "pick" && (e.keys || [e.key]).some(k => !ran.has(k))).length,
      later: count("later", "later_all"), note: count("mark"), keep: count("keep"), wrong: count("hidden"), declined: count("nothanks"),
    };
  }

  // The cards the tour begins with: the important ones, else the devices and suggestions of stage 2.
  tourFirst() {
    const steps = this.fcOpenIn(1, 3) ? [1, 3] : [2];
    return steps.flatMap(n => this.tourCards(n).open.map(card => ({ ...card, n })));
  }

  async tourBegin(id = "") {
    const card = id ? this.tourFirst().find(c => c.id === id) : null;
    await this.fcBeginRun(this.tourWay() === "short");
    if (!card || !this.fc?.state?.started_at) return;
    if (this.fcWiz.step !== card.n) await this.fcWizEnter(card.n);
    this.tourDone = ""; this.fcFocus = card.key;
    this.render();
    this.tourShow(true);
  }

  // How much is gone through; with nothing important there is only "everything".
  tourWay() { return this.fcOpenIn(1, 3) && this.tourScope !== "all" ? "short" : "all"; }

  tourPanel(title, body, sub = "") { return `<section class="panel trbox"><h3>${title}</h3>${sub ? `<p class="trsub">${sub}</p>` : ""}${body}</section>`; }

  tourLine(icon, title, sub, attrs = "") {
    const inner = `<span class="fcii fcii-mute"><ha-icon icon="${icon}"></ha-icon></span><span><b>${this.esc(title)}</b>${sub ? `<small>${this.esc(sub)}</small>` : ""}</span>`;
    return attrs ? `<li><button type="button" class="trrow" ${attrs}>${inner}<ha-icon icon="mdi:chevron-right"></ha-icon></button></li>` : `<li><div class="trrow plain">${inner}</div></li>`;
  }

  // Parts of a whole as one bar; each part is named with its figure below it: [tone, name, n, note].
  tourStack(parts) {
    const label = parts.map(([, name, n]) => `${name}: ${this.formatNumber(n)}`).join(", ");
    return `<div class="trstack" role="img" aria-label="${this.esc(label)}">${parts.map(([tone, , n]) => `<i class="t-${tone}" style="flex:${n}"></i>`).join("")}</div><ul class="trlegend">${parts.map(([tone, name, n, note]) => `<li><i class="t-${tone}"></i><b>${this.formatNumber(n)}</b><span>${this.esc(name)}${note ? `<small>${this.esc(note)}</small>` : ""}</span></li>`).join("")}</ul>`;
  }

  tourTrendPanel() {
    this.ensureSeries();
    const points = this.tourPoints(), t = (k, p) => this.t(k, p), whole = v => this.formatNumber(Math.round(v));
    if (points.length < OV_CHART_MIN) return this.tourPanel(t("tourTrend"), this.ovBuilding("sparkBuilding"));
    const first = points[0], end = points[points.length - 1], d = end[1] - first[1], ended = Date.parse(this.fc?.state?.last?.ended_at);
    const change = t("sparkChange", { change: `${d > 0 ? "+" : d < 0 ? "−" : "±"}${this.formatNumber(Math.abs(d))}`, days: this.formatNumber(Math.max(1, Math.round((end[0] - first[0]) / 864e5))) });
    const pass = ended >= first[0] && ended <= end[0] ? ended : null, said = pass ? t("tourPassMark", { date: this.shortDate(pass) }) : "";
    const chart = this.ovLines({ times: points.map(p => p[0]), series: [{ name: "", values: points.map(p => p[1]) }], ticks: this.ovTicks(Math.max(3, ...points.map(p => p[1]))), format: whole, when: x => this.shortDate(x), from: this.shortDate(first[0]), to: t("ovToday"), label: [t("tourTrend"), `${whole(first[1])} – ${whole(end[1])}`, change, said].filter(Boolean).join(", "), pass });
    return this.tourPanel(t("tourTrend"), `${chart}${said ? `<p class="trpass"><i></i>${this.esc(said)}</p>` : ""}`, this.esc(change));
  }

  // The start: how much matters, how far to go, the five steps in one row, and below what comes first and how it went before.
  tourStart() {
    const t = (k, p) => this.t(k, p), esc = v => this.esc(v), num = v => this.formatNumber(v), way = this.tourWay(), important = this.fcOpenIn(1, 3);
    const suggestions = (this.oftenSuggestions?.() || []).length, cards = i => this.fcOpenCards(i).size + (i === 2 ? suggestions : 0), sum = steps => steps.reduce((c, i) => c + cards(i), 0);
    const matter = sum([1, 3]), total = way === "short" ? matter : sum([1, 2, 3, 4, 5]);
    const scope = important ? `<div class="seg" role="group" aria-label="${esc(t("tourScope"))}">${[["short", "fcOnlyImportant"], ["all", "tourScopeAll"]].map(([id, text]) => `<button type="button" class="chip${way === id ? " active" : ""}" data-tour-scope="${id}" aria-pressed="${way === id}">${t(text)}</button>`).join("")}</div>` : "";
    const steps = [1, 2, 3, 4, 5].map(i => {
      const c = this.stageCount(i), inWay = way === "all" || [1, 3].includes(i), what = !c ? t("fcSumNone") : i === 5 ? this.oftenFindings(c) : this.tCount("fcCards", cards(i));
      return `<li class="trstep${inWay ? " in" : ""}"><b>${i}. ${t(`fcStage${i}`)}</b><em>${esc(what)}${inWay ? "" : ` · ${t("tourStepOut")}`}</em><small>${t(`fcStage${i}Hint`)}</small></li>`;
    }).join("");
    const off = this.fcReadOnly() ? this.notice("warn", t("fcOffWelcome", { mode: this.modeName() }), { extra: `<button type="button" class="linkbtn" data-goto-protection>${t("modeBlockLink")}</button>` }) : "";
    const hero = `<section class="panel trhero"><div class="trintro"><div><h2 tabindex="-1">${esc(`${this.tCount("fcWelTitle", this.fcOpenShown())}${matter ? this.tCount("tourImportant", matter) : ""}`)}</h2><p>${t("tourStartSub")}</p></div><div class="trgo">${scope}<button type="button" class="btn primary" data-tour-begin>${esc(total ? this.tCount("tourGo", total) : t("fcAll"))}</button></div></div>${off}<ol class="trsteps">${steps}</ol></section>`;
    const first = this.tourFirst().slice(0, TOUR_FIRST);
    const firstPanel = first.length ? this.tourPanel(t("tourFirstHead"), `<ul class="trrows">${first.map(c => this.tourLine(c.icon, c.name, c.sub, `data-tour-first="${esc(c.id)}"`)).join("")}</ul>`, t("tourFirstSub")) : "";
    const watched = this.fcWatched(), following = this.fcFollowing(), gone = this.leftoverCount(), last = this.fc?.state?.last;
    const lines = [
      watched ? this.tourLine("mdi:eye-outline", t("overviewQuiet", { n: num(watched) }), this.tCount("fcWelWatched", watched)) : "",
      following ? this.tourLine("mdi:link-variant", this.tCount("fcFollowsChip", following), this.tCount("fcWelFollow", following)) : "",
      gone ? this.tourLine("mdi:archive-outline", t(gone === 1 ? "wzSumEntriesOne" : "wzSumEntries", { n: num(gone) }), this.tCount("fcWelGone", gone)) : "",
    ].join(""), list = lines ? `<ul class="trrows">${lines}</ul>` : "";
    let lastPanel = list ? this.tourPanel(t("tourBesides"), list) : "";
    if (last) {
      const parts = [["fixed", t("tourLastDone"), last.cards_done], ["keep", t("tourLastLeft"), last.cards_left]].filter(p => p[2]);
      const hist = last.log?.length || last.closed ? `<button type="button" class="link" data-fc-lasthist>${t("fcLastHistory")}</button>` : "";
      lastPanel = this.tourPanel(t("fcLastTitle"), `${parts.length ? this.tourStack(parts) : ""}${hist}${list}`, esc(new Date(last.ended_at).toLocaleDateString(this.lang)));
    }
    return `${hero}<div class="trthree">${firstPanel}${this.tourTrendPanel()}${lastPanel}</div>`;
  }

  // The end, after the important ones, after everything or closed by hand: the same figures, with the ways on of each.
  tourEnd() {
    const t = (k, p) => this.t(k, p), esc = v => this.esc(v), num = v => this.formatNumber(v), end = this.fcShort() ? this.fcShortParts() : this.fcFinishParts(), facts = this.fcFacts(), sums = this.tourSums();
    const answered = TOUR_SUMS.reduce((c, [id]) => c + sums[id], 0), day = at => new Date(at).toLocaleDateString(this.lang);
    const big = facts.start ? `<div class="trbig"><span><b>${num(facts.start)}</b>${t("tourBefore")}</span><ha-icon icon="mdi:arrow-right"></ha-icon><span class="now"><b>${num(facts.left)}</b>${t("tourNow")}</span>${facts.fresh ? `<small>${esc(this.tCount("tourFreshSince", facts.fresh))}</small>` : ""}</div>` : "";
    const hero = `<section class="panel trhero"><div class="trintro"><div><h2 tabindex="-1">${esc(end.title)}</h2>${end.sub ? `<p>${esc(end.sub)}</p>` : ""}</div>${big}</div></section>`;
    const actions = { fixed: FC_FINAL_ACTIONS, later: ["later", "later_all"], note: ["mark"], keep: ["keep"], wrong: ["hidden"], declined: ["nothanks"] };
    const names = id => { const all = [...new Set(this.fcLogGet().filter(e => actions[id].includes(e.action) && e.n !== 0 && e.name).map(e => e.name))]; return `${all.slice(0, 3).join(", ")}${all.length > 3 ? " …" : ""}`; };
    const parts = TOUR_SUMS.filter(([id]) => sums[id]).map(([id, text]) => [id, t(text), sums[id], names(id)]);
    const picked = sums.picked ? `<ul class="trrows">${this.tourLine("mdi:playlist-check", `${num(sums.picked)} · ${t("tourSum_picked")}`, "")}</ul>` : "";
    const change = answered || sums.picked ? `<button type="button" class="link" data-fc-history="1">${t("tourAnswersAll")}</button>` : "";
    const answers = this.tourPanel(answered ? esc(this.tCount("tourAnswers", answered)) : t("tourAnswersNone"), `${parts.length ? this.tourStack(parts) : ""}${picked}${end.pending || ""}${change}`);
    // The next pass is worth it a month after this one; what was put off comes back on its own day.
    const over = Date.parse(this.fc?.state?.closed_at || this.fc?.state?.finished_at) || Date.now(), back = this.tourBack(), rest = back.slice(TOUR_BACK_ROWS).reduce((c, x) => c + x.n, 0);
    const dated = [...back.slice(0, TOUR_BACK_ROWS).map(x => [x.at, x.date, this.tCount("tourWhenBack", x.n)]), [over + TOUR_PASS_DAYS * 864e5, day(over + TOUR_PASS_DAYS * 864e5), t("tourWhenPass")]].sort((a, b) => a[0] - b[0]).map(x => x.slice(1));
    const when = [...(sums.fixed ? [[t("tourWhenSoon"), t("tourWhenFixed")]] : []), ...dated, ...(rest ? [[t("tourWhenMore"), this.tCount("tourWhenRest", rest)]] : [])];
    const time = this.tourPanel(t("tourWhen"), `<ol class="trtime">${when.map(([head, text]) => `<li><b>${esc(head)}</b><small>${esc(text)}</small></li>`).join("")}</ol>`);
    const following = this.fcFollowing(), left = [1, 2, 3, 4, 5].filter(n => this.stageCount(n));
    const rows = left.map(n => { const c = this.fcOpenCards(n).size + (n === 2 ? (this.oftenSuggestions?.() || []).length : 0); return this.tourLine(["", "mdi:alert-circle-outline", "mdi:devices", "mdi:wrench-outline", "mdi:playlist-remove", "mdi:clock-outline"][n], t(`fcStage${n}`), n === 5 ? this.oftenFindings(this.stageCount(5)) : this.tCount("fcCardsOpen", c), `data-fc-openlist="${n}"`); }).join("");
    const lines = `${rows}${following ? this.tourLine("mdi:link-variant", t("fcEndFollow"), t(following === 1 ? "fcEndFollowN1" : "fcEndFollowN", { n: num(following) }), 'data-fc-openlist="0"') : ""}`;
    // Nothing answered yet: the way leads to the first card there is.
    const go = !answered && !sums.picked && left.length && !this.fcShort() ? `<button type="button" class="btn primary" data-fc-goto="${left[0]}">${t("tourToFirst")}</button>` : end.main;
    const open = this.tourPanel(t("tourOpenHead"), `${lines ? `<ul class="trrows">${lines}</ul>` : `<p class="trsub">${t("fcEndSubAll")}</p>`}<div class="trways">${end.effect ? `<p class="trsub">${esc(end.effect)}</p>` : ""}<div class="mbtns">${go}${end.more}${end.menu}</div></div>`);
    return `${hero}<div class="trthree">${answers}${time}${open}</div>`;
  }

  bindTourPages(root) {
    root.querySelectorAll("[data-tour-scope]").forEach(el => el.addEventListener("click", () => { this.tourScope = el.dataset.tourScope; this.render(); }));
    root.querySelector("[data-tour-begin]")?.addEventListener("click", () => this.onlyOnce("fcBegin", () => this.tourBegin()));
    root.querySelectorAll("[data-tour-first]").forEach(el => el.addEventListener("click", () => this.onlyOnce("fcBegin", () => this.tourBegin(el.dataset.tourFirst))));
  }
}
