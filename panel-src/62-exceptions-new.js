// ExceptionsNewMixin: the exceptions in the shared frame (33-worklist.js): rules, decisions about findings and notes on objects in one list,
// by what they do right now. The forms, saving and the classic page are in 62-exceptions.js, 17-settings.js and 39-marks.js.
const EXC_STEPS = ["due", "idle", "works", "vac"], EXC_TAB_KIND = { rules: "rule", findings: "decision", objects: "mark" };
const EXC_ICONS = { area: "mdi:floor-plan", label: "mdi:label-outline", integration: "mdi:puzzle-outline", domain: "mdi:shape-outline", device: "mdi:devices", entity: "mdi:shape-outline", pattern: "mdi:asterisk" };
const EXC_LABELS = { keep: [1, 0], ignore: [1, 0, 2], critical: [1, 2, 0] };

class ExceptionsNewMixin {
  excVacOn() { return this.exc?.vacation?.state === "on"; }
  excHeldBy(rule) { return (rule.effect?.hide || 0) + (rule.effect?.hold || 0); }

  // The findings that something in this list holds back, each once: two rules may meet the same one.
  excHeld() { return (this.data?.findings || []).filter(f => f.ignored && ["user", "mark", "rule"].includes(f.ignored_by)).length; }

  excSetOf(p) { return { rule: this.excSel, decision: this.decSel, mark: this.markSel }[p.kind]; }

  exceptionPoints() {
    const marks = this.marksNow(), points = [...this.exc.rules.map(r => this.excRulePoint(r)), ...this.decisionList().map(f => this.excDecisionPoint(f)), ...(this.data?.objects || []).filter(o => o.mark).map(o => this.excMarkPoint(o, marks))];
    return points.sort((a, b) => EXC_STEPS.indexOf(a.step) - EXC_STEPS.indexOf(b.step) || b.n - a.n || a.name.localeCompare(b.name, this.lang));
  }

  // What the three kinds share: the group, the colour and the text the search reads.
  excPoint(p) {
    const held = p.n ? this.tCount("excnHeld", p.n) : "";
    return { group: this.t(p.step === "vac" && this.excVacOn() ? "excn_vacNow" : `excn_${p.step}`), tone: { due: "warn", idle: "mute", works: "ok", vac: this.excVacOn() ? "ok" : "mute" }[p.step], value: p.off ? this.t("excnOff") : held, held, search: [p.name, p.note, p.does, p.finding, p.objectId].filter(Boolean).join(" "), line: this.esc([p.finding || this.t(`excnKind_${p.kind}`), p.does, p.note].filter(Boolean).join(" · ")), ...p };
  }

  excRulePoint(rule) {
    const n = rule.enabled ? this.excHeldBy(rule) : 0, vac = (rule.scope || "always") === "vacation", due = rule.enabled && this.excReviewDue(rule), id = this.esc(rule.id), name = this.excRuleName(rule), lost = rule.enabled && rule.effect?.reach === 0;
    const renew = rule.action === "hide" && !vac && rule.review_at, turn = `data-exc-switch="${id}" data-on="${rule.enabled ? 0 : 1}"`;
    return this.excPoint({
      id: `rule:${rule.id}`, kind: "rule", step: due ? "due" : vac ? "vac" : n ? "works" : "idle", n, off: !rule.enabled, name, note: rule.note, does: this.excRuleLine(rule), until: rule.review_at || "", icon: EXC_ICONS[rule.kind] || "mdi:filter-remove-outline",
      box: `<input type="checkbox" class="selbox" data-exc-sel="${id}" ${this.excSel?.has(rule.id) ? "checked" : ""} aria-label="${this.esc(name)}">`,
      menu: () => this.rowMenuHtml([rule.effect?.objects ? ["mdi:format-list-bulleted", "excHits", `data-exc-hits="${id}"`] : null, ["mdi:pencil-outline", "excnEdit", `data-exc-edit="${id}"`], [`mdi:toggle-switch-${rule.enabled ? "off-" : ""}outline`, rule.enabled ? "excnSwitchOff" : "excnSwitchOn", turn], renew ? ["mdi:calendar-refresh-outline", "excRenew", `data-exc-renew="${id}"`] : null].filter(Boolean).concat([null, ["mdi:delete-outline", "excDelete", `data-exc-delete="${id}"`]])),
      detail: () => {
        const button = (label, attr) => `<button type="button" class="btn primary" ${attr}>${this.t(label)}</button>`, hits = (rule.enabled && rule.effect?.hits) || [], total = rule.effect?.objects || hits.length;
        const now = !rule.enabled ? this.t("excnRuleOff") : vac && !this.excVacOn() ? (n ? this.tCount("excnRuleVac", n) : this.t("excnRuleVacNone")) : n ? this.tCount("excnRuleNow", n) : this.t("excnRuleNone");
        return {
          what: [this.esc(rule.action === "delay" ? this.tCount("excnSaysDelay", rule.days) : this.t(rule.only ? "excnSaysUnknown" : "excnSaysHide")), this.esc(now)], means: this.esc(due ? this.t("excnRuleDue") : lost ? this.t("excnRuleLost") : rule.enabled && !n ? this.t("excnRuleCalm") : ""),
          action: !rule.enabled ? button("excnSwitchOn", turn) : due ? button("excRenew", `data-exc-renew="${id}"`) : lost ? button("excnDelete", `data-exc-delete="${id}"`) : button("excnEditRule", `data-exc-edit="${id}"`),
          facts: [[this.t("excnWhy"), rule.note ? this.esc(rule.note) : ""], [this.t("excnReview"), renew ? this.esc(this.formatDate(rule.review_at)) : rule.action === "hide" && !vac ? this.t("markNever") : "", due], [this.t("excnPast"), rule.enabled && rule.effect?.due ? this.formatNumber(rule.effect.due) : "", true], [this.t("excnFits"), rule.enabled && rule.effect?.reach !== undefined ? this.tCount("excnObjects", rule.effect.reach) : ""]],
          extra: hits.length ? `<div class="fxq"><h3>${this.t("excnHits")}</h3>${hits.slice(0, 5).map(h => { const key = this.keyOfId(h.object_id); return this.wlLine(h.name || h.object_id, "", `<small>${this.tCount("excnHeld", h.findings || 0)}</small>`, key ? `data-object="${this.esc(key)}"` : ""); }).join("")}${total > 5 ? `<p>${this.t("fxMoreN", { n: this.formatNumber(total - 5) })}</p>` : ""}</div>` : "",
        };
      },
    });
  }

