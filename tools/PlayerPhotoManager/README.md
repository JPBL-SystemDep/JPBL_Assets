# PlayerPhotoManager（JPBL 選手名鑑写真 登録支援ツール）

JPBL Plus の選手名鑑写真（500 × 500px WebP）をブラウザ上でトリミング・変換・命名し、`JPBL_Assets` へそのまま配置できる構造の ZIP として一括出力するための独立した静的 Web アプリです。

`JPBL_Assets` の既存 GitHub Pages 上（`tools/PlayerPhotoManager/`）でホスティングしており、GAS プロジェクト（`JPBL Viewer 2.0`）には組み込みません。

## 主な機能

- 公開済みの静的データ配信マニフェスト（`JPBL_Data/manifest.json`）および `playerIndex` を参照した選手検索（氏名・別名・個人番号・所属球団・同姓同名識別）
- 同一オリジン上の `players/manifest.json` を参照した Primary / Secondary 公開状況の確認
- ドラッグ＆ドロップ／ファイル選択による画像取り込み
- 縦横比を維持した正方形トリミング、拡大縮小、ドラッグによる位置調整
- ブラウザ内 Canvas API による 500 × 500px WebP 変換と容量表示（WebP 非対応時はエラー表示し別形式を `.webp` として保存しない）
- 複数選手分の登録待ちキュー管理（同一選手・同一種別の重複差し替え検知、公開済み上書き警告、再編集・削除）
- `players/primary/{playerId}.webp`・`players/secondary/{playerId}.webp` 構造での ZIP 一括エクスポート（依存ゼロの標準 Store 方式 ZIP 生成モジュール `zip.js` を同梱、`manifest.json` は含めない）

## アクセス方法

### GitHub Pages（標準）

`JPBL_Assets` の既存 GitHub Pages 上でそのまま利用できます（ルートの `index.html` にもリンクがあります）。

- `https://jpbl-systemdep.github.io/JPBL_Assets/tools/PlayerPhotoManager/`

### ローカルでの利用

静的ファイルのみで構成されています。`JPBL_Assets` リポジトリルートで任意のローカル HTTP サーバーを起動すると、ローカルの `players/manifest.json` を同一オリジンから参照した状態で動作します。

```bash
# JPBL_Assets リポジトリルートで実行
python -m http.server 8080
# ブラウザで http://localhost:8080/tools/PlayerPhotoManager/ を開く
```

## 運用手順・注意事項

- 登録から公開確認・差し替え・削除・トラブルシューティングまでの全体手順は、`JPBL_plus` リポジトリの `JPBL Viewer 2.0/PLAYER_PHOTO_OPERATIONS.md` を参照してください。
- 本ツールは加工・命名・ZIP 生成のみをブラウザ内で完結して行い、認証情報の入力・保存、GitHub への自動アップロード、公開画像の変更は行いません。
- 公開・配布に必要な権利を有する画像のみを取り扱ってください。画像アセットの利用条件と本ツールのソースコードの取り扱いの区別については、リポジトリルートの [../../ASSET_LICENSE.md](../../ASSET_LICENSE.md) を参照してください。
