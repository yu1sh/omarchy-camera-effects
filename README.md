# Camera Effects for the Omarchy bar

[日本語](README.ja.md)

Quick settings for your camera, one click from the top bar: blur or replace the background, correct
your eye contact, and keep your face in the frame, even while a call is running.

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

The icon takes the accent colour while an app uses the camera, and the urgent colour on an error.

The panel lists the effects that omarchy-broadcast offers on your computer. Background blur and
pictures work on any processor. Eye contact, auto-framing and noise removal appear when you install
modules for them; omarchy-ipu6-camera has a module for the first two that needs no NVIDIA card.
The panel is in English and Japanese; other languages can be added in `i18n/`.

[omarchy-broadcast-plugin](https://github.com/rsd/omarchy-broadcast-plugin), by the author of
omarchy-broadcast, is the full control panel, with a live preview, camera settings, the microphone
and the daemon's configuration. Use that one if you need more than quick settings.

## How it works

The widget keeps one `omarchy-broadcast watch --json` process per bar and reacts to what it prints,
so it does not poll. Only when that process ends does it try again, every 10 seconds. Changes are
sent with `omarchy-broadcast settings set`. It uses no network, opens no camera and needs no root.

## Tests

```sh
node --test tests/*.test.js
omarchy plugin validate .
```

## Licence

[MIT](LICENSE). An independent project, not affiliated with Omarchy or omarchy-broadcast.
