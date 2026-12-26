// PoliciesNewMixin: Rules & goals in the shared frame (33-worklist.js): the violations grouped by rule, the fix beside the
// list; rules and goals share the other tab. A violation is no finding: it can be left out, but not put off or accepted.
// The former page is in 32-policies.js.
const POL_WL = "wl_policies_violations";

class PoliciesNewMixin {
  policiesViewNew() {
    this.ensurePolicies(); this.ensureGoals();
    const r = this.policies, on = (r?.rules || []).filter(rule => rule.enabled), sum = key => on.reduce((n, rule) => n + (rule[key] || 0), 0), violations = sum("count");
    const missed = (this.goals?.goals || []).filter(goal => goal.state === "missed").length;
    const tabs = [
      { id: "violations", label: this.t("polTabViolations"), count: violations, tone: violations ? "warn" : "" },
      { id: "rules", label: this.t("pwTabRules"), count: missed, tone: missed ? "red" : "" },
    ];
    const goals = this.viewTab?.policies === "goals", tab = goals ? "rules" : this.viewTabOf("policies", tabs, violations ? "violations" : "rules");
    const page = { id: "policies", tab, tabs, at: this.policiesAt, loading: this.policiesLoading, pending: !r, refresh: "data-policy-refresh" };
    const failed = this.policiesError ? this.notice("err", this.policiesError) : "";
    if (tab === "rules") {
      const rules = r ? `${failed}${this.polRules(r)}` : `<div class="panel">${failed || this.skeleton("polLoading")}</div>`, card = this.goalsCard();
      return this.worklist({ ...page, refresh: "data-policy-refresh data-goals-refresh", body: `<div class="stack">${goals ? `${card}${rules}` : `${rules}${card}`}</div>` });
    }
    const none = () => `<div class="emptymsg"><ha-icon icon="mdi:toggle-switch-off-outline"></ha-icon>${this.t("polNoneOn")}</div>`;
    const state = !r ? failed || this.skeleton("polLoading") : on.length ? "" : none();
    if (state) return this.worklist({ ...page, items: [], state });
    if (on.some(rule => rule.items.some(i => i.object_type === "repository"))) this.sysEnsure("hacs"); // their pages are made from that list
    const n = v => this.formatNumber(v), chosen = this.lfList(this.lvState(POL_WL, "rank", "asc").f.rule), picked = chosen.length === 1 ? chosen[0] : "", asked = on.filter(rule => !chosen.length || chosen.includes(rule.id)), hidden = sum("ignored"), show = Boolean(this.policyShowHidden);
    const listed = this.polPoints(on), items = this.selOnlyOn("areaassign", this.polSel?.size || 0) ? listed.filter(item => this.polSel.has(item.id)) : listed;
    const all = asked.reduce((x, rule) => x + rule.count + (show ? rule.ignored || 0 : 0), 0), here = listed.filter(item => !chosen.length || chosen.includes(item.rule)).length, fresh = asked.reduce((x, rule) => x + (rule.new || 0), 0);
    const capped = here < all ? `<p class="factnote">${this.t("polCapped", { shown: n(here), n: n(all) })}</p>` : "";
    const left = hidden ? `<p class="factnote">${show ? "" : `${this.t("polHiddenN", { n: n(hidden) })} · `}<button type="button" class="link" data-policy-hidden aria-pressed="${show}">${this.t(show ? "polHideHidden" : "polShowHidden")}</button></p>` : "";
    const news = this.polNews(on);
    return this.worklist({
      ...page, title: this.t("polTabViolations"), hint: this.t("pwHint"), items, groupLabel: "polColRule", empty: this.t("polNoViolations"),
      sub: violations ? this.t(on.length === 1 ? "pwSub1" : "pwSub", { what: this.tCount("polCount", violations), n: n(on.length) }) : this.t("polNoViolations"),
      sorts: [{ key: "since", label: "pwSince", dir: "desc", get: item => item.item.since || null }],
      filters: [
        { name: "rule", label: "polColRule", all: this.t("polAllRules"), options: on.map(rule => [rule.id, `${this.t(`polRule_${rule.id}`)} (${n(rule.count)})`]) },
        { name: "age", label: "polAge", all: this.t("polFilter_all"), options: fresh || this.lv[POL_WL].f.age ? [["new", `${this.t("polFilterNew")} (${n(fresh)})`]] : [] },
      ],
      filterFns: { rule: (item, v) => item.rule === v, age: item => Boolean(item.item.new) },
      menuRows: hidden ? [this.menuItem("data-policy-hidden", this.t("polShowHidden"), show)] : [],
      note: `${failed}${picked ? this.polStrip(on, picked) : ""}`, picking: Boolean(this.polSel?.size),
      bulk: shown => { this._polAll = shown.filter(item => !item.item.ignored).map(item => item.id); return this.polSelBar(shown.length); },
      side: this.polRuleCard(on, news), foot: `${capped}${left}`,
      exporter: { name: "violations", header: [this.t("sortName"), "ID", this.t("polColRule"), this.t("polColNote")], rows: list => list.map(({ item, group }) => [item.name, item.object_id, group, this.plainText(this.polItemNote(item))]) },
    });
  }

