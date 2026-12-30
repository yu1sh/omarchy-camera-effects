# Camera Effects for the Omarchy bar

[日本語](README.ja.md)

Quick settings and an on-demand live preview for your virtual camera, one click from the Omarchy top
bar. Blur or replace your background, correct your eye contact, and keep your face in the frame,
even while a call is running.

![The panel, with the live preview frame and background, eye contact and auto-framing settings](docs/panel.png)

This plugin is only the bar widget and popup UI. Video processing and the virtual camera are
provided by [omarchy-broadcast](https://github.com/rsd/omarchy-broadcast).

## Supported hardware and compatibility

This plugin contains no hardware-specific code. In principle, it should work on **any computer
running Omarchy 4.6 or newer where `omarchy-broadcast` works**.

### Hardware expected to work

Based on the `omarchy-broadcast` requirements, the following setups are expected to work:

- **Desktops and laptops with standard USB / built-in UVC webcams** (widest compatibility)
  - Desktop PCs with external USB webcams (Logitech, Elgato, Anker, and other UVC cameras)
  - Laptops with standard UVC built-in webcams (for example, ThinkPad, Framework Laptop, ASUS
    Zenbook, and standard UVC models from Dell or HP)
- **Laptops with Intel IPU6 (MIPI) built-in cameras**
  - Models such as Dell XPS 13 / 14 / 16, ThinkPad X1 Carbon Gen 10–12, and Dell Latitude /
    Precision with IPU6 cameras, **provided a working Linux IPU6 camera stack is installed first**
    (IPU6 cameras are not standard UVC webcams).
  - On a **Dell XPS 14 9440**, [omarchy-ipu6-camera](https://github.com/yu1sh/omarchy-ipu6-camera)
    sets up the built-in camera together with `omarchy-broadcast`.
- **CPU / GPU support for effects**
  - **Any CPU (Intel or AMD, with or without a discrete GPU)**: open-model background blur and
    background replacement via ONNX Runtime (CPU, Intel GPU/NPU via OpenVINO, or NVIDIA GPU).
  - **NVIDIA RTX GPUs**: optional NVIDIA Maxine modules add GPU background effects, video noise
    removal, eye contact, auto-framing, relighting, and more.
  - Note: [omarchy-ipu6-camera](https://github.com/yu1sh/omarchy-ipu6-camera) also provides
    open-model eye contact and auto-framing modules that do not require an NVIDIA GPU.

Cameras that Linux cannot read as a video input (such as unsupported proprietary MIPI cameras) will
not work because `omarchy-broadcast` cannot capture from them.

### Verified hardware

> [!NOTE]
> **Real-hardware testing has only been done on a single machine:**
>
> - **Device**: Dell XPS 14 9440 (Intel Core Ultra 7 155H, Intel Arc Graphics, NVIDIA GeForce RTX
>   4050 Laptop GPU, built-in Intel IPU6 camera)
> - **Software**: Omarchy 4.6.3, `omarchy-broadcast` 0.57.7
>
> Other models listed above, USB webcams, AMD systems, and other configurations are **untested on
> real hardware** and are not guaranteed to work. Compatibility reports and issues on other
> hardware are welcome.

## Requirements

- **Omarchy 4.6 or newer** (tested on 4.6.3).
- **[omarchy-broadcast](https://github.com/rsd/omarchy-broadcast)** installed, configured with a
  virtual camera (`v4l2loopback`), and running:
  - Effect settings require `omarchy-broadcast` 0.23.0 or newer (interface revision 7+).
  - Live preview requires `omarchy-broadcast` 0.18.0 or newer (interface revision 5+).
  - At least one effect module installed (for example `omarchy-broadcast-onnx-bin`).

If you have not installed `omarchy-broadcast` yet:

- On a **Dell XPS 14 9440**: see [omarchy-ipu6-camera](https://github.com/yu1sh/omarchy-ipu6-camera).
- On **other computers**: follow the official
  [omarchy-broadcast install guide](https://github.com/rsd/omarchy-broadcast/blob/main/INSTALL.md),
  then enable the user daemon:

  ```sh
  systemctl --user enable --now omarchy-broadcastd
  ```

## Install, update and remove

Install and enable the plugin:

```sh
omarchy plugin add https://github.com/yu1sh/omarchy-camera-effects --enable --yes
```

Update to the latest version:

```sh
omarchy plugin update yu1sh.camera-effects
```

If an update does not appear in the panel immediately (due to QML component caching in the running
shell), restart the Omarchy shell:

```sh
omarchy-restart-shell
```

Remove the plugin:

```sh
omarchy plugin remove yu1sh.camera-effects
```

## Use

| Click on the bar icon | What it does |
| --- | --- |
| Left | Opens or closes the panel |
| Right | Turns background blur on or off |
| Middle | Turns the camera off or on (while off, apps receive black frames or your configured away image) |

The bar icon uses the theme's accent colour while the physical camera is active (used by an app or
by the preview), and the urgent colour on an error. The status label distinguishes between **Camera
in use** (an external app) and **Previewing** (preview only).

### Live preview

- Opening the panel does **not** start the camera.
- Click **Test video** inside the preview frame to view the processed output that applications
  receive.
- Click the stop button in the top-right corner, close the panel, or turn the camera off to stop the
  preview. If no other application uses the camera, `omarchy-broadcast` closes the physical camera
  after its idle grace period (5 seconds by default).

### Effects and languages

The panel lists whatever effect settings `omarchy-broadcast` exposes on your machine:

- Background blur and background picture work on any processor with the ONNX module.
- Eye contact, auto-framing, video noise removal, and other stages appear automatically when their
  modules are installed.
- Microphone settings are intentionally omitted to keep the panel focused on quick camera controls.
- The UI follows your Omarchy theme (light/dark, accent contrast, corner rounding, reduced motion)
  and ships with **English** and **Japanese** translations (`i18n/`). Other languages can be added
  as JSON files under `i18n/`.

If you want a full control panel including camera image tuning, microphone controls, and daemon
configuration, use the official
[omarchy-broadcast-plugin](https://github.com/rsd/omarchy-broadcast-plugin) by the author of
`omarchy-broadcast`.

## How it works

- Keeps one `omarchy-broadcast watch --json` process per bar and reacts to daemon events without
  polling (reconnecting every 10 seconds only if the process exits).
- Applies changes with `omarchy-broadcast settings set` and reads the confirmed settings back once.
- Never opens `/dev/video*` directly, so it does not compete with video-call apps for exclusive
  access to the virtual camera.
- While you actively watch the preview, runs `omarchy-broadcast preview --json --fps 15` and
  displays the JPEG frames written by the daemon under `$XDG_RUNTIME_DIR/omarchy-broadcast/preview.jpg`.
- Uses no network access and requires no root privileges.

## Troubleshooting

- **"omarchy-broadcast is not running"**: Ensure the daemon is installed and running with
  `systemctl --user status omarchy-broadcastd`, or start it with
  `systemctl --user enable --now omarchy-broadcastd`.
- **"Update omarchy-broadcast to use preview"**: Upgrade `omarchy-broadcast` and restart the daemon
  with `systemctl --user try-restart omarchy-broadcastd`.
- **Changes do not show up after `omarchy plugin update`**: Run `omarchy-restart-shell` to clear
  the running shell's QML component cache.

## Tests

```sh
node --test tests/*.test.js
omarchy plugin validate .
```

## Licence

[MIT](LICENSE). An independent project, not affiliated with Omarchy or `omarchy-broadcast`.
