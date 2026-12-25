// SensorErrorsMixin: the page "Repair sensor errors". A list of what the check found, and one sensor with its
// consumption per month, day and hour, the wrong part marked, and what a repair changes. The plan does the writing.
class SensorErrorsMixin {
  // ---------------------------------------------------------------- the check

  // The state of the check: the last result, a running one, the weekly switch and what is new. The overview needs it too.
  ensureSensorWatch() {
    const key = this.data?.meta?.scanned_at || "";
    if (this._swRequested && this._swKey === key) return;
    this._swRequested = true; this._swKey = key;
    this.defer(() => this.loadSensorWatch(), 0);
  }

  loadSensorWatch() { return this.watchCall({ type: "ha_housekeeper/sensor_watch" }); }

  // run, stop, seen, on or off, and ignore or unignore for one sensor; every answer carries the whole new state.
  watchDo(action, id) { return this.watchCall({ type: "ha_housekeeper/sensor_watch_do", action, ...(id ? { statistic_id: id } : {}) }); }

  // "No error": what was found at this sensor leaves the list and the overview; the message takes it back.
  async ignoreSensor(id, name) {
    await this.watchDo("ignore", id);
    if (!this.counterError) this.toast(this.t("serrIgnored", { name }), false, 0, { label: this.t("showFinding"), run: () => this.watchDo("unignore", id) });
  }

  // The progress is drawn only where it shows: a drawing elsewhere would wipe what is being typed there.
  async watchCall(msg, polled = false) {
    const run = this.counterRun = (this.counterRun || 0) + 1;
    try {
      const w = await this._hass.callWS(msg);
      if (run !== this.counterRun) return; // a later question is on its way: its answer counts
      this.takeWatch(w);
    } catch (err) {
      if (run !== this.counterRun) return;
      if (polled) { this.followWatch(); return; } // a short break of the connection: ask again
      this.counterError = this.errText(err); this.counterLoading = false;
    }
    if (!polled || this.view === "overview" || (this.view === "repair" && this.repairTask === "repair_counter" && !this.su)) this.render();
  }

  takeWatch(w) {
    const last = w.last;
    this.sensorWatch = w; this.counterLoading = Boolean(w.running);
    this.counterError = w.error ? this.t("serrFailed", { error: w.error }) : "";
    this.counterScan = w.available === false ? { available: false, items: [] } : last ? { available: true, items: last.items, checked: last.checked, cycles: last.cycles } : null;
    this.counterScanAt = last ? new Date(last.at).getTime() : 0;
    // While a check runs the panel follows it, closely on the page itself; a closed panel asks again when it is back.
    if (w.running) this.followWatch();
  }

  followWatch() {
    const run = this.counterRun;
    this.defer(() => {
      if (run !== this.counterRun) return;
      if (this.isConnected === false) this._swRequested = false; else this.watchCall({ type: "ha_housekeeper/sensor_watch" }, true);
    }, this.view === "repair" ? SERR_POLL_MS : SERR_POLL_FAR_MS);
  }

  // The row of the overview: errors the person has not looked at yet. Maintenance, never urgent.
  serrTodoItems() {
    this.ensureSensorWatch();
    const w = this.sensorWatch, names = w?.new_names || [];
    if (!w?.new) return [];
    return [{ key: "sensor_errors", area: "care", tone: "warn", icon: "mdi:chart-line-variant", text: this.tCount("serrTodo", w.new), hintText: names.slice(0, 3).join(", ") + (names.length > 3 ? ", …" : ""), jump: 'data-jump="repair" data-jump-task="repair_counter"' }];
  }

  // The list was shown: nothing in it is new any more.
  serrSeen() {
    if (!this.sensorWatch?.new || this.counterLoading) return;
    this.sensorWatch = { ...this.sensorWatch, new: 0, new_names: [] };
    this.defer(() => this.watchDo("seen"), 0);
  }

  // The check for one sensor. The list takes the answer over, so a repaired sensor leaves it without a new full check.
  async checkSensor(id, refresh = false) {
    const found = await this._hass.callWS({ type: "ha_housekeeper/counter_scan", refresh, statistic_id: id });
    if (found.busy) return { busy: true };
    if (found.available === false) return { error: this.t("counterNoRecorder") };
    const item = (found.items || []).find(i => i.statistic_id === id) || null;
    if (this.counterScan?.available) this.counterScan = { ...this.counterScan, items: [...this.counterScan.items.filter(i => i.statistic_id !== id), ...(item ? [item] : [])] };
    return { item, cycle: (found.cycles || []).includes(id), hidden: found.hidden, unchecked: found.checked === 0 };
  }

  // A repair or its undo changed what the page shows: the sensors of those plans are checked again. The journal tells.
  followRepairs() {
    if (!this.journal) return;
    const now = new Map(this.journal.filter(p => (p.kinds || []).some(k => REPAIR_KINDS.includes(k))).map(p => [p.plan_id, (p.done_objects || []).join()]));
    const old = this._serrPlans; this._serrPlans = now;
    if (!old) return;
    const ids = new Set();
    for (const key of new Set([...old.keys(), ...now.keys()])) if (old.get(key) !== now.get(key)) `${old.get(key) || ""},${now.get(key) || ""}`.split(",").filter(Boolean).forEach(id => ids.add(id));
    if (ids.size) this.defer(() => this.recheckSensors([...ids]), 0);
  }

  async recheckSensors(ids) {
    const open = ids.includes(this.counterOpen);
    if (this.counterScan) for (const id of ids) if (id !== this.counterOpen) { try { await this.checkSensor(id, true); } catch (_) { /* the list keeps its old line until the next check */ } }
    if (open) await this.openSensor(this.counterOpen, true); else this.render();
  }

  // ---------------------------------------------------------------- one sensor

  // Opens a sensor at its worst finding; without one the current year is shown and the person looks for the hour.
  async openSensor(id, refresh = false) {
    this.counterOpen = id; this.counterId = ""; this.counterRangeReq = null; this.cleanupError = "";
    const su = this.su = { id, check: null, finding: -1, whole: false, hand: false, level: "year", at: Date.now() / 1000, show: "use", data: null, line: null, loading: true, error: "", run: 0 };
    this.rangeFrom = this.rangeTo = this.rangeFixed = ""; this.rangeSel = null; this.rangeMode = "hold";
    const known = !refresh && (this.counterScan?.items || []).find(i => i.statistic_id === id);
    if (known) su.check = { item: known };
    else {
      this.render();
      try { su.check = await this.checkSensor(id, refresh); } catch (err) { su.check = { error: this.errText(err) }; }
      if (this.su !== su) return; // another sensor was opened, or this one closed
    }
    if (this.sensorFindings().length) this.pickFinding(0); else this.loadUsage();
  }

  closeSensor() { this.counterOpen = ""; this.su = null; this.cleanupError = ""; this.render(); }

  // The findings of the open sensor, the largest effect first.
  sensorFindings() { return [...(this.su?.check?.item?.findings || [])].sort((a, b) => (b.impact || 0) - (a.impact || 0)); }

  setRange(from, to) { this.rangeSel = { from, to }; this.rangeFrom = this.zoneStamp(from); this.rangeTo = this.zoneStamp(to); }

  // Wrong readings of a counter are repaired together, a jump or an outlier by its own period.
  pickFinding(index) {
    const f = this.sensorFindings()[index], su = this.su;
    if (!f || !su) return;
    this.setRange(f.suggest.from, f.suggest.to);
    Object.assign(su, { finding: index, whole: f.type !== "jump" && su.check.item.kind !== "measurement", hand: false, level: "year", at: f.bad_first, show: "use", line: null });
    if (su.whole && this.rangeMode === "fixed") this.rangeMode = "hold";
    this.loadUsage();
  }

