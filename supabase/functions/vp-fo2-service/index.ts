import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
const allowed = (Deno.env.get('FO2_ALLOWED_ORIGINS') ?? '').split(',').map(x=>x.trim()).filter(Boolean);
function env(k:string){const x=Deno.env.get(k);if(!x)throw new Error(`Missing server configuration: ${k}`);return x;}
function object(v:unknown):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Invalid object');return v as Record<string,unknown>;}
function signature(b:Uint8Array,mime:string){return mime==='application/pdf'?String.fromCharCode(...b.slice(0,5))==='%PDF-':mime==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:mime==='image/png'?[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x):false;}
Deno.serve(async req=>{
 const origin=req.headers.get('origin');const headers:Record<string,string>={'Content-Type':'application/json','Vary':'Origin','Cache-Control':'no-store'};
 if(origin&&allowed.includes(origin)){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Headers']='authorization, apikey, x-client-info, content-type';headers['Access-Control-Allow-Methods']='POST, OPTIONS';}
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(origin&&!allowed.includes(origin))return reply({error:'Origin not permitted'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply({error:'POST required'},405);
 try{
  const authorization=req.headers.get('Authorization')??'';if(!authorization.startsWith('Bearer '))return reply({error:'Authentication required'},401);
  const url=env('SUPABASE_URL'),anon=env('SUPABASE_ANON_KEY');
  const user=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:auth,error:authErr}=await user.auth.getUser(authorization.slice(7));if(authErr||!auth.user)return reply({error:'Authentication required'},401);
  const raw=await req.text();if(raw.length>24000)return reply({error:'Request too large'},413);const input=object(JSON.parse(raw));
  const admin=createClient(url,env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
  if(input['action']==='hash'){
   const source=input['source'],id=input['id'];if((source!=='daily'&&source!=='d2')||typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id))throw new Error('Invalid receipt identifier');
   const {data,error}=await user.rpc('vp_fo2_hash_ticket',{p_source:source,p_id:id});if(error)throw new Error(error.message);const t=object(data);
   const bucket=source==='daily'?'vp-daily-receipts':'vp-expense-receipts';const path=String(t['path']);const size=Number(t['size']);if(t['id']!==id||t['bucket']!==bucket||!Number.isInteger(size)||size<1||size>10485760||!path.startsWith(String(t['org_id'])+'/'))throw new Error('Invalid authorized receipt ticket');
   const download=await admin.storage.from(bucket).download(path);if(download.error||!download.data)throw new Error('Receipt object unavailable');
   if(download.data.size!==size)throw new Error('Uploaded file size mismatch');const bytes=new Uint8Array(await download.data.arrayBuffer());if(!signature(bytes,String(t['mime'])))throw new Error('File signature does not match reserved MIME type');
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(v=>v.toString(16).padStart(2,'0')).join('');
   const result=await admin.rpc('vp_fo2_finish_hash',{p_org:t['org_id'],p_source:source,p_id:id,p_path:path,p_digest:digest,p_size:size});if(result.error)throw new Error(result.error.message);return reply({ok:true,id,org_id:t['org_id']});
  }
  if(input['action']==='route'){
   // Operator must configure a private, approved HTTPS endpoint with a vehicle-specific routing profile.
   const args=object(input['args']);const vehicle=args['p_vehicle'];if(vehicle!=='BIKE_KM'&&vehicle!=='CAR_KM')throw new Error('Choose vehicle');
   const base=new URL(env(vehicle==='BIKE_KM'?'FO2_OSRM_BIKE_URL':'FO2_OSRM_CAR_URL'));if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw new Error('Approved HTTPS routing base URL required');
   const routeProfile=Deno.env.get(vehicle==='BIKE_KM'?'FO2_OSRM_BIKE_PROFILE':'FO2_OSRM_CAR_PROFILE')??'driving';if(!/^[a-zA-Z0-9_-]+$/.test(routeProfile))throw new Error('Invalid routing profile');
   const {data,error}=await user.rpc('vp_fo2_route_request',{p_day:args['p_day'],p_visits:args['p_visits'],p_vehicle:vehicle,p_start:args['p_start'],p_end:args['p_end']});if(error)throw new Error(error.message);const t=object(data);if(!Array.isArray(t['points']))throw new Error('Route ticket invalid');
   const pts=t['points'].map(x=>{const p=object(x);if(typeof p['lat']!=='number'||typeof p['lng']!=='number'||!Number.isFinite(p['lat'])||!Number.isFinite(p['lng'])||Math.abs(p['lat'])>90||Math.abs(p['lng'])>180)throw new Error('Invalid coordinates');return `${p['lng']},${p['lat']}`;});
   const path=base.href.replace(/\/$/,'')+`/route/v1/${routeProfile}/${pts.join(';')}?overview=false&steps=false&alternatives=false`;
   const token=Deno.env.get('FO2_OSRM_TOKEN');const response=await fetch(path,{headers:token?{Authorization:`Bearer ${token}`}:{},signal:AbortSignal.timeout(15000),redirect:'error'});if(!response.ok)throw new Error('Road routing provider unavailable');
   const payload=object(await response.json());if(payload['code']!=='Ok'||!Array.isArray(payload['routes'])||!payload['routes'].length)throw new Error('No road route found');const route=object(payload['routes'][0]);if(!Array.isArray(route['legs'])||route['legs'].length!==pts.length-1)throw new Error('Incomplete route');
   const legs=route['legs'].map(x=>{const l=object(x);const m=l['distance'],s=l['duration'];if(typeof m!=='number'||typeof s!=='number'||!Number.isFinite(m)||!Number.isFinite(s)||m<0||s<0||m>2000000||s>604800)throw new Error('Invalid route result');return {metres:Math.round(m),seconds:Math.round(s)};});
   const result=await admin.rpc('vp_fo2_route_finish',{p_org:t['org_id'],p_id:t['id'],p_legs:legs});if(result.error)throw new Error(result.error.message);return reply({ok:true,id:t['id'],org_id:t['org_id'],legs,provider:'OSRM',estimated:true});
  }
  return reply({error:'Unknown action'},400);
 }catch(e){return reply({error:e instanceof Error?e.message:'Request failed'},400);}
});