  excDecisionPoint(f) {
    const now = this.decisionNow(f), key = this.findingKey(f), object = this.findObject(key), info = f.ignore_info || {}, state = this.t(f.ignored ? `state_${this.decidedState(f)}` : "dueLabel"), id = this.esc(f.key), name = object?.name || f.object_id;
    const change = `data-decide-open="${id}" data-decide-preset="${this.esc(info.kind || "keep")}"`, away = `data-ignore="${id}" data-ignore-value="0" data-ignore-ask`, spare = now === "gone" || now === "quiet";
    return this.excPoint({
      id: `decision:${f.key}`, kind: "decision", step: now === "due" ? "due" : now === "hides" ? "works" : "idle", n: now === "hides" ? 1 : 0, name, finding: this.findingTitle(f), state: f.ignored ? this.decidedState(f) : "due", note: info.reason, does: state, objectId: f.object_id, until: info.until || "", icon: info.kind === "snooze" ? "mdi:alarm-snooze" : "mdi:checkbox-marked-circle-outline", object: object ? key : "",
      box: `<input type="checkbox" class="selbox" data-dec-sel="${id}" ${this.decSel?.has(f.key) ? "checked" : ""} aria-label="${this.esc(name)}">`,
      menu: () => this.rowMenuHtml([object ? ["mdi:open-in-new", "decOpenObject", `data-object="${this.esc(key)}"`] : null, [FSEL_ICONS.status, f.ignored ? "fselStatusChange" : "fselStatus", change]].filter(Boolean).concat([null, f.ignored && !f.resting ? ["mdi:eye-outline", "showFinding", `data-ignore="${id}" data-ignore-value="0"`] : ["mdi:delete-outline", "decRemove", away]])),
      detail: () => ({
        what: this.esc(this.t("excnDecWhat", { finding: this.findingTitle(f), state })), means: this.esc(this.t(`excnDec_${now}`)),
        action: this.decide?.key === f.key ? "" : spare ? `<button type="button" class="btn primary" ${away}>${this.t("decRemove")}</button>` : `<button type="button" class="btn primary" ${change}>${this.t(now === "due" ? "excnDecAgain" : "excnDecChange")}</button>`,
        actionHtml: this.decide?.key === f.key ? this.decideForm(f) : "",
        facts: [[this.t("excnWhy"), info.reason ? this.esc(info.reason) : ""], [this.t("excnUntil"), info.until ? this.esc(this.formatDate(info.until)) : f.ignored ? this.t("excnForever") : "", now === "due"], [this.t("excnSeen"), f.resting && f.seen ? this.esc(this.formatDate(f.seen)) : ""]],
      }),
    });
  }

