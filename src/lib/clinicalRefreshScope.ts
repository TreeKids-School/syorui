type Scope={officeId?:string;childId?:string;date?:string};
/** A chooser for an old request must not reload another child's unsaved form. */
export function clinicalRefreshMatches(scope:Scope|undefined,officeId:string,month:string,childId?:string){
  return !!scope&&scope.officeId===officeId&&typeof scope.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(scope.date)&&scope.date.slice(0,7)===month&&(!childId||scope.childId===childId);
}
