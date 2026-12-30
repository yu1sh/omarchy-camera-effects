# Omarchy のトップバー用 カメラの効果

[English](README.md)

Omarchy のトップバーからワンクリックで仮想カメラの効果を切り替え、そのままパネル内でライブプレビューを確認できるプラグインです。通話中でも、背景のぼかし・画像置換、視線補正、自動フレーミングなどをすばやく操作できます。

![ライブプレビュー枠と、背景、視線補正、自動フレーミングの設定が並ぶパネル](docs/panel.png)

このプラグインはトップバーとポップアップの操作画面のみを提供します。実際の映像処理と仮想カメラは [omarchy-broadcast](https://github.com/rsd/omarchy-broadcast) が担当します。

## 対応ハードウェアと互換性

このプラグイン自体に機種固有の処理はありません。原則として、**Omarchy 4.6 以降で `omarchy-broadcast` が動作する PC であれば利用できる見込み**です。

### 対応できる見込みの機種・構成

`omarchy-broadcast` の仕様上、次のような環境での動作が見込まれます。

- **標準的な USB / 内蔵 UVC ウェブカメラ搭載 PC（もっとも広い対象）**
  - 外付け USB ウェブカメラを接続したデスクトップ PC（Logicool / Logitech、Elgato、Anker などの UVC 対応カメラ）
  - 標準 UVC 内蔵カメラ搭載のノート PC（ThinkPad、Framework Laptop、ASUS Zenbook、Dell / HP の標準 UVC 搭載モデルなど）
- **Intel IPU6（MIPI）内蔵カメラ搭載ノート PC**
  - Dell XPS 13 / 14 / 16、ThinkPad X1 Carbon Gen 10〜12、Dell Latitude / Precision の IPU6 搭載モデルなど。IPU6 カメラは標準 UVC ではないため、**Linux 側で IPU6 カメラスタックが動作していることが前提**です。
  - **Dell XPS 14 9440** では、[omarchy-ipu6-camera](https://github.com/yu1sh/omarchy-ipu6-camera) を使うと内蔵カメラ対応と `omarchy-broadcast` をまとめて導入できます。
- **CPU / GPU と利用できる効果の目安**
  - **CPU のみ（Intel / AMD 問わず、内蔵 GPU 機を含む）**：ONNX Runtime によるオープンモデルの背景ぼかし・背景置換が利用できます（CPU、Intel GPU / NPU の OpenVINO、NVIDIA GPU に対応）。
  - **NVIDIA RTX GPU 搭載機**：オプションの NVIDIA Maxine モジュールを導入すると、GPU による背景処理、映像ノイズ除去、視線補正、自動フレーミング、リライティングなどが利用できます。
  - なお、[omarchy-ipu6-camera](https://github.com/yu1sh/omarchy-ipu6-camera) には NVIDIA GPU なしで動く視線補正・自動フレーミングのモジュールもあります。

Linux から映像入力として認識できないカメラ（ドライバ未対応の独自 MIPI カメラなど）では、`omarchy-broadcast` 側が映像を取得できないため動作しません。

### 実機検証済み環境

> [!NOTE]
> **実機での動作確認を行っているのは、以下の 1 端末のみです。**
>
> - **端末**：Dell XPS 14 9440（Intel Core Ultra 7 155H / Intel Arc Graphics / NVIDIA GeForce RTX 4050 Laptop GPU / 内蔵 Intel IPU6 カメラ）
> - **環境**：Omarchy 4.6.3、`omarchy-broadcast` 0.57.7
>
> 上記に挙げた他機種、外付け USB ウェブカメラ、AMD 環境、その他の構成では**実機未検証**であり、動作保証はありません。他機種での動作報告や不具合があれば、Issue でお知らせいただけると助かります。

## 必要なもの

- **Omarchy 4.6 以降**（4.6.3 で確認）
- 導入済みで稼働している **[omarchy-broadcast](https://github.com/rsd/omarchy-broadcast)** と仮想カメラ（`v4l2loopback`）
  - 効果の設定には `omarchy-broadcast` 0.23.0 以降（interface revision 7 以上）が必要
  - ライブプレビューには `omarchy-broadcast` 0.18.0 以降（interface revision 5 以上）が必要
  - 1 つ以上の効果モジュール（例：`omarchy-broadcast-onnx-bin`）

`omarchy-broadcast` がまだ入っていない場合：

- **Dell XPS 14 9440** の場合：[omarchy-ipu6-camera](https://github.com/yu1sh/omarchy-ipu6-camera) を参照してください。
- **その他の機種**の場合：公式の [omarchy-broadcast 導入手順](https://github.com/rsd/omarchy-broadcast/blob/main/INSTALL.md) に従って導入し、ユーザーサービスを有効化してください。

  ```sh
  systemctl --user enable --now omarchy-broadcastd
  ```

## 導入・更新・削除

導入して有効化：

```sh
omarchy plugin add https://github.com/yu1sh/omarchy-camera-effects --enable --yes
```

最新版へ更新：

```sh
omarchy plugin update yu1sh.camera-effects
```

更新直後にパネルの見た目が変わらない場合（起動中のシェルに QML キャッシュが残ることがあります）は、Omarchy シェルを再起動してください。

```sh
omarchy-restart-shell
```

削除：

```sh
omarchy plugin remove yu1sh.camera-effects
```

## 使い方

| バーアイコンの操作 | 動き |
| --- | --- |
| 左クリック | パネルを開く／閉じる |
| 右クリック | 背景ぼかしのオン・オフ |
| 中クリック | カメラのオフ・オン（オフの間、アプリには黒い映像または設定した代替画像が届きます） |

物理カメラが稼働している間（外部アプリが使用中、またはプレビュー中）はアイコンがテーマのアクセント色になり、エラー時は警告色になります。ステータス表示では、外部アプリ使用時の「カメラを使用中」とプレビューのみの「プレビュー中」を区別して表示します。

### ライブプレビュー

- パネルを開いただけではカメラは起動しません。
- プレビュー枠中央の **「ビデオをテスト」** を押すと、通話アプリに届くのと同じ効果適用後の映像をその場で確認できます。
- 右上の停止ボタンを押す、パネルを閉じる、またはカメラをオフにするとプレビューを終了します。ほかにカメラを使っているアプリがなければ、デーモンの待機猶予時間（既定 5 秒）のあとに物理カメラが停止します。

### 効果の一覧と対応言語

パネルには、お使いの環境で `omarchy-broadcast` が提供する効果が表示されます。

- 背景のぼかしと画像置換は、ONNX モジュールを入れればどのプロセッサーでも利用できます。
- 視線補正、自動フレーミング、映像のノイズ除去などは、対応モジュールを導入すると自動で項目が表示されます。
- カメラ効果のすばやい操作に絞るため、マイク設定は表示していません。
- Omarchy のテーマ（ライト／ダーク、アクセント色のコントラスト、角丸、アニメーション軽減設定）に追従し、**英語**と**日本語**の翻訳を同梱しています（`i18n/` に JSON を追加すれば他言語にも対応できます）。

カメラの画質調整、マイク操作、デーモンの設定までまとめて扱いたい場合は、`omarchy-broadcast` の作者による公式プラグイン [omarchy-broadcast-plugin](https://github.com/rsd/omarchy-broadcast-plugin) を使ってください。

## 仕組み

- バーごとに `omarchy-broadcast watch --json` を 1 つだけ常駐させ、定期的なポーリングなしでイベントに反応します（プロセスが終了したときのみ 10 秒ごとに再接続します）。
- 設定の変更は `omarchy-broadcast settings set` で送り、反映された値を一度読み直して表示を同期します。
- `/dev/video*` を直接開かないため、通話アプリと仮想カメラの排他アクセスを奪い合いません。
- プレビューを表示している間だけ `omarchy-broadcast preview --json --fps 15` を実行し、デーモンが `$XDG_RUNTIME_DIR/omarchy-broadcast/preview.jpg` に書き出す JPEG フレームを表示します。
- ネットワーク通信は行わず、管理者権限も使いません。

## トラブルシューティング

- **「omarchy-broadcast が動いていません」と表示される**：`systemctl --user status omarchy-broadcastd` で稼働状況を確認し、止まっていれば `systemctl --user enable --now omarchy-broadcastd` で起動してください。
- **「プレビューには新しい omarchy-broadcast が必要です」と表示される**：`omarchy-broadcast` を更新し、`systemctl --user try-restart omarchy-broadcastd` でデーモンを再起動してください。
- **`omarchy plugin update` のあとに更新が反映されない**：`omarchy-restart-shell` を実行して Omarchy シェルを再起動してください。

## 試験

```sh
node --test tests/*.test.js
omarchy plugin validate .
```

## ライセンス

[MIT](LICENSE) です。Omarchy や `omarchy-broadcast` とは関係のない、個人のプロジェクトです。
