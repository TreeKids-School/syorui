import type {ForceSheetRow} from '../types/forceSheet';

export type ForceMonthlyActivity = {activity:string; stepContent:string};
export type ForceMonthlyActivityDraft = ForceMonthlyActivity & {id:string};
export type ForceMonthlyScope = {officeId:string; childId:string; month:string};
export type ForceMonthlySettings = {revision:number; activities:ForceMonthlyActivity[]};

export const cleanForceTag = (value?:string|null) => (value||'').replace(/[【】\[\]［］「」]/g,'').trim();
const tagKey = (value:string) => cleanForceTag(value.normalize('NFKC')).replace(/\s+/g,' ');

export function validateForceMonthlyActivities(drafts:ForceMonthlyActivity[]):ForceMonthlyActivity[] {
  const tags = new Set<string>();
  return drafts.flatMap(({activity,stepContent},index)=>{
    const key = tagKey(activity);
    const content = stepContent.trim();
    if (!key && !content) return [];
    if (!key || !content) throw new Error(`${index+1}件目のタグ名と支援内容を入力してください。`);
    if (tags.has(key)) throw new Error(`「${cleanForceTag(activity)}」が重複しています。`);
    tags.add(key);
    return [{activity:cleanForceTag(activity),stepContent:content}];
  });
}

export function readForceMonthlySettings(value:unknown,scope:ForceMonthlyScope):ForceMonthlySettings {
  if (value===undefined) return {revision:0,activities:[]};
  const data = value as Partial<ForceMonthlyScope & ForceMonthlySettings>|null;
  if (!data || data.officeId!==scope.officeId || data.childId!==scope.childId || data.month!==scope.month ||
      typeof data.revision!=='number' || !Number.isSafeInteger(data.revision) || data.revision<1 || !Array.isArray(data.activities) ||
      data.activities.some(activity=>typeof activity?.activity!=='string'||typeof activity?.stepContent!=='string')) {
    throw new Error('月ごとの登録内容を確認できませんでした。');
  }
  return {revision:data.revision,activities:validateForceMonthlyActivities(data.activities)};
}

type ForceChatFields = Pick<ForceSheetRow,'time'|'activity'|'observation'>;

export function applyForceChatRows(rows:ForceSheetRow[],messages:ForceChatFields[],activities:ForceMonthlyActivity[],newRowId:()=>string) {
  const nextRows = [...rows];
  const byTag = new Map(activities.map(item=>[tagKey(item.activity),item.stepContent]));
  const appliedRows:number[] = [];
  let cursor = 0;
  for (const message of messages) {
    const key = tagKey(message.activity);
    const availableIndex = nextRows.findIndex((row,index)=>{
      if (index<cursor || row.observation.trim()) return false;
      if (!row.activity.trim()) return !row.stepContent.trim();
      return tagKey(row.activity)===key;
    });
    const index = availableIndex<0?nextRows.length:availableIndex;
    const current = nextRows[index];
    nextRows[index] = {
      ...current,
      ...message,
      id:current?.id||newRowId(),
      stepContent:current?.stepContent.trim()?current.stepContent:byTag.get(key)||'',
    };
    cursor = index+1;
    appliedRows.push(index);
  }
  return {rows:nextRows,appliedRows};
}
