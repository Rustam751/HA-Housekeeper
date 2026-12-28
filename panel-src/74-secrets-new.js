// SecretsNewMixin: the credentials in the shared frame (33-worklist.js): each integration stands once, with its most urgent reason.
// Only the kind of a field, its name and whether it is set; never a value. The former page is in 73-system.js.
const SEC_REASONS = ["reauth", "disabled", "new", "gap"]; // the first that holds gives the row, its level and the main button

class SecretsNewMixin {
  secretsViewNew() {
    const st = this.sysEnsure("secrets"), r = st.data, page = { id: "secrets", tab: "list", tabs: [], at: st.at, loading: st.loading, refresh: 'data-sys-refresh="secrets"' };
    if (st.error || !r) return this.worklist({ ...page, items: [], state: st.error ? this.notice("err", st.error) : this.skeleton("secLoading") });
    const items = this.secPoints(r);
    this._wlId = "wl_secrets_list"; // the bars show the filter of this list, which is drawn after them
    return this.worklist({
      ...page, items, sub: this.tCount("secSub", items.length), title: this.t("secAsk"), hint: this.t("secAskHint"), empty: this.t("secNone"),
      levels: { now: this.t("secLvNow"), soon: this.t("secLvSoon"), good: this.t("secLvGood") }, ...this.secOptions(items),
      below: `<p class="factnote">${this.t("persMoved")} <button type="button" class="link" data-jump="persons">${this.t("persons")}</button></p>`, foot: this.howCounted("secFootnote"),
    });
  }

  // How far a leak would go besides the device itself; empty when Housekeeper could not look.
  secReach(e) { return e.reach ? [e.reach.cloud ? "cloud" : "", e.reach.system ? "system" : ""].filter(Boolean).concat(e.reach.cloud || e.reach.system ? [] : "only") : ["unknown"]; }
  secReachName(v) { return this.t({ cloud: "secReachCloud", system: "secReachSystem", only: "secReachOnly", unknown: "secReachUnknown" }[v]); }

  secPoints(r) {
    const points = (r.entries || []).map(e => {
      const fields = e.fields || [], set = fields.filter(f => f.set).length, empty = fields.length - set, kinds = [...new Set(fields.map(f => f.kind))], reach = this.secReach(e);
      // A switched-off integration matters only while it still holds a value.
      const holds = { reauth: e.reauth, disabled: e.disabled && set, new: e.secret_new, gap: empty && !e.gap_known && !(e.disabled && !set) };
      const why = SEC_REASONS.filter(k => holds[k]), first = why[0], count = fields.length ? this.t("secState", { n: this.formatNumber(set), total: this.formatNumber(fields.length) }) : "";
      const idle = e.disabled && !set; // switched off, and nothing stored
      const names = kinds.map(k => this.t(`secKind_${k}`)), path = `data-ha-path="${this.esc(`/config/integrations/integration/${encodeURIComponent(e.domain)}`)}"`, key = `config_entry:${e.entry_id}`;
      const known = empty ? [e.gap_known ? "mdi:undo-variant" : "mdi:check-circle-outline", e.gap_known ? "secUnknown" : "secKnown", `data-sec-known="${this.esc(e.entry_id)}|${e.gap_known ? 0 : 1}"`] : null;
      return {
        id: e.entry_id, level: first === "reauth" ? "now" : first ? "soon" : "good", order: first ? SEC_REASONS.indexOf(first) : SEC_REASONS.length, icon: first === "reauth" ? "mdi:account-key-outline" : "mdi:key-outline",
        name: e.title || e.domain, e, why, kinds, reach, set, empty, object: this.findObject(key) ? key : "", line: this.esc(first ? this.t(`secWhy_${first}`) : [idle ? this.t("secOffEmpty") : "", ...names].filter(Boolean).join(", ")),
        value: count, unit: count ? this.t(empty && e.gap_known ? "expoMeant" : "secFieldSet") : "", search: [e.domain, e.title, ...fields.map(f => f.key), ...names].join(" "),
        menu: () => this.rowMenuHtml([["mdi:open-in-new", "openInHA", path], known].filter(Boolean)),
        detail: () => ({
          figure: count ? `${count} ${this.t("secFieldSet")}` : "",
          what: why.length ? why.map(k => this.t(`secWhat_${k}`)) : this.t(idle ? "secWhatOffEmpty" : empty && e.gap_known ? "secWhatMeant" : "secWhatFine"),
          means: first ? this.t({ reauth: "secMeansReauth", disabled: "secMeansOff", new: "secFindA_new", gap: "secFindA_gap" }[first]) : "",
          actionHtml: first === "gap" ? `<div class="fxdo"><button type="button" class="btn primary" data-sec-known="${this.esc(e.entry_id)}|1">${this.t("accKnown")}</button><p>${this.t("secKnownHint")}</p></div>`
            : first ? this.accOpenButton(path, { reauth: "secDoReauth", disabled: "accOffHint", new: "secDoNew" }[first]) : "",
          facts: [...fields.map(f => [`${this.t(`secKind_${f.kind}`)} · ${f.key}`, this.t(f.set ? "secFieldSet" : "secFieldEmpty")]), [this.t("secReachTo"), this.esc(reach.map(v => this.secReachName(v)).join(", "))],
            [this.t("accSince"), e.secret_new ? this.esc(this.formatDay(e.secret_new)) : ""], [this.t("secStGapKnown"), empty && e.gap_known ? this.esc(this.formatDay(e.gap_known.at)) : ""], ["Domain", this.esc(e.domain)]],
        }),
      };
    });
    return points.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  }

