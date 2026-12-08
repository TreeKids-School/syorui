/** 採用日の選択前でも、計算上の採用数を割り振りの重みにする。 */
export function staffDistributionWritingCounts(counts:Record<string,{requiredDays:number;nonIndividualCount:number}>,excludeIndividual:boolean){
  const days:Record<string,number>={},individualOnlyChildren:string[]=[];
  for(const [id,child] of Object.entries(counts)){
    const total=Math.max(0,child.requiredDays),group=Math.max(0,Math.min(total,child.nonIndividualCount));
    if(total>0&&group===0)individualOnlyChildren.push(id);
    days[id]=group===0?0:excludeIndividual?group:total;
  }
  return {days,individualOnlyChildren};
}

/** 担当児童の必要日数をすべて記入した場合の合計。個別療育分を除く。 */
export function summarizeStaffWritingDays(
  childRequiredCounts: Record<string, {nonIndividualCount: number}>,
  assignments: Record<string, string>,
): Record<string, {childCount: number; days: number}> {
  const result: Record<string, {childCount: number; days: number}> = {};
  for (const [childId, counts] of Object.entries(childRequiredCounts)) {
    if (counts.nonIndividualCount <= 0) continue;
    const staffId = assignments[childId] || '';
    const bucket = result[staffId] ||= {childCount: 0, days: 0};
    bucket.childCount++;
    bucket.days += counts.nonIndividualCount;
  }
  return result;
}
