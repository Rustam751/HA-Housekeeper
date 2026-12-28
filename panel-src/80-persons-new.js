// PersonsNewMixin: persons, accounts and long-lived tokens in the shared frame (33-worklist.js): each person or account stands
// once, with everything that does not fit. Never where somebody is. The former page and what belongs to a person are in 79-persons.js.
const PERS_ORDER = ["tracker", "account_gone", "nomfa_out", "account_off", "old_phone", "silent", "nomfa", "inactive", "token", "views"]; // the first gives the main button
const PERS_NOW = ["tracker", "account_gone", "nomfa_out"], PERS_PHONES = 8;

class PersonsNewMixin {
  personsViewNew() {
    const st = this.sysEnsure("persons"), r = st.data, page = { id: "persons", at: st.at, loading: st.loading, refresh: 'data-sys-refresh="persons"' };
    const names = { people: "persons", tokens: "secTabTokens" };
    if (st.error || !r) return this.worklist({ ...page, tabs: [{ id: "people", label: this.t(names.people) }], tab: "people", items: [], state: st.error ? this.notice("err", st.error) : this.skeleton("persLoading") });
    const lists = { people: this.persPoints(r), ...(r.tokens ? { tokens: this.persTokenPoints(r) } : {}) };
    const tabs = Object.entries(lists).map(([id, items]) => { const due = items.filter(item => item.level !== "good"); return { id, label: this.t(names[id]), count: due.length, tone: due.some(item => item.level === "now") ? "red" : due.length ? "warn" : "" }; });
    const tab = this.viewTabOf("persons", tabs, "people"), items = lists[tab], tokens = tab === "tokens", days = this.formatNumber((tokens ? r.token_days : r.quiet_days) ?? 90), n = v => this.formatNumber(v.length);
    this._wlId = `wl_persons_${tab}`;
    return this.worklist({
      ...page, tabs, tab, items, sub: this.t(r.accounts ? "persSub" : "persSubBare", { persons: n(r.persons), accounts: n(r.accounts || []), phones: n(r.phones) }),
      title: this.t(tokens ? "persAskTokens" : "persAsk"), hint: this.t(tokens ? "persAskTokensHint" : "persAskHint"), empty: this.t(tokens ? "secNoTokens" : "persNone"),
      levels: tokens ? { now: this.t("persTkNow"), soon: this.t("persTkSoon", { days }), good: this.t("persTkGood", { days }) } : { now: this.t("persLvNow"), soon: this.t("persLvSoon"), good: this.t("persLvGood") },
      top: r.accounts ? "" : this.notice("warn", this.t("persUnread")), foot: this.howCounted(tokens ? "secTokFootnote" : "persFootnote", { days }),
      ...(tokens ? this.persTokenOptions() : this.persOptions(items, r)),
    });
  }

  // Everything that does not fit about a person or an account, the most important first.
  persWhy(p) { return this.personStates(p).map(s => (s === "nomfa" && !p.user.local_only ? "nomfa_out" : s)).sort((a, b) => PERS_ORDER.indexOf(a) - PERS_ORDER.indexOf(b)); }
  persWhyName(s) { return this.t(s === "token" ? "secFindT_tokens" : ["nomfa", "nomfa_out", "inactive"].includes(s) ? `secFindT_${s}` : `persFindT_${s}`); }

