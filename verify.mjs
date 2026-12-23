import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync as read} from 'node:fs'
import * as base from './app/model.js'
import * as passengerDelivery from './app/delivery.js'
const model={...base,...passengerDelivery}
import QR from './app/qr.mjs'
const db=new DatabaseSync(':memory:')
for(const s of ['0000_regular_zemo','0001_happy_cassandra_nova'])db.exec(read('drizzle/'+s+'.sql','utf8'))
const env={DB:{prepare:s=>({bind:(...a)=>({first:()=>db.prepare(s).get(...a),all:()=>({results:db.prepare(s).all(...a)}),run:()=>({meta:db.prepare(s).run(...a)})})}),batch:items=>{db.exec('BEGIN');try{items.forEach(i=>i.run());db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}}
let signed=false
const src=read('app/service.js','utf8').replace(/^import .*$/gm,'').replaceAll('export ','')
const api=Function('env','getChatGPTUser',...Object.keys(model),src+';return {post,publicRead,adminRead}')(env,async()=>signed?{email:'tdiop049@gmail.com',userId:'local'}:null,...Object.values(model))
const post=async(body,admin=true,expected=200)=>{
const r=await api.post(new Request('https://local.test/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),admin)
const res=await r.json()
assert.equal(r.status,expected,JSON.stringify(res));return res}
assert.equal((await api.adminRead()).status,403);await post({},true,403)
signed=true
const trip=model.route({origin:'Ziguinchor',format:2,people:[],cap:5,id:'a',start:'2035-10-10T15:00',limit:'2035-10-10T14:00',bus:'Bus 1',published:true,stops:[{name:'Kaolack',fare:8000}]},'Ziguinchor')
await post({trip});await post({trip:{...trip,bus:'Bus 2',id:'b'}})
const get=async()=> (await (await api.adminRead()).json()).trips.sort((a,b)=>a.id.localeCompare(b.id))
const book={op:'reserve',id:'a',accept:true,booker:"Test 0",policy:model.policy,agree:true,phone:'700000000',method:'Wave',partial:true,rows:Array.from({length:5},(_,i)=>({name:'Test '+i,phone:'700000000',price:8000,stop:'Kaolack',point:trip.place}))}
await post({...book,rows:[...book.rows,book.rows[0]]},false,409)
await post({...book,accept:false},false,409)
await post({...book,agree:false},false,409)
{
 const simulated=structuredClone(trip)
 const request=(...choices)=>model.reserve(simulated,{...book,rows:choices.map((choice,i)=>({...book.rows[i],choice}))},[simulated])
 assert.throws(()=>request(2,2),/Siège/)
 assert.throws(()=>request(6),/Siège/)
 request(4,2)
 assert.equal(model.summary(simulated).free,5)
 for(const p of simulated.people){p.paid=1500;p.history=[{amount:1500,verified:true}]}
 model.seats(simulated)
 assert.deepEqual(simulated.people.map(p=>p.seat),[4,2])
}
const realFetch=globalThis.fetch, messages=[]
globalThis.fetch=async(url,opts)=>{messages.push(JSON.parse(opts.body));return Response.json({messages:[{id:'mock'}]})}
const settings={WA_TOKEN:'fake',WA_PHONE_ID:'111',WA_VERSION:'v1.0',WA_LANGUAGE:'fr',WA_CODE_TEMPLATE:'test'}
Object.assign(env,settings)
const batch=await post({...book,sendCode:true},false)
assert.equal(batch.sent,true)
for(const phone of [book.phone,book.phone,'700000001'])assert.deepEqual(await post({op:'recover',phone},false),{ok:true})
assert.equal(messages.length,2)
assert.ok(messages.every(m=>m.to==='221'+book.phone&&m.template.components[0].parameters[0].text===batch.code))
globalThis.fetch=realFetch
for(const k of Object.keys(settings))delete env[k]
assert.equal(batch.rows.length,5)
assert.ok(batch.rows.every(p=>p.method==='Wave'&&!p.wait&&!p.full&&p.until>batch.now&&p.want===1500))
const lookup={op:'lookup',...batch,phone:book.phone}
await post({...lookup,phone:'779999999'},false,409)
assert.equal((await post(lookup,false)).rows.length,5)
assert.equal((await api.publicRead()).status,200)
assert.ok(!JSON.stringify(await (await api.publicRead()).json()).includes('700000000'))
let [a,b]=await get()
assert.equal(model.summary(a).free,5)
const p=a.people[0]
await post({...lookup,op:'declare',person:p.id,ref:'check'},false)
;[a,b]=await get()
assert.equal(a.people[0].paid,0)
a.people[0]=model.pay(a,a.people[0],{amount:1500,ref:'first',verified:true,method:'Wave',date:'2026-12-18'})
await post({trip:a})
;[a,b]=await get()
await post({op:'move',id:'a',dest:'b',person:p.id,rev:a.rev,targetRev:b.rev})
;[a,b]=await get()
assert.equal(model.summary(a).free,5);assert.equal(model.summary(b).free,4)
assert.equal(b.people[0].paid,1500)
b.people[0]=model.pay(b,b.people[0],{amount:6500,ref:'second',verified:true,method:'Wave',date:'2026-12-18'})
await post({trip:b})
;[a,b]=await get()
assert.equal(model.label(b.people[0]),'Payé · Confirmé')
const q=QR(0,'M');q.addData('BDT:'+b.people[0].id);q.make();assert.ok(q.createDataURL().startsWith('data:image/gif'))
b.people[0].used=new Date().toISOString()
await post({trip:b})
;[a,b]=await get()
b.people[0].used=null
await post({trip:b},true,409)
a.people[0].cancel=true
await post({trip:a})
assert.equal(model.summary((await get())[0]).free,5)
const race=await Promise.allSettled([1,2].map(n=>post({...book,booker:'Guest'+n,phone:'71111111'+n,rows:[{...book.rows[0],name:'Guest'+n,phone:'71111111'+n},{...book.rows[0],name:'New'+n,phone:'72222222'+n}]},false)))
assert.ok(race.some(r=>r.status==='fulfilled'))
assert.equal(model.summary((await get())[0]).free,5)
console.log('OK local service')
const log=await (await api.adminRead()).json()
assert.ok(log.days.length)
await post({op:'daily',day:log.days[0].day,version:log.version})
assert.equal(model.summary((await get())[0]).free,5)
const one=await post({...book,id:'b',booker:'Individual',rows:[{...book.rows[0],name:'Individual',phone:'799999999'}],phone:'799999999'},false)
assert.equal((await post({op:'lookup',code:one.code,phone:'799999999'},false)).rows.length,1)
console.log('restore + individual OK')
const now=Date.now()
for(const [n,time,color] of [[300,'05:00','#00734b'],[121,'02:01','#00734b'],[120,'02:00','#b25204'],[61,'01:01','#b25204'],[60,'01:00','#b6232c'],[1,'00:01','#b6232c'],[0,'00:00','#121212']])assert.deepEqual(model.clock(now+n*1000,now),{time,color})
const sample={...trip,cap:60,people:Array.from({length:50},(_,i)=>({price:8000,paid:i<20?8000:i<30?1500:0,history:i<30?[{verified:true,amount:i<20?8000:1500}]:[],pending:i>=45,until:now+300000}))}
assert.equal(model.summary(sample).free,30)
assert.equal(model.seats(sample).filter(s=>s==='Disponible').length,30)
const verify=(a,p,ref,batch)=>model.pay(a,p,{amount:1500,method:'Wave',date:'2026-12-18',verified:true,ref,batch})
a=(await get())[0]
a.people.slice(1,4).forEach((p,i)=>a.people[i+1]=verify(a,p,'group','G1'))
await post({trip:a})
a=(await get())[0]
assert.equal(model.summary(a).free,2)
a.cap=4
await post({trip:a})
a=(await get())[0]
const candidates=a.people.filter(p=>!p.cancel&&!p.paid)
const results=await Promise.allSettled(candidates.map((p,i)=>post({trip:{...a,people:a.people.map(q=>p===q?verify(a,p,'last'+i):q)}})))
assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
a=(await get())[0]
assert.equal(model.summary(a).free,0)
const unpaid=a.people.find(p=>!p.cancel&&!p.paid)
const i=a.people.indexOf(unpaid)
a.people[i]=verify(a,unpaid,'lastExcess')
const reply=await post({trip:a})
assert.ok(reply.warning)
a=(await get())[0]
assert.ok(a.people[i].noSeat)
assert.equal(model.summary(a).free,0)
const events=await (await api.adminRead()).json()
assert.ok(events.unread>0)
assert.ok(!JSON.stringify(events.events).includes(batch.code))
await post({op:'seen',through:events.latest})
assert.equal((await (await api.adminRead()).json()).unread,0)
const real=Date.now
const b2=(await get())[1]
const temp=b2.people.find(q=>q.code===one.code)
assert.ok(temp.until-Date.parse(temp.accepted)>=299990)
Date.now=()=>temp.until
assert.ok(model.expired(temp))
assert.ok(!model.expired({...temp,pending:true}))
assert.equal(model.label(temp),'Réservation expirée')
await post({...book,id:'b',booker:'Individual',rows:[{...book.rows[0],name:'Individual',phone:'799999999'}],phone:'799999999'},false)
Date.now=real
console.log('timer, expiry, resubmission, 60-seat case, collective, bell, collision, overflow OK')
const sent=[]
const sandbox={...env,WA_TOKEN:'test-only',WA_VERSION:'v1.0',WA_PHONE_ID:'12345',WA_LANGUAGE:'fr',WA_TEMPLATE:'test'}
const runMock=async(url,opts)=>{
const payload=JSON.parse(opts.body)
assert.equal(payload.to,'221783097813')
assert.equal(payload.type,'template')
assert.equal(payload.template.components[0].parameters.length,3)
assert.ok(!opts.body.includes(batch.code))
sent.push(payload)
return sent.length===1?Response.json({error:{}},{status:400}):Response.json({messages:[{id:'test'}]})
}
const delivery=Function('env','fetch',...Object.keys(model),src+';return {dispatch,enabled}')(sandbox,runMock,...Object.values(model))
db.prepare("insert into records values('wa','1')").run()
const ev=events.events.find(e=>e.delivery==='Désactivé')
ev.delivery='À envoyer'
db.prepare("update records set body=? where id=?").run(JSON.stringify(ev),ev.id)
const old=env.DB.prepare
await delivery.dispatch(ev)
assert.equal(JSON.parse(db.prepare('select body from records where id=?').get(ev.id).body).delivery,'Échec')
await delivery.dispatch(ev)
await delivery.dispatch(ev)
assert.equal(sent.length,2)
console.log('offline transport failure, retry and duplicate suppression OK')
const midnight={...trip,id:'night',bus:'Nuit',start:'2036-01-01T01:00',limit:'2036-01-01T00:55',stops:[{id:'a',fare:8000},{id:'b',fare:8500}],people:[]}
assert.equal(model.limitAt(midnight,12),Date.parse('2035-12-31T13:00Z'))
const boundary=model.limitAt(midnight)
assert.equal(boundary,Date.parse('2036-01-01T00:00Z'))
Date.now=()=>boundary-600000
await post({trip:midnight})
const collective={...book,id:'night',rows:[8000,8500,8500].map((price,i)=>({...book.rows[i],price,stop:i?'b':'a'}))}
await post(collective,false)
const nt=(await get()).find(x=>x.id==='night')
assert.equal(nt.people.reduce((s,p)=>s+p.price-p.want,0),20500)
nt.people=nt.people.map((p,i)=>model.pay(nt,p,{amount:i===2?8500:1500,ref:'Night'+i,verified:true,method:'Wave',date:'2035-12-31'}))
await post({trip:nt})
await post({op:'declare',phone:book.phone,code:nt.people[1].code,person:nt.people[1].id,ref:'nightpending'},false)
Date.now=()=>boundary
assert.throws(()=>model.reserve(midnight,collective,[]))
const settled=(await get()).find(x=>x.id==='night')
assert.equal(model.summary(settled).free,2)
assert.ok(!settled.people[0].cancel&&settled.people[0].suspended&&settled.people[1].pending&&!settled.people[2].cancel)
const report={op:'declare',phone:book.phone,code:nt.people[0].code,person:nt.people[0].id,ref:'newbalance'}
await post(report,false,409)
const reopen={op:'balance',id:'night',rev:settled.rev,person:report.person,until:boundary+600000}
await post(reopen)
await post(report,false)
const reopened=(await get()).find(t=>t.id==='night')
assert.ok(!reopened.people[0].suspended&&reopened.people[1].suspended)
await post({...reopen,rev:reopened.rev,hold:true})
assert.ok((await get()).find(t=>t.id==='night').people[0].suspended)
console.log('Individual suspension, reopening, seats and deposits OK')
Date.now=()=>Date.parse('2030-01-01T00:00Z')
const ret=model.route({...trip,id:'back',bus:'Retour',people:[],blocked:[1,2]},'Dakar')
assert.deepEqual(ret.stops.map(s=>s.fare),[...Array(9).fill(8500),...Array(7).fill(8000)])
assert.equal(model.summary(ret).free,5)
assert.equal(model.seats(ret).filter(s=>s==='Disponible').length,5)
await post({trip:ret})
const mix={...book,id:'back',rows:['Dakar','Mbour','Keur Balla','Kaolack','Dakar'].map((stop,i)=>({...book.rows[i],stop,point:['Diamniadio','Pamecas','Keur Balla','Kaolack','Sédiment'][i],price:i===3?8000:8500}))}
for(const wrong of ['','Keur Balla','Sédiment'])await post({...mix,rows:[{...mix.rows[1],point:wrong}]},false,409)
await post({...mix,rows:[{...mix.rows[0],price:8000}]},false,409)
await post(mix,false)
const back=(await get()).find(x=>x.id==='back')
assert.equal(back.people.reduce((s,p)=>s+p.price-p.want,0),34500)
assert.deepEqual(back.people.sort((a,b)=>model.order(back,a)-model.order(back,b)).map(p=>p.point),['Sédiment','Diamniadio','Pamecas','Keur Balla','Kaolack'])
assert.ok(back.people.every(p=>p.destination==='Ziguinchor'&&p.want===1500))
back.stops[0].fare=9000
await post({trip:back})
assert.equal((await get()).find(x=>x.id==='back').people[0].price,8500)
console.log('Return route, group, boarding, sorting, custom fares and seats OK')
for(const i of [10,3,12])await post({trip:{...trip,bus:'Bus '+i,id:'sort'+i,people:[]}})
assert.deepEqual((await (await api.publicRead()).json()).trips.filter(t=>/^Bus /.test(t.bus)).map(t=>t.bus),['Bus 1','Bus 2','Bus 3','Bus 10','Bus 12'])
const victim=(await get()).find(t=>t.id==='back')
const del={op:'removeTrip',id:victim.id,rev:victim.rev}
signed=false
await post(del,true,403)
signed=true
await post(del)
await post(del,true,409)
assert.ok(!(await (await api.publicRead()).json()).trips.some(t=>t.id==='back'))
const trash=(await (await api.adminRead()).json()).trash[0]
assert.equal(trash.id,'back')
await post({op:'restoreTrip',id:trash.id,rev:trash.rev})
const restored=(await get()).find(t=>t.id==='back')
assert.equal(restored.published,false)
assert.deepEqual(restored.people,victim.people)
Date.now=()=>Date.parse('2040-01-01T00:00Z')
await post({op:'removeTrip',id:restored.id,rev:restored.rev})
assert.ok(!(await get()).find(t=>t.id==='back'))
console.log('Order, access, deletion, restoration and expired trip OK')

const voteTrip=(await get()).find(t=>t.id==='night')
const voter=voteTrip.people[2]
const vote={op:'review',person:voter.id,code:voter.code,phone:voter.owner,score:5}
await post(vote,false,409)
voter.used=new Date().toISOString()
await post({trip:voteTrip})
await post({...vote,score:6},false,409)
const token=crypto.randomUUID()
await post({op:'stars',score:5},false,409)
const attempts=await Promise.all([5,5].map(score=>post({op:'stars',score,token},false)))
assert.equal(attempts.filter(x=>x.duplicate).length,1)
assert.equal((await post({op:'stars',score:1,token},false)).duplicate,true)
await post({op:'stars',score:3,token:crypto.randomUUID()},false)
assert.equal(String(db.prepare('SELECT body FROM records WHERE id=?').get('ballot:'+token).body),'1')
await post({op:'stars',score:0},false,409)
await post({op:'stars',score:6},false,409)
assert.deepEqual((await (await api.adminRead()).json()).anonymous,{count:2,avg:4})
await post(vote,false,409)
const ratings=await (await api.publicRead()).json()
assert.equal(ratings.avg,0)
assert.equal(ratings.count,0)
assert.ok(!ratings.comments)
assert.equal(model.rating({scores:[1,2,3,4,5,3]}),3)
assert.match(model.longDate('2027-01-01T00:00'),/Vendredi 1er janvier 2027/)
console.log('Anonymous ratings, range, history and French dates OK')
{
Date.now=real
 const testBus={...trip,bus:'Test priorités',id:'priority',people:[],rev:0,cap:4,start:'2036-10-10T15:00',limit:'2036-10-10T14:00'}
 await post({trip:testBus})
 const readBus=async()=> (await get()).find(t=>t.id==='priority')
 const reserveOne=async(name,phone,partial)=>post({...book,id:'priority',phone,booker:name,partial,rows:[{...book.rows[0],name,phone,choice:3}]},false)
 const first=await reserveOne('Alpha','700001111',false)
 const second=await reserveOne('Beta','700002222',true)
 for(const [i,amount,hour] of [[0,8000,'12:10'],[1,1500,'12:05']]){
 const x=await readBus()
 x.people[i]=model.pay(x,x.people[i],{amount,hour,date:'2026-12-21',method:'Wave',verified:true,ref:'priority'+i})
 await post({trip:x})
 }
 const x=await readBus()
 assert.deepEqual(x.people.map(p=>p.seat),[1,3])
 const change={op:'chooseSeat',person:first.rows[0].id,phone:'700001111',code:first.code}
 await post({...change,number:3},false,409)
 await post({...change,number:4},false)
 await post({...change,code:second.code,phone:'700002222',person:second.rows[0].id,number:2},false)
 const finalBus=await readBus()
 assert.deepEqual(finalBus.people.map(p=>[p.seat,p.paid]),[[4,8000],[2,1500]])
 console.log('Payment order, conflict and seat changes OK')
}
