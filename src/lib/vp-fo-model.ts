export type FoRow=Record<string,unknown>;
export function foObj(v:unknown):FoRow{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('Unexpected server response');return v as FoRow;}
export function foRows(v:unknown):FoRow[]{if(!Array.isArray(v))throw new Error('Expected records');return v.map(foObj);}
export const foStr=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v):'';
export function kmMetres(v:string):number|null{if(!/^\d+(\.\d{1,3})?$/.test(v.trim()))return null;const n=Number(v);return Number.isFinite(n)&&n<=2000?Math.round(n*1000):null;}
export function legTotal(values:string[]):number|null{if(!values.length)return null;let m=0;for(const v of values){const n=kmMetres(v);if(n===null)return null;m+=n;}return m>0&&m<=2000000?m/1000:null;}
export function straightKm(a:FoRow,b:FoRow):number|null{const vals=[a['lat'],a['lng'],b['lat'],b['lng']].map(v=>v===null||v===undefined||v===''?NaN:Number(v));const [x,y,z,w]=vals as [number,number,number,number];if(vals.some(v=>!Number.isFinite(v))||Math.abs(x)>90||Math.abs(z)>90||Math.abs(y)>180||Math.abs(w)>180)return null;const r=Math.PI/180;const h=Math.sin((z-x)*r/2)**2+Math.cos(x*r)*Math.cos(z*r)*Math.sin((w-y)*r/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));}
export const foToday=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value??'').join('-');};
export const foClosed=()=>{const [y,m]=foToday().split('-').map(Number);return new Date(Date.UTC(y??2026,(m??1)-2,1)).toISOString().slice(0,7);};
export const foMoney=(v:unknown)=>v===null||v===undefined||v===''?'—':Number(v).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2});
export function orderedStops(rows:FoRow[],ids:string[]):FoRow[]{return rows.filter(r=>ids.includes(foStr(r['visit_id'])));}
export function foPoint(label:string,lat:string,lng:string):FoRow{if(!label.trim()||label.length>80||!!lat.trim()!==!!lng.trim())throw new Error('Enter a location label and both coordinates or neither');const a=lat.trim()?Number(lat):null,b=lng.trim()?Number(lng):null;if(a!==null&&(!Number.isFinite(a)||Math.abs(a)>90)||b!==null&&(!Number.isFinite(b)||Math.abs(b)>180))throw new Error('Invalid endpoint coordinates');return {label:label.trim(),lat:a,lng:b};}
export function foResponse(v:unknown,org:string):FoRow{const r=foObj(v);if(foStr(r['org_id'])!==String(org))throw new Error('Tenant mismatch');return r;}
