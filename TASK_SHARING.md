# 担当タスクの参照

他アプリは `staff/{staffId}/tasks/{taskId}` を参照する。staffId は職員文書のIDで、Firebase Auth UID と異なる場合がある。本文は保存しない。

## その日の「今後の予定」を入力するタスク

- `type: "future_plan_required"`
- ID: `document_future_plan_{officeId}_{childId}_{YYYY-MM-DD}`（ID部分はencodeURIComponent）
- `officeId`, `staffId`, `childId`, `childName`, `planMonth`, `date`（採用日、YYYY-MM-DD）
- `status: "pending"`：緑枠の採用日で、その日の今後の予定の入力が必要
- `status: "completed"`：正本の今後の予定が保存済み（◎）
- `status: "cancelled"`：採用解除・対象外・担当変更などでその職員のタスクではなくなった
- `href`：対象児童・対象月の書類

今日来ている児童への案内なら、その職員の `pending` の中から `officeId`・`childId`・`date` が本日の出席と一致するものを使う。未作成の正本を入力完了と見なさない。未初期化の旧コピーに文章があっても、それだけでは完了にしない。

採用日全体は `offices/{officeId}/document_task_index/{childId}_{YYYY-MM}` の `adoptedDates`、入力が必要な日は `pendingDates`。担当変更の取消と採用解除の取消は同じstatusのため、採用全体を調べる際はこの索引を参照する。

## 月の専門的支援実施計画を仕上げるタスク

- `type: "implementation_completion_required"`（日別入力と別種別）
- ID: `document_implementation_completion_{officeId}_{childId}_{YYYY-MM}`（ID部分はencodeURIComponent）
- `officeId`, `staffId`, `childId`, `childName`, `planMonth`
- `date`, `dueDate`：その月の書類締切（YYYY-MM-DD）
- `status: "pending" / "completed" / "cancelled"`
- 月次完了の保存元: `offices/{officeId}/monthly_implementation_completion/{YYYY-MM}` の `completed[childId]`
- 締切設定: `officeSummarySettings/{officeId}.implementationDeadlineDay`。`"month-end"`（未設定時も月末）または数値1〜31。その日がない月は月末。
- 差分管理用索引: `offices/{officeId}/implementation_task_index/{YYYY-MM}` の `entries[childId]`

書類を完了しても、日別の入力タスクをまとめて完了にはしない。日別入力は、対象日の正本への保存成功でだけ完了する。締切変更で採用日の日付は変わらない。

書類側の画面表示では「その日の入力」は当日以降、書類の仕上げはアカウントの表示開始設定に従って表示する。予定入力タスクからは `?taskDate=YYYY-MM-DD` を付けると、その日の入力欄へ移動できる。書類ルートの編集権確認を通る。

書類仕上げタスクの同期は担当・月次完了・締切の最新値をトランザクションで確認し、変更したタスク／索引項目のみ保存する。日報本文や月全体の療育記録は取得しない。日別タスクでは対象日の出席・採用状態と正本を確認するが、本文を保存し直さない。既存の他アプリのタスクは保持する。
