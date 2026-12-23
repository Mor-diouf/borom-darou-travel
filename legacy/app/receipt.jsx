import {useState} from 'react'
import {when} from './common'
import {money} from './model'
export function Recovery({phone,active}){
 const [msg,set]=useState(''),[busy,wait]=useState(false)
 async function recover(){
 if(!/^\d{9}$/.test(phone))return set('Saisissez les 9 chiffres du téléphone du réservataire ci-dessus.')
 wait(true)
 try{
 const r=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'recover',phone})})
 set(r.ok?'Si une réservation est associée à ce numéro, vérifiez WhatsApp. Si rien ne vous parvient, appelez le responsable.':'Réessayez dans quelques minutes ou appelez le responsable.')
 }catch{set('Connexion indisponible. Réessayez plus tard.')}finally{wait(false)}
 }
 return <details className="box"><summary style={{cursor:'pointer',fontWeight:700}}>Code confidentiel oublié ?</summary>
 {active?<><p>Indiquez ci-dessus le numéro du premier passager. Seul ce numéro peut recevoir les codes des dernières réservations.</p><button type="button" disabled={busy} onClick={recover}>{busy?'Demande en cours…':'Recevoir mon code par WhatsApp'}</button></>:<p>Le renvoi automatique par WhatsApp est indisponible. Vérifiez vos téléchargements ou demandez à être rappelé au numéro de la réservation.</p>}
 <p role="status">{msg}</p><a href="tel:+221783097813">Appeler le responsable au 78 309 78 13</a></details>
}
export function Receipt({rows,phone,code,notice}){
 function save(){
 const lines=['BOROM DAROU TRAVEL / UASZ','Reçu de réservation · '+new Date().toLocaleString('fr-FR',{timeZone:'UTC'})+' (Dakar)','Téléphone du réservataire : '+phone,'Code confidentiel : '+code,'Gardez ce document privé. Ce reçu ne garantit pas une place.',...rows.map(p=>['',p.name,p.bus+' · '+when(p.start),[p.point,p.stop].filter(Boolean).join(' → '),p.status,p.seat?'Place attribuée · '+p.seat:p.choice?'Siège demandé · '+p.choice+' (non garanti)':'','Tarif '+money(p.price)+' · Versé '+money(p.paid)].join('\n')),'','Consultez le statut actuel dans Mes billets sur '+location.origin+'/reservation']
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\n')],{type:'text/plain;charset=utf-8'}))
 const a=document.createElement('a');a.href=url;a.download='Recu-Borom-Darou-'+rows[0].id.slice(0,8)+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
 }
 return <section className="box" style={{background:'#fff4df',color:'#162744',borderLeft:'5px solid #ed7900'}}>
 <strong>Important · Conservez votre code confidentiel</strong>
 <p>Copiez ce code ou téléchargez votre reçu avant de quitter cette page. Ce code permet de consulter vos billets et de suivre vos paiements. Ne le partagez avec personne.</p>
 <p style={{overflowWrap:'anywhere',userSelect:'all',fontFamily:'monospace'}}>{code}</p>
 <button type="button" className="primary" onClick={save}>Télécharger mon reçu (.txt)</button>
 <p role="status">{notice}</p></section>
}
