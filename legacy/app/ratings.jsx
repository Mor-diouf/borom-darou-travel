"use client"
import {useState,useEffect} from 'react'
import {longDate,rating} from './model'
const words=['','Très mauvais','Acceptable','À améliorer','Bien','Excellent']
const tokenKey='bdt.anonymousVote.v1',doneKey=tokenKey+'.sent'
async function ballot(){
 const read=()=>{
  if(!localStorage.getItem(tokenKey))localStorage.setItem(tokenKey,crypto.randomUUID())
  return localStorage.getItem(tokenKey)
 }
 return navigator.locks? navigator.locks.request(tokenKey,read):read()
}
export function Notes(){
 const [n,set]=useState(0),[busy,B]=useState(false),[done,D]=useState(false),[error,E]=useState(false)
 useEffect(()=>{
  const sync=()=>{try{if(localStorage.getItem(doneKey)){D('previous');set(0)}}catch{}}
  sync()
  window.addEventListener('storage',sync)
  window.addEventListener('pageshow',sync)
  return ()=>{window.removeEventListener('storage',sync);window.removeEventListener('pageshow',sync)}
 },[])
 async function submit(){
 const score=n
 if(!score||busy||done)return
 B(true);E(false)
 try{
 const token=await ballot()
 const r=await fetch('/api/portal',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'stars',score,token})})
 if(!r.ok)throw Error()
 const result=await r.json()
 if(result.duplicate)set(0)
 D(result.duplicate?'previous':'sent')
 try{localStorage.setItem(doneKey,'1')}catch{}
 }catch{E(true)}finally{B(false)}
 }
 return <section className="rbase"><h3>Qu’avez-vous pensé de la qualité de votre voyage avec BOROM DAROU TRAVEL ?</h3>
 <div className="fiveStars">{words.slice(1).map((w,k)=><button type="button" key={w} title={w} aria-label={(k+1)+' sur 5 • '+w} aria-pressed={k+1===n} disabled={busy||done} onClick={()=>{set(k+1);E(false)}} style={{color:k<n?'#cd7600':'#718399',opacity:1}}>{k<n?'★':'☆'}</button>)}</div>
 <p role="status">{done==='previous'?'Une note a déjà été enregistrée depuis ce navigateur.':done?words[n]+' · Merci pour votre note !':n?words[n]+' · '+n+'/5':'Choisissez de 1 à 5 étoiles.'}</p>
 {error&&<p role="alert">Enregistrement impossible. Vérifiez la connexion et autorisez le stockage du site dans votre navigateur.</p>}
 {!done&&<button type="button" className="primary" disabled={!n||busy} onClick={submit}>{busy?'Enregistrement…':'Valider ma note'}</button>}</section>
}
export function Stats({t,all}){
 const stats=trips=>{
 const votes=trips.flatMap(x=>x.people.filter(p=>p.used&&!p.cancel).map(p=>rating(p.review))).filter(Boolean)
 return votes.length?(votes.reduce((a,b)=>a+b,0)/votes.length).toFixed(1)+' / 5 · '+votes.length+' note(s)':'Aucune note'
 }
 return <details><summary>Évaluations · {t.bus} · {stats([t])}</summary><p>Voyage du {longDate(t.start)} · {stats(all.filter(a=>a.start===t.start&&a.origin===t.origin))}</p>
 {t.people.filter(p=>p.review?.text).map(p=><p key={p.id}>Commentaire archivé · {p.name} · {p.review.text}</p>)}</details>
}
