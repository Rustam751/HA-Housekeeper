// Example data for scripts/ui-check.mjs: cleanup, repair, journal and exceptions (address with demo=care).
(() => {
  const H = 36e5, now = Date.now(), iso = h => new Date(now - h * H).toISOString(), D = 24;
  const objects = [], findings = [], edges = [];
  const ob = (object_type, object_id, name, status = "active", x = {}) => { const o = { object_type, object_id, name, status, reason: status === "active" ? "state_available" : "state_missing", labels: [], status_since: iso(24 * 60), ...x }; objects.push(o); return o; };
  const fi = (rule_id, object_id, classification, days, x = {}) => { const f = { key: `${rule_id}|${object_id}|${x.affected_object || ""}`, rule_id, object_id, classification, first_detected_at: iso(D * days), confidence: .75, impact: "medium", ignored: false, ignored_by: null, evidence: [], ...x }; findings.push(f); return f; };
  const ent = (id, name, platform, status = "active", x = {}) => ob("entity", id, name, status, { platform, ...x });
  for (const [id, name] of [["garten", "Garten"], ["keller", "Keller"], ["flur", "Flur"], ["bad", "Bad"]]) ob("area", id, name);
  ob("device", "wechselrichter", "Mikrowechselrichter", "active", { manufacturer: "Hoymiles", mark: { kind: "expected_offline", reason: "Nachts aus", until: null, window: { mode: "time", from: "20:00", to: "08:00" }, at: iso(D * 70) }, marked_keep: true });
  ob("device", "poolpumpe", "Poolpumpe", "active", { manufacturer: "Shelly", mark: { kind: "seasonal", reason: "Mai bis September", until: iso(48), at: iso(D * 200) }, mark_due: true, marked_keep: true });
  // disable first
  for (const [id, name, pf, cl, days] of [["sensor.alte_wetterstation_temp", "Alte Wetterstation Temperatur", "netatmo", "orphaned", 61], ["sensor.alte_wetterstation_feuchte", "Alte Wetterstation Luftfeuchte", "netatmo", "orphaned", 61], ["sensor.alte_wetterstation_druck", "Alte Wetterstation Luftdruck", "netatmo", "orphaned", 61], ["switch.weihnachtsbaum", "Weihnachtsbaum 2025", "tuya", "unavailable", 340], ["light.partylicht", "Partylicht", "tuya", "unavailable", 122], ["sensor.drucker_toner", "Drucker Toner", "ipp", "unavailable", 48], ["media_player.kuechenradio", "Küchenradio", "cast", "unavailable", 37], ["binary_sensor.fenster_gaestezimmer", "Fenster Gästezimmer", "zha", "unavailable", 33], ["sensor.handy_alt_akku", "Altes Handy Akku", "mobile_app", "orphaned", 92], ["device_tracker.handy_alt", "Altes Handy", "mobile_app", "orphaned", 92]]) { ent(id, name, pf, cl); fi(cl === "orphaned" ? "entity.orphaned" : "entity.state_unavailable", id, cl, days, { confidence: cl === "orphaned" ? .95 : .75 }); }
  ob("device", "tv_alt", "Fernseher Gästezimmer", "active", { manufacturer: "Samsung", model: "UE40", platform: "samsungtv" }); ent("media_player.tv_alt", "Fernseher Gästezimmer", "samsungtv", "unavailable", { device_id: "tv_alt" });
  ob("device", "plug_alt", "Steckdose Keller alt", "active", { manufacturer: "TP-Link", model: "HS110", platform: "tplink" }); ent("switch.plug_alt", "Steckdose Keller alt", "tplink", "unavailable", { device_id: "plug_alt" });
  // no longer provided
  for (const [id, name, pf, days] of [["sensor.fritz_gast_ssid", "FRITZ!Box Gast-SSID", "fritz", 19], ["sensor.fritz_dsl_reserve", "FRITZ!Box DSL-Reserve", "fritz", 19], ["button.shelly_reboot_alt", "Shelly Neustart (alt)", "shelly", 9]]) { ent(id, name, pf, "orphaned", { reason: "not_provided" }); fi("entity.not_provided", id, "orphaned", days, { confidence: 1 }); }
  // quarantine
  const quarantine = [["sensor.pool_alt_temp", "Alte Poolsonde Temperatur", "esphome", 21], ["sensor.pool_alt_ph", "Alte Poolsonde pH", "esphome", 21], ["switch.pumpe_alt", "Alte Teichpumpe", "tuya", 16], ["sensor.stromzaehler_alt", "Alter Stromzähler", "mqtt", 9], ["light.schrank_alt", "Schranklicht alt", "hue", 3]].map(([id, name, pf, days]) => { ent(id, name, pf, "disabled"); return { object_id: id, object_type: "entity", since: iso(D * days), plan_id: `q_${id}` }; });
  // in use
  ent("sensor.wasser_zaehler", "Wasserzähler", "mqtt"); ent("sensor.garten_wasser", "Gartenwasser", "mqtt"); ent("sensor.pool_temp", "Pool Temperatur", "esphome"); ent("sensor.strom_gesamt", "Strom gesamt", "mqtt"); ent("light.flur", "Licht Flur", "hue"); ent("light.terrasse", "Licht Terrasse", "hue"); ent("sensor.klima_luftdruck", "Klima Luftdruck", "daikin"); ent("sensor.uv_index", "UV-Index", "met"); ent("sensor.mondphase", "Mondphase", "moon"); ent("switch.led_router", "Router LED", "fritz");
  for (const [id, name] of [["morgens", "Rollläden morgens"], ["wasser", "Wasserverbrauch melden"], ["garten", "Garten bewässern"], ["flur", "Flurlicht bei Bewegung"], ["pool", "Poolpumpe steuern"], ["klima", "Klima bei Hitze"]]) ob("automation", `automation.${id}`, name);
  ob("script", "script.gute_nacht", "Gute Nacht");
  for (const [a, e] of [["wasser", "sensor.wasser_zaehler"], ["garten", "sensor.garten_wasser"], ["pool", "sensor.pool_temp"], ["wasser", "sensor.strom_gesamt"], ["flur", "light.flur"], ["flur", "light.terrasse"]]) edges.push({ source: `automation:automation.${a}`, target: `entity:${e}`, relation: "TARGETS", confidence: "certain" });
  // references into nothing
  for (const [a, miss, days] of [["automation.garten", "sensor.regen_menge", 12], ["automation.morgens", "sensor.regen_menge", 12], ["script.gute_nacht", "light.nachttisch_links", 26]]) fi(`${a.split(".")[0]}.missing_entity`, a, "broken_reference", days, { affected_object: miss, impact: "high", confidence: 1 });
  // devices that stay silent
  for (const [id, name, m, mod, days, n] of [["bewegung_flur", "Bewegungsmelder Flur", "Aqara", "RTCGQ11LM", 23, 4], ["thermostat_bad", "Thermostat Bad", "Eurotronic", "Spirit", 11, 6]]) { ob("device", id, name, "unavailable", { manufacturer: m, model: mod, area_id: id.includes("bad") ? "bad" : "flur", entity_count: n }); ent(`sensor.${id}`, name, "zha", "unavailable", { device_id: id, marked_keep: true }); fi("device.down", id, "unavailable", days, { impact: "high", confidence: 1 }); edges.push({ source: "automation:automation.flur", target: `entity:sensor.${id}`, relation: "TRIGGERS_ON", confidence: "certain" }); }
  // decisions and notes
  const dec = (rule, id, cl, kind, reason, untilDays, x = {}) => fi(rule, id, cl, 70, { ignored: true, ignored_by: "user", ignore_info: { kind, reason, until: untilDays == null ? null : iso(-D * untilDays), at: iso(D * 40) }, ...x });
  dec("automation.unused", "automation.klima", "unused", "keep", "Läuft nur im Sommer", 120); dec("entity.state_unavailable", "sensor.klima_luftdruck", "unavailable", "snooze", "Techniker kommt im Januar", 16); dec("entity.state_unavailable", "light.terrasse", "unavailable", "false_alarm", "Funk ist dort schwach, stört nicht", 300);
  fi("entity.state_unavailable", "sensor.pool_temp", "unavailable", 95, { resurfaced: true, ignore_info: { kind: "snooze", reason: "Im Winter unwichtig", until: iso(24 * 3) } });
  
  ob("device", "steckdose_reserve", "Steckdose Reserve", "active", { manufacturer: "Shelly", mark: { kind: "spare", reason: "Ersatz im Schrank", until: null, at: iso(D * 90) }, marked_keep: true, excepted: true });
  ent("switch.steckdose_reserve", "Steckdose Reserve", "shelly", "active", { device_id: "steckdose_reserve", status_since: iso(D * 51), marked_keep: true });
  const rule = (id, kind, targets, x) => ({ id, kind, targets, action: "hide", scope: "always", enabled: true, note: "", days: null, ...x });
  const RULES = [rule("r1", "area", ["garten"], { action: "delay", days: 3, note: "Batterien schwächeln im Winter", effect: { hold: 5, due: 1, objects: 6, reach: 14, hits: [["sensor.garten_wasser", "Gartenwasser", 2], ["light.terrasse", "Licht Terrasse", 1]].map(([object_id, name, findings]) => ({ object_id, name, findings })) } }), rule("r2", "integration", ["tuya"], { note: "Cloud hängt öfter", effect: { hide: 7, objects: 4, reach: 11, hits: [["switch.weihnachtsbaum", "Weihnachtsbaum 2025", 1], ["light.partylicht", "Partylicht", 1], ["switch.pumpe_alt", "Alte Teichpumpe", 5]].map(([object_id, name, findings]) => ({ object_id, name, findings })) }, review_days: 90, review_at: iso(24 * 4) }), rule("r3", "pattern", ["browser_mod_*"], { on: "device", note: "Tablets und Browser", effect: { hide: 12, objects: 9 } }), rule("r4", "entity", ["sensor.uv_index"], { note: "", effect: { hide: 0, objects: 0, reach: 0 } }), rule("r5", "domain", ["update"], { enabled: false, note: "Beim Umzug gebraucht", effect: { hide: 0, objects: 0, reach: 0 } }), rule("v1", "area", ["bad"], { scope: "vacation", note: "Heizung läuft abgesenkt", effect: { hide: 2, objects: 2 } }), rule("v2", "integration", ["cast"], { scope: "vacation", effect: { hide: 1, objects: 1 } })];
  const EXC = { rules: RULES, areas: [["garten", "Garten"], ["bad", "Bad"]].map(([id, name]) => ({ id, name })), labels: [], integrations: [["tuya", "Tuya"], ["cast", "Google Cast"]].map(([id, name]) => ({ id, name })), domains: [{ id: "update", name: "update" }], devices: [], entities: [], vacation: { entity: "input_boolean.urlaub", state: "off", grace_hours: 24, grace_max: 720, ended_at: iso(24 * 74) }, days_max: 365 };
  // journal
  const pl = (plan_id, h, status, kinds, objects_, x = {}) => { const n = x.n ?? objects_.length, ran = !["dry_run"].includes(status); return { plan_id, created_at: iso(h), status, executed: ran, run: ran, via: null, finished_at: ran ? iso(h - .1) : null, undoable: false, file_snapshot_dropped: false, summary: { total: n, ok: n, review: 0, blocked: 0 }, followup: null, followup_until: null, objects: objects_, done_objects: ran ? objects_ : [], done_count: ran ? n : 0, kinds: ran ? kinds : [], kind_counts: { [kinds[0]]: ran ? x.done_count ?? n : n }, names: objects_.map(id => objects.find(o => o.object_id === id)?.name || id), repaired: [], ...x }; };
  const PLANS = [
    pl("p1", 3, "dry_run", ["replace_references"], ["sensor.regen_menge"], { via: "mcp", n: 2, summary: { total: 2, ok: 2, review: 0, blocked: 0 } }),
    pl("p2", 44, "verified", ["disable_entity"], ["binary_sensor.keller_alt", "sensor.keller_alt"], { followup: "regression", undoable: true }),
    pl("p3", 30, "dry_run", ["disable_entity"], ["sensor.alte_wetterstation_temp", "sensor.alte_wetterstation_feuchte", "sensor.alte_wetterstation_druck"]),
    pl("p4", 72, "verified", ["disable_entity"], ["light.schrank_alt"], { followup: "watching", followup_until: iso(-24 * 4), undoable: true }),
    pl("p5", 24 * 9, "verified", ["disable_entity"], ["sensor.stromzaehler_alt"], { followup: "clean", undoable: true }),
    pl("p6", 24 * 12, "verified", ["repair_counter"], ["sensor.strom_gesamt"], { undoable: true, repaired: ["sensor.strom_gesamt"] }),
    pl("p7", 24 * 21, "partial", ["remove_entity"], ["sensor.muell_alt_1", "sensor.muell_alt_2", "sensor.muell_alt_3"], { done_count: 2, summary: { total: 3, ok: 2, review: 0, blocked: 1 } }),
    pl("p8", 24 * 21.2, "verified", ["disable_entity"], ["sensor.pool_alt_temp", "sensor.pool_alt_ph"], { followup: "clean", undoable: true }),
    pl("p9", 24 * 38, "verified", ["exchange_device"], ["sonde_pool"], { followup: "clean" }),
    pl("p10", 24 * 52, "verified", ["purge_statistics"], ["sensor.gas_alt"], { n: 11 }),
    pl("p11", 24 * 66, "undone", ["disable_entity"], ["light.terrasse"], {}),
    pl("p12", 24 * 80, "verified", ["remove_device"], ["bridge_alt"], { n: 1 }),
    pl("p13", 24 * 101, "verified", ["remove_entity"], ["sensor.x1"], { n: 23 }),
    pl("p14", 24 * 128, "verified", ["disable_entity"], ["sensor.x2"], { n: 8, followup: "clean" }),
  ];
  const REMOVED = [["sensor.muell_alt_1", "Müllabfuhr Papier (alt)", "remove_entity", "entity", 21], ["sensor.muell_alt_2", "Müllabfuhr Bio (alt)", "remove_entity", "entity", 21], ["bridge_alt", "Alte Hue Bridge", "remove_device", "device", 80], ["sensor.gas_alt", "Alter Gaszähler", "purge_statistics", "statistics", 52]].map(([object_id, name, kind, group, d]) => ({ object_id, name, kind, group, at: iso(D * d), irreversible: true }));
  // sensor errors
  const T = Math.floor((now - 9 * 24 * H) / H) * 3600, eff = (before, after) => ({ period: "month", start: T - 86400 * 5, end: T + 86400 * 25, before, after });
  const SERR = [
    { statistic_id: "sensor.wasser_zaehler", name: "Wasserzähler", unit: "m³", findings: [{ type: "dip", rows: { long_term: 2 }, bad_first: T, bad_last: T + 7200, low: 41.5, high: 41.5, good_before: 91.69, good_after: 91.8, suggest: { from: T - 1800, to: T + 8999 }, effect: eff(57.9, 7.6), impact: .85 }] },
    { statistic_id: "sensor.garten_wasser", name: "Gartenwasser", unit: "m³", findings: [{ type: "jump", bad_first: T - 86400 * 4, bad_last: T - 86400 * 4 + 3599, good_before: 80.559, good_after: 80.572, counted: 80.572, right: .013, gap: 2, suggest: { from: T - 86400 * 4 - 7200, to: T - 86400 * 4 + 3599 }, effect: eff(83.1, 2.5), impact: .91 }] },
    { statistic_id: "sensor.pool_temp", name: "Pool Temperatur", unit: "°C", kind: "measurement", findings: [{ type: "spike", rows: { long_term: 1 }, bad_first: T - 86400 * 2, bad_last: T - 86400 * 2 + 600, low: 21.4, high: 85, good_before: 21.4, good_after: 21.5, suggest: { from: T - 86400 * 2, to: T - 86400 * 2 + 600 }, impact: .1 }] },
  ];
  const WATCH = { available: true, enabled: true, running: null, error: "", last: { at: iso(30), items: SERR, checked: 214, cycles: 0 }, new: 0, new_names: [], hidden: [] };
  window.CAREDATA = data => {
    Object.assign(data, { objects, findings, edges, quarantine, recurring_devices: [{ device_id: "tuya_leiste", name: "Steckdosenleiste Büro", forgotten_at: iso(D * 26), domains: ["tuya"] }], resting_decisions: [{ key: "entity.orphaned|sensor.gibt_es_nicht_mehr|", kind: "keep", reason: "Kommt mit dem neuen Router wieder", until: null, seen: iso(D * 130) }] });
    data.meta.object_count = objects.length; data.meta.quarantine_days = 14; data.meta.status_counts = {}; for (const o of objects) data.meta.status_counts[o.status] = (data.meta.status_counts[o.status] || 0) + 1;
  };
  window.CARE = (t, msg) => {
    if (t.endsWith("/plan_detail")) { const p = PLANS.find(x => x.plan_id === msg.plan_id); return { ...p, actions: (p.objects || []).map(object_id => ({ kind: Object.keys(p.kind_counts)[0], object_id, name: object_id, verdict: "ok", reasons: [], used_by: [], result: { state: "done" } })), followup: p.followup === "regression" ? { state: "regression", new_count: 1, new: [{ classification: "problem", object_id: "automation.flur" }] } : null }; }
    if (t.endsWith("/plan_list")) return { plans: PLANS, purges: [], removed: REMOVED };
    if (t.endsWith("/exceptions")) return EXC;
    if (/\/sensor_watch(_do)?$/.test(t)) return WATCH;
  };
})();
