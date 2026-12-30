import QtQuick
import QtQuick.Effects
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model

// Shows what apps get from the virtual camera. `omarchy-broadcast preview` turns the camera on for as
// long as it runs, so it runs only after a click, and never longer than the panel is open.
Column {
  id: root

  required property var translations
  // The panel is open, and the daemon answers.
  property bool active: false
  property bool cameraEnabled: true
  property string daemonState: ""
  property bool supported: true
  property color foreground: Commons.Color.popups.text
  property color dim: Qt.darker(foreground, 1.4)

  // The user asked for the preview.
  property bool wanted: false
  // The process was told to end, and has not ended yet.
  property bool stopping: false
  property bool leaseActive: false
  property string leasePath: ""
  property string displayedSource: ""
  // The newest frame that came while another one was loading.
  property string queuedSource: ""
  // Stays true while later frames load.
  property bool hasReadyFrame: false
  // "", "unsupported" or "unavailable".
  property string errorKind: ""
  property string errorDetail: ""

  readonly property bool canRun: active && cameraEnabled && supported
  readonly property bool daemonReady: daemonState !== "starting" && daemonState !== "idle" && daemonState !== "error"
  readonly property bool live: wanted && !stopping && hasReadyFrame && daemonReady
  readonly property bool starting: wanted && !stopping && (!hasReadyFrame || !daemonReady)
  readonly property string runtimeDir: Quickshell.env("XDG_RUNTIME_DIR") || ""

  readonly property real accentLuminance: Util.luminance(Commons.Color.accent)
  // Black or white, whichever has more contrast with the accent colour.
  readonly property color accentForeground:
    (accentLuminance + 0.05) / 0.05 >= 1.05 / (accentLuminance + 0.05) ? "#000000" : "#ffffff"

  spacing: Style.space(6)

  onCanRunChanged: if (!canRun) stop()
  onActiveChanged: if (!active) clearError()
  onCameraEnabledChanged: if (!cameraEnabled) clearError()
  onDaemonStateChanged: if (wanted && !stopping && daemonState === "error") fail("unavailable", "")

  function clearError() {
    errorKind = ""
    errorDetail = ""
  }

  function resetFrame() {
    displayedSource = ""
    queuedSource = ""
    hasReadyFrame = false
    stallTimer.stop()
  }

  function start() {
    if (!canRun) return
    wanted = true
    clearError()
    resetFrame()
    // A process that is still ending starts the next one when it is gone.
    if (!previewProc.running) launch()
  }

  function stop() {
    wanted = false
    resetFrame()
    if (previewProc.running && !stopping) {
      stopping = true
      previewProc.running = false
    }
  }

  function launch() {
    if (!wanted || !canRun || previewProc.running || stopping) return
    leaseActive = false
    leasePath = ""
    previewProc.ended = false
    previewProc.running = true
  }

  // The command would wait for the daemon and turn the camera on again by itself, so an error ends it.
  function fail(kind, detail) {
    errorKind = kind
    errorDetail = detail
    stop()
  }

  function read(line) {
    if (!wanted || stopping) return
    var parsed = Model.parsePreview(line, { runtimeDir: runtimeDir })
    if (!parsed) return
    if (parsed.type === "error") {
      if (parsed.code === "unsupported-daemon") fail("unsupported", "")
      else fail("unavailable", parsed.error)
    } else if (parsed.type === "preview") {
      leaseActive = parsed.active
      leasePath = parsed.path
      if (!parsed.active) resetFrame()
    } else if (leaseActive && Model.previewPath(parsed.path, { expectedPath: leasePath }) !== "") {
      // The file name stays the same, so the number is what makes the image load again.
      pushFrame(Util.fileUrl(parsed.path) + "?seq=" + parsed.seq)
    }
  }

  function pushFrame(url) {
    if (picture.status === Image.Loading) queuedSource = url
    else displayedSource = url
  }

  function processEnded(code) {
    var wasStopping = stopping
    stopping = false
    if (wasStopping) {
      if (wanted && canRun) Qt.callLater(launch)
      return
    }
    if (!wanted) return
    wanted = false
    resetFrame()
    // An older omarchy-broadcast does not know the command.
    errorKind = code === 2 ? "unsupported" : "unavailable"
    errorDetail = code === 2 ? "" : String(previewStderr.text || "").trim().slice(0, 300)
  }

  Process {
    id: previewProc
    property bool ended: true
    command: ["omarchy-broadcast", "preview", "--json", "--fps", "15"]
    stdout: SplitParser { onRead: function(line) { root.read(line) } }
    stderr: StdioCollector { id: previewStderr; waitForEnd: true }
    onExited: function(code) {
      ended = true
      root.processEnded(code)
    }
    // A command that cannot be started never exits.
    onRunningChanged: {
      if (running || ended) return
      ended = true
      root.processEnded(-1)
    }
  }

  // Stop holding the camera if no usable frame arrives, or frames stop arriving.
  Timer {
    id: startTimer
    interval: 10000
    running: root.starting
    onTriggered: root.fail("unavailable", "")
  }

  Timer {
    id: stallTimer
    interval: 10000
    onTriggered: if (root.wanted && !root.stopping) root.fail("unavailable", "")
  }

  component Message: Text {
    width: parent.width
    textFormat: Text.PlainText
    horizontalAlignment: Text.AlignHCenter
    wrapMode: Text.Wrap
    color: root.dim
    font.family: Style.font.family
    font.pixelSize: Style.font.body
  }

  Item {
    id: frame
    width: parent.width
    height: Math.round(width * 9 / 16)

    Item {
      id: inner
      readonly property real innerRadius: Math.max(0, Style.cornerRadius
        - Math.max(frameBorder.borderTop, frameBorder.borderRight, frameBorder.borderBottom, frameBorder.borderLeft))
      x: frameBorder.borderLeft
      y: frameBorder.borderTop
      width: Math.max(0, frame.width - frameBorder.borderLeft - frameBorder.borderRight)
      height: Math.max(0, frame.height - frameBorder.borderTop - frameBorder.borderBottom)

      Rectangle {
        anchors.fill: parent
        radius: inner.innerRadius
        color: root.live ? "#000000" : Util.mix(Commons.Color.popups.background, Qt.rgba(0, 0, 0, 1), 0.25)
      }

      Image {
        id: picture
        anchors.fill: parent
        source: root.displayedSource
        visible: root.displayedSource !== ""
        opacity: root.live ? 1 : 0
        fillMode: Image.PreserveAspectFit
        asynchronous: true
        cache: false
        retainWhileLoading: true
        layer.enabled: visible && inner.innerRadius > 0
        layer.effect: MultiEffect {
          maskEnabled: true
          maskSource: frameMask
        }

        Behavior on opacity { NumberAnimation { duration: Style.duration(180); easing.type: Easing.OutCubic } }

        onStatusChanged: {
          if (!root.wanted || root.stopping) return
          if (status === Image.Ready) {
            root.hasReadyFrame = true
            stallTimer.restart()
          }
          if ((status === Image.Ready || status === Image.Error) && root.queuedSource !== "") {
            var next = root.queuedSource
            root.queuedSource = ""
            root.displayedSource = next
          }
        }
      }

      Rectangle {
        id: frameMask
        anchors.fill: parent
        visible: false
        layer.enabled: true
        radius: inner.innerRadius
        color: "black"
      }

      Column {
        id: overlay
        readonly property bool unsupported: !root.supported || root.errorKind === "unsupported"

        visible: !root.live
        anchors.verticalCenter: parent.verticalCenter
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.margins: Style.space(12)
        spacing: Style.space(8)

        Message {
          visible: !root.cameraEnabled
          font.pixelSize: Style.font.display
          text: "󱜷"
        }
        Message {
          visible: !root.cameraEnabled
          text: root.translations.t("preview.cameraOff")
        }

        Message {
          visible: root.cameraEnabled && overlay.unsupported
          text: root.translations.t("preview.unsupported")
        }

        Message {
          visible: testArea.visible && root.errorKind === "unavailable"
          color: Commons.Color.urgent
          text: root.translations.t("preview.unavailable")
        }
        Item {
          id: testArea
          visible: root.cameraEnabled && !overlay.unsupported
          anchors.horizontalCenter: parent.horizontalCenter
          width: Math.min(testButton.implicitWidth, parent.width)
          height: testButton.implicitHeight

          Rectangle {
            anchors.fill: testButton
            scale: testButton.scale
            radius: Style.cornerRadius
            color: Commons.Color.accent
          }
          Button {
            id: testButton
            anchors.fill: parent
            focusable: true
            background: "transparent"
            foreground: root.accentForeground
            // A theme can draw the focus in the accent colour, which would not show on it.
            accent: root.accentForeground
            iconText: root.starting ? "󰑓" : "󰄀"
            iconSpinning: root.starting
            text: root.translations.t(root.starting ? "preview.starting" : "preview.test")
            onClicked: root.wanted ? root.stop() : root.start()
          }
        }
      }

      Item {
        visible: root.live
        anchors.top: parent.top
        anchors.right: parent.right
        anchors.margins: Style.space(8)
        width: stopButton.implicitWidth
        height: stopButton.implicitHeight

        Rectangle {
          anchors.fill: stopButton
          radius: Style.cornerRadius
          color: Qt.rgba(0, 0, 0, 0.65)
        }
        PanelActionButton {
          id: stopButton
          iconText: "󰅖"
          tooltipText: root.translations.t("preview.stop")
          foreground: "#ffffff"
          hoverColor: "#ffffff"
          bordered: true
          focusable: true
          onClicked: root.stop()
        }
      }
    }

    BorderSurface {
      id: frameBorder
      anchors.fill: parent
      color: "transparent"
      radius: Style.cornerRadius
      borderSpec: Border.controlSpec("normal", root.foreground, Commons.Color.accent)
    }
  }

  Text {
    visible: text !== ""
    width: parent.width
    textFormat: Text.PlainText
    wrapMode: Text.Wrap
    color: Commons.Color.urgent
    font.family: Style.font.family
    font.pixelSize: Style.font.caption
    text: root.errorDetail
  }
}
