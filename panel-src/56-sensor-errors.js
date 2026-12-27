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
    if (!polled || this.view === "overview" || (this.view === "repair" && !this.su && (this.repairTask === "repair_counter" || (!this.repairTask && !this.isClassic())))) this.render();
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
    // The list is about the last year; what is older shows only here.
    const recent = (item?.findings || []).filter(f => !f.old);
    if (this.counterScan?.available) this.counterScan = { ...this.counterScan, items: [...this.counterScan.items.filter(i => i.statistic_id !== id), ...(recent.length ? [{ ...item, findings: recent }] : [])] };
    return { item, cycle: (found.cycles || []).includes(id), hidden: found.hidden, unchecked: found.checked === 0 };
  }

  // The sensors a plan repaired. The journal lists them; a plan that has just run only has its actions.
  repairedBy(plan) {
    if (!plan.actions) return plan.repaired || [];
    return [...new Set(plan.actions.filter(a => REPAIR_KINDS.includes(a.kind) && a.result?.state === "done").map(a => a.object_id))];
  }

  // A repair or its undo changed what the page shows: the sensors of those plans are checked again. The journal tells.
  // A sensor that was just repaired is closed and leaves the list; it comes back only with what is still wrong.
  followRepairs() {
    if (!this.journal) return;
    const now = new Map(this.journal.map(p => [p.plan_id, [...this.repairedBy(p)].sort().join()]).filter(([, ids]) => ids));
    const old = this._serrPlans; this._serrPlans = now;
    if (!old) return;
    const ids = new Set(), fixed = new Set(), list = text => (text || "").split(",").filter(Boolean);
    for (const key of new Set([...old.keys(), ...now.keys()])) {
      if (old.get(key) === now.get(key)) continue;
      const was = list(old.get(key)), is = list(now.get(key));
      [...was, ...is].forEach(id => ids.add(id)); is.filter(id => !was.includes(id)).forEach(id => fixed.add(id));
    }
    if (fixed.has(this.counterOpen)) { this.counterOpen = ""; this.su = null; }
    if (fixed.size && this.counterScan?.items) this.counterScan = { ...this.counterScan, items: this.counterScan.items.filter(i => !fixed.has(i.statistic_id)) };
    if (ids.size) this.defer(() => this.recheckSensors([...ids]), 0);
  }

  async recheckSensors(ids) {
    const open = ids.includes(this.counterOpen);
    if (this.counterScan) for (const id of ids) if (id !== this.counterOpen) { try { await this.checkSensor(id, true); } catch (_) { /* the list keeps its old line until the next check */ } }
    if (open) await this.openSensor(this.counterOpen, true); else this.render();
  }

  // ---------------------------------------------------------------- one sensor

  // Opens a sensor at what was found. The list knows the last year, so the whole recording is checked here.
  async openSensor(id, refresh = false) {
    // In the new form the sensor stands in the place of the list, and the way back leads to its entry.
    if (!this.isClassic()) { this.repairTask = "repair_counter"; if (this.counterScan?.items?.some(i => i.statistic_id === id)) this.wlOpen = `s:${id}`; }
    this.counterOpen = id; this.counterId = ""; this.counterRangeReq = null; this.cleanupError = "";
    const known = (this.counterScan?.items || []).find(i => i.statistic_id === id);
    const su = this.su = { id, check: null, finding: -1, whole: false, hand: false, level: "year", at: Date.now() / 1000, until: null, show: "", data: null, facts: null, about: null, loading: true, error: "", run: 0 };
    this.rangeFrom = this.rangeTo = this.rangeFixed = ""; this.rangeSel = null; this.rangeMode = "hold";
    this.render();
    try { su.check = { ...await this.checkSensor(id, refresh), full: true }; } catch (err) { su.check = { error: this.errText(err) }; }
    if (this.su !== su) return; // another sensor was opened, or this one closed
    if (known && !refresh && (su.check.busy || su.check.error)) su.check = { item: known };
    if (this.sensorFindings().length) this.showFindings(); else this.loadUsage();
  }

  // Back in the list, the row one came from has the focus again.
  closeSensor() {
    const id = this.counterOpen, root = this.shadowRoot;
    this.counterOpen = ""; this.su = null; this.cleanupError = ""; if (!this.isClassic()) this.repairTask = null; this.render();
    if (!this.isClassic()) { ([...(root?.querySelectorAll?.("[data-wl-open]") || [])].find(el => el.dataset.wlOpen === `s:${id}`) || root?.querySelector?.(".fxdet h2, .serrother > summary"))?.focus?.({ preventScroll: true }); return; }
    ([...(root?.querySelectorAll?.("tr[data-serr-open]") || [])].find(el => el.dataset.serrOpen === id) || root?.querySelector?.(".serrother > summary"))?.focus?.({ preventScroll: true });
  }

  // The findings of the open sensor in the order of time, as they are numbered.
  sensorFindings() { return [...(this.su?.check?.item?.findings || [])].sort((a, b) => a.bad_first - b.bad_first); }

  serrMeasure() { return this.su?.check?.item?.kind === "measurement"; }

  // Several findings that are not all short dips are repaired one by one.
  serrAll() { return !this.su.hand && this.su.finding < 0 && this.sensorFindings().length > 1; }

  // The period the findings affect. An outlier is wrong in its hour only: its day, or the months from the first to
  // the last. A wrong counter stays in every total up to today: from the month before it until now.
  showFindings() {
    const su = this.su, list = this.sensorFindings(), measure = this.serrMeasure(), first = list[0].bad_first;
    if (measure && list.length === 1) { this.pickFinding(0); return; }
    if (list.length === 1) this.selectFinding(0);
    else {
      Object.assign(su, { finding: -1, hand: false }); su.whole = this.repairsWhole();
      this.rangeFrom = this.rangeTo = ""; this.rangeSel = null;
      if (this.rangeMode === "fixed") this.rangeMode = "hold";
    }
    const month = this.zoneTime(`${this.zoneStamp(first).slice(0, 8)}01T00:00`);
    Object.assign(su, { spot: null, level: "span", at: measure ? first : month - 1, until: measure ? list.at(-1).bad_last : Date.now() / 1000 });
    this.loadUsage();
  }

  setRange(from, to) { this.rangeSel = { from, to }; this.rangeFrom = this.zoneStamp(from); this.rangeTo = this.zoneStamp(to); }

  // Wrong readings of a counter are repaired together, a jump or an outlier by its own period.
  repairsWhole() {
    const list = this.sensorFindings(), f = list[this.su.finding];
    return list.length > 0 && !this.serrMeasure() && (f ? f.type !== "jump" : list.every(x => x.type !== "jump"));
  }

  selectFinding(index) {
    const f = this.sensorFindings()[index], su = this.su;
    this.setRange(f.suggest.from, f.suggest.to);
    Object.assign(su, { finding: index, hand: false }); su.whole = this.repairsWhole();
    if (su.whole && this.rangeMode === "fixed") this.rangeMode = "hold";
  }

  pickFinding(index) {
    const f = this.sensorFindings()[index];
    if (!f || !this.su) return;
    this.selectFinding(index); this.goUsage("day", f.bad_first);
  }

  // The first hour picks it, a second one widens the period to it, one inside starts again.
  pickHour(start, end) {
    const su = this.su, sel = this.rangeSpan() || this.rangeSel, to = end - 1;
    const widen = su.hand && sel && (start > sel.to || to < sel.from);
    this.setRange(widen ? Math.min(sel.from, start) : start, widen ? Math.max(sel.to, to) : to);
    Object.assign(su, { hand: true, whole: false });
    this.loadUsage();
  }

  // The period as numbers. The fields hold minutes; while they still say what was picked, its exact seconds count.
  rangeSpan() {
    const read = (text, exact) => (exact !== undefined && this.zoneStamp(exact) === text ? exact : this.zoneTime(text));
    const from = read(this.rangeFrom, this.rangeSel?.from), to = read(this.rangeTo, this.rangeSel?.to);
    return from < to ? { from, to } : null;
  }

  // The same, once everything a repair needs is there.
  rangeNow() {
    const { from, to } = this.rangeSpan() || {};
    const mode = this.rangeMode || "hold", text = String(this.rangeFixed ?? "").trim().replace(",", "."), fixed = Number(text);
    if (!(from < to) || (mode === "fixed" && (!text || !Number.isFinite(fixed)))) return null;
    return { from, to, ...(mode === "fixed" ? { fixed } : {}) };
  }

  // What the request says about the repair: one period, all short dips, or everything found corrected at once.
  usageRepair() {
    const su = this.su, list = this.sensorFindings();
    if (su.whole) return { whole: true };
    if (this.serrAll()) return { whole: list.some(f => f.type !== "jump") && !this.serrMeasure(), several: list.filter(f => f.type === "jump" || this.serrMeasure()).slice(-SERR_SEVERAL).map(f => ({ from: f.suggest.from, to: f.suggest.to })) };
    const range = this.rangeNow();
    return range ? { range } : {};
  }

  async loadUsage() {
    const su = this.su; if (!su) return;
    const run = ++su.run, f = this.sensorFindings()[su.finding], near = su.hand ? this.rangeNow() : f && { from: f.gap && f.gap <= SERR_GAP ? f.suggest.from : f.bad_first, to: f.bad_last };
    su.loading = true; su.error = ""; this.render();
    try {
      const found = await this._hass.callWS({ type: "ha_housekeeper/sensor_usage", statistic_id: su.id, level: su.level, at: su.at, mode: this.rangeMode || "hold", ...(su.level === "span" ? { until: su.until } : {}), ...(near ? { near: { from: near.from, to: near.to } } : {}), ...(su.facts ? {} : { facts: true }), ...this.usageRepair() });
      if (this.su !== su || run !== su.run) return;
      su.about = found.about || su.about;
      if (found.error) su.error = this.t(`reason_${found.error}`); else { su.data = found; su.facts = found.facts || su.facts; }
    } catch (err) { if (this.su !== su || run !== su.run) return; su.error = this.errText(err); }
    su.loading = false; this.render(); this.focusSlot();
  }

  // Down into a bar, or up and sideways; the picked period stays.
  goUsage(level, at, spot = null) {
    const su = this.su; if (!su) return;
    Object.assign(su, { level, at, spot }); this.loadUsage();
  }

  openSlot(start, end) {
    // Until the answer is there the old bars are still shown: a second click would read a day as an hour.
    const su = this.su;
    if (!su?.data || su.loading) { this._serrKey = false; return; }
    const next = { span: "month", year: "month", month: "day" }[su.data.level], at = this.sensorFindings().findIndex(f => f.bad_first < end && f.bad_last >= start);
    if (next !== "month" && at >= 0 && !su.hand && (next || at !== su.finding)) { this.pickFinding(at); return; }
    // The hour of the picked finding is picked already, with the period that suits it.
    if (!next && at >= 0 && !su.hand) { this._serrKey = false; return; }
    if (next) this.goUsage(next, start); else { this._serrKey = false; this.pickHour(start, end); }
  }

  // On the phone a bar is too narrow for a finger: a tap only points at it, and the row below the chart steps on and
  // opens or picks it. It starts at what is picked, else at the finding, else at the newest value.
  spotSlot() {
    const su = this.su, list = this.sensorFindings(), slots = su.data.slots.filter(s => s[2] !== null), at = t => slots.find(([a, b]) => t >= a && t < b);
    return at(su.spot) || (su.hand && at(this.rangeSpan()?.from)) || at(list[su.finding]?.bad_first) || slots.find(([a, b]) => list.some(f => f.bad_first < b && f.bad_last >= a)) || slots.at(-1);
  }

  // What the button does with it, in the words of openSlot and pickHour; without the second value there is nothing to do.
  spotAction(start, end) {
    const su = this.su, level = su.data.level, range = su.whole && !su.hand ? null : this.rangeSpan();
    if (level !== "day") return [level === "month" ? "serrGoDay" : "serrGoMonth", true];
    const at = su.hand ? -1 : this.sensorFindings().findIndex(f => f.bad_first < end && f.bad_last >= start);
    if (at >= 0) return at === su.finding ? ["serrGoHere", false] : ["serrGoHour", true];
    if (!range || end <= range.from || start >= range.to) return [su.hand && range ? "serrGoWiden" : "serrGoHour", true];
    return su.hand && range.from === start && range.to === end - 1 ? ["serrGoHere", false] : ["serrGoOnly", true];
  }

  // said: what each slot with a value shows, as [start, end, name, value].
  spotBar(said) {
    const spot = this.spotSlot(), i = said.findIndex(s => s[0] === spot?.[0]);
    if (i < 0) return "";
    const [start, end, name, value] = said[i], [key, can] = this.spotAction(start, end), off = on => (on ? "" : ' aria-disabled="true"');
    const step = (way, icon, words, to) => `<button type="button" class="iconbtn" data-serr-step="${way}" data-serr-to="${to?.[0] ?? ""}" aria-label="${this.esc(this.t(words))}"${off(to)}><ha-icon icon="mdi:chevron-${icon}"></ha-icon></button>`;
    return `<div class="serrspot">${step("prev", "left", "serrPrevValue", said[i - 1])}<span><b>${this.esc(name)}</b><small>${this.esc(value)}</small></span>${step("next", "right", "serrNextValue", said[i + 1])}<button type="button" class="btn" data-serr-go="${start}" data-slot-end="${end}"${off(can && !this.su.loading)}>${this.t(key)}</button></div>`;
  }

  // The area of one slot: on the phone it only shows where one is, the row below does the rest.
  slotHit(cls, start, end, box, say, picked, title = "") {
    if (this.fcPhone()) return `<rect class="hit${this.spotSlot()?.[0] === start ? " on" : ""}" data-serr-spot="${start}" ${box} rx="4" aria-hidden="true"/>`;
    return `<rect class="hit${cls}" data-serr-slot="${start}" data-slot-end="${end}" ${box} rx="4" tabindex="0" role="button" aria-label="${this.esc(say)}"${this.su.data.level === "day" ? ` aria-pressed="${Boolean(picked)}"` : ""}>${title}</rect>`;
  }

  tapChart(svg, ev) {
    const mid = el => { const r = el.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - ev.clientX); }, hits = [...svg.querySelectorAll("[data-serr-spot]")];
    if (hits.length) this.pointAt(Number(hits.reduce((a, b) => (mid(b) < mid(a) ? b : a)).dataset.serrSpot));
  }

  pointAt(start) { this.su.spot = start; this.render(); }

  // Whoever went down with the keyboard goes on in the new chart: at the wrong bar, else at the first.
  focusSlot() {
    if (!this._serrKey) return;
    this._serrKey = false;
    const root = this.shadowRoot;
    (root?.querySelector?.("[data-serr-slot].off") || root?.querySelector?.("[data-serr-slot]") || root?.querySelector?.("[data-serr-close]"))?.focus?.({ preventScroll: true });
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
    if (moved) su.hand = true;
    su.whole = !su.hand && this.rangeMode !== "fixed" && this.repairsWhole();
    this.loadUsage();
  }

  // A fixed value was chosen, but there is no number yet.
  fixedMissing() { const text = String(this.rangeFixed ?? "").trim().replace(",", "."); return this.rangeMode === "fixed" && (!text || !Number.isFinite(Number(text))); }

  // The foot says what is still missing, or that nothing changes yet.
  sensorFoot(ready) {
    const su = this.su, fix = su.data?.fix;
    if (ready || su.loading) return this.t("serrFoot");
    if (su.error || !su.data) return this.t("serrFootData");
    if (fix?.each) return this.t("serrFootFind");
    if (fix?.error) return this.t(`reason_${fix.error}`);
    if (this.rangeFrom && this.rangeTo) return this.t(this.fixedMissing() ? "serrFootFixed" : "rangeNeedInput");
    return this.t(this.sensorFindings().length > 1 ? "serrFootFind" : "serrFootPick");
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
  effectTiles(found, unit, kind = "counter", extra = null) {
    const list = found?.effect || [];
    if (!list.length && found?.reading === undefined) return "";
    const tiles = list.map(e => ({ label: e.period === "max" || e.period === "min" ? this.serrEffectLabel(e) : this.serrPeriod(e.period, e.start, e.end), value: this.esc(this.serrNum(e.after, unit)), sub: this.esc(this.t("serrInstead", { value: this.serrNum(e.before, unit) })), tone: "ok" }));
    if (extra) tiles.push(extra);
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

  serrSlotLabel(level, start) { return level === "span" && !this.fcPhone() && Number(this.zoneStamp(start).slice(5, 7)) === 1 ? this.serrDate(start, { month: "short", year: "2-digit" }) : level === "year" || level === "span" ? this.serrDate(start, { month: "short" }) : level === "month" ? this.serrDate(start, { day: "numeric" }) : this.serrDate(start, { hour: "numeric", hourCycle: "h23" }).replace(/[^\d]/g, ""); }

  serrSlotName(level, start, end) { return this.serrPeriod({ span: "month", year: "month", month: "day" }[level] || "range", start, end); }

  // Every how many labels below the chart one has room.
  serrEvery(n, phone) { return phone ? (n > 13 ? Math.ceil(n / 7) : 1) : n > 25 ? Math.ceil(n / 16) : 1; }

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
    const extra = label ? 20 : 0, W = phone ? 360 : 1000, H = (phone ? 170 : 184) + extra, left = phone ? 52 : 64, foot = 24, head = 18 + extra, bw = (W - left) / bars.length;
    const y = v => H - foot - ((v - from) / (to - from)) * (H - foot - head);
    const text = v => (measure && Array.isArray(v) ? `${this.serrNum(v[0])} – ${this.serrNum(v[1], unit)}` : this.serrNum(v, unit));
    const every = this.serrEvery(bars.length, phone);
    const range = su.whole ? null : this.rangeNow();
    const grid = marks.map(v => `<line class="grid" x1="${left}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${left - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${this.esc(this.serrNum(v))}</text>`).join("");
    const said = [], drawn = bars.map((b, i) => {
      const x = left + i * bw, w = Math.min(bw * .6, 36), cx = x + bw / 2;
      const box = (pair, cls) => { const h = Math.max(2, y(pair[0]) - y(pair[1])); return `<rect class="${cls}" x="${(cx - w / 2).toFixed(1)}" y="${(y(pair[0]) - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${Math.min(3, h / 2, w / 2).toFixed(1)}"/>`; };
      const picked = d.level === "day" && range && b.end > range.from && b.start < range.to;
      const name = this.serrSlotName(d.level, b.start, b.end);
      const value = b.was ? `${text(b.value)}${b.off ? `, ${this.t("serrLegendRight")} ${text(b.after)}` : ""}` : "", say = `${name}: ${value}`;
      if (b.was) said.push([b.start, b.end, name, value]);
      // The longer bar goes behind, so both stay visible whichever is larger.
      const shape = !b.was ? "" : !b.off ? box(b.was, "ubar") : b.was[1] - b.was[0] >= b.now[1] - b.now[0] ? box(b.was, "ubar bad") + box(b.now, "ubar good") : box(b.now, "ubar good") + box(b.was, "ubar bad");
      const anchor = cx + 135 > W ? "end" : cx - 135 < 0 ? "start" : "middle", tx = (anchor === "end" ? cx + w / 2 : anchor === "start" ? cx - w / 2 : cx).toFixed(1);
      const note = b === label ? `<line class="grid" x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="20" y2="${y(Math.max(b.was[1], b.now[1])).toFixed(1)}"/><text class="val" x="${tx}" y="14" text-anchor="${anchor}">${this.esc(text(b.value))}<tspan class="sub" dx="8">${this.esc(this.t("serrRight", { value: text(b.after) }))}</tspan></text>` : "";
      const tick = b.off || (i % every === 0 && !(every > 1 && (bars[i - 1]?.off || bars[i + 1]?.off))) ? `<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle">${this.esc(this.serrSlotLabel(d.level, b.start))}</text>` : "";
      const hit = b.was ? this.slotHit(b.off ? " off" : "", b.start, b.end, `x="${x.toFixed(1)}" y="${head - 16}" width="${bw.toFixed(1)}" height="${H - head + 14}"`, say, picked, `<title>${this.esc(say)}</title>`) : "";
      return `${picked ? `<rect class="picked" x="${x.toFixed(1)}" y="${head - 16}" width="${bw.toFixed(1)}" height="${H - foot - head + 16}" rx="4"/>` : ""}${shape}${note}${tick}${hit}`;
    }).join("");
    const key = (cls, words) => `<span><i class="${cls}"></i>${this.esc(words)}</span>`;
    const legend = `<div class="usagekey">${key("use", this.t(measure ? "serrLegendRange" : "serrLegendUse", { unit: unit || "–" }))}${label ? key("bad", this.t("serrLegendWrong")) + key("good", this.t("serrLegendRight")) : ""}${phone ? "" : `<span class="usagehint">${this.t(d.level === "day" ? "serrTipPick" : "serrTipOpen")}</span>`}</div>`;
    return `<svg class="usagechart"${phone ? " data-serr-tap" : ""} viewBox="0 0 ${W} ${H}" role="group" aria-label="${this.esc(this.t(measure ? "serrLegendRange" : "serrLegendUse", { unit: unit || "–" }))}">${grid}${drawn}</svg>${phone ? this.spotBar(said) : ""}${legend}`;
  }

  // What the line shows: for a counter the sum or the reading, for a measurement the mean within its extremes.
  // n is the value now, f the corrected one.
  linePoints() {
    const su = this.su, d = su.data, at = this.serrShow() === "reading" ? 3 : 1;
    if (d.kind !== "measurement") return (d.line || []).filter(p => p[at] !== null && p[at + 1] !== null).map(p => ({ t: p[0], n: p[at], f: p[at + 1] }));
    return (d.line || []).map(p => {
      const [a, b, low, mean, high, low2, mean2, high2] = p, off = Math.abs(low - low2), up = Math.abs(high - high2);
      const wrong = off > SERR_EPS || up > SERR_EPS || Math.abs(mean - mean2) > SERR_EPS;
      return { a, b, t: (a + b) / 2, low: low2, high: high2, f: mean2, n: !wrong ? mean : Math.max(off, up) <= SERR_EPS ? mean : off > up ? low : high, was: [high, mean, low], now: [high2, mean2, low2], wrong };
    });
  }

  // The same for the page of the sensor, with the value the repair really writes: that of the wrong hour once it is
  // known, else the highest or lowest value of the day.
  serrPageValues(f) {
    const v = this.serrValues(f);
    if (!this.serrMeasure()) return v;
    const hour = this.sensorFindings()[this.su.finding] === f && !this.su.hand && (this.su.data?.near || []).find(r => Math.abs(r[2] - r[5]) > SERR_EPS || Math.abs(r[1] - r[4]) > SERR_EPS || Math.abs(r[3] - r[6]) > SERR_EPS);
    return { was: v.was, right: hour ? hour[v.was > v.right ? 6 : 4] : f.effect?.after ?? v.right };
  }

  // What a finding says above the chart: the wrong value, or how much was counted too much.
  serrFlag(f, index, multi, level) {
    const unit = this.su.data.unit || "", v = this.serrPageValues(f), when = this.serrDate(f.bad_first, { day: "2-digit", month: "2-digit", year: "2-digit" }), dated = multi && level !== "day";
    const more = f.type === "jump" ? f.counted - f.right : f.effect ? f.effect.before - f.effect.after : 0;
    let what, sub;
    if (this.serrMeasure()) [what, sub] = [this.serrNum(v.was, unit), this.t("serrRight", { value: this.serrNum(v.right, unit) })];
    else if (this.serrShow() === "reading") [what, sub] = [f.type === "jump" ? this.t("serrFlagFine") : this.serrNum(v.was, unit), f.type === "jump" ? when : this.t("serrRight", { value: this.serrNum(v.right, unit) })];
    else if (Math.abs(more) > SERR_EPS) [what, sub] = [`${more > 0 ? "+" : "−"}${this.serrNum(Math.abs(more), unit)}`, this.t(more > 0 ? "serrFlagMore" : "serrFlagLess")];
    else [what, sub] = [this.serrNum(v.was, unit), this.t("serrRight", { value: this.serrNum(v.right, unit) })];
    return { n: multi ? index + 1 : 0, what, sub: dated ? when : sub };
  }

  // The course as it is (red) and as it will be (green); where both are the same it is blue.
  lineChart() {
    const su = this.su, d = su.data, unit = d.unit || "", measure = d.kind === "measurement", phone = this.fcPhone(), points = this.linePoints(), list = this.sensorFindings(), multi = list.length > 1;
    if (!points.length) return `<div class="emptymsg info">${this.t("rangeNoData")}</div>`;
    const flags = list.map((f, i) => ({ f, i })).filter(({ f }) => f.bad_first < d.end && f.bad_last >= d.start), extra = flags.length ? 22 : 0;
    const W = phone ? 360 : 1000, H = (phone ? 170 : 184) + extra, left = phone ? 52 : 64, foot = 24, head = 18 + extra;
    const all = points.flatMap(p => [p.n, p.f, p.low ?? p.f, p.high ?? p.f]), { from, to, marks } = this.serrScale(Math.min(...all), Math.max(...all));
    const x = t => left + ((t - d.start) / (d.end - d.start)) * (W - left), y = v => H - foot - ((v - from) / (to - from)) * (H - foot - head), at = (t, v) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`;
    const eps = SERR_EPS * Math.max(1, ...all.map(Math.abs)), differs = p => p.wrong ?? Math.abs(p.n - p.f) > eps, line = (cls, pts) => `<polyline class="${cls}" points="${pts.join(" ")}"/>`;
    const range = su.hand ? this.rangeNow() : null;
    let g = marks.map(v => `<line class="grid" x1="${left}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${left - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${this.esc(this.serrNum(v))}</text>`).join("");
    if (range && range.to > d.start && range.from < d.end && d.level === "day") { const a = x(Math.max(range.from, d.start)); g += `<rect class="picked" x="${a.toFixed(1)}" y="${head - 10}" width="${(x(Math.min(range.to, d.end)) - a).toFixed(1)}" height="${H - foot - head + 10}" rx="4"/>`; }
    if (measure) { // a gap in the recording stays a gap
      const parts = [[]];
      points.forEach((p, i) => { if (i && p.a > points[i - 1].b + 60) parts.push([]); parts.at(-1).push(p); });
      for (const part of parts) g += `<polygon class="band" points="${[...part.map(p => at(p.t, p.high)), ...[...part].reverse().map(p => at(p.t, p.low))].join(" ")}"/>${line("mean", part.map(p => at(p.t, p.f)))}`;
    } else {
      const same = [[]];
      points.forEach(p => { if (!differs(p)) same.at(-1).push(p); else if (same.at(-1).length) same.push([]); });
      g += same.filter(part => part.length > 1).map(part => line("mean", part.map(p => at(p.t, p.f)))).join("");
    }
    const runs = [];
    points.forEach((p, i) => { if (!differs(p)) return; if (runs.length && runs.at(-1)[1] === i - 1) runs.at(-1)[1] = i; else runs.push([i, i]); });
    for (const [i, j] of runs) {
      const part = points.slice(Math.max(0, i - 1), j + 2), now = part.map(p => at(p.t, p.n)), right = part.map(p => at(p.t, p.f)), last = part.at(-1);
      g += `<polygon class="diff" points="${[...now, ...[...right].reverse()].join(" ")}"/>${line("now", now)}${line("fix", right)}`;
      if (j === points.length - 1 && x(last.t) - x(part[0].t) > (phone ? 90 : 150) && Math.abs(y(last.n) - y(last.f)) > 30) for (const [v, key] of [[last.n, "serrKeyNow"], [last.f, "serrKeyFix"]]) g += `<text class="val" x="${(x(last.t) - 6).toFixed(1)}" y="${(y(v) - 8).toFixed(1)}" text-anchor="end">${this.esc(`${this.t(key)}: ${this.serrNum(v, unit)}`)}</text>`;
    }
    if (measure) g += points.filter(differs).map(p => `<circle class="dot bad" cx="${x(p.t).toFixed(1)}" cy="${y(p.n).toFixed(1)}" r="3.5"/><circle class="dot good" cx="${x(p.t).toFixed(1)}" cy="${y(p.f).toFixed(1)}" r="3.5"/>`).join("");
    // With an own pick the finding is not corrected, but it stays marked.
    if (measure) g += flags.map(({ f }) => [points.find(p => f.bad_first < p.b && f.bad_last >= p.a), this.serrValues(f).was]).filter(([p]) => p && !p.wrong).map(([p, v]) => `<circle class="dot bad" cx="${x(p.t).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"/>`).join("");
    // The findings stand in a row of their own; without room for its words one keeps its number, or only its place.
    let free = 0;
    const words = d.level === "day" || !multi || !phone, slots = d.slots, slotOf = t => slots.find(([a, b]) => t >= a && t < b) || slots[0];
    for (const { f, i } of flags) {
      const flag = this.serrFlag(f, i, multi, d.level), px = x(d.level === "day" ? (Math.max(f.bad_first, d.start) + Math.min(f.bad_last, d.end)) / 2 : f.bad_first);
      const wide = flag.what.length * 7.6 + flag.sub.length * 6.6 + 8 + (flag.n ? 22 : 0), start = Math.min(Math.max(px - wide / 2, 2, free), W - wide), full = words && start >= free && start <= px + 4 && start + wide >= px - 4;
      const dot = Math.min(px, W - 10);
      if (!full && (!flag.n || dot - 10 < free)) continue;
      g += `<line class="grid" x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="21" y2="${head - 4}"/>`;
      if (flag.n) g += `<circle class="bdot" cx="${(full ? start + 10 : dot).toFixed(1)}" cy="11" r="8"/><text class="bnum" x="${(full ? start + 10 : dot).toFixed(1)}" y="15" text-anchor="middle">${flag.n}</text>`;
      if (full) g += `<text class="val" x="${(start + (flag.n ? 22 : 0)).toFixed(1)}" y="15">${this.esc(flag.what)}<tspan class="sub" dx="8">${this.esc(flag.sub)}</tspan></text>`;
      free = full ? start + wide + 10 : dot + 12;
    }
    const said = [], name = this.lineName(), every = this.serrEvery(slots.length, phone), found = slots.map(([a, b]) => flags.some(({ f }) => f.bad_first < b && f.bad_last >= a));
    g += slots.map(([a, b, value], i) => {
      const w = x(b) - x(a), tick = (found[i] && !found[i - 1] && slots.length > 13) || (i % every === 0 && !(every > 1 && found.some((on, k) => on && k !== i && Math.abs(k - i) < every)));
      const text = tick ? `<text x="${(x(a) + w / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${this.esc(this.serrSlotLabel(d.level, a))}</text>` : "";
      if (value === null) return text;
      const p = this.slotPoint(points, a, b), shown = !p ? "" : differs(p) ? this.t("serrTipNow", { was: this.serrNum(p.n, unit), right: this.serrNum(p.f, unit) }) : `${name} ${this.serrNum(p.f, unit)}`;
      said.push([a, b, this.serrSlotName(d.level, a, b), shown]);
      const say = `${this.serrSlotName(d.level, a, b)}${shown && `: ${shown}`}${found[i] ? `, ${this.t("serrFindHere")}` : ""}`, picked = range && b > range.from && a < range.to;
      return `${text}${this.slotHit(found[i] ? " off" : "", a, b, `x="${x(a).toFixed(1)}" y="${head - 10}" width="${w.toFixed(1)}" height="${H - head + 8}"`, say, picked)}`;
    }).join("");
    this._serrLine = { points, x, y, W, H, left, head, foot, differs };
    const key = (cls, words2) => `<span><i class="${cls}"></i>${this.esc(words2)}</span>`, hint = d.level === "day" ? "serrTipPick" : "serrTipOpenLine";
    const legend = `<div class="usagekey">${key("line", runs.length && !measure ? this.t("serrKeySame", { name }) : name)}${measure ? key("area", this.t("serrKeyArea")) : ""}${runs.length ? key("now", this.t("serrKeyNow")) + key("fix", this.t("serrKeyFix")) : ""}${phone ? "" : `<span class="usagehint">${this.t(hint)}</span>`}</div>`;
    const fine = this.serrShow() === "reading" && list.length && list.every(f => f.type === "jump") ? `<p class="factnote">${this.t("serrReadingFine")}</p>` : "";
    return `<div class="linebox"><svg class="usagechart" data-serr-line${phone ? " data-serr-tap" : ""} viewBox="0 0 ${W} ${H}" role="group" aria-label="${this.esc(name)}">${g}<g class="linecross" data-cross></g></svg><div class="linetip" hidden></div></div>${phone ? this.spotBar(said) : ""}${legend}${fine}`;
  }

  lineName() {
    const d = this.su.data;
    return d.kind === "measurement" ? this.t("serrMean") : this.serrShow() === "reading" ? this.t("serrReading") : this.t("serrSumSince", { year: this.serrDate(d.start, { year: "numeric" }) });
  }

  // The point that speaks for one month, day or hour: a wrong one if there is one, else the last.
  slotPoint(points, a, b) {
    const own = points.filter(p => (p.a === undefined ? p.t > a && p.t <= b : p.a < b && p.b > a));
    return own.find(p => p.wrong) || own.at(-1);
  }

  // Whoever walks the chart with the keyboard sees the same values as with the pointer.
  focusLine(el) {
    const svg = el.closest?.("[data-serr-line]"), c = this._serrLine, p = svg && c && el.matches(":focus-visible") && this.slotPoint(c.points, Number(el.dataset.serrSlot), Number(el.dataset.slotEnd));
    if (p) this.showPoint(svg, p);
  }

  // The values below the pointer, old and new where they differ.
  moveLine(svg, ev) {
    const c = this._serrLine, box = svg.getBoundingClientRect(), px = ((ev.clientX - box.left) / box.width) * (c?.W || 1);
    if (!c || px < c.left) { this.leaveLine(svg); return; }
    this.showPoint(svg, c.points.reduce((a, b) => (Math.abs(c.x(b.t) - px) < Math.abs(c.x(a.t) - px) ? b : a)));
  }

  showPoint(svg, p) {
    const c = this._serrLine, tip = svg.parentNode.querySelector(".linetip"), cross = svg.querySelector("[data-cross]"), box = svg.getBoundingClientRect();
    const d = this.su.data, unit = d.unit || "", x = c.x(p.t), off = c.differs(p);
    const row = (name, was, now) => `<span>${this.esc(name)} <em>${this.esc(`${was !== now ? `${this.serrNum(was)} → ` : ""}${this.serrNum(now, unit)}`)}</em></span>`;
    const head = p.a === undefined ? this.serrDate(p.t, { dateStyle: "medium", timeStyle: "short" }) : this.serrPeriod(d.level === "day" ? "range" : "day", p.a, p.b);
    const rows = p.was ? ["serrHigh", "serrMean", "serrLow"].map((key, i) => row(this.t(key), p.was[i], p.now[i])).join("") : off ? row(this.t("serrKeyNow"), p.n, p.n) + row(this.t("serrKeyFix"), p.f, p.f) : row(this.lineName(), p.f, p.f);
    tip.innerHTML = `<b>${this.esc(head)}</b>${rows}`; tip.hidden = false;
    cross.innerHTML = `<line x1="${x}" x2="${x}" y1="${c.head - 10}" y2="${c.H - c.foot}"/>${p.was && off ? "" : `<circle class="dot ${off ? "good" : "same"}" cx="${x}" cy="${c.y(p.f)}" r="3.5"/>${off ? `<circle class="dot bad" cx="${x}" cy="${c.y(p.n)}" r="3.5"/>` : ""}`}`;
    const k = box.width / c.W, room = x * k + 14 + tip.offsetWidth > box.width;
    tip.style.left = `${Math.max(0, room ? x * k - tip.offsetWidth - 14 : x * k + 14)}px`; tip.style.top = `${(c.head + 4) * k}px`;
  }

  leaveLine(svg) { svg.parentNode.querySelector(".linetip").hidden = true; svg.querySelector("[data-cross]").innerHTML = ""; }

  // ---------------------------------------------------------------- the page of one sensor

  sensorNote() {
    const check = this.su.check, f = this.sensorFindings()[this.su.finding], unit = this.su.check?.item?.unit || "";
    const note = (tone, head, text) => `<div class="notice ${tone}" role="status"><ha-icon icon="mdi:${tone === "warn" ? "alert-outline" : "information-outline"}"></ha-icon><span><strong>${this.esc(head)}</strong><br>${this.esc(text)}</span></div>`;
    if (check?.error) return this.notice("err", check.error);
    if (check?.busy) return note("info", this.t("counterNotChecked"), this.t("serrBusyWhy"));
    if (!check) return "";
    if (f) {
      const v = this.serrValues(f), type = { jump: "Jump", dip: "Dip" }[f.type] || "Spike", say = { when: this.serrSpan(f), was: this.serrNum(v.was, unit), right: this.serrNum(v.right, unit) };
      if (type === "Spike" && f.usual) return note("warn", this.t("serrNoteUsual", { ...say, low: this.serrNum(f.usual[0]), high: this.serrNum(f.usual[1], unit) }), this.t("serrNoteUsualWhy"));
      return note("warn", this.t(`serrNote${type}`, say), this.t(`serrNote${type}Why`));
    }
    const list = this.sensorFindings();
    if (list.length > 1) {
      const type = this.serrMeasure() ? "Spike" : list.every(x => x.type !== "jump") ? "Dip" : "Mixed", day = x => this.serrPeriod("day", x.bad_first, x.bad_first + 1);
      return note("warn", this.t(`serrAll${type}`, { count: this.formatNumber(list.length), from: day(list[0]), to: day(list.at(-1)) }), this.t(`serrAll${type}Why`));
    }
    if (check.item || (this.su.error && !this.su.data)) return "";
    const key = check.hidden ? "serrNoteHidden" : check.unchecked ? "serrNoteUnchecked" : check.cycle ? "serrNoteCycle" : "serrNoteNone";
    return note("info", this.t(key), this.t(`${key}Why`));
  }

  // The way of showing the numbers. A counter without a finding opens with its bars: there a wrong one stands out.
  serrShow() {
    const measure = this.su.data?.kind === "measurement";
    return this.su.show || (measure ? "line" : this.sensorFindings().length ? "sum" : "use");
  }

  usageNav() {
    const su = this.su, d = su.data, order = ["year", "month", "day"], at = order.indexOf(d.level), show = this.serrShow();
    const label = level => (level === "day" ? this.serrPeriod("day", d.start, d.end) : level === "month" ? this.serrDate(d.start, { month: "long" }) : this.serrPeriod("year", d.start, d.end));
    const month = sec => this.serrPeriod("month", sec);
    const span = d.level === "span" ? `<strong aria-current="true">${this.esc(d.end > Date.now() / 1000 ? this.t("serrSpanNow", { from: month(d.start) }) : this.t("serrSpan", { from: month(d.start), to: month(d.end - 1) }))}</strong>` : "";
    const steps = span || order.slice(0, at + 1).map((level, i) => (i === at ? `<strong aria-current="true">${this.esc(label(level))}</strong>` : `<button type="button" class="link" data-serr-level="${level}">${this.esc(label(level))}</button>`)).join('<span aria-hidden="true">›</span>');
    const move = (name, icon, ts, on) => `<button type="button" class="iconbtn" data-serr-move="${name}" data-serr-at="${ts}" aria-label="${this.esc(this.t(name === "prev" ? "serrPrev" : "serrNext"))}" title="${this.esc(this.t(name === "prev" ? "serrPrev" : "serrNext"))}" ${on ? "" : "disabled"}><ha-icon icon="mdi:chevron-${icon}"></ha-icon></button>`;
    const modes = d.kind === "measurement" ? [["line", "serrShowLine"], ["use", "serrShowBars"]] : [["sum", "serrShowSum"], ["use", "serrShowUse"], ["reading", "serrReading"]];
    return `<div class="usagenav"><nav aria-label="${this.esc(this.t("serrPeriod"))}">${span ? "" : move("prev", "left", d.start - 1, d.first !== null && d.first < d.start)}${steps}${span ? "" : move("next", "right", d.end, d.last !== null && d.last >= d.end)}</nav><div class="seg" role="group" aria-label="${this.esc(this.t("serrShow"))}">${modes.map(([id, key]) => `<button type="button" class="chip${show === id ? " active" : ""}" aria-pressed="${show === id}" data-serr-show="${id}">${this.t(key)}</button>`).join("")}</div></div>`;
  }

  // The findings as numbered buttons, all together first, and what the person picked instead.
  sensorPicks() {
    const su = this.su, list = this.sensorFindings(), multi = list.length > 1;
    if (!list.length) return "";
    // Repaired together, all of them are picked; the one looked at is only marked.
    const joint = multi && su.whole, seen = i => !su.hand && su.finding === i;
    const chip = (attr, text, on, view = false) => `<button type="button" class="chip${on ? " active" : ""}" aria-pressed="${on}"${view ? ' aria-current="true"' : ""} ${attr}>${this.esc(text)}</button>`;
    // With many of them the largest ones are offered, still in the order of time.
    const top = new Set([...list].sort((a, b) => (b.impact || 0) - (a.impact || 0)).slice(0, SERR_CHIPS)), mixed = new Set(list.map(f => f.type)).size > 1;
    const each = list.map((f, i) => (top.has(f) || i === su.finding ? chip(`data-serr-find="${i}"`, multi ? `${i + 1} · ${this.serrPeriod("day", f.bad_first, f.bad_first + 1)}${mixed ? ` · ${this.t(`serrType_${f.type}`)}` : ""}` : this.t("serrFind", { when: this.serrSpan(f) }), !joint && seen(i), joint && seen(i)) : "")).join("");
    const range = su.hand && this.rangeNow(), more = list.length - top.size, older = list.filter(f => f.old).length;
    return `<div class="seg" role="group" aria-label="${this.esc(this.t("serrColError"))}">${multi ? chip("data-serr-all", this.t("serrAllFinds", { count: this.formatNumber(list.length) }), joint || this.serrAll()) : ""}${each}${more > 0 ? `<span class="factnote">${this.t("serrMore", { count: this.formatNumber(more) })}</span>` : ""}${range ? `<span class="chip active">${this.esc(this.t("serrOwn", { when: this.serrWhen(range.from, range.to + 1) }))}</span>` : ""}</div>${older ? `<p class="factnote">${this.t("serrOlder", { count: this.formatNumber(older) })}</p>` : ""}`;
  }

  // What kind of sensor this is and where: is it still there, does it still measure, who uses it.
  // Returns the pill for the title, the line of facts and, if no values come any more, why.
  sensorEntity() {
    const su = this.su, id = su.id, d = su.data, scanned = this.findObject(`entity:${id}`), object = scanned || su.about?.entry, state = this._hass?.states?.[id];
    if (!this.data || !/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id)) return { pill: "", facts: "", note: "" };
    const link = (key, text) => { const to = this.objLinkKey("", key); return to ? `<span ${this.objLinkAttrs(to)}>${this.esc(text)}</span>` : this.esc(text); };
    const entry = o => this.findObject(`config_entry:${o?.config_entry_id}`), brand = o => entry(o)?.integration_name || o?.platform || "", brandKey = o => (entry(o) ? `config_entry:${o.config_entry_id}` : `integration:${o.platform}`);
    const areaOf = o => this.findObject(`area:${o.area_id || this.findObject(`device:${o.device_id}`)?.area_id}`);
    // The state is live and "about" is read on opening; the last scan may be hours old and only fills in until then.
    const known = su.about?.status ? su.about : scanned || {}, alive = state && !state.attributes?.restored;
    const status = !alive ? known.status || "" : ["unavailable", "unknown"].includes(state.state) ? state.state : "active", gone = status === "gone";
    const device = object && this.findObject(`device:${object.device_id}`), area = object && areaOf(object);
    const last = d?.last ? this.serrDate(d.last, { day: "2-digit", month: "2-digit", year: "numeric" }) : "", value = state && state.state !== "" && Number.isFinite(Number(state.state));
    const now = value ? [this.serrNum(Number(state.state), state.attributes?.unit_of_measurement || d?.unit || ""), this.relTime(state.last_reported || state.last_updated)].filter(Boolean).join(" · ") : last ? this.t("serrEntNoValue", { date: last }) : state ? this.statusLabel(state.state) : "";
    const users = [...new Set(this.edgesTo(`entity:${id}`).filter(e => USAGE_RELATIONS.includes(e.relation)).map(e => e.source))];
    const used = users.slice(0, 2).map(key => link(key, this.findObject(key)?.name || key.slice(key.indexOf(":") + 1))).join(", ") + (users.length > 2 ? `, ${this.esc(this.t("serrMore", { count: this.formatNumber(users.length - 2) }))}` : "");
    const rows = [
      device && ["sumDevice", link(this.objectKey(device), device.name)],
      object && ["sumArea", area ? link(this.objectKey(area), area.name) : this.t("serrEntNoArea")],
      brand(object) && ["sumIntegration", link(brandKey(object), brand(object))],
      gone ? last && ["serrFactLast", last] : now && ["serrEntState", this.esc(now)],
      ["serrEntUsed", used || this.t("serrEntNone")],
    ].filter(Boolean);
    const heir = su.about?.runs_as, other = heir && this.findObject(`entity:${heir}`), where = other ? [areaOf(other)?.name, brand(other)].filter(Boolean).join(", ") : "";
    const runs = heir ? this.t(["unavailable", "unknown"].includes(this._hass?.states?.[heir]?.state) ? "serrEntRunsOff" : "serrEntRuns", { entity: `${this.idLink(heir)}${where ? ` (${this.esc(where)})` : ""}` }) : "";
    const by = { integration_disabled: "config_entry", device_disabled: "device" }[known.reason] || known.disabled_by;
    const reason = { gone: "serrEntGone", orphaned: "serrEntNotProvided", disabled: { config_entry: "serrEntOffEntry", device: "serrEntOffDevice" }[by] || "serrEntOff" }[status];
    const why = reason ? this.t(reason, { name: this.esc(brand(object)) }) : "";
    const more = runs || (gone ? this.t("serrEntPurge", { link: `<button type="button" class="link" data-jump="cleanup" data-jump-tab="stats">${this.t("orphanStats")}</button>` }) : "");
    return {
      pill: gone ? `<span class="pill mute">${this.t("gone")}</span>` : status && status !== "active" ? this.pill(status) : "",
      facts: `<dl class="dsfacts serrent">${rows.map(([key, html]) => `<div><dt>${this.t(key)}</dt><dd>${html}</dd></div>`).join("")}</dl>`,
      note: why ? `<div class="notice info" role="status"><ha-icon icon="mdi:information-outline"></ha-icon><span><strong>${why}</strong>${more ? `<br>${more}` : ""}</span></div>` : "",
    };
  }

  // What the picked repair changes, or why it cannot run.
  sensorEffect() {
    const su = this.su, fix = su.data?.fix, unit = su.data?.unit || "";
    if (!fix) return su.whole || this.rangeNow() ? "" : `<p class="factnote">${this.t(!this.rangeFrom || !this.rangeTo ? "serrNoneYet" : this.fixedMissing() ? "serrFootFixed" : "rangeNeedInput")}</p>`;
    if (fix.each) {
      const list = this.sensorFindings(), shown = list.slice(0, SERR_CHIPS), tiles = shown.map((f, i) => { const v = this.serrPageValues(f); return { label: `${i + 1} · ${this.serrPeriod("day", f.bad_first, f.bad_first + 1)}${this.serrMeasure() ? "" : ` · ${this.t(f.type === "jump" ? "serrShowUse" : "serrReading")}`}`, value: this.esc(this.serrNum(v.right, unit)), sub: this.esc(this.t("serrInstead", { value: this.serrNum(v.was, unit) })), tone: "ok" }; });
      return `<h3 class="usagehd">${this.t("serrChanges")}</h3>${this.sumTiles(tiles, "serrtiles")}<p class="factnote">${list.length > shown.length ? `${this.t("serrMore", { count: this.formatNumber(list.length - shown.length) })}. ` : ""}${this.t("serrEach")}</p>`;
    }
    const picked = su.hand && !this.sensorFindings().length ? `<p class="factnote">${this.esc(this.t("serrPicked", { when: this.serrWhen(this.rangeNow()?.from ?? 0, (this.rangeNow()?.to ?? 0) + 1) }))}</p>` : "";
    if (fix.error) return `${picked}${this.notice(NOTHING_REASONS.includes(fix.error) ? "info" : "warn", this.t(`reason_${fix.error}`))}`;
    const list = this.sensorFindings(), alone = this.rangeMode === "fixed" && !su.hand && list.length > 1 && list[su.finding] && !this.serrMeasure() && list[su.finding].type !== "jump";
    const together = alone ? `<p class="factnote">${this.t("serrFixedOne")}</p>` : su.whole && fix.findings > 1 ? `<p class="factnote">${this.t("serrWhole", { count: this.formatNumber(fix.findings) })}</p>` : "";
    // Old 5-minute rows are gone as a matter of course; only a gap in the hourly rows matters here.
    const lost = fix.skipped?.long_term?.length || 0, skipped = lost ? this.tCount("counterSkipped", lost, { table: this.t("counterTable_long_term") }) : "";
    const empty = skipped ? `<p class="factnote">${this.esc(skipped)}</p>` : !fix.effect?.length ? `<p class="factnote">${this.t(su.data.kind === "measurement" ? "serrNoExtreme" : "serrNoImpact")}</p>` : "";
    return `<h3 class="usagehd">${this.t("serrChanges")}</h3>${picked}${this.effectTiles(fix, unit, su.data.kind, this.meanTile(unit))}${empty}${together}`;
  }

  // The mean of the hour, for the one wrong hour of a measurement: the long-term charts draw it.
  meanTile(unit) {
    const rows = this.su.data.kind === "measurement" ? (this.su.data.near || []).filter(r => Math.abs(r[2] - r[5]) > SERR_EPS) : [];
    return rows.length === 1 ? { label: this.t("serrMeanOf", { when: this.serrWhen(rows[0][0], rows[0][0] + 3600) }), value: this.esc(this.serrNum(rows[0][5], unit)), sub: this.esc(this.t("serrInstead", { value: this.serrNum(rows[0][2], unit) })), tone: "ok" } : null;
  }

  // The facts of the sensor: what it is, since when it is recorded, what is usual, where values are missing.
  sensorFacts() {
    const su = this.su, d = su.data, facts = su.facts, unit = d.unit || "", measure = d.kind === "measurement", f = this.sensorFindings()[su.finding];
    const day = sec => this.serrDate(sec, { day: "2-digit", month: "2-digit", year: "numeric" });
    const gap = ([a, b]) => (day(a) === day(b - 1) ? day(a) : `${day(a)} – ${day(b - 1)}`);
    const rows = [
      ["serrFactKind", `${this.t(measure ? "serrKindMeasure" : "serrKindCounter")}${unit ? `, ${unit}` : ""}`],
      d.since?.long_term && ["serrFactSince", day(d.since.long_term)],
      facts?.usual && (measure ? ["serrFactUsual", `${this.serrNum(facts.usual[0])} – ${this.serrNum(facts.usual[1], unit)}`] : ["serrFactDaily", this.serrNum(facts.usual[0], unit)]),
      facts && ["serrFactMissing", facts.missing ? `${this.formatNumber(facts.missing)} (${facts.more ? "…, " : ""}${facts.gaps.map(gap).join(", ")})` : this.t("serrDataNone")],
      !su.hand && f?.gap && ["serrFactGap", this.formatNumber(f.gap)],
      su.check && !su.check.busy && !su.check.error && ["serrFactChecked", this.t(su.check.unchecked ? "serrCheckedNot" : su.check.full ? "serrCheckedAll" : "serrCheckedYear")],
    ].filter(Boolean);
    return `<dl class="dsfacts">${rows.map(([key, text]) => `<div><dt>${this.t(key)}</dt><dd>${this.esc(text)}</dd></div>`).join("")}</dl>`;
  }

  // The hours around the finding or the picked period, old and new value side by side.
  sensorNear() {
    const d = this.su.data, rows = d.near || [], unit = d.unit || "", measure = d.kind === "measurement";
    if (!rows.length) return "";
    const differs = (a, b) => a !== null && b !== null && Math.abs(a - b) > SERR_EPS * Math.max(1, Math.abs(a), Math.abs(b));
    const cell = (was, now) => (differs(was, now) ? `<strong class="dswas">${this.esc(this.serrNum(was, unit))}</strong> → <strong class="dsnow">${this.esc(this.serrNum(now, unit))}</strong>` : this.esc(this.serrNum(now, unit)));
    const column = (key, label, a, b) => ({ key, label, sortable: false, cell: r => cell(r[a], r[b]) });
    const table = this.sysList("counternear", rows, {
      sort: "time", empty: "serrNone", bare: true, sorts: [{ key: "time", get: r => r[0] }], text: () => "", tie: r => r[0],
      columns: [
        { key: "time", label: "serrHour", sortable: false, cell: r => this.esc(this.serrWhen(r[0], r[0] + 3600)) },
        ...(measure ? [column("high", "serrHigh", 3, 6), column("mean", "serrMean", 2, 5), column("low", "serrLow", 1, 4)] : [column("reading", "serrReading", 1, 2), column("use", "serrShowUse", 3, 4)]),
      ],
    });
    return `<h4 class="dshead">${this.t(this.su.hand ? "serrNearOwn" : "serrNear")}</h4>${table}`;
  }

  // Everything about the data: the facts, the hours around the error, and what the repair does to each kind of data.
  sensorData() {
    const su = this.su, d = su.data, fix = d.fix && !d.fix.error && !d.fix.each ? d.fix : null, counts = fix?.counts || {}, end = su.whole ? Math.max(...this.sensorFindings().filter(f => f.type !== "jump").map(f => f.bad_last)) : this.rangeNow()?.to;
    if (!d.since) return "";
    const what = !fix ? "serrDoNone" : d.kind === "measurement" ? "serrDoMeasure" : fix.reading ? "serrDoReading" : "serrDoSum";
    const change = kind => {
      if (!fix) return "–";
      const parts = [[counts[kind], "serrDataRows"], [counts[`tail_${kind}`], "serrDataSums"]].filter(([n]) => n).map(([n, key]) => this.tCount(key, n));
      return this.esc(parts.join(", ") || this.t(end !== undefined && (d.since[kind] ?? Infinity) > end ? "serrDataGone" : "serrDataSame"));
    };
    const table = this.sysList("counterdata", ["long_term", "short_term", "states"].map((kind, order) => ({ kind, order })), {
      sort: "order", empty: "serrNone", bare: true, sorts: [{ key: "order", get: i => i.order }], text: i => i.kind, tie: i => i.kind,
      columns: [
        { key: "kind", label: "serrDataKind", sortable: false, cell: i => `<strong>${this.t(`serrData_${i.kind}`)}</strong><small class="u-dim u-block">${this.t(`serrDataHint_${i.kind}`)}</small>` },
        { key: "since", label: "serrDataSince", sortable: false, cell: i => (d.since[i.kind] ? this.esc(this.serrDate(d.since[i.kind], { day: "2-digit", month: "2-digit", year: "numeric" })) : this.t("serrDataNone")) },
        { key: "change", label: "serrDataFix", sortable: false, cell: i => change(i.kind) },
      ],
    });
    return this.fold("serr_data", { title: this.t("serrDetails"), sub: this.t("serrDetailsSub") }, `${this.sensorFacts()}${this.sensorNear()}<h4 class="dshead">${this.t("serrData")}</h4><p class="factnote dsnote">${this.t(what)}</p>${table}`, true);
  }

  sensorCard() {
    const su = this.su, d = su.data, list = this.sensorFindings(), item = su.check?.item;
    const listed = item?.name && item.name !== su.id ? item.name : (this.sensorWatch?.last?.items || []).find(i => i.statistic_id === su.id)?.name;
    const name = su.about?.name || listed || this._hass?.states?.[su.id]?.attributes?.friendly_name || su.id, about = this.sensorEntity();
    const kinds = [...new Set(list.map(f => f.type))];
    const pills = kinds.map(k => `<span class="pill warn">${this.t(`serrType_${k}`)}</span>`).join(" ") || (su.check && !su.check.busy && !su.check.error ? `<span class="pill mute">${this.t("serrNoFind")}</span>` : "");
    const head = `<div class="panelhead"><div><h2>${this.esc(name)} ${pills} ${about.pill}</h2>${name !== su.id ? `<p>${this.idLine(this.idLink(su.id), su.id)}</p>` : ""}</div></div>`;
    const chart = !d ? (su.error ? this.notice("err", su.error) : this.skeleton("counterScanning")) : `${this.usageNav()}<div class="usagebox"${su.loading ? ' aria-busy="true"' : ""}>${su.error ? this.notice("err", su.error) : this.serrShow() === "use" ? this.usageChart() : this.lineChart()}</div>${this.sensorEffect()}`;
    const mode = this.rangeMode || "hold", stamp = v => this.esc(v || "");
    const wrong = mode !== "fixed" || su.loading ? "" : this.fixedMissing() ? "serrFootFixed" : d?.fix?.error === "fixed_outside" ? "reason_fixed_outside" : "";
    const form = `<div class="setrow"><div><label for="hk-range-from">${this.t("rangeFrom")}</label></div><input id="hk-range-from" type="datetime-local" class="w260" data-range-from value="${stamp(this.rangeFrom)}"></div>
      <div class="setrow"><div><label for="hk-range-to">${this.t("rangeTo")}</label></div><input id="hk-range-to" type="datetime-local" class="w260" data-range-to value="${stamp(this.rangeTo)}"></div>
      <div class="setrow"><div><label for="hk-range-mode">${this.t("counterMode")}</label></div><select id="hk-range-mode" class="w460" data-range-mode>${["hold", "interpolate", "fixed"].map(m => `<option value="${m}" ${mode === m ? "selected" : ""}>${this.t(`rangeMode_${m}`)}</option>`).join("")}</select></div>
      ${mode === "fixed" ? `<div class="setrow"><div><label for="hk-range-fixed">${this.t("rangeFixed")}</label>${wrong ? `<small id="hk-range-why" class="fixwrong">${this.t(wrong)}</small>` : ""}</div><input id="hk-range-fixed" type="text" inputmode="decimal" class="w160" data-range-fixed${wrong ? ' aria-invalid="true" aria-describedby="hk-range-why"' : ""} value="${stamp(this.rangeFixed)}"></div>` : ""}<p class="factnote pad">${this.t(d?.kind === "measurement" ? "rangeNoteMeasure" : "rangeNote")}</p>`;
    const ready = d?.fix && !d.fix.error && !d.fix.each && !su.loading && !su.error;
    const foot = `<div class="setrow planfoot"><small class="u-m0">${this.esc(this.sensorFoot(ready))}</small><button class="btn primary" data-range-pick ${this.cleanupBusy ? 'disabled aria-busy="true"' : ready ? "" : 'aria-disabled="true"'}>${this.cleanupBusy ? this.t("planCreating") : this.t("serrPreview")}</button></div>`;
    return `<div class="panel">${head}${about.facts}<div class="usagebody">${about.note}${this.sensorNote()}${this.sensorPicks()}${chart}</div>${d ? this.sensorData() + this.fold("serr_adjust", { title: this.t("serrAdjust") }, form, mode === "fixed") : ""}${foot}</div>`;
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
    const scan = s && !ready && !this.counterLoading ? "" : this.counterLoading ? `<button class="btn" data-counter-cancel>${this.t("counterCancel")}</button>` : ready ? `<button class="btn" data-counter-scan><ha-icon icon="mdi:refresh"></ha-icon>${this.t("serrAgain")}</button>` : `<button class="btn primary" data-counter-scan>${this.t("counterScan")}</button>`;
    const go = w?.running, progress = go ? this.t(go.total ? "serrProgress" : "counterScanning", { done: this.formatNumber(go.done), total: this.formatNumber(go.total) }) : "";
    const when = progress || (ready && this.counterScanAt ? this.t("serrChecked", { when: this.relTime(new Date(this.counterScanAt).toISOString()), count: this.formatNumber(s.checked) }) : "");
    const head = `<div class="panelhead"><div><h2>${items.length ? this.t("serrFound", { count: this.formatNumber(total), sensors: this.formatNumber(items.length) }) : this.t("counterTitle")}</h2><p>${this.t(items.length ? "serrFoundHint" : "serrStartHint")}${when ? ` <span class="serrwhen${progress ? " live" : ""}" role="status">${this.esc(when)}</span>` : ""}</p></div><div class="actions">${scan}</div></div>`;
    // Any other sensor opens from the bar of the list; without a list from the message that takes its place.
    const other = this.serrOther();
    let body = "";
    if (this.counterError) body = this.notice("err", this.counterError);
    if (s && !s.available) body += `<div class="emptymsg info">${this.t("counterNoRecorder")}</div>`;
    else if (s) { // the last result stays while a new check runs
      body += items.length ? this.serrTable(items, other) : `<div class="emptymsg info"><ha-icon icon="mdi:information-outline"></ha-icon><strong>${this.t("serrNone")}</strong>${this.t("serrNoneSub")}${other}</div>`;
      if (s.cycles) body += `<p class="factnote pad">${this.esc(this.tCount("counterCycles", s.cycles))}</p>`;
      body += this.serrHidden(w?.hidden || []);
      this.serrSeen();
    } else if (this.counterLoading || (!w && !this.counterError)) body += `<div class="toolbar serrbar">${other}</div>${this.skeleton("counterScanning")}`;
    else if (this.counterError) body += `<div class="toolbar serrbar">${other}</div>`;
    else body = `<div class="emptymsg info"><ha-icon icon="mdi:magnify-scan"></ha-icon><strong>${this.t("counterNotChecked")}</strong>${this.t("counterNotCheckedSub")}${other}</div>`;
    const weekly = w && w.available !== false ? `<label class="optswitch serrweekly"><input class="policyswitch" type="checkbox" role="switch" data-serr-weekly ${w.enabled ? "checked" : ""}><span><strong>${this.t("serrWeekly")}</strong><small>${this.t("serrWeeklyHint")}</small></span></label>` : "";
    const how = `<details class="howto"><summary>${this.t("serrHow")}</summary><ul>${["jump", "dip", "spike"].map(k => `<li><strong>${this.t(`serrType_${k}`)}:</strong> ${this.t(`serrHow_${k}`)}</li>`).join("")}<li>${this.t("serrHowBackup")}</li></ul></details>`;
    return `<div class="panel">${head}${body}${weekly}${how}</div>`;
  }

  // "Another sensor": folds out like "View", with the search for every sensor that has statistics.
  serrOther() {
    const label = this.esc(this.t("serrPick"));
    return `<details class="rowmenu listmenu serrother" data-lmenu="serrother"${this._listMenu === "serrother" ? " open" : ""}><summary class="btn quiet"><ha-icon icon="mdi:magnify"></ha-icon>${this.t("serrOther")}<ha-icon icon="mdi:chevron-down"></ha-icon></summary><div class="menupop">${this.pickerBox("counter", this.t("monitorSearch"), `aria-label="${label}"`)}<small class="u-dim">${this.t("serrOtherHint")}</small></div></details>`;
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

  // What a finding changes: the consumption of its month, or the highest or lowest value of its day. An outlier
  // that leaves those alone shows its own value instead.
  serrChange(f) {
    const e = f.effect;
    if (e && e.before !== e.after) return { was: e.before, right: e.after, effect: true };
    const v = f.type === "spike" ? this.serrValues(f) : null;
    return v && v.was !== v.right ? { ...v, effect: false } : null;
  }

  // The order of the list: consumption first, for it stays in every total after it, by its wrong share; then
  // measurements by how far off they are, with 5 hPa as much as 1 °C.
  serrRank(f, unit) {
    if (f.type !== "spike") return 1e9 + (f.impact || 0);
    const c = this.serrChange(f);
    return c ? Math.abs(c.was - c.right) / ({ hPa: 5, mbar: 5, inHg: 0.15, "°F": 1.8 }[unit] || 1) : 0;
  }

  serrWorst(i) { return [...i.findings].sort((a, b) => this.serrRank(b, i.unit) - this.serrRank(a, i.unit))[0]; }

  // How far off it is, in words: "85 kWh too much"; empty when the totals stay as they are.
  serrShift(f, unit) {
    const c = this.serrChange(f);
    if (!c) return "";
    const word = f.type === "spike" ? (c.was > c.right ? "serrTooHigh" : "serrTooLow") : c.was > c.right ? "serrTooMuch" : "serrTooLittle";
    return this.t(word, { value: this.serrNum(Math.abs(c.was - c.right), unit) });
  }

  // One row per sensor with its worst finding.
  serrTable(items, lead = "") {
    const worst = i => this.serrWorst(i);
    const error = i => {
      const f = worst(i), unit = i.unit || "", v = this.serrValues(f), more = i.findings.length - 1;
      return `<span class="pill warn">${this.t(`serrType_${f.type}`)}</span>${f.type === "spike" ? "" : `<span class="serrwhat">${this.esc(this.t(f.type === "jump" ? "serrWhatJump" : "serrWhatValue", { was: this.serrNum(v.was, unit), right: this.serrNum(v.right, unit) }))}</span>`}<small class="u-dim u-block">${this.esc(this.serrSpan(f))}${more ? ` · ${this.esc(this.t("serrMore", { count: this.formatNumber(more) }))}` : ""}</small>`;
    };
    const impact = i => {
      const f = worst(i), e = f.effect, c = this.serrChange(f), n = v => this.esc(this.serrNum(v, i.unit));
      if (!c) return e ? `<small class="u-dim">${this.t("serrNoImpact")}</small>` : "–"; // the month stays the same, or was not worked out
      return `<div class="serrimpact"><strong>${this.esc(this.serrShift(f, i.unit))}</strong><small class="u-dim">${c.effect ? `${this.esc(this.serrEffectLabel(e))}: ` : ""}<span class="dswas">${n(c.was)}</span> → <span class="dsnow">${n(c.right)}</span></small></div>`;
    };
    return this.sysList("counterfound", items, {
      sort: "impact", dir: "desc", empty: "serrNone", cls: "counterfound", lead,
      sorts: [{ key: "impact", label: "serrColImpact", dir: "desc", get: i => this.serrRank(worst(i), i.unit) }, { key: "name", label: "counterColName", dir: "asc", get: i => i.name }],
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
    all(".serrother", el => {
      // The panel draws itself anew while one types: the menu stays open, and only opening it moves the focus.
      el.ontoggle = () => {
        const was = this._listMenu === "serrother";
        // It starts empty each time, however it was closed before.
        if (el.open && !was) {
          this._listMenu = "serrother"; this.counterId = ""; if (this._picker?.name === "counter") this._picker = null;
          const field = el.querySelector("input"); el.querySelector(".quicklist")?.remove();
          if (field) { field.value = ""; field.focus(); }
        }
        if (el.open) return;
        if (was) this._listMenu = "";
        this.counterId = ""; // next time it starts empty
        if (this._picker?.name === "counter") this._picker = null;
        const input = el.querySelector("input");
        if (input) input.value = "";
        el.querySelector(".quicklist")?.remove();
      };
    });
    all("[data-serr-weekly]", el => { el.onchange = () => this.watchDo(el.checked ? "on" : "off"); });
    all("[data-serr-ignore]", el => { el.onclick = () => this.ignoreSensor(el.dataset.serrIgnore, el.dataset.name); });
    all("[data-serr-unignore]", el => { el.onclick = () => this.watchDo("unignore", el.dataset.serrUnignore); });
    all("[data-serr-open]", el => {
      const go = () => this.openSensor(el.dataset.serrOpen);
      el.onclick = ev => { const inner = ev?.target?.closest?.("button, a, summary, .menupop, [data-obj-link]"); if (inner && inner !== el && el.contains(inner)) return; go(); };
      if (el.localName === "tr") key(el, go);
    });
    all("[data-serr-close]", el => { el.onclick = () => this.closeSensor(); });
    all("[data-serr-find]", el => { el.onclick = () => { if (this.sensorFindings().length > 1 || this.serrMeasure()) this.pickFinding(Number(el.dataset.serrFind)); else this.showFindings(); }; });
    all("[data-serr-all]", el => { el.onclick = () => this.showFindings(); });
    all("[data-serr-line]", el => { el.onpointermove = ev => this.moveLine(el, ev); el.onpointerleave = () => this.leaveLine(el); });
    all("[data-serr-level]", el => { el.onclick = () => this.goUsage(el.dataset.serrLevel, this.su.at, this.su.at); });
    all("[data-serr-tap]", el => { el.onclick = ev => this.tapChart(el, ev); });
    all("[data-serr-step]", el => { el.onclick = () => { if (el.dataset.serrTo) this.pointAt(Number(el.dataset.serrTo)); }; });
    all("[data-serr-go]", el => { el.onclick = () => { if (el.getAttribute?.("aria-disabled") === "true") return; const start = Number(el.dataset.serrGo); this.su.spot = start; this.openSlot(start, Number(el.dataset.slotEnd)); }; });
    all("[data-serr-move]", el => { el.onclick = () => this.goUsage(this.su.data.level, Number(el.dataset.serrAt)); });
    all("[data-serr-show]", el => { el.onclick = () => { this.su.show = el.dataset.serrShow; this.render(); }; });
    all("[data-serr-slot]", el => { const go = () => this.openSlot(Number(el.dataset.serrSlot), Number(el.dataset.slotEnd)); el.onclick = go; key(el, go); el.onfocus = () => this.focusLine(el); el.onblur = () => { const svg = el.closest?.("[data-serr-line]"); if (svg) this.leaveLine(svg); }; });
    all("[data-range-from],[data-range-to],[data-range-mode],[data-range-fixed]", el => { el.onchange = () => setTimeout(() => this.changeRange(root), 0); }); // later, so the focus Tab moves on is not lost in the redraw
    all("[data-range-pick]", el => { el.onclick = () => { if (el.getAttribute?.("aria-disabled") !== "true") this.previewRepair(); }; });
  }
}
const SERR_POLL_MS = 2000, SERR_POLL_FAR_MS = 15000; // how often to ask how far a running check is: on the page, elsewhere
const SERR_CHIPS = 8; // findings of one sensor offered above the chart
const SERR_SEVERAL = 50; // findings shown corrected at once, as many as the integration takes
const SERR_EPS = 1e-6;
const SERR_GAP = 12; // hours without values before a jump that the table of hours still bridges
Object.assign(TEXT.de, {
  serrFound: "Gefundene Fehler: {count} · Sensoren: {sensors}", serrFoundHint: "Wahrscheinlich falsche Werte, die Statistik oder Energie-Dashboard verfälschen. Verbrauch steht zuerst, dann Messwerte nach Abweichung.",
  serrStartHint: "Sucht im letzten Jahr nach falschen Werten in Zählern und Messwerten. Liest nur; geändert wird erst nach Vorschau und Bestätigung.",
  serrNone: "Kein bekanntes Fehlermuster gefunden", serrNoneSub: "Sieht ein Wert trotzdem falsch aus, öffne den Sensor und wähl die Stunde im Diagramm.",
  serrAgain: "Erneut prüfen", serrChecked: "Geprüft: {count} Sensoren, {when}", serrProgress: "Wird geprüft: {done} von {total}", serrFailed: "Die Prüfung ist fehlgeschlagen ({error}).",
  serrTodo: "Neue Sensorfehler gefunden: {count}", serrTodo1: "Neuer Sensorfehler gefunden",
  serrWeekly: "Einmal pro Woche von selbst prüfen", serrWeeklyHint: "Liest nur, in kleinen Portionen mit Pausen, und wartet, solange der Recorder beschäftigt ist. Neue Funde stehen in der Übersicht unter Wartung, bis du diese Liste geöffnet hast.",
  serrPick: "Anderen Sensor ansehen", serrOther: "Anderer Sensor", serrOtherHint: "Zeigt jeden Sensor mit Statistik, auch ohne Fund.", serrColError: "Fehler", serrColImpact: "Auswirkung", serrMore: "{count} weitere",
  serrType_jump: "Sprung im Verbrauch", serrType_dip: "Kurz abgefallen", serrType_spike: "Ausreißer", serrNoFind: "Kein Fund",
  serrWhatJump: "{was} gezählt, richtig sind {right}", serrWhatValue: "{was} gemeldet statt etwa {right}",
  serrTooMuch: "{value} zu viel", serrTooLittle: "{value} zu wenig", serrTooHigh: "{value} zu hoch", serrTooLow: "{value} zu niedrig",
  serrGoMonth: "Monat öffnen", serrGoDay: "Tag öffnen", serrGoHour: "Diese Stunde wählen", serrGoHere: "Diese Stunde ist gewählt", serrGoOnly: "Nur diese Stunde wählen", serrGoWiden: "Zeitraum bis hier erweitern", serrPrevValue: "Vorheriger Wert", serrNextValue: "Nächster Wert",
  serrEntState: "Zustand", serrEntUsed: "Verwendet in", serrEntNone: "nichts gefunden", serrEntNotProvided: "Die Integration stellt diese Entität derzeit nicht bereit, deshalb kommen keine neuen Werte.", serrEntRunsOff: "Dasselbe Gerät ist jetzt {entity}, liefert dort aber gerade keine Werte.", serrEntNoArea: "keiner", serrEntNoValue: "kein Wert, letzter am {date}", serrEntOff: "Diese Entität ist deaktiviert, deshalb kommen keine neuen Werte.", serrEntOffDevice: "Das Gerät ist deaktiviert, deshalb kommen keine neuen Werte.", serrEntOffEntry: "Der Eintrag von {name} ist deaktiviert, deshalb kommen keine neuen Werte.", serrEntGone: "Diese Entität gibt es nicht mehr, nur ihre Statistik.", serrEntRuns: "Dasselbe Gerät läuft weiter als {entity}.", serrEntPurge: "Brauchst du den Verlauf nicht mehr, kannst du ihn hier löschen: {link}.",
  serrUse: "Verbrauch {period}", serrMax: "Höchstwert {period}", serrMin: "Tiefstwert {period}", serrNoImpact: "Der Verbrauch ändert sich nicht, nur die falschen Werte.", serrNoExtreme: "Höchst- und Tiefstwert des Tages bleiben gleich, nur die gewählten Werte ändern sich.",
  serrOpen: "Ansehen und bereinigen", serrBack: "Alle Funde",
  serrNoteJump: "{when}: {was} gezählt, der Zähler stieg aber nur um {right}.", serrNoteJumpWhy: "Vermutlich hat Home Assistant den ganzen Zählerstand als neuen Verbrauch gewertet, zum Beispiel nach einer Lücke oder einem kurzen Nullwert.",
  serrNoteDip: "{when}: Der Zähler fiel auf {was}, richtig wären etwa {right}.", serrNoteDipWhy: "Springt der Wert zurück, zählt Home Assistant den Unterschied meist als neuen Verbrauch.",
  serrNoteSpike: "{when}: {was} gemeldet statt etwa {right}.", serrNoteSpikeWhy: "Der Wert liegt weit außerhalb dessen, was der Sensor sonst meldet.",
  serrNoteNone: "Hier wurde kein bekanntes Fehlermuster gefunden.", serrNoteNoneWhy: "Geprüft wurde die ganze Aufzeichnung. Sieht ein Balken trotzdem falsch aus, klick ihn an und wähl die Stunde.",
  serrNoteCycle: "Dieser Zähler beginnt regelmäßig wieder bei null.", serrNoteCycleWhy: "Darum sucht Housekeeper hier nicht selbst nach Fehlern. Sieht ein Balken falsch aus, klick ihn an und wähl die Stunde.",
  serrBusyWhy: "Eine andere Abfrage läuft gerade. Das Diagramm kannst du trotzdem nutzen.",
  serrShow: "Anzeige", serrShowUse: "Verbrauch", serrReading: "Zählerstand", serrReadingFine: "Hier ist kein Fehler zu sehen: Der Zählerstand stimmt, nur der Verbrauch wurde falsch gezählt.",
  serrLegendUse: "Verbrauch in {unit}", serrLegendRange: "Tiefst- bis Höchstwert in {unit}", serrLegendWrong: "falsch", serrLegendRight: "nach der Korrektur", serrRight: "richtig: {value}",
  serrTipOpen: "Balken anklicken, um genauer hinzusehen", serrTipPick: "Stunde anklicken, um sie zu wählen; eine zweite erweitert den Zeitraum", serrPrev: "Früher", serrNext: "Später", serrPeriod: "Zeitraum",
  serrChanges: "Das ändert sich", serrPicked: "Gewählt: {when}", serrInstead: "statt {value}", serrSame: "bleibt gleich", serrFixed: "wird berichtigt", serrNoneYet: "Noch keine Stunde gewählt.",
  serrWhole: "Alle falschen Zählerstände dieses Sensors werden zusammen bereinigt: {count}.", serrAdjust: "Zeitraum und Ersatzwert anpassen",
  serrFootData: "Ohne Daten lässt sich nichts bereinigen.", serrFootFixed: "Gib beim festen Wert eine Zahl ein.", serrFixedOne: "Mit einem festen Wert wird nur dieser eine Fund bereinigt, nicht alle zusammen.", serrOlder: "Älter als ein Jahr und deshalb nicht in der Liste: {count}", serrTipNow: "jetzt {was}, korrigiert {right}", rangeNoteMeasure: "Es braucht einen guten Wert vor und nach dem Zeitraum.",
  serrFoot: "Noch wird nichts geändert. Du siehst zuerst eine Vorschau.", serrFootPick: "Klick dich bis zur Stunde durch oder gib den Zeitraum von Hand an.", serrPreview: "Vorschau erstellen",
  serrHow: "Was wird geprüft, und was passiert beim Bereinigen?", serrHow_jump: "Home Assistant hat den ganzen Zählerstand als neuen Verbrauch gezählt, meist nach einer Lücke.",
  serrHow_dip: "Ein Zähler meldet vorübergehend zu wenig und kommt wieder zurück.", serrHow_spike: "Eine Temperatur oder ein Luftdruck liegt weit außerhalb des Üblichen, etwa 85 °C. Andere Messwerte wie Leistung schwanken von Natur aus und werden nicht geprüft.",
  serrData: "Gespeicherte Daten", serrDoNone: "Wähl einen Zeitraum, dann steht hier, was geändert wird.", serrDoSum: "Der Zählerstand bleibt. Der zu viel gezählte Verbrauch wird ab dieser Stunde aus allen Summen abgezogen.",
  serrDoReading: "Die falschen Zählerstände werden durch den Ersatzwert ersetzt und die Summen danach berichtigt.", serrDoMeasure: "Die falschen Messwerte werden durch den Ersatzwert ersetzt.",
  serrDataKind: "Daten", serrDataSince: "Vorhanden ab", serrDataFix: "Korrektur", serrDataNone: "keine", serrDataRows: "{count} Werte", serrDataRows1: "1 Wert", serrDataSums: "{count} spätere Summen", serrDataSums1: "1 spätere Summe", serrDataSame: "nichts zu ändern", serrDataGone: "Zeitraum schon gelöscht",
  serrData_long_term: "Langzeitstatistik", serrData_short_term: "Kurzzeitstatistik", serrData_states: "Rohwerte", serrDataHint_long_term: "Ein Wert pro Stunde. Bleibt dauerhaft; daraus kommen das Energie-Dashboard und die Monatswerte.", serrDataHint_short_term: "Ein Wert alle 5 Minuten. Home Assistant löscht sie nach einigen Tagen.", serrDataHint_states: "Jede einzelne Meldung des Sensors, wie im Verlauf. Home Assistant löscht sie nach einigen Tagen.",
  serrIgnore: "Kein Fehler", serrIgnored: "„{name}“ gilt nicht mehr als Fehler. Spätere Funde werden wieder gemeldet.", serrHiddenTitle: "Als „kein Fehler“ markiert", serrHiddenHint: "Diese Funde zählen nicht mit. Ein späterer Fehler desselben Sensors erscheint wieder oben.",
  serrNoteHidden: "Was hier gefunden wurde, hast du als „kein Fehler“ markiert.", serrNoteHiddenWhy: "In der Liste kannst du es wieder einblenden. Das Diagramm kannst du trotzdem nutzen.",
  serrNoteUnchecked: "Dieser Sensor wird nicht von selbst geprüft.", serrNoteUncheckedWhy: "Geprüft werden Zähler, Temperatur und Luftdruck. Sieht ein Balken falsch aus, klick ihn an und wähl die Stunde.",
  serrHowBackup: "Vor jedem Schreiben entsteht ein Backup. Die alten Werte bleiben im Journal und lassen sich zurückspielen, solange niemand die Zeilen danach verändert.",
  serrNoteUsual: "{when}: {was} gemeldet, in den Wochen ringsum waren {low} bis {high} üblich.", serrNoteUsualWhy: "Davor und danach war alles normal. Vermutlich war es nur ein kurzer falscher Messwert.", serrAllSpike: "{count} Ausreißer zwischen {from} und {to}.", serrAllSpikeWhy: "Jeder betrifft nur kurze Zeit, davor und danach war alles normal.",
  serrAllDip: "Der Zähler ist zwischen {from} und {to} mehrmals kurz abgefallen: {count}.", serrAllDipWhy: "Springt der Wert zurück, zählt Home Assistant den Unterschied meist als neuen Verbrauch. Dann sind alle Summen danach falsch.", serrAllMixed: "{count} Fehler zwischen {from} und {to}.", serrAllMixedWhy: "Falsch gezählter Verbrauch bleibt in allen Summen danach, bis heute.",
  serrAllFinds: "Alle {count} Funde", serrFind: "Fund: {when}", serrOwn: "Eigene Auswahl: {when}", serrFindHere: "hier liegt ein Fund",
  serrSpan: "{from} bis {to}", serrSpanNow: "{from} bis heute", serrShowLine: "Linie", serrShowBars: "Balken",
  serrShowSum: "Summe", serrSumSince: "Summe seit Anfang {year}", serrKeyNow: "jetzt", serrKeyFix: "korrigiert",
  serrKeySame: "{name}, unverändert", serrKeyArea: "Tiefst- bis Höchstwert", serrMean: "Mittelwert", serrHigh: "Höchstwert",
  serrLow: "Tiefstwert", serrMeanOf: "Mittelwert {when}", serrFlagMore: "zu viel gezählt", serrFlagLess: "zu wenig gezählt",
  serrFlagFine: "Stand stimmt", serrTipOpenLine: "Ins Diagramm klicken, um genauer hinzusehen", serrEach: "Diese Fehler werden einzeln bereinigt. Wähl oben einen Fund aus.", serrFootFind: "Wähl zuerst einen Fund aus.",
  serrDetails: "Details zum Datensatz", serrDetailsSub: "Was gespeichert ist, seit wann, und was davon korrigiert wird", serrFactKind: "Art", serrKindMeasure: "Messwert",
  serrKindCounter: "Zähler", serrFactLast: "Letzter Wert", serrFactSince: "Aufgezeichnet seit",
  serrFactUsual: "Über die ganze Zeit meistens", serrFactDaily: "Üblicher Verbrauch pro Tag", serrFactMissing: "Tage ohne Werte", serrFactGap: "Stunden ohne Werte direkt davor",
  serrFactChecked: "Geprüft", serrCheckedAll: "ganze Aufzeichnung", serrCheckedYear: "das letzte Jahr", serrCheckedNot: "wird nicht von selbst geprüft",
  serrNear: "Werte rund um den Fehler", serrNearOwn: "Werte rund um deine Auswahl", serrHour: "Stunde",
});
Object.assign(TEXT.en, {
  serrFound: "Errors found: {count} · Sensors: {sensors}", serrFoundHint: "Values that are probably wrong and distort the statistics or the Energy dashboard. Consumption comes first, then measurements by how far off they are.",
  serrStartHint: "Looks for wrong values in counters and measurements over the last year. Only reads; nothing changes before a preview and your confirmation.",
  serrNone: "No known error pattern found", serrNoneSub: "If a value still looks wrong, open the sensor and pick the hour in the chart.",
  serrAgain: "Check again", serrChecked: "Checked: {count} sensors, {when}", serrProgress: "Checking: {done} of {total}", serrFailed: "The check failed ({error}).",
  serrTodo: "New sensor errors found: {count}", serrTodo1: "New sensor error found",
  serrWeekly: "Check once a week automatically", serrWeeklyHint: "Only reads, in small portions with breaks, and waits while the recorder is busy. New findings appear in the overview under Maintenance until you have opened this list.",
  serrPick: "Look at another sensor", serrOther: "Another sensor", serrOtherHint: "Shows every sensor with statistics, also without a finding.", serrColError: "Error", serrColImpact: "Effect", serrMore: "{count} more",
  serrType_jump: "Jump in consumption", serrType_dip: "Dropped briefly", serrType_spike: "Outlier", serrNoFind: "Nothing found",
  serrWhatJump: "{was} counted, {right} is right", serrWhatValue: "{was} reported instead of about {right}",
  serrTooMuch: "{value} too much", serrTooLittle: "{value} too little", serrTooHigh: "{value} too high", serrTooLow: "{value} too low",
  serrGoMonth: "Open month", serrGoDay: "Open day", serrGoHour: "Pick this hour", serrGoHere: "This hour is picked", serrGoOnly: "Pick only this hour", serrGoWiden: "Widen the period to here", serrPrevValue: "Previous value", serrNextValue: "Next value",
  serrEntState: "State", serrEntUsed: "Used in", serrEntNone: "nothing found", serrEntNotProvided: "The integration does not provide this entity at the moment, so no new values arrive.", serrEntRunsOff: "The same device is now {entity}, but delivers no values there at the moment.", serrEntNoArea: "none", serrEntNoValue: "no value, the last one on {date}", serrEntOff: "This entity is disabled, so no new values arrive.", serrEntOffDevice: "The device is disabled, so no new values arrive.", serrEntOffEntry: "The entry of {name} is disabled, so no new values arrive.", serrEntGone: "This entity no longer exists, only its statistics.", serrEntRuns: "The same device goes on as {entity}.", serrEntPurge: "If you no longer need the history, you can delete it here: {link}.",
  serrUse: "Consumption {period}", serrMax: "Highest value {period}", serrMin: "Lowest value {period}", serrNoImpact: "The consumption stays the same, only the wrong values change.", serrNoExtreme: "The highest and lowest value of the day stay the same, only the picked values change.",
  serrOpen: "View and clean up", serrBack: "All findings",
  serrNoteJump: "{when}: {was} counted, but the counter only rose by {right}.", serrNoteJumpWhy: "Home Assistant probably took the whole reading for new consumption, for example after a gap or a short zero.",
  serrNoteDip: "{when}: the counter fell to {was}, about {right} would be right.", serrNoteDipWhy: "When the value jumps back, Home Assistant usually counts the difference as new consumption.",
  serrNoteSpike: "{when}: {was} reported instead of about {right}.", serrNoteSpikeWhy: "The value is far outside what the sensor usually reports.",
  serrNoteNone: "No known error pattern was found here.", serrNoteNoneWhy: "The whole recording was checked. If a bar still looks wrong, click it and pick the hour.",
  serrNoteCycle: "This counter starts again at zero regularly.", serrNoteCycleWhy: "That is why Housekeeper does not look for errors here by itself. If a bar looks wrong, click it and pick the hour.",
  serrBusyWhy: "Another query is running. You can use the chart anyway.",
  serrShow: "Show", serrShowUse: "Consumption", serrReading: "Reading", serrReadingFine: "There is no error to see here: the reading is right, only the consumption was counted wrong.",
  serrLegendUse: "Consumption in {unit}", serrLegendRange: "Lowest to highest value in {unit}", serrLegendWrong: "wrong", serrLegendRight: "after the correction", serrRight: "right: {value}",
  serrTipOpen: "Click a bar for a closer look", serrTipPick: "Click an hour to pick it; a second one widens the period", serrPrev: "Earlier", serrNext: "Later", serrPeriod: "Period",
  serrChanges: "What changes", serrPicked: "Picked: {when}", serrInstead: "instead of {value}", serrSame: "stays the same", serrFixed: "is corrected", serrNoneYet: "No hour picked yet.",
  serrWhole: "All wrong readings of this counter are cleaned up together: {count}.", serrAdjust: "Adjust period and replacement",
  serrFootData: "Without data there is nothing to clean up.", serrFootFixed: "Enter a number for the fixed value.", serrFixedOne: "With a fixed value only this one finding is cleaned up, not all of them together.", serrOlder: "Older than a year and therefore not in the list: {count}", serrTipNow: "now {was}, corrected {right}", rangeNoteMeasure: "A good value before and after the period is needed.",
  serrFoot: "Nothing changes yet. You see a preview first.", serrFootPick: "Click down to the hour or enter the period by hand.", serrPreview: "Create preview",
  serrHow: "What is checked, and what happens when cleaning up?", serrHow_jump: "Home Assistant counted the whole reading as new consumption, mostly after a gap.",
  serrHow_dip: "A counter reports too little for a while and comes back.", serrHow_spike: "A temperature or an air pressure is far outside the usual, 85 °C for example. Other measurements such as power vary by nature and are not checked.",
  serrData: "Stored data", serrDoNone: "Pick a period, then you see here what changes.", serrDoSum: "The reading stays. The consumption counted too much is taken off all sums from this hour on.",
  serrDoReading: "The wrong readings are replaced and the sums after them corrected.", serrDoMeasure: "The wrong measurements are replaced.",
  serrDataKind: "Data", serrDataSince: "Available from", serrDataFix: "Correction", serrDataNone: "none", serrDataRows: "{count} values", serrDataRows1: "1 value", serrDataSums: "{count} later sums", serrDataSums1: "1 later sum", serrDataSame: "nothing to change", serrDataGone: "period already deleted",
  serrData_long_term: "Long-term statistics", serrData_short_term: "Short-term statistics", serrData_states: "Raw values", serrDataHint_long_term: "One value per hour. Kept for good; the Energy dashboard and the monthly values come from it.", serrDataHint_short_term: "One value every 5 minutes. Home Assistant deletes them after some days.", serrDataHint_states: "Every single report of the sensor, as in the history. Home Assistant deletes them after some days.",
  serrIgnore: "Not an error", serrIgnored: "“{name}” no longer counts as an error. Later findings are reported again.", serrHiddenTitle: "Marked as not an error", serrHiddenHint: "These findings do not count. A later error of the same sensor appears above again.",
  serrNoteHidden: "You marked what was found here as not an error.", serrNoteHiddenWhy: "You can show it again in the list. You can use the chart anyway.",
  serrNoteUnchecked: "This sensor is not checked automatically.", serrNoteUncheckedWhy: "Counters, temperature and air pressure are checked. If a bar looks wrong, click it and pick the hour.",
  serrHowBackup: "A backup is created before every write. The old values stay in the journal and can be put back as long as nobody changes the rows afterwards.",
  serrNoteUsual: "{when}: {was} reported, {low} to {high} was usual in the weeks around it.", serrNoteUsualWhy: "Everything was normal before and after. It was probably just a short wrong reading.", serrAllSpike: "{count} outliers between {from} and {to}.", serrAllSpikeWhy: "Each one affects a short time only, everything was normal before and after.",
  serrAllDip: "The counter dropped briefly several times between {from} and {to}: {count}.", serrAllDipWhy: "When the value jumps back, Home Assistant usually counts the difference as new consumption. Then all sums after it are wrong.", serrAllMixed: "{count} errors between {from} and {to}.", serrAllMixedWhy: "Consumption that was counted wrong stays in all sums after it, up to today.",
  serrAllFinds: "All {count} findings", serrFind: "Finding: {when}", serrOwn: "Your own pick: {when}", serrFindHere: "there is a finding here",
  serrSpan: "{from} to {to}", serrSpanNow: "{from} until today", serrShowLine: "Line", serrShowBars: "Bars",
  serrShowSum: "Sum", serrSumSince: "Sum since the start of {year}", serrKeyNow: "now", serrKeyFix: "corrected",
  serrKeySame: "{name}, unchanged", serrKeyArea: "Lowest to highest value", serrMean: "Mean", serrHigh: "Highest value",
  serrLow: "Lowest value", serrMeanOf: "Mean {when}", serrFlagMore: "counted too much", serrFlagLess: "counted too little",
  serrFlagFine: "Reading is right", serrTipOpenLine: "Click the chart for a closer look", serrEach: "These errors are cleaned up one by one. Pick a finding above.", serrFootFind: "Pick a finding first.",
  serrDetails: "Details of the data", serrDetailsSub: "What is stored, since when, and what of it is corrected", serrFactKind: "Kind", serrKindMeasure: "Measurement",
  serrKindCounter: "Counter", serrFactLast: "Last value", serrFactSince: "Recorded since",
  serrFactUsual: "Mostly, over the whole time", serrFactDaily: "Usual consumption per day", serrFactMissing: "Days without values", serrFactGap: "Hours without values right before",
  serrFactChecked: "Checked", serrCheckedAll: "the whole recording", serrCheckedYear: "the last year", serrCheckedNot: "not checked automatically",
  serrNear: "Values around the error", serrNearOwn: "Values around your pick", serrHour: "Hour",
});
