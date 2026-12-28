// RemindersNewMixin: the reminders in the shared frame (33-worklist.js): what is due first, then what comes in the next months.
// The form, the former page and every action (data-rem-…) are in 53-battery-care.js.
const REM_MONTHS = 6, REM_HISTORY_FIRST = 5;

class RemindersNewMixin {
  remindersViewNew() {
    const all = this.data.reminders || [], sel = (this.remSel ||= new Set());
    for (const id of [...sel]) if (!all.some(r => r.id === id)) sel.delete(id);
    const add = `<button type="button" class="btn primary" data-rem-new>${this.t("remNew")}</button>`, page = { id: "reminders", tab: "list", tabs: [], headExtra: add };
    if (!all.length) return this.worklist({ ...page, items: [], state: `<div class="emptymsg"><ha-icon icon="mdi:calendar-clock-outline"></ha-icon>${this.t("remEmpty")}</div>` });
    const points = [...all].sort((a, b) => a.days_left - b.days_left || a.name.localeCompare(b.name, this.lang)).map(r => this.remPoint(r));
    const items = this.selOnlyOn("reminders", sel.size) ? points.filter(item => sel.has(item.id)) : points, due = all.filter(r => r.state === "due").length, next = points.find(item => item.level !== "now");
    const failed = this.remError ? this.notice("err", this.remError) : "";
    return this.worklist({
      ...page, items, title: this.t("rmHead"), hint: this.t("rmHint"), goodName: this.t("rmLater"),
      sub: due ? this.tCount("rmSubDue", due) : next ? this.t("rmSubNext", { name: next.name, when: next.value }) : "",
      levels: { now: this.t("rmNow"), soon: this.t("rmSoon"), good: this.t("rmGood") },
      sorts: [{ key: "every", label: "remColEvery", dir: "asc", get: item => item.every }, { key: "last", label: "remColLast", dir: "desc", get: item => item.last }],
      exporter: { name: "reminders", header: [this.t("remColName"), this.t("remColEvery"), this.t("remColLast"), this.t("remColDue"), this.t("remFNote")], rows: list => list.map(item => [item.name, item.every, item.last, item.due, item.note]) },
      picking: sel.size > 0, bulk: shown => this.remSelBar(shown), note: failed, alert: failed, side: this.remMonthsCard(all),
    });
  }

  remSelBar(shown) {
    const n = this.remSel.size;
    return `<div class="toolbar${n ? "" : " nosel"}">${this.selTools("reminders", n, "data-rem-clear", this.wlPickAll(shown, item => this.remSel.has(item.id), item => this.remSel.add(item.id)))}<span class="toolgap"></span><button type="button" class="btn" data-rem-done-picked ${n ? "" : "disabled"}><ha-icon icon="mdi:check"></ha-icon>${this.t("remDoneN", { n: this.formatNumber(n) })}</button></div>`;
  }

  remPoint(r) {
    const id = this.esc(r.id), history = r.history || [], left = r.days_left, every = this.tCount("remEveryN", r.interval_days);
    return {
      id: r.id, level: { due: "now", soon: "soon" }[r.state] || "good", icon: "mdi:calendar-clock-outline", name: r.name, every: r.interval_days, last: r.last_done || "", due: r.due, note: r.note || "",
      value: this.remWhen(left), unit: this.remDay(r.due), figure: `${this.remWhen(left)} · ${this.remDay(r.due)}`, line: this.esc([every, r.note].filter(Boolean).join(" · ")), search: `${r.name} ${r.note || ""}`,
      box: `<input type="checkbox" class="selbox" data-rem-sel="${id}" ${this.remSel?.has(r.id) ? "checked" : ""} aria-label="${this.esc(r.name)}">`,
      menu: () => this.rowMenuHtml([["mdi:check", "remDone", `data-rem-done="${id}"`], ["mdi:pencil-outline", "remEdit", `data-rem-edit="${id}"`], null, ["mdi:delete-outline", "remDelete", `data-rem-del="${id}"`]]),
      detail: () => {
        const gaps = history.slice(0, -1).map((day, i) => Math.round((Date.parse(day) - Date.parse(history[i + 1])) / 864e5)), mean = gaps.length > 1 ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0;
        const line = (day, i) => this.wlLine(this.remDay(day), i < gaps.length ? this.tCount("rmGap", gaps[i]) : "", this.deleteButton(`data-rem-hdel="${id}|${this.esc(day)}"`, this.t("remDelete"), { small: true }));
        const rest = history.length > REM_HISTORY_FIRST ? `<details class="howto"><summary>${this.t("showAll")}</summary>${history.slice(REM_HISTORY_FIRST).map((day, i) => line(day, i + REM_HISTORY_FIRST)).join("")}</details>` : "";
        return {
          what: this.t(left < 0 ? "rmWas" : left ? "rmIs" : "rmIsToday", { date: this.esc(this.remDay(r.due)) }),
          action: `<button type="button" class="btn primary" data-rem-done="${id}">${this.t("remDone")}</button><p>${this.t("rmNext", { date: this.esc(this.remDay(this.remAddDays(this.remToday(), r.interval_days))) })}</p>`,
          facts: [[this.t("rmRemark"), this.esc(r.note || "")], [this.t("remColEvery"), this.esc(every)], [this.t("rmMean"), mean ? this.esc(this.tCount("remEveryN", mean)) : ""]],
          extra: `<div class="fxq"><h3>${this.t("remColLast")}</h3>${history.slice(0, REM_HISTORY_FIRST).map(line).join("") || `<p>${this.t("remNoHistory")}</p>`}${rest}</div>`,
        };
      },
    };
  }

