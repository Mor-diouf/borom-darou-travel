"use client"
import {Notes} from './ratings'
import {longDate} from './model'
import {Rules} from './rules'
import Commitments from './commitments'
import {useState} from 'react'
import Advantages from './advantages'
import qr from './qr.mjs'
import {terms,money} from './model'
export function Asset({logo=false}){
const path=logo?'M55 152L68 96H156L62 85L161 30Q176 26 204 33L213 41L220 40L222 53H217L214 46L219 81L254 82Q238 51 255 45Q284 40 263 82Q336 110 230 144L207 153L276 165L225 169L224 176H119L120 169L70 165L120 159L129 151Z':'M393 681Q394 625 442 630Q451 592 511 587Q594 573 624 581L817 672Q828 679 827 808L796 821Q795 845 781 842L748 841L743 834L674 845Q672 873 651 870L643 856L511 853Q506 879 472 866L465 852L419 848Q411 841 417 780L436 645L415 640L406 655L404 681Z'
return <svg className={logo?'logo':'coach'} viewBox={logo?'48 22 252 160':'388 575 444 301'} aria-label={logo?'BD Travel':'Autocar BDT'}><defs><clipPath id={logo?'brand':'vehicle'}><path d={path}/></clipPath></defs><image href="/identite.webp" width="871" height="1080" clipPath={logo?'url(#brand)':'url(#vehicle)'}/></svg>
}
export function QR({value}){const q=qr(0,'M');q.addData(value);q.make();return <a className="qr" download="BDT.gif" href={q.createDataURL(7)}><img alt="Code QR" width="145" src={q.createDataURL(7)}/>Télécharger le code QR</a>}
export function Share({id}){
const url=location.origin+(id?'/reservation?v='+id:'/')
const [msg,M]=useState('')
return <details><summary>Partager le site</summary><p>{url}</p><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);M('Lien copié')}catch{prompt('Copiez le lien',url)}}}>Copier le lien</button> {msg}
<a target="_blank" rel="noreferrer" href={'https://wa.me/?text='+encodeURIComponent('BROM DAROU TRAVEL / UASZ '+url)}>Partager sur WhatsApp</a><QR value={url}/></details>}
export const when=longDate
export function Ticket({p}){
return <section className="ticket"><Asset logo/><h2>BROM DAROU TRAVEL / UASZ</h2><p>Billet individuel · {p.id}</p><h2>{p.name}</h2><p>{p.bus} · Place {p.seat} · {p.destination==='Ziguinchor'?'Ziguinchor':p.stop}</p><p>Embarquement à {p.board} · {p.point}</p><p>Départ le {when(p.start)}</p><p>{p.status} · Versé {money(p.paid)} · Solde {money(p.price-p.paid)}</p><QR value={'BDT:'+p.id}/><button type="button" onClick={e=>{const el=e.currentTarget.closest('section');el.classList.add('printing');window.print();el.classList.remove('printing')}}>Imprimer / Enregistrer en PDF</button></section>}
export function Info({data,refresh}){
const {cfg:c,comments,avg,count}=data
const [i,I]=useState(typeof window!=='undefined'&&new URLSearchParams(location.search).get('tab')==='conditions'?3:typeof window!=='undefined'&&new URLSearchParams(location.search).get('tab')==='notes'?4:0)
return <section className="box"><div className="infoTabs">{['Identification du responsable','Nos engagements','Avantages','Nos Conditions','Notes'].map((v,k)=><button key={k} className={k===i?'primary':''} onClick={()=>I(k)}>{v}</button>)}</div>
{!i&&<div className="identity"><Asset logo/><h2>Identification du responsable</h2><div className="portrait">{c.photo!==''&&<img style={{objectPosition:'50% '+(c.y??35)+'%',transform:'scale('+(c.zoom||1)+')'}} src={c.photo||'/thierno.webp'}/>}</div>
{Object.entries({'Nom':'DIOP','Prénom':'Mame Thierno','Fonction':'Responsable de BROM DAROU TRAVEL','Lieu':'Université Assane Seck de Ziguinchor','Métier':'Étudiant en Master','Filière':'Histoire et Civilisations'}).map(([k,v])=><div key={k}><strong>{k}</strong> {v}</div>)}
<p style={{clear:'both'}}>📍 Résidence — Kénia, à côté du CEM · Ville — Mbour</p>
{c.map&&<a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(c.map)}>Point de rencontre</a>}
<a href="tel:+221783097813">📞 Appeler le responsable · 78 309 78 13</a>
<a href={'https://wa.me/221783097813?text='+encodeURIComponent('Bonjour, Monsieur Diop. Je souhaite obtenir des renseignements concernant les caravanes de BROM DAROU TRAVEL / UASZ.')}>💬 Contacter sur WhatsApp</a>
<a href="https://chat.whatsapp.com/GtNgFIo7vUW3gCrK66Nh8S">👥 Rejoindre notre groupe WhatsApp</a></div>}
{i===1&&<Commitments trips={data.trips} text={c.intro}/>}
{i===2&&<Advantages trips={data.trips}>{c.perks&&<p className="prose">{c.perks}</p>}{c.image?.startsWith('https://')&&<img width="100%" src={c.image}/>}{c.video?.startsWith('https://')&&<video controls width="100%" src={c.video}/>}</Advantages>}
{i===3&&<Rules/>}
{i===4&&<Notes/>}</section>}
