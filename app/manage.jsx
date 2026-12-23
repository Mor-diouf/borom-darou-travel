"use client"
import {useEffect,useState as state,useRef} from 'react'
import {locked,deadline,longDate,key,stamp,expired,intro,methods,money,summary,seats,label,price,points,phone} from './model'
import {Share,Ticket,when} from './common'
import {Seat} from './page'
export function Settings({data,run}){
const [c,C]=state(data.cfg),[busy,B]=state(false)
const patch=(k,v)=>C({...c,[k]:v})
return <><h3>Numéros de paiement publics</h3>{[['orangeNumber','Orange Money'],['mixxNumber','Mixx by Yas']].map(([k,n])=><label key={k}>{n} · 9 chiffres<input type="tel" maxLength={9} value={c[k]??''} onChange={e=>patch(k,e.target.value.replace(/[^0-9]/g,''))}/></label>)}<p>Vérifiez chaque bénéficiaire. Wave utilise le lien marchand dans Mes billets.</p><label>Photo du responsable<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files[0];if(!f)return;if(f.size>700000)return alert('Choisissez une photo de moins de 700 Ko.');const r=new FileReader();B(true);r.onload=()=>{patch('photo',r.result);B(false)};r.readAsDataURL(f)}}/></label>
{c.photo!==''&&<div className="portrait"><img style={{objectPosition:'50% '+(c.y??35)+'%',transform:'scale('+(c.zoom||1)+')'}} src={c.photo||'/thierno.webp'}/></div>}
<label>Cadrage vertical<input type="range" value={c.y??35} onChange={e=>patch('y',e.target.value)}/></label><label>Zoom<input type="range" min="1" max="2" step=".05" value={c.zoom||1} onChange={e=>patch('zoom',e.target.value)}/></label>
<button type="button" onClick={()=>patch('photo','')}>Masquer la photo</button>
{[['map','Point de rencontre Google Maps'],['intro','Notre engagement'],['perks','Avantages, listes et icônes'],['image','Adresse HTTPS de la photo'],['video','Adresse HTTPS de la vidéo']].map(([k,n])=><label key={k}>{n}<textarea rows={k==='intro'?8:2} value={c[k]??(k==='intro'?intro:'')} onChange={e=>patch(k,e.target.value)}/></label>)}