  // The first hour picks it, a second one widens the period to it, one inside starts again.
  pickHour(start, end) {
    const su = this.su, sel = this.rangeSel, to = end - 1;
    const widen = su.hand && sel && (start > sel.to || to < sel.from);
    this.setRange(widen ? Math.min(sel.from, start) : start, widen ? Math.max(sel.to, to) : to);
    Object.assign(su, { hand: true, whole: false, finding: -1 });
    this.loadUsage();
  }

  // The period as numbers. The fields hold minutes; while they still say what was picked, its exact seconds count.
  rangeNow() {
    const read = (text, exact) => (exact !== undefined && this.zoneStamp(exact) === text ? exact : this.zoneTime(text));
    const from = read(this.rangeFrom, this.rangeSel?.from), to = read(this.rangeTo, this.rangeSel?.to);
    const mode = this.rangeMode || "hold", text = String(this.rangeFixed ?? "").trim().replace(",", "."), fixed = Number(text);
    if (!(from < to) || (mode === "fixed" && (!text || !Number.isFinite(fixed)))) return null;
    return { from, to, ...(mode === "fixed" ? { fixed } : {}) };
  }

  async loadUsage() {
    const su = this.su; if (!su) return;
    const run = ++su.run, range = su.whole ? null : this.rangeNow();
    su.loading = true; su.error = ""; this.render();
    try {
      const found = await this._hass.callWS({ type: "ha_housekeeper/sensor_usage", statistic_id: su.id, level: su.level, at: su.at, mode: this.rangeMode || "hold", ...(su.whole ? { whole: true } : range ? { range } : {}) });
      if (this.su !== su || run !== su.run) return;
      if (found.error) su.error = this.t(`reason_${found.error}`); else su.data = found;
    } catch (err) { if (this.su !== su || run !== su.run) return; su.error = this.errText(err); }
    su.loading = false;
    if (su.show === "reading" && !su.error) await this.loadReading(); else this.render();
    this.focusSlot();
  }

  // The readings of the shown period, for whoever wants to see the counter itself.
  async loadReading() {
    const su = this.su, d = su?.data; if (!d) return;
    const run = su.run;
    try {
      const found = await this._hass.callWS({ type: "ha_housekeeper/range_series", statistic_id: su.id, from: d.start, to: Math.min(d.end, Date.now() / 1000) });
      if (this.su !== su || run !== su.run) return;
      if (found.error) su.error = this.t(`reason_${found.error}`); else su.line = found.points.filter(p => p[0] >= d.start);
    } catch (err) { if (this.su !== su || run !== su.run) return; su.error = this.errText(err); }
    this.render();
  }

  // Down into a bar, or up and sideways; the picked period stays.
  goUsage(level, at) {
    const su = this.su; if (!su) return;
    Object.assign(su, { level, at }); this.loadUsage();
  }

  openSlot(start, end) {
    // Until the answer is there the old bars are still shown: a second click would read a day as an hour.
    if (!this.su?.data || this.su.loading) { this._serrKey = false; return; }
    const next = { year: "month", month: "day" }[this.su.data.level];
    if (next) this.goUsage(next, start); else { this._serrKey = false; this.pickHour(start, end); }
  }

  // Whoever went down with the keyboard goes on in the new chart: at the wrong bar, else at the first.
  focusSlot() {
    if (!this._serrKey) return;
    this._serrKey = false;
    const root = this.shadowRoot;
    (root?.querySelector?.("[data-serr-slot].off") || root?.querySelector?.("[data-serr-slot]"))?.focus?.({ preventScroll: true });
  }

  saveRange(root) {
    const read = (sel, old) => root.querySelector(sel)?.value ?? old ?? "";
    this.rangeFrom = read("[data-range-from]", this.rangeFrom); this.rangeTo = read("[data-range-to]", this.rangeTo); this.rangeFixed = read("[data-range-fixed]", this.rangeFixed);
    this.rangeMode = read("[data-range-mode]", this.rangeMode) || "hold";
  }

  // A change in the form: own times, or a fixed value, clean one period instead of all short dips.
  changeRange(root) {
    const su = this.su, before = [this.rangeFrom, this.rangeTo].join();
    this.saveRange(root);
    const moved = [this.rangeFrom, this.rangeTo].join() !== before;
    if (moved) Object.assign(su, { hand: true, finding: -1 });
    if (moved || this.rangeMode === "fixed") su.whole = false;
    this.loadUsage();
  }

  previewRepair() {
    const su = this.su, range = su?.whole ? null : this.rangeNow();
    if (!su || (!su.whole && !range)) { this.cleanupError = this.t("rangeNeedInput"); this.render(); return; }
    this.counterSel = su.id; this.counterMode = this.rangeMode || "hold"; this.cleanupKind = "repair_counter";
    this.counterRangeReq = su.whole ? null : { mode: this.rangeMode || "hold", range };
    this.createPlan();
  }