  // The one button of the open point, and what it does.
  persAction(p, why) {
    const button = (label, attr, hint) => `<div class="fxdo"><button type="button" class="btn primary" ${attr}>${this.t(label)}</button><p>${this.t(hint)}</p></div>`;
    const person = hint => button("fixWay_open_person", 'data-ha-path="/config/person"', hint);
    if (why === "tracker") {
      const key = p.trackers.map(x => x.finding).find(k => k && this.findingByKey(k));
      if (!key) return person("persDoTracker");
      const hand = this.byHandGone(this.findingByKey(key));
      return button(hand ? "fixWay_person_yaml" : "fixWay_replace_tracker", `data-fix-open="${this.esc(key)}"`, hand ? "persDoYaml" : "persDoTracker");
    }
    if (why === "account_gone") return person(p.yaml ? "persDoGoneYaml" : "persDoGone");
    if (why === "account_off") return button("plvMenu", `data-person-leaves="${this.esc(p.id)}"`, "persDoLeaves");
    if (why === "old_phone" && this.phoneSwapFits(p)) return button("nphMenu", `data-phone-swap="${this.esc(p.id)}"`, "persDoSwap");
    if (why === "old_phone" || why === "silent") return person(why === "silent" ? "persDoSilent" : "persDoPhone");
    if (why === "token") return button("persShowTokens", 'data-view-tab="persons|tokens"', "persDoTokens");
    return button("secOpenUsers", 'data-ha-path="/config/users"', why === "inactive" ? "persDoInactive" : "persDoMfa");
  }

  persPoints(r) {
    const people = this.personRows(r).map(p => {
      const why = this.persWhy(p), first = why[0], roles = p.user ? this.accountRoles(p.user) : [], key = `entity:${p.id}`;
      const kind = roles.join(", ") || this.persNoUser(p);
      return {
        id: p.id, level: !first ? "good" : PERS_NOW.includes(first) ? "now" : "soon", order: (first ? PERS_ORDER.indexOf(first) : PERS_ORDER.length) * 2 + (p.person ? 0 : 1), icon: p.person ? "mdi:account-outline" : "mdi:account-key-outline",
        name: p.name, p, why, roles, role: p.user ? (p.user.admin ? "admin" : "user") : "none", object: p.person && this.findObject(key) ? key : "",
        line: this.esc(why.length ? why.map(w => this.persWhyName(w)).join(" · ") : this.t(p.person ? "persFits" : !p.user.logins && p.user.token_count ? "persOnlyTokens" : "persOnlyAccount")), value: "", unit: roles[0] || kind,
        search: [p.name, p.id, p.user?.name, ...roles, ...p.phones.map(x => x.name), ...p.trackers.map(x => x.entity_id)].join(" "), menu: () => this.rowMenuHtml(this.personMenu(p)),
        detail: () => ({
          figure: kind, what: why.length ? why.map(w => this.t(`persWhat_${w}`)) : this.t("persWhatFine"), means: [first ? this.t(`persMeans_${first}`) : "", p.yaml && why.includes("account_gone") ? this.t("persMeansGoneYaml") : ""], actionHtml: first ? this.persAction(p, first) : "",
          facts: p.person ? [[this.t("persOrigin"), this.t(p.yaml ? "persFromYaml" : "persFromUi")]] : [],
          extra: `<div class="fxq"><h3>${this.t("persBelongs")}</h3><div class="incdetail perchain">${this.personChain(p)}</div></div>`,
        }),
      };
    });
    const views = (r.hidden_views || []).map(v => {
      const key = `dashboard:${v.dashboard}`, known = this.findObject(key), attr = known ? `data-object="${this.esc(key)}"` : 'data-ha-path="/config/lovelace/dashboards"', label = known ? "polOpenObject" : "openInHA";
      return {
        id: `view:${v.dashboard}|${v.view}`, level: "soon", order: PERS_ORDER.indexOf("views") * 2, icon: "mdi:view-dashboard-outline", name: v.view, why: ["views"], role: "", line: this.esc(this.persWhyName("views")), value: "", unit: known?.name || v.dashboard, search: `${v.view} ${v.dashboard} ${known?.name || ""}`,
        menu: () => this.rowMenuHtml([["mdi:open-in-new", label, attr]]),
        detail: () => ({ figure: known?.name || v.dashboard, what: this.t("persWhat_views"), means: this.t("persMeans_views"), actionHtml: `<div class="fxdo"><button type="button" class="btn primary" ${attr}>${this.t(label)}</button><p>${this.t("persDoViews")}</p></div>` }),
      };
    });
    return this.accSorted([...people, ...views]);
  }

