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
const group = (index, settings, part = 1) => line({ type: "settings_group", index, part, group: { settings } })
const feed = (...lines) => lines.reduce(Model.apply, Model.initial())
const ids = (model) => Model.rows(model).map((r) => r.id)

test("only effects are listed, without the engine choice", () => {
  assert.deepEqual(ids(feed(state(), group(0, [mode, strength]), group(1, [engine]), group(2, [mic]))),
    [mode.id, strength.id])
})

test("a delta updates a value and hides settings whose parent is off", () => {
  const model = feed(group(0, [mode, strength]), line({ type: "settings_delta", changes: [
    { id: mode.id, value: "none", enabled: true, disabled_kind: "" },
    { id: strength.id, value: 50, enabled: false, disabled_kind: "parent_off" }] }))
  assert.equal(Model.find(model, mode.id).value, "none")
  assert.deepEqual(ids(model), [mode.id])
})

test("a setting that is unavailable for another reason stays, with the reason", () => {
  const model = feed(group(0, [{ ...mode, enabled: false, disabled_kind: "unavailable", disabled_reason: "No model" }]))
  assert.equal(Model.rows(model)[0].reason, "No model")
})

test("a new full list replaces the old one, and the parts of a group are joined", () => {
  const first = feed(group(0, [mode]), group(1, [mic]))
  const model = [group(0, [mode]), group(0, [strength], 2)].reduce(Model.apply, first)
  assert.deepEqual(model.settings.map((s) => s.id), [mode.id, strength.id])
})

test("state events keep the settings", () => {
  const model = feed(group(0, [mode]), state({ state: "active", error: "x" }))
  assert.equal(model.state, "active")
  assert.equal(model.error, "x")
  assert.equal(model.settings.length, 1)
})

test("bad input is ignored", () => {
  const model = feed(state())
  for (const bad of ["", "{", "null", "[]", "3", line({ type: "stats" }), line({ type: "settings_group" })])
    assert.equal(Model.apply(model, bad), model)
  assert.deepEqual(feed(group(0, [null, { id: 3 }, { id: "effect.x", type: "color" }])).settings, [])
})

test("values are written the way the command line reads them", () => {
  assert.deepEqual([true, false, 40, "blur"].map(Model.argument), ["on", "off", "40", "blur"])
})

test("the catalogs have the same keys", () => {
  const keys = (code) => Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, "../i18n", code + ".json"))))
  assert.deepEqual(keys("ja"), keys("en"))
})