<button disabled={busy} type="button" className="primary" onClick={()=>run({op:'settings',version:data.version,cfg:c})}>Enregistrer les informations</button>
<details><summary>Sauvegardes par jour</summary><p>Dernière version de chaque bus ou réglage modifié ce jour. Les autres bus restent inchangés.</p>{data.days.map(({day})=><button type="button" key={day} onClick={()=>{if(confirm('Remplacer les bus et réglages concernés par la sauvegarde du '+day+' ?'))run({op:'daily',day,version:data.version})}}>{day}</button>)}</details>
<details><summary>Journal et restauration</summary><p>Restaure les données antérieures à l’action sélectionnée pour les bus concernés. Les modifications suivantes sur ces bus seront remplacées.</p>
{data.logs.map(l=><button type="button" key={l.id} onClick={()=>{if(confirm('Restaurer la version antérieure ? Les changements plus récents des bus concernés seront remplacés.'))run({op:'restore',version:data.version,log:l.id})}}>{l.stamp.slice(0,16)} · {l.action}</button>)}</details></>}
export function Finance({all,t}){
const [scope,S]=state('bus'),[date,D]=state(t.start.slice(0,7))
const a=all.filter(x=>scope==='bus'?x.id===t.id:scope==='voyage'?x.start===t.start&&x.origin===t.origin:x.start.startsWith(date.slice(0,scope==='mois'?7:4)))
const sum=f=>a.reduce((n,x)=>n+f(x),0)
const people=a.flatMap(x=>x.people.filter(p=>!p.cancel&&!expired(p)&&!p.wait&&!p.noSeat)),expected=people.reduce((n,p)=>n+p.price,0),cash=sum(x=>summary(x).total)
return <><select value={scope} onChange={e=>S(e.target.value)}>{['bus','voyage','mois','année'].map(k=><option key={k}>{k}</option>)}</select>{['mois','année'].includes(scope)&&<input type="month" value={date} onChange={e=>D(e.target.value)}/>}
{Object.entries({Passagers:people.length,Disponibles:sum(x=>summary(x).free),Confirmées:sum(x=>summary(x).confirmed),'À valider':people.filter(p=>p.pending).length,Attendu:money(expected),Encaissé:money(cash),Acomptes:money(sum(x=>summary(x).deposits)),Soldes:money(people.reduce((n,p)=>n+p.price-p.paid,0))}).map(([k,v])=><div key={k} className="row">{k}<b>{v}</b></div>)}</>}
export function Actions({d,t,all,run,save}){
const [paymentDay,setDay]=state(new Date().toISOString().slice(0,10));const [hour,T]=state('');const [dest,D]=state(''),[reason,R]=state(''),[msg,M]=state('Rappel du solde'),[ref,F]=state(''),[method,H]=state('Wave')
const [until,setUntil]=state('')
const update=(obj,act)=>save({...t,people:t.people.map(p=>p.id===d.id?{...p,...obj}:p)},act)
const b=all.find(a=>a.id===dest),fare=b?.stops.find(s=>s.id===key(d.stop))?.fare
const [skip,SK]=state([]);const members=t.people.filter(p=>p.group&&p.group===d.group&&!p.cancel&&!p.wait&&!p.noSeat&&p.price>p.paid)
const messages=['Confirmation de réservation','Rappel de paiement','Rappel du solde','Modification des horaires','Changement de bus','Report du voyage','Annulation du voyage','Rappel de l’heure d’embarquement','Remerciement après le voyage']
const group=members.filter(p=>!skip.includes(p.id))
return <>{d.code&&<details><summary>Accès du réservataire</summary><p style={{overflowWrap:'anywhere'}}>{d.owner} · {d.code}</p></details>}<p>{d.choice?'Siège demandé '+d.choice+' · ':''}{label(d)} · {d.point||t.place} · Place {d.seat||'—'} {d.report&&' · Référence déclarée '+d.report}</p>
{!d.cancel&&d.paid>0&&d.paid<d.price&&<div className="rcons"><b>{locked(t,d)?'Paiement du solde suspendu':'Paiement ouvert jusqu’au '+longDate(deadline(t,d))}</b>
 {d.pending&&<p>Versement signalé · vérifiez la référence avant toute nouvelle demande.</p>}
 <label>Nouvelle échéance individuelle (Dakar)<input type="datetime-local" value={until} onChange={e=>setUntil(e.target.value)}/></label>
 <button type="button" disabled={!until||Date.parse(until+'Z')<=Date.now()} onClick={()=>run({op:'balance',person:d.id,id:t.id,rev:t.rev,until:Date.parse(until+'Z')})}>{locked(t,d)?'Réouvrir le paiement':'Modifier l’échéance'}</button>
 {!locked(t,d)&&<button type="button" onClick={()=>run({op:'balance',person:d.id,id:t.id,rev:t.rev,hold:true})}>Suspendre le paiement</button>}</div>}
{d.pending&&<button type="button" onClick={()=>update({pending:false},'Déclaration rejetée')}>Rejeter la déclaration non vérifiée</button>}
{d.wait&&<button type="button" onClick={()=>update({wait:false,timerV2:true,until:Date.now()+300000},'Sortie de liste d’attente')}>Proposer la place libérée</button>}
{members.length>1&&<details><summary>Paiement commun · {group.length} personnes</summary>
<p>Cochez uniquement les personnes couvertes par ce versement.</p>{members.map(p=><label className="flex" key={p.id}><input type="checkbox" checked={!skip.includes(p.id)} onChange={e=>SK(e.target.checked?skip.filter(id=>id!==p.id):[...skip,p.id])}/>{p.name} · {money(p.price-p.paid)}</label>)}<select value={method} onChange={e=>H(e.target.value)}>{methods.map(m=><option key={m}>{m}</option>)}</select>
<input placeholder="Référence unique" value={ref} onChange={e=>F(e.target.value)}/>
<label>Date du versement groupé<input type="date" value={paymentDay} onChange={e=>setDay(e.target.value)}/></label><label>Heure du paiement (Dakar)<input type="time" value={hour} onChange={e=>T(e.target.value)}/></label>{[true,false].map(part=>{const value=p=>part&&!p.paid?Math.min(p.minimum||t.deposit||1500,p.price):p.price-p.paid
const sum=group.reduce((n,p)=>n+value(p),0)
return <button key={String(part)} type="button" disabled={!group.length||!ref.trim()||!hour||!paymentDay} onClick={()=>{
if(!confirm('Réception de '+money(sum)+' vérifiée sur '+method+' ?'))return
const batch=crypto.randomUUID()
save({...t,people:t.people.map(p=>group.includes(p)?{...p,paid:p.paid+value(p),pending:false,history:[...p.history,{amount:value(p),hour,batch,ref,method,date:paymentDay,verified:true,deposit:value(p)<p.price&&!p.paid}]}:p)},'Versement groupé')}}>{part?'Acomptes et soldes':'Intégralité'} · {money(sum)}</button>})}</details>}
{!d.noSeat&&d.paid>=d.price&&<><Ticket p={{...d,point:d.point||t.place,bus:t.bus,board:t.board,start:t.start,status:label(d)}}/>
{!d.used?<label>Pointage<select value={d.attendance||''} onChange={e=>{let attendance=e.target.value;if(attendance==='Embarqué'&&!confirm('Valider ce billet une seule fois ?'))return;update({attendance,used:attendance==='Embarqué'?new Date().toISOString():null},'Pointage '+attendance)}}><option value="" disabled>Choisir</option>{['Présent','Absent','En retard','Embarqué','Non embarqué'].map(n=><option key={n}>{n}</option>)}</select></label>:<p>Embarqué le {d.used}</p>}</>}
{d.review?.text&&<p>Commentaire archivé · {d.review.text}</p>}
<details><summary>Messages WhatsApp</summary><select value={msg} onChange={e=>M(e.target.value)}>{messages.map((m,i)=><option disabled={!i&&d.paid!==d.price} key={m}>{m}</option>)}</select><a target="_blank" rel="noreferrer" href={'https://wa.me/221'+phone(d)+'?text='+encodeURIComponent('Bonjour '+d.name+', '+msg+' · '+t.bus+' vers '+d.stop+' · Départ le '+when(t.start)+' · Embarquement à '+t.board+' · '+(d.point||t.place)+(msg.includes('Rappel')&&!locked(t,d)?' · Solde '+money(d.price-d.paid)+' avant le '+(d.paid?longDate(deadline(t,d)):when(t.limit)):'')+' · BROM DAROU TRAVEL / UASZ')}>Préparer le message</a></details>
{!d.used&&<><select value={dest} onChange={e=>D(e.target.value)}><option value="">Choisir un autre bus</option>{all.filter(a=>a.id!==t.id&&a.origin===t.origin).map(a=><option disabled={summary(a).free<1} key={a.id} value={a.id}>{a.bus} · {when(a.start)} · {summary(a).free} libres</option>)}</select>
{b&&<p>{fare?'Nouveau tarif '+money(fare)+' · solde '+money(Math.max(0,fare-d.paid))+' · trop-perçu '+money(Math.max(0,d.paid-fare)):'Tarif manquant'}</p>}
<button type="button" disabled={!fare} onClick={()=>{if(confirm('Transférer avec le nouveau tarif de '+money(fare)+' ?'))run({op:'move',id:t.id,person:d.id,rev:t.rev,dest,targetRev:b.rev})}}>Transférer vers un autre bus</button>
<input value={reason} onChange={e=>R(e.target.value)} placeholder="Motif de l’annulation"/>
<button className="danger" type="button" onClick={()=>{if(confirm('Annuler sans remboursement automatique ?'))update({cancel:true,cancelAt:new Date().toISOString(),reason},'Annulation')}}>Annuler la réservation</button></>}</>}
export function Ops({t,person,save}){
const [v,V]=state('')
const slots=seats(t)
function find(id){const p=t.people.find(x=>x.id===id.trim().replace(/^BDT:/,''));if(!p||p.noSeat||p.cancel||p.paid<p.price)return alert('Billet invalide pour ce bus.');if(p.used)return alert('Billet déjà utilisé');person(p)}
return <><Share id={t.id}/><Seat slots={slots}/><label>Numéro de billet<input value={v} onChange={e=>V(e.target.value)}/></label><button type="button" onClick={()=>find(v)}>Vérifier le billet</button>
<label>Scanner un billet avec une photo<input type="file" accept="image/*" capture="environment" onChange={async e=>{try{if(!window.jsQR)await load('/scan.js');const img=await createImageBitmap(e.target.files[0]),el=document.createElement('canvas');el.width=img.width;el.height=img.height;const ctx=el.getContext('2d');ctx.drawImage(img,0,0);find(window.jsQR(ctx.getImageData(0,0,img.width,img.height).data,img.width,img.height).data)}catch{alert('Code illisible. Saisissez le numéro.') }}}/></label>
{t.people.filter(p=>p.cancel).map(p=><article key={p.id}>{p.name} · {label(p)} · {p.cancelAt} · {p.reason}{!!p.paid&&!p.refund&&<button type="button" onClick={()=>{const amount=Number(prompt('Montant déjà remboursé en F CFA (intégral si arrêt dépassé)',String(Math.max(0,p.paid-1500))));if(Number.isInteger(amount)&&amount>0&&amount<=p.paid&&confirm('Le remboursement de '+money(amount)+' a-t-il déjà été réalisé et vérifié ?'))save({...t,people:t.people.map(q=>p===q?{...q,refund:amount,refundAt:new Date().toISOString()}:q)},'Remboursement vérifié')}}>Consigner un remboursement déjà effectué</button>}</article>)}</>}
function load(src){return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=reject;document.head.append(s)})}
export async function excel(rows){
if(!window.fflate)await load('/zip.js')
const {zipSync,strToU8}=window.fflate
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const link=(type,target)=>strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/'+type+'" Target="'+target+'"/></Relationships>')
const xml='<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map(r=>'<row>'+r.map(c=>'<c t="inlineStr"><is><t>'+String(c).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>'
const file=zipSync({'[Content_Types].xml':strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),'_rels/.rels':link('officeDocument','xl/workbook.xml'),'xl/workbook.xml':strToU8('<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="'+rel+'"><sheets><sheet name="Passagers" sheetId="1" r:id="rId1"/></sheets></workbook>'),'xl/_rels/workbook.xml.rels':link('worksheet','worksheets/sheet1.xml'),'xl/worksheets/sheet1.xml':strToU8(xml)})
const a=document.createElement('a');a.download='Passagers.xlsx';a.href=URL.createObjectURL(new Blob([file]));a.click()
}

