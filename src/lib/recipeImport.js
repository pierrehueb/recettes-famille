import { supabase } from './supabase'
import { MAX_SCAN_IMAGES, SCAN_IMAGE_TYPES } from './scanPages.js'

const numericOrEmpty = value => {
  if (value === null || value === undefined || value === '') return ''
  const number = Number(value)
  return Number.isFinite(number) ? number : ''
}

const textOrEmpty = value => typeof value === 'string' ? value.trim() : ''

export function normalizeImportedRecipe(value) {
  if (!value || typeof value !== 'object') throw new Error('Réponse d’analyse invalide.')

  const ingredients = Array.isArray(value.ingredients)
    ? value.ingredients.map(item => ({
        quantity: item?.quantity == null ? '' : String(item.quantity).trim(),
        unit: textOrEmpty(item?.unit),
        name: textOrEmpty(item?.name),
        notes: textOrEmpty(item?.notes),
      })).filter(item => item.name)
    : []

  const steps = Array.isArray(value.steps)
    ? value.steps.map(item => ({
        instruction: textOrEmpty(item?.instruction),
        duration_minutes: numericOrEmpty(item?.duration_minutes),
        temperature_celsius: numericOrEmpty(item?.temperature_celsius),
      })).filter(item => item.instruction)
    : []

  return {
    title: textOrEmpty(value.title),
    description: textOrEmpty(value.description),
    original_author: textOrEmpty(value.original_author),
    origin_year: numericOrEmpty(value.origin_year),
    difficulty: ['facile', 'moyenne', 'difficile'].includes(value.difficulty) ? value.difficulty : '',
    servings: numericOrEmpty(value.servings),
    preparation_time_minutes: numericOrEmpty(value.preparation_time_minutes),
    cooking_time_minutes: numericOrEmpty(value.cooking_time_minutes),
    ingredients,
    steps,
    illustration: value.illustration?.found ? value.illustration : null,
  }
}

async function optimize(file, maxBytes) {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve,reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Image illisible.'))
      image.src = url
    })
    for (const [dimension,quality] of [[1800,.85],[1800,.72],[1600,.65],[1300,.60],[1000,.55],[800,.50]]) {
      const scale = Math.min(1,dimension/Math.max(img.naturalWidth,img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1,Math.round(img.naturalWidth*scale))
      canvas.height = Math.max(1,Math.round(img.naturalHeight*scale))
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'; ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(img,0,0,canvas.width,canvas.height)
      const blob = await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Impossible de préparer l’image.')),'image/jpeg',quality))
      if (blob.size <= maxBytes) return await new Promise((resolve,reject)=>{
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(new Error('Impossible de lire l’image.'))
        reader.readAsDataURL(blob)
      })
    }
    throw new Error('Une image reste trop volumineuse. Recadrez-la davantage.')
  } finally { URL.revokeObjectURL(url) }
}

export async function analyzeRecipeScan(input, familyId) {
  if (!supabase) throw new Error('Connexion indisponible.')
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()
  if (sessionError || !session?.access_token) throw new Error('Reconnectez-vous avant d’importer une recette.')
  if (!familyId) throw new Error('Sélectionnez une famille.')
  const files = Array.isArray(input) ? input : [input]
  if (!files.length || files.length > MAX_SCAN_IMAGES) throw new Error('Sélectionnez de 1 à 5 images.')
  if (files.some(file => !file || !SCAN_IMAGE_TYPES.includes(file.type) || !file.size || file.size > 20*1024*1024)) throw new Error('Utilisez des images JPG, PNG ou WebP de 20 Mo maximum.')
  // Keep the entire base64 JSON well under Vercel’s 4.5 MB request limit.
  const images = []
  for (const file of files) images.push(await optimize(file,Math.floor(2800000/files.length)))
  const body = JSON.stringify({images,familyId})
  if (new Blob([body]).size > 4000000) throw new Error('Images trop volumineuses. Recadrez-les davantage.')
  const response = await fetch('/api/analyze-recipe', {
    method:'POST',
    headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},
    body,
  })
  const payload = await response.json().catch(()=>null)
  if (!response.ok) throw new Error(payload?.error || 'Impossible d’analyser cette recette.')
  return normalizeImportedRecipe(payload?.recipe)
}
