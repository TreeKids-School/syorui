/** 折返し幅・枠線・余白を含め、文章全体が収まる高さにする。本文は変更しない。 */
export function resizeTextAreaToContent(input:HTMLTextAreaElement){
  if(input.getBoundingClientRect().width<=0)return;
  const style=getComputedStyle(input),number=(value:string)=>parseFloat(value)||0;
  input.style.height='auto';
  input.style.maxHeight='none';
  input.style.overflowY='hidden';
  const adjustment=style.boxSizing==='border-box'?number(style.borderTopWidth)+number(style.borderBottomWidth):-number(style.paddingTop)-number(style.paddingBottom);
  input.style.height=Math.ceil(input.scrollHeight+adjustment)+'px';
}

/** 高さだけの変更は再計算せず、列幅・画面幅・フォントの変化を監視する。 */
export function observeTextAreaSize(input:HTMLTextAreaElement){
  let disposed=false,frame=0,width=input.getBoundingClientRect().width;
  const schedule=()=>{if(disposed)return;cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!disposed)resizeTextAreaToContent(input);});};
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>{
    const next=input.getBoundingClientRect().width;
    if(next!==width){width=next;schedule();}
  });
  observer?.observe(input);
  window.addEventListener('resize',schedule);
  document.fonts?.addEventListener('loadingdone',schedule);
  void document.fonts?.ready.then(schedule);
  resizeTextAreaToContent(input);
  return()=>{disposed=true;cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',schedule);document.fonts?.removeEventListener('loadingdone',schedule);};
}
