import {ready,deliver} from './delivery'
import {rating,longDate,deadline,locked,busOrder} from './model'
import {policy,settle,limitAt,boarding,terminal} from './model'
import {env} from 'cloudflare:workers'
import {getChatGPTUser} from './chatgpt-auth'
import {prioritize,occupied,expired,check,upgrade,summary,seats,publicTrip,openTrip,reserve,move,phone,label,methods,price} from './model'
export const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private,no-store','Vary':'Cookie'}})
export async function owner(){const u=await getChatGPTUser();return !!u?.userId&&u.email.toLowerCase()==='tdiop049@gmail.com'}
const db=()=>env.DB
const sql=(s,...args)=>db().prepare(s).bind(...args)
const requireOk=(ok,msg='Opération impossible. Actualisez la page.')=>{if(!ok)throw Error(msg)}
async function state(retry=true){
const version=(await sql('SELECT coalesce(max(id),0) v FROM log').first()).v
const trips=(await sql('SELECT body FROM trips ORDER BY rowid DESC').all()).results.map(r=>upgrade(JSON.parse(r.body)))
const cfg=JSON.parse((await sql("SELECT body FROM records WHERE id='settings'").first())?.body||'{}')
const changes=[], notices=[], previous=[]
for(const t of trips){
 if(t.removedAt)continue
 t.deposit=1500
 if(!t.people.some(p=>p.suspended||p.paid&&!p.cancel&&p.paid<p.price))continue
 const before=JSON.stringify(t),removed=settle(t)
 if(!removed.length)continue
 previous.push(JSON.parse(before))
 t.rev++;changes.push(sql('UPDATE trips SET rev=?,body=? WHERE id=?',t.rev,JSON.stringify(t),t.id))
 for(const p of removed)notices.push(insert(note(p.suspended?'Paiement du solde suspendu':'Paiement du solde réouvert',longDate(t.start)+' · '+t.bus+' · '+p.name+' · '+p.id)))
}
if(changes.length){
 try{await db().batch([sql('INSERT INTO log VALUES(?,?,?,?)',version+1,new Date().toISOString(),'Échéances des soldes',JSON.stringify({trips:previous,cfg:null})),...changes,...notices])}
 catch(e){if(retry)return state(false);throw e}
}
return {trips:trips.sort(busOrder),cfg,version:version+Number(!!changes.length)}
}
const configured=()=>!!(env.WA_TOKEN&&/^\d+$/.test(env.WA_PHONE_ID)&&/^v\d+\.\d+$/.test(env.WA_VERSION)&&env.WA_TEMPLATE&&env.WA_LANGUAGE)
async function enabled(){return (await sql("SELECT body FROM records WHERE id='wa'").first())?.body==='1'}
const note=(title,body,delivery=null)=>({id:'notice:'+Date.now()+':'+crypto.randomUUID(),at:new Date().toISOString(),title,body,delivery})
const insert=e=>sql('INSERT INTO records(id,body) VALUES(?,?)',e.id,JSON.stringify(e))
async function dispatch(e){
if(!configured()||!await enabled())return
const lock=await sql("UPDATE records SET body=json_set(body,'$.delivery','Transmission') WHERE id=? AND json_extract(body,'$.delivery') IN ('À envoyer','Échec')",e.id).run()
if(!lock.meta.changes)return
let result='État incertain · vérifier chez Meta'
try{
const fields=[e.title,e.body,'https://borom-darou-travel-uasz.gleamingbloom8.chatgpt.site/administration']
const payload={messaging_product:'whatsapp',to:'221783097813',type:'template',template:{name:env.WA_TEMPLATE,language:{code:env.WA_LANGUAGE},components:[{type:'body',parameters:fields.map(v=>({type:'text',text:v.replace(/\s+/g,' ').trim()}))}]}}
const r=await fetch('https://graph.facebook.com/'+env.WA_VERSION+'/'+env.WA_PHONE_ID+'/messages',{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),headers:{Authorization:'Bearer '+env.WA_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(payload)})
const j=await r.json()
if(r.ok&&j.messages?.[0]?.id)result='Accepté par Meta'
else if(j.error&&r.status>=400&&r.status<500)result='Échec'
}catch{}
await sql("UPDATE records SET body=json_set(body,'$.delivery',?) WHERE id=?",result,e.id).run()
if(result!=='Accepté par Meta')await insert(note('WhatsApp · '+result,e.title)).run()
}
function paymentNote(x,payments,on){
const {p,h}=payments[0],multi=payments.length>1
const title=payments.some(a=>a.p.noSeat)?'Paiement reçu sans place disponible':multi?'Réservation collective confirmée':p.history.length>1?'Complément confirmé':p.paid<p.price?'Nouvel acompte confirmé':'Paiement intégral confirmé'
const sum=f=>payments.reduce((n,a)=>n+f(a),0)
const body=['BROM DAROU TRAVEL / UASZ · '+x.bus+' · '+longDate(x.start),'Contact '+(p.owner||p.phone),...payments.map(({p})=>p.name+' · '+p.phone+' · '+(p.point||x.place)+' → '+(x.origin==='Dakar'?terminal(x):p.stop)+' · '+p.price+' F CFA · '+label(p)), 'Places confirmées : '+payments.filter(({p})=>!p.noSeat).length+' · tarif '+sum(a=>a.p.price)+' F CFA · versement '+sum(a=>a.h.amount)+' F CFA · solde '+sum(a=>Math.max(0,a.p.price-a.p.paid))+' F CFA',h.method+' · '+h.ref+' · '+h.date+' '+(h.hour||'')+' · vérifié à '+new Date().toISOString().slice(11,19)+' UTC','Places disponibles : '+summary(x).free].join('\n')
return note(title,body,on?'À envoyer':'Désactivé')
}