  excMarkPoint(o, marks) {
    const key = this.objectKey(o), n = o.mark_due ? 0 : marks.hides(o), quiet = marks.quiet(o), mark = o.mark, name = o.name || o.object_id, id = this.esc(key), change = `data-watch-mark="${id}"`, clear = `data-mark-clear="${id}"`;
    return this.excPoint({
      id: `mark:${key}`, kind: "mark", step: o.mark_due ? "due" : quiet !== null ? "idle" : "works", n, name, mark: mark.kind, note: mark.reason, does: this.markName(mark), objectId: o.object_id, until: mark.until || "", icon: "mdi:note-text-outline", object: key,
      box: `<input type="checkbox" class="selbox" data-mark-sel="${id}" ${this.markSel?.has(key) ? "checked" : ""} aria-label="${this.esc(name)}">`,
      menu: () => this.rowMenuHtml([["mdi:open-in-new", "decOpenObject", `data-object="${id}"`], n ? ["mdi:eye-outline", "markShowHidden", `data-mark-hidden="${id}"`] : null, [FSEL_ICONS.mark, "excnMarkChange", change]].filter(Boolean).concat([null, ["mdi:bookmark-remove-outline", "markClear", clear]])),
      detail: () => ({
        what: this.esc(this.t("excnMarkWhat", { kind: this.markName(mark) })),
        means: this.esc(o.mark_due ? this.t("excnMarkDue") : quiet !== null ? this.t("excnMarkQuiet", { n: this.formatNumber(quiet) }) : mark.kind === "keep" ? this.t("excnMarkKeep") : n ? this.tCount("excnMarkNow", n) : this.t("excnMarkCalm")),
        action: quiet !== null ? `<button type="button" class="btn primary" ${clear}>${this.t("markClear")}</button>` : `<button type="button" class="btn primary" ${change}>${this.t("excnMarkChange")}</button>`,
        facts: [[this.t("excnWhy"), mark.reason ? this.esc(mark.reason) : ""], [this.t("excnWhen"), this.esc([mark.window ? this.windowLine(mark) : "", mark.auto_clear ? this.t("markAutoClearLine") : ""].filter(Boolean).join(", "))], [this.t("excnReplaced"), mark.target ? this.esc(mark.target) : ""], [this.t("excnReview"), mark.until ? this.esc(this.formatDay(mark.until)) : this.t("markNever"), Boolean(o.mark_due)]],
      }),
    });
  }