  // The dates of the next months; what is overdue stands with this month, what comes later is only counted.
  remMonthsCard(all) {
    const today = this.remToday(), [year, month] = today.split("-").map(Number), at = r => Math.max(0, (Number(r.due.slice(0, 4)) - year) * 12 + Number(r.due.slice(5, 7)) - month);
    const name = (i, style) => new Intl.DateTimeFormat(this.lang, { month: style, timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1 + i, 1)));
    const counts = Array.from({ length: REM_MONTHS }, (_, i) => all.filter(r => at(r) === i).length), top = Math.max(1, ...counts), later = all.filter(r => at(r) >= REM_MONTHS).length, late = all.some(r => r.days_left <= 0);
    const bars = counts.map((n, i) => `<span>${n ? `<em>${this.formatNumber(n)}</em><i class="${!i && late ? "red" : ""}" style="height:${Math.round((75 * n) / top)}%"></i>` : ""}</span>`).join("");
    return this.wlCard(this.t("rmComing"), this.t("rmCardSub"), `<div class="ovcbody"><div class="wlgrow" role="img" aria-label="${this.esc(counts.map((n, i) => `${name(i, "long")}: ${n}`).join(", "))}">${bars}</div><div class="wlgrowx" aria-hidden="true">${counts.map((_, i) => `<span>${this.esc(name(i, "short"))}</span>`).join("")}</div></div>${later ? `<p class="factnote">${this.esc(this.tCount("rmAfter", later))}</p>` : ""}`);
  }

  // Done: the next one that waits opens; with none left the list comes back.
  remAfterDone(id) {
    if (!this.wlOn() || this.wlOpen !== id) return;
    const nav = this._wlNav || [], from = nav.findIndex(item => item.id === id), waits = item => item.id !== id && item.level !== "good";
    this.wlOpen = [...nav.slice(from + 1), ...nav.slice(0, Math.max(0, from))].find(waits)?.id || "";
  }
}

Object.assign(TEXT.de, {
  rmHead: "Was du regelmäßig erledigst", rmHint: "Housekeeper erinnert nur, es ändert nichts in Home Assistant", rmLater: "Später", rmNow: "Der Termin ist erreicht", rmSoon: "Steht bald an", rmGood: "Hat noch Zeit",
  rmSubDue: "{n} Termine sind erreicht", rmSubDue1: "1 Termin ist erreicht", rmSubNext: "Als Nächstes: {name}, {when}", rmWas: "War am {date} fällig.", rmIs: "Ist am {date} fällig.", rmIsToday: "Ist heute fällig.", rmNext: "Der nächste Termin ist dann der {date}.",
  rmRemark: "Notiz", rmMean: "Tatsächlich im Schnitt", rmGap: "{n} Tage nach dem Mal davor", rmGap1: "1 Tag nach dem Mal davor", rmComing: "Was kommt", rmCardSub: "Termine der nächsten sechs Monate", rmAfter: "{n} Termine liegen später.", rmAfter1: "1 Termin liegt später.",
  remIn1: "in 1 Tag", remOverdue1: "1 Tag überfällig", remEveryN1: "jeden Tag",
});
Object.assign(TEXT.en, {
  rmHead: "What you do regularly", rmHint: "Housekeeper only reminds you, it changes nothing in Home Assistant", rmLater: "Later", rmNow: "The date is reached", rmSoon: "Coming up soon", rmGood: "Still has time",
  rmSubDue: "{n} dates are reached", rmSubDue1: "1 date is reached", rmSubNext: "Next: {name}, {when}", rmWas: "Was due on {date}.", rmIs: "Is due on {date}.", rmIsToday: "Is due today.", rmNext: "The next date is then {date}.",
  rmRemark: "Note", rmMean: "On average, really", rmGap: "{n} days after the time before", rmGap1: "1 day after the time before", rmComing: "What is coming", rmCardSub: "Dates of the next six months", rmAfter: "{n} dates are later.", rmAfter1: "1 date is later.",
  remIn1: "in 1 day", remOverdue1: "1 day overdue", remEveryN1: "every day",
});
