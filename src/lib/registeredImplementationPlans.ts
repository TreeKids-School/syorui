import {excelExportOfficePriority} from './excelExportOfficeScope';

/** Presence of a saved monthly plan, not diary attendance or a virtual editor row. */
export function registeredImplementationChildren(records:readonly {id:string;data:Record<string,unknown>}[],children:readonly {id?:string;offices?:string[]}[],officeId:string,month:string){
  const result=new Set<string>();
  for(const child of children){
    if(!child.id)continue;
    for(const record of records){
      const data=record.data;
      if(data.month!==month)continue;
      if(data.childId?data.childId!==child.id:!([officeId+'_'+child.id+'_'+month,child.id+'_'+month].includes(record.id)))continue;
      if(excelExportOfficePriority(data,record.id,child,officeId,month)){result.add(child.id);break;}
    }
  }
  return result;
}