  // The fields speak the time of Home Assistant, like the chart, whatever zone the browser is in.
  zoneStamp(sec) {
    const opts = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, zone = this._hass?.config?.time_zone;
    let format;
    try { format = new Intl.DateTimeFormat("en-US", { ...opts, ...(zone ? { timeZone: zone } : {}) }); } catch (_) { format = new Intl.DateTimeFormat("en-US", opts); }
    const p = Object.fromEntries(format.formatToParts(new Date(sec * 1000)).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  }

  zoneTime(text) {
    const asUtc = t => new Date(`${t}Z`).getTime() / 1000, want = asUtc(String(text || "").slice(0, 16));
    if (!Number.isFinite(want)) return NaN;
    let sec = want;
    for (let i = 0; i < 2; i++) sec += want - asUtc(this.zoneStamp(sec)); // twice, for a clock change in between
    return sec;
  }

  // ---------------------------------------------------------------- words and numbers

  // Months, days and hours are those of Home Assistant, as the numbers were added up.
  serrDate(sec, opts) {
    const zone = this._hass?.config?.time_zone;
    try { return new Intl.DateTimeFormat(this.lang, { ...opts, ...(zone ? { timeZone: zone } : {}) }).format(new Date(sec * 1000)); }
    catch (_) { return new Intl.DateTimeFormat(this.lang, opts).format(new Date(sec * 1000)); }
  }

  serrWhen(from, to) {
    const day = s => this.serrDate(s, { dateStyle: "medium" }), time = s => this.serrDate(s, { timeStyle: "short" });
    return day(from) === day(to - 1) ? `${day(from)}, ${time(from)}–${time(to)}` : `${day(from)}, ${time(from)} – ${day(to)}, ${time(to)}`;
  }

  serrPeriod(name, start, end) {
    if (name === "year") return this.serrDate(start, { year: "numeric" });
    if (name === "month") return this.serrDate(start, { month: "long", year: "numeric" });
    if (name === "range") return this.serrWhen(start, end);
    const day = s => this.serrDate(s, { dateStyle: "medium" });
    return day(start) === day(end - 1) ? day(start) : `${day(start)} – ${day(end - 1)}`;
  }

  // As many digits as the size needs: 0.013, 80.57, 18,744.
  serrNum(v, unit = "") {
    if (v === null || v === undefined) return "–";
    const size = Math.abs(v), digits = size >= 1000 ? 0 : size >= 100 ? 1 : size >= 10 ? 2 : 3, k = 10 ** digits;
    return `${this.formatNumber(Math.round(v * k) / k + 0)}${unit ? ` ${unit}` : ""}`;
  }

  // What one finding reported and what would be right.
  serrValues(f) {
    if (f.type === "jump") return { was: f.counted, right: f.right };
    const low = Math.abs(f.low - f.good_before) > Math.abs(f.high - f.good_before);
    return { was: f.type === "dip" || low ? f.low : f.high, right: f.good_before };
  }

// Hourly rows know only their hour, so whole hours are shown where they are among the wrong rows.
  serrSpan(f) {
    const hours = f.type === "jump" || f.rows?.long_term;
    return hours ? this.serrWhen(Math.floor(f.bad_first / 3600) * 3600, Math.ceil((f.bad_last + 1) / 3600) * 3600) : this.serrWhen(f.bad_first, Math.max(f.bad_last, f.bad_first + 60));
  }

  serrEffectLabel(e) {
    return e.period === "max" || e.period === "min" ? this.t(e.period === "max" ? "serrMax" : "serrMin", { period: this.serrPeriod("day", e.start, e.end) }) : this.t("serrUse", { period: this.serrPeriod(e.period, e.start, e.end) });
  }

  // Old and new value as tiles: the hours, the month, the year; for a measurement the highest and lowest value.
  effectTiles(found, unit, kind = "counter") {
    const list = found?.effect || [];
    if (!list.length && found?.reading === undefined) return "";
    const tiles = list.map(e => ({ label: e.period === "max" || e.period === "min" ? this.serrEffectLabel(e) : this.serrPeriod(e.period, e.start, e.end), value: this.esc(this.serrNum(e.after, unit)), sub: this.esc(this.t("serrInstead", { value: this.serrNum(e.before, unit) })), tone: "ok" }));
    if (kind !== "measurement") tiles.push({ label: this.t("serrReading"), value: this.esc(this.t(found.reading ? "serrFixed" : "serrSame")), tone: found.reading ? "ok" : "mute" });
    return tiles.length ? this.sumTiles(tiles, "serrtiles") : "";
  }

  // ---------------------------------------------------------------- the chart

  // Round steps for the axis: 1, 2 or 5 times a power of ten, about four of them.
  serrScale(low, high) {
    const span = Math.max(high - low, 1e-9), raw = span / 4, power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map(k => k * power).find(s => s >= raw) || raw;
    const from = Math.floor(low / step + 1e-9) * step, to = Math.ceil(high / step - 1e-9) * step, marks = [];
    for (let v = from; v <= to + step / 2; v += step) marks.push(Math.abs(v) < step / 1e6 ? 0 : v);
    return { from, to: to > from ? to : from + step, marks };
  }

  serrSlotLabel(level, start) { return level === "year" ? this.serrDate(start, { month: "short" }) : level === "month" ? this.serrDate(start, { day: "numeric" }) : this.serrDate(start, { hour: "numeric", hourCycle: "h23" }).replace(/[^\d]/g, ""); }

  usageChart() {
    const su = this.su, d = su.data, unit = d.unit || "", measure = d.kind === "measurement", phone = this.fcPhone();
    const bars = d.slots.map(([start, end, value, after]) => {
      const pair = v => (v === null || v === undefined ? null : measure ? v : [Math.min(0, v), Math.max(0, v)]);
      const was = pair(value), now = pair(after), top = Math.max(...(was || [0]).map(Math.abs), ...(now || [0]).map(Math.abs));
      return { start, end, value, after, was, now, off: Boolean(was && now) && was.some((v, i) => Math.abs(v - now[i]) > Math.max(1e-6, 1e-6 * top)) };
    });
    const all = bars.flatMap(b => [...(b.was || []), ...(b.now || [])]);
    if (!all.length) return `<div class="emptymsg info">${this.t("rangeNoData")}</div>`;
    const { from, to, marks } = this.serrScale(measure ? Math.min(...all) : Math.min(0, ...all), Math.max(...all));
    // The numbers of the wrong bar stand in a row of their own above the chart, so they never cover another bar.
    const label = bars.filter(b => b.off).sort((a, b) => Math.abs((b.was[1] - b.was[0]) - (b.now[1] - b.now[0])) - Math.abs((a.was[1] - a.was[0]) - (a.now[1] - a.now[0])))[0];
    const extra = label ? 34 : 0, W = phone ? 360 : 1000, H = (phone ? 220 : 250) + extra, left = phone ? 42 : 60, foot = 24, head = 26 + extra, bw = (W - left) / bars.length;
    const y = v => H - foot - ((v - from) / (to - from)) * (H - foot - head);
    const text = v => (measure && Array.isArray(v) ? `${this.serrNum(v[0])} – ${this.serrNum(v[1], unit)}` : this.serrNum(v, unit));
    const every = bars.length > 13 ? (phone ? 5 : bars.length > 25 ? 2 : 1) : 1;
    const range = su.whole ? null : this.rangeNow();
    const grid = marks.map(v => `<line class="grid" x1="${left}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${left - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${this.esc(this.serrNum(v))}</text>`).join("");
    const drawn = bars.map((b, i) => {
      const x = left + i * bw, w = Math.min(bw * .68, 54), cx = x + bw / 2;
      const box = (pair, cls) => { const h = Math.max(2, y(pair[0]) - y(pair[1])); return `<rect class="${cls}" x="${(cx - w / 2).toFixed(1)}" y="${(y(pair[0]) - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(3, h / 2, w / 2).toFixed(1)}"/>`; };
      const picked = d.level === "day" && range && b.end > range.from && b.start < range.to;
      const name = this.serrPeriod(d.level === "year" ? "month" : d.level === "month" ? "day" : "range", b.start, b.end);
      const say = `${name}: ${text(b.value)}${b.off ? `, ${this.t("serrLegendRight")} ${text(b.after)}` : ""}`;
      // The longer bar goes behind, so both stay visible whichever is larger.
      const shape = !b.was ? "" : !b.off ? box(b.was, "ubar") : b.was[1] - b.was[0] >= b.now[1] - b.now[0] ? box(b.was, "ubar bad") + box(b.now, "ubar good") : box(b.now, "ubar good") + box(b.was, "ubar bad");
      const anchor = cx + 90 > W ? "end" : cx - 90 < 0 ? "start" : "middle", tx = (anchor === "end" ? cx + w / 2 : anchor === "start" ? cx - w / 2 : cx).toFixed(1);
      const note = b === label ? `<line class="grid" x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="38" y2="${y(Math.max(b.was[1], b.now[1])).toFixed(1)}"/><text class="val" x="${tx}" y="14" text-anchor="${anchor}">${this.esc(text(b.value))}</text><text x="${tx}" y="31" text-anchor="${anchor}">${this.esc(this.t("serrRight", { value: text(b.after) }))}</text>` : "";
      const tick = b.off || (i % every === 0 && !(every > 1 && (bars[i - 1]?.off || bars[i + 1]?.off))) ? `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle">${this.esc(this.serrSlotLabel(d.level, b.start))}</text>` : "";
      const hit = b.was ? `<rect class="hit${b.off ? " off" : ""}" data-serr-slot="${b.start}" data-slot-end="${b.end}" x="${x.toFixed(1)}" y="${head - 16}" width="${bw.toFixed(1)}" height="${H - head + 14}" rx="4" tabindex="0" role="button" aria-label="${this.esc(say)}"${d.level === "day" ? ` aria-pressed="${Boolean(picked)}"` : ""}><title>${this.esc(say)}</title></rect>` : "";
      return `${picked ? `<rect class="picked" x="${x.toFixed(1)}" y="${head - 16}" width="${bw.toFixed(1)}" height="${H - foot - head + 16}" rx="4"/>` : ""}${shape}${note}${tick}${hit}`;
    }).join("");
    const key = (cls, words) => `<span><i class="${cls}"></i>${this.esc(words)}</span>`;
    const legend = `<div class="usagekey">${key("use", this.t(measure ? "serrLegendRange" : "serrLegendUse", { unit: unit || "–" }))}${label ? key("bad", this.t("serrLegendWrong")) + key("good", this.t("serrLegendRight")) : ""}<span class="usagehint">${this.t(d.level === "day" ? "serrTipPick" : "serrTipOpen")}</span></div>`;
    return `<svg class="usagechart" viewBox="0 0 ${W} ${H}" role="group" aria-label="${this.esc(this.t(measure ? "serrLegendRange" : "serrLegendUse", { unit: unit || "–" }))}">${grid}${drawn}</svg>${legend}`;
  }

  readingChart() {
    const su = this.su, d = su.data, points = su.line || [];
    if (points.length < 2) return `<div class="emptymsg info">${this.t("rangeNoData")}</div>`;
    const w = 1000, h = 220, ys = points.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), x0 = points[0][0], x1 = points.at(-1)[0];
    const line = points.map(p => `${(((p[0] - x0) / Math.max(1, x1 - x0)) * w).toFixed(1)},${(h - 4 - ((p[1] - y0) / Math.max(1e-9, y1 - y0)) * (h - 8)).toFixed(1)}`).join(" ");
    const grid = [1, 2, 3].map(k => `<line class="grid" x1="0" x2="${w}" y1="${(k * h) / 4}" y2="${(k * h) / 4}"/>`).join("");
    const f = this.sensorFindings()[su.finding];
    return `<div class="chartaxes wide"><span class="chartY"><span>${this.esc(this.serrNum(y1, d.unit))}</span><span>${this.esc(this.serrNum(y0, d.unit))}</span></span><svg class="rangechart" role="img" aria-label="${this.esc(this.t("serrReading"))}" viewBox="0 0 ${w} ${h}" width="100%" height="200" preserveAspectRatio="none">${grid}<polyline fill="none" stroke="var(--hk-blue)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" points="${line}"/></svg><span class="chartX"><span>${this.esc(this.serrDate(x0, { dateStyle: "medium" }))}</span><span>${this.esc(this.serrDate(x1, { dateStyle: "medium" }))}</span></span></div>${f?.type === "jump" ? `<p class="factnote">${this.t("serrReadingFine")}</p>` : ""}`;
  }