async function anonymousStats(){
 const row=await sql("SELECT coalesce(sum(body),0) n,coalesce(sum(body*cast(substr(id,7) as integer)),0) total FROM records WHERE id GLOB 'stars:[1-5]'").first()
 return {count:row.n,avg:row.n?row.total/row.n:0}
}
export async function adminRead(){
if(!await owner())return json({message:'Accès réservé'},403)
const {trips,cfg,version}=await state()
const logs=(await sql('SELECT id,stamp,action FROM log ORDER BY id DESC LIMIT 120').all()).results
const days=(await sql("SELECT DISTINCT substr(id,5,10) day FROM records WHERE id LIKE 'day:%' ORDER BY day DESC LIMIT 30").all()).results
const events=(await sql("SELECT body FROM records WHERE id LIKE 'notice:%' ORDER BY id DESC LIMIT 150").all()).results.map(r=>JSON.parse(r.body))
const unread=(await sql("SELECT count(*) n FROM records WHERE id LIKE 'notice:%' AND json_extract(body,'$.read') IS NULL").first()).n
return json({anonymous:await anonymousStats(),trips:trips.filter(t=>!t.removedAt),trash:trips.filter(t=>t.removedAt).map(({id,rev,bus,start,origin,removedAt})=>({id,rev,bus,start,origin,removedAt})),cfg,logs,version,days,events,latest:events[0]?.id,unread,configured:configured(),enabled:await enabled(),now:Date.now()})
}
export async function publicRead(){
const {trips,cfg}=await state()
const votes=trips.flatMap(t=>t.people.filter(p=>p.used&&!p.cancel).map(p=>rating(p.review))).filter(Boolean)
return json({now:Date.now(),trips:trips.filter(openTrip).map(publicTrip),cfg:{...cfg,codeDelivery:ready(env),comments:false,notes:true},count:votes.length,avg:votes.length?votes.reduce((a,b)=>a+b,0)/votes.length:0})
}
async function limit(req){
const address=req.headers.get('cf-connecting-ip')||'shared'
const bucket=Math.floor(Date.now()/60000)
const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(address+bucket))
const key='lim'+bucket+':'+Array.from(new Uint8Array(hash)).slice(0,10).join('.')
const row=await sql('INSERT INTO records(id,body) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET body=body+1 RETURNING body',key).first()
requireOk(+row.body<=25,'Trop de demandes. Réessayez dans une minute.')
if(Math.random()<.04)await sql("DELETE FROM records WHERE id LIKE 'lim%' AND id<?",'lim'+(bucket-5)).run()
}
function view(t,p){
const {id,name,stop,point,paid,price,seat,until,want,method,used,cancel,wait,pending}=p
if(t.removedAt)return {id,name,stop,point,price,paid,bus:t.bus,start:t.start,board:t.board,cancel:true,status:"Voyage retiré",reason:"Contactez le responsable pour le suivi. Ne payez pas à nouveau."}
return {slots:!p.cancel&&!p.wait&&!p.used&&!p.noSeat&&Date.parse(t.start+"Z")>Date.now()&&(occupied(p)||!expired(p))?seats(t):null,suspended:!!p.suspended,manualHold:!!p.manualHold,reopenUntil:p.reopenUntil,destination:p.destination,policy:p.policy,reason:p.reason,exception:p.exception,id,name,stop,point:point||t.place,paid,price,noSeat:!!p.noSeat,choice:p.choice,full:!paid&&summary(t).free===0,seat:occupied(p)?seat:null,until,want,method,used,cancel,wait,pending,status:label(p),bus:t.bus,board:t.board,start:t.start,reviewed:!!rating(p.review)}
}
export async function post(req,admin){
if(admin&&!await owner())return json({},403)
if(req.headers.get('content-type')!=='application/json'||['cross-site','same-site'].includes(req.headers.get('sec-fetch-site'))||+req.headers.get('content-length')>(admin?1800000:9000))return json({},403)
try{
if(!admin)await limit(req)
const b=await req.json()
if(!admin&&b.op==='stars'){
 requireOk(Number.isInteger(b.score)&&b.score>=1&&b.score<=5,'Note invalide.')
 requireOk(typeof b.token==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.token),'Identifiant de vote manquant.')
 const key='ballot:'+b.token.toLowerCase()
 const used=()=>sql('SELECT id FROM records WHERE id=?',key).first()
 if(await used())return json({duplicate:true})
 try{
  await db().batch([
   sql('INSERT INTO records(id,body) VALUES(?,1)',key),
   sql('INSERT INTO records(id,body) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET body=body+1','stars:'+b.score)
  ])
 }catch(err){
  if(await used())return json({duplicate:true})
  throw err
 }
 return json({ok:true})
}
const events=[],on=admin&&configured()&&await enabled()
if(admin&&b.op==='seen'){
if(b.through)await sql("UPDATE records SET body=json_set(body,'$.read',1) WHERE id LIKE 'notice:%' AND id<=?",b.through).run()
return json({})
}
if(admin&&b.op==='toggle'){
requireOk(!b.enabled||configured())
await sql("INSERT OR REPLACE INTO records VALUES('wa',?)",b.enabled?'1':'0').run()
return json({})
}
if(admin&&b.op==='retry'){
requireOk(on&&b.key.startsWith('notice:'))
const entry=JSON.parse((await sql('SELECT body FROM records WHERE id=?',b.key).first()).body)
requireOk(['À envoyer','Échec'].includes(entry.delivery))
await dispatch(entry);return json({})
}
const {trips,cfg,version}=await state()
const original=new Map(trips.map(t=>[t.id,JSON.stringify(t)]))
let t=trips.find(a=>a.id===(b.id||b.trip?.id)),changes=[],config=null,response={},action='Réservation'
if(!admin){
if(b.op==='recover'){
 requireOk(ready(env)&&typeof b.phone==='string'&&/^\d{9}$/.test(b.phone))
 const bucket=Math.floor(Date.now()/300000)
 const key='recovery:'+bucket+':'+b.phone
 await sql("DELETE FROM records WHERE id LIKE 'recovery:%' AND id<?",'recovery:'+bucket+':').run()
 const lock=await sql('INSERT OR IGNORE INTO records VALUES(?,?)',key,'1').run()
 if(lock.meta.changes){
 const codes=new Set(trips.filter(t=>!t.removedAt).flatMap(t=>t.people).filter(p=>p.owner===b.phone&&p.code&&!p.cancel).sort((a,b)=>String(b.accepted).localeCompare(String(a.accepted))).map(p=>p.code))
 await Promise.all([...codes].slice(0,3).map(code=>deliver(env,b.phone,code)))
 }
 return json({ok:true})
}
if(b.op==='reserve'){
requireOk(b.rows?.[0]?.phone===b.phone&&b.rows?.[0]?.name?.trim()===b.booker?.trim(),'Vérifiez le premier passager.')
requireOk(t)
const code=reserve(t,b,trips)
changes=[t];response={code,now:Date.now(),rows:t.people.filter(p=>p.code===code&&p.owner===b.phone).map(p=>view(t,p))}
}else{
const pairs=trips.flatMap(a=>a.people.filter(p=>p.code&&p.code===b.code&&p.owner===b.phone).map(p=>[a,p]))
requireOk(pairs.length,'Code ou téléphone incorrect.')
if(b.op==='lookup')return json({now:Date.now(),rows:pairs.map(([a,p])=>view(a,p))})
const pair=pairs.find(([,p])=>p.id===b.person)
requireOk(pair)
const [a,p]=pair
requireOk(!a.removedAt&&!p.cancel&&!p.wait)
if(b.op==='chooseSeat'){
 requireOk(!p.noSeat&&!p.used&&Date.parse(a.start+'Z')>Date.now()&&(occupied(p)||!expired(p)),'Le choix de place est fermé.')
 const n=b.number
 requireOk(Number.isInteger(n)&&n>0&&n<=a.cap,'Numéro de place invalide.')
 requireOk(seats(a)[n-1]==='Disponible'||(occupied(p)&&p.seat===n),'Cette place vient d’être prise. Actualisez vos billets et choisissez un autre numéro.')
 requireOk(!a.people.some(q=>q!==p&&q.code===p.code&&!q.cancel&&!q.wait&&!occupied(q)&&!expired(q)&&q.choice===n),'Cette place est déjà demandée dans votre groupe.')
 if(occupied(p)&&p.seat!==n){p.seat=n;p.claimAt=Date.now()}
 p.choice=n
 action='Choix de siège'
}else if(b.op==='declare'){
requireOk(!locked(a,p),'Paiement du solde suspendu. Contactez le responsable.')
requireOk(!p.pending&&p.paid<p.price&&typeof b.ref==='string'&&b.ref.trim()&&b.ref.length<=90,'Délai dépassé ou déclaration déjà enregistrée.')
const late=expired(p)
events.push(note(late?'Paiement signalé après expiration':'Paiement à vérifier',a.bus+' · '+p.name+' · '+p.phone+' · '+b.ref))
p.reportAt=new Date().toISOString();p.late=late;p.pending=true;p.report=b.ref;action='Paiement déclaré'
}else{
requireOk(false,'Utilisez la rubrique Notes.')
}
changes=[a]
}
}else{
if(b.op==='balance'){
requireOk(t&&!t.removedAt&&t.rev===b.rev)
const p=t.people.find(p=>p.id===b.person)
requireOk(p&&!p.cancel&&p.paid>0&&p.paid<p.price)
requireOk(b.hold===true||Number.isSafeInteger(b.until)&&b.until>Date.now(),'Choisissez une échéance future.')
p.manualHold=b.hold===true
p.reopenUntil=p.manualHold?null:b.until
p.suspended=p.manualHold
p.exception=false
action=p.suspended?'Paiement du solde suspendu':'Paiement réouvert jusqu’au '+longDate(p.reopenUntil)
events.push(note(action,t.bus+' · '+longDate(t.start)+' · '+p.name))
changes=[t]
}else if(b.op==='removeTrip'||b.op==='restoreTrip'){
const remove=b.op==='removeTrip'
requireOk(t&&t.rev===b.rev&&!!t.removedAt!==remove,'Voyage modifié. Actualisez la liste.')
t.removedAt=remove?new Date().toISOString():null
t.published=false
changes=[t]
action=(remove?'Suppression de ':'Restauration de ')+t.bus+' · '+longDate(t.start)
}else if(b.op==='settings'){
requireOk(b.version===version)
for(const field of ['waveNumber','orangeNumber','mixxNumber'])if(b.cfg[field])requireOk(typeof b.cfg[field]==='string'&&/^\d{9}$/.test(b.cfg[field]),'Saisissez neuf chiffres par numéro de paiement.')
config=b.cfg;action='Informations'
}else if(b.op==='daily'){
requireOk(b.version===version&&/^\d{4}-\d{2}-\d{2}$/.test(b.day))
const entries=(await sql('SELECT id,body FROM records WHERE id LIKE ?', 'day:'+b.day+':%').all()).results
requireOk(entries.length)
for(const row of entries){
const old=JSON.parse(row.body)
if(row.id.endsWith(':settings'))config=old
else{
const current=trips.find(x=>x.id===old.id)
for(const p of old.people){const now=current?.people.find(q=>q.id===p.id);if(now?.used)p.used=now.used;if(now?.review)p.review=now.review}
changes.push({...old,rev:current?.rev||0})
}
}
action='Restauration du '+b.day
}else if(b.op==='restore'){
requireOk(b.version===version)
const log=await sql('SELECT body FROM log WHERE id=?',b.log).first()
requireOk(log)
const old=JSON.parse(log.body)
config=old.cfg||null
changes=old.trips.map(a=>{const current=trips.find(t=>t.id===a.id);for(const p of a.people){const now=current?.people.find(q=>q.id===p.id);if(now?.used)p.used=now.used;if(now?.review)p.review=now.review}return {...a,rev:current?.rev||0}})
requireOk(config||changes.length,'Aucune version antérieure disponible.')
action='Restauration '+b.log
}else if(b.op==='move'){
const dest=trips.find(a=>a.id===b.dest)
requireOk(t&&dest&&!t.removedAt&&!dest.removedAt&&t.rev===b.rev&&dest.rev===b.targetRev)
move(t,dest,b.person);changes=[t,dest];action='Transfert'
}else{
let x=b.trip
requireOk(!t?.removedAt&&!x?.removedAt)
if(t&&x&&t.rev!==x.rev&&b.basePayments){
const selected=x.people.filter(p=>b.basePayments.includes(p.id))
requireOk(selected.length&&selected.every(p=>{
const prev=t.people.find(a=>a.id===p.id)
return prev&&!prev.cancel&&prev.price===p.price&&prev.stop===p.stop&&prev.history.length===p.history.length-1&&p.history.at(-1)?.verified
}),'Fiche modifiée. Vérifiez les versements avant de reprendre.')
x={...t,people:t.people.map(p=>{
const next=selected.find(a=>a.id===p.id)
return next?{...p,paid:next.paid,history:[...p.history,next.history.at(-1)]}:p
})}
}
requireOk(x?.id&&x.format===2&&(t?.rev||0)===(x.rev||0),'Voyage actualisé ailleurs. Rechargez la page.')
requireOk(x.stops.length&&new Set(x.stops.map(s=>String(s.name||s.id).trim().toLowerCase())).size===x.stops.length,'Vérifiez les noms des arrêts.')
requireOk(x.cap<=200&&x.cap>=1&&x.stops.every(s=>Number.isSafeInteger(s.fare)&&s.fare>=0))
for(const old of t?.people||[]){
const p=x.people.find(p=>p.id===old.id)
requireOk(p&&(!old.paid||p.price===old.price)&&(!old.used||old.used===p.used)&&old.history.every((h,i)=>JSON.stringify(h)===JSON.stringify(p.history[i])),'Historique protégé.')
}
x.deposit=1500
const payments=new Map()
let free=t?summary(t).free:x.cap
for(const p of x.people){
const old=t?.people.find(a=>a.id===p.id)
if(!old){
requireOk(boarding(x,p.stop).includes(p.point||x.place)&&x.stops.some(s=>s.id===p.stop&&s.fare===p.price),'Arrêt ou tarif invalide.')
p.destination=terminal(x)
requireOk(p.consent===true&&p.policy===policy,'Accord du passager obligatoire.')
Object.assign(p,{minimum:1500,accepted:new Date().toISOString(),booker:p.name,collective:false,manual:true})
}else for(const k of ['accepted','booker','policy','manual','collective','minimum','owner','reportAt','review','manualHold','reopenUntil','suspended'])p[k]=old[k]
const added=p.history.slice(old?.history.length||0)
requireOk(added.length<=1&&added.every(h=>h.verified&&h.date&&methods.includes(h.method)&&Number.isInteger(h.amount)&&h.amount>0&&(p.paid===p.price||p.paid===(old?.minimum||x.deposit||1500))),'Vérifiez le paiement.')
if(!p.code){p.code=crypto.randomUUID();p.owner=phone(p)}
if(!old&&!p.paid||old?.wait&&!p.wait&&!p.paid){p.until=Date.now()+300000;p.timerV2=true;p.minimum=old?.minimum||1500}
if(added.length){

const h=added[0];p.minimum=old?.minimum||x.deposit||1500
requireOk(typeof h.ref==='string'&&h.ref.trim()&&h.ref.length<=90,'Référence du versement obligatoire.')
h.ref=h.ref.trim()
if(trips.some(a=>a.people.some(q=>q.history.some(k=>k.ref?.trim().toUpperCase()===h.ref.toUpperCase())))){
await insert(note('Tentative de double paiement',x.bus+' · '+p.name+' · '+h.ref)).run()
return json({message:'Référence de transaction déjà utilisée.'},409)
}
if(!old||!occupied(old)){
const duplicate=old&&(old.late||expired(old))&&mergedDuplicate(trips,p,x)
if(free<1||duplicate){p.noSeat=true;p.seat=null;response.warning='Paiement enregistré sans attribution de place. Vérifiez les doublons, proposez un transfert ou traitez le remboursement.'}
else free--
}
if(old&&expired(old))events.push(note('Paiement vérifié après expiration',x.bus+' · '+p.name))
p.pending=false;p.wait=false;p.late=false;if(p.paid>=p.price)p.suspended=false
const key=h.batch||p.id
payments.set(key,[...(payments.get(key)||[]),{p,h}])
}
if(p.used)requireOk(p.paid>=p.price&&!p.noSeat)
}
const firstPayments=[...payments.values()].flat().map(v=>v.p).filter(p=>p.history.length===1)
prioritize(x,firstPayments)
for(const group of payments.values())events.push(paymentNote(x,group,on))
if(payments.size)action='Versement vérifié'
changes=[x];action=payments.size?action:String(b.action||'Modification').slice(0,90)
}
}
const merged=[...trips.filter(a=>!changes.some(x=>x.id===a.id)),...changes]
const previous=[]
const ids=new Set()
for(const a of merged)for(const p of a.people){requireOk(!ids.has(p.id),'Doublon entre deux bus.');ids.add(p.id)}
for(const x of changes){
const before=original.has(x.id)?summary(JSON.parse(original.get(x.id))).free:x.cap
const after=summary(x).free
for(const [n,title] of [[0,'Bus complet'],[2,'Dernières places'],[5,'Dernières disponibilités'],[10,'Bus bientôt complet']])if(before>n&&after<=n){events.push(note(title,x.bus+' · '+longDate(x.start)+' · '+after+' places restantes'));break}
const msg=x.removedAt?null:check(x,merged.filter(a=>a.id!==x.id));requireOk(!msg,admin?msg:'Vérifiez la disponibilité et les doublons.')
if(!x.removedAt){
 seats(x)
 if(admin)for(const p of x.people.filter(occupied)){
 const prev=t?.people.find(q=>q.id===p.id)
 if(p.choice&&p.seat!==p.choice&&prev?.seat!==p.seat){
 events.push(note('Siège à revoir',x.bus+' · '+p.name+' · Siège demandé '+p.choice+' · Place attribuée '+p.seat+'. Le passager peut choisir une autre place dans Mes billets.'))
 response.warning=[response.warning,p.name+' · Place '+p.seat+' au lieu de '+p.choice+'. Prévenez le passager.'].filter(Boolean).join(' ')
 }
 }
}
if(original.has(x.id))previous.push(JSON.parse(original.get(x.id)))
x.rev=(x.rev||0)+1
}
const stmts=[sql('INSERT INTO log VALUES(?,?,?,?)',version+1,new Date().toISOString(),action,JSON.stringify({trips:previous,cfg:config?cfg:null}))]
for(const x of changes)stmts.push(sql('INSERT INTO trips VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET rev=excluded.rev,body=excluded.body',x.id,x.rev,JSON.stringify(x)))
if(config)stmts.push(sql("INSERT OR REPLACE INTO records VALUES('settings',?)",JSON.stringify(config)))
const key='day:'+new Date().toISOString().slice(0,10)+':'
for(const x of changes)stmts.push(sql('INSERT OR REPLACE INTO records VALUES(?,?)',key+x.id,JSON.stringify(x)))
if(config)stmts.push(sql('INSERT OR REPLACE INTO records VALUES(?,?)',key+'settings',JSON.stringify(config)))
for(const e of events)stmts.push(insert(e))
await db().batch(stmts)
if(!admin&&response.code&&b.sendCode===true)response.sent=await deliver(env,b.phone,response.code)
return json(response)
}catch(e){return json({message:e.message?.includes('D1')||e instanceof TypeError?'Données modifiées ou invalides. Actualisez la page.':e.message},409)}
}

function mergedDuplicate(trips,p,t){return trips.some(x=>!x.removedAt&&x.start===t.start&&x.origin===t.origin&&x.people.some(a=>a.id!==p.id&&!a.cancel&&!expired(a)&&phone(a)===phone(p)&&a.name.trim().toLowerCase()===p.name.trim().toLowerCase()))}
