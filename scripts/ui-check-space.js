// Example data for scripts/ui-check.mjs: the recorder (address with demo=space): who writes, what the database is made of, who takes the space.
// `space`: never, running or stopped measurement; `dbkind`: server (MariaDB), checking (the full check runs), damaged (the other kinds of findings), purge (old history stays; `cause` says why) or fine (none).
(() => {
  const MB = 1048576, GB = 1024 * MB, now = Date.now() / 1000, q = new URLSearchParams(location.search), H = 3600, D = 24 * H;
  const ENTRIES = [["e_shelly", "shelly", "Shelly"], ["e_met", "met", "Met.no"], ["e_fritz", "fritz", "FRITZ!Box 7590"], ["e_mqtt", "mqtt", "MQTT"], ["e_sonos", "sonos", "Sonos"], ["e_zha", "zha", "Zigbee"]];
  // id, name, entry, MB of states, MB of extra data, rows stored, rows in 24 h, uses, statistics, excluded
  const ROWS = [
    ["sensor.waschmaschine_leistung", "Waschmaschine Leistung", "e_shelly", 612, 38, 5100000, 512000, 3, 1, 0], ["weather.zuhause", "Wetter Zuhause", "e_met", 6, 486, 48000, 4800, 2, 0, 0],
    ["sensor.fritz_download", "Download-Geschwindigkeit der FRITZ!Box im Keller", "e_fritz", 204, 12, 1700000, 172000, 0, 0, 0], ["media_player.wohnzimmer", "Sonos Wohnzimmer", "e_sonos", 9, 174, 61000, 6100, 1, 0, 0],
    ["sensor.strom_gesamt", "Strom gesamt", "e_mqtt", 162, 8, 1350000, 138000, 5, 1, 0], ["sensor.fritz_upload", "Upload-Geschwindigkeit", "e_fritz", 117, 7, 980000, 99000, 0, 0, 0],
    ["sensor.wama_spannung", "Waschmaschine Spannung", "e_shelly", 96, 5, 800000, 0, 0, 0, 1], ["sensor.bad_temperatur", "Bad Temperatur", "e_zha", 41, 6, 340000, 34000, 2, 1, 0], ["sensor.signal_flur", "Signalstärke Flur", "e_zha", 22, 3, 185000, 18600, 0, 0, 0], ["sensor.uptime", "Betriebszeit", "", 14, 2, 120000, 60, 0, 0, 0]];
  const cost = ([id, name, , , , rows, day, used, stats, out]) => ({ entity_id: id, name, states: rows, per_day: rows / 10, per_day_avg: rows / 10, states_24h: day, states_7d: 7 * day, per_day_7d: day, share: Math.round(rows / 145000) / 10, used, has_statistics: Boolean(stats), known: true, excluded: Boolean(out), suggest_exclude: !out && !used && !stats && day >= 100 });
  const space = r => { const c = cost(r); return { entity_id: r[0], rows: r[5], rows_24h: r[6], states_bytes: r[3] * MB, attrs_bytes: r[4] * MB, bytes: (r[3] + r[4]) * MB, variants: Math.round(r[4] * 90), shared: 0, used: c.used, has_statistics: c.has_statistics, known: true, excluded: c.excluded, suggest_exclude: c.suggest_exclude }; };
  const ranking = list => ({ entities: list.map(space).sort((a, b) => b.bytes - a.bytes), entities_total: 412, loose_states_bytes: 0, loose_attrs_bytes: 12 * MB, loose_attrs_rows: 830, states_table: 1430 * MB, attrs_table: 860 * MB, scaled: true, estimated: false });
  const gap = (ago, hours, cause) => ({ start: now - ago * D, end: now - ago * D + hours * H, hours, seconds: hours * H, cause });
  window.SPACEDATA = data => {
    for (const [object_id, domain, name] of ENTRIES) data.objects.push({ object_type: "config_entry", object_id, domain, name, integration_name: name, title: name, status: "active", state: "loaded" });
    for (const [object_id, name, config_entry_id] of ROWS) data.objects.push({ object_type: "entity", object_id, name, status: "active", config_entry_id, labels: [] });
  };
  window.SPACE = (t, msg) => {
    const server = q.get("dbkind") === "server", mode = q.get("space");
    if (t.endsWith("/recorder_costs")) return { available: true, busy: false, cached: false, took_ms: 2100, computed_at: now - 240, age_seconds: 240, stale: false, keep_days: 10, size_bytes: 3.4 * GB, total_states: 14500000, statistics_total: 2140000, limit: 40, entities: ROWS.map(cost), statistics: [["sensor.strom_gesamt", 26280], ["sensor.bad_temperatur", 21900], ["sensor.waschmaschine_leistung", 17520], ["sensor.gas", 8760], ["sensor.pv", 4380]].map(([statistic_id, rows]) => ({ statistic_id, rows, known: true })) };
    if (t.endsWith("/entity_space")) {
      if (mode === "never") return { available: true, running: false, result: null };
      if (mode === "running") return { available: true, running: true, result: null, progress: { share: 0.6, phase: "attrs", stopping: false, elapsed: 80, left: 55 }, interim: ranking(ROWS.slice(0, 4)) };
      const part = mode === "stopped", list = ranking(ROWS); if (part) for (const e of list.entities) { e.attrs_bytes = 0; e.bytes = e.states_bytes; }
      return { available: true, running: false, result: { ...list, computed_at: now - 7200, took_ms: 94000, state: part ? "stopped" : "done", read_share: part ? 0.4 : 1 } };
    }
    if (t.endsWith("/entity_attributes")) return { available: true, busy: false, entity_id: msg.entity_id, found: true, total: 8800, read: 2000, chars: 4.1e7, keys: [["forecast", 0.878, 1990], ["source_list", 0.076, 0], ["media_title", 0.029, 1200], ["friendly_name", 0.01, 0]].map(([key, share, changes]) => ({ key, chars: share * 4.1e7, share, rows: 2000, changes, alone: 0, driver: changes > 1000 })), rest: { keys: 6, chars: 3e5 } };
    if (t.endsWith("/db_health")) return {
      available: true, busy: false, cached: false, took_ms: 3200, computed_at: now - 300, age_seconds: 300, stale: false, supported: true, dialect: server ? "mysql" : "sqlite", estimated: server, db_bytes: 3.4 * GB, wal_bytes: server ? null : 38 * MB, keep_days: 10, auto_purge: !server, restart_gaps: 3,
      checked: [...(server ? [] : ["disk_low", "wal_large", "corrupt_files"]), "purge_stuck", "growth", "duplicates", "missing_hours", "recorder_gap", "statistics_issues"], thresholds: { state_gap_minutes: 10, state_gap_window_days: 7, gap_min_hours: 6, gap_window_days: 30 },
      growth: { known: true, samples: 40, per_day: 77 * MB, recent_bytes: 539 * MB, base_bytes: 161 * MB, base_per_day: 23 * MB }, size_days: Array.from({ length: 15 }, (_, i) => ({ day: new Date(Date.now() - (14 - i) * 864e5).toISOString().slice(0, 10), bytes: 3.4 * GB - (560 - [0, 12, 25, 40, 67, 90, 112, 130, 215, 279, 320, 404, 440, 523, 560][i]) * MB })),
      integrity: q.get("dbkind") === "checking" ? { running: true } : q.get("dbkind") === "damaged" ? { state: "damaged", at: new Date(Date.now() - 36e5).toISOString(), running: false } : { state: "ok", at: new Date(Date.now() - 6 * 864e5).toISOString(), running: false },
      findings: q.get("dbkind") === "fine" ? [] : q.get("dbkind") === "purge" ? [
        { kind: "purge_stuck", level: "problem", keep_days: 10, oldest: now - 17 * 24 * H, since: now - 7 * 24 * H, rows: 2880000, cause: q.get("cause") || "offline" },
        { kind: "growth", level: "hint", recent_bytes: 539 * MB, base_bytes: 161 * MB, purge_since: now - 7 * 24 * H }] : q.get("dbkind") === "damaged" ? [
        { kind: "integrity", level: "problem", at: new Date(Date.now() - 36e5).toISOString(), lines: ["row 4711 missing from index ix_states_metadata_id_last_updated_ts", "wrong # of entries in index ix_states_old_state_id"], unclean_starts: 2 },
        { kind: "disk_low", level: "problem", free_bytes: 700 * MB, total_bytes: 58 * GB },
        { kind: "statistics_issues", level: "problem", series_total: 9, series: [["sensor.gas", "Gas", ["units_changed"]], ["sensor.bad_temperatur", "Bad Temperatur", ["state_class_removed", "mean_type_changed"]], ["sensor.frueher", null, ["unsupported_unit"]]].map(([statistic_id, name, types]) => ({ statistic_id, name, types })) },
        { kind: "wal_large", level: "hint", wal_bytes: 1.2 * GB, db_bytes: 3.4 * GB },
        { kind: "corrupt_files", level: "hint", files: 2, bytes: 2.1 * GB, names: ["home-assistant_v2.db.corrupt.2026-03-04T11:20:00.123456+00:00", "home-assistant_v2.db.corrupt.2026-05-12T08:01:44.654321+00:00"] }] : [
        { kind: "recorder_gap", level: "problem", gaps: 2, longest_seconds: 2.4 * H, latest: [gap(1.6, 2.4, "recorder"), gap(4.2, 0.7, "recorder")] },
        { kind: "duplicates", level: "problem", groups: 7, capped: false, series: [{ statistic_id: "sensor.strom_gesamt", name: "Strom gesamt", groups: 5 }, { statistic_id: "sensor.gas", name: "Gas", groups: 2 }] },
        { kind: "growth", level: "hint", recent_bytes: 539 * MB, base_bytes: 161 * MB },
        { kind: "missing_hours", level: "hint", series_total: 12, own_series: 2, gap_hours: 14, gaps_total: 2, gaps: [gap(8, 6, "recorder"), gap(21, 8, "restart")], series: [["sensor.bad_temperatur", "Bad Temperatur", 41, 14], ["sensor.gas", "Gas", 22, 14], ["sensor.strom_gesamt", "Strom gesamt", 14, 14]].map(([statistic_id, name, missing, shared]) => ({ statistic_id, name, missing, shared, own: missing - shared })) }],
      tables: [["states", 1424], ["state_attributes", 860], ["statistics", 610], ["statistics_short_term", 214], ["events", 96], ["states_meta", 6], ["event_data", 31], ["statistics_meta", 2]].map(([name, mb]) => ({ name, bytes: mb * MB })), tables_total: 14, tables_at: now - 5 * H };
    if (t.endsWith("/storms")) {
      const list = ROWS.filter(r => r[6]).map(r => ({ entity_id: r[0], name: r[1], entry_id: r[2], rows: r[6], per_day: r[6], no_new_state: r[0] === "weather.zuhause" ? 0.96 : 0.1, attr_bytes: r[4] > 100 ? 9600 : 420, peak_hour: Math.round(r[6] / 18), excluded: Boolean(r[9]), used: r[7], suggest_exclude: cost(r).suggest_exclude }));
      return { available: true, busy: false, cached: false, took_ms: 4100, computed_at: now - 200, window_days: 1, total_rows: 984560, per_day: 984560, entity_count: 380, event_total: 150000, state_changed_events: 140000, excluded: {}, thresholds: { storm_rows_per_day: 200000, storm_peak_rows: 20000 }, keep_days: 10,
        findings: [{ kind: "storm", entity_id: list[0].entity_id, name: list[0].name, window_days: 1, per_day: 512000, peak_hour: 28444, rows: 512000, followers: { automation: 2 } }], entities: list, integrations: ENTRIES.slice(0, 4).map(([entry_id, domain, title], i) => ({ entry_id, title, domain, entities: 12, rows: 1, per_day: 1, row_share: [52, 1, 27, 14][i], load_share: [50, 6, 25, 13][i] })), events: [{ type: "state_changed", count: 140000 }] };
    }
    return null;
  };
})();