  // ---------------------------------------------------------------- the page of one sensor

  sensorNote() {
    const check = this.su.check, f = this.sensorFindings()[this.su.finding], unit = this.su.check?.item?.unit || "";
    const note = (tone, head, text) => `<div class="notice ${tone}" role="status"><ha-icon icon="mdi:${tone === "warn" ? "alert-outline" : "information-outline"}"></ha-icon><span><strong>${this.esc(head)}</strong><br>${this.esc(text)}</span></div>`;
    if (check?.error) return this.notice("err", check.error);
    if (check?.busy) return note("info", this.t("counterNotChecked"), this.t("serrBusyWhy"));
    if (!check) return "";
    if (f) {
      const v = this.serrValues(f), type = { jump: "Jump", dip: "Dip" }[f.type] || "Spike";
      return note("warn", this.t(`serrNote${type}`, { when: this.serrSpan(f), was: this.serrNum(v.was, unit), right: this.serrNum(v.right, unit) }), this.t(`serrNote${type}Why`));
    }
    if (check.item) return "";
    const key = check.hidden ? "serrNoteHidden" : check.unchecked ? "serrNoteUnchecked" : check.cycle ? "serrNoteCycle" : "serrNoteNone";
    return note("info", this.t(key), this.t(`${key}Why`));
  }

  usageNav() {
    const su = this.su, d = su.data, order = ["year", "month", "day"], at = order.indexOf(d.level);
    const label = level => (level === "day" ? this.serrPeriod("day", d.start, d.end) : level === "month" ? this.serrDate(d.start, { month: "long" }) : this.serrPeriod("year", d.start, d.end));
    const steps = order.slice(0, at + 1).map((level, i) => (i === at ? `<strong aria-current="true">${this.esc(label(level))}</strong>` : `<button type="button" class="link" data-serr-level="${level}">${this.esc(label(level))}</button>`)).join('<span aria-hidden="true">›</span>');
    const move = (name, icon, ts, on) => `<button type="button" class="iconbtn" data-serr-move="${name}" data-serr-at="${ts}" aria-label="${this.esc(this.t(name === "prev" ? "serrPrev" : "serrNext"))}" title="${this.esc(this.t(name === "prev" ? "serrPrev" : "serrNext"))}" ${on ? "" : "disabled"}><ha-icon icon="mdi:chevron-${icon}"></ha-icon></button>`;
    const modes = d.kind === "measurement" ? "" : `<div class="seg" role="group" aria-label="${this.esc(this.t("serrShow"))}">${[["use", "serrShowUse"], ["reading", "serrReading"]].map(([id, key]) => `<button type="button" class="chip${su.show === id ? " active" : ""}" aria-pressed="${su.show === id}" data-serr-show="${id}">${this.t(key)}</button>`).join("")}</div>`;
    return `<div class="usagenav"><nav aria-label="${this.esc(this.t("serrPeriod"))}">${move("prev", "left", d.start - 1, d.first !== null && d.first < d.start)}${steps}${move("next", "right", d.end, d.last !== null && d.last >= d.end)}</nav>${modes}</div>`;
  }

  // What the picked repair changes, or why it cannot run.
  sensorEffect() {
    const su = this.su, fix = su.data?.fix, unit = su.data?.unit || "";
    if (!fix) return su.whole || this.rangeNow() ? "" : `<p class="factnote">${this.t(this.rangeFrom && this.rangeTo ? "rangeNeedInput" : "serrNoneYet")}</p>`;
    const picked = su.hand ? `<p class="factnote">${this.esc(this.t("serrPicked", { when: this.serrWhen(this.rangeNow()?.from ?? 0, (this.rangeNow()?.to ?? 0) + 1) }))}</p>` : "";
    if (fix.error) return `${picked}${this.notice(NOTHING_REASONS.includes(fix.error) ? "info" : "warn", this.t(`reason_${fix.error}`))}`;
    const together = su.whole && fix.findings > 1 ? `<p class="factnote">${this.t("serrWhole", { count: this.formatNumber(fix.findings) })}</p>` : "";
    // Old 5-minute rows are gone as a matter of course; only a gap in the hourly rows matters here.
    const lost = fix.skipped?.long_term?.length || 0, skipped = lost ? this.tCount("counterSkipped", lost, { table: this.t("counterTable_long_term") }) : "";
    const empty = skipped ? `<p class="factnote">${this.esc(skipped)}</p>` : !fix.effect?.length ? `<p class="factnote">${this.t(su.data.kind === "measurement" ? "serrNoExtreme" : "serrNoImpact")}</p>` : "";
    return `<h3 class="usagehd">${this.t("serrChanges")}</h3>${picked}${this.effectTiles(fix, unit, su.data.kind)}${empty}${together}`;
  }