  persOptions(items, r) {
    const admins = (r.accounts || []).filter(u => u.active && u.admin), bare = admins.filter(u => !u.mfa), safe = admins.length - bare.length, users = new Map((r.accounts || []).map(u => [u.id, u.name]));
    const mfa = admins.length ? this.wlCard(this.t("persCardMfa"), this.t("persCardMfaSub"), `<div class="ovcbody">${this.ovFigure(this.t("secState", { n: this.formatNumber(safe), total: this.formatNumber(admins.length) }), this.t("persMfaSafe"))}${this.wlBar((100 * safe) / admins.length, bare.length ? "red" : "ok")}</div>${bare.length ? `<p class="factnote">${this.esc(this.t("persMfaWithout", { names: bare.map(u => u.name).join(", ") }))}</p>` : ""}`) : "";
    // The longest silent first, then those that are not watched or switched off.
    const rank = { quiet: 0, unknown: 1, off: 2, ok: 3 }, sorted = [...r.phones].sort((a, b) => rank[a.state] - rank[b.state] || (b.days || 0) - (a.days || 0) || a.name.localeCompare(b.name));
    const phones = sorted.length ? this.wlCard(this.t("persCardPhones"), this.t("persCardPhonesSub"), `<div class="perchain">${sorted.slice(0, PERS_PHONES).map(x => `<div class="row static"><span class="row-text"><strong>${this.esc(x.name)}</strong><small>${this.esc(users.get(x.account_id) || "")}</small></span>${this.persPhonePill(x)}</div>`).join("")}</div>` + (sorted.length > PERS_PHONES ? `<p class="factnote">${this.t("fxMoreN", { n: this.formatNumber(sorted.length - PERS_PHONES) })}</p>` : "")) : "";
    const has = [...new Set(items.flatMap(item => item.why))].sort((a, b) => PERS_ORDER.indexOf(a) - PERS_ORDER.indexOf(b));
    return {
      side: mfa + phones,
      filters: [
        ...(r.accounts ? [{ name: "role", label: "secColRole", all: this.t("persAllRole"), options: [["admin", this.t("secRoleAdmin")], ["user", this.t("secRoleUser")], ["none", this.t("persNoAccount")]] }] : []),
        { name: "state", label: "sortStatus", all: this.t("persAllState"), options: [...has.map(s => [s, this.persWhyName(s)]), ["ok", this.t("persS_ok")]] },
        ...(items.some(item => item.p?.person) && items.some(item => item.p && !item.p.person) ? [{ name: "kind", label: "persColKind", all: this.t("persAllKinds"), options: [["person", this.t("persGroupPersons")], ["account", this.t("persOnlyAccount")]] }] : []),
      ],
      filterFns: { kind: (item, v) => Boolean(item.p) && (item.p.person ? "person" : "account") === v, role: (item, v) => item.role === v, state: (item, v) => (v === "ok" ? !item.why.length : item.why.includes(v)) },
      exporter: {
        name: "persons-accounts", header: [this.t("persColName"), this.t("secColAccount"), this.t("secColRole"), this.t("secColMfa"), this.t("secColLogin"), this.t("persPhone"), this.t("missing_tracker"), this.t("sortStatus")],
        rows: list => list.map(({ p, name, roles, why }) => [name, p?.user?.name || "", (roles || []).join("; "), p?.user ? this.t(p.user.mfa ? "secMfaOn" : "secMfaOff") : "", p?.user?.last_login || "", (p?.phones || []).map(x => x.name).join("; "), (p?.trackers || []).map(x => x.entity_id).join("; "), why.map(w => this.persWhyName(w)).join("; ") || this.t("persS_ok")]),
      },
    };
  }

