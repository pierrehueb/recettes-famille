export const MAX_SCAN_IMAGES = 5
export const SCAN_IMAGE_TYPES = ['image/jpeg','image/png','image/webp']
export const fullCrop = () => ({x:0,y:0,width:1000,height:1000})
export function movePage(pages,index,offset) {
  const to=index+offset
  if (index<0 || index>=pages.length || to<0 || to>=pages.length) return pages
  const next=pages.slice()
  ;[next[index],next[to]]=[next[to],next[index]]
  return next
}
export function selectedOriginals(pages,pdf) {
  const selected=pages.filter(p=>p.selected)
  return pdf ? (selected.length?[pdf]:[]) : selected.map(p=>p.file)
}
export function validIllustration(box,count) {
  if (!box || !box.found) return false
  const index=box.image_index ?? 0
  return Number.isInteger(index)&&index>=0&&index<count&&[box.x,box.y,box.width,box.height].every(Number.isFinite)&&box.x>=0&&box.y>=0&&box.width>=40&&box.height>=40&&box.x+box.width<=1000&&box.y+box.height<=1000
}
export async function cropFile(file,crop) {
  const url=URL.createObjectURL(file)
  try {
    const img=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Une image est illisible.'));image.src=url})
    const sx=img.naturalWidth*crop.x/1000, sy=img.naturalHeight*crop.y/1000
    const sw=img.naturalWidth*crop.width/1000, sh=img.naturalHeight*crop.height/1000
    const scale=Math.min(1,1800/Math.max(sw,sh))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(sw*scale)); canvas.height=Math.max(1,Math.round(sh*scale))
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(img,sx,sy,sw,sh,0,0,canvas.width,canvas.height)
    const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Impossible de préparer l’image.')),'image/jpeg',.9))
    return new File([blob],'scan.jpg',{type:'image/jpeg'})
  } finally { URL.revokeObjectURL(url) }
}
