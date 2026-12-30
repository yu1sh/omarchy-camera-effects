// Turns the lines of `omarchy-broadcast watch --json` into what the panel shows.
// The daemon says which settings exist, so an effect added by a module needs no change here.

function initial() {
  return { connected: false, state: "", enabled: true, error: "", warning: "", camera: "", settings: [], incoming: null,
    rev: 0, session: 0, consumers: null, previewConsumers: 0, interfaceRevision: 0 }
}

function text(value) {
  return typeof value === "string" ? value.slice(0, 300) : ""
}

function count(value, fallback) {
  return typeof value === "number" && isFinite(value) && value >= 0 ? Math.floor(value) : fallback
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
  // The daemon is gone or does not answer. A snapshot follows when it is back.
  if (event.type === "error") return initial()
  // The daemon counts the changes of its settings, so a line with a lower count was read earlier.
  if (event.rev < model.rev) return model
  var next = Object.assign({}, model)

  if (event.type === "snapshot" || event.type === "state") {
    next.connected = true
    next.state = text(event.state)
    next.enabled = event.enabled === true
    next.error = text(event.error)
    next.warning = text(event.warning)
    next.camera = text(event.active_camera_name)
    // An older daemon reports no count, which is not the same as nobody using the camera.
    next.consumers = count(event.consumers, null)
    next.previewConsumers = count(event.preview_consumers, 0)
    next.interfaceRevision = count(event.interface_revision, event.type === "snapshot" ? 0 : model.interfaceRevision)
    if (event.type === "snapshot") {
      // It can be from another daemon, which counts from the start again.
      next.incoming = null
      next.rev = 0
      next.session = model.session + 1
    }
    return next
  }
  if (event.type === "settings_group" && event.group && Array.isArray(event.group.settings)) {
    // A full list is sent as numbered lines. The old list stays until the last one is here:
    // showing half a list would remove rows that are in use.
    var key = JSON.stringify([event.rev, event.serial, event.camera])
    var lines = Object.assign({}, model.incoming && model.incoming.key === key ? model.incoming.lines : {})
    lines[event.index] = event.group.settings.map(setting).filter(function(s) { return s !== null })
    var complete = Object.keys(lines).length === event.count
    next.incoming = complete ? null : { key: key, lines: lines }
    // Integer keys are listed in ascending order.
    if (complete) {
      next.settings = [].concat.apply([], Object.keys(lines).map(function(i) { return lines[i] }))
      next.rev = event.rev
    }
    return next
  }
  if (event.type === "settings_clear") {
    next.settings = []
    next.incoming = null
    next.rev = event.rev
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
    next.rev = event.rev
    return next
  }
  return model
}

// Puts the output of `omarchy-broadcast settings --json` in the model. Returns null when it holds no list.
function read(model, output) {
  var list = output.split("\n").reduce(apply, initial())
  if (!list.rev) return null
  return list.rev < model.rev ? model : Object.assign({}, model, { settings: list.settings, rev: list.rev })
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

// A trail is the last reported value, then the values sent since, oldest first. A report that repeats
// the first one can be older than the commands, so it confirms none of them. A value that was never
// sent was set elsewhere, and only a command still running comes after it.
function trailReported(trail, value, running) {
  if (value === trail[0]) return trail
  var at = trail.indexOf(value, 1)
  if (at > 0) return trail.slice(at)
  return running ? [value, trail[trail.length - 1]] : [value]
}

// A command that failed or that changed nothing is never reported.
function trailEnded(trail, ok) {
  return !ok || trail[trail.length - 1] === trail[trail.length - 2] ? trail.slice(0, -1) : trail
}

// Who uses the camera: "app", "preview" when only previews do, or "idle".
function usage(model) {
  if (!model || !model.connected || !model.enabled) return "idle"
  if (model.consumers === null) return model.state === "active" || model.state === "starting" ? "app" : "idle"
  // The previews are part of the consumers.
  if (model.consumers > model.previewConsumers) return "app"
  return model.previewConsumers > 0 ? "preview" : "idle"
}

function utf8Length(value) {
  return encodeURIComponent(value).replace(/%[0-9A-F]{2}/gi, "_").length
}

// The path of the frame file when it is one the panel may load, or "". It is never clipped: a clipped
// path names another file. options: { runtimeDir, expectedPath }, the strictest one given counts.
function previewPath(raw, options) {
  if (typeof raw !== "string" || raw === "" || utf8Length(JSON.stringify(raw)) > 3968) return ""
  if (raw[0] !== "/" || /[\x00-\x1f\x7f]/.test(raw) || raw.split("/").indexOf("..") >= 0) return ""
  var expected = options && options.expectedPath
  if (typeof expected === "string" && expected !== "") return raw === expected ? raw : ""
  var runtimeDir = options && options.runtimeDir
  if (typeof runtimeDir === "string" && runtimeDir[0] === "/") {
    var canonical = runtimeDir.replace(/\/+$/, "") + "/omarchy-broadcast/preview.jpg"
    return raw === canonical ? raw : ""
  }
  return /\.jpe?g$/i.test(raw) ? raw : ""
}

// Reads a line of `omarchy-broadcast preview --json`. Returns null for a line that says nothing usable.
function parsePreview(line, options) {
  var event
  try { event = JSON.parse(line) } catch (e) { return null }
  if (!event || typeof event !== "object") return null
  if (event.type === "error") return { type: "error", code: text(event.code) || "dbus-error", error: text(event.error) }
  if (event.type === "preview" && event.active === false) return { type: "preview", active: false, path: "", fps: 0 }
  var path = previewPath(event.path, options)
  if (path === "") return null
  if (event.type === "preview" && event.active === true)
    return { type: "preview", active: true, path: path, fps: count(event.fps, 0) }
  if (event.type === "frame" && count(event.seq, 0) >= 1 && Math.floor(event.seq) === event.seq)
    return { type: "frame", seq: event.seq, path: path }
  return null
}

if (typeof module !== "undefined") module.exports = { initial, apply, read, rows, find, argument, trailReported, trailEnded,
  usage, previewPath, parsePreview }
