const test = require("node:test")
const assert = require("node:assert")
const fs = require("node:fs")
const path = require("node:path")
const Model = require("../Model.js")

const line = JSON.stringify
const state = (extra) => line({ type: "state", state: "idle", enabled: true, active_camera_name: "Cam", ...extra })
const mode = { id: "effect.background.mode", type: "enum", label: "Effect", value: "blur", enabled: true,
  options: [{ value: "none", label: "Off" }, { value: "blur", label: "Blur" }] }
const strength = { id: "effect.background.blur_strength", type: "int", label: "Blur strength", value: 50,
  enabled: true, min: 0, max: 100, step: 1, unit: "%" }
const engine = { id: "effect.onnx.engine", type: "enum", label: "Runs on", value: "auto", enabled: true, options: [] }
const mic = { id: "mic.noise.enabled", type: "bool", label: "Noise removal", value: true, enabled: true }
const list = (serial, ...groups) => groups.map((settings, index) =>
  line({ type: "settings_group", rev: 1, serial, camera: "cam", index, count: groups.length, group: { settings } }))
const feed = (...lines) => lines.flat().reduce(Model.apply, Model.initial())
const ids = (model) => Model.rows(model).map((r) => r.id)

test("only effects are listed, without the engine choice", () => {
  assert.deepEqual(ids(feed(state(), list(1, [mode, strength], [engine], [mic]))),
    [mode.id, strength.id])
})

test("a delta updates a value and hides settings whose parent is off", () => {
  const model = feed(list(1, [mode, strength]), line({ type: "settings_delta", changes: [
    { id: mode.id, value: "none", enabled: true, disabled_kind: "" },
    { id: strength.id, value: 50, enabled: false, disabled_kind: "parent_off" }] }))
  assert.equal(Model.find(model, mode.id).value, "none")
  assert.deepEqual(ids(model), [mode.id])
})

test("a setting that is unavailable for another reason stays, with the reason", () => {
  const model = feed(list(1, [{ ...mode, enabled: false, disabled_kind: "unavailable", disabled_reason: "No model" }]))
  assert.equal(Model.rows(model)[0].reason, "No model")
})

test("a new full list replaces the old one only when all its lines are here", () => {
  const settings = (model) => model.settings.map((s) => s.id)
  const old = feed(list(1, [mode], [strength]))
  const [first, second] = list(2, [mic], [mode])
  const half = Model.apply(old, first)
  assert.deepEqual(settings(half), [mode.id, strength.id])
  assert.deepEqual(settings(Model.apply(half, second)), [mic.id, mode.id])
})

test("a list cut short by another one is dropped", () => {
  const [first] = list(1, [mic], [mode])
  assert.deepEqual(feed(first, list(2, [mode], [strength])).settings.map((s) => s.id), [mode.id, strength.id])
  const [, second] = list(1, [mic], [mode])
  assert.deepEqual(feed(first, line({ type: "snapshot", enabled: true }), second).settings, [])
})

test("state events keep the settings", () => {
  const model = feed(list(1, [mode]), state({ state: "active", error: "x" }))
  assert.equal(model.state, "active")
  assert.equal(model.error, "x")
  assert.equal(model.settings.length, 1)
})

test("an error line disconnects and drops the settings until the next snapshot", () => {
  const gone = feed(state({ state: "active" }), list(1, [mode]), line({ type: "error", code: "daemon-not-running" }))
  assert.deepEqual(gone, Model.initial())
  assert.equal(Model.apply(gone, line({ type: "snapshot", state: "idle", enabled: true })).connected, true)
})

test("bad input is ignored", () => {
  const model = feed(state())
  for (const bad of ["", "{", "null", "[]", "3", line({ type: "stats" }), line({ type: "settings_group" })])
    assert.equal(Model.apply(model, bad), model)
  assert.deepEqual(feed(list(1, [null, { id: 3 }, { id: "effect.x", type: "color" }])).settings, [])
})

test("values are written the way the command line reads them", () => {
  assert.deepEqual([true, false, 40, "blur"].map(Model.argument), ["on", "off", "40", "blur"])
})

test("late reports confirm the values sent in order", () => {
  const sent = ["on", "off", "on"]
  assert.deepEqual(Model.trailReported(sent, "on"), sent)
  assert.deepEqual(Model.trailReported(sent, "off"), ["off", "on"])
  assert.deepEqual(Model.trailReported(["off", "on"], "on"), ["on"])
  assert.deepEqual(Model.trailReported(["none", "blur"], "replace", false), ["replace"])
  assert.deepEqual(Model.trailReported(["none", "blur"], "replace", true), ["replace", "blur"])
})

