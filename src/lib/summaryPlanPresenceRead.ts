import {doc,getDocFromServer} from './meteredFirestore';
import {db} from './firebase';
import {summaryPlanPresencePath} from './summaryReadSession';
import {createSummaryPlanPresenceReader} from './summaryPlanPresenceReader';
import {readSummarySavedPlans} from './summarySavedPlans';
import {measureRead} from './readDiagnostics';

export const readSummaryPlanPresence=createSummaryPlanPresenceReader({
  readIndex:(officeId,month)=>measureRead('実施状況・予定一覧1件',getDocFromServer(doc(db,...summaryPlanPresencePath(officeId,month)))),
  readFallback:(officeId,month)=>measureRead('実施状況・予定一覧の準備前確認',readSummarySavedPlans(officeId,month)),
});
