# JPBL_Assets

JPBL Plus（Viewer 2.0）および関連サービス向けの静的画像アセットを GitHub Pages で配信するリポジトリです。画像登録作業を効率化する静的ツール（`tools/PlayerPhotoManager/`）も同一の GitHub Pages 上でホスティングしています。

## ディレクトリ構成

```text
JPBL_Assets/
├── JPBL/                        # リーグロゴ・ファビコン等
├── teams/                       # 球団ロゴ
├── players/                     # 選手名鑑写真（500×500px WebP）
│   ├── manifest.json            # GitHub Actions により自動生成（手編集不要）
│   ├── primary/                 # {playerId}.webp
│   └── secondary/               # {playerId}.webp
├── tools/
│   └── PlayerPhotoManager/      # 選手名鑑写真 登録支援ツール（静的Webアプリ）
├── scripts/
│   └── generate-player-photo-manifest.mjs
└── ASSET_LICENSE.md             # 画像・静的アセットの利用条件
```

## 選手名鑑写真 登録支援ツール

- 公開パス：`tools/PlayerPhotoManager/`（GitHub Pages ルートの [index.html](index.html) からもアクセス可能）
- 選手写真マニフェスト（`players/manifest.json`）は同一オリジンから参照し、選手インデックスは既存の `JPBL_Data` を参照します。
- 詳細な使い方は [tools/PlayerPhotoManager/README.md](tools/PlayerPhotoManager/README.md) を参照してください。

## 選手名鑑写真マニフェストの自動生成

`players/primary/` または `players/secondary/` に `{選手個人番号}.webp`（500 × 500px）を追加・差し替え・削除して `main` ブランチへ push すると、GitHub Actions（`.github/workflows/generate-player-photo-manifest.yml`）が画像形式・寸法・ファイル名を検証した上で `players/manifest.json` を自動更新します。

ローカルで検証・生成する場合は以下を実行します。

```bash
node scripts/generate-player-photo-manifest.mjs
```

## 利用条件・権利関係

- 画像・静的アセット（`JPBL/`、`teams/`、`players/` 等）の権利帰属および利用条件は [ASSET_LICENSE.md](ASSET_LICENSE.md) を参照してください。
- `tools/` や `scripts/` 等のソースコードの取り扱いは、画像アセットの利用条件とは区別されます（詳細は [ASSET_LICENSE.md](ASSET_LICENSE.md) に記載）。
