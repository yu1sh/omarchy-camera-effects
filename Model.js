// Turns the lines of `omarchy-broadcast watch --json` into what the panel shows.
// The daemon says which settings exist, so an effect added by a module needs no change here.

function initial() {
  return { connected: false, state: "", enabled: true, error: "", warning: "", camera: "", settings: [] }
}

function text(value) {
  return typeof value === "string" ? value.slice(0, 300) : ""
}

function setting(raw) {
  if (!raw || typeof raw.id !== "string" || ["bool", "enum", "int"].indexOf(raw.type) < 0) return null
  var options = []
  if (Array.isArray(raw.options)) {
    raw.options.slice(0, 32).forEach(function(o) {
      if (o && typeof o.value === "string") options.push({ value: o.value, label: text(o.label) || o.value })
    })
  }
  return {
    id: raw.id, type: raw.type, label: text(raw.label) || raw.id, value: raw.value, options: options,
    min: Number(raw.min) || 0, max: Number(raw.max) || 0, step: Number(raw.step) || 1, unit: text(raw.unit),
    enabled: raw.enabled === true, reason: text(raw.disabled_reason), parentOff: raw.disabled_kind === "parent_off"
  }
}

// Returns a new model, or the same one when the line changes nothing.
function apply(model, line) {
  var event
  try { event = JSON.parse(line) } catch (e) { return model }
  if (!event || typeof event !== "object") return model
  var next = Object.assign({}, model)

  if (event.type === "snapshot" || event.type === "state") {
    next.connected = true
    next.state = text(event.state)
    next.enabled = event.enabled === true
    next.error = text(event.error)
    next.warning = text(event.warning)
    next.camera = text(event.active_camera_name)
    return next
  }
  if (event.type === "settings_group" && event.group && Array.isArray(event.group.settings)) {
    // A full list is sent as numbered groups, and a group can be split into parts.
    var kept = event.index === 0 && event.part === 1 ? [] : model.settings
    var added = event.group.settings.map(setting).filter(function(s) { return s !== null })
    var ids = added.map(function(s) { return s.id })
    next.settings = kept.filter(function(s) { return ids.indexOf(s.id) < 0 }).concat(added)
    return next
  }
  if (event.type === "settings_clear") {
    next.settings = []
    return next
  }
  if (event.type === "settings_delta" && Array.isArray(event.changes)) {
    next.settings = model.settings.map(function(s) {
      var change = event.changes.find(function(c) { return c && c.id === s.id })
      if (!change) return s
      return Object.assign({}, s, {
        value: change.value, enabled: change.enabled === true, reason: text(change.disabled_reason),
        parentOff: change.disabled_kind === "parent_off"
      })
    })
    return next
  }
  return model
}

// The effects, without the ones whose parent is off and the choice of engine and model.
function rows(model) {
  return model.settings.filter(function(s) {
    return s.id.indexOf("effect.") === 0 && s.id.indexOf("effect.onnx.") !== 0 && !s.parentOff
  })
}

function find(model, id) {
  return model.settings.find(function(s) { return s.id === id }) || null
}

function argument(value) {
  return value === true ? "on" : value === false ? "off" : String(value)
}

if (typeof module !== "undefined") module.exports = { initial, apply, rows, find, argument }
