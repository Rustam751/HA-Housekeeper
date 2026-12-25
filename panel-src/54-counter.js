// CounterMixin: what the plan of a sensor repair shows. The page that finds the errors is 56-sensor-errors.js.
class CounterMixin {
  // The reading before and after the repair around one glitch: original dashed, repaired solid.
  counterChart(series, unit = "") {
    if (!series || series.length < 3 || series.every(p => p[1] === p[2])) return ""; // nothing differs, so nothing to draw
    const w = 360, h = 90, pad = 4;
    const xs = series.map(p => p[0]), ys = series.flatMap(p => [p[1], p[2]]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sx = x => pad + ((x - x0) / Math.max(1, x1 - x0)) * (w - 2 * pad);
    const sy = y => h - pad - ((y - y0) / Math.max(1e-9, y1 - y0)) * (h - 2 * pad);
    const line = i => series.map(p => `${sx(p[0]).toFixed(1)},${sy(p[i]).toFixed(1)}`).join(" ");
    const v = y => `${this.formatNumber(Math.round(y * 100) / 100)}${unit ? ` ${unit}` : ""}`;
    const svg = `<svg class="rangechart rc-small" role="img" aria-label="${this.esc(this.t("counterChartLabel"))}" viewBox="0 0 ${w} ${h}" width="100%">${[1, 2, 3].map(k => `<line class="grid" x1="${pad}" x2="${w - pad}" y1="${(k * h) / 4}" y2="${(k * h) / 4}"/>`).join("")}<polyline fill="none" stroke="var(--hk-red)" stroke-width="1.5" stroke-dasharray="4 3" points="${line(1)}"/><polyline fill="none" stroke="var(--hk-green)" stroke-width="2" points="${line(2)}"/></svg>`;
    const legend = `<small class="u-dim u-block"><span class="lg-red">- - -</span> ${this.t("counterOriginal")} · <span class="lg-green">───</span> ${this.t("counterRepaired")}</small>`;
    // The axes are text around the drawing: highest and lowest value on the left, first and last time below.
    return `<div class="chartaxes"><span class="chartY"><span>${this.esc(v(y1))}</span><span>${this.esc(v(y0))}</span></span>${svg}<span class="chartX"><span>${this.esc(this.formatDate(x0 * 1000))}</span><span>${this.esc(this.formatDate(x1 * 1000))}</span></span></div>${legend}`;
  }

  counterRange(f) {
    return `${this.formatDate(f.bad_first * 1000)} – ${this.formatDate(f.bad_last * 1000)}`;
  }

  // What a counter repair will change, per glitch and per table.
  counterDetail(action) {
    if (action.kind === "repair_range") return this.rangeDetail(action);
    const c = action.counter || {}, unit = c.unit || "";
    const n = v => this.formatNumber(Math.round(v * 1000) / 1000);
    const lines = (c.findings || []).map(f => `${this.t("counterFinding", { range: this.counterRange(f), low: n(f.low), high: n(f.high), before: n(f.good_before), after: n(f.good_after), unit })}`);
    const counts = c.counts || {};
    const rows = this.t("counterRows", { states: this.formatNumber(counts.states || 0), short: this.formatNumber(counts.short_term || 0), long: this.formatNumber(counts.long_term || 0), tail: this.formatNumber((counts.tail_long_term || 0) + (counts.tail_short_term || 0)) });
    const skipped = Object.entries(c.skipped || {}).map(([table, list]) => this.tCount("counterSkipped", list.length, { table: this.t(`counterTable_${table}`) })).join(" ");
    const undone = action.result?.state === "undone" ? `<small class="u-block">${this.t("counterUndone")}</small>` : "";
    const charts = (c.findings || []).slice(0, 3).map(f => this.counterChart(f.series, unit)).join("");
    return `<span class="u-pt6 u-block"><strong class="u-block">${this.t("rangeChecked")}</strong>${lines.map(l => `<small class="u-block">${this.esc(l)}</small>`).join("")}<small class="u-block">${this.esc(rows)}</small>${skipped ? `<small class="u-amber u-block">${this.esc(skipped)}</small>` : ""}${charts}${undone}</span>`;
  }

  // One table of a range cleanup: the first rows with the old and the new value.
  rangeTable(name, rows, cols, count, extra = "") {
    const n = v => v == null ? "–" : this.esc(this.formatNumber(Math.round(Number(v) * 1000) / 1000));
    const cell = v => Array.isArray(v) ? v.map(n).join(" / ") : n(v);
    const head = (cols || []).map(c => this.t(`rangeCol_${c}`)).join(" / ");
    const body = rows.map(r => `<tr><td>${r[0] ? this.esc(this.formatDate(r[0] * 1000)) : "–"}</td><td>${cell(r[1])}</td><td>→</td><td>${cell(r[2])}</td></tr>`).join("");
    const more = count > rows.length ? `<small class="u-block">${this.esc(this.t("rangeMoreRows", { count: this.formatNumber(count - rows.length) }))}</small>` : "";
    return `<details><summary>${this.esc(this.t(`counterTable_${name}`))} · ${this.formatNumber(count)}${head ? ` · ${this.esc(head)}` : ""}</summary>${count ? `<table class="rangesample"><tbody>${body}</tbody></table>${more}` : `<small class="u-block">${this.t("rangeNothingHere")}</small>`}${extra}</details>`;
  }

  // What a range cleanup will do: where the data is, what is replaced by what, per table.
  rangeDetail(action) {
    const c = action.counter || {}, unit = c.unit ? ` ${c.unit}` : "";
    const n = v => v == null ? "–" : `${this.formatNumber(Math.round(v * 1000) / 1000)}${unit}`;
    const range = c.range || action.range || {}, counts = c.counts || {}, avail = c.available || {}, d = c.detail || {};
    const line = text => `<small class="u-block">${this.esc(text)}</small>`;
    const warn = text => `<small class="u-amber u-block">${this.esc(text)}</small>`;
    const idle = (action.reasons || []).length > 0 && action.reasons.every(r => NOTHING_REASONS.includes(r));
    const out = [line(this.t("rangeWhat", { kind: this.t(`rangeKind_${c.kind || "counter"}`), range: `${this.formatDate(range.from * 1000)} – ${this.formatDate(range.to * 1000)}`, mode: this.t(`rangeMode_${action.mode || "hold"}`) + (range.fixed != null ? ` (${n(range.fixed)})` : "") }))];
    if (c.bracket) out.push(line(this.t("rangeBracket", { before: n(c.bracket[1]), after: n(c.bracket[3]) })));
    if (idle) return `<span class="u-pt6 u-block"><strong class="u-block">${this.t("rangeChecked")}</strong>${out.join("")}</span>`; // no tables, no chart: there is nothing to show
    out.push(line(this.t("rangeChanges", { states: this.formatNumber(counts.states || 0), short: this.formatNumber(counts.short_term || 0), long: this.formatNumber(counts.long_term || 0) })));
    for (const t of ["states", "short_term", "long_term"]) if (c.available && !avail[t]) out.push(warn(this.t("rangeGone", { table: this.t(`counterTable_${t}`) })));
    if (counts.estimated_long_term) out.push(warn(this.t("rangeEstimated", { count: this.formatNumber(counts.estimated_long_term) })));
    if (counts.tail_short_term || counts.tail_long_term) out.push(line(this.t("rangeTail", { short: this.formatNumber(counts.tail_short_term || 0), long: this.formatNumber(counts.tail_long_term || 0) })));
    const skipped = Object.entries(c.skipped || {}).map(([table, list]) => this.tCount("counterSkipped", list.length, { table: this.t(`counterTable_${table}`) })).join(" ");
    if (skipped) out.push(warn(skipped));
    const tables = [
      this.rangeTable("states", d.states || [], [], counts.states || 0),
      this.rangeTable("short_term", d.short_term?.rows || [], d.short_term?.cols, counts.short_term || 0),
      this.rangeTable("long_term", d.long_term?.rows || [], d.long_term?.cols, counts.long_term || 0),
    ].join("");
    const undone = action.result?.state === "undone" ? line(this.t("counterUndone")) : "";
    const avails = line(this.t("rangeAvail", { states: this.formatNumber(avail.states || 0), short: this.formatNumber(avail.short_term || 0), long: this.formatNumber(avail.long_term || 0) }));
    // What happens and what to watch out for stays in view; the rows themselves are for whoever wants to check.
    return `<span class="u-pt6 u-block"><strong class="u-block">${this.t("rangeChecked")}</strong>${out.join("")}${this.counterChart(c.series, c.unit || "")}${undone}<details class="rowdetails"><summary>${this.t("rangeTech")}</summary>${avails}${line(this.t("rangeColHint"))}${tables}</details></span>`;
  }
}
Object.assign(TEXT.de, {
  kindCounter: "Sensorfehler bereinigen (falsche Werte in Verlauf und Statistik, Zähler und Messwerte, mit Backup)",
  counterTitle: "Sensorfehler bereinigen",
  counterMode: "Womit werden falsche Werte ersetzt?",
  counterScan: "Sensoren prüfen", counterScanning: "Wird geprüft …", counterNoRecorder: "Ohne Recorder gibt es nichts zu prüfen.",
  counterCancel: "Abbrechen",
  counterCycles: "{count} Zähler fallen planmäßig auf null zurück (zum Beispiel Tageszähler) und wurden nicht als Fehler gewertet.", counterCycles1: "1 Zähler fällt planmäßig auf null zurück (zum Beispiel ein Tageszähler) und wurde nicht als Fehler gewertet.",
  counterFinding: "Fehlerhafte Werte {range}: zwischen {low} und {high} {unit}. Gute Werte davor {before} und danach {after} {unit}.",
  counterRows: "Geändert werden {states} Verlaufswerte, {short} 5-Minuten-Werte und {long} Stundenwerte; die Summe wird in {tail} späteren Statistikzeilen berichtigt.",
  counterSkipped: "{table}: {count} Funde nicht reparierbar (keine guten Werte davor oder danach).", counterSkipped1: "{table}: 1 Fund nicht reparierbar (keine guten Werte davor oder danach).", counterTable_states: "Verlaufswerte", counterTable_short_term: "5-Minuten-Werte", counterTable_long_term: "Stundenwerte",
  counterOriginal: "Original", counterRepaired: "repariert", counterChartLabel: "Verlauf vor und nach der Reparatur", counterUndone: "Die alten Werte sind wieder eingesetzt.",
  reason_counter_write: "Schreibt in die Recorder-Datenbank (Verlauf und Statistik). Ein Backup entsteht zuerst; die alten Werte lassen sich aus dem Journal zurückspielen.", reason_counter_partial: "Eine der Tabellen kann nicht repariert werden (zu wenig Werte davor oder danach); die anderen schon.",
  reason_no_counter_statistics: "Für diese ID gibt es keine Summenstatistik des Recorders.", reason_nothing_found: "Es gibt nichts zu ändern.", reason_too_many_rows: "Zu viele Zeilen für einen Lauf (mehr als 5000); den Zeitraum erst von Hand eingrenzen.",
  reason_schema_unknown: "Das Datenbankschema dieser Home-Assistant-Version ist Housekeeper nicht bekannt; nichts wird geschrieben.", reason_counter_changed: "Die Daten haben sich seit der Vorschau geändert.",
  confirmWordRepair: "REPARIEREN", confirmedSummaryRepair: "{count} Datenreparatur: Housekeeper überschreibt falsche Werte im Verlauf und in der Statistik. Die alten Werte bleiben im Journal.",
  result_repaired: "Repariert", check_counter_clean: "Keine Ausreißer mehr", simRepaired: "{count} Sensoren bereinigt",
  abort_counter_changed: "Die Daten wurden nach der Vorschau geändert.", abort_recorder_busy: "Der Recorder ist gerade belegt; später noch einmal versuchen.", abort_verify_failed: "Nach dem Schreiben war der Zähler nicht sauber; es wurde nichts übernommen.",
  undo_recorder_busy: "nicht rückgängig: der Recorder ist gerade belegt, später erneut versuchen",
  abort_schema_unknown: "Das Datenbankschema ist nicht bekannt; nichts wurde geschrieben.", abort_too_many_rows: "Zu viele Zeilen für einen Lauf.", abort_nothing_found: "Es gibt nichts mehr zu reparieren.", abort_no_counter_statistics: "Die Statistik existiert nicht mehr.",
});
Object.assign(TEXT.en, {
  kindCounter: "Repair sensor errors (wrong values in history and statistics, counters and measurements, with backup)",
  counterTitle: "Repair sensor errors",
  counterMode: "What replaces the wrong values?",
  counterScan: "Check sensors", counterScanning: "Checking …", counterNoRecorder: "There is nothing to check without a recorder.",
  counterCancel: "Cancel",
  counterCycles: "{count} counters fall back to zero on schedule (a daily meter, for example) and were not counted as errors.", counterCycles1: "1 counter falls back to zero on schedule (a daily meter, for example) and was not counted as an error.",
  counterFinding: "Faulty values {range}: between {low} and {high} {unit}. Good values before {before} and after {after} {unit}.",
  counterRows: "{states} history values, {short} 5-minute rows and {long} hourly rows change; the sum is corrected in {tail} later statistics rows.",
  counterSkipped: "{table}: {count} findings cannot be repaired (no good values before or after).", counterSkipped1: "{table}: 1 finding cannot be repaired (no good values before or after).", counterTable_states: "History values", counterTable_short_term: "5-minute rows", counterTable_long_term: "Hourly rows",
  counterOriginal: "original", counterRepaired: "repaired", counterChartLabel: "Readings before and after the repair", counterUndone: "The old values are back.",
  reason_counter_write: "Writes into the recorder database (history and statistics). A backup is created first; the old values can be put back from the journal.", reason_counter_partial: "One of the tables cannot be repaired (too few values before or after); the others can.",
  reason_no_counter_statistics: "The recorder has no sum statistics for this ID.", reason_nothing_found: "There is nothing to change.", reason_too_many_rows: "Too many rows for one run (more than 5000); narrow the period down by hand first.",
  reason_schema_unknown: "Housekeeper does not know the database schema of this Home Assistant version; nothing is written.", reason_counter_changed: "The data changed since the preview.",
  confirmWordRepair: "REPAIR", confirmedSummaryRepair: "{count} data repair: Housekeeper overwrites wrong values in the history and in the statistics. The old values stay in the journal.",
  result_repaired: "Repaired", check_counter_clean: "No outliers left", simRepaired: "{count} sensors cleaned",
  abort_counter_changed: "The data changed after the preview.", abort_recorder_busy: "The recorder is busy; try again later.", abort_verify_failed: "The counter was not clean after writing; nothing was kept.",
  undo_recorder_busy: "not undone: the recorder is busy, try again later",
  abort_schema_unknown: "The database schema is not known; nothing was written.", abort_too_many_rows: "Too many rows for one run.", abort_nothing_found: "There is nothing left to repair.", abort_no_counter_statistics: "The statistics no longer exist.",
});
Object.assign(TEXT.de, {
  rangeFrom: "Von", rangeTo: "Bis", rangeFixed: "Fester Wert", rangeNote: "Es braucht einen guten Wert vor und nach dem Zeitraum. Zähler dürfen dabei nicht sinken.", rangeNeedInput: "Sensor, Von und Bis angeben (Von vor Bis); bei festem Wert auch die Zahl.",
  rangeMode_hold: "Letzter guter Wert (empfohlen)", rangeMode_interpolate: "Gerade Linie zum nächsten guten Wert", rangeMode_fixed: "Fester Wert",
  rangeKind_counter: "Zähler", rangeKind_measurement: "Messwert",
  rangeWhat: "{kind}, Zeitraum {range}, ersetzt durch: {mode}.", rangeBracket: "Gute Werte davor {before} und danach {after}.",
  rangeAvail: "Für den Zeitraum gibt es {states} Verlaufswerte, {short} 5-Minuten-Werte und {long} Stundenwerte.", rangeGone: "{table}: für diesen Zeitraum nicht mehr vorhanden (Aufbewahrung abgelaufen); dort wird nichts angefasst.",
  rangeEstimated: "{count} Stundenwerte lassen sich ohne 5-Minuten-Werte nicht neu berechnen; sie bekommen den Ersatzwert als Schätzung.", rangeTail: "Die Summe wird in {short} späteren 5-Minuten-Zeilen und {long} späteren Stundenzeilen berichtigt.",
  rangeChecked: "Was Housekeeper geprüft hat", rangeChanges: "Geändert werden {states} Verlaufswerte, {short} 5-Minuten-Werte und {long} Stundenwerte.", rangeTech: "Technische Details",
  rangeColHint: "Stand ist der Wert des Zählers oder Messwerts, Summe die aufsummierte Zahl eines Zählers. Mittel, Min und Max gelten für die Stunde bzw. die 5 Minuten.",
  rangeMoreRows: "… und {count} weitere Zeilen", rangeNothingHere: "In dieser Tabelle ändert sich nichts.",
  rangeCol_state: "Stand", rangeCol_sum: "Summe", rangeCol_mean: "Mittel", rangeCol_min: "Min", rangeCol_max: "Max",
  reason_no_range_statistics: "Für diese ID gibt es keine Zähler- oder Mittelwert-Statistik des Recorders.", reason_bad_range: "Der Zeitraum ist ungültig (Von nach Bis, in der Zukunft, länger als 31 Tage oder fester Wert fehlt).",
  reason_no_bracket: "Vor oder nach dem Zeitraum gibt es keinen guten Wert; der Zeitraum muss größer werden oder ein fester Wert gewählt sein.", reason_bracket_not_good: "Der Zähler ist nach dem Zeitraum niedriger als davor; das ist kein Sensorfehler, sondern ein Reset oder Zählertausch.",
  reason_fixed_outside: "Der feste Wert liegt außerhalb der guten Werte davor und danach; ein Zähler darf nicht sinken.",
  abort_no_range_statistics: "Die Statistik existiert nicht mehr.", abort_bad_range: "Der Zeitraum ist nicht mehr gültig.", abort_no_bracket: "Es gibt keinen guten Wert mehr davor oder danach.", abort_bracket_not_good: "Der Zähler ist nach dem Zeitraum niedriger als davor.", abort_fixed_outside: "Der feste Wert liegt außerhalb der guten Werte.",
});
Object.assign(TEXT.en, {
  rangeFrom: "From", rangeTo: "To", rangeFixed: "Fixed value", rangeNote: "A good value before and after the period is needed. Counters must not fall.", rangeNeedInput: "Give the sensor, From and To (From before To); with a fixed value also the number.",
  rangeMode_hold: "Last good value (recommended)", rangeMode_interpolate: "Straight line to the next good value", rangeMode_fixed: "Fixed value",
  rangeKind_counter: "Counter", rangeKind_measurement: "Measurement",
  rangeWhat: "{kind}, period {range}, replaced by: {mode}.", rangeBracket: "Good values before {before} and after {after}.",
  rangeAvail: "For the period there are {states} history values, {short} 5-minute rows and {long} hourly rows.", rangeGone: "{table}: no longer there for this period (retention expired); nothing is touched there.",
  rangeEstimated: "{count} hourly rows cannot be recalculated without 5-minute rows; they get the replacement value as an estimate.", rangeTail: "The sum is corrected in {short} later 5-minute rows and {long} later hourly rows.",
  rangeChecked: "What Housekeeper checked", rangeChanges: "{states} history values, {short} 5-minute rows and {long} hourly rows change.", rangeTech: "Technical details",
  rangeColHint: "Reading is the value of the counter or measurement, sum the accumulated number of a counter. Mean, min and max apply to the hour or the 5 minutes.",
  rangeMoreRows: "… and {count} more rows", rangeNothingHere: "Nothing changes in this table.",
  rangeCol_state: "Reading", rangeCol_sum: "Sum", rangeCol_mean: "Mean", rangeCol_min: "Min", rangeCol_max: "Max",
  reason_no_range_statistics: "The recorder has no counter or mean statistics for this ID.", reason_bad_range: "The period is invalid (From after To, in the future, longer than 31 days or the fixed value is missing).",
  reason_no_bracket: "There is no good value before or after the period; widen it or choose a fixed value.", reason_bracket_not_good: "The counter is lower after the period than before; that is a reset or a replaced meter, not a sensor error.",
  reason_fixed_outside: "The fixed value lies outside the good values before and after; a counter must not fall.",
  abort_no_range_statistics: "The statistics no longer exist.", abort_bad_range: "The period is no longer valid.", abort_no_bracket: "There is no good value before or after any more.", abort_bracket_not_good: "The counter is lower after the period than before.", abort_fixed_outside: "The fixed value lies outside the good values.",
});
Object.assign(TEXT.de, {
  rangeNoData: "In diesem Fenster gibt es keine Werte.",
});
Object.assign(TEXT.en, {
  rangeNoData: "There are no values in this window.",
});