  // One point per violation, the rule with the most first; what was left out only when it is asked for.
  polPoints(rules) {
    return [...rules].sort((a, b) => b.count - a.count || this.t(`polRule_${a.id}`).localeCompare(this.t(`polRule_${b.id}`), this.lang))
      .flatMap(rule => rule.items.filter(item => this.policyShowHidden || !item.ignored).map(item => this.polPoint({ ...item, rule: rule.id })));
  }

  polPoint(item) {
    const rule = this.t(`polRule_${item.rule}`), note = this.plainText(this.polItemNote(item)), id = item.url || item.repository || item.object_id, key = `${item.object_type}:${item.object_id}`, object = !item.dead && this.findObject(key) ? key : "";
    const kind = this.t(item.object_type), out = item.ignored ? this.t(item.by === "label" ? "polByLabel" : item.by === "rule" ? "hidByRule" : "polHiddenLabel") : "";
    return {
      id: item.key, item, rule: item.rule, group: rule, icon: "mdi:clipboard-alert-outline", name: item.name, search: [item.name, id, rule, ...(item.also || [])].join(" "), object,
      line: `<span class="mono">${this.esc(id)}</span>${note ? ` · ${this.esc(note)}` : ""}`, mark: item.new ? ` <span class="pill blue newtag">${this.t("polNewTag")}</span>` : "",
      unit: kind === item.object_type ? "" : kind, figure: "", ...(out ? { pill: out, tone: "mute" } : item.resurfaced ? { pill: this.t("dueLabel"), tone: "warn" } : {}),
      box: this.polSelBox(item), menu: () => this.polRowMenu(item, this.polMainAction(item) ? ["mdi:wrench-outline", this.polMainAction(item), `data-pol-point="${this.esc(item.key)}"`] : null),
      detail: () => ({ actionHtml: `<div class="fxq"><h3>${this.t("ratingWhat")}</h3>${this.polDetail(item)}</div>${this.polOut(item)}`, facts: [[this.t("polColRule"), this.esc(rule)], [this.t("pwId"), `<span class="mono">${this.esc(id)}</span>`], [this.t("polColNote"), this.esc(note)]] }),
    };
  }

  // Leaving a violation out, or taking that back; what a label or an exception rule leaves out is changed there.
  polOut(item) {
    if (item.ignored) return `<p class="factnote">${this.esc(item.by === "user" ? this.polDecision(item) : this.t("polSelHidden"))}</p>${item.by === "user" ? `<div class="wlaside"><button type="button" class="btn" data-policy-ignore="${this.esc(item.key)}" data-policy-value="0">${this.t("polShow")}</button></div>` : ""}`;
    if (this.polEx && !this.polEx.bulk && this.polEx.keys[0] === item.key) return this.polExemptForm();
    return `<div class="wlaside"><button type="button" class="btn" data-polex-open="${this.esc(item.key)}">${this.t("polExempt")}</button><small>${this.t("pwExemptHint")}</small></div>`;
  }

  polRuleCard(rules, news) {
    const list = rules.filter(rule => rule.count).sort((a, b) => b.count - a.count);
    if (!list.length) return "";
    this._wlId = POL_WL; // the bars show the filter of this list, which is drawn after them
    return this.wlCard(this.t("pwByRule"), news || this.t("pwByRuleSub"), list.map(rule => this.wlBy(this.t(`polRule_${rule.id}`), this.formatNumber(rule.count), (100 * rule.count) / list[0].count, "warn", `rule|${rule.id}`)).join(""));
  }

  bindPoliciesNew(root) { root.querySelectorAll("[data-pol-point]").forEach(el => el.onclick = () => this.wlShow(el.dataset.polPoint)); }
}

Object.assign(TEXT.de, {
  pwTabRules: "Regeln und Ziele", pwHint: "Objekte, die eine deiner Regeln nicht einhalten", pwSub: "{what} bei {n} eingeschalteten Regeln", pwSub1: "{what} bei einer eingeschalteten Regel", pwSince: "Zuerst gesehen", pwId: "Kennung",
  pwExemptHint: "Gilt nur für diese eine Regel. Auf Wunsch mit Frist.", pwByRule: "Nach Regel", pwByRuleSub: "Antippen filtert die Liste",
});
Object.assign(TEXT.en, {
  pwTabRules: "Rules and goals", pwHint: "Objects that break one of your rules", pwSub: "{what} with {n} rules switched on", pwSub1: "{what} with one rule switched on", pwSince: "First seen", pwId: "ID",
  pwExemptHint: "Counts for this one rule only, for a limited time if you like.", pwByRule: "By rule", pwByRuleSub: "Tap to filter the list",
});
