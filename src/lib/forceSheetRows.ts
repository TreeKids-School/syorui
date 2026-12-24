import type {ForceSheetRow} from '../types/forceSheet';

export const hasForceRowInput = (row:ForceSheetRow) =>
  [row.time,row.activity,row.stepContent,row.observation].some(value=>value.trim());

function blankForceRow():ForceSheetRow {
  return {id:`row-${crypto.randomUUID()}`,time:'',activity:'',stepContent:'',observation:''};
}

export function keepForceInputRow(rows:ForceSheetRow[]):ForceSheetRow[] {
  const last = rows.at(-1);
  return last&&!hasForceRowInput(last)?rows:[...rows,blankForceRow()];
}

export function compactForceRows(rows:ForceSheetRow[]):ForceSheetRow[] {
  const last = rows.at(-1);
  const filled = rows.filter(hasForceRowInput);
  return [...filled,last&&!hasForceRowInput(last)?last:blankForceRow()];
}