  secOptions(items) {
    const count = new Map(), all = Math.max(1, items.length), n = v => this.formatNumber(v), reaches = ["cloud", "system", "only", "unknown"].map(v => [v, items.filter(item => item.reach.includes(v)).length]).filter(x => x[1]);
    for (const item of items) for (const kind of item.kinds) count.set(kind, (count.get(kind) || 0) + 1);
    const kinds = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), most = kinds[0]?.[1] || 1;
    const states = { reauth: "secReauth", disabled: "secStateDisabled", new: "secStNew", gap: "secStateGap", known: "secStGapKnown" };
    return {
      side: `${kinds.length ? this.wlCard(this.t("secCardKind"), this.t("secCardKindSub"), kinds.map(([kind, c]) => this.wlBy(this.t(`secKind_${kind}`), n(c), (100 * c) / most, "", `kind|${kind}`)).join("")) : ""}${items.length ? this.wlCard(this.t("secCardReach"), this.t("secCardReachSub"), reaches.map(([v, c]) => this.wlBy(this.secReachName(v), n(c), (100 * c) / all, "", `reach|${v}`)).join("")) : ""}`,
      filters: [
        { name: "kind", label: "secColKind", all: this.t("secAllKinds"), options: kinds.map(([kind]) => [kind, this.t(`secKind_${kind}`)]) },
        { name: "reach", label: "secColReach", all: this.t("secAllReach"), options: reaches.map(([v]) => [v, this.secReachName(v)]) },
        { name: "state", label: "accColState", all: this.t("secAllStates"), options: Object.entries(states).map(([v, key]) => [v, this.t(key)]) },
      ],
      filterFns: { kind: (item, v) => item.kinds.includes(v), reach: (item, v) => item.reach.includes(v), state: (item, v) => (v === "disabled" ? Boolean(item.e.disabled) : v === "known" ? Boolean(item.empty && item.e.gap_known) : item.why.includes(v)) },
      exporter: {
        name: "credential-fields", header: [this.t("accColIntegration"), "Domain", this.t("secColKind"), this.t("secColFields"), this.t("secColSetCount"), this.t("secColEmptyCount"), this.t("secStGapKnown"), this.t("secColReach")],
        rows: list => list.map(({ e, kinds: k, set, empty, reach }) => [e.title, e.domain, k.map(x => this.t(`secKind_${x}`)).join("; "), e.fields.map(f => f.key).join(", "), set, empty, e.gap_known && empty ? this.t("secStGapKnown") : "", reach.filter(v => v !== "only" && v !== "unknown").map(v => this.secReachName(v)).join("; ")]),
      },
    };
  }
}

