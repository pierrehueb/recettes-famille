import test from 'node:test'
import assert from 'node:assert/strict'
import { registerAndUploadOriginal } from '../src/lib/scanOriginalUpload.js'

const recipeId = 'ac7f7a19-c441-4352-8ac7-918f4b84a1f6'
function fixture({ insertError, uploadError, cleanupError } = {}) {
  const rows = new Map(), events = []
  let serial = 0
  const client = {
    from(table) {
      assert.equal(table, 'media')
      return {
        // Match the existing application wrapper: async insert returns a
        // Promise with no .select() method.
        async insert(row) {
          events.push(['insert', row.id])
          if (insertError) return { error: insertError }
          rows.set(row.id, row)
          return { error: null, data: null }
        },
        delete() {
          return { async eq(column, id) {
            assert.equal(column, 'id')
            events.push(['delete-row', id])
            rows.delete(id)
            return { error: null }
          } }
        }
      }
    }
  }
  const request = async (action, id, details) => {
    assert.equal(id, recipeId)
    events.push([action, details])
    if (action === 'upload') {
      serial++
      return { path: 'r2:family/originals/recipe/' + serial, url: 'https://r2.invalid/' + serial }
    }
    if (cleanupError) throw cleanupError
    return { ok: true }
  }
  const upload = async (url, options) => {
    events.push(['PUT', url, options])
    return { ok: !uploadError }
  }
  return { rows, events, deps: { client, request, upload, createId: () => 'media-' + serial } }
}
const meta = (position) => ({ family_id: 'family', created_by: 'member', position, caption: 'Pièce originale importée lors du scan' })

test('registers and uploads three unchanged originals with an async insert wrapper', async () => {
  const { rows, events, deps } = fixture()
  const files = [1,2,3].map(i => new File([new Uint8Array([i,2,3])], 'page-'+i+'.jpg', { type:'image/jpeg' }))
  for (const [index,file] of files.entries()) {
    const path = await registerAndUploadOriginal(deps, recipeId, file, meta(index))
    assert.equal(path, 'r2:family/originals/recipe/' + (index+1))
  }
  assert.equal(rows.size, 3)
  assert.deepEqual([...rows.values()].map(row=>row.position), [0,1,2])
  assert.deepEqual([...rows.values()].map(row=>row.original_filename), files.map(f=>f.name))
  assert.ok([...rows.values()].every(row=>row.recipe_id===recipeId && row.media_type==='scan'))
  assert.deepEqual(events.map(event=>event[0]), ['upload','insert','PUT','upload','insert','PUT','upload','insert','PUT'])
  events.filter(event=>event[0]==='PUT').forEach((event,index)=>{
    assert.equal(event[2].body, files[index])
    assert.equal(event[2].headers['Content-Type'], 'image/jpeg')
  })
})

test('does not send bytes to R2 if the metadata insert fails', async () => {
  const { rows, events, deps } = fixture({ insertError: new Error('RLS denied') })
  await assert.rejects(registerAndUploadOriginal(deps,recipeId,new File(['x'],'a.jpg',{ type:'image/jpeg' }),meta(0)),/RLS denied/)
  assert.equal(rows.size,0)
  assert.deepEqual(events.map(event=>event[0]),['upload','insert'])
})

test('an unsuccessful PUT cleans up the R2 object and metadata row using the generated id', async () => {
  const { rows, events, deps } = fixture({ uploadError: true })
  await assert.rejects(registerAndUploadOriginal(deps,recipeId,new File(['x'],'a.jpg',{ type:'image/jpeg' }),meta(0)),/Envoi du document/)
  assert.equal(rows.size,0)
  assert.deepEqual(events.map(event=>event[0]),['upload','insert','PUT','delete','delete-row'])
  assert.equal(events.at(-1)[1],'media-1')
})
