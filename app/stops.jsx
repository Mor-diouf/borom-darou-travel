"use client"
import {MapPin,ArrowUp,ArrowDown,Trash2} from 'lucide-react'
import {boarding,key,money,occupied} from './model'
export function StopPicker({t,r,change}){
 const back=t.origin==='Dakar',id=key(r.stop),city=r.zone||id
 const options=back&&city==='Mbour'?[...boarding(t,city),...(t.stops.some(s=>s.id==='Keur Balla')?['Keur Balla']:[])]:back&&city==='Dakar'?boarding(t,city):[]
 const fare=t.stops.find(s=>s.id===id)?.fare
 return <div className="routePicker">
 <label><span><MapPin size={18}/> {back?'Choisir mon lieu d’embarquement':'Choisir ma destination'}</span>
 <select required value={t.stops.some(s=>s.id===city)?city:''} onChange={e=>{
 const stop=e.target.value
 change({stop,zone:stop,point:back&&['Dakar','Mbour'].includes(stop)?'':boarding(t,stop)[0]})
 }}><option value="">Sélectionner un arrêt</option>
 {t.stops.map(s=><option key={s.id} value={s.id} disabled={!s.fare}>{s.name} · {money(s.fare)}</option>)}</select></label>
 {!!options.length&&<label>Point d’embarquement à {city}
 <select required value={options.includes(r.point)?r.point:''} onChange={e=>change({stop:e.target.value==='Keur Balla'?'Keur Balla':city,zone:city,point:e.target.value})}>
 <option value="">Choisir le point précis</option>{options.map(v=><option key={v} value={v}>{v}{v==='Keur Balla'?' · '+money(t.stops.find(s=>s.id===v).fare):''}</option>)}</select></label>}
 <div>{back?'Destination · Ziguinchor':'Départ · Ziguinchor, '+t.place}{!!fare&&<b>{money(fare)}</b>}</div></div>
}
export function Editor({d,patch}){
 const rows=d.stops
 function replace(i,values){patch('stops',rows.map((s,j)=>j===i?{...s,...values}:s))}
 function move(i,delta){const a=[...rows];a.splice(i+delta,0,...a.splice(i,1));patch('stops',a)}
 return <div>{rows.map((s,i)=>{
 const used=d.people.some(p=>!p.cancel&&key(p.stop)===s.id)
 return <div className="rEdit" key={i}><span>{i+1}</span>
 <input aria-label={'Arrêt '+(i+1)} required pattern=".*[^ ].*" maxLength={70} readOnly={used} value={s.name} onChange={e=>replace(i,{name:e.target.value,id:e.target.value.trim()})}/>
 <input aria-label={'Tarif '+s.name} required type="number" min="1" step="1" value={s.fare||''} onChange={e=>replace(i,{fare:+e.target.value})}/>
 <div><button type="button" aria-label={'Monter '+s.name} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={17}/></button>
 <button type="button" aria-label={'Descendre '+s.name} disabled={i===rows.length-1} onClick={()=>move(i,1)}><ArrowDown size={17}/></button>
 <button type="button" aria-label={'Supprimer '+s.name} disabled={used||rows.length===1} onClick={()=>{if(confirm('Supprimer cet arrêt du voyage ?'))patch('stops',rows.filter((_,j)=>j!==i))}}><Trash2 size={17}/></button></div>
 {used&&<small>Arrêt utilisé · nom protégé</small>}</div>})}
 <button type="button" onClick={()=>patch('stops',[...rows,{id:'',name:'',fare:8000}])}>+ Ajouter un arrêt</button></div>
}
export function Breakdown({t}){
 const back=t.origin==='Dakar',live=t.people.filter(occupied)
 return <details><summary>Passagers par arrêt · {live.length} places validées</summary>
 {t.stops.flatMap(s=>(back?boarding(t,s.id):[s.name]).map(v=><div key={s.id+v} className="row"><span>{back&&v!==s.id?s.name+' · ':''}{v}</span><b>{live.filter(p=>key(p.stop)===s.id&&(!back||p.point===v)).length}</b></div>))}
 {live.filter(p=>!t.stops.some(s=>s.id===key(p.stop)&&(!back||boarding(t,s.id).includes(p.point)))).map(p=><p key={p.id}>Ancienne fiche · {p.name} · {p.point} → {p.stop}</p>)}</details>
}
