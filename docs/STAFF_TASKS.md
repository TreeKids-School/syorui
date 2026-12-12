# 今後の予定の入力タスク（アプリ間共有）

## 読み取り先

Firebaseプロジェクト: `test-octopus-5b254`、Firestoreデータベース: `(default)`。

`staff/{staffId}/tasks/{taskId}`

`staffId` はFirebase AuthenticationのUIDとは限らない。事業所・月ごとの
`offices/{officeId}/monthly_staff_assignments/{YYYY-MM}` の `assignments[childId]` に保存された、担当スタッフの文書IDを使用する。

タスクIDは `document_future_plan_{officeId}_{childId}_{YYYY-MM-DD}`（ID部分はencodeURIComponent）。同じ担当・児童・日付を重複登録しない。他アプリのタスクには触れない。

| フィールド | 意味・例 |
| --- | --- |
| schemaVersion | `1` |
| sourceApp | `document_management`（書類アプリ） |
| type | `future_plan_required`（今後の予定の入力） |
| status | `pending` 未入力、`completed` 入力済み、`cancelled` 採用解除・担当変更等 |
| staffId | 担当スタッフの文書ID |
| officeId | 対象事業所ID |
| childId | childrenの文書ID。児童の照合には氏名でなくこちらを使用 |
| childName | 表示用の児童名 |
| date | 対象の療育日。例 `2026-12-02`。通知日・期限日ではない |
| planMonth | 対象月。例 `2026-12` |
| title | 表示用の文言 |
| href | 児童・月を指定した書類アプリのURL。対象事業所はofficeIdで確認する |
| updatedAt | 最後にタスク状態を更新したサーバー時刻 |

通信本文・療育結果・今後の予定の本文はこのタスクに保存しない。

## ほかのアプリでの取得例

```ts
const snapshot = await getDocs(query(
  collection(db, 'staff', staffId, 'tasks'),
  where('status', '==', 'pending'),
));
const tasks = snapshot.docs.map(doc => ({id: doc.id, ...doc.data()}))
  .filter(task => task.sourceApp === 'document_management'
    && task.type === 'future_plan_required'
    && task.officeId === officeId);
// 今日来ている児童に、過去分も含めた未入力日を知らせる。
const arrivingTasks = tasks.filter(task => todayAttendingChildIds.has(task.childId));
// 今日の療育分だけが必要な場合は、さらに task.date === todayJst を条件にする。
```

日付は日本時間のカレンダー日として扱う。`toISOString()`で日本時間の今日を求めると日付がずれる時間帯があるため使用しない。
複数日に未入力がある場合は児童IDでまとめ、`date`の昇順で一覧にできる。
他アプリはタスクを読み取り、書類の本文やこのアプリ由来のタスク状態を直接書き換えない。

### 個別療育の日の表示設定

過去月の仕上げタスクは、この日別タスクの表示設定では除外しない。

### 過去月の仕上げタスク

過去月も、その月の `offices/{officeId}/monthly_staff_assignments/{YYYY-MM}` と `monthly_implementation_completion/{YYYY-MM}` から担当・完了状態を判定する。未登録を含む未完了の計画は、その月の担当者のタスクに残す。現在月の担当者で割り当て直さず、未来月・担当未設定・アーカイブ児童は対象外。対象年月を表示し、その月の書類へ移動する。

他アプリ向けも既存の `staff/{staffId}/tasks/document_implementation_completion_{officeId}_{childId}_{YYYY-MM}` に保存する（`type: implementation_completion_required`、`planMonth` が対象月）。完了・担当変更時は既存のトランザクションで状態を更新する。本文や過去月の日報は取得しない。担当・完了の小さな月別文書だけを同期し、同じ状態の月は追加のタスク同期を省略する。

書類アプリのアカウントメニュー「タスク設定」には、個別療育の日をタスク・通知から除く設定がある（初期値オン）。`staff/{authUid}/app_preferences/document_management` の `taskSettings.excludeIndividualDays` が明示的に `false` の場合だけ除外を解除する。`authUid` と担当文書IDの `staffId` は同じとは限らない。

対象の曜日は `officeSummarySettings/{officeId}.individualDaysOfWeek`（日曜0〜土曜6）。同じ表示に揃える他アプリも、日付の曜日とこの設定で日別タスクを絞る。未入力という共通タスクの保存状態は変更せず、完了扱い・削除にしないため、設定をオフにすると再び表示できる。月の仕上げタスクは除外しない。

## 更新のタイミングと判定

正本は `communicationRecords/{officeId}~{childId}~{YYYY-MM-DD}` の `fields.futurePlan`。日誌・書類の保存成功と同じトランザクションで完了へ変更します。失敗・競合・入力中では完了にしません。

担当・採用・日付の変更時も旧タスクを取消にします。同日の複数行は内部索引の `recordDates` で区別します。表を開いた際は、画面の表示だけでなく保存済み行と正本を再確認します。

正本が未確定の日は空欄と区別し、旧コピーから完了を推測しません。初期内容は利用者の選択で確定します。全過去月を自動で移行しません。

サーバー常駐処理は追加していません。更新済みの両アプリの共通保存窓口を使うことが必要です。旧公開版の操作は正本・タスクへ自動反映されません。

同期には索引・担当に加えて、採用行と対象日の正本の読取が必要です。同じ状態の連続照合は1分間抑制し、ツリー通信本文をこの目的で全件取得しません。

詳細な契約・確認範囲は [SHARED_CLINICAL_GATEWAY.md](./SHARED_CLINICAL_GATEWAY.md) を参照してください。
