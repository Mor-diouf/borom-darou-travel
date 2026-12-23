"use client"
import {useState as state,useEffect} from 'react'
import {Receipt,Recovery} from "./receipt"
import {waveUrl,Guide,Demo,Plan,Payment,Legend} from "./guide"
import {Asset,Info,Ticket,Share,when} from './common'

import {locked} from './model'
import {StopPicker} from './stops'
import {terminal} from './model'
import {Consent,Balance} from "./rules"
import {policy,stamp,limitAt,clock,money,methods,terms} from './model'
const row=()=>({name:'',phone:'',stop:'',point:''})
export default function Portal(){
const [sendCode,opt]=state(false),[notice,tell]=state('')
const [data,D]=state(null),[page,P]=state('home'),[id,I]=state(''),[phone,F]=state(''),[code,C]=state(''),[rows,R]=state([row()]),[partial,A]=state(false),[method,M]=state('Wave'),[accept,H]=state(false),[busy,B]=state(false),[error,E]=state(''),[mine,U]=state([]),[ref,V]=state(''),[website,W]=state('')
const [agree,G]=state(false),[booker,N]=state('')
useEffect(()=>{G(false);H(false)},[rows,phone,id,booker,page,partial])
const [epoch,sync]=state([0,0]),[now,tick]=state(0)
function calibrate(time){if(time){sync([time,performance.now()]);tick(time)}}
useEffect(()=>{const timer=setInterval(()=>tick(epoch[0]+performance.now()-epoch[1]),250);return()=>clearInterval(timer)},[epoch])
useEffect(()=>{const resume=()=>{if(document.visibilityState==='visible')refresh()};document.addEventListener('visibilitychange',resume);return()=>document.removeEventListener('visibilitychange',resume)},[])
async function refresh(){try{const r=await fetch('/api/portal',{cache:'no-store'});if(!r.ok)throw Error();const payload=await r.json();calibrate(payload.now);D(payload)}catch{E('Connexion interrompue. Actualisez la page.')}}
useEffect(()=>{I(new URLSearchParams(location.search).get('v')||'');const tab=new URLSearchParams(location.search).get('tab');if(tab==='conditions'||tab==='notes')P('info');else if(['mine','guide','demo'].includes(tab))P(tab);else if(location.pathname.includes('reservation'))P('book');refresh();const timer=setInterval(refresh,10000);return()=>clearInterval(timer)},[])
useEffect(()=>{
if(page!=='mine'||!code||!phone||!mine.length||busy)return
let live=true
async function check(){
try{const res=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'lookup',phone,code:code.trim()})});if(res.ok&&live){const j=await res.json();if(live){U(j.rows);calibrate(j.now)}}}catch{}
}
const timer=setInterval(check,15000);window.addEventListener('focus',check)
return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',check)}
},[page,code,phone,mine.length,busy])
const nav=k=>{P(k);E('');scrollTo(0,0)}
const t=data?.trips.find(x=>x.id===id)
const wait=t&&rows.length>t.free
const allowed=t&&now<limitAt(t)&&!wait&&rows.every(r=>!r.stop||t.stops.find(s=>s.id===r.stop)?.fare>1500)
useEffect(()=>{if(!allowed)A(false)},[allowed])
const selected=rows.map((r,i)=>({...r,name:i?r.name:booker,phone:i?r.phone:phone,point:t?.origin==='Dakar'?r.point:t?.place,price:t?.stops.find(s=>s.id===r.stop)?.fare||0}))
const sum=selected.reduce((a,r)=>a+r.price,0)
const payable=selected.reduce((a,r)=>a+(partial?Math.min(t?.deposit||0,r.price):r.price),0)
async function send(op,extra={}){
if(busy)return
B(true);E('')
let popup
try{
if(op==='reserve'&&method==='Wave'&&!wait){
 try{popup=window.open('about:blank','_blank');if(popup){popup.opener=null;popup.document.body.textContent='Enregistrement de votre réservation…'}}catch{popup?.close();popup=null}
}
const request=async body=>{const res=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),j=await res.json();if(!res.ok)throw Error(j.message);return j}
let secret=code.trim()
if(op!=='lookup'){
const res=await request({op,id,sendCode,code:secret,phone,booker:booker||selected[0].name,policy,agree,accept,website,method,partial,rows:selected,wait,...extra})
if(res.code){
 tell(res.sent?'Demande d’envoi acceptée par WhatsApp.':sendCode?'Envoi WhatsApp non confirmé. Conservez le reçu.':'');opt(false)
 secret=res.code;C(secret);U(res.rows||[]);R([row()]);H(false);N('');nav('mine')
 if(res.rows){
 calibrate(res.now);V('');refresh()
 if(popup&&!popup.closed){
 if(res.rows.length&&res.rows.every(p=>p.method==='Wave'&&!p.wait&&!p.full&&!p.cancel&&!p.pending&&!p.noSeat&&p.until>res.now&&p.want>0)){
 try{popup.location.replace(waveUrl)}catch{popup.close()}
 }else popup.close()
 }
 return
 }
 popup?.close()
}
}
const j=await request({op:'lookup',code:secret,phone})
calibrate(j.now);U(j.rows);if(op!=='chooseSeat'){V('');nav('mine')}refresh()
}catch(e){popup?.close();E(e.message);if(op==='lookup')U([])}finally{B(false)}
}
if(!data)return <main>{error||'Chargement des voyages…'}</main>
const dueRows=mine.filter(p=>!locked(p,p,now)&&!p.wait&&!p.cancel&&!p.noSeat&&!p.pending&&p.paid<p.price&&(p.until>now||p.paid)&&!p.full)
const waveDue=dueRows.reduce((n,p)=>n+(p.method==='Wave'?(p.paid?p.price-p.paid:p.want):0),0)
const choose=x=>{
 if(page==='book'&&id===x){I('');E('');return}
 I(x);R([row()]);H(false);E('');P('book')
 requestAnimationFrame(()=>document.getElementById('inlineBooking')?.scrollIntoView({block:'start'}))
}
return <><header><div className="bar"><strong><Asset logo/><div>BROM DAROU <em>TRAVEL</em> / UASZ<sub>Caravanes étudiantes</sub></div></strong><nav>{['Accueil','Réserver','Mes billets','Information'].map((n,i)=><button key={n} onClick={()=>nav(['home','book','mine','info'][i])}>{n}</button>)}</nav></div></header>
<main className="portal">
{page==='home'&&<section className="intro"><div><b>BROM DAROU TRAVEL / UASZ</b><h1>Caravanes étudiantes</h1><div className="flex wrap"><button className="primary" onClick={()=>nav('book')}>Réserver ma place</button><button aria-haspopup="dialog" aria-controls="booking-help" onClick={()=>document.getElementById('booking-help').showModal()}>Comment réserver ?</button><button onClick={()=>nav('info')}>Nous contacter</button></div></div><Asset/></section>}
{page==='home'&&<dialog id="booking-help" aria-labelledby="help-title" onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close()}}>
<div className="help-content">
<div className="help-top"><h2 id="help-title">Comment réserver ?</h2><button aria-label="Fermer" onClick={e=>e.currentTarget.closest('dialog').close()}>×</button></div>
{[['guide','Comment ça marche ?','Comprendre les étapes et le paiement'],['demo','Apprendre à réserver','S’entraîner sans payer'],['mine','Vérifier ma réservation','Retrouver mes billets et mon statut']].map(([key,title,hint])=><button className="help-choice" key={key} onClick={e=>{e.currentTarget.closest('dialog').close();nav(key)}}><span>{title}<small>{hint}</small></span><span aria-hidden="true">→</span></button>)}
</div></dialog>}
{page==='guide'&&<Guide go={nav} cfg={data.cfg}/>}{page==='demo'&&<Demo go={nav}/>}
{page==='info'&&<Info data={data} refresh={refresh}/>}
{(page==='home'||page==='book')&&<><h2>Caravanes disponibles</h2>
{!data.trips.length&&<section className="box">Aucun départ ouvert pour le moment. <button onClick={()=>nav('info')}>Contacter le responsable</button></section>}
{data.trips.map(a=><article className="box" key={a.id}><h2>{a.origin} → {terminal(a)} · {a.bus}</h2><p>Départ le {when(a.start)} · {a.free} places disponibles sur {a.cap}</p><p>{a.origin==='Dakar'?'Premier embarquement':'Embarquement'} à {a.board} · {a.place}</p><p>Rassemblement · {stamp(a,2)}</p><p>Solde · {stamp(a)}</p><p>Fin des inscriptions · {when(a.limit)}</p>
<details><summary>Tarifs et sièges</summary>{a.stops.map(s=><p key={s.id}>{s.name}{a.origin==='Dakar'&&s.id==='Mbour'?' (Pamecas)':''} · {s.fare?money(s.fare):'À renseigner'}</p>)}<Seat slots={a.seats} requests={a.requests}/></details>
<button disabled={busy} aria-expanded={id===a.id&&page==='book'} className={id===a.id&&page==='book'?'navy':'primary'} onClick={()=>choose(a.id)}>{id===a.id&&page==='book'?'Fermer le formulaire':!a.free?'Liste d’attente':'Choisir ce bus'}</button>
{page==='book'&&t&&id===a.id&&<form id="inlineBooking" onSubmit={e=>{e.preventDefault();send('reserve')}}><h2>{t.bus} · {t.origin} · {when(t.start)}</h2>
<label>Prénom et nom du passager<input required maxLength={90} value={booker} onChange={e=>N(e.target.value)}/></label><label>Numéro de téléphone du passager (9 chiffres)<input required type="tel" pattern="[0-9]{9}" maxLength={9} value={phone} onChange={e=>F(e.target.value)}/></label><input hidden tabIndex={-1} autoComplete="off" value={website} onChange={e=>W(e.target.value)}/>
<label>Nombre de passagers<select value={rows.length} onChange={e=>R(Array.from({length:+e.target.value},(_,i)=>rows[i]||row()))}>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
<p>Choisissez une place pour chaque passager ou laissez le placement automatique. Si deux personnes demandent le même siège, le premier versement vérifié est prioritaire, acompte ou paiement intégral. L’heure du paiement fait foi.</p>
{rows.map((r,i)=>{const update=(k,v)=>R(rows.map((a,j)=>i===j?{...a,[k]:v}:a));return <fieldset key={i}><legend>Passager {i+1}</legend>
{i===0?(rows.length>1&&<p>{booker} · {phone} · Contact principal</p>):<><label>Prénom et nom<input required maxLength={90} value={r.name} onChange={e=>update('name',e.target.value)}/></label>
<label>Téléphone du passager<input required maxLength={9} type="tel" pattern="[0-9]{9}" placeholder="9 chiffres" value={r.phone} onChange={e=>update('phone',e.target.value)}/></label>
</>}
<StopPicker t={t} r={r} change={v=>R(rows.map((a,j)=>i===j?{...a,...v}:a))}/>{!wait&&<details><summary>Choisir ma place · {r.choice||'automatique'}</summary><Plan slots={t.seats} requests={t.requests} pick={r.choice} others={rows.filter(a=>a!==r).map(a=>a.choice)} change={n=>update('choice',n)}/></details>}</fieldset>})}
<h2>Total · {money(sum)}</h2>
{rows.length>1&&<div className="rgrid">{selected.map((r,i)=><div key={i}><b>{r.name||'Passager '+(i+1)}</b> · {r.stop}<br/>Tarif {money(r.price)}{allowed&&<> · Acompte {money(Math.min(1500,r.price))} · Solde {money(Math.max(0,r.price-1500))}</>}</div>)}</div>}
{!wait&&<><label>Règlement<select value={+partial} onChange={e=>A(!!+e.target.value)}><option value="0">Intégral</option><option disabled={!allowed} value="1">Acompte de {money(t.deposit)} par place</option></select></label>
<p>Montant à régler · {money(payable)}. Délai de paiement de 5 minutes. Une inscription seule ne garantit aucune place. {method==='Wave'?'La réservation sera enregistrée avant l’ouverture de Wave.':'Paiement manuel uniquement.'}</p></>}
<div className="rbase"><b>{allowed?'Acompte possible · '+money(rows.length*1500):wait?'Liste d’attente · ne payez pas encore':'Paiement intégral uniquement'}</b>
{!wait&&<p>À verser · {money(payable)} — Solde · {money(sum-payable)}</p>}
{partial&&selected.map((r,i)=><div key={i}>{r.name} · Solde {money(Math.max(0,r.price-1500))}</div>)}
<p>Rassemblement le {stamp(t,2)}. Solde à régler au plus tard le {stamp(t)} (Dakar). Prévenez-nous de tout empêchement avant le {stamp(t,12)}.</p>
<strong>Solde impayé à échéance · paiement suspendu, place et acompte conservés. Contactez le responsable pour réouvrir le paiement. Annulation volontaire · retenue de 1 500 F CFA par personne.</strong></div>
{data.cfg.codeDelivery&&<label><input type="checkbox" checked={sendCode} onChange={e=>opt(e.target.checked)}/> Recevoir automatiquement mon code par WhatsApp au numéro du premier passager</label>}
<Consent accept={accept} set={H} group={rows.length>1} agree={agree} confirmGroup={G}/>
 {!wait&&<><label>Moyen de paiement<select value={method} onChange={e=>M(e.target.value)}>{methods.map(x=><option key={x}>{x}</option>)}</select></label>
</>}
<button type="submit" disabled={busy||!accept||rows.length>1&&!agree||partial&&!allowed} className={!wait&&method==='Wave'?'waveSubmit':'primary'}>{busy?'Enregistrement…':wait?'Rejoindre la liste d’attente':method==='Wave'?'Payer avec Wave ↗':'Enregistrer et voir les instructions'}</button>{error&&<p role="alert">{error}</p>}</form>}</article>)}</>}
{page==='mine'&&<>
{!!mine.length&&<Receipt rows={mine} phone={phone} code={code.trim()} notice={notice}/>}
{waveDue>0&&<article className="box" aria-live="polite"><h2>Réservation enregistrée</h2><Payment method="Wave" amount={waveDue}/><p>Si vous avez déjà payé, signalez la référence ci-dessous sans refaire le paiement.</p></article>}
<form className="box" onSubmit={e=>{e.preventDefault();send('lookup')}}><h2>Mes réservations</h2><label>Téléphone du réservataire<input type="tel" required value={phone} onChange={e=>{F(e.target.value);U([])}}/></label>
<label>Code confidentiel à conserver<input required value={code} onChange={e=>{C(e.target.value);U([])}}/></label>
<button type="button" disabled={!code.trim()} onClick={async()=>{try{await navigator.clipboard.writeText(code.trim());tell('Code copié.')}catch{tell('Sélectionnez le code et copiez-le manuellement.')}}}>Copier mon code</button><button className="primary" disabled={busy}>Consulter / Actualiser</button></form><Recovery phone={phone} active={data.cfg.codeDelivery}/>
{mine.some(p=>!p.wait&&!p.cancel&&!p.paid&&!p.pending&&p.until>now)&&<div className="box"><b>⏳ Vous disposez de 5 minutes pour effectuer votre paiement.</b><p>Votre place sera confirmée uniquement après réception effective de votre paiement intégral ou de votre acompte. Pendant ce délai, la disponibilité de la place reste susceptible de changer.</p>
{mine.filter(p=>!p.wait&&!p.cancel&&!p.paid&&!p.pending&&p.until>now).slice(0,1).map(p=><div key={p.id} className="countdown" style={{color:clock(p.until,now).color}}>{clock(p.until,now).time}</div>)}</div>}
{!!dueRows.length&&<article className="box">{dueRows.some(p=>p.method!=='Wave')&&<h2>Régler ma réservation</h2>}{[...new Set(dueRows.map(p=>p.method))].filter(m=>m!=='Wave').map(m=><Payment key={m} method={m} cfg={data.cfg}/>)}<a href="tel:+221783097813">Appeler le responsable</a><p>Versement groupé ou individuel. Pour un versement groupé, indiquez la même référence sur les fiches concernées.</p>
<strong>Total demandé · {money(dueRows.reduce((n,p)=>n+(p.paid?p.price-p.paid:p.want),0))}</strong></article>}
{mine.map(p=><article key={p.id} className="box"><h2>{p.name} · {!p.pending&&!p.paid&&!p.wait&&!p.cancel&&p.until<=now?'Réservation expirée':p.status}</h2><p>{p.bus} · {p.destination==='Ziguinchor'?'Ziguinchor':p.stop} · {when(p.start)} · {p.point} à {p.board}</p><p>{p.seat?'Place attribuée · '+p.seat:p.choice&&!p.cancel?'Siège demandé · '+p.choice+' (non garanti)':''}</p><p>Tarif {money(p.price)} · Versé {money(p.paid)} · Solde {money(Math.max(0,p.price-p.paid))}</p>
<SeatChange key={p.id+'-'+p.seat+'-'+p.choice} p={p} mine={mine} busy={busy} send={send}/>
{p.cancel&&<p>{p.reason}</p>}{<Balance p={p} now={now}/>}{!p.cancel&&!p.noSeat&&p.paid>=p.price&&<Ticket p={p}/>}
{!p.cancel&&p.noSeat&&<p className="warning">Paiement reçu sans place disponible. Ne payez pas à nouveau. Le responsable doit traiter votre dossier.</p>}
{!locked(p,p,now)&&!p.cancel&&!p.wait&&!p.noSeat&&p.paid<p.price&&(p.pending?<p>Paiement en cours de vérification. Ne payez pas une deuxième fois.</p>:<>
{!p.paid&&p.until<=now?<><b>00:00 · ❌ Délai de paiement expiré</b><p>Les cinq minutes accordées pour effectuer votre paiement sont écoulées. Vous pouvez effectuer une nouvelle demande de réservation dans la limite des places disponibles.</p><button onClick={()=>choose(id)}>Nouvelle demande</button></>:p.full?<p>Bus complet. Ne payez pas. Signalez uniquement un versement déjà effectué.</p>:<p>{p.method} · {money(p.paid?p.price-p.paid:p.want)}</p>}
<input placeholder="Référence du versement effectué" value={ref} onChange={e=>V(e.target.value)}/><button disabled={busy||!ref.trim()} onClick={()=>send('declare',{person:p.id,ref})}>Signaler un paiement déjà effectué</button></>)}
</article>)}</>}
{error&&!(page==='book'&&t)&&<p role="alert">{error}</p>}<Share id={page==='book'?id:''}/></main><footer>BROM DAROU TRAVEL / UASZ · <a href="/administration">Administration</a></footer></>}
export function Seat({slots,requests=[]}){return <><div className="seats">{slots.map((s,i)=><span key={i} title={s} style={s==='Disponible'&&requests.includes(i+1)?{background:'#7852a6'}:{}} data-seat={s}>{i+1}</span>)}</div><Legend/></>}

