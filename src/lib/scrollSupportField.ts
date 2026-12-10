export type SupportWorkflowField='resultInfo'|'supportContent'|'futurePlan';
/** 採用された行だけを案内する。入力値や採用状態は変更しない。 */
export function scrollSupportField(container:HTMLElement|null,field:SupportWorkflowField,date?:string){
  if(!container)return false;
  const rows=[...container.querySelectorAll<HTMLElement>('[data-support-record]')].filter(row=>row.dataset.archived!=='true');
  const pending=field==='resultInfo'?'resultVerified':field==='supportContent'?'supportChosen':'futureFilled';
  const row=date?rows.find(row=>row.dataset.supportDate===date):rows.find(row=>row.dataset[pending]==='false')||rows[0];
  const target=row?.querySelector<HTMLElement>('[data-support-field="'+field+'"]');
  if(!target)return false;
  target.scrollIntoView({behavior:'smooth',block:'start',inline:'nearest'});
  if(field==='futurePlan')target.querySelector<HTMLTextAreaElement>('textarea:not([readonly])')?.focus({preventScroll:true});
  return true;
}
