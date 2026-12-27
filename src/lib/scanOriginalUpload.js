// The app wraps media.insert() in an async function to clean up failed Storage
// uploads. It returns a Promise, not a chainable PostgREST builder.
// Generate the media ID locally so the original can be registered and cleaned
// up without calling .select() on that Promise.
export async function registerAndUploadOriginal({ client, request, upload = globalThis.fetch, createId = () => crypto.randomUUID() }, recipeId, file, metadata) {
  const mimeType = file.type || (file.name?.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '')
  const signed = await request('upload', recipeId, { mimeType, size: file.size })
  const id = createId()
  const { error } = await client.from('media').insert({
    ...metadata, id, recipe_id: recipeId, storage_path: signed.path, media_type: 'scan',
    mime_type: mimeType, original_filename: file.name || 'recette-originale'
  })
  if (error) throw error
  try {
    const result = await upload(signed.url, { method: 'PUT', headers: { 'Content-Type': mimeType }, body: file })
    if (!result.ok) throw new Error('Envoi du document vers R2 impossible.')
    return signed.path
  } catch (error) {
    // Preserve the registered path if R2 cleanup fails, so the object can
    // still be managed via the existing authorized delete endpoint.
    try {
      await request('delete', recipeId, { path: signed.path })
      const { error: cleanupError } = await client.from('media').delete().eq('id', id)
      if (cleanupError) throw cleanupError
    } catch (cleanupError) {
      console.warn('Impossible de nettoyer la pièce originale après un échec d’envoi.', cleanupError)
    }
    throw error
  }
}
