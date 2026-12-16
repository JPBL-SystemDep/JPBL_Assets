# JPBL_Assets

JPBL Plus（Viewer 2.0）および関連サービス向けの静的画像アセットを GitHub Pages で配信するリポジトリです。

## ディレクトリ構成

```text
JPBL_Assets/
├── JPBL/                  # リーグロゴ・ファビコン等
├── teams/                 # 球団ロゴ
├── players/               # 選手名鑑写真（500×500px WebP）
│   ├── manifest.json      # GitHub Actions により自動生成（手編集不要）
│   ├── primary/           # {playerId}.webp
│   └── secondary/         # {playerId}.webp
├── scripts/
│   └── generate-player-photo-manifest.mjs
└── ASSET_LICENSE.md       # 画像・静的アセットの利用条件
```

## 選手名鑑写真マニフェストの自動生成

`players/primary/` または `players/secondary/` に `{選手個人番号}.webp`（500 × 500px）を追加・差し替え・削除して `main` ブランチへ push すると、GitHub Actions（`.github/workflows/generate-player-photo-manifest.yml`）が画像形式・寸法・ファイル名を検証した上で `players/manifest.json` を自動更新します。

ローカルで検証・生成する場合は以下を実行します。

```bash
node scripts/generate-player-photo-manifest.mjs
```

## 画像・アセットの利用条件

画像アセットの権利帰属および利用条件については [ASSET_LICENSE.md](ASSET_LICENSE.md) を参照してください。
