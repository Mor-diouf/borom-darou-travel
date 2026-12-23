"use client"
import {Stats} from '../ratings'
import {longDate,deadline,locked,stamp} from '../model'
import {StopPicker,Editor,Breakdown} from '../stops'
import {key,order,terminal,boarding} from '../model'
import {Consent} from '../rules'
import {policy} from '../model'
import {Audit} from '../manage'
import {Asset} from '../common'
import {Settings,Finance,Ops,Actions,excel} from '../manage'
import Access from './access'
import {Center} from '../center'
import {expired,label,points} from '../model'
import {useState,useEffect} from 'react'
import {BusFront,CalendarDays,Clock,Users,CheckCircle2,Wallet,Hourglass,Plus,Search,Download,Bell,Pencil,ArrowRight,MapPin,ChevronDown,Ellipsis,Printer,Ticket,Armchair} from 'lucide-react'
import {route,check,price,status,summary,pay,phone} from '../model'
const money=(n:number)=>n.toLocaleString('fr-FR')+' F CFA'
const date=longDate
const blank=()=>route({format:2,origin:'Ziguinchor',bus:'Bus 1',cap:50,start:'',limit:'',people:[],stops:[],grids:{}},'Ziguinchor')
const today=()=>new Date().toISOString().slice(0,10)
const digits=(s:string)=>s.replace(/\D/g,'')
export default function Home(){
const [all,set]=useState<any[]>([]),[id,select]=useState(''),[mode,show]=useState(''),[d,edit]=useState<any>({}),[q,search]=useState(''),[filter,filterBy]=useState(''),[stop,byStop]=useState(''),[err,error]=useState(''),[busy,lock]=useState(false),[ready,loaded]=useState(false)
const [denied,deny]=useState(false)
const [data,update]=useState<any>({}),[point,pt]=useState('')
useEffect(()=>{let last=Date.now();const touch=()=>{last=Date.now()};document.addEventListener('pointerdown',touch);document.addEventListener('keydown',touch);const timer=setInterval(()=>{if(Date.now()-last>900000)location.replace('/signout-with-chatgpt?return_to=%2F')},10000);return()=>{clearInterval(timer);document.removeEventListener('pointerdown',touch);document.removeEventListener('keydown',touch)}},[])
useEffect(()=>{let live=true;async function refresh(){try{const res=await fetch('/api/trips',{cache:'no-store'});if(res.status===403||res.status===401){deny(true);set([]);return}const a=await res.json() as any;if(!a.trips)throw Error();if(live){update(a);set(a.trips);loaded(true)}}catch{if(live)error('Connexion interrompue. Rechargez la page.')}}if(!mode)refresh();const resume=()=>{if(!mode)refresh()};window.addEventListener('pageshow',resume);window.addEventListener('focus',resume);const interval=setInterval(()=>{if(!mode||mode==='center')refresh()},8000);return()=>{window.removeEventListener('pageshow',resume);window.removeEventListener('focus',resume);live=false;clearInterval(interval)}},[mode])
if(denied)return <Access/>
if(!ready)return <main>{err||'Chargement des caravanes…'}</main>
const t=all.find(x=>x.id===id)||all[0]||blank(),stats=summary(t),active=t.people.filter((p:any)=>!p.cancel&&!expired(p)),bad=(p:any)=>!p.legacyRoute&&!t.stops.some((s:any)=>s.id===key(p.stop))
const ps:any[]=[...active].sort((a,b)=>order(t,a)-order(t,b))
const list=ps.filter(p=>(!stop||stop===key(p.stop))&&(!point||point===(p.point||t.place))&&(!filter||filter===status(t,p)||filter===label(p)||(filter==='Solde'&&p.paid<p.price)||(filter==='Demandes'&&p.pending))&&(!q||p.name.toLowerCase().includes(q.toLowerCase())||digits(q)&&digits(p.phone).includes(digits(q))))
function open(m='',obj:any={}){error('');edit(structuredClone(obj));show(m)}
function reset(){pt('');search('');filterBy('');byStop('')}
function patch(k:string,v:any){edit({...d,[k]:v})}
function create(){
const x=blank()
open('trip',{...route(x,'Ziguinchor'),id:crypto.randomUUID()})
}
async function save(x:any,action='Modification du voyage'){
const entries=x.people.filter((p:any)=>t.id===x.id&&t.people.some((a:any)=>a.id===p.id&&a.history.length+1===p.history.length)).map((p:any)=>p.id)
return run({op:'save',trip:x,id:x.id,action,basePayments:entries.length?entries:null})}
async function run(x:any){
if(busy)return
lock(true)
try{
const submitRequest=()=>fetch('/api/trips',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)})
let r=await submitRequest()
if(r.status===409&&x.basePayments&&(await r.clone().json() as any).message?.startsWith('Données modifiées'))r=await submitRequest()
const result=await r.json() as any
if(r.status===403){deny(true);set([]);return}
if(!r.ok){if(mode!=='center')fetch('/api/trips').then(r=>r.json()).then((a:any)=>{if(a.trips)update(a)});return error(result.message)}
if(result.warning)alert(result.warning)
const next=await (await fetch('/api/trips')).json() as any
set(next.trips);update(next);if(x.id)select(x.id);reset();open()
}catch{error('Enregistrement impossible. Vérifiez votre connexion.')}finally{lock(false)}
}
function removeTrip(a:any){
 const count=a.people.filter((p:any)=>!p.cancel&&!expired(p)).length
 const message=[a.bus+' · '+a.origin+' · '+date(a.start),count+' inscription(s) active(s) · '+money(summary(a).total)+' encaissés','Retirer ce voyage du site et le placer dans la corbeille ?','Les billets et paiements seront suspendus. Aucun remboursement ni message automatique.'].join('\n')
 if(confirm(message))run({op:'removeTrip',id:a.id,rev:a.rev})
}
function submit(e:any){
e.preventDefault()
if(mode==='trip')return save({...d,minutes:5})
if(mode!=='person')return
if(!d.name.trim()||!/^(221)?[0-9]{9}$/.test(digits(d.phone)))return error('Vérifiez le nom et le téléphone sénégalais.')
if(!d.stop||bad(d)||!price(t,d))return error('Choisissez un arrêt avec un tarif renseigné.')
if(d.paid&&d.stop!==t.people.find((p:any)=>p.id===d.id)?.stop&&!confirm('Conserver le tarif déjà enregistré pour cette nouvelle destination ?'))return
const {amount,method,ref,when,hour,verified,...rest}=d
let p={...rest,point:d.point||t.place,...(!t.people.some((a:any)=>a.id===d.id)?{policy}:{}),method,price:price(t,d)};if(!p.paid&&!p.until&&!p.wait)p.until=Date.now()+300000
if(amount&&(!hour||!when))return error('Indiquez la date et l’heure réelles du versement à Dakar.')
if(amount&&!ref?.trim())return error('Renseignez la référence réelle du versement vérifié.')
if(amount)try{p=pay(t,p,{amount,method,ref,hour,verified,date:when,deposit:amount<due})}catch(e:any){return error(e.message)}
save({...t,people:[...t.people.filter((a:any)=>a.id!==p.id),p]})
}
function person(p:any={id:crypto.randomUUID(),name:'',phone:'',stop:'',paid:0,history:[]}){
if(!t.id)return create()
open('person',{...p,amount:0,when:today(),verified:false,method:p.method||'Wave',ref:p.report||''})}
function field(label:string,k:string,type='text'){return <label>{label}<input required={k!=='ref'} type={type} max={type==='date'?today():undefined} min={type==='number'?1:undefined} value={d[k]??''} onChange={e=>patch(k,type==='number'?+e.target.value:e.target.value)}/></label>}
const info=t.id?t.bus+' · '+t.origin+' – '+terminal(t)+' · Départ le '+date(t.start)+' · Embarquement à '+t.board+' · '+t.place:''
function link(p:any,remind=false){
const message='Bonjour '+p.name+', '+(remind?'merci de régler '+money(Math.max(0,price(t,p)-p.paid))+' avant le '+(p.paid?longDate(deadline(t,p)):date(t.limit))+'. Si vous avez déjà payé, transmettez votre référence.':'votre place est confirmée.')+' Destination : '+(t.origin==='Dakar'?'Ziguinchor':p.stop)+'. '+info+'. BROM DAROU TRAVEL / UASZ'
return 'https://wa.me/221'+phone(p)+'?text='+encodeURIComponent(message)}
function csv(kind='csv'){
const rows=[['Bus','Origine','Départ','Embarquement','Lieu','Nom','Téléphone','Destination','Tarif F CFA','Versé F CFA','Solde F CFA','Réservation'],...list.map(p=>[t.bus,t.origin,date(t.start),t.board,p.point||t.place,p.name,p.phone,!p.legacyRoute&&t.origin==='Dakar'?'Ziguinchor':p.stop,price(t,p),p.paid,price(t,p)-p.paid,label(p)])]
if(kind!=='csv')return excel(kind==='driver'?rows.map(r=>r.slice(0,8)):rows);const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\n')],{type:'text/csv'}));a.download=t.bus+'-'+t.start.slice(0,10)+'.csv';a.click()}
const reminders=ps.filter(p=>!locked(t,p)&&(p.paid||Date.parse(t.limit+"Z")>Date.now())&&!p.wait&&!p.pending&&!p.noSeat&&!bad(p)&&p.paid<price(t,p))
const due=mode==='person'?price(t,d)-d.paid:0
return <><header><div className="bar"><strong><Asset logo/><div>BROM DAROU <em>TRAVEL</em> / UASZ<sub>Plateforme de gestion des caravanes étudiantes</sub></div></strong><nav><button className="active" onClick={()=>open('choose')}><BusFront/>Voyages</button><button onClick={()=>t.id?open('trip',t):create()}><MapPin/>Tarifs</button><button onClick={()=>open('alerts')}><Bell/>Rappels <small>{reminders.length}</small></button></nav></div></header>
<main>
<div className="flex wrap toolbar"><button onClick={()=>open('center')}><Bell/>Notifications <small>{data.unread}</small></button><a href="/">Accueil public</a><button onClick={()=>open('settings')}>Information et journal</button>{t.id&&<><button onClick={()=>open('finance')}>Finances</button><button onClick={()=>open('ops')}>Sièges, billets et partage</button></>}<a target="_top" href="/signout-with-chatgpt?return_to=%2F">Déconnexion</a></div>
<section className="intro"><div><b>BROM DAROU TRAVEL / UASZ</b><h1>Caravanes étudiantes</h1><div className="flex"><button className="primary" onClick={create}><Plus/>Nouveau voyage</button><button className="navy" onClick={()=>person()} disabled={!t.id}><Plus/>Ajouter un passager</button></div></div><Asset/></section>
{data.anonymous?.count>0&&<p className="panel">Notes anonymes · {data.anonymous.avg.toFixed(1).replace(".",",")} / 5 · {data.anonymous.count} avis</p>}{!t.id?<section className="panel empty"><h2>Organisez votre première caravane</h2><p>Choisissez « Nouveau voyage » pour définir le bus, le trajet et les tarifs avant les inscriptions.</p></section>:<>
 {active.some((p:any)=>p.noSeat)&&<div className="warning"><b>Paiement reçu sans place · transfert ou remboursement à traiter</b>{active.filter((p:any)=>p.noSeat).map((p:any)=><button key={p.id} onClick={()=>person(p)}>{p.name} · {money(p.paid)}</button>)}</div>}
<section className="trip"><div className="row"><button className="heading" onClick={()=>open('choose')}>{t.bus} · {t.origin} <ArrowRight/> {terminal(t)}<ChevronDown/></button><button onClick={()=>open('trip',t)}><Pencil/>Modifier le voyage</button></div>
<p>{t.published?'Publication autorisée':'Privé · cochez la publication dans Modifier le voyage pour ouvrir les inscriptions.'}</p>
{stats.free>0&&ps.some(p=>p.wait)&&<button onClick={()=>person(ps.filter(p=>p.wait).sort((a,b)=>a.accepted.localeCompare(b.accepted))[0])}>Place libre · contacter le prochain passager en attente</button>}<div className="flex times"><span><CalendarDays/>Départ le {date(t.start)}</span><span><Clock/>Embarquement à {t.board}</span><span><MapPin/>{t.place}</span><span>Inscriptions jusqu’au {date(t.limit)}</span><span>Rassemblement · {stamp(t,2)}</span><span>Solde · {stamp(t)}</span></div></section>
<Stats t={t} all={all}/><Breakdown t={t}/><Audit t={t}/><div className="stats">{[[Users,'Capacité',t.cap],[CheckCircle2,'Places confirmées',stats.confirmed],[Ticket,'Acomptes actifs',stats.held],[Armchair,'Disponibles',stats.free],[Wallet,'Total encaissé',money(stats.total)],[Hourglass,'Acomptes reçus',money(stats.deposits)]].map(([Icon,label,n]:any,i)=><div key={i}><i className={'c'+i%4}><Icon/></i><div>{label}<strong>{n}</strong></div></div>)}</div>
<section className="panel"><div className="row"><h2>Passagers <small>{list.length}</small></h2><div className="flex"><button onClick={()=>open('trip',t)}>Modifier les tarifs</button><button onClick={()=>open('export')}><Download/>Exporter</button></div></div>
{ps.some(bad)&&<p role="alert">Des destinations sont incompatibles avec ce trajet. Ouvrez les fiches signalées pour les corriger.</p>}
<div className="filters"><label className="search"><Search/><input placeholder="Rechercher par nom ou numéro" value={q} onChange={e=>search(e.target.value)}/></label><select aria-label="Arrêt" value={stop} onChange={e=>byStop(e.target.value)}><option value="">Tous les arrêts</option>{t.stops.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</select><select aria-label="Statut" value={filter} onChange={e=>filterBy(e.target.value)}><option value="">Tous les statuts</option><option>Places confirmées</option><option>Acompte</option><option>Non payé</option><option>En attente de paiement</option><option value="Demandes">Paiement à vérifier</option><option>Paiement du solde suspendu</option><option value="Solde">Solde restant</option><option>Liste d’attente</option></select><select value={point} onChange={e=>pt(e.target.value)}><option value="">Tous les lieux</option>{Array.from(new Set<string>([...t.stops.flatMap((s:any)=>boarding(t,s.id)),...ps.map(p=>p.point||t.place)])).map(v=><option key={v}>{v}</option>)}</select></div>
<div className="grid head">{['Passager','Téléphone','Destination','Tarif','Solde','Statut',''].map(s=><span key={s}>{s}</span>)}</div>
{list.map((p,i)=><button key={p.id} className="grid person" onClick={()=>person(p)}><b><i className={'c'+i%4}>{p.name.trim().split(/\s+/).map((v:string)=>v[0]).slice(0,2)}</i>{p.name}</b><span>{p.phone}</span><span>{bad(p)?'⚠ À corriger · ':''}{t.origin==='Dakar'?p.point:p.stop}</span><span>{money(price(t,p))}</span><span>{money(Math.max(0,price(t,p)-p.paid))}</span><span className={p.wait?'':p.paid?'tag '+(status(t,p)==='Acompte'?'s2':'s3'):p.pending?'tag s1':'tag s0'}>{label(p)}</span><Ellipsis/></button>)}
{!list.length&&<p>Aucun passager à afficher.</p>}</section>
<details><summary>Réservations expirées ({t.people.filter((p:any)=>expired(p)).length})</summary>{t.people.filter((p:any)=>expired(p)).map((p:any)=><button key={p.id} onClick={()=>person(p)}>{p.name} · {p.phone} · {new Date(p.until).toLocaleString('fr-FR',{timeZone:'UTC'})}</button>)}</details>
{t.people.some((p:any)=>p.cancel)&&<details><summary>Historique des inscriptions annulées</summary>{t.people.filter((p:any)=>p.cancel).map((p:any)=><p key={p.id}>{p.name} · {p.stop} · {money(p.paid)} reçus {p.history.map((h:any)=>[h.date,h.method,h.ref].join(' ')).join(' / ')}</p>)}</details>}</>}
{err&&!mode&&<p role="alert">{err}</p>}</main><footer>BROM DAROU TRAVEL / UASZ</footer>
{mode&&<div className="overlay" onClick={e=>{if(e.target===e.currentTarget&&!busy)open()}}><form role="dialog" onSubmit={submit}><div className="row"><h2>{({center:'Notifications',ops:'Gestion du bus',finance:'Finances',settings:'Informations et journal',trip:d.rev?'Voyage et tarifs':'Nouveau voyage',person:'Fiche passager',choose:'Mes voyages',export:'Liste des passagers',alerts:'Rappels WhatsApp'} as any)[mode]}</h2><button type="button" onClick={()=>open()} disabled={busy}>✕</button></div>
{mode==='center'&&<Center data={data} run={run}/>}{mode==='settings'&&<Settings data={data} run={run}/>}{mode==='finance'&&<Finance t={t} all={all}/>}{mode==='ops'&&<Ops t={t} person={person} save={save}/>}
 {mode==='choose'&&<><button className="primary" type="button" onClick={create}>Nouveau voyage</button>
{all.map(a=><div className="busChoice" key={a.id}><button type="button" onClick={()=>{select(a.id);reset();open()}}><b>{a.bus} · {a.origin} → {terminal(a)}</b><br/>{date(a.start)} · {Date.parse(a.start+'Z')<=Date.now()?'Voyage passé':summary(a).free+' places libres'}</button>
<button className="danger" disabled={busy} type="button" onClick={()=>removeTrip(a)}>Supprimer le voyage</button></div>)}
{!!data.trash?.length&&<details><summary>Corbeille ({data.trash.length})</summary><p>Les voyages restaurés restent privés jusqu’à leur publication.</p>{data.trash.map((a:any)=><div className="busChoice" key={a.id}>{a.bus} · {a.origin} · {date(a.start)}<button type="button" disabled={busy} onClick={()=>run({op:'restoreTrip',id:a.id,rev:a.rev})}>Restaurer</button></div>)}</details>}</>}
{mode==='export'&&<><p>{info}</p><p>{list.length} passager(s) selon les filtres actuels.</p><button type="button" onClick={()=>csv()}><Download/>Télécharger le fichier CSV</button><button type="button" onClick={()=>csv('xlsx')}>Excel</button><button type="button" onClick={()=>csv('driver')}>Excel chauffeur sans montants</button><button type="button" onClick={()=>window.print()}><Printer/>Imprimer ou enregistrer en PDF</button></>}
{mode==='alerts'&&<>{!reminders.length?'Aucun rappel nécessaire.':<><p>Échéances individuelles en heure de Dakar. Confirmez chaque envoi dans WhatsApp.</p>{reminders.map(p=><a key={p.id} target="_blank" rel="noreferrer" href={link(p,true)}>{p.name} · {money(Math.max(0,price(t,p)-p.paid))}</a>)}</>}</>}
{mode==='trip'&&<>
<label>Sens du trajet<select value={d.origin} onChange={e=>{const o=e.target.value;const x=route(d,o);if(!d.people.some((p:any)=>!p.cancel))edit(x);else alert('Créez un autre voyage pour inverser un trajet avec des passagers inscrits.')}}><option value="Ziguinchor">Ziguinchor – Mbour – Dakar</option><option value="Dakar">Dakar – Mbour – Ziguinchor</option></select></label>
<div className="pair">{field('Bus','bus')}{field('Nombre de places','cap','number')}</div>{field('Heure d’embarquement','board','time')}{field('Lieu de départ','place')}{field('Départ effectif (heure de Dakar)','start','datetime-local')}{field('Limite de confirmation','limit','datetime-local')}
<label className="flex"><input type="checkbox" checked={!!d.published} onChange={e=>patch('published',e.target.checked)}/>Autoriser la publication du voyage jusqu’à la limite</label>
<b>Tarifs depuis {d.origin} en F CFA</b><p>Les tarifs des inscrits sont conservés. Renseignez le prix avant toute nouvelle inscription à cet arrêt.</p>
<Editor d={d} patch={patch}/></>}
{mode==='person'&&<><p>{info}</p>{field('Nom complet','name')}{field('Téléphone','phone','tel')}{d.legacyRoute?<p>Trajet d’origine · {d.point||t.place} → {d.stop}</p>:<StopPicker t={t} r={d} change={(v:any)=>edit({...d,...v,price:d.paid?d.price:0,amount:0,verified:false})}/>}
{d.stop&&bad(d)&&<p role="alert">Ancien arrêt incompatible · {d.stop}</p>}
{d.stop&&!bad(d)&&<><b>Tarif {money(price(t,d))} · Versé {money(d.paid)} · Solde {money(Math.max(0,due))}</b><p>{status(t,d)||'Aucune place réservée'}{d.paid>0?' · Tarif initial conservé':''}</p></>}
{d.history.map((h:any,i:number)=><p key={i}>{h.date||'Date non renseignée'} · {h.method} · {money(h.amount)} · {h.ref||'Sans référence'}</p>)}
{!t.people.some((a:any)=>a.id===d.id)&&<Consent admin accept={!!d.consent} set={(v:boolean)=>patch('consent',v)} group={false} agree={false} confirmGroup={()=>{}}/>}
<p>Tout acompte de {money(d.minimum||t.deposit||1500)} versé dans le cadre de la réservation est non remboursable en cas d’annulation.</p>
{!d.noSeat&&due>0&&!bad(d)&&<label>Versement à enregistrer<select value={d.amount} onChange={e=>edit({...d,amount:+e.target.value,verified:false})}><option value="0">Aucun nouveau versement</option>{!d.paid&&due>(d.minimum||t.deposit||1500)&&<option value={d.minimum||t.deposit||1500}>Acompte · {money(d.minimum||t.deposit||1500)}</option>}<option value={due}>Règlement intégral · {money(Math.max(0,due))}</option></select></label>}
{!!d.amount&&<><b>Solde après validation · {money(due-d.amount)}</b><label>Moyen de paiement<select value={d.method} onChange={e=>patch('method',e.target.value)}><option>Wave</option><option>Orange Money</option><option>Mixx by Yas</option></select></label>{field('Date de paiement','when','date')}{field('Heure de paiement (Dakar)','hour','time')}{field('Référence de transaction','ref')}<label className="flex"><input type="checkbox" required checked={d.verified} onChange={e=>patch('verified',e.target.checked)}/>J’ai vérifié la réception de {money(d.amount)} sur {d.method}.</label></>}
{!d.noSeat&&d.paid&&due===0&&!bad(d)?<a href={link(d)} target="_blank" rel="noreferrer">Préparer la confirmation WhatsApp</a>:null}
{t.people.some((p:any)=>p.id===d.id)&&<Actions d={d} t={t} all={all} save={save} run={run}/>}</>}
{err&&<p role="alert">{err}</p>}{['trip','person'].includes(mode)&&<button disabled={busy||mode==='person'&&!t.people.some((a:any)=>a.id===d.id)&&!d.consent} className="primary">{busy?'Enregistrement…':'Enregistrer'}</button>}</form></div>}</>}