  // Which data there is of the sensor, how far back, and what the picked repair does to each kind.
  sensorData() {
    const su = this.su, d = su.data, fix = d.fix && !d.fix.error ? d.fix : null, counts = fix?.counts || {}, range = su.whole ? null : this.rangeNow();
    if (!d.since) return "";
    const what = !fix ? "serrDoNone" : d.kind === "measurement" ? "serrDoMeasure" : fix.reading ? "serrDoReading" : "serrDoSum";
    const change = kind => {
      if (!fix) return "–";
      const parts = [[counts[kind], "serrDataRows"], [counts[`tail_${kind}`], "serrDataSums"]].filter(([n]) => n).map(([n, key]) => this.tCount(key, n));
      return this.esc(parts.join(", ") || this.t(range && (d.since[kind] ?? Infinity) > range.to ? "serrDataGone" : "serrDataSame"));
    };
    const table = this.sysList("counterdata", ["long_term", "short_term", "states"].map((kind, order) => ({ kind, order })), {
      sort: "order", empty: "serrNone", bare: true, sorts: [{ key: "order", get: i => i.order }], text: i => i.kind, tie: i => i.kind,
      columns: [
        { key: "kind", label: "serrDataKind", sortable: false, cell: i => `<strong>${this.t(`serrData_${i.kind}`)}</strong><small class="u-dim u-block">${this.t(`serrDataHint_${i.kind}`)}</small>` },
        { key: "since", label: "serrDataSince", sortable: false, cell: i => (d.since[i.kind] ? this.esc(this.serrDate(d.since[i.kind], { day: "2-digit", month: "2-digit", year: "numeric" })) : this.t("serrDataNone")) },
        { key: "change", label: "serrDataFix", sortable: false, cell: i => change(i.kind) },
      ],
    });
    return this.fold("serr_data", { title: this.t("serrData"), sub: this.t(what) }, table, false);
  }

  sensorCard() {
    const su = this.su, d = su.data, list = this.sensorFindings(), item = su.check?.item;
    const name = item?.name || this.findObject(`entity:${su.id}`)?.name || su.id;
    const kinds = [...new Set(list.map(f => f.type))];
    const pills = kinds.map(k => `<span class="pill warn">${this.t(`serrType_${k}`)}</span>`).join(" ") || (su.check && !su.check.busy && !su.check.error ? `<span class="pill mute">${this.t("serrNoFind")}</span>` : "");
    const head = `<div class="panelhead"><div><h2>${this.esc(name)} ${pills}</h2>${name !== su.id ? `<p>${this.idLine(this.idLink(su.id), su.id)}</p>` : ""}</div></div>`;
    // Several findings of one sensor: each opens in the chart.
    const which = list.length > 1 ? `<div class="seg" role="group" aria-label="${this.esc(this.t("serrColError"))}">${list.slice(0, SERR_CHIPS).map((f, i) => `<button type="button" class="chip${i === su.finding ? " active" : ""}" aria-pressed="${i === su.finding}" data-serr-find="${i}">${this.esc(`${this.serrPeriod("day", f.bad_first, f.bad_first + 1)} · ${this.t(`serrType_${f.type}`)}`)}</button>`).join("")}${list.length > SERR_CHIPS ? `<span class="factnote">${this.t("serrMore", { count: this.formatNumber(list.length - SERR_CHIPS) })}</span>` : ""}</div>` : "";
    const chart = !d ? (su.error ? this.notice("err", su.error) : this.skeleton("counterScanning")) : `${this.usageNav()}<div class="usagebox"${su.loading ? ' aria-busy="true"' : ""}>${su.error ? this.notice("err", su.error) : su.show === "reading" && d.kind !== "measurement" ? this.readingChart() : this.usageChart()}</div>${this.sensorEffect()}`;
    const mode = this.rangeMode || "hold", stamp = v => this.esc(v || "");
    const form = `<div class="setrow"><div><label for="hk-range-from">${this.t("rangeFrom")}</label></div><input id="hk-range-from" type="datetime-local" class="w260" data-range-from value="${stamp(this.rangeFrom)}"></div>
      <div class="setrow"><div><label for="hk-range-to">${this.t("rangeTo")}</label></div><input id="hk-range-to" type="datetime-local" class="w260" data-range-to value="${stamp(this.rangeTo)}"></div>
      <div class="setrow"><div><label for="hk-range-mode">${this.t("counterMode")}</label></div><select id="hk-range-mode" class="w460" data-range-mode>${["hold", "interpolate", "fixed"].map(m => `<option value="${m}" ${mode === m ? "selected" : ""}>${this.t(`rangeMode_${m}`)}</option>`).join("")}</select></div>
      ${mode === "fixed" ? `<div class="setrow"><div><label for="hk-range-fixed">${this.t("rangeFixed")}</label></div><input id="hk-range-fixed" type="text" inputmode="decimal" class="w160" data-range-fixed value="${stamp(this.rangeFixed)}"></div>` : ""}<p class="factnote pad">${this.t("rangeNote")}</p>`;
    const ready = d?.fix && !d.fix.error && !su.loading && !su.error;
    const foot = `<div class="setrow planfoot"><small class="u-m0">${this.t(ready || su.loading ? "serrFoot" : "serrFootPick")}</small><button class="btn primary" data-range-pick ${this.cleanupBusy ? 'disabled aria-busy="true"' : ready ? "" : "disabled"}>${this.cleanupBusy ? this.t("planCreating") : this.t("serrPreview")}</button></div>`;
    return `<div class="panel">${head}<div class="usagebody">${this.sensorNote()}${which}${chart}</div>${d ? this.sensorData() + this.fold("serr_adjust", { title: this.t("serrAdjust") }, form, mode === "fixed") : ""}${foot}</div>`;
  }

  sensorCrumbs() {
    return `<div class="crumbs"><button class="btn" data-serr-close><ha-icon icon="mdi:arrow-left"></ha-icon>${this.t("serrBack")}</button></div>`;
  }

  // ---------------------------------------------------------------- the list

  counterCard() {
    if (this.counterOpen && this.su) return this.sensorCard();
    this.ensureSensorWatch();
    const s = this.counterScan, items = s?.available ? s.items : [], ready = s?.available, w = this.sensorWatch;
    const total = this.serrTotal();
    const scan = this.counterLoading ? `<button class="btn" data-counter-cancel>${this.t("counterCancel")}</button>` : ready ? `<button class="btn" data-counter-scan><ha-icon icon="mdi:refresh"></ha-icon>${this.t("serrAgain")}</button>` : `<button class="btn primary" data-counter-scan>${this.t("counterScan")}</button>`;
    const head = `<div class="panelhead"><div><h2>${items.length ? this.t("serrFound", { count: this.formatNumber(total), sensors: this.formatNumber(items.length) }) : this.t("counterTitle")}</h2><p>${this.t(items.length ? "serrFoundHint" : "serrStartHint")}</p></div><div class="actions">${scan}</div></div>`;
    const go = w?.running, progress = go ? this.t(go.total ? "serrProgress" : "counterScanning", { done: this.formatNumber(go.done), total: this.formatNumber(go.total) }) : "";
    const when = progress || (ready && this.counterScanAt ? this.t("serrChecked", { when: this.relTime(new Date(this.counterScanAt).toISOString()), count: this.formatNumber(s.checked) }) : "");
    const bar = `<div class="toolbar serrbar"><small class="u-dim" role="status">${this.esc(when)}</small>${this.pickerBox("counter", this.t("serrPick"), `aria-label="${this.esc(this.t("serrPick"))}"`)}</div>`;
    let body = "";
    if (this.counterError) body = this.notice("err", this.counterError);
    if (s && !s.available) body += `<div class="emptymsg info">${this.t("counterNoRecorder")}</div>`;
    else if (s) { // the last result stays while a new check runs
      body += items.length ? this.serrTable(items) : `<div class="emptymsg info"><ha-icon icon="mdi:information-outline"></ha-icon><strong>${this.t("serrNone")}</strong>${this.t("serrNoneSub")}</div>`;
      if (s.cycles) body += `<p class="factnote pad">${this.esc(this.tCount("counterCycles", s.cycles))}</p>`;
      body += this.serrHidden(w?.hidden || []);
      this.serrSeen();
    } else if (this.counterLoading || (!w && !this.counterError)) body += this.skeleton("counterScanning");
    else if (!this.counterError) body = `<div class="emptymsg info"><ha-icon icon="mdi:magnify-scan"></ha-icon><strong>${this.t("counterNotChecked")}</strong>${this.t("counterNotCheckedSub")}</div>`;
    const weekly = w && w.available !== false ? `<label class="optswitch serrweekly"><input class="policyswitch" type="checkbox" role="switch" data-serr-weekly ${w.enabled ? "checked" : ""}><span><strong>${this.t("serrWeekly")}</strong><small>${this.t("serrWeeklyHint")}</small></span></label>` : "";
    const how = `<details class="howto"><summary>${this.t("serrHow")}</summary><ul>${["jump", "dip", "spike"].map(k => `<li><strong>${this.t(`serrType_${k}`)}:</strong> ${this.t(`serrHow_${k}`)}</li>`).join("")}<li>${this.t("serrHowBackup")}</li></ul></details>`;
    return `<div class="panel">${head}${bar}${body}${weekly}${how}</div>`;
  }

