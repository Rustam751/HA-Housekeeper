// PropertiesMixin: property cards for entity and device pages (assignment, properties, technical data, times).
class PropertiesMixin {
  propLink(key, text, sub = "") {
    const obj = this.findObject(key);
    if (!obj) return this.esc(text);
    return `<button class="link" data-object="${this.esc(key)}">${this.esc(text)}</button>${sub ? ` <small>${this.esc(sub)}</small>` : ""}`;
  }

  propChips(names) { return names.length ? `<span class="chips bare">${names.map(n => `<span class="chip">${this.esc(n)}</span>`).join("")}</span>` : ""; }

  // The registry gives 1970 for objects created before it recorded the time; that is "unknown", not a date.
  realTime(value) { return value && Date.parse(value) >= Date.UTC(2000, 0, 1) ? value : ""; }

  propCard(title, icon, rows) {
    const shown = rows.filter(r => r && r[1] !== "" && r[1] !== null && r[1] !== undefined);
    if (!shown.length) return "";
    return `<section class="panel"><div class="panelhead"><h2 class="proph"><ha-icon icon="${icon}"></ha-icon>${this.esc(title)}</h2></div><div class="pad"><dl class="kv">${shown.map(([k, v, tip]) => `<dt${tip ? ` title="${this.esc(tip)}"` : ""}>${this.esc(k)}</dt><dd>${v}</dd>`).join("")}</dl></div></section>`;
  }

  propCode(value) { return value ? `<code>${this.esc(value)}</code>` : ""; }

  propArea(areaId, deviceAreaId) {
    const name = id => this.findObject(`area:${id}`)?.name || id;
    if (areaId) return this.propLink(`area:${areaId}`, name(areaId));
    return deviceAreaId ? this.t("propAreaInherited", { area: this.esc(name(deviceAreaId)) }) : "";
  }

  propLabels(ids) { return this.propChips((ids || []).map(id => this.findObject(`label:${id}`)?.name || id)); }

  // The labels of an object, always as a row: its own, or a note that there are none.
  labelRows(item) {
    return [[this.t("propLabels"), this.propLabels(item.labels) || `<span class="muted">${this.esc(this.t("propLabelsNone"))}</span>`]];
  }

  // Automations, scripts, scenes and areas have no property cards; their labels still get their place.
  labelCard(item) { return this.propCard(this.t("propAssignment"), "mdi:link-variant", this.labelRows(item)); }

  propBy(value) { return value ? this.t(`by_${value}`) : ""; }

  entityCards(item) {
    const t = k => this.t(k);
    const properties = this.propCard(t("propProperties"), "mdi:tune-variant", [
      [t("propDomain"), this.esc(item.object_id.split(".")[0])],
      [t("propDeviceClass"), this.esc(item.device_class || "")],
      [t("propStateClass"), this.esc(item.state_class || item.attributes?.state_class || "")],
      [t("propUnit"), this.esc(item.unit || "")],
      [t("propCategory"), item.entity_category ? this.esc(this.t(`cat_${item.entity_category}`)) : ""],
      [t("propOriginalName"), item.original_name && item.original_name !== item.name ? this.esc(item.original_name) : ""],
      [t("propAliases"), this.propChips(item.aliases || [])],
      [t("propIcon"), item.icon ? this.propCode(item.icon) : ""],
      [t("propDisabledBy"), this.esc(this.propBy(item.disabled_by))],
      [t("propHiddenBy"), this.esc(this.propBy(item.hidden_by))],
    ]);
    const technical = this.propCard(t("propTechnical"), "mdi:identifier", [
      [t("propEntityId"), this.propCode(item.object_id)], [t("propUniqueId"), this.propCode(item.unique_id)], [t("propPlatform"), this.propCode(item.platform)], ...this.labelRows(item),
    ]);
    // Device, area and integration stand in the head of the page, the times in its history.
    return `<div class="propcol">${technical}</div><div class="propcol">${properties}</div>`;
  }

  deviceCards(item) {
    const t = k => this.t(k);
    const via = item.via_device_id ? this.findObject(`device:${item.via_device_id}`) : null;
    const parent = item.parent_device_id ? this.findObject(`device:${item.parent_device_id}`) : null;
    const children = this.data.objects.filter(o => o.object_type === "device" && (o.via_device_id === item.object_id || o.parent_device_id === item.object_id));
    const isChild = item.device_kind === "child";
    // The same two structural reasons that block a cleanup plan (see cleanup.py), so the page explains the block before a plan is made.
    const blocks = [isChild ? "reason_child_device" : "", children.length ? "reason_has_children" : ""].filter(Boolean).map(k => this.esc(this.t(k))).join("<br>");
    const info = this.propCard(t("propDevice"), "mdi:devices", [
      [t("propManufacturer"), this.esc(item.manufacturer || "")],
      [t("propModel"), this.esc([item.model, item.model_id && item.model_id !== item.model ? `(${item.model_id})` : ""].filter(Boolean).join(" "))],
      [t("propSerial"), this.propCode(item.serial_number)],
      [t("propFirmware"), this.esc(item.sw_version || "")],
      [t("propHardware"), this.esc(item.hw_version || "")],
      [t("propEntryType"), item.entry_type ? this.esc(this.t(`type_${item.entry_type}`) === `type_${item.entry_type}` ? item.entry_type : this.t(`type_${item.entry_type}`)) : ""],
      [t("propUserName"), item.original_name ? this.esc(item.name) : ""],
      [t("propOriginalDeviceName"), this.esc(item.original_name || "")],
    ]);
    const assignment = this.propCard(t("propAssignment"), "mdi:link-variant", [
      [t("propKind"), isChild ? t("propKindChild") : ""],
      [t("propParent"), parent ? this.propLink(`device:${parent.object_id}`, parent.name) : ""],
      [t("propVia"), via ? this.propLink(`device:${via.object_id}`, via.name) : ""],
      [t("propChildren"), children.length ? this.tCount("propChildrenCount", children.length) : ""],
      [t("propCleanupBlock"), blocks],
      ...this.labelRows(item),
      [t("propConfigUrl"), /^https?:\/\//i.test(item.configuration_url || "") ? `<a href="${this.esc(item.configuration_url)}" target="_blank" rel="noopener noreferrer">${this.esc(item.configuration_url)}</a>` : this.esc(item.configuration_url || "")],
    ]);
    const technical = this.propCard(t("propTechnical"), "mdi:identifier", [
      [t("propDeviceId"), this.propCode(item.object_id)],
      [t("propIdentifiers"), (item.identifiers || []).map(v => this.propCode(v)).join("<br>")],
      [t("propConnections"), (item.connections || []).map(v => this.propCode(v)).join("<br>")],
    ]);
    return info + assignment + this.mqttCard(item) + technical;
  }

  propertyCards(item) {
    if (item.object_type === "entity") return this.entityCards(item);
    if (item.object_type === "device") return this.deviceCards(item);
    if (item.object_type === "config_entry") return this.integrationCard(item);
    if (["automation", "script", "scene", "area"].includes(item.object_type)) return `<div class="propcol">${this.labelCard(item)}</div>`;
    return "";
  }
}
