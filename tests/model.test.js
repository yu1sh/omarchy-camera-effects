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

test("the catalogs have the same keys", () => {
  const keys = (code) => Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, "../i18n", code + ".json"))))
  assert.deepEqual(keys("ja"), keys("en"))
})
