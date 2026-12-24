type Box={left:number;top:number;right:number;bottom:number};
export function readCounterPosition(boxes:Box[],viewport:{width:number;height:number},width=240,height=30){
  const actualWidth=Math.min(width,Math.max(0,viewport.width-24));
  for(let top=0;top+height<viewport.height-8;top+=height+12)for(const right of [96,12]){
    const left=Math.max(12,viewport.width-right-actualWidth),box={left,top,right:left+actualWidth,bottom:top+height};
    if(!boxes.some(other=>box.left<other.right+2&&box.right>other.left-2&&box.top<other.bottom+2&&box.bottom>other.top-2))return {left,top,width:actualWidth,hidden:false};
  }
  return {left:Math.max(12,viewport.width-actualWidth-12),top:0,width:actualWidth,hidden:true};
}