  exceptionsViewNew() {
    const page = { id: "exceptions", tab: "list", tabs: [], items: [], scan: true };
    if (!this.exc) {
      if (!this._excLoadError) this.loadExceptions();
      return this.worklist({ ...page, state: this._excLoadError ? `<div class="pad">${this.notice("err", this.t("actionFailed", { detail: this._excLoadError }))}<button type="button" class="btn" data-exc-reload>${this.t("actRetry")}</button></div>` : this.skeleton("loading") });
    }
    // The ways in name the tabs of the classic page. A form that is open goes first, and leaves the whole list behind;
    // a rule for the vacation that was opened on the page of the vacation mode leads back there.
    const from = this.viewTab?.exceptions;
    if (this.excForm) { this.vacOpen = Boolean(this.vacOpen) && this.excForm.scope === "vacation"; (this.viewTab ||= {}).exceptions = "list"; return `<section class="panel excgroup"><div class="panelhead"><div><h2>${this.t(this.excForm.scope === "vacation" ? "excGroupVacation" : "excTitle")}</h2><p>${this.t(this.excForm.scope === "vacation" ? "excScopeHint" : "excHint")}</p></div></div>${this.excFormHtml(this.excForm)}</section>`; }
    if (from === "vacation") { this.jumpInto("exceptions"); this.vacOpen = true; } else if (EXC_TAB_KIND[from]) { this.vacOpen = false; this.jumpInto("exceptions", { kind: EXC_TAB_KIND[from] }); }
    if (this.vacOpen) return `<div class="stack"><div><button type="button" class="btn" data-vac-close><ha-icon icon="mdi:arrow-left"></ha-icon>${this.t("exceptions")}</button></div><section class="panel"><div class="panelhead"><div><h2>${this.t("vacTitle")} ${this.excVacPill()}</h2><p>${this.t("vacHint")}</p></div></div>${this.vacationHtml()}</section>${this.excRulesCard("vacation")}</div>`;
    const items = this.exceptionPoints(), n = step => items.filter(p => p.step === step).length, held = this.excHeld(), now = this.excVacOn();
    const alive = kind => new Set(items.filter(p => p.kind === kind).map(p => p.id.slice(kind.length + 1)));
    for (const [kind, sel] of [["rule", (this.excSel ||= new Set())], ["decision", (this.decSel ||= new Set())], ["mark", (this.markSel ||= new Set())]]) { const ids = alive(kind); for (const id of [...sel]) if (!ids.has(id)) sel.delete(id); }
    const picked = this.excSel.size + this.decSel.size + this.markSel.size, chosen = p => this.excSetOf(p).has(p.id.slice(p.kind.length + 1));
    const kinds = ["rule", "decision", "mark"].filter(kind => items.some(p => p.kind === kind)), tones = { due: n("due") ? "warn" : "ok", idle: "mute", works: "ok", vac: now ? "ok" : "mute" };
    return this.worklist({
      ...page, items: this.selOnlyOn("exceptions", picked) ? items.filter(chosen) : items, sub: held ? this.tCount("excnSub", held) : this.t("excnSub0"), title: this.t("excnTitle"), hint: this.t("excnHint"), groupLabel: "decColEffect", empty: this.t("excEmptyAlways"),
      headExtra: `<button type="button" class="btn" data-exc-edit="" data-exc-new="always"><ha-icon icon="mdi:plus"></ha-icon>${this.t("excAddShort")}</button><button type="button" class="btn" data-exc-markadd aria-expanded="${Boolean(this.excMarkAdd)}"><ha-icon icon="mdi:bookmark-plus-outline"></ha-icon>${this.t("excnMarkAdd")}</button>`,
      top: this.excMarkAdd ? `<section class="panel ovvis"><div class="pad">${this.pickerBox("markadd", this.t("marksSet"))}</div></section>` : "",
      cells: EXC_STEPS.map(step => ({ n: n(step), name: this.t(step === "vac" && now ? "excn_vacNow" : `excn_${step}`), sub: this.t(step === "vac" ? (now ? "excnSub_vacNow" : "excnSub_vac") : `excnSub_${step}`), tone: tones[step], filter: `step|${step}` })),
      filters: [{ name: "kind", label: "excKind", all: this.t("excnAllKinds"), multi: true, options: kinds.length > 1 ? kinds.map(kind => [kind, this.t(`excnKind_${kind}`)]) : [] },
        { name: "step", label: "decColEffect", all: this.t("decNowAll"), multi: true, options: EXC_STEPS.filter(n).map(step => [step, this.t(step === "vac" && now ? "excn_vacNow" : `excn_${step}`)]) },
        { name: "state", label: "excnDecision", all: this.t("excnAllDecisions"), multi: true, options: ["known", "snoozed", "hidden", "due"].filter(k => items.some(p => p.state === k)).map(k => [k, this.t(k === "due" ? "dueLabel" : `state_${k}`)]) },
        { name: "mark", label: "markColKind", all: this.t("decAllMarks"), multi: true, options: ["expected_offline", "seasonal", "spare", "keep", "replaced"].filter(k => items.some(p => p.mark === k)).map(k => [k, this.t(`mark_${k}`)]) }],
      filterFns: { step: (p, v) => p.step === v, state: (p, v) => p.state === v, mark: (p, v) => p.mark === v, kind: (p, v) => p.kind === v },
      sorts: [{ key: "held", label: "excnSortHeld", dir: "desc", get: p => p.n }, { key: "until", label: "decColUntil", dir: "asc", get: p => p.until || "9999" }],
      exporter: { name: "exceptions", header: [this.t("excKind"), this.t("sortName"), "ID", this.t("hidColFinding"), this.t("excColAction"), this.t("excnWhy"), this.t("excnUntil"), this.t("decColEffect"), this.t("excnSortHeld")], rows: list => list.map(p => [this.t(`excnKind_${p.kind}`), p.name, p.objectId || "", p.finding || "", p.does, p.note || "", p.until ? this.formatDate(p.until) : "", p.off ? this.t("excnOff") : p.group, p.n]) }, exportId: "wl_exceptions_list",
      picking: picked > 0, bulk: items.length ? shown => this.excBulkBar(picked, shown, chosen) : undefined, side: `${this.excVacCard(n("vac"))}${this.excTopCard(items)}${this.excLabelCard()}`,
      below: [this.exc.rules.length > 1 ? `<p class="factnote pad">${this.t("excWinner")}</p>` : "", this.keptElsewhere()].join(""),
    });
  }