  // A token has no id of its own: two of the same name, account and time are told apart by their place.
  persTokenPoints(r) {
    const seen = new Map(), me = this._hass?.user?.id, old = this.t("secTokOld", { days: this.formatNumber(r.token_days ?? 90) });
    return this.accSorted(r.tokens.map(x => {
      const base = [x.account_id, x.name, x.created].join("|"), twin = seen.get(base) || 0, days = this.t("secTokDays", { n: this.formatNumber(x.days) }), dead = !x.account_active, mine = Boolean(me) && x.account_id === me;
      const path = `data-ha-path="${mine ? "/profile/security" : "/config/users"}"`, hint = dead ? this.t("secTokDead") : x.old ? old : "";
      seen.set(base, twin + 1);
      return {
        id: twin ? `${base}|${twin}` : base, level: dead ? "now" : x.old ? "soon" : "good", order: -x.days, icon: "mdi:key-chain-variant", name: x.name, x, note: hint, line: this.esc(`${this.t("secColAccount")}: ${x.account}`), value: days, unit: dead ? this.t("secRoleOff") : "", search: `${x.name} ${x.account}`,
        menu: () => this.rowMenuHtml([["mdi:open-in-new", mine ? "persOpenProfile" : "secOpenUsers", path]]),
        detail: () => ({
          figure: "", what: this.t(dead ? "persTkWhatDead" : "persTkWhat", { account: this.esc(x.account) }), means: dead ? this.t("persTkMeansDead") : x.old ? this.t("persTkMeansOld") : "",
          actionHtml: hint ? `<div class="fxdo"><button type="button" class="btn primary" ${path}>${this.t(mine ? "persOpenProfile" : "secOpenUsers")}</button><p>${this.t(mine ? "persTkDoMine" : "persTkDo")}</p></div>` : "",
          facts: [[this.t("secColAccount"), this.esc(x.account)], [this.t("secColAge"), this.esc(days), Boolean(hint)], [this.t("persTkCreated"), x.created ? this.esc(this.formatDay(x.created)) : ""]],
        }),
      };
    }));
  }

  persTokenOptions() {
    return { exporter: { name: "long-lived-tokens", header: [this.t("secColToken"), this.t("secColAccount"), this.t("secColAge"), this.t("secColHint")], rows: list => list.map(({ x, note }) => [x.name, x.account, x.days, note]) } };
  }
}

