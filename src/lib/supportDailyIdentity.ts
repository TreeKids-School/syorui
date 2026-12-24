/** All new creation paths must use one ID for an office/child/calendar day. */
export function supportDailyIdentity(officeId:string,childId:string,date:string){
  if(!officeId||!childId||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw new Error('療育記録の対象日を確認できません。');
  return 'implementation~'+[officeId,childId,date].map(encodeURIComponent).join('~');
}
