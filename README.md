# Camera Effects for the Omarchy bar

[日本語](README.ja.md)

Quick settings for your camera, one click from the top bar: blur or replace the background, correct
your eye contact, and keep your face in the frame, even while a call is running. A live preview shows
the result before you join.

![The panel, with the background, eye contact and auto-framing settings](docs/panel.png)

This plugin is only the controls. The effects come from
[omarchy-broadcast](https://github.com/rsd/omarchy-broadcast), a virtual camera daemon.

## Requirements

- Omarchy 4.6 or newer (tested on 4.6.3).
- `omarchy-broadcast`, installed and running, with at least one effect module (tested with 0.57.7).
  - On a **Dell XPS 14 9440**, [omarchy-ipu6-camera](https://github.com/yu1sh/omarchy-ipu6-camera)
    installs it together with support for the built-in camera.
  - On other computers, follow its
    [install guide](https://github.com/rsd/omarchy-broadcast/blob/main/INSTALL.md).

## Install

```sh
omarchy plugin add https://github.com/yu1sh/omarchy-camera-effects --enable --yes
```

Update it with `omarchy plugin update yu1sh.camera-effects`, and remove it with
`omarchy plugin remove yu1sh.camera-effects`.

## Use

| Click on the icon | What it does |
| --- | --- |
| Left | Opens the panel |
| Right | Turns background blur on or off |
| Middle | Turns the camera off or on; while off, apps get a black picture |

The icon takes the accent colour while the camera is in use, and the urgent colour on an error.

**Test video** in the panel shows what apps get from the camera, with the effects. The preview starts
only when you press it, and stops when you press stop or close the panel.

The panel lists the effects that omarchy-broadcast offers on your computer. Background blur and
pictures work on any processor. Eye contact, auto-framing and video noise removal appear when you
install modules for them; omarchy-ipu6-camera has a module for the first two that needs no NVIDIA
card. Microphone settings, such as noise removal for sound, are not in this panel.
The panel is in English and Japanese; other languages can be added in `i18n/`.

[omarchy-broadcast-plugin](https://github.com/rsd/omarchy-broadcast-plugin), by the author of
omarchy-broadcast, is the full control panel, with camera settings, the microphone
and the daemon's configuration. Use that one if you need more than quick settings.

## How it works

The widget keeps one `omarchy-broadcast watch --json` process per bar and reacts to what it prints,
so it does not poll. Only when that process ends does it try again, every 10 seconds. Changes are
sent with `omarchy-broadcast settings set`, and the result is read back once. It uses no network
and needs no root.

It never opens the camera device itself. While you watch the preview, it runs
`omarchy-broadcast preview --json` and shows the frames omarchy-broadcast writes to your runtime
directory. That turns the camera on, like any app that uses it.

## Tests

```sh
node --test tests/*.test.js
omarchy plugin validate .
```

## Licence

[MIT](LICENSE). An independent project, not affiliated with Omarchy or omarchy-broadcast.
