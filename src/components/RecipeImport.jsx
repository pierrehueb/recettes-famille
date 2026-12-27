import { useEffect, useRef, useState } from 'react'
import { analyzeRecipeScan } from '../lib/recipeImport'
import { MAX_SCAN_IMAGES, SCAN_IMAGE_TYPES, fullCrop, movePage, selectedOriginals, cropFile, validIllustration } from '../lib/scanPages.js'

function usePreview(file) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file) { setUrl(''); return }
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url
}

function CropEditor({ file, crop, onChange, disabled, label }) {
  const preview = usePreview(file)
  const drag = useRef(null)
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
  const start = (corner, event) => {
    if (disabled) return
    event.preventDefault()
    const rect = event.currentTarget.closest('.recipe-crop-stage').getBoundingClientRect()
    drag.current = { corner, rect, x: event.clientX, y: event.clientY, crop }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move = event => {
    if (!drag.current || disabled) return
    const { corner, rect, x, y, crop: initial } = drag.current
    const dx = (event.clientX - x) / rect.width * 1000
    const dy = (event.clientY - y) / rect.height * 1000
    let l = initial.x, t = initial.y, r = l + initial.width, b = t + initial.height
    if (corner.includes('l')) l = clamp(l + dx, 0, r - 40)
    if (corner.includes('r')) r = clamp(r + dx, l + 40, 1000)
    if (corner.includes('t')) t = clamp(t + dy, 0, b - 40)
    if (corner.includes('b')) b = clamp(b + dy, t + 40, 1000)
    onChange({ x: Math.round(l), y: Math.round(t), width: Math.round(r) - Math.round(l), height: Math.round(b) - Math.round(t) })
  }
  return <>
    {preview && <div className="recipe-crop-stage">
      <img src={preview} alt={label} />
      <div className="recipe-crop-frame" style={{ left: crop.x / 10 + '%', top: crop.y / 10 + '%', width: crop.width / 10 + '%', height: crop.height / 10 + '%' }}>
        {['v', 'h'].flatMap(axis => ['one', 'two'].map(n => <span key={axis+n} className={'crop-grid-'+axis+' crop-grid-'+n}/>))}
        {['tl', 'tr', 'bl', 'br'].map((corner, i) => <button key={corner} type="button" className={'crop-handle crop-handle-'+corner} aria-label={'Coin '+['supérieur gauche','supérieur droit','inférieur gauche','inférieur droit'][i]} disabled={disabled} onPointerDown={e => start(corner,e)} onPointerMove={move} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} onLostPointerCapture={() => { drag.current = null }}/>)}
      </div>
    </div>}
    <div className="recipe-crop-controls">
      { [['x','Position horizontale'],['y','Position verticale'],['width','Largeur'],['height','Hauteur']].map(([key,title]) => <label key={key}>{title}
        <input type="range" disabled={disabled} min={key === 'width' || key === 'height' ? 40 : 0} max={key === 'x' ? 1000-crop.width : key === 'y' ? 1000-crop.height : key === 'width' ? 1000-crop.x : 1000-crop.y} value={crop[key]} onChange={e => onChange({...crop,[key]:Number(e.target.value)})}/>
      </label>)}
    </div>
    <button type="button" className="secondary-button small-button" disabled={disabled} onClick={() => onChange(fullCrop())}>Réinitialiser le cadrage</button>
  </>
}

function IllustrationPreview({ file, crop }) {
  const [result,setResult] = useState(null)
  useEffect(()=>{
    let cancelled=false
    const timer=setTimeout(()=>cropFile(file,crop).then(next=>{if(!cancelled)setResult(next)}).catch(()=>{if(!cancelled)setResult(null)}),120)
    return ()=>{cancelled=true;clearTimeout(timer)}
  },[file,crop])
  const url=usePreview(result)
  return url ? <><p className="field-hint">Aperçu final</p><img className="recipe-crop-result" src={url} alt="Photo recadrée proposée"/></> : null
}

function PageThumbnail({ file }) {
  const url = usePreview(file)
  return url ? <img src={url} alt="" className="scan-thumbnail"/> : null
}