  // Actions that fit all of the choice: those of one kind, or for a mixed one only taking them away.
  excBulkBar(picked, shown, chosen) {
    const rules = this.excSel.size, decisions = this.decSel.size, marks = this.markSel.size, num = n => this.formatNumber(n), btn = (attr, label, n, cls = "") => `<button type="button" class="btn${cls}" ${attr}>${this.t(label, { n: num(n) })}</button>`;
    let acts = `<small class="u-dim">${this.t("excnPick")}</small>`;
    if (picked && picked === rules) acts = ["on|excOnN", "off|excOffN", "renew|excRenewN", "delete|excDeleteN"].map(x => x.split("|")).filter(([mode]) => mode !== "renew" || this.exc.rules.some(r => this.excSel.has(r.id) && r.review_at)).map(([mode, label]) => btn(`data-exc-bulk="${mode}" data-exc-scope="all"`, label, rules, mode === "delete" ? " dangersoft" : "")).join("");
    else if (picked && picked === marks) acts = `${btn('data-mark-bulk="review"', "marksReviewN", marks)}${btn('data-mark-bulk="kind"', "marksKindN", marks)}${btn("data-mark-bulk-remove", "marksRemoveN", marks, " dangersoft")}`;
    else if (picked && picked === decisions) acts = btn("data-dec-remove", "decRemoveN", decisions, " dangersoft");
    else if (picked) acts = btn("data-exc-drop", "excnDropN", picked, " dangersoft");
    return `<div class="toolbar${picked ? "" : " nosel"}">${this.selTools("exceptions", picked, "data-exc-pickclear", this.wlPickAll(shown, chosen, p => this.excSetOf(p).add(p.id.slice(p.kind.length + 1))))}<span class="toolgap"></span>${acts}</div>${picked && picked === marks && this.markBulk ? this.markBulkForm(this.markBulk, marks) : ""}`;
  }

  // Takes a mixed choice away. What fails stays picked, so a second try sends only that.
  askDropExceptions() {
    const rules = [...this.excSel], decisions = [...this.decSel], marks = [...this.markSel], total = rules.length + decisions.length + marks.length;
    const parts = [["excnRules", rules], ["excnDecisions", decisions], ["excnMarks", marks]].filter(([, list]) => list.length).map(([key, list]) => this.tCount(key, list.length));
    this.confirmAsk(this.t("excnDropAsk", { parts: parts.join(", ") }), () => this.onlyOnce("excDrop", async () => {
      let done = 0, detail = "";
      const each = async (keys, set, send) => { for (const key of keys) { try { await send(key); set.delete(key); done += 1; } catch (err) { detail = this.errText(err); } } };
      if (rules.length) { const sink = { error: "" }; if (await this.saveExceptions(all => all.filter(r => !rules.includes(r.id)), sink)) { rules.forEach(id => this.excSel.delete(id)); done += rules.length; } else detail = sink.error; }
      await each(decisions, this.decSel, key => this._hass.callWS({ type: "ha_housekeeper/ignore", finding_key: key, ignored: false }));
      await each(marks, this.markSel, key => { const [object_type, ...rest] = key.split(":"); return this._hass.callWS({ type: "ha_housekeeper/mark_clear", object_type, object_id: rest.join(":") }); });
      if (done < total) this.toast(this.t("bulkPartial", { done, total, failed: total - done, detail }), true);
      this.render();
      await this.reloadAfterDecision();
    }));
  }

  excVacPill() {
    const v = this.exc.vacation || {}, state = !v.entity ? "vacStateNone" : v.state === "on" ? "vacStateOn" : v.state && !["unavailable", "unknown"].includes(v.state) ? "vacStateOff" : "vacStateMissing";
    return `<span class="pill ${state === "vacStateOn" ? "ok" : state === "vacStateMissing" || (state === "vacStateNone" && this.exc.rules.some(r => r.scope === "vacation")) ? "warn" : "mute"}">${this.t(state)}</span>`;
  }

  excVacCard(n) {
    const v = this.exc.vacation || {};
    return this.wlCard(this.t("vacTitle"), this.t("excnVacSub"), `${n && !v.entity ? `<div class="pad">${this.notice("warn", this.t("excnVacNone"))}</div>` : ""}${this.wlLine(this.t("excnVacNow"), v.entity || "", this.excVacPill())}${n ? this.wlLine(this.t("excnVacRules"), "", `<b>${this.formatNumber(n)}</b>`, 'data-wl-filter="step|vac"') : ""}${v.entity ? this.wlLine(this.t("excnVacGrace"), this.t("excnVacGraceSub"), `<small>${this.esc(this.t("excnHours", { n: this.formatNumber(v.grace_hours ?? 24) }))}</small>`) : ""}<button type="button" class="fxall" data-vac-open>${this.t("excnVacSet")}<ha-icon icon="mdi:chevron-right"></ha-icon></button>`);
  }

