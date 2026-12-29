# Omarchy のトップバー用 カメラの効果

[English](README.md)

トップバーからワンクリックで、カメラの効果を切り替えます。通話中でも、背景をぼかしたり画像に替えたり、視線を補正したり、
顔が中心に来るように自動で拡大したりできます。

![背景、視線補正、自動フレーミングの設定が並ぶパネル](docs/panel.png)

このプラグインは操作画面だけです。効果の処理は、仮想カメラの
[omarchy-broadcast](https://github.com/rsd/omarchy-broadcast) が行います。

## 必要なもの

- Omarchy 4.6 以降（4.6.3 で確認）
- 導入済みで動いている `omarchy-broadcast` と、効果のモジュール1つ以上（0.57.7 で確認）
  - **Dell XPS 14 9440** では、
    [omarchy-ipu6-camera](https://github.com/yu1sh/omarchy-ipu6-camera) が、内蔵カメラへの対応とまとめて導入します。
  - その他の機種では、公式の
    [導入手順](https://github.com/rsd/omarchy-broadcast/blob/main/INSTALL.md)に従ってください。

## 導入

```sh
omarchy plugin add https://github.com/yu1sh/omarchy-camera-effects --enable --yes
```

更新は `omarchy plugin update yu1sh.camera-effects`、削除は `omarchy plugin remove yu1sh.camera-effects` です。

## 使い方

| アイコンの操作 | 動き |
| --- | --- |
| 左クリック | パネルを開く |
| 右クリック | 背景ぼかしのオン・オフ |
| 中クリック | カメラのオフ・オン（オフの間、アプリには黒い映像が届きます） |

アプリがカメラを使っている間はアクセント色に、エラーのときは警告色になります。

パネルには、お使いの環境で omarchy-broadcast が提供する効果が並びます。背景のぼかしと画像は、どのプロセッサーでも
使えます。視線補正、自動フレーミング、ノイズ除去は、対応するモジュールを入れると表示されます。
前の2つには、NVIDIA の GPU が要らないモジュールが omarchy-ipu6-camera にあります。

プレビュー、カメラの細かい設定、マイクなども操作したいときは、omarchy-broadcast の作者による
[omarchy-broadcast-plugin](https://github.com/rsd/omarchy-broadcast-plugin) を使ってください。

## 仕組み

`omarchy-broadcast watch --json` をバーごとに1つ動かし、届いた変化にだけ反応します。定期的な問い合わせはしません。
このプロセスが終わったときだけ、10秒ごとに再接続を試みます。変更は `omarchy-broadcast settings set` で送ります。
通信はせず、カメラを直接開かず、管理者権限も使いません。

## 試験

```sh
node --test tests/*.test.js
omarchy plugin validate .
```

## ライセンス

[MIT](LICENSE) です。Omarchy や omarchy-broadcast とは関係のない、個人のプロジェクトです。
