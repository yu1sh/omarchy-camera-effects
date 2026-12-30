import QtQuick
import QtQuick.Controls
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model

BarWidget {
  id: root
  moduleName: "yu1sh.camera-effects"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  property var model: Model.initial()
  property bool popupOpen: false
  property string commandError: ""
  // Commands waiting to be sent, by what they change: only the last one of each matters.
  property var pending: ({})
  // What the running command changes.
  property string sending: ""
  // By what they change: the last reported value, then the values sent and not reported yet.
  property var trails: ({})
  // A setting was written, and the settings were not read since.
  property bool unread: false
  property int session: 0
  // Switches clicked while the settings are being read, by setting id.
  property var held: []
  // Clicks on the camera switch while its state is being read.
  property int heldCamera: 0

  readonly property var rows: Model.rows(model)
  readonly property string usage: Model.usage(model)
  readonly property bool capturing: model.connected && model.enabled && (model.state === "active" || model.state === "starting")
  readonly property bool inUse: usage === "app"
  readonly property bool previewing: usage === "preview"
  readonly property color foreground: Commons.Color.popups.text
  readonly property color dim: Qt.darker(foreground, 1.4)
  readonly property string imageId: "effect.background.mode"

  readonly property string status: {
    if (!model.connected) return strings.t("status.unavailable")
    if (!model.enabled) return strings.t("status.off")
    if (model.state === "error" || model.error !== "") return strings.t("status.error")
    return strings.t(inUse ? "status.inUse" : previewing ? "status.previewing" : "status.ready")
  }

  function close() { popupOpen = false }

  function change(id, value) {
    held = held.filter(function(other) { return other !== id })
    send(id, ["omarchy-broadcast", "settings", "set", "--", id, Model.argument(value)])
  }

  function send(key, args) {
    var next = Object.assign({}, pending)
    delete next[key]
    next[key] = args
    pending = next
    sendNext()
  }

  function sendNext() {
    var keys = Object.keys(pending)
    if (command.running) return
    if (keys.length === 0) return readSettings()
    // Turning the camera off must not wait behind queued effect changes.
    var key = keys.indexOf("camera") >= 0 ? "camera" : keys[0]
    var next = Object.assign({}, pending)
    delete next[key]
    command.command = pending[key]
    sending = key
    if (key !== "camera") reader.valid = false
    var value = reported(key)
    if (value !== null) trails[key] = (trails[key] || [value]).concat(command.command[command.command.length - 1])
    pending = next
    command.running = true
  }

  function reported(key) {
    if (!model.connected) return null
    if (key === "camera") return Model.argument(model.enabled)
    var setting = Model.find(model, key)
    return setting ? Model.argument(setting.value) : null
  }

  // The daemon reports a change some time after its command ends, so a second click has to undo
  // what was asked for and not what was last reported.
  function upcoming(key) {
    if (key in pending) return pending[key][pending[key].length - 1]
    return key in trails ? trails[key][trails[key].length - 1] : reported(key)
  }

  function setTrail(key, trail) {
    if (trail.length > 1) trails[key] = trail
    else delete trails[key]
  }

  onModelChanged: {
    if (model.session !== session) {
      session = model.session
      reader.valid = false
      held = []
      heldCamera = 0
      Object.keys(trails).forEach(function(key) {
        if (!command.running || key !== sending) delete trails[key]
      })
    }
    Object.keys(trails).forEach(function(key) {
      var value = reported(key)
      setTrail(key, value === null ? [] : Model.trailReported(trails[key], value, command.running && sending === key))
    })
    // A failed read is tried again when there is news, and not in a loop.
    if (unread) Qt.callLater(sendNext)
  }

  // The watcher can still deliver a list it read before a write, or skip a change. What is read after
  // the write settles both.
  function readSettings() {
    if (!unread || reader.running) return
    unread = false
    reader.valid = true
    reader.startModel = model
    reader.running = true
  }

  function toggleBlur() { toggle(imageId) }

  // While a written value is not confirmed, the click waits for the read that tells what it has to undo.
  // Later clicks wait behind it, even when a report confirms the value in the meantime.
  function unconfirmed(key) {
    return key in trails && !(key in pending) && !(command.running && sending === key)
  }

  function toggle(id) {
    if (!unconfirmed(id) && held.indexOf(id) < 0) return toggleNow(id)
    held = held.concat(id)
    sendNext()
  }

  function toggleNow(id) {
    var setting = Model.find(model, id)
    if (!setting || !setting.enabled) return
    var value = upcoming(id)
    if (id === imageId) change(id, value === "blur" ? "none" : "blur")
    else change(id, value !== "on")
  }

  function releaseHeld() {
    var ids = held
    held = []
    ids.forEach(toggleNow)
  }

  function toggleCamera() {
    if (!model.connected) return
    if (!unconfirmed("camera") && heldCamera === 0) return switchCamera(upcoming("camera"))
    // Its reports carry no count, so one that was skipped cannot be told from one that is late.
    heldCamera++
    cameraReader.running = true
  }

  function switchCamera(current) {
    send("camera", ["omarchy-broadcast", current === "on" ? "off" : "on"])
  }

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  Process {
    id: watcher
    running: true
    command: ["omarchy-broadcast", "watch", "--json"]
    stdout: SplitParser { onRead: function(line) { root.model = Model.apply(root.model, line) } }
    onRunningChanged: {
      if (running) return
      root.model = Model.initial()
      retry.restart()
    }
  }

  // The daemon restarts on updates, and it may start after the bar.
  Timer {
    id: retry
    interval: 10000
    onTriggered: watcher.running = true
  }

  Process {
    id: command
    stderr: StdioCollector { id: commandOutput; waitForEnd: true }
    onExited: function(code) {
      root.commandError = code === 0 ? "" : String(commandOutput.text).trim().slice(0, 300)
      if (root.sending in root.trails)
        root.setTrail(root.sending, Model.trailEnded(root.trails[root.sending], code === 0))
      if (root.sending !== "camera") root.unread = true
      Qt.callLater(root.sendNext)
    }
  }

  Process {
    id: reader
    // False once a later write or another daemon makes the output out of date.
    property bool valid: false
    property var startModel: null
    command: ["omarchy-broadcast", "settings", "--json"]
    stdout: StdioCollector { id: readerOutput; waitForEnd: true }
    onExited: function(code) {
      var next = valid && code === 0 ? Model.read(root.model, readerOutput.text) : null
      if (valid && !next) {
        root.unread = true
        if (root.model === startModel) return root.releaseHeld()
      }
      if (next) {
        root.trails = "camera" in root.trails ? { camera: root.trails.camera } : {}
        root.model = next
        root.releaseHeld()
      }
      Qt.callLater(root.sendNext)
    }
  }

  Process {
    id: cameraReader
    command: ["omarchy-broadcast", "status", "--json"]
    stdout: StdioCollector { id: cameraOutput; waitForEnd: true }
    onExited: function(code) {
      var clicks = root.heldCamera
      root.heldCamera = 0
      var read = Model.apply(Model.initial(), cameraOutput.text)
      // Two clicks undo each other.
      if (clicks % 2 === 1)
        root.switchCamera(code === 0 && read.connected ? Model.argument(read.enabled) : root.upcoming("camera"))
    }
  }

  Process {
    id: picker
    command: ["omarchy-file-select", "--title", strings.t("picture.title"), "--extensions", "jpg jpeg png webp"]
    stdout: StdioCollector { id: pickerOutput; waitForEnd: true }
    onExited: function(code) {
      var path = String(pickerOutput.text).trim()
      if (code === 0 && path !== "") root.send("picture", ["omarchy-broadcast", "effect", "replace", "--image", path])
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: root.model.connected && root.model.enabled ? "󰖠" : "󱜷"
    active: root.capturing || root.model.error !== ""
    activeColor: root.model.error !== "" ? Commons.Color.urgent : Commons.Color.accent
    dimmed: !root.model.connected || !root.model.enabled
    tooltipText: root.status
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.RightButton) root.toggleBlur()
      else if (mouseButton === Qt.MiddleButton) root.toggleCamera()
      else root.popupOpen = !root.popupOpen
    }
  }

  component Label: Text {
    textFormat: Text.PlainText
    color: root.foreground
    font.family: Style.font.family
    font.pixelSize: Style.font.body
  }

  component SettingRow: Column {
    id: row
    required property var modelData
    readonly property string label: strings.t(modelData.id, modelData.label)
    readonly property bool usable: modelData.enabled
    spacing: Style.space(6)
    opacity: usable ? 1 : 0.55

    Item {
      width: parent.width
      implicitHeight: Math.max(name.implicitHeight, trailing.implicitHeight)

      Label {
        id: name
        anchors.left: parent.left
        anchors.right: trailing.left
        anchors.verticalCenter: parent.verticalCenter
        text: row.label
        elide: Text.ElideRight
      }

      Item {
        id: trailing
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        implicitWidth: toggle.visible ? toggle.implicitWidth : amount.implicitWidth
        implicitHeight: toggle.visible ? toggle.implicitHeight : amount.implicitHeight

        ToggleSwitch {
          id: toggle
          visible: row.modelData.type === "bool"
          interactive: row.usable
          cursorRing: false
          checked: row.modelData.value === true
          foreground: root.foreground
          onToggled: if (row.usable) root.toggle(row.modelData.id)
        }
        Label {
          id: amount
          visible: row.modelData.type === "int"
          color: root.dim
          text: Commons.I18n.formatNumber(Math.round(slider.liveValue)) + row.modelData.unit
        }
      }
    }

    readonly property var choices: modelData.options.map(function(o) {
      return { value: o.value, label: strings.t(modelData.id + "." + o.value, o.label) }
    })
    // A longer row of buttons does not fit the card.
    readonly property bool longList: choices.length > 4

    Dropdown {
      visible: row.modelData.type === "enum" && row.longList
      enabled: row.usable
      width: parent.width
      showLabel: false
      foreground: root.foreground
      value: String(row.modelData.value)
      options: row.choices
      onChanged: function(value) { root.change(row.modelData.id, value) }
    }

    ButtonGroup {
      visible: row.modelData.type === "enum" && !row.longList
      enabled: row.usable
      foreground: root.foreground
      background: Commons.Color.popups.background
      value: String(row.modelData.value)
      options: row.choices
      onChanged: function(value) { root.change(row.modelData.id, value) }
    }

    PanelSlider {
      id: slider
      visible: row.modelData.type === "int"
      enabled: row.usable
      width: parent.width
      bar: root.bar
      integer: true
      minimum: row.modelData.min
      maximum: row.modelData.max
      step: row.modelData.step
      value: Number(row.modelData.value) || 0
      onReleased: function(value) { root.change(row.modelData.id, Math.round(value)) }
    }

    Button {
      visible: row.modelData.id === root.imageId && row.modelData.value === "replace"
      text: strings.t("picture.choose")
      iconText: "󰋩"
      bordered: true
      foreground: root.foreground
      onClicked: if (!picker.running) picker.running = true
    }

    Label {
      visible: !row.usable && row.modelData.reason !== ""
      width: parent.width
      wrapMode: Text.Wrap
      color: root.dim
      font.pixelSize: Style.font.caption
      text: row.modelData.reason
    }
  }

  PopupCard {
    id: popup
    anchorItem: button
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(320))
    contentHeight: popup.fittedContentHeight(content.implicitHeight)

    Flickable {
      anchors.fill: parent
      contentWidth: width
      contentHeight: content.implicitHeight
      clip: true
      boundsBehavior: Flickable.StopAtBounds
      interactive: contentHeight > height
      ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

      Column {
        id: content
        width: parent.width
        spacing: Style.space(14)

        PanelHero {
          width: parent.width
          title: strings.t("title")
          meta: root.status
          foreground: root.foreground
          iconComponent: Component {
            Label {
              text: button.text
              font.pixelSize: Style.font.display
            }
          }
          trailingControl: Component {
            ToggleSwitch {
              visible: root.model.connected
              cursorRing: false
              checked: root.model.enabled
              foreground: root.foreground
              onToggled: root.toggleCamera()
            }
          }
        }

        PanelSeparator { foreground: root.foreground }

        Label {
          visible: text !== ""
          width: parent.width
          wrapMode: Text.Wrap
          color: root.commandError !== "" || root.model.error !== "" ? Commons.Color.urgent : root.dim
          text: root.model.connected
            ? (root.commandError || root.model.error || root.model.warning)
            : strings.t("help.unavailable")
        }

        CameraPreview {
          visible: root.model.connected
          width: parent.width
          translations: strings
          active: root.popupOpen && root.model.connected
          cameraEnabled: root.model.enabled
          daemonState: root.model.state
          supported: root.model.interfaceRevision === 0 || root.model.interfaceRevision >= 5
          foreground: root.foreground
          dim: root.dim
        }

        Repeater {
          // A plain array would recreate every row on an update, and drop a slider being dragged.
          model: ScriptModel { values: root.rows; objectProp: "id" }
          delegate: SettingRow { width: content.width }
        }

        Label {
          visible: root.model.connected && root.rows.length === 0
          width: parent.width
          wrapMode: Text.Wrap
          color: root.dim
          text: strings.t("help.noEffects")
        }
      }
    }
  }
}