export function Audit({t}){
return <details><summary>Registre des acceptations · {t.people.length}</summary>{t.people.map(p=><article key={p.id} style={{overflowWrap:'anywhere'}}>
<b style={{color:p.cancel?'#aa2929':p.moves?.length?'#7245a5':p.paid>=p.price?'#105cab':'#9d4800'}}>{p.name} · {p.moves?.length?'Transfert / report · ':''}{label(p)}</b>
{p.owner&&p.code&&<details><summary>Aide · Code oublié</summary><p>Rappelez le {p.owner} et vérifiez les détails du voyage avant de communiquer ce code au réservataire uniquement.</p><code>{p.code}</code></details>}
<p>{t.bus} → {p.stop} · Réf. {p.group||p.id}</p>
{p.policy?<><b style={{color:'#056747'}}>✓ {p.policy} · {p.manual?'Accord recueilli par le responsable':p.collective?'Déclaration collective du réservant':'Acceptation individuelle'}</b><p>{p.booker} · {p.owner} · {new Date(p.accepted).toLocaleString('fr-FR',{timeZone:'UTC'})} Dakar</p></>:<p>Ancienne fiche · {p.accepted||'acceptation non documentée'}</p>}
<p>{money(p.paid)} versés · Solde {money(Math.max(0,p.price-p.paid))} {' · Échéance '+longDate(deadline(t,p))}</p>
{p.pending&&<p>À vérifier · {p.report} · {p.reportAt}</p>}{p.reason}{p.refund>0&&<p>Remboursé · {money(p.refund)}</p>}</article>)}</details>}
