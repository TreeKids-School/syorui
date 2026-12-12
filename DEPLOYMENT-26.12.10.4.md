# 26.12.10.4 公開記録

2026-12-10、ユーザーの明示指示で書類アプリのHostingを公開。

- 今後の予定を各マス右下の保存からのみ送信。他欄の自動保存・画面離脱に含めない。
- 同欄の競合は保存待ちから文章だけを比較する。初回の同文・片側未記入は自動で引き継ぐ。
- 保持した下書きは変更履歴内へ移動し、右下の常設下書きボタンを削除。
- 未保存の予定がある場合は画面移動・ブラウザー離脱前に確認する。

既存79本＋新規3本のテスト、TypeScript/Viteビルド成功。架空データのブラウザー確認を実施。共通runtimeはSHA256 `0e1c1df350b6dbd843e29a957c8fdbc6d6bd97c1f95445982f735e1c1946c03a`のまま。

公開コマンド: `firebase.cmd deploy --only hosting --project test-octopus-5b254`

公開先: https://test-syorui.web.app

公開HTMLとJSがローカルの生成物と完全一致し、バージョン26.12.10.4を含むことを確認。
JS: `/assets/index-BuavEERj.js`
SHA256: `8e78d04ccdf27e040d28c7bd2f999753e65f0680a2cf77a5d368a76a9fef5b52`

Firestoreルール・インデックス、日誌側Hosting、実データの移行・修復は行っていない。今回Git pushは実施していない。
