import QtQuick
import QtQuick.Controls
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
  // Changes waiting to be sent, by setting id: only the last value of each matters.
  property var pending: ({})

  readonly property var rows: Model.rows(model)
  readonly property bool inUse: model.state === "active" || model.state === "starting"
  readonly property color foreground: Commons.Color.popups.text
  readonly property color dim: Qt.darker(foreground, 1.4)
  readonly property string imageId: "effect.background.mode"

  readonly property string status: {
    if (!model.connected) return strings.t("status.unavailable")
    if (!model.enabled) return strings.t("status.off")
    if (model.state === "error" || model.error !== "") return strings.t("status.error")
    return strings.t(inUse ? "status.inUse" : "status.ready")
  }

  function close() { popupOpen = false }

  function change(id, value) {
    var next = Object.assign({}, pending)
    next[id] = value
    pending = next
    sendNext()
  }

  function sendNext() {
    var ids = Object.keys(pending)
    if (command.running || ids.length === 0) return
    var next = Object.assign({}, pending)
    delete next[ids[0]]
    var value = pending[ids[0]]
    pending = next
    run(["omarchy-broadcast", "settings", "set", "--", ids[0], Model.argument(value)])
  }

  function run(args) {
    if (command.running) return
    command.command = args
    command.running = true
  }

  function toggleBlur() {
    var mode = Model.find(model, "effect.background.mode")
    if (mode && mode.enabled) change(mode.id, mode.value === "blur" ? "none" : "blur")
  }

  function toggleCamera() {
    if (model.connected) run(["omarchy-broadcast", model.enabled ? "off" : "on"])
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
      Qt.callLater(root.sendNext)
    }
  }

  Process {
    id: picker
    command: ["omarchy-file-select", "--title", strings.t("picture.title"), "--extensions", "jpg jpeg png webp"]
    stdout: StdioCollector { id: pickerOutput; waitForEnd: true }
    onExited: function(code) {
      var path = String(pickerOutput.text).trim()
      if (code === 0 && path !== "") root.run(["omarchy-broadcast", "effect", "replace", "--image", path])
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: root.model.connected && root.model.enabled ? "󰖠" : "󱜷"
    active: root.inUse || root.model.error !== ""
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
          onToggled: if (row.usable) root.change(row.modelData.id, row.modelData.value !== true)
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

        Repeater {
          model: root.rows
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
