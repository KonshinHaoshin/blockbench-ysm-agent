import {createBlockbenchAgent} from '../../packages/blockbench-mcp/index.js'
const a=createBlockbenchAgent({workspaceRoot:'models',project:'polar-frost',autoLook:false})
try{
for(const [n,p] of [['project_open',{pack_dir:'pack'}],['validate',{}],['render_views',{views:['front','iso_fr','back'],size:[1024,1024],attach_images:false,antialias:'ssaa'}],...process.argv[2]?[['checkpoint',{}],['export_ysm',{out_dir:'exports/final'}]]:[]]){
let r=await a.callTool('bb_'+n,p);console.log(n,JSON.stringify(r).slice(0,750));if(r.error)break
}
}finally{await a.dispose()}
process.exit(0)