Object.assign(TEXT.de, {
  secOffEmpty: "Abgeschaltet", secWhatOffEmpty: "Die Integration ist abgeschaltet, und es ist nichts hinterlegt.",
  secSub: "{n} Integrationen mit Zugangsdaten. Werte zeigt Housekeeper nie", secSub1: "1 Integration mit Zugangsdaten. Werte zeigt Housekeeper nie", secAsk: "Welcher Zugang braucht dich?", secAskHint: "Nur Art und Zustand, nie der Wert",
  secLvNow: "Integration verlangt eine neue Anmeldung", secLvSoon: "Abgeschaltet, neu oder leer", secLvGood: "Nichts zu tun", secFieldSet: "hinterlegt", secFieldEmpty: "leer",
  secWhy_reauth: "Neu anmelden", secWhy_disabled: "Abgeschaltet, Zugang noch gespeichert", secWhy_new: "Neu gespeichert", secWhy_gap: "Feld ohne Wert",
  secWhat_reauth: "Der Dienst nimmt die gespeicherte Anmeldung nicht mehr an.", secWhat_disabled: "Die Integration ist abgeschaltet, ihre Zugangsdaten liegen noch in Home Assistant.", secWhat_new: "Hier wurden in den letzten 14 Tagen neue Zugangsdaten gespeichert.", secWhat_gap: "Mindestens ein Feld für Zugangsdaten ist leer.",
  secWhatFine: "Hier ist nichts zu tun.", secWhatMeant: "Leere Felder sind hier gewollt.", secMeansReauth: "Bis du dich neu anmeldest, funktioniert die Integration wahrscheinlich nicht.", secMeansOff: "Die Zugangsdaten verschwinden erst, wenn du die Integration entfernst.",
  secDoReauth: "Dort meldest du dich neu an.", secDoNew: "Dort siehst du die Integration.", secKnownHint: "Dann meldet sich der Punkt erst wieder, wenn ein weiteres Feld leer ist.",
  secReachTo: "Reicht bis", secReachOnly: "nur dieses Gerät", secReachUnknown: "nicht bekannt", secAllReach: "Reichweite: alle",
  secCardKind: "Welche Art", secCardKindSub: "Integrationen je Art. Antippen filtert.", secCardReach: "Wohin ein Zugang reicht", secCardReachSub: "Was betroffen wäre, wenn jemand ihn kennt. Antippen filtert.",
});
Object.assign(TEXT.en, {
  secOffEmpty: "Switched off", secWhatOffEmpty: "The integration is switched off, and nothing is stored.",
  secSub: "{n} integrations with credentials. Housekeeper never shows values", secSub1: "1 integration with credentials. Housekeeper never shows values", secAsk: "Which login needs you?", secAskHint: "Only kind and state, never the value",
  secLvNow: "Integration asks for a new login", secLvSoon: "Switched off, new or empty", secLvGood: "Nothing to do", secFieldSet: "set", secFieldEmpty: "empty",
  secWhy_reauth: "Log in again", secWhy_disabled: "Switched off, credentials still stored", secWhy_new: "Newly stored", secWhy_gap: "Field without a value",
  secWhat_reauth: "The service no longer accepts the stored login.", secWhat_disabled: "The integration is switched off, its credentials are still in Home Assistant.", secWhat_new: "New credentials were stored here in the last 14 days.", secWhat_gap: "At least one field for credentials is empty.",
  secWhatFine: "There is nothing to do here.", secWhatMeant: "Empty fields are meant to be so here.", secMeansReauth: "Until you log in again, the integration probably does not work.", secMeansOff: "The credentials only go away when you remove the integration.",
  secDoReauth: "There you log in again.", secDoNew: "There you see the integration.", secKnownHint: "Then this only shows up again when another field is empty.",
  secReachTo: "Reaches", secReachOnly: "only this device", secReachUnknown: "not known", secAllReach: "Reach: all",
  secCardKind: "Which kind", secCardKindSub: "Integrations per kind. Tap to filter.", secCardReach: "How far a login reaches", secCardReachSub: "What would be affected if someone knew it. Tap to filter.",
});
