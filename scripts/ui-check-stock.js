// Example data for scripts/ui-check.mjs: inventory, apps and integrations, dependencies (address with demo=stock): one small home.
(() => {
  const H = 36e5, D = 24, now = Date.now(), iso = h => new Date(now - h * H).toISOString(), MB = 1048576, GB = 1073741824;
  const objects = [], edges = [], seen = new Map();
  const ob = (object_type, object_id, name, status = "active", x = {}) => { const o = { object_type, object_id, name, status, reason: status === "active" ? "state_available" : status === "disabled" ? "disabled_by_user" : status === "orphaned" ? "not_provided" : "state_missing", labels: [], status_since: iso(D * (x.days ?? 60)), ...x }; objects.push(o); seen.set(`${object_type}:${object_id}`, o); return o; };
  const ed = (source, relation, target, location, confidence = "certain") => edges.push({ source, target, relation, confidence, ...(location ? { location } : {}) });
  for (const [id, name] of [["wohnzimmer", "Wohnzimmer"], ["kueche", "Küche"], ["flur", "Flur"], ["bad", "Bad"], ["schlafzimmer", "Schlafzimmer"], ["garten", "Garten"], ["keller", "Keller"]]) ob("area", id, name);
  ob("label", "wichtig", "Wichtig");
  // integrations: [domain, name, version, entries [[id, name, status, extra]], custom, hacs]
  const ce = (id, domain, integ, name, status = "active", x = {}) => ob("config_entry", id, name, status, { domain, integration_name: integ, state: status === "problem" ? "setup_retry" : status === "disabled" ? "not_loaded" : "loaded", reason: status === "problem" ? "setup_retry" : "enabled", source: "user", title: name, entity_count: 0, device_count: 0, integration_version: "2026.12.3", ...x });
  const hacs = (id, full_name, inst, avail) => ({ id, full_name, installed_version: inst, available_version: avail, pending_update: inst !== avail });
  ce("hue", "hue", "Philips Hue", "Hue Bridge"); ce("shelly1", "shelly", "Shelly", "Shelly Waschmaschine"); ce("shelly2", "shelly", "Shelly", "Shelly Gartenpumpe", "problem", { error: "Verbindung zu 192.168.1.61 abgelaufen", days: 2 });
  ce("mqtt", "mqtt", "MQTT", "Mosquitto"); ce("z2m", "zha", "Zigbee Home Automation", "Zigbee-Stick"); ce("fritz", "fritz", "FRITZ!Box Tools", "FRITZ!Box 7590"); ce("met", "met", "Met.no", "Wetter Zuhause"); ce("cast", "cast", "Google Cast", "Google Cast");
  ce("sonos", "sonos", "Sonos", "Sonos"); ce("mobile", "mobile_app", "Mobile App", "Handy von Anna"); ce("tuya", "tuya", "Tuya", "Tuya Cloud", "problem", { reauth: true, state: "setup_error", error: "Anmeldung abgelaufen", days: 5 }); ce("ipp", "ipp", "Drucker (IPP)", "Laserdrucker", "disabled", { days: 140 });
  ce("alexa", "alexa_media", "Alexa Media Player", "Alexa", "active", { custom: true, integration_version: "5.7.2", hacs: hacs("1", "alandtse/alexa_media_player", "5.7.2", "5.8.0") });
  ce("dreame", "dreame_vacuum", "Dreame Vacuum", "Saugroboter", "active", { custom: true, integration_version: "2.0.0", hacs: hacs("2", "Tasshack/dreame-vacuum", "2.0.0", "2.0.0") });
  ce("hacs", "hacs", "HACS", "HACS", "active", { custom: true, integration_version: "2.0.5", hacs: hacs("3", "hacs/integration", "2.0.5", "2.0.5") });
  ce("awtrix", "awtrix", "AWTRIX", "Pixeluhr", "active", { custom: true, integration_version: "1.4.0", hacs: hacs("4", "example/awtrix", "1.4.0", "1.4.0") });
  ob("integration", "meross_lan", "Meross LAN", "disabled", { domain: "meross_lan", integration_version: "5.4.1", custom: true, entity_count: 0, hacs: hacs("5", "krahabb/meross_lan", "5.4.1", "5.4.1"), reason: "not_loaded" });
  for (const [slug, name, state, v, latest] of [["core_mosquitto", "Mosquitto broker", "started", "6.5.1", "6.5.1"], ["a0d7b954_vscode", "Studio Code Server", "stopped", "5.19.3", "5.21.0"], ["core_samba", "Samba share", "started", "12.5.4", "12.5.4"], ["45df7312_zigbee2mqtt", "Zigbee2MQTT", "started", "2.7.0", "2.7.1"], ["core_whisper", "Whisper", "started", "3.0.2", "3.0.2"]]) ob("app", slug, name, state === "started" ? "active" : "stopped", { state, version: v, version_latest: latest, update_available: v !== latest, reason: state, days: 12 });
  ed("config_entry:mqtt", "CONNECTED", "app:core_mosquitto", null, "probable");
  // devices and their entities: [id, name, area, entry, maker, model, status, [[entity, name, status, x]]]
  const DEV = [
    ["wama", "Waschmaschine", "keller", "shelly1", "Shelly", "Plug S", "active", [["sensor.waschmaschine_leistung", "Waschmaschine Leistung"], ["sensor.waschmaschine_energie", "Waschmaschine Energie"], ["switch.waschmaschine", "Waschmaschine"]]],
    ["pumpe", "Gartenpumpe", "garten", "shelly2", "Shelly", "1PM", "unavailable", [["switch.gartenpumpe", "Gartenpumpe", "unavailable", { days: 2 }], ["sensor.gartenpumpe_leistung", "Gartenpumpe Leistung", "unavailable", { days: 2 }]]],
    ["bew_flur", "Bewegungsmelder Flur", "flur", "z2m", "Aqara", "RTCGQ11LM", "active", [["binary_sensor.flur_bewegung", "Flur Bewegung"], ["sensor.flur_helligkeit", "Flur Helligkeit"], ["sensor.flur_bewegung_batterie", "Flur Bewegung Batterie"]]],
    ["tuer", "Haustürkontakt", "flur", "z2m", "Aqara", "MCCGQ11LM", "active", [["binary_sensor.haustuer", "Haustür", "active", { labels: ["wichtig"] }], ["sensor.haustuer_batterie", "Haustür Batterie"]]],
    ["thermo", "Thermostat Bad", "bad", "z2m", "Eurotronic", "Spirit", "active", [["climate.bad", "Heizung Bad"], ["sensor.bad_temperatur", "Bad Temperatur"], ["sensor.bad_feuchte", "Bad Luftfeuchte"]]],
    ["hue_flur", "Deckenlampe Flur", "flur", "hue", "Signify", "LCA001", "active", [["light.flur", "Licht Flur"]]],
    ["hue_wz", "Stehlampe Wohnzimmer", "wohnzimmer", "hue", "Signify", "LCT024", "active", [["light.stehlampe", "Stehlampe"]]],
    ["hue_kueche", "Lampe Küche", "kueche", "hue", "Signify", "LTW010", "active", [["light.kueche", "Licht Küche"]]],
    ["sonos_wz", "Sonos Wohnzimmer", "wohnzimmer", "sonos", "Sonos", "One", "active", [["media_player.wohnzimmer", "Sonos Wohnzimmer"]]],
    ["router", "FRITZ!Box 7590", "keller", "fritz", "AVM", "7590", "active", [["sensor.fritz_download", "Download"], ["binary_sensor.internet", "Internet verbunden"], ["sensor.fritz_gast_ssid", "Gast-SSID", "orphaned", { days: 19 }]]],
    ["handy", "Handy von Anna", null, "mobile", "Google", "Pixel 9", "active", [["device_tracker.anna", "Anna"], ["sensor.anna_akku", "Anna Akku"]]],
    ["steckdose", "Steckdose Lichterkette", "garten", "tuya", "Tuya", "Smart Plug", "unavailable", [["switch.lichterkette", "Lichterkette", "unavailable", { days: 5 }]]],
    ["drucker", "Laserdrucker", "keller", "ipp", "Brother", "HL-L2350", "disabled", [["sensor.drucker_toner", "Drucker Toner", "disabled", { days: 140 }]]],
    ["robbi", "Saugroboter", "wohnzimmer", "dreame", "Dreame", "L10s", "active", [["vacuum.robbi", "Saugroboter"], ["sensor.robbi_flaeche", "Gereinigte Fläche"]]],
    ["echo", "Echo Küche", "kueche", "alexa", "Amazon", "Echo Dot", "active", [["media_player.echo_kueche", "Echo Küche"]]],
    ["uhr", "Pixeluhr", "kueche", "awtrix", "Ulanzi", "TC001", "active", [["light.pixeluhr", "Pixeluhr Anzeige"]]],
  ];
  for (const [id, name, area, entry, manufacturer, model, status, list] of DEV) {
    ob("device", id, name, status, { manufacturer, model, area_id: area, config_entry_ids: [entry], entity_count: list.length, days: list[0][3]?.days });
    const e = seen.get(`config_entry:${entry}`); e.device_count++; e.entity_count += list.length;
    ed(`config_entry:${entry}`, "OWNS", `device:${id}`); if (area) ed(`area:${area}`, "CONTAINS", `device:${id}`);
    for (const [eid, ename, est, x] of list) { ob("entity", eid, ename, est, { platform: e.domain, device_id: id, config_entry_id: entry, area_id: area, last_changed: iso(3), ...x }); ed(`device:${id}`, "PROVIDES", `entity:${eid}`); ed(`config_entry:${entry}`, "PROVIDES", `entity:${eid}`); }
  }
  for (const [id, name, pf, entry, x] of [["weather.zuhause", "Wetter Zuhause", "met", "met"], ["sensor.strom_gesamt", "Strom gesamt", "mqtt", "mqtt", { labels: ["wichtig"] }], ["input_boolean.urlaub", "Urlaubsmodus", "input_boolean"], ["input_boolean.gaeste", "Gäste da", "input_boolean", null, { last_changed: iso(D * 210) }], ["input_number.alte_schwelle", "Alte Schwelle", "input_number", null, { last_changed: iso(D * 420) }], ["timer.flurlicht", "Flurlicht-Timer", "timer"], ["input_datetime.wecker", "Wecker", "input_datetime"]]) {
    ob("entity", id, name, "active", { platform: pf, config_entry_id: entry || null, last_changed: iso(5), ...x }); if (entry) { seen.get(`config_entry:${entry}`).entity_count++; ed(`config_entry:${entry}`, "PROVIDES", `entity:${id}`); }
  }
  const A = (id, name, uses, status, x) => { ob("automation", `automation.${id}`, name, status, { reason: status === "disabled" ? "disabled_by_user" : "state_available", ...x }); for (const [rel, t, loc] of uses) ed(`automation:automation.${id}`, rel, t.includes(":") ? t : `entity:${t}`, loc); };
  A("flurlicht", "Flurlicht bei Bewegung", [["TRIGGERS_ON", "binary_sensor.flur_bewegung", "triggers[0]"], ["USES_AS_CONDITION", "sensor.flur_helligkeit", "conditions[0]"], ["TARGETS", "light.flur", "actions[0]"], ["TARGETS", "timer.flurlicht", "actions[1]"]]);
  A("alarm", "Alarm bei Abwesenheit", [["TRIGGERS_ON", "binary_sensor.flur_bewegung", "triggers[0]"], ["TRIGGERS_ON", "binary_sensor.haustuer", "triggers[1]"], ["USES_AS_CONDITION", "input_boolean.urlaub", "conditions[0]"], ["TARGETS", "media_player.echo_kueche", "actions[0]"]]);
  A("licht_aus", "Licht aus, wenn niemand da ist", [["USES_AS_CONDITION", "binary_sensor.flur_bewegung", "conditions[0]"], ["TRIGGERS_ON", "device_tracker.anna", "triggers[0]"], ["TARGETS", "light.flur", "actions[0]"], ["TARGETS", "light.stehlampe", "actions[0]"], ["TARGETS", "light.kueche", "actions[0]"]]);
  A("waesche", "Wäsche ist fertig", [["TRIGGERS_ON", "sensor.waschmaschine_leistung", "triggers[0]"], ["TARGETS", "media_player.echo_kueche", "actions[0]"]]);
  A("garten", "Garten bewässern", [["USES_AS_CONDITION", "weather.zuhause", "conditions[0]"], ["USES_AS_CONDITION", "sensor.regen_menge", "conditions[1]"], ["TARGETS", "switch.gartenpumpe", "actions[0]"]]);
  A("lueften", "Bad lüften", [["TRIGGERS_ON", "sensor.bad_feuchte", "triggers[0]"], ["USES_AS_CONDITION", "input_boolean.urlaub", "conditions[0]"], ["TARGETS", "climate.bad", "actions[0]"]]);
  A("tuer_licht", "Licht beim Heimkommen", [["TRIGGERS_ON", "binary_sensor.haustuer", "triggers[0]"], ["TARGETS", "light.flur", "actions[0]"], ["TARGETS", "script.willkommen", "actions[1]"]]);
  A("saugen", "Saugen, wenn alle weg sind", [["TRIGGERS_ON", "device_tracker.anna", "triggers[0]"], ["USES_AS_CONDITION", "input_boolean.urlaub", "conditions[0]"], ["TARGETS", "vacuum.robbi", "actions[0]"]]);
  A("lichterkette", "Lichterkette abends", [["TARGETS", "switch.lichterkette", "actions[0]"]], "disabled", { days: 330 });
  const Sc = (id, name, uses) => { ob("script", `script.${id}`, name); ob("entity", `script.${id}`, name, "active", { platform: "script" }); for (const t of uses) ed(`script:script.${id}`, "TARGETS", `entity:${t}`, "sequence[0]"); };
  Sc("willkommen", "Willkommen", ["light.stehlampe", "media_player.wohnzimmer"]); Sc("gute_nacht", "Gute Nacht", ["light.flur", "light.stehlampe", "light.nachttisch_links", "climate.bad"]);
  ob("scene", "scene.filmabend", "Filmabend"); ed("scene:scene.filmabend", "TARGETS", "entity:light.stehlampe"); ed("scene:scene.filmabend", "TARGETS", "entity:light.pixeluhr");
  for (const [id, name, list] of [["uebersicht", "Übersicht", ["light.flur", "light.stehlampe", "light.kueche", "binary_sensor.haustuer", "weather.zuhause", "sensor.strom_gesamt", "climate.bad", "input_boolean.urlaub", "vacuum.robbi"]], ["tablet", "Wandtablet Flur", ["light.flur", "binary_sensor.flur_bewegung", "weather.zuhause", "media_player.wohnzimmer", "binary_sensor.haustuer"]], ["energie", "Energie", ["sensor.strom_gesamt", "sensor.waschmaschine_energie", "sensor.waschmaschine_leistung"]]]) { ob("dashboard", id, name, "active", { health: { custom_types: ["button-card"] } }); for (const e of list) ed(`dashboard:${id}`, "SHOWS", `entity:${e}`, "Karte 2"); }
  const findings = [["automation.garten", "automation.missing_entity", "sensor.regen_menge", 12], ["script.gute_nacht", "script.missing_entity", "light.nachttisch_links", 26]].map(([object_id, rule_id, affected_object, d]) => ({ key: `${rule_id}|${object_id}|${affected_object}`, rule_id, object_id, affected_object, classification: "broken_reference", topic: "broken_references", first_detected_at: iso(D * d), confidence: 1, impact: "high", ignored: false, ignored_by: null, evidence: [] }));
  const repo = (id, category, name, full_name, inst, avail, x = {}) => ({ id, category, name, full_name, domain: null, installed_version: inst, available_version: avail, pending_update: inst !== avail, removed: null, archived: false, used_by: [], ...x });
  const REPOS = [repo("1", "integration", "Alexa Media Player", "alandtse/alexa_media_player", "5.7.2", "5.8.0", { domain: "alexa_media" }), repo("2", "integration", "Dreame Vacuum", "Tasshack/dreame-vacuum", "2.0.0", "2.0.0", { domain: "dreame_vacuum" }), repo("3", "integration", "HACS", "hacs/integration", "2.0.5", "2.0.5", { domain: "hacs" }),
    repo("4", "integration", "AWTRIX", "example/awtrix", "1.4.0", "1.4.0", { domain: "awtrix", removed: { reason: "Wird nicht mehr gepflegt", ignored: false } }), repo("5", "integration", "Meross LAN", "krahabb/meross_lan", "5.4.1", "5.4.1", { domain: "meross_lan" }),
    repo("6", "plugin", "Button Card", "custom-cards/button-card", "7.0.1", "7.0.1"), repo("7", "plugin", "Mini Graph Card", "kalkih/mini-graph-card", "0.12.1", "0.13.0"), repo("8", "theme", "Mushroom Themes", "piitaya/lovelace-mushroom-themes", "0.0.4", "0.0.4")];
  const FLOWS = [{ kind: "discovered", name: "Samsung TV", domain: "samsungtv", source: "ssdp" }, { kind: "discovered", name: "Drucker Büro", domain: "ipp", source: "zeroconf" }];
  const APPS = [["core_mosquitto", "started", .4, 21 * MB, 2 * MB], ["a0d7b954_vscode", "stopped", null, null, 610 * MB], ["core_samba", "started", .1, 38 * MB, 1 * MB], ["45df7312_zigbee2mqtt", "started", 1.9, 142 * MB, 24 * MB], ["core_whisper", "started", .2, 780 * MB, 1.4 * GB]].map(([slug, state, cpu_percent, memory_usage, size_bytes]) => ({ slug, name: seen.get(`app:${slug}`).name, state, cpu_percent, memory_usage, memory_limit: 7.6 * GB, size_bytes }));
  // compkind: HACS that is not in yet (waits) or gives no answer (fails), or a home where nothing is to do (fine).
  const KIND = new URLSearchParams(location.search).get("compkind");
  if (KIND === "fine") {
    for (const o of objects) { if (o.status === "problem") Object.assign(o, { status: "active", state: "loaded", reauth: false, error: null }); if (o.hacs) o.hacs = { ...o.hacs, available_version: o.hacs.installed_version, pending_update: false }; if (o.object_type === "app") o.update_available = false; }
    for (const r of REPOS) Object.assign(r, { available_version: r.installed_version, pending_update: false, removed: null });
    objects.splice(objects.findIndex(o => o.object_id === "meross_lan"), 1); REPOS.splice(6, 1); REPOS.splice(4, 1); // not set up, and a card on no dashboard
  }
  window.STOCKDATA = data => {
    Object.assign(data, { objects, findings, edges, quarantine: [], action_calls: {}, orphaned_statistics: [] });
    const m = data.meta; m.object_count = objects.length; m.hacs_available = true; m.custom_installed = [["alexa_media", "Alexa Media Player", true], ["dreame_vacuum", "Dreame Vacuum", true], ["hacs", "HACS", true], ["awtrix", "AWTRIX", true], ["meross_lan", "Meross LAN", false]].filter(([domain]) => KIND !== "fine" || domain !== "meross_lan").map(([domain, name, loaded]) => ({ domain, name, loaded, version: domain === "meross_lan" ? "5.4.1" : null })); m.status_counts = {}; m.type_counts = {};
    for (const o of objects) { m.status_counts[o.status] = (m.status_counts[o.status] || 0) + 1; m.type_counts[o.object_type] = (m.type_counts[o.object_type] || 0) + 1; }
  };
  window.STOCK = t => {
    if (t.endsWith("/hacs_repositories") && KIND === "waits") return new Promise(() => {});
    if (t.endsWith("/hacs_repositories") && KIND === "fails") throw { code: "unknown_error", message: "HACS antwortet nicht" };
    if (t.endsWith("/hacs_repositories")) return { available: true, repositories: REPOS };
    if (t.endsWith("/open_flows")) return { flows: FLOWS };
    if (t.endsWith("/system_usage")) return { schema: 1, supervisor: true, cpu: { percent: 9.8, count: 4 }, load: {}, ram: { total: 7.6 * GB, used: 2.4 * GB, percent: 31 }, swap: { total: 0, used: 0, percent: 0 }, disk: { total: 47 * GB, used: 30 * GB, free: 17 * GB, percent: 64 }, categories: { total: 47 * GB, used: 30 * GB, children: [] }, breakdown: [], custom_integrations: [["hacs", 61], ["alexa_media", 12], ["dreame_vacuum", 9], ["meross_lan", 4], ["awtrix", 1]].map(([domain, n]) => ({ domain, bytes: n * MB })), apps: APPS, apps_memory: 981 * MB, cards_total: 2 * MB, cards: [{ id: "1", type: "module", url: "/hacsfiles/button-card/button-card.js", bytes: 1.2 * MB, scope: "folder", elements: ["button-card"] }, { id: "2", type: "module", url: "/hacsfiles/mini-graph-card/mini-graph-card.js", bytes: .4 * MB, scope: "folder", elements: ["mini-graph-card"] }], blueprints: [] };
  };
})();
