import {createBlockbenchAgent} from '../../packages/blockbench-mcp/index.js'
import fs from 'node:fs'
const a=createBlockbenchAgent({workspaceRoot:new URL('../',import.meta.url).pathname.slice(1),project:'polar-frost-motion',autoLook:false})
async function tool(n,p){
 const r=await a.callTool('bb_'+n,p)
 const v=r.value
 if(r.isError||v?.ok===false)throw Error(JSON.stringify(v).slice(0,400))
 console.log(n,JSON.stringify(v).slice(0,310))
 return r
}
try{
 await tool('project_open',{pack_dir:'pack'})
 await tool('validate',{})
 for(const [animation,to,azimuth] of [['swing_hand',.5,25],['idle',3,0],['run',.6667,145],['swing:sword',.5,0],['swing_offhand',.5,-25],['walk',1,35]]){
  const r=await tool('anim_check',{animation,to,samples:8,cell:384,camera:{azimuth,elevation:5,padding:.73},background:'#35415a'})
  const im=r.content.find(c=>c.type==='image')
  if(im)fs.writeFileSync(a.workspace+'/'+animation.replace(':','-')+'.png',Buffer.from(im.data,'base64'))
 }
 if(process.argv[2]){
  for (const [animation,duration,azimuth,frames] of [['idle',3,0,72],['run',.6667,130,16],['swing_hand',.5,30,24],['swing_offhand',.5,-30,24],['swing:sword',.5,5,24]]){
   for(let i=0;i<frames;i+=8){
    let r=await a.callTool('bb_anim_check',{animation,from:i*duration/frames,to:(i+7)*duration/frames,samples:8,cell:640,camera:{azimuth,elevation:4,padding:.77},background:'#35415a'})
    const im=r.content.find(c=>c.type==='image')
    fs.writeFileSync(a.workspace+'/'+animation.replace(':','-')+'-'+i+'.png',Buffer.from(im.data,'base64'))
   }
  }
  await tool('checkpoint',{})
  await tool('export_ysm',{out_dir:'exports/motion'})
 }
}finally{await a.dispose()}
process.exit(0)
