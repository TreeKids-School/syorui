import {useMemo} from 'react';
import * as XLSX from 'xlsx';

export function ExcelSheetPreview({sheet,name}:{sheet:XLSX.WorkSheet;name:string}) {
  const preview = useMemo(() => {
    const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
    return {
      rows:Math.min(120,range.e.r+1),
      columns:Math.min(60,range.e.c+1),
      merges:sheet['!merges'] || [],
    };
  }, [sheet]);
  return <div className="min-h-0 overflow-hidden rounded-xl border border-slate-200">
    <div className="max-h-[53dvh] overflow-auto overscroll-contain" tabIndex={0} aria-label={name+'のExcelプレビュー'}>
      <table className="table-fixed border-collapse text-left text-xs" style={{width:48+preview.columns*108}}>
        <colgroup><col style={{width:48}}/>{Array.from({length:preview.columns},(_,column)=><col key={column}/>)}</colgroup>
        <thead className="sticky top-0 bg-slate-100 text-center text-slate-600"><tr>
          <td className="border border-slate-200"/>{Array.from({length:preview.columns},(_,column)=>
            <th key={column} scope="col" className="border border-slate-200 px-2 py-1">{XLSX.utils.encode_col(column)}</th>)}
        </tr></thead>
        <tbody>{Array.from({length:preview.rows},(_,row)=><tr key={row}>
          <th scope="row" className="border border-slate-200 bg-slate-50 px-2 text-center font-normal text-slate-500">{row+1}</th>
          {Array.from({length:preview.columns},(_,column)=>{
            const merge = preview.merges.find(({s,e})=>s.r<=row && e.r>=row && s.c<=column && e.c>=column);
            if (merge && (merge.s.r!==row || merge.s.c!==column)) return null;
            const cell = sheet[XLSX.utils.encode_cell({r:row,c:column})];
            return <td key={column} colSpan={merge?Math.min(preview.columns-1,merge.e.c)-column+1:undefined}
              rowSpan={merge?Math.min(preview.rows-1,merge.e.r)-row+1:undefined}
              className="h-7 whitespace-pre-wrap break-words border border-slate-200 px-2 py-1 align-top">{cell?XLSX.utils.format_cell(cell):''}</td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
    <div className="border-t border-slate-200 bg-slate-50 px-2 text-xs">
      <span className="inline-block border-t-2 border-primary bg-white px-2 py-1 font-semibold text-green-800">{name}</span>
    </div>
  </div>;
}
