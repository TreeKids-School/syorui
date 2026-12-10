# 26.12.10.1 公開記録

以下はこの版を公開した時点の記録。現在は [26.12.10.2](./DEPLOYMENT-26.12.10.2.md) に置き換わり、共通保存 v2 も公開済み。

2026-12-10、添削モードの一時停止のみを `test-syorui` の Firebase Hosting に公開。

現在の main には未公開の共通保存 v2 が含まれる。日誌との同時切替を避けるため、この公開では main の dist を使用していない。公開版に Git の基準ソースと一致しない追加変更もあるため、旧ソースの再ビルドも使用していない。

既存公開版の Hosting ファイルを全件ハッシュ照合し、JavaScript の添削 Provider の context 値を無効値へ変更した。版番号と HTML の参照先以外は元のバイト列を維持。元の JS も配信ファイル内に残している。

- 基準 Hosting version: `projects/433348736212/sites/test-syorui/versions/cde35ebb8274f31e`
- 基準 JS: `/assets/index-H95_O970.js`
- 公開 JS: `/assets/index-review-b6e068303bda.js`
- 公開 JS SHA256: `b6e068303bda47577b03ab3f57e32d03d15e09da33c43c292a03e73f6690f1aa`
- 再現用準備スクリプト: `tools/prepare-review-hotfix.mjs`
- ローカル入力マニフェスト・出力・Hosting 専用設定: `.release-review.local/`（Git 対象外）

確認結果:

- `node test_document_review_disabled.mjs` 成功。通常入力が有効で、既存添削データが保持される。
- TypeScript/Vite ビルド成功（検証のみ。生成した main の dist は未公開）。
- 実際の公開用 JS の Provider を隔離 VM で実行し、添削 UI が表示されず、添削操作から保存が発生しないことを確認。
- 変更した context と版番号を元に戻すと、基準 JS と完全一致することを検証。
- 公開後の HTML・JS ハッシュ・版番号の一致を確認。

Hosting のみを対象に公開。Firestore の設定、実データ、日誌の Hosting は今回の公開操作の対象外。共通保存 v2 は引き続き未公開。次回 main をそのまま公開する際は、日誌側との共通保存切替の条件を改めて確認すること。