  // What the person took for no error, closed until asked for.
  serrHidden(items) {
    if (!items.length) return "";
    const list = this.sysList("counterhidden", items, {
      sort: "name", empty: "serrNone", bare: true, sorts: [{ key: "name", label: "counterColName", dir: "asc", get: i => i.name }], text: i => `${i.name} ${i.statistic_id}`, tie: i => i.statistic_id,
      columns: [
        { key: "name", label: "counterColName", dir: "asc", cell: i => this.nameCell(i.name, i.statistic_id) },
        { key: "count", label: "serrColError", sortable: false, cell: i => this.formatNumber(i.count) },
        { key: "menu", label: "rowMenu", menu: true, narrow: true, sortable: false, cell: i => this.rowMenuHtml([["mdi:eye-outline", "showFinding", `data-serr-unignore="${this.esc(i.statistic_id)}"`]]) },
      ],
    });
    return this.fold("serr_hidden", { title: this.t("serrHiddenTitle"), sub: this.t("serrHiddenHint"), count: this.formatNumber(items.length) }, list, false);
  }

  // All findings of the check; the tile, the menu and the list show the same number.
  serrTotal() { return (this.counterScan?.items || []).reduce((sum, i) => sum + i.findings.length, 0); }

  // One row per sensor with its worst finding.
  serrTable(items) {
    const worst = i => [...i.findings].sort((a, b) => (b.impact || 0) - (a.impact || 0))[0];
    const error = i => {
      const f = worst(i), unit = i.unit || "", v = this.serrValues(f), more = i.findings.length - 1;
      return `<span class="pill warn">${this.t(`serrType_${f.type}`)}</span><span class="serrwhat">${this.esc(this.t(f.type === "jump" ? "serrWhatJump" : "serrWhatValue", { was: this.serrNum(v.was, unit), right: this.serrNum(v.right, unit) }))}</span><small class="u-dim u-block">${this.esc(this.serrSpan(f))}${more ? ` · ${this.esc(this.t("serrMore", { count: this.formatNumber(more) }))}` : ""}</small>`;
    };
    const impact = i => {
      const e = worst(i).effect;
      if (!e) return "–"; // not worked out, or no change of the month
      const top = Math.max(Math.abs(e.before), Math.abs(e.after));
      const line = (v, cls) => `<span class="dbshare ${cls}">${this.sysShare(Math.abs(v), top)}<b>${this.esc(this.serrNum(v, i.unit))}</b></span>`;
      return `<div class="serrimpact"><small class="u-dim">${this.esc(this.serrEffectLabel(e))}</small>${line(e.before, "bad")}${line(e.after, "good")}</div>`;
    };
    return this.sysList("counterfound", items, {
      sort: "impact", dir: "desc", empty: "serrNone", cls: "counterfound",
      sorts: [{ key: "impact", label: "serrColImpact", dir: "desc", get: i => worst(i).impact || 0 }, { key: "name", label: "counterColName", dir: "asc", get: i => i.name }],
      filters: [{ name: "type", label: "serrColError", all: this.t("counterAllKinds"), options: ["jump", "dip", "spike"].filter(k => items.some(i => i.findings.some(f => f.type === k))).map(k => [k, this.t(`serrType_${k}`)]) }],
      filterFns: { type: (i, v) => i.findings.some(f => f.type === v) },
      text: i => `${i.name} ${i.statistic_id}`, tie: i => i.statistic_id,
      rowAttrs: i => `data-serr-open="${this.esc(i.statistic_id)}" tabindex="0" role="button" aria-label="${this.esc(`${this.t("serrOpen")}: ${i.name}`)}"`,
      columns: [
        { key: "name", label: "counterColName", dir: "asc", cell: i => `<div class="statcell"><span class="tile warn"><ha-icon icon="mdi:chart-line-variant"></ha-icon></span><div>${this.nameCell(i.name, i.statistic_id)}</div></div>` },
        { key: "error", label: "serrColError", sortable: false, cell: error },
        { key: "impact", label: "serrColImpact", dir: "desc", cell: impact },
        { key: "menu", label: "rowMenu", menu: true, narrow: true, sortable: false, cell: i => this.rowMenuHtml([["mdi:chart-bar", "serrOpen", `data-serr-open="${this.esc(i.statistic_id)}"`], ["mdi:eye-off-outline", "serrIgnore", `data-serr-ignore="${this.esc(i.statistic_id)}" data-name="${this.esc(i.name)}"`]]) },
      ],
    });
  }

