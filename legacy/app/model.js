export const cities=['Ziguinchor','Poste Keur Ayib','Nioro du Rip','Ndoffane','Kaolack','Fatick','Niongolor','Diouroup','Keur Martin','Tattaguine','Ndiosmone','Thiadiaye','Sandiara','Louly','Keur Balla','Mbour','Dakar']
export const key=n=>['Mbour (Pamécas)','Mbour (Pamecas)'].includes(n)?'Mbour':n
export const terminal=t=>t.origin==='Dakar'?'Ziguinchor':'Dakar'
export const dakar=['Bountou Pikine / Station Total','Sédiment','Diamniadio']
export const boarding=(t,s)=>t.origin!=='Dakar'?[t.place]:key(s)==='Dakar'?dakar:key(s)==='Mbour'?['Pamecas']:[s]
export const order=(t,p)=>10*t.stops.findIndex(s=>s.id===key(p.stop))+Math.max(0,dakar.indexOf(p.point))
export function fares(origin){
 const rows=cities.slice(1).map((name,i)=>({name,id:name,fare:i<7?8000:8500}))
 return origin==='Dakar'?rows.reverse():rows
}
export const defaults=o=>o==='Dakar'?{board:'15:30',place:'Bountou Pikine / Station Total'}:{board:'17:30',place:'ENTRE-PAVILLON ABC'}
export function route(t,origin){
 const grids={...t.grids,[t.origin]:t.stops}
 const stops=t.routeV2&&grids[origin]?.length?grids[origin].map(s=>({...s})):fares(origin)
 return {...t,grids:t.routeV2?grids:{},routeV2:true,origin,stops,...defaults(origin)}
}
function migrate(t){
 if(t.routeV2){
  for(const p of t.people)if(!p.price)p.price=t.stops.find(s=>s.id===key(p.stop))?.fare||0
  for(const grid of [t.stops,...Object.values(t.grids||{})]){
   for(const s of grid||[]){
    if(Number(s.fare)===8585)s.fare=8500
    if(Number(s.fare)===8080)s.fare=8000
   }
  }
  return t
 }
 for(const p of t.people){
 p.legacyRoute=true
 if(!p.price)p.price=t.stops.find(s=>s.id===p.stop)?.fare||0
}
return {...t,priorRoute:{stops:t.stops,grids:t.grids},routeV2:true,grids:{},stops:fares(t.origin)}
}
export function upgrade(t){
 if(t.format===2){
for(const p of t.people){
if(!p.minimum)p.minimum=t.deposit||1500
if(p.accepted&&!p.wait&&!p.timerV2&&!p.paid&&p.until)p.until=Date.parse(p.accepted)+300000
if(!p.paid)p.seat=null
}
return migrate(t)
}
 const data=route(t,t.origin)
 const people=t.people.map(p=>{
 const old=t.stops.find(s=>s.id===key(p.stop))
 return {...p,stop:key(old?.name||p.stop),price:old?.fare||0,history:p.paid?[{amount:p.paid,method:'Wave',ref:p.ref,date:'',legacy:true}]:[]}
 })
 return {...data,people,format:2,priorRoute:{stops:t.stops,grids:t.grids}}
}
export const price=(t,p)=>p.price||t.stops.find(s=>s.id===key(p.stop))?.fare||0
export const expired=(p,now=Date.now())=>!p.cancel&&!p.wait&&!p.pending&&!p.paid&&!!p.until&&p.until<=now
export const active=p=>!p.cancel&&!expired(p)
export const status=(t,p)=>!occupied(p)?'':p.paid>=price(t,p)?'Places confirmées':'Acompte'
export function summary(t){
 const live=t.people.filter(occupied)
 const confirmed=live.filter(p=>status(t,p)==='Places confirmées').length
 const held=live.filter(p=>status(t,p)==='Acompte').length
 return {confirmed,held,free:t.cap-confirmed-held,total:t.people.reduce((n,p)=>n+p.paid-(p.refund||0),0),deposits:t.people.reduce((n,p)=>n+p.history.filter(h=>h.deposit||h.amount===1500&&price(t,p)>1500).reduce((a,h)=>a+h.amount,0),0)}
}
export const phone=p=>p.phone.replace(/\D/g,'').slice(-9)
export function check(t,others){
 if(!Number.isInteger(t.cap)||t.cap<1||summary(t).free<0)return 'Capacité insuffisante.'
 if(!t.bus.trim()||!t.place.trim()||!t.board||!t.limit||!t.start||t.limit>=t.start)return 'Vérifiez le bus, le lieu et les horaires. La limite doit précéder le départ.'
 if(others.some(a=>!a.removedAt&&a.start===t.start&&a.bus.trim().toLowerCase()===t.bus.trim().toLowerCase()))return 'Ce bus est déjà programmé à cette heure.'
 const seen=new Set(others.filter(a=>!a.removedAt&&a.origin===t.origin&&a.start===t.start).flatMap(a=>a.people.filter(p=>active(p)&&!p.noSeat&&!p.late).map(identity)))
 const refs=new Map()
 for(const a of [...others,t])for(const p of a.people)for(const h of p.history){
 const ref=h.ref?.trim().toUpperCase()
 if(ref&&refs.has(ref)&&(!h.batch||refs.get(ref)!==h.batch))return 'Référence de paiement déjà utilisée.'
 if(ref)refs.set(ref,h.batch)
 }
 for(const p of t.people){
 if(!active(p))continue
 if(!p.noSeat&&!p.late&&seen.has(identity(p)))return 'Ce numéro est déjà inscrit pour ce départ.'
 if(!p.noSeat&&!p.late)seen.add(identity(p))
 if(p.history.reduce((n,h)=>n+h.amount,0)!==p.paid||p.paid>price(t,p)+(p.credit||0))return 'Montant incohérent.'
 }
 return ''
}
export function pay(t,p,h){
 const due=price(t,p)-p.paid
 if(!h.verified||!h.amount||!(h.amount===due||(!p.paid&&h.amount===(p.minimum||t.deposit||1500)&&due>h.amount)))throw Error('Vérifiez la réception de l’acompte ou du solde intégral.')
 return {...p,paid:p.paid+h.amount,history:[...p.history,h]}
}
export const identity=p=>phone(p)+p.name.trim().toLowerCase().replace(/\s+/g,' ')
export const terms='Toute réservation est soumise au versement effectif du montant exigé. Les acomptes sont non remboursables en cas de désistement du passager, selon les conditions de réservation acceptées et la réglementation applicable.'
export const methods=['Wave','Orange Money','Mixx by Yas']
export const intro=`Chez BROM DAROU TRAVEL, nous nous engageons à faciliter les déplacements de la communauté estudiantine à travers une organisation rigoureuse, transparente et responsable.

Notre priorité est de proposer à chaque passager un voyage confortable, accessible et organisé dans les meilleures conditions possibles.

Nous nous engageons également à communiquer rapidement toute modification relative aux horaires, aux itinéraires et aux conditions de voyage, tout en restant disponibles pour accompagner nos passagers avant, pendant et après chaque caravane.

Votre confiance, notre responsabilité. Votre satisfaction, notre priorité.`
export const label=p=>p.cancel?p.refund?'Remboursé':'Annulé':p.noSeat?'Paiement reçu · sans place':p.wait?'Liste d’attente':p.suspended&&p.paid>0&&p.paid<p.price?'Paiement du solde suspendu':expired(p)?'Réservation expirée':p.pending?'Paiement à vérifier':p.paid>=p.price?'Payé · Confirmé':p.paid?occupied(p)?'Acompte confirmé':'Montant insuffisant':p.until?'En attente de paiement':'Non payé'
export const occupied=p=>!p.cancel&&!p.noSeat&&!p.wait&&p.paid>0&&p.paid>=Math.min(p.price,p.minimum||1500)&&p.history.filter(h=>h.verified||h.legacy).reduce((n,h)=>n+h.amount,0)>=p.paid
export const points=t=>[...new Set([t.place,...(t.extra||'').split(';').map(x=>x.trim()).filter(Boolean)])]
export const money=n=>Number(n).toLocaleString('fr-FR')+' F CFA'
export function seats(t){
const slots=Array.from({length:t.cap},()=>'Disponible')
for(const p of t.people.filter(occupied).sort((a,b)=>Number(!a.seat)-Number(!b.seat))){
let index=(p.seat||p.choice)-1
if(slots[index]!=='Disponible')index=slots.indexOf('Disponible')
if(index<0)throw Error('Bus complet')
p.seat=index+1
slots[index]=p.paid>=p.price?'Confirmée':'Acompte'
}
return slots
}
export function publicTrip(t){
const {id,bus,start,limit,origin,place,board,cap,stops,deposit=1500,minutes=15}=t
return {id,bus,start,limit,origin,place,board,cap,stops,deposit:1500,minutes:5,points:points(t),free:summary(t).free,seats:seats(t),requests:[...new Set(t.people.filter(p=>p.choice&&!p.wait&&!p.paid&&!p.cancel&&!expired(p)).map(p=>p.choice))]}
}
export function busOrder(a,b){
 const number=t=>Number(String(t.bus).match(/\d+/)?.[0]??Number.MAX_SAFE_INTEGER)
 return number(a)-number(b)||a.start.localeCompare(b.start)||a.bus.localeCompare(b.bus,'fr',{numeric:true})
}
export const openTrip=t=>!t.removedAt&&t.published&&Date.parse(t.limit+'Z')>Date.now()&&Date.parse(t.start+'Z')>Date.now()
export function reserve(t,b,all){
if(!openTrip(t)||b.accept!==true||typeof b.phone!=="string"||b.website||!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>5||!/^\d{9}$/.test(b.phone)||!methods.includes(b.method))throw Error('Vérifiez les informations et la date limite.')
if(b.policy!==policy||b.rows.length>1&&b.agree!==true||!b.booker?.trim?.()||b.booker.length>100)throw Error('Veuillez lire et accepter les conditions de voyage pour tous les passagers.')
if(b.partial&&(Date.now()>=limitAt(t)||b.rows.some(r=>r.price<=1500)))throw Error('Seul le paiement intégral est disponible.')
const same=all.filter(a=>!a.removedAt&&a.start===t.start&&a.origin===t.origin).flatMap(a=>a.people.filter(active))
if(same.filter(p=>(p.owner||phone(p))===b.phone).length+b.rows.length>5)throw Error('Maximum de cinq places par réservataire.')
const wait=summary(t).free<b.rows.length
if(wait!==!!b.wait)throw Error('Disponibilité modifiée. Actualisez le voyage.')
const available=seats(t),requested=new Set()
const group=crypto.randomUUID(),code=crypto.randomUUID()

const deadline=Date.now()+300000;const rows=b.rows.map(r=>{
const price=t.stops.find(s=>s.id===r.stop)?.fare
if(typeof r.phone!=="string"||!boarding(t,r.stop).includes(r.point)||!price||price!==r.price||typeof r.name!=='string'||!r.name.trim()||r.name.length>90||!/^\d{9}$/.test(r.phone))throw Error('Vérifiez les fiches et les prix.')
const choice=wait?0:r.choice??0
if(!Number.isInteger(choice)||choice<0||(choice&&(available[choice-1]!=='Disponible'||requested.has(choice))))throw Error('Siège indisponible ou déjà choisi dans votre groupe. Choisissez une autre place.')
requested.add(choice)
return {choice,destination:terminal(t),name:r.name.trim(),phone:r.phone,point:r.point,stop:r.stop,price,group,id:crypto.randomUUID(),code,owner:b.phone,paid:0,history:[],wait,until:wait?0:deadline,method:b.method,accepted:new Date().toISOString(),terms,policy,booker:b.booker.trim(),collective:b.rows.length>1,minimum:1500,want:b.partial?1500:price}
})
t.people.push(...rows)
return code
}
export function move(a,b,id){
const p=a.people.find(p=>p.id===id)
const cost=b.stops.find(s=>s.id===key(p?.stop))?.fare
if(!p||a.id===b.id||p.cancel||p.used||a.origin!==b.origin||!cost||summary(b).free<1)throw Error('Transfert impossible. Vérifiez le trajet et la capacité.')
a.people=a.people.filter(q=>q.id!==id)
b.people.push({...p,point:p.point||a.place,seat:null,price:cost,credit:Math.max(0,p.paid-cost),want:Math.min(cost,p.want||cost),wait:false,noSeat:false,until:p.until,moves:[...(p.moves||[]),{bus:a.bus,from:a.id,at:new Date().toISOString(),price:p.price}]})
}
export function clock(until,now){
const n=Math.max(0,Math.min(300,Math.ceil((until-now)/1000)))
return {time:[Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':'),color:n>120?'#00734b':n>60?'#b25204':n?'#b6232c':'#121212'}
}