test("a line read before what is known is ignored", () => {
  const at = (rev, value) => line({ type: "settings_delta", rev, changes: [{ id: mode.id, value, enabled: true }] })
  const model = feed(list(1, [mode]), at(5, "none"))
  assert.equal(Model.apply(model, at(4, "blur")), model)
  assert.equal(list(1, [mode]).reduce(Model.apply, model), model)
  assert.equal(Model.find(Model.apply(model, at(5, "blur")), mode.id).value, "blur")
  const restarted = [line({ type: "snapshot", enabled: true }), ...list(1, [mode])].reduce(Model.apply, model)
  assert.equal(Model.find(restarted, mode.id).value, "blur")
})

test("the settings read after a write replace the older ones", () => {
  const output = (rev, value) => line({ ...JSON.parse(list(1, [{ ...mode, value }])[0]), rev }) + "\n"
  const model = feed(state({ state: "active" }), list(1, [mode]))
  const next = Model.read(model, output(3, "none"))
  assert.equal(Model.find(next, mode.id).value, "none")
  assert.equal(next.state, "active")
  assert.equal(Model.read(next, output(2, "blur")), next)
  assert.equal(Model.read(next, line({ type: "error", code: "daemon-not-running" })), null)
})

test("a command that failed or changed nothing waits for no report", () => {
  assert.deepEqual(Model.trailEnded(["on", "off"], true), ["on", "off"])
  assert.deepEqual(Model.trailEnded(["on", "off"], false), ["on"])
  assert.deepEqual(Model.trailEnded(["on", "on"], true), ["on"])
})

test("the consumers are counted, and a missing or bad count is not zero", () => {
  const counts = (extra) => {
    const model = feed(state(extra))
    return [model.consumers, model.previewConsumers, model.interfaceRevision]
  }
  assert.deepEqual(counts({ consumers: 2, preview_consumers: 1, interface_revision: 28 }), [2, 1, 28])
  assert.deepEqual(counts({ consumers: 0 }), [0, 0, 0])
  assert.deepEqual(counts({ consumers: 1.9, preview_consumers: 1.2, interface_revision: 5.5 }), [1, 1, 5])
  assert.deepEqual(counts({}), [null, 0, 0])
  for (const bad of [-1, "2", null, true, [1], {}])
    assert.deepEqual(counts({ consumers: bad, preview_consumers: bad, interface_revision: bad }), [null, 0, 0])
  assert.equal(feed('{"type":"state","enabled":true,"consumers":1e999}').consumers, null)
})

test("a state line drops a count it does not carry, and a snapshot also the revision", () => {
  const model = feed(state({ consumers: 2, preview_consumers: 1, interface_revision: 28 }))
  const next = Model.apply(model, state())
  assert.deepEqual([next.consumers, next.previewConsumers, next.interfaceRevision], [null, 0, 28])
  const restarted = Model.apply(model, line({ type: "snapshot", state: "idle", enabled: true }))
  assert.deepEqual([restarted.consumers, restarted.previewConsumers, restarted.interfaceRevision], [null, 0, 0])
  assert.deepEqual(Model.apply(model, line({ type: "error", code: "daemon-not-running" })), Model.initial())
})

test("usage tells apps from previews", () => {
  const usage = (extra) => Model.usage(feed(state(extra)))
  const active = { state: "active" }
  assert.equal(usage({ ...active, consumers: 1, preview_consumers: 0 }), "app")
  assert.equal(usage({ ...active, consumers: 1, preview_consumers: 1 }), "preview")
  assert.equal(usage({ ...active, consumers: 3, preview_consumers: 3 }), "preview")
  assert.equal(usage({ ...active, consumers: 2, preview_consumers: 1 }), "app")
  // The camera keeps running for a while after the last consumer left.
  assert.equal(usage({ ...active, consumers: 0, preview_consumers: 0 }), "idle")
  assert.equal(usage({ ...active, enabled: false, consumers: 1 }), "idle")
})

test("usage follows the state when the daemon reports no count", () => {
  const usage = (extra) => Model.usage(feed(state(extra)))
  assert.equal(usage({ state: "active" }), "app")
  assert.equal(usage({ state: "starting" }), "app")
  assert.equal(usage({ state: "idle" }), "idle")
  assert.equal(usage({ state: "active", consumers: "1" }), "app")
  assert.equal(usage({ state: "active", enabled: false }), "idle")
})

test("nobody uses a camera that is not connected", () => {
  assert.equal(Model.usage(null), "idle")
  assert.equal(Model.usage(Model.initial()), "idle")
  assert.equal(Model.usage(feed(state({ consumers: 1 }), line({ type: "error" }))), "idle")
})

const runtimeDir = "/run/user/1000"
const frameFile = runtimeDir + "/omarchy-broadcast/preview.jpg"