  excTopCard(items) {
    const top = items.filter(p => p.kind === "rule" && p.n && (p.step !== "vac" || this.excVacOn())).sort((a, b) => b.n - a.n).slice(0, 4);
    return top.length < 2 ? "" : this.wlCard(this.t("excnTop"), this.t("excnTopSub"), top.map(p => this.wlBy(p.name, p.held, (100 * p.n) / top[0].n)).join(""));
  }

  // The three labels that work without a rule: how many objects carry each, and what it does when asked for.
  excLabelCard() {
    const open = this.foldOpen("exc_labels", false), list = this.invObjects(), kinds = Object.keys(EXC_LABELS);
    const rows = kinds.map(kind => { const id = `housekeeper_${kind}`, n = list.filter(o => (o.labels || []).includes(id)).length; return this.wlLine(id, this.t(`lblKind_${kind}`), `<small>${this.esc(n ? this.tCount("excnObjects", n) : this.t(this.findObject(`label:${id}`) ? "lblNoUse" : "lblMissing"))}</small>`, n ? `data-jump="inventory" data-jump-lf="inventory|label|${id}"` : ""); }).join("");
    const more = open ? `<div class="pad"><p class="factnote">${this.t("lblHint")}</p>${kinds.map(kind => `<h3>${this.esc(this.t(`lblKind_${kind}`))}</h3><ul class="labfx">${EXC_LABELS[kind].map(x => `<li${x ? "" : ' class="note"'}>${this.esc(this.t(`lblFx_${kind}_${x}`))}</li>`).join("")}</ul>`).join("")}${kinds.some(kind => !this.findObject(`label:housekeeper_${kind}`)) ? `<p class="factnote">${this.esc(this.t("lblHow"))}</p>` : ""}<p class="factnote">${this.t("lblFoot")}</p><button type="button" class="btn" data-ha-path="/config/labels"><ha-icon icon="mdi:open-in-new"></ha-icon>${this.t("lblOpenHa")}</button></div>` : "";
    return this.wlCard(this.t("excnLabels"), this.t("excnLabelsSub"), `${rows}${more}<button type="button" class="fxall" data-fold="exc_labels" aria-expanded="${open}">${this.t(open ? "excnLess" : "excnMore")}<ha-icon icon="mdi:chevron-${open ? "up" : "down"}"></ha-icon></button>`);
  }

  bindExceptionsNew(root) {
    root.querySelectorAll("[data-exc-switch]").forEach(el => el.onclick = () => this.saveExceptions(all => all.map(r => (r.id === el.dataset.excSwitch ? { ...r, enabled: el.dataset.on === "1" } : r)), null));
    root.querySelectorAll("[data-exc-markadd]").forEach(el => el.onclick = () => { this.excMarkAdd = !this.excMarkAdd; this.render(); });
    root.querySelectorAll("[data-exc-pickclear]").forEach(el => el.onclick = () => { for (const set of [this.excSel, this.decSel, this.markSel]) set?.clear(); this.markBulk = null; this.render(); });
    root.querySelectorAll("[data-exc-drop]").forEach(el => el.onclick = () => this.askDropExceptions());
    root.querySelectorAll("[data-vac-open]").forEach(el => el.onclick = () => { this.vacOpen = true; this.render(); });
    root.querySelectorAll("[data-vac-close]").forEach(el => el.onclick = () => { this.vacOpen = false; this.vacForm = null; this.render(); });
  }
}

