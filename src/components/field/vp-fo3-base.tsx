import {useState} from 'react';
import {useApp} from '@/lib/app-context';
import {foObj,foPoint,foResponse,foRows,foStr,foToday,type FoRow} from '@/lib/vp-fo-model';
import {btn,field,primary,foRpc,errText} from '@/components/field/vp-fo-common';
export function Fo3Point({label,point}:{label:string;point:unknown}){const p=point&&typeof point==='object'&&!Array.isArray(point)?foObj(point):null;return <div className="min-w-0 rounded-md border bg-muted/20 p-2 text-xs"><p className="text-muted-foreground">{label}</p><p className="break-words font-semibold">{foStr(p?.['label'])||'Not configured'}</p>{p&&<p className="tabular-nums text-muted-foreground">{foStr(p['lat'])||'—'}, {foStr(p['lng'])||'—'}</p>}</div>;}
export function Fo3Status({status,reason}:{status:unknown;reason?:unknown}){const s=foStr(status)||'Not saved';return <div role="status" className={`rounded-md border p-2 text-xs ${s==='Returned'?'border-amber-500 bg-amber-500/10':s==='Approved'?'border-emerald-500 bg-emerald-500/10':'bg-muted/20'}`}><strong>{s==='Returned'?'Returned — correction required':s==='Submitted'?'Submitted — awaiting independent review':s==='Approved'?'Approved — locked':s==='Draft'?'Draft — editable':s}</strong>{foStr(reason)&&<p className="mt-1 break-words">Reviewer remarks: {foStr(reason)}</p>}{s==='Returned'&&<p className="mt-1">Correct the draft, save a new revision, then submit it again. Previous review history is retained.</p>}</div>;}
function baseSource(value:unknown){return value==='Office'?'Branch office':value==='Home'?'Employee home':'Previously registered location';}
export function VpFo3EmployeeBase({worker}:{worker:string}){
 const {tenant,can}=useApp();
 return ['Tenant Owner','Tenant Admin'].includes(tenant.role)&&can('tenant.admin')?<EmployeeTravelSettings key={`${tenant.id}:${worker}`} worker={worker} org={tenant.id}/>:null;
}
function EmployeeTravelSettings({worker,org}:{worker:string;org:string}){
 const [config,setConfig]=useState<FoRow|null>(null),[tab,setTab]=useState<'base'|'home'|'history'>('base');
 const [kind,setKind]=useState<'Office'|'Home'>('Office'),[branch,setBranch]=useState('');
 const [address,setAddress]=useState(''),[lat,setLat]=useState(''),[lng,setLng]=useState(''),[homeReason,setHomeReason]=useState('');
 const [day,setDay]=useState(foToday),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[failed,setFailed]=useState(false);
 const history=config?foRows(config['items']):[], branches=config?foRows(config['branches']):[];
 const home=config?.['home']?foObj(config['home']):null;
 const current=history.find(x=>foStr(x['effective_day'])<=foToday());
 const next=history.find(x=>foStr(x['effective_day'])<=day);
 const office=branches.find(x=>foStr(x['id'])===branch);
 const selected=kind==='Office'?office?.['point']:home?.['point'];
 const validPoint=(p:unknown)=>{if(!p)return false;const x=foObj(p);return !!foStr(x['label'])&&typeof x['lat']==='number'&&Number.isFinite(x['lat'])&&Math.abs(x['lat'])<=90&&typeof x['lng']==='number'&&Number.isFinite(x['lng'])&&Math.abs(x['lng'])<=180;};
 const homeValid=()=>{try{return !!lat.trim()&&!!lng.trim()&&validPoint(foPoint(address,lat,lng));}catch{return false;}};
 async function load(initialize:boolean){
  setConfig(null);
  const r=foResponse(await foRpc('vp_fo4_admin_config',{p_worker:worker}),org);
  const hs=foRows(r['items']),bs=foRows(r['branches']),h=r['home']?foObj(r['home']):null;
  const active=hs.find(x=>foStr(x['effective_day'])<=foToday());
  const hp=h?foObj(h['point']):null;
  setAddress(foStr(hp?.['label']));setLat(foStr(hp?.['lat']));setLng(foStr(hp?.['lng']));
  if(initialize){setKind(active?.['source_kind']==='Home'?'Home':'Office');setBranch(foStr(active?.['source_branch_id'])||foStr(bs.find(x=>x['point'])?.['id'])||foStr(bs[0]?.['id']));setDay(foToday());setReason('');setHomeReason('');}
  setConfig(r);
 }
 async function run(f:()=>Promise<void>){setBusy(true);setMsg('');setFailed(false);try{await f();}catch(e){setFailed(true);setMsg(errText(e));}finally{setBusy(false);}}
 async function saveHome(){
  if(!homeValid()||homeReason.trim().length<5)throw Error('Valid home coordinates and reason required');
  if(!window.confirm('Save a new private home-location version? This does not change the selected travel base.'))return;
  await foRpc('vp_fo4_admin_set_home',{p_worker:worker,p_point:foPoint(address,lat,lng),p_reason:homeReason.trim(),p_expected_home:home?foStr(home['id']):null});
  setHomeReason('');await load(false);setKind('Home');setTab('base');setMsg('Home saved. Select it as the travel base to make it effective.');
 }
 async function choose(){
  if(!config||!validPoint(selected)||!day||day<foToday()||reason.trim().length<5)throw Error('Choose a configured location, effective date and reason');
  if(!window.confirm(`Set ${baseSource(kind)} as the locked starting AND ending location from ${day}? Historical journeys remain unchanged.`))return;
  await foRpc('vp_fo4_admin_choose_base',{p_worker:worker,p_effective:day,p_kind:kind,p_branch:kind==='Office'?foStr(office?.['id']):null,p_branch_revision:kind==='Office'?Number(office?.['revision']):null,p_home:kind==='Home'?foStr(home?.['id']):null,p_reason:reason.trim()});
  const effective=day;setReason('');await load(false);setMsg(`Travel base saved for ${effective}. Existing journey history is unchanged.`);
 }
 return <details className="rounded-lg border bg-card" onToggle={e=>{if(e.currentTarget.open&&!config&&!busy&&!failed)void run(()=>load(true));}}>
  <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Employee travel settings · Office / Home</summary>
  <div className="space-y-3 border-t p-3">
   <div className="flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 flex-1 text-xs text-muted-foreground">For field-enabled employees. Save travel settings separately from user account changes.</p><button type="button" className={btn} disabled={busy} onClick={()=>void run(()=>load(true))}>{busy?'Working…':config?'Refresh':'Load settings'}</button></div>
   {msg&&<p role={failed?'alert':'status'} className={`break-words rounded-md border p-2 text-xs ${failed?'text-destructive':'text-foreground'}`}>{msg}</p>}
   {config&&<>
    <div className="rounded-md border bg-muted/20 p-2 text-xs"><p className="font-medium">Current travel base · {current?baseSource(current['source_kind']):'Not configured'}</p>{current?<><p className="break-words">{foStr(foObj(current['point'])['label'])} · Effective {foStr(current['effective_day'])}</p><p className="text-muted-foreground">Locked start and return location</p></>:<p className="text-muted-foreground">Choose office or home before the employee records travel.</p>}</div>
    <div className="flex flex-wrap gap-1 rounded-md bg-muted/40 p-1" aria-label="Travel settings sections">{(['base','home','history'] as const).map((id,i)=><button key={id} type="button" disabled={busy} aria-pressed={tab===id} onClick={()=>setTab(id)} className={`min-h-10 flex-1 rounded px-2 text-xs font-semibold ${tab===id?'bg-card shadow-sm':'text-muted-foreground'}`}>{['Travel base','Home location','History'][i]}</button>)}</div>
    {tab==='base'&&<fieldset disabled={busy} className="space-y-3">
     <legend className="sr-only">Select permanent travel base</legend>
     <div className="grid grid-cols-2 gap-2">{(['Office','Home'] as const).map(k=><button key={k} type="button" aria-pressed={kind===k} onClick={()=>setKind(k)} className={`min-h-12 rounded-md border px-2 py-2 text-sm font-semibold ${kind===k?'border-primary bg-primary/10 text-primary':'bg-card'}`}>{baseSource(k)}</button>)}</div>
     {kind==='Office'?<><label className="block text-xs font-medium">Assigned branch<select className={field} value={branch} onChange={e=>setBranch(e.target.value)}><option value="">Select branch</option>{branches.map(b=><option key={foStr(b['id'])} value={foStr(b['id'])}>{foStr(b['name'])}{b['point']?'':' — coordinates missing'}</option>)}</select></label>{!validPoint(selected)&&<p role="alert" className="text-xs text-amber-700">{branches.length?'Configure the selected branch coordinates in Branch Master.':'Assign an active branch to this employee first.'}</p>}<p className="text-xs text-muted-foreground">Coordinates are read from the latest Branch Master version and cannot be edited here.</p></>:<>{!home?<p className="text-xs text-amber-700">Register a private home location first.</p>:null}<button type="button" className={btn} onClick={()=>setTab('home')}>{home?'View / update home location':'Register home location'}</button></>}
     <div className="grid gap-2 sm:grid-cols-2"><Fo3Point label="Default start · locked" point={selected}/><Fo3Point label="Automatic return · locked" point={selected}/></div>
     <div className="grid gap-2 sm:grid-cols-2"><label className="text-xs">Effective date<input type="date" className={field} min={foToday()} value={day} onChange={e=>setDay(e.target.value)}/></label><label className="text-xs">Change reason<input className={field} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label></div>
     {next&&<p className="text-xs text-muted-foreground">Currently scheduled for this date: {baseSource(next['source_kind'])} · {foStr(foObj(next['point'])['label'])}.</p>}
     <button type="button" className={`${primary} w-full`} disabled={!validPoint(selected)||!day||day<foToday()||reason.trim().length<5} onClick={()=>void run(choose)}>Save selected travel base</button>
     <p className="text-xs text-muted-foreground">Location changes are versioned. Future changes to branch coordinates or home details require an explicit new base selection. Alternate start requests remain subject to review.</p>
    </fieldset>}
    {tab==='home'&&<fieldset disabled={busy} className="space-y-2"><legend className="text-xs font-semibold">Private residential location</legend><label className="block text-xs">Home address / location label (80 characters)<input className={field} maxLength={80} value={address} onChange={e=>setAddress(e.target.value)}/></label><div className="grid grid-cols-2 gap-2"><label className="text-xs">Latitude<input className={field} inputMode="decimal" value={lat} onChange={e=>setLat(e.target.value)}/></label><label className="text-xs">Longitude<input className={field} inputMode="decimal" value={lng} onChange={e=>setLng(e.target.value)}/></label></div><label className="block text-xs">Registration / change reason<input className={field} maxLength={1000} value={homeReason} onChange={e=>setHomeReason(e.target.value)}/></label><button type="button" className={`${primary} w-full`} disabled={!homeValid()||homeReason.trim().length<5} onClick={()=>void run(saveHome)}>Save private home location</button><p className="text-xs text-muted-foreground">Saving a home address does not automatically change travel calculations. Select Home in Travel base and save the effective version.</p></fieldset>}
    {tab==='history'&&<div className="max-h-[36vh] space-y-2 overflow-auto" tabIndex={0} role="region" aria-label="Travel base version history">{history.length===0?<p className="text-xs">No base history recorded.</p>:history.map(b=><div key={foStr(b['id'])} className="rounded border p-2 text-xs"><p className="font-medium">{baseSource(b['source_kind'])} · Effective {foStr(b['effective_day'])}</p><Fo3Point label={foStr(b['effective_day'])>foToday()?'Scheduled version':'Recorded version'} point={b['point']}/><p className="mt-1 break-words">{foStr(b['reason'])}</p><p className="text-muted-foreground">Version #{foStr(b['id'])}{b['source_kind']==='Office'?` · Branch geo v${foStr(b['source_branch_revision'])}`:b['source_kind']==='Home'?` · Home v${foStr(b['source_home_id'])}`:''}</p></div>)}</div>}
   </>}
  </div>
 </details>;
}
export function VpFo3AlternateReview({journeyId,revision,status,onDecided}:{journeyId:string;revision:number;status:string;onDecided:()=>Promise<void>}){const {tenant,can}=useApp();const [review,setReview]=useState<FoRow|null>(null),[loaded,setLoaded]=useState(false),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
 async function load(){const r=foResponse(await foRpc('vp_fo3_review',{p_id:journeyId}),tenant.id);setReview(r['base_review']?foObj(r['base_review']):null);setLoaded(true);}
 async function run(f:()=>Promise<void>){setBusy(true);setMsg('');try{await f();}catch(e){setMsg(errText(e));}finally{setBusy(false);}}
 async function decide(decision:string){if(!window.confirm(decision==='Approved'?'Approve this alternate start only? Journey approval is a separate decision.':'Reject the alternate start and return this journey for correction?'))return;await foRpc('vp_fo3_decide_alt',{p_id:journeyId,p_expected:revision,p_decision:decision,p_reason:reason});await load();await onDecided();setReason('');setMsg(decision==='Approved'?'Alternate start approved. Review the journey separately.':'Journey returned for correction.');}
 return <section className="space-y-2 rounded-md border p-2"><div className="flex items-center justify-between gap-2"><strong className="text-xs">Registered base & alternate-start review</strong><button type="button" className={btn} disabled={busy} onClick={()=>void run(load)}>Review locations</button></div>{loaded&&(review?<><div className="grid gap-2 sm:grid-cols-2"><Fo3Point label="Registered base / fixed return" point={review['base_point']}/><Fo3Point label="Recorded start" point={review['start_point']}/></div><p className="text-xs font-semibold">Alternate decision: {foStr(review['decision'])}</p>{foStr(review['alternate_reason'])&&<p className="text-xs break-words">Employee reason: {foStr(review['alternate_reason'])}</p>}{foStr(review['reviewer_note'])&&<p className="text-xs break-words">Reviewer reason: {foStr(review['reviewer_note'])}</p>}{status==='Submitted'&&review['decision']==='Pending'&&can('billing.Approve')&&<><label className="block text-xs">Review note<textarea className={field} rows={2} value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)} disabled={busy}/></label><div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={busy||reason.trim().length<5} onClick={()=>void run(()=>decide('Approved'))}>Approve alternate start</button><button type="button" className={btn} disabled={busy||reason.trim().length<5} onClick={()=>void run(()=>decide('Rejected'))}>Reject & return journey</button></div></>}</>:<p className="text-xs text-muted-foreground">Legacy journey; no fixed-base revision recorded. Return for correction if required by the active gate.</p>)}{msg&&<p role="status" className="text-xs break-words">{msg}</p>}</section>;
}

export function Fo3History({kind,id}:{kind:'journey'|'claim';id:string}){const {tenant}=useApp();const [items,setItems]=useState<FoRow[]|null>(null),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
 async function load(){setBusy(true);setMsg('');try{const r=foResponse(await foRpc('vp_fo3_history',{p_kind:kind,p_id:id}),tenant.id);setItems(foRows(r['items']));}catch(e){setMsg(errText(e));}finally{setBusy(false);}}
 return <details className="rounded border p-2 text-xs"><summary className="cursor-pointer font-medium">Review & revision history</summary><button type="button" className={`${btn} mt-2`} disabled={busy} onClick={()=>void load()}>{busy?'Loading…':'Load / refresh history'}</button>{msg&&<p role="alert">{msg}</p>}{items!==null&&<div className="mt-2 max-h-48 space-y-1 overflow-auto" tabIndex={0} role="region" aria-label="Review history">{items.map(e=><div key={foStr(e['event_id'])} className="rounded border p-2"><p className="font-medium">{foStr(e['action'])} · revision {foStr(e['revision'])}</p><p>{foStr(e['actor'])} · {foStr(e['at'])}</p>{foStr(e['reason'])&&<p className="break-words">{foStr(e['reason'])}</p>}</div>)}{items.length===0&&<p>No events recorded.</p>}</div>}</details>;}