test("only a clean absolute path is a frame path", () => {
  assert.equal(Model.previewPath(frameFile), frameFile)
  assert.equal(Model.previewPath("/tmp/A.JPEG"), "/tmp/A.JPEG")
  assert.equal(Model.previewPath("/tmp/a..b.jpg"), "/tmp/a..b.jpg")
  for (const bad of [undefined, null, 3, {}, "", "a.jpg", "file:///a.jpg", "/a/../b.jpg", "/..", "/a\n.jpg", "/a\u0000.jpg",
    "/a\u007f.jpg", "/a.png", "/a.jpg/"])
    assert.equal(Model.previewPath(bad), "")
})

test("a path that is too long is refused, not clipped", () => {
  const long = (length) => "/" + "a".repeat(length - 5) + ".jpg"
  // The limit is on the JSON UTF-8 bytes, with its two quotes.
  assert.equal(Model.previewPath(long(3966)), long(3966))
  assert.equal(Model.previewPath(long(3967)), "")
  const wide = "/" + "あ".repeat(1320) + ".jpg"
  assert.equal(Model.previewPath(wide), wide)
  assert.equal(Model.previewPath("/" + "あ".repeat(1321) + ".jpg"), "")
})

test("the frame file is the canonical preview path in the runtime dir", () => {
  for (const dir of [runtimeDir, runtimeDir + "/", runtimeDir + "//"])
    assert.equal(Model.previewPath(frameFile, { runtimeDir: dir }), frameFile)
  for (const bad of ["/etc/a.jpg", runtimeDir + "/a.jpg", runtimeDir + "/omarchy-broadcast/",
    runtimeDir + "/omarchy-broadcast/other.jpg", runtimeDir + "/omarchy-broadcast/not-jpeg",
    runtimeDir + "/omarchy-broadcast/sub/preview.jpg", runtimeDir + "/omarchy-broadcast-x/preview.jpg",
    runtimeDir + "/omarchy-broadcast/../preview.jpg", "/x" + frameFile])
    assert.equal(Model.previewPath(bad, { runtimeDir }), "")
  assert.equal(Model.previewPath("/tmp/a.jpg", { runtimeDir: "" }), "/tmp/a.jpg")
})

test("an expected path must match exactly", () => {
  assert.equal(Model.previewPath(frameFile, { runtimeDir, expectedPath: frameFile }), frameFile)
  assert.equal(Model.previewPath(runtimeDir + "/omarchy-broadcast/b.jpg", { runtimeDir, expectedPath: frameFile }), "")
  assert.equal(Model.previewPath(frameFile, { runtimeDir, expectedPath: "" }), frameFile)
})

test("preview lines tell whether frames come, and from where", () => {
  const parse = (event) => Model.parsePreview(line({ type: "preview", ...event }), { runtimeDir })
  assert.deepEqual(parse({ active: true, fps: 15, path: frameFile }), { type: "preview", active: true, path: frameFile, fps: 15 })
  for (const fps of [undefined, "15", 0, -1])
    assert.equal(parse({ active: true, fps, path: frameFile }).fps, 0)
  assert.deepEqual(parse({ active: false }), { type: "preview", active: false, path: "", fps: 0 })
  for (const bad of [{}, { active: "true", path: frameFile }, { active: 1, path: frameFile }, { active: true },
    { active: true, path: "/etc/a.jpg" }])
    assert.equal(parse(bad), null)
})

test("frame lines need a whole number from 1 and the path of the preview", () => {
  const parse = (seq, path = frameFile) => Model.parsePreview(line({ type: "frame", seq, path }), { expectedPath: frameFile })
  assert.deepEqual(parse(7), { type: "frame", seq: 7, path: frameFile })
  for (const bad of [undefined, null, "1", 0, -1, 1.5]) assert.equal(parse(bad), null)
  assert.equal(Model.parsePreview('{"type":"frame","seq":1e999,"path":"/a.jpg"}'), null)
  assert.equal(parse(1, runtimeDir + "/omarchy-broadcast/b.jpg"), null)
})

test("preview errors keep their text as it is, up to 300 characters", () => {
  const parse = (event) => Model.parsePreview(line({ type: "error", ...event }))
  for (const code of ["daemon-not-running", "unsupported-daemon", "preview-path-too-long", "dbus-error", "new-code"])
    assert.deepEqual(parse({ code, error: "x" }), { type: "error", code, error: "x" })
  assert.deepEqual(parse({ code: 3 }), { type: "error", code: "dbus-error", error: "" })
  assert.equal(parse({ error: "x".repeat(400) }).error.length, 300)
  // The panel shows it as plain text.
  assert.equal(parse({ error: "<img src='x'><b>a</b>" }).error, "<img src='x'><b>a</b>")
})

test("other preview lines are ignored", () => {
  for (const bad of ["", "{", "null", "[]", "3", '"frame"', "{}", line({ type: "stats", path: frameFile })])
    assert.equal(Model.parsePreview(bad), null)
})

test("the catalogs have the same keys", () => {
  const keys = (code) => Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, "../i18n", code + ".json"))))
  assert.deepEqual(keys("ja"), keys("en"))
})
