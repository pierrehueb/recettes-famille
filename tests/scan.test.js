import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/analyze-recipe.js'
import { fullCrop, movePage, selectedOriginals, validIllustration } from '../src/lib/scanPages.js'

test('reordering preserves original File identity and each independent crop',()=>{
  const a={file:{name:'a.jpg'},selected:true,crop:fullCrop()}
  const b={file:{name:'b.jpg'},selected:true,crop:{x:10,y:20,width:800,height:900}}
  const moved=movePage([a,b],1,-1)
  assert.deepEqual(moved,[b,a]); assert.equal(moved[0].crop,b.crop)
  assert.deepEqual(selectedOriginals(moved,null),[b.file,a.file])
  assert.deepEqual(selectedOriginals([b],null),[b.file])
  assert.deepEqual(selectedOriginals([{...b,selected:false}],null),[])
  const pdf={name:'source.pdf'}
  assert.deepEqual(selectedOriginals(moved,pdf),[pdf])
})
test('illustration uses index of its source image and validates coordinates',()=>{
  const box={found:true,image_index:1,x:10,y:20,width:500,height:400}
  assert.equal(validIllustration(box,2),true)
  assert.equal(validIllustration(box,1),false)
  assert.equal(validIllustration({...box,width:1000},2),false)
  assert.equal(validIllustration({...box,image_index:undefined},1),true)
  assert.equal(validIllustration({...box,found:false},2),false)
})
test('analysis API: single request, ordered images, legacy format, limits and authorization',async t=>{
  const originalFetch=globalThis.fetch
  const oldEnv={...process.env}
  t.after(()=>{globalThis.fetch=originalFetch; for(const key of ['OPENAI_API_KEY','VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY']) { if(oldEnv[key]===undefined) delete process.env[key]; else process.env[key]=oldEnv[key] }})
  Object.assign(process.env,{OPENAI_API_KEY:'fake',VITE_SUPABASE_URL:'https://test.invalid',VITE_SUPABASE_ANON_KEY:'fake'})
  let calls=[],member=true,auth=true
  globalThis.fetch=async (url,options)=>{
    if(String(url).includes('/auth/v1/user')) return {ok:auth,json:async()=>({id:'test-user'})}
    if(String(url).includes('/family_members')) return {ok:true,json:async()=>member?[{role:'editor'}]:[]}
    calls.push(JSON.parse(options.body))
    return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({title:'recette',illustration:{found:true,image_index:1,x:0,y:0,width:500,height:500}})}]}]})}
  }
  const a='data:image/jpeg;base64,AAAA', b='data:image/png;base64,BBBB'
  async function send(body,token='fake') {
    const response={status(code){this.code=code;return this},json(value){this.value=value;return this}}
    await handler({method:'POST',headers:{authorization:token?'Bearer '+token:''},body:{familyId:'00000000-0000-0000-0000-000000000001',...body}},response)
    return response
  }
  const two=await send({images:[a,b]})
  assert.equal(two.code,200);assert.equal(calls.length,1)
  assert.deepEqual(calls[0].input[0].content.filter(x=>x.type==='input_image').map(x=>x.image_url),[a,b])
  assert.equal(two.value.recipe.illustration.image_index,1)
  assert.equal((await send({image:a})).code,200)
  assert.equal((await send({images:[a,a,a,a,a]})).code,200)
  assert.equal((await send({images:[a,a,a,a,a,a]})).code,400)
  assert.equal((await send({images:[]})).code,400)
  assert.equal((await send({images:['invalid']})).code,400)
  assert.equal((await send({images:[a,'data:image/jpeg;base64,'+'A'.repeat(4000000)]})).code,413)
  member=false;assert.equal((await send({images:[a]})).code,403)
  auth=false;assert.equal((await send({images:[a]})).code,401)
  assert.equal((await send({images:[a]},null)).code,401)
  assert.equal(calls.length,3)
})