Object.assign(TEXT.de, {
  persColKind: "Art", persAllKinds: "Personen und Konten", persOrigin: "Angelegt in", persMeansGoneYaml: "Beim nächsten Start lädt Home Assistant diese Person nicht mehr, solange in der YAML-Datei das gelöschte Konto steht.",
  persSub: "Personen: {persons} · Konten: {accounts} · Handys: {phones}", persSubBare: "Personen: {persons} · Handys: {phones}", persAsk: "Bei wem passt etwas nicht?", persAskHint: "Personen mit Konto, Handys und Trackern, nie ein Standort", persAskTokens: "Welche Tokens brauchst du noch?", persAskTokensHint: "Dauerhafte Zugänge ohne Passwort, älteste zuerst",
  persLvNow: "Zugang unsicher, Tracker oder Konto fehlt", persLvSoon: "Altes Handy, Konto oder Token", persLvGood: "Konto, Handy und Tracker passen", persTkNow: "Konto ist abgeschaltet", persTkSoon: "Älter als {days} Tage", persTkGood: "Jünger als {days} Tage",
  persUnread: "Konten und Tokens lassen sich gerade nicht lesen. Ob ein Konto fehlt oder unsicher ist, steht hier deshalb nicht.", persFits: "Nichts Auffälliges", persBelongs: "Was dazugehört",
  persWhatFine: "Hier ist nichts zu tun.", persWhat_tracker: "Ein eingetragener Tracker existiert nicht mehr.", persWhat_account_gone: "Das Konto dieser Person gibt es nicht mehr.", persWhat_nomfa_out: "Dieses Admin-Konto darf sich auch von außen anmelden und hat keinen zweiten Faktor.", persWhat_nomfa: "Dieses Admin-Konto hat keinen zweiten Faktor. Anmelden geht nur im Heimnetz.",
  persWhat_account_off: "Das Konto ist abgeschaltet, die Person wird aber noch verwendet.", persWhat_old_phone: "Ein altes Handy ist noch eingetragen, ein anderes meldet sich.", persWhat_silent: "Kein Handy dieser Person meldet sich noch.", persWhat_inactive: "Dieses Konto hat sich lange nicht angemeldet.", persWhat_token: "Ein Langzeit-Token dieses Kontos ist alt oder wirkungslos.", persWhat_views: "Diesen Teil des Dashboards dürfen nur Konten sehen, die es nicht mehr gibt.",
  persMeans_tracker: "Home Assistant erkennt vielleicht nicht mehr, ob diese Person zu Hause ist.", persMeans_account_gone: "Die Person lässt sich keinem Konto mehr zuordnen.", persMeans_nomfa_out: "Wer das Passwort kennt und deine Adresse erreicht, steuert dein ganzes Haus.", persMeans_nomfa: "Wer das Passwort kennt und in deinem Netz ist, steuert dein ganzes Haus.",
  persMeans_account_off: "Wohnt die Person nicht mehr hier, kannst du alles in einem Durchgang aufräumen.", persMeans_old_phone: "Meldungen gehen vielleicht noch an das alte Handy.", persMeans_silent: "Home Assistant weiß dann vielleicht nicht, ob diese Person zu Hause ist.", persMeans_inactive: "Ein Konto, das niemand nutzt, ist ein unnötiger Zugang.", persMeans_token: "Home Assistant merkt sich nicht, ob das Token noch benutzt wird.", persMeans_views: "Er steht noch im Dashboard, aber niemand sieht ihn.",
  persDoTracker: "Dort wählst du den neuen Tracker.", persDoYaml: "Die Person steht in einer YAML-Datei. Du änderst sie dort von Hand, die Schritte stehen dabei.", persDoGone: "Dort gibst du der Person ein anderes Konto.", persDoGoneYaml: "Die Person steht in einer YAML-Datei. Ändere dort user_id von Hand.", persDoLeaves: "Housekeeper führt dich Schritt für Schritt.", persDoSwap: "Housekeeper stellt vom alten auf das neue Handy um.", persDoPhone: "Dort nimmst du den alten Tracker heraus.",
  persDoSilent: "Prüfe zuerst auf dem Handy, ob die Companion App noch angemeldet ist.", persDoTokens: "Dort siehst du alle Tokens mit ihrem Alter.", persDoInactive: "Dort kannst du das Konto abschalten oder entfernen.", persDoMfa: "Zwei-Faktor schaltet die Person selbst in ihrem Profil ein. Hier kannst du das Konto auf das Heimnetz beschränken.", persDoViews: "Ändere im Dashboard die Sichtbarkeit oder entferne den Teil.",
  persCardMfa: "Zwei-Faktor der Admins", persCardMfaSub: "Wer alles darf, sollte doppelt gesichert sein", persMfaSafe: "Admins haben einen zweiten Faktor", persMfaWithout: "Ohne: {names}", persCardPhones: "Handys", persCardPhonesSub: "Ob sie sich noch melden",
  persTkWhat: "Mit diesem Token meldet sich etwas ohne Passwort als „{account}“ an.", persTkWhatDead: "Das Konto „{account}“ ist abgeschaltet, das Token wirkt deshalb nicht.", persTkMeansDead: "Schaltest du das Konto wieder ein, gilt auch das Token wieder.", persTkMeansOld: "Home Assistant merkt sich nicht, ob es noch benutzt wird. Weißt du nicht mehr, wofür es da ist, lösche es.",
  persTkDo: "Löschen geht nur im Profil des Kontos, unter Sicherheit.", persTkDoMine: "Dort kannst du das Token löschen.", persTkCreated: "Angelegt", persOpenProfile: "Dein Profil öffnen",
});
Object.assign(TEXT.en, {
  persColKind: "Kind", persAllKinds: "Persons and accounts", persOrigin: "Created in", persMeansGoneYaml: "At the next start Home Assistant no longer loads this person as long as the YAML file names the deleted account.",
  persSub: "Persons: {persons} · accounts: {accounts} · phones: {phones}", persSubBare: "Persons: {persons} · phones: {phones}", persAsk: "Where does something not fit?", persAskHint: "Persons with account, phones and trackers, never a location", persAskTokens: "Which tokens do you still need?", persAskTokensHint: "Permanent access without a password, oldest first",
  persLvNow: "Access unsafe, tracker or account missing", persLvSoon: "Old phone, account or token", persLvGood: "Account, phone and tracker fit", persTkNow: "Account is switched off", persTkSoon: "Older than {days} days", persTkGood: "Younger than {days} days",
  persUnread: "Accounts and tokens cannot be read right now. So this page does not say whether an account is missing or unsafe.", persFits: "Nothing unusual", persBelongs: "What belongs to it",
  persWhatFine: "There is nothing to do here.", persWhat_tracker: "A tracker listed here no longer exists.", persWhat_account_gone: "The account of this person no longer exists.", persWhat_nomfa_out: "This admin account may also sign in from outside and has no second factor.", persWhat_nomfa: "This admin account has no second factor. It can only sign in at home.",
  persWhat_account_off: "The account is switched off, but the person is still used.", persWhat_old_phone: "An old phone is still listed while another one reports.", persWhat_silent: "No phone of this person reports any more.", persWhat_inactive: "This account has not signed in for a long time.", persWhat_token: "A long-lived token of this account is old or has no effect.", persWhat_views: "Only accounts that no longer exist may see this part of the dashboard.",
  persMeans_tracker: "Home Assistant may no longer notice whether this person is at home.", persMeans_account_gone: "The person can no longer be matched to an account.", persMeans_nomfa_out: "Whoever knows the password and can reach your address controls your whole home.", persMeans_nomfa: "Whoever knows the password and is in your network controls your whole home.",
  persMeans_account_off: "If the person no longer lives here, you can clear up everything in one go.", persMeans_old_phone: "Notifications may still go to the old phone.", persMeans_silent: "Home Assistant may then not know whether this person is at home.", persMeans_inactive: "An account nobody uses is an unnecessary way in.", persMeans_token: "Home Assistant does not record whether the token is still used.", persMeans_views: "It is still in the dashboard, but nobody sees it.",
  persDoTracker: "There you pick the new tracker.", persDoYaml: "The person is in a YAML file. You change it there by hand; the steps are shown.", persDoGone: "There you give the person another account.", persDoGoneYaml: "The person is in a YAML file. Change user_id there by hand.", persDoLeaves: "Housekeeper guides you step by step.", persDoSwap: "Housekeeper moves everything from the old phone to the new one.", persDoPhone: "There you take out the old tracker.",
  persDoSilent: "First check on the phone whether the companion app is still signed in.", persDoTokens: "There you see all tokens with their age.", persDoInactive: "There you can switch the account off or remove it.", persDoMfa: "The person switches two-factor on in their own profile. Here you can limit the account to the home network.", persDoViews: "Change the visibility in the dashboard or remove the part.",
  persCardMfa: "Two-factor of the admins", persCardMfaSub: "Whoever may do everything should be secured twice", persMfaSafe: "admins have a second factor", persMfaWithout: "Without: {names}", persCardPhones: "Phones", persCardPhonesSub: "Whether they still report",
  persTkWhat: "With this token, something signs in as “{account}” without a password.", persTkWhatDead: "The account “{account}” is switched off, so the token has no effect.", persTkMeansDead: "If you switch the account on again, the token works again too.", persTkMeansOld: "Home Assistant does not record whether it is still used. If you no longer know what it is for, delete it.",
  persTkDo: "It can only be deleted in the profile of the account, under Security.", persTkDoMine: "There you can delete the token.", persTkCreated: "Created", persOpenProfile: "Open your profile",
});