export default function RecipeImport({ onImported, onPhotoChange, onSourceChange, onBusyChange, familyId, disabled = false }) {
  const [pages, setPages] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [pdfFile, setPdfFile] = useState(null)
  const [preparing, setPreparing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [illustration, setIllustration] = useState(null)
  const [analyzed, setAnalyzed] = useState(false)
  const [hasAnalysis, setHasAnalysis] = useState(false)
  const camera = useRef(null), gallery = useRef(null), pdfInput = useRef(null)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const busy = preparing || loading || disabled
  const active = pages.find(p => p.id === activeId)
  const count = pages.filter(p => p.selected).length

  const clearResult = () => { setIllustration(null); setAnalyzed(false); onPhotoChange?.(null) }
  const updatePages = (next, nextPdf = pdfFile) => {
    setPages(next)
    clearResult()
    onSourceChange?.(selectedOriginals(next, nextPdf))
  }
  const addImages = files => {
    if (!files.length || busy) return
    if (pdfFile) { setError('Retirez le PDF avant d’ajouter des photos.'); return }
    if (files.some(f => !SCAN_IMAGE_TYPES.includes(f.type) || !f.size || f.size > 20*1024*1024)) { setError('Utilisez des images JPG, PNG ou WebP de 20 Mo maximum.'); return }
    if (pages.length+files.length > MAX_SCAN_IMAGES) { setError('5 photos maximum. Retirez une photo avant d’en ajouter.'); return }
    setError('')
    const added = files.map(file => ({ id: crypto.randomUUID(), file, selected:true, crop:fullCrop(), label:file.name || 'Photo' }))
    updatePages([...pages,...added], null)
    setActiveId(added[0].id)
  }
  const loadPdf = async file => {
    if (!file || busy) return
    if (pages.length) { setError('Retirez les documents actuels avant d’importer un PDF.'); return }
    if (file.type !== 'application/pdf' || !file.size || file.size > 50*1024*1024) { setError('Choisissez un PDF de 50 Mo maximum.'); return }
    setPreparing(true); onBusyChange?.(true); setError('')
    let pdf
    try {
      const pdfjs = await import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/+esm')
      pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs'
      pdf = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise
      if (pdf.numPages > 30) throw new Error('Ce PDF contient trop de pages (30 maximum).')
      const rendered = []
      for (let number=1; number<=pdf.numPages; number++) {
        const page = await pdf.getPage(number)
        const viewport = page.getViewport({scale:1.6})
        const canvas = document.createElement('canvas'); canvas.width=viewport.width; canvas.height=viewport.height
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise
        const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.9))
        if (!blob) throw new Error('Page PDF illisible.')
        rendered.push({id:crypto.randomUUID(),file:new File([blob], 'page-'+number+'.jpg',{type:'image/jpeg'}),selected:number===1,crop:fullCrop(),label:'Page '+number})
      }
      if (!mounted.current) return
      setPdfFile(file); updatePages(rendered,file); setActiveId(rendered[0].id)
    } catch(e) { if (mounted.current) setError(e.message || 'Impossible de lire ce PDF.') }
    finally { await pdf?.destroy().catch(()=>{}); if (mounted.current) { setPreparing(false); onBusyChange?.(false) } }
  }
  const remove = id => {
    const next = pages.filter(p => p.id!==id)
    const nextPdf = next.length ? pdfFile : null
    if (!next.length) setPdfFile(null)
    updatePages(next,nextPdf); setError('')
    if (activeId===id) setActiveId(next[0]?.id || null)
  }
  const toggle = id => {
    const page = pages.find(p=>p.id===id)
    if (!page.selected && count>=MAX_SCAN_IMAGES) { setError('Sélectionnez au maximum 5 pages.'); return }
    setError(''); updatePages(pages.map(p=>p.id===id?{...p,selected:!p.selected}:p))
  }
  const analyze = async () => {
    if (busy || !count) return
    setLoading(true); onBusyChange?.(true); setError(''); clearResult()
    try {
      const selected = pages.filter(p=>p.selected)
      const files = []
      for (const page of selected) files.push(await cropFile(page.file,page.crop))
      const recipe = await analyzeRecipeScan(files,familyId)
      if (!mounted.current) return
      onImported(recipe); setAnalyzed(true); setHasAnalysis(true)
      const box = recipe.illustration
      if (validIllustration(box,files.length)) {
        const {x,y,width,height} = box
        const value={file:files[box.image_index ?? 0],crop:{x,y,width,height}}
        setIllustration(value); onPhotoChange?.(value)
      }
    } catch(e) { if (mounted.current) setError(e.message || 'Impossible d’analyser cette recette.') }
    finally { if (mounted.current) { setLoading(false); onBusyChange?.(false) } }
  }
  const fileChange = (event, callback) => { const files=Array.from(event.target.files || []); event.target.value=''; callback(files) }
  return <section className="recipe-import">
    <div><p className="section-kicker">Import intelligent</p><h3>Scanner une recette imprimée</h3><p>Ajoutez jusqu’à 5 photos d’une même recette, dans l’ordre des pages. Les originaux seront conservés sans recadrage.</p></div>
    <div className="recipe-import-source-actions">
      <button type="button" className="secondary-button" disabled={busy || !!pdfFile || pages.length>=MAX_SCAN_IMAGES} onClick={()=>camera.current?.click()}>📷 Prendre une photo</button>
      <button type="button" className="secondary-button" disabled={busy || !!pdfFile || pages.length>=MAX_SCAN_IMAGES} onClick={()=>gallery.current?.click()}>📁 Ajouter des photos</button>
      <button type="button" className="secondary-button" disabled={busy || !!pages.length} onClick={()=>pdfInput.current?.click()}>Importer un PDF</button>
      <input ref={camera} className="recipe-import-hidden-input" type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>fileChange(e,addImages)}/>
      <input ref={gallery} className="recipe-import-hidden-input" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={e=>fileChange(e,addImages)}/>
      <input ref={pdfInput} className="recipe-import-hidden-input" type="file" accept="application/pdf,.pdf" disabled={busy} onChange={e=>fileChange(e,files=>loadPdf(files[0]))}/>
    </div>
    {preparing && <p role="status">Préparation des pages du PDF…</p>}
    {!!pages.length && <>
      <div className="scan-page-heading"><strong>{count} / {MAX_SCAN_IMAGES} {pdfFile?'pages sélectionnées':'photos'}</strong><button type="button" className="secondary-button small-button" disabled={busy} onClick={()=>{setPdfFile(null);updatePages([],null);setActiveId(null);setError('')}}>Tout retirer</button></div>
      <div className="scan-page-list">{pages.map((page,index)=><div key={page.id} className={'scan-page-card'+(activeId===page.id?' active':'')}>
        <button type="button" className="scan-page-select" disabled={busy} aria-pressed={activeId===page.id} onClick={()=>setActiveId(page.id)}><PageThumbnail file={page.file}/><span>{pdfFile?page.label:'Photo '+(index+1)}</span></button>
        {pdfFile && <label className="scan-include"><input type="checkbox" checked={page.selected} disabled={busy} onChange={()=>toggle(page.id)}/> Inclure</label>}
        <div className="scan-page-tools">
          <button type="button" disabled={busy||index===0} aria-label={'Avancer '+page.label} onClick={()=>updatePages(movePage(pages,index,-1))}>←</button>
          <button type="button" disabled={busy||index===pages.length-1} aria-label={'Reculer '+page.label} onClick={()=>updatePages(movePage(pages,index,1))}>→</button>
          <button type="button" disabled={busy} aria-label={'Retirer '+page.label} onClick={()=>remove(page.id)}>×</button>
        </div>
      </div>)}</div>
    </>}
    {active && <><p className="field-hint">Recadrez {pdfFile?active.label:'la photo '+(pages.indexOf(active)+1)}. Le cadrage ne modifie que l’analyse.</p><CropEditor key={active.id} file={active.file} crop={active.crop} disabled={busy} label="Page à analyser" onChange={crop=>updatePages(pages.map(p=>p.id===active.id?{...p,crop}:p))}/></>}
    {error && <div role="alert" className="form-error">{error}</div>}
    <button className="secondary-button" type="button" disabled={busy||!count} onClick={analyze}>{loading?'Analyse en cours…':'Analyser '+count+' '+(count===1?'image':'images')+' et préremplir'}</button>
    {hasAnalysis && !analyzed && !!pages.length && !loading && <p className="field-hint">Les documents ou le cadrage ont changé. Relancez l’analyse pour actualiser les champs préremplis.</p>}
    {analyzed && <p role="status" className="field-hint">Analyse terminée. Vérifiez les informations préremplies avant d’enregistrer.</p>}
    {illustration && <div className="recipe-illustration-editor"><h4>Photo d’illustration proposée</h4><CropEditor file={illustration.file} crop={illustration.crop} label="Image contenant le plat" disabled={busy} onChange={crop=>{const next={...illustration,crop};setIllustration(next);onPhotoChange?.(next)}}/><IllustrationPreview file={illustration.file} crop={illustration.crop}/><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setIllustration(null);onPhotoChange?.(null)}}>Ne pas conserver cette photo</button></div>}
  </section>
}