Object.assign(TEXT.de, {
  excnPast: "Befunde, deren Frist um ist",
  excnDecision: "Entscheidung", excnAllDecisions: "Alle Entscheidungen",
  excn_due: "Bitte nachsehen", excn_idle: "Ohne Wirkung", excn_works: "Wirkt gerade", excn_vac: "Nur im Urlaub", excn_vacNow: "Gilt gerade im Urlaub",
  excnSub_due: "Frist abgelaufen", excnSub_idle: "Hält gerade nichts zurück", excnSub_works: "Regeln, Entscheidungen, Notizen", excnSub_vac: "Ruht bis dahin", excnSub_vacNow: "Bis du zurück bist",
  excnKind_rule: "Regel", excnKind_decision: "Entscheidung", excnKind_mark: "Objekt-Notiz", excnAllKinds: "Alle Arten",
  excnTitle: "Was Housekeeper nicht meldet", excnHint: "Regeln, Entscheidungen und Objekt-Notizen in einer Liste", excnSub: "{n} Befunde werden gerade zurückgehalten.", excnSub1: "Ein Befund wird gerade zurückgehalten.", excnSub0: "Gerade wird kein Befund zurückgehalten.",
  excnHeld: "{n} Befunde", excnHeld1: "1 Befund", excnSortHeld: "Zurückgehaltene Befunde", excnOff: "aus", excnObjects: "{n} Objekte", excnObjects1: "1 Objekt",
  excnEdit: "Regel bearbeiten …", excnEditRule: "Regel bearbeiten", excnSwitchOn: "Einschalten", excnSwitchOff: "Ausschalten", excnDelete: "Regel löschen …", excnHits: "Trifft gerade", excnFits: "Passt auf",
  excnSaysHide: "Housekeeper meldet hier nichts.", excnSaysUnknown: "Housekeeper meldet hier nicht, wenn ein Zustand unbekannt ist.", excnSaysDelay: "Housekeeper meldet Ausfälle hier erst nach {n} Tagen.", excnSaysDelay1: "Housekeeper meldet Ausfälle hier erst nach einem Tag.",
  excnRuleOff: "Die Regel ist ausgeschaltet.", excnRuleNow: "Gerade hält sie {n} Befunde zurück.", excnRuleNow1: "Gerade hält sie einen Befund zurück.", excnRuleNone: "Gerade hält sie nichts zurück.", excnRuleVac: "Sie gilt nur im Urlaub. Dann hielte sie {n} Befunde zurück.", excnRuleVac1: "Sie gilt nur im Urlaub. Dann hielte sie einen Befund zurück.", excnRuleVacNone: "Sie gilt nur im Urlaub.",
  excnRuleDue: "Du wolltest nachsehen, ob du die Regel noch brauchst. Bestätige sie, wenn sie bleiben soll.", excnRuleLost: "Die Regel passt auf kein Objekt mehr. Du kannst sie löschen, ohne dass sich etwas ändert.", excnRuleCalm: "Sobald an einem passenden Objekt etwas auffällt, greift sie.",
  excnWhy: "Grund", excnReview: "Prüfen am", excnUntil: "Gilt bis", excnForever: "unbegrenzt", excnSeen: "Zuletzt aufgetreten", excnWhen: "Gilt", excnReplaced: "Ersetzt durch",
  excnDecWhat: "Du hast über „{finding}“ entschieden: {state}.", excnDec_hides: "Housekeeper zeigt den Befund deshalb nicht in der Liste.", excnDec_due: "Die Frist ist um, der Befund steht wieder in der Liste.", excnDec_rests: "Der Befund tritt gerade nicht auf. Kommt er wieder, gilt deine Entscheidung.", excnDec_quiet: "Der Befund ist lange nicht mehr aufgetreten. Vielleicht brauchst du die Entscheidung nicht mehr.", excnDec_gone: "Das Objekt gibt es nicht mehr, die Entscheidung bewirkt also nichts.",
  excnDecAgain: "Neu entscheiden …", excnDecChange: "Entscheidung ändern …", excnMarkChange: "Notiz ändern …", excnMarkAdd: "Notiz setzen",
  excnMarkWhat: "Deine Notiz zu diesem Objekt: {kind}.", excnMarkDue: "Das Prüfdatum ist erreicht, die Notiz blendet nichts mehr aus. Stimmt sie noch?", excnMarkQuiet: "Seit {n} Tagen gab es keinen Ausfall. Vielleicht brauchst du die Notiz nicht mehr.", excnMarkKeep: "Housekeeper schlägt das Objekt nicht zum Bereinigen vor.", excnMarkNow: "Gerade blendet sie {n} Befunde aus.", excnMarkNow1: "Gerade blendet sie einen Befund aus.", excnMarkCalm: "Gerade blendet sie nichts aus.",
  excnPick: "Wähle Regeln, Entscheidungen oder Notizen aus.", excnDropN: "Aufheben ({n}) …", excnDropAsk: "Das wird aufgehoben: {parts}. Was dadurch ausgeblendet war, erscheint wieder.", excnRules: "{n} Regeln", excnRules1: "1 Regel", excnDecisions: "{n} Entscheidungen", excnDecisions1: "1 Entscheidung", excnMarks: "{n} Objekt-Notizen", excnMarks1: "1 Objekt-Notiz",
  excnVacSub: "Hält Meldungen zurück, solange du weg bist", excnVacNow: "Schalter", excnVacRules: "Regeln nur für den Urlaub", excnVacGrace: "Nach der Rückkehr", excnVacGraceSub: "So lange wartet Housekeeper noch mit Ausfällen", excnHours: "{n} Std.", excnVacSet: "Einstellen", excnVacNone: "Ohne Schalter für den Urlaubsmodus greifen diese Regeln nie. Wähle ihn unter „Einstellen“.",
  excnTop: "Hält am meisten zurück", excnTopSub: "Befunde je Regel", excnLabels: "Labels in Home Assistant", excnLabelsSub: "Wirken ohne Regel", excnMore: "Mehr dazu", excnLess: "Weniger",
});
Object.assign(TEXT.en, {
  excnPast: "Findings past their time",
  excnDecision: "Decision", excnAllDecisions: "All decisions",
  excn_due: "Please check", excn_idle: "Without effect", excn_works: "Working now", excn_vac: "Only on vacation", excn_vacNow: "In force on vacation",
  excnSub_due: "The time is up", excnSub_idle: "Holds nothing back right now", excnSub_works: "Rules, decisions, notes", excnSub_vac: "Rests until then", excnSub_vacNow: "Until you are back",
  excnKind_rule: "Rule", excnKind_decision: "Decision", excnKind_mark: "Object note", excnAllKinds: "All kinds",
  excnTitle: "What Housekeeper does not report", excnHint: "Rules, decisions and object notes in one list", excnSub: "{n} findings are held back right now.", excnSub1: "One finding is held back right now.", excnSub0: "No finding is held back right now.",
  excnHeld: "{n} findings", excnHeld1: "1 finding", excnSortHeld: "Findings held back", excnOff: "off", excnObjects: "{n} objects", excnObjects1: "1 object",
  excnEdit: "Edit the rule …", excnEditRule: "Edit the rule", excnSwitchOn: "Switch on", excnSwitchOff: "Switch off", excnDelete: "Delete the rule …", excnHits: "Applies right now to", excnFits: "Fits",
  excnSaysHide: "Housekeeper reports nothing here.", excnSaysUnknown: "Housekeeper does not report an unknown state here.", excnSaysDelay: "Housekeeper reports outages here only after {n} days.", excnSaysDelay1: "Housekeeper reports outages here only after one day.",
  excnRuleOff: "The rule is switched off.", excnRuleNow: "Right now it holds back {n} findings.", excnRuleNow1: "Right now it holds back one finding.", excnRuleNone: "Right now it holds nothing back.", excnRuleVac: "It only applies on vacation. Then it would hold back {n} findings.", excnRuleVac1: "It only applies on vacation. Then it would hold back one finding.", excnRuleVacNone: "It only applies on vacation.",
  excnRuleDue: "You wanted to check whether you still need the rule. Confirm it if it should stay.", excnRuleLost: "The rule fits no object any more. You can delete it without changing anything.", excnRuleCalm: "It takes effect as soon as something shows up at an object it fits.",
  excnWhy: "Reason", excnReview: "Review on", excnUntil: "Valid until", excnForever: "without limit", excnSeen: "Last seen", excnWhen: "Applies", excnReplaced: "Replaced by",
  excnDecWhat: "You decided about “{finding}”: {state}.", excnDec_hides: "That is why Housekeeper does not show the finding in the list.", excnDec_due: "The time is up, the finding is back in the list.", excnDec_rests: "The finding does not occur right now. If it comes back, your decision applies.", excnDec_quiet: "The finding has not occurred for a long time. Perhaps you no longer need the decision.", excnDec_gone: "The object is gone, so the decision has no effect.",
  excnDecAgain: "Decide again …", excnDecChange: "Change the decision …", excnMarkChange: "Change the note …", excnMarkAdd: "Set a note",
  excnMarkWhat: "Your note on this object: {kind}.", excnMarkDue: "The review date is reached, the note hides nothing any more. Is it still right?", excnMarkQuiet: "There has been no outage for {n} days. Perhaps you no longer need the note.", excnMarkKeep: "Housekeeper does not suggest the object for cleanup.", excnMarkNow: "Right now it hides {n} findings.", excnMarkNow1: "Right now it hides one finding.", excnMarkCalm: "Right now it hides nothing.",
  excnPick: "Pick rules, decisions or notes.", excnDropN: "Take away ({n}) …", excnDropAsk: "This will be taken away: {parts}. What was hidden by it appears again.", excnRules: "{n} rules", excnRules1: "1 rule", excnDecisions: "{n} decisions", excnDecisions1: "1 decision", excnMarks: "{n} object notes", excnMarks1: "1 object note",
  excnVacSub: "Holds messages back while you are away", excnVacNow: "Switch", excnVacRules: "Rules only for the vacation", excnVacGrace: "After your return", excnVacGraceSub: "Housekeeper waits this long with outages", excnHours: "{n} h", excnVacSet: "Set up", excnVacNone: "Without a switch for the vacation mode these rules never apply. Choose it under “Set up”.",
  excnTop: "Holds back the most", excnTopSub: "Findings for each rule", excnLabels: "Labels in Home Assistant", excnLabelsSub: "Work without a rule", excnMore: "More about this", excnLess: "Less",
});