function SeatChange({p,mine,busy,send}){
 const [pick,set]=state(0)
 if(!p.slots)return null
 const conflict=!!p.choice&&p.choice!==p.seat&&p.slots[p.choice-1]!=='Disponible'
 const others=mine.filter(q=>q.id!==p.id&&!q.seat&&q.slots&&q.bus===p.bus&&q.start===p.start).map(q=>q.choice)
 const free=p.slots.some((s,i)=>s==='Disponible'&&!others.includes(i+1))
 return <>
 {conflict&&<p role="alert" className="warning">Le siège {p.choice} a été attribué à un autre passager. {p.seat?'Votre place '+p.seat+' est assurée. Aucun nouveau versement pour changer de siège.':free?'Choisissez un autre siège.':'Le bus est complet. Contactez le responsable avant tout paiement.'}</p>}
 {free&&<details open={conflict||undefined}><summary>{p.seat||p.choice?'Choisir une autre place':'Choisir ma place'} · {p.name}</summary>
 <Plan slots={p.slots} pick={pick} others={others} change={set}/>
 <button type="button" className="primary" disabled={busy||!pick||p.slots[pick-1]!=='Disponible'||others.includes(pick)} onClick={()=>send('chooseSeat',{person:p.id,number:pick})}>Valider {pick?'la place '+pick:'mon choix'}</button>
 </details>}
 </>
}
