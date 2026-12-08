import type {ReviewNote} from '../lib/documentReview';
import type {FuturePlanResolution} from '../lib/futurePlanConflicts';
import { Timestamp } from '../lib/clinicalFirestore';

// ---- 各日の支援記録（daily_reports コレクション） ----
export interface DailyReport {
  localKey?: string;     // 画面内の行識別用。保存中の編集を維持するために使用し、DBには書き込まない。
  id?: string;           // Firestore document ID（ローカル管理用、ドキュメント本文には不要）
  childId: string;       // children コレクションのドキュメントID
  planMonth: string;     // 対象年月 "YYYY-MM"（グルーピング用）
  date: any;             // 記録日 (Firestore Timestamp型)
  staffId: string;       // 作成スタッフID
  type: 'tree_report';   // 書類種別
  content: {
    externalInfo: string;  // ツリー通信テキスト
    supportContent?: string[]; // 療育内容
    resultInfo: string;    // 療育を行った結果
    futurePlan: string;    // 今後の予定
    futurePlanResolution?:FuturePlanResolution;
    isVerified?: boolean;  // 確認済みフラグ
  };
  archived: boolean;       // アーカイブ状態
  createdAt: Timestamp | string;
  updatedAt: Timestamp | string;
}

// ---- 支援実施計画のメタ情報（supportPlans コレクション） ----
// ※ rows は daily_reports へ移行済み
export interface SupportPlanMeta {
  reviewNotes?:ReviewNote[];
  childId: string;
  month: string;         // 現在表示中の対象年月 "YYYY-MM"
  selectedProfPlanId?: string; // 選択された反映元の個別支援計画書ID
  goals: string;         // 支援目標
  author: string;        // 作成者
  createdAt: string;
  excludedDates?: string[]; // 削除（除外）された日付のリスト（例: ["4月1日", "4月5日"]）
}