  bindSensorErrors(root) {
    const all = (sel, fn) => root.querySelectorAll(sel).forEach(fn);
    const key = (el, go) => { el.onkeydown = ev => { if ((ev.key === "Enter" || ev.key === " ") && ev.target === el) { ev.preventDefault(); this._serrKey = true; go(); } }; };
    all("[data-counter-cancel]", el => { el.onclick = () => this.watchDo("stop"); });
    all("[data-counter-scan]", el => { el.onclick = () => this.watchDo("run"); });
    all("[data-serr-weekly]", el => { el.onchange = () => this.watchDo(el.checked ? "on" : "off"); });
    all("[data-serr-ignore]", el => { el.onclick = () => this.ignoreSensor(el.dataset.serrIgnore, el.dataset.name); });
    all("[data-serr-unignore]", el => { el.onclick = () => this.watchDo("unignore", el.dataset.serrUnignore); });
    all("[data-serr-open]", el => {
      const go = () => this.openSensor(el.dataset.serrOpen);
      el.onclick = ev => { const inner = ev?.target?.closest?.("button, a, summary, .menupop, [data-obj-link]"); if (inner && inner !== el && el.contains(inner)) return; go(); };
      if (el.localName === "tr") key(el, go);
    });
    all("[data-serr-close]", el => { el.onclick = () => this.closeSensor(); });
    all("[data-serr-find]", el => { el.onclick = () => this.pickFinding(Number(el.dataset.serrFind)); });
    all("[data-serr-level]", el => { el.onclick = () => this.goUsage(el.dataset.serrLevel, this.su.at); });
    all("[data-serr-move]", el => { el.onclick = () => this.goUsage(this.su.data.level, Number(el.dataset.serrAt)); });
    all("[data-serr-show]", el => { el.onclick = () => { this.su.show = el.dataset.serrShow; this.su.error = ""; if (this.su.show === "reading") this.loadReading(); else this.render(); }; });
    all("[data-serr-slot]", el => { const go = () => this.openSlot(Number(el.dataset.serrSlot), Number(el.dataset.slotEnd)); el.onclick = go; key(el, go); });
    all("[data-range-from],[data-range-to],[data-range-mode],[data-range-fixed]", el => { el.onchange = () => this.changeRange(root); });
    all("[data-range-pick]", el => { el.onclick = () => this.previewRepair(); });
  }
}
const SERR_POLL_MS = 2000, SERR_POLL_FAR_MS = 15000; // how often to ask how far a running check is: on the page, elsewhere
const SERR_CHIPS = 8; // findings of one sensor offered above the chart
Object.assign(TEXT.de, {
  serrFound: "Gefundene Fehler: {count} · Sensoren: {sensors}", serrFoundHint: "Wahrscheinlich falsche Werte, die Statistik oder Energie-Dashboard verfälschen. Die größte Auswirkung steht oben.",
  serrStartHint: "Sucht im letzten Jahr nach falschen Werten in Zählern und Messwerten. Liest nur; geändert wird erst nach Vorschau und Bestätigung.",
  serrNone: "Kein bekanntes Fehlermuster gefunden", serrNoneSub: "Sieht ein Wert trotzdem falsch aus, öffne den Sensor über das Suchfeld und wähl die Stunde im Diagramm.",
  serrAgain: "Erneut prüfen", serrChecked: "Geprüft {when} · Sensoren: {count}", serrProgress: "Wird geprüft: {done} von {total}", serrFailed: "Die Prüfung ist fehlgeschlagen ({error}).",
  serrTodo: "Neue Sensorfehler gefunden: {count}", serrTodo1: "Neuer Sensorfehler gefunden",
  serrWeekly: "Einmal pro Woche von selbst prüfen", serrWeeklyHint: "Liest nur, in kleinen Portionen mit Pausen, und wartet, solange der Recorder beschäftigt ist. Neue Funde stehen in der Übersicht unter Wartung, bis du diese Liste geöffnet hast.",
  serrPick: "Anderen Sensor ansehen …", serrColError: "Fehler", serrColImpact: "Auswirkung", serrMore: "{count} weitere",
  serrType_jump: "Sprung im Verbrauch", serrType_dip: "Kurz abgefallen", serrType_spike: "Ausreißer", serrNoFind: "Kein Fund",
  serrWhatJump: "{was} gezählt, richtig sind {right}", serrWhatValue: "{was} gemeldet statt etwa {right}",
  serrUse: "Verbrauch {period}", serrMax: "Höchstwert {period}", serrMin: "Tiefstwert {period}", serrNoImpact: "Der Verbrauch ändert sich nicht, nur die falschen Werte.", serrNoExtreme: "Höchst- und Tiefstwert des Tages bleiben gleich, nur die gewählten Werte ändern sich.",
  serrOpen: "Ansehen und bereinigen", serrBack: "Alle Funde",
  serrNoteJump: "{when}: {was} gezählt, der Zähler stieg aber nur um {right}.", serrNoteJumpWhy: "Vermutlich hat Home Assistant den ganzen Zählerstand als neuen Verbrauch gewertet, zum Beispiel nach einer Lücke oder einem kurzen Nullwert.",
  serrNoteDip: "{when}: Der Zähler fiel auf {was}, richtig wären etwa {right}.", serrNoteDipWhy: "Springt der Wert zurück, zählt Home Assistant den Unterschied meist als neuen Verbrauch.",
  serrNoteSpike: "{when}: {was} gemeldet statt etwa {right}.", serrNoteSpikeWhy: "Der Wert liegt weit außerhalb dessen, was der Sensor sonst meldet.",
  serrNoteNone: "Hier wurde kein bekanntes Fehlermuster gefunden.", serrNoteNoneWhy: "Geprüft wurde das letzte Jahr. Sieht ein Balken trotzdem falsch aus, klick ihn an und wähl die Stunde.",
  serrNoteCycle: "Dieser Zähler beginnt regelmäßig wieder bei null.", serrNoteCycleWhy: "Darum sucht Housekeeper hier nicht selbst nach Fehlern. Sieht ein Balken falsch aus, klick ihn an und wähl die Stunde.",
  serrBusyWhy: "Eine andere Abfrage läuft gerade. Das Diagramm kannst du trotzdem nutzen.",
  serrShow: "Anzeige", serrShowUse: "Verbrauch", serrReading: "Zählerstand", serrReadingFine: "Hier ist kein Fehler zu sehen: Der Zählerstand stimmt, nur der Verbrauch wurde falsch gezählt.",
  serrLegendUse: "Verbrauch in {unit}", serrLegendRange: "Tiefst- bis Höchstwert in {unit}", serrLegendWrong: "falsch", serrLegendRight: "nach der Korrektur", serrRight: "richtig: {value}",
  serrTipOpen: "Balken anklicken, um genauer hinzusehen", serrTipPick: "Stunde anklicken, um sie zu wählen; eine zweite erweitert den Zeitraum", serrPrev: "Früher", serrNext: "Später", serrPeriod: "Zeitraum",
  serrChanges: "Das ändert sich", serrPicked: "Gewählt: {when}", serrInstead: "statt {value}", serrSame: "bleibt gleich", serrFixed: "wird berichtigt", serrNoneYet: "Noch keine Stunde gewählt.",
  serrWhole: "Alle falschen Zählerstände dieses Sensors werden zusammen bereinigt: {count}.", serrAdjust: "Zeitraum und Ersatzwert anpassen",
  serrFoot: "Noch wird nichts geändert. Du siehst zuerst eine Vorschau.", serrFootPick: "Klick dich bis zur Stunde durch oder gib den Zeitraum von Hand an.", serrPreview: "Vorschau erstellen",
  serrHow: "Was wird geprüft, und was passiert beim Bereinigen?", serrHow_jump: "Home Assistant hat den ganzen Zählerstand als neuen Verbrauch gezählt, meist nach einer Lücke.",
  serrHow_dip: "Ein Zähler meldet vorübergehend zu wenig und kommt wieder zurück.", serrHow_spike: "Eine Temperatur oder ein Luftdruck liegt weit außerhalb des Üblichen, etwa 85 °C. Andere Messwerte wie Leistung schwanken von Natur aus und werden nicht geprüft.",
  serrData: "Welche Daten es gibt und was korrigiert wird", serrDoNone: "Wähl einen Zeitraum, dann steht hier, was geändert wird.", serrDoSum: "Der Zählerstand bleibt. Der zu viel gezählte Verbrauch wird ab dieser Stunde aus allen Summen abgezogen.",
  serrDoReading: "Die falschen Zählerstände werden durch den Ersatzwert ersetzt und die Summen danach berichtigt.", serrDoMeasure: "Die falschen Messwerte werden durch den Ersatzwert ersetzt.",
  serrDataKind: "Daten", serrDataSince: "Vorhanden ab", serrDataFix: "Korrektur", serrDataNone: "keine", serrDataRows: "{count} Werte", serrDataRows1: "1 Wert", serrDataSums: "{count} spätere Summen", serrDataSums1: "1 spätere Summe", serrDataSame: "nichts zu ändern", serrDataGone: "Zeitraum schon gelöscht",
  serrData_long_term: "Langzeitstatistik", serrData_short_term: "Kurzzeitstatistik", serrData_states: "Rohwerte", serrDataHint_long_term: "Ein Wert pro Stunde. Bleibt dauerhaft; daraus kommen das Energie-Dashboard und die Monatswerte.", serrDataHint_short_term: "Ein Wert alle 5 Minuten. Home Assistant löscht sie nach einigen Tagen.", serrDataHint_states: "Jede einzelne Meldung des Sensors, wie im Verlauf. Home Assistant löscht sie nach einigen Tagen.",
  serrIgnore: "Kein Fehler", serrIgnored: "„{name}“ gilt nicht mehr als Fehler. Spätere Funde werden wieder gemeldet.", serrHiddenTitle: "Als „kein Fehler“ markiert", serrHiddenHint: "Diese Funde zählen nicht mit. Ein späterer Fehler desselben Sensors erscheint wieder oben.",
  serrNoteHidden: "Was hier gefunden wurde, hast du als „kein Fehler“ markiert.", serrNoteHiddenWhy: "In der Liste kannst du es wieder einblenden. Das Diagramm kannst du trotzdem nutzen.",
  serrNoteUnchecked: "Dieser Sensor wird nicht von selbst geprüft.", serrNoteUncheckedWhy: "Geprüft werden Zähler, Temperatur und Luftdruck. Sieht ein Balken falsch aus, klick ihn an und wähl die Stunde.",
  serrHowBackup: "Vor jedem Schreiben entsteht ein Backup. Die alten Werte bleiben im Journal und lassen sich zurückspielen, solange niemand die Zeilen danach verändert.",
});
Object.assign(TEXT.en, {
  serrFound: "Errors found: {count} · Sensors: {sensors}", serrFoundHint: "Values that are probably wrong and distort the statistics or the Energy dashboard. The largest effect comes first.",
  serrStartHint: "Looks for wrong values in counters and measurements over the last year. Only reads; nothing changes before a preview and your confirmation.",
  serrNone: "No known error pattern found", serrNoneSub: "If a value still looks wrong, open the sensor with the search field and pick the hour in the chart.",
  serrAgain: "Check again", serrChecked: "Checked {when} · Sensors: {count}", serrProgress: "Checking: {done} of {total}", serrFailed: "The check failed ({error}).",
  serrTodo: "New sensor errors found: {count}", serrTodo1: "New sensor error found",
  serrWeekly: "Check once a week automatically", serrWeeklyHint: "Only reads, in small portions with breaks, and waits while the recorder is busy. New findings appear in the overview under Maintenance until you have opened this list.",
  serrPick: "Look at another sensor …", serrColError: "Error", serrColImpact: "Effect", serrMore: "{count} more",
  serrType_jump: "Jump in consumption", serrType_dip: "Dropped briefly", serrType_spike: "Outlier", serrNoFind: "Nothing found",
  serrWhatJump: "{was} counted, {right} is right", serrWhatValue: "{was} reported instead of about {right}",
  serrUse: "Consumption {period}", serrMax: "Highest value {period}", serrMin: "Lowest value {period}", serrNoImpact: "The consumption stays the same, only the wrong values change.", serrNoExtreme: "The highest and lowest value of the day stay the same, only the picked values change.",
  serrOpen: "View and clean up", serrBack: "All findings",
  serrNoteJump: "{when}: {was} counted, but the counter only rose by {right}.", serrNoteJumpWhy: "Home Assistant probably took the whole reading for new consumption, for example after a gap or a short zero.",
  serrNoteDip: "{when}: the counter fell to {was}, about {right} would be right.", serrNoteDipWhy: "When the value jumps back, Home Assistant usually counts the difference as new consumption.",
  serrNoteSpike: "{when}: {was} reported instead of about {right}.", serrNoteSpikeWhy: "The value is far outside what the sensor usually reports.",
  serrNoteNone: "No known error pattern was found here.", serrNoteNoneWhy: "The last year was checked. If a bar still looks wrong, click it and pick the hour.",
  serrNoteCycle: "This counter starts again at zero regularly.", serrNoteCycleWhy: "That is why Housekeeper does not look for errors here by itself. If a bar looks wrong, click it and pick the hour.",
  serrBusyWhy: "Another query is running. You can use the chart anyway.",
  serrShow: "Show", serrShowUse: "Consumption", serrReading: "Reading", serrReadingFine: "There is no error to see here: the reading is right, only the consumption was counted wrong.",
  serrLegendUse: "Consumption in {unit}", serrLegendRange: "Lowest to highest value in {unit}", serrLegendWrong: "wrong", serrLegendRight: "after the correction", serrRight: "right: {value}",
  serrTipOpen: "Click a bar for a closer look", serrTipPick: "Click an hour to pick it; a second one widens the period", serrPrev: "Earlier", serrNext: "Later", serrPeriod: "Period",
  serrChanges: "What changes", serrPicked: "Picked: {when}", serrInstead: "instead of {value}", serrSame: "stays the same", serrFixed: "is corrected", serrNoneYet: "No hour picked yet.",
  serrWhole: "All wrong readings of this counter are cleaned up together: {count}.", serrAdjust: "Adjust period and replacement",
  serrFoot: "Nothing changes yet. You see a preview first.", serrFootPick: "Click down to the hour or enter the period by hand.", serrPreview: "Create preview",
  serrHow: "What is checked, and what happens when cleaning up?", serrHow_jump: "Home Assistant counted the whole reading as new consumption, mostly after a gap.",
  serrHow_dip: "A counter reports too little for a while and comes back.", serrHow_spike: "A temperature or an air pressure is far outside the usual, 85 °C for example. Other measurements such as power vary by nature and are not checked.",
  serrData: "Which data there is and what is corrected", serrDoNone: "Pick a period, then you see here what changes.", serrDoSum: "The reading stays. The consumption counted too much is taken off all sums from this hour on.",
  serrDoReading: "The wrong readings are replaced and the sums after them corrected.", serrDoMeasure: "The wrong measurements are replaced.",
  serrDataKind: "Data", serrDataSince: "Available from", serrDataFix: "Correction", serrDataNone: "none", serrDataRows: "{count} values", serrDataRows1: "1 value", serrDataSums: "{count} later sums", serrDataSums1: "1 later sum", serrDataSame: "nothing to change", serrDataGone: "period already deleted",
  serrData_long_term: "Long-term statistics", serrData_short_term: "Short-term statistics", serrData_states: "Raw values", serrDataHint_long_term: "One value per hour. Kept for good; the Energy dashboard and the monthly values come from it.", serrDataHint_short_term: "One value every 5 minutes. Home Assistant deletes them after some days.", serrDataHint_states: "Every single report of the sensor, as in the history. Home Assistant deletes them after some days.",
  serrIgnore: "Not an error", serrIgnored: "“{name}” no longer counts as an error. Later findings are reported again.", serrHiddenTitle: "Marked as not an error", serrHiddenHint: "These findings do not count. A later error of the same sensor appears above again.",
  serrNoteHidden: "You marked what was found here as not an error.", serrNoteHiddenWhy: "You can show it again in the list. You can use the chart anyway.",
  serrNoteUnchecked: "This sensor is not checked automatically.", serrNoteUncheckedWhy: "Counters, temperature and air pressure are checked. If a bar looks wrong, click it and pick the hour.",
  serrHowBackup: "A backup is created before every write. The old values stay in the journal and can be put back as long as nobody changes the rows afterwards.",
});