export const policy='BDT-13-v2'
export const limitAt=(t,h=1)=>Date.parse(t.start+'Z')-h*3600000
export function longDate(v){
 const date=new Date(typeof v==='number'?v:/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(v)?v+'Z':v)
 if(!Number.isFinite(+date))return 'Date à préciser'
 const str=date.toLocaleString('fr-FR',{timeZone:'Africa/Dakar',weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(/ 1 /,' 1er ')
 return str[0].toUpperCase()+str.slice(1)
}
export const stamp=(t,h=1)=>longDate(limitAt(t,h))
export const deadline=(t,p)=>p.reopenUntil||limitAt(t)
export const locked=(t,p,now=Date.now())=>!!(p.paid>0&&p.paid<p.price&&!p.cancel&&!p.wait&&!p.noSeat&&(p.manualHold||now>=deadline(t,p)))
export function settle(t,now=Date.now()){
 const changes=[]
 for(const p of t.people){
 const suspended=locked(t,p,now)
 if(suspended===!!p.suspended)continue
 p.suspended=suspended
 changes.push(p)
 }
 return changes
}
export function rating(r){
 if(!r?.scores?.length)return 0
 return r.scores.reduce((a,b)=>a+b,0)/r.scores.length
}

// Compare only competing first payments. A balance never resets priority.
export function prioritize(t,firstPayments){
 for(const p of firstPayments){
  if(!occupied(p)||!p.choice)continue
  p.seat=null
  const h=p.history[0]
  const at=Date.parse(h.date+'T'+h.hour+'Z')
  p.claimAt=Number.isFinite(at)?at:null
 }
 for(const p of firstPayments.filter(p=>occupied(p)&&p.choice).sort((a,b)=>(a.claimAt??Infinity)-(b.claimAt??Infinity))){
  const holder=t.people.find(q=>occupied(q)&&q.seat===p.choice)
  if(holder){
   if(holder.used||holder.choice!==p.choice||!holder.claimAt||!p.claimAt||holder.claimAt<=p.claimAt||Date.parse(t.start+'Z')<=Date.now())continue
   holder.seat=null
  }
  p.seat=p.choice
 }
}
