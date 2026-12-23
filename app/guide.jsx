"use client"
import {useState,useEffect} from 'react'
export const waveUrl='https://pay.wave.com/m/M_sn_HNTvXpSfHYsb/c/sn/'
const services=['Wave','Orange Money','Mixx by Yas']
const fields=['waveNumber','orangeNumber','mixxNumber']
const money=n=>n.toLocaleString('fr-FR')+' F CFA'
export function Payment({cfg={},method='Wave',amount,practice=false}){
 const [msg,set]=useState('')
 if(method==='Wave')return <div className="bdpay">
 {amount>0&&<p>Montant à saisir dans Wave · <strong>{money(amount)}</strong></p>}
 {practice?<strong>Simulation Wave · Aucun paiement réel</strong>:amount>0?<a className="waveCheckout" href={waveUrl} target="_blank" rel="noopener noreferrer">Payer avec Wave ↗</a>:<p>Choisissez Wave dans le formulaire pour afficher le bouton « Payer avec Wave ».</p>}
 {!practice&&<p>Vérifiez le bénéficiaire, le montant et que les frais affichés sont de 0 F CFA avant de confirmer. Revenez ensuite dans « Mes billets » pour signaler la référence du paiement.</p>}</div>
 const num=practice?'DEMO-000':cfg[fields[services.indexOf(method)]]||''
 async function copy(){try{await navigator.clipboard.writeText(num);set(practice?'Numéro fictif copié. Aucun transfert à faire.':'Numéro '+method+' copié avec succès. Ouvrez votre application '+method+' pour effectuer le paiement.')}catch{set('Sélectionnez le numéro ci-dessus et choisissez Copier.')}}
 return <div className="bdpay">{amount>0&&<p>À régler · <strong>{money(amount)}</strong></p>}
 {num?<><strong style={{userSelect:'all'}}>{num}</strong> <button type="button" onClick={copy}>Copier le numéro {method}{practice?' fictif':''}</button><div role="status">{msg}</div></>:<p>Numéro {method} non renseigné. Demandez-le au responsable avant de payer.</p>}
 {!practice&&<p>Confirmez le numéro et le nom du bénéficiaire avec le responsable. Ne partagez jamais votre code secret.</p>}</div>
}
export function Legend(){return <div className="bdlegend">{[['#15734c','Libre'],['#0064ad','Acompte validé'],['#b22632','Payée'],['#7852a6','Demandée, encore libre']].map(([color,text])=><span key={text}><i style={{background:color}}/>{text}</span>)}</div>}
export function Plan({slots,pick,change,others=[],requests=[]}){
return <><div className="bdplan">{slots.map((s,i)=>{
const n=i+1,chosen=n===pick, taken=others.includes(n), pending=requests.includes(n)&&s==='Disponible'
const info=chosen?'Votre choix':taken?'Déjà choisie dans ce groupe':pending?'Demandée, encore libre':s
return <button key={n} type="button" disabled={taken||s!=='Disponible'} aria-label={'Siège '+n+' · '+info} aria-pressed={chosen} data-s={s} data-p={pending} onClick={()=>change(chosen?0:n)}>{n}{chosen?' ✓':taken?' •':''}</button>})}</div><Legend/><small>Deux places côte à côte sur le plan sont indicatives. Sans choix, attribution automatique. La priorité dépend de l’heure du premier versement vérifié.</small></>
}
const statuses=[
['En attente de paiement / Non payé','Aucun paiement validé. Une demande seule ne bloque pas le siège.'],
['Paiement à vérifier','La référence a été déclarée. Attendez le contrôle du responsable, sans renvoyer d’argent.'],
['Acompte confirmé','La place est confirmée. Le solde reste dû.'],
['Payé · Confirmé','Le tarif complet est validé. Le billet individuel est disponible.'],
['Réservation expirée','Le délai est écoulé. Signalez tout versement déjà fait avant de recommencer.'],
['Liste d’attente','Le bus manque de places pour votre demande. Ne versez rien avant instruction.'],
['Montant insuffisant','Le seuil de confirmation n’est pas atteint. Faites vérifier le montant.'],
['Paiement reçu · sans place','Contactez le responsable pour un transfert ou un remboursement. Ne repayez pas.'],
['Annulé / Remboursé','La réservation est inactive. Seul le second statut indique un remboursement enregistré.']]
const faq=[
['Comment réserver une place ?','Ouvrez Réserver ma place, choisissez le bus et remplissez une fiche. Enregistrez-la et conservez le code.'],
['Puis-je réserver pour plusieurs amis ?','Oui, jusqu’à cinq voyageurs au total par réservataire pour le même départ. Indiquez chaque nom séparément.'],
['Puis-je choisir ma place ?','Oui. Ouvrez « Choisir ma place » dans la fiche du passager. Le premier versement vérifié, acompte ou paiement intégral, a priorité selon la date et l’heure du paiement. À heure égale, la première validation l’emporte. Dans « Mes billets », chaque passager peut choisir une autre place libre sans frais avant le départ. Consultez Mes billets pour connaître votre numéro.'],
['Puis-je voyager à côté de mon ami ?','Choisissez deux sièges voisins dans les fiches des passagers. Leur proximité réelle dépend du bus.'],
['Comment payer par Wave ?','Après avoir accepté les conditions, choisissez Wave et appuyez sur « Payer avec Wave » et saisissez le montant indiqué. Revenez déclarer la référence.'],
['Comment copier le numéro Orange Money ou Mixx by Yas ?','Appuyez sur Copier le numéro. Si le navigateur refuse, maintenez le doigt sur le numéro puis choisissez Copier.'],
['Comment savoir si mon paiement est confirmé ?','Cherchez Acompte confirmé ou Payé · Confirmé dans Mes billets.'],
['Comment savoir si le responsable a reçu ma réservation ?','Retrouvez vos fiches avec votre téléphone et votre code. Leur présence confirme l’enregistrement dans le système, sans garantir que le responsable les a déjà lues.'],
['Puis-je verser un acompte ?','Oui, si proposé. Vérifiez son montant par place avant de valider. Il est non remboursable selon les conditions annoncées.'],
['Comment régler mon solde ?','Rassemblement 2 h avant le départ. Réglez le solde au plus tard 1 h avant le départ et signalez la référence. Après suspension, la place et l’acompte sont conservés. Demandez la réouverture au responsable via WhatsApp depuis Mes billets.'],
['Que faire après cinq minutes ?','Sans versement, choisissez Nouvelle demande si des places restent. Si vous avez payé, déclarez votre versement même après expiration.'],
['J’ai payé mais ma réservation reste en attente. Que faire ?','Actualisez. Si la référence est déjà déclarée, contactez le responsable avec le montant, l’heure et la référence du transfert. Ne payez pas deux fois.'],
['Comment contacter le responsable ?','Utilisez le bouton WhatsApp ou appelez le 78 309 78 13.'],
['Mes informations sont-elles protégées ?','Le plan public ne montre aucun nom. Votre téléphone et votre code ouvrent les fiches du groupe. Gardez le code privé, notamment sur un téléphone partagé. Ne publiez pas votre billet.']]
const titles=['Voyage et bus','Places et passagers','Paiement mobile','Vérification','Billet et départ']
export function Guide({cfg,go,standalone=false}){
const [m,M]=useState(0),method=services[m]
return <section className="bdguide" id="guide"><small>GUIDE DE RÉSERVATION</small><h2>Comment ça marche ?</h2>
<p>Du choix du bus au billet, suivez les cinq étapes ou essayez avec des voyageurs fictifs.</p>
<div className="bdlinks"><button onClick={()=>go('demo')}>Apprendre à réserver</button><button onClick={()=>go('mine')}>Vérifier ma réservation</button></div>
{titles.map((title,i)=><details key={title} open={i===0}><summary><b>{i+1}</b>{title}</summary>
{i===0&&<><p>Dans « Réserver ma place », comparez les dates, heures, lieux d’embarquement, capacité, places restantes et limite de confirmation. Ouvrez « Tarifs et sièges » pour vérifier le prix de votre arrêt.</p><p>Appuyez sur « Choisir ce bus ». Le bus sera transmis au responsable à l’enregistrement. Si le groupe dépasse les places libres, vous pouvez rejoindre la liste d’attente sans payer.</p><button onClick={()=>go('book')}>Réserver ma place</button></>}
{i===1&&<><p>Indiquez le nom et le téléphone du premier passager, puis le nombre de voyageurs (1 à 5). Le premier passager est le contact principal.</p><p>Pour chacun, indiquez le nom complet, le téléphone individuel, la destination depuis Ziguinchor ou le lieu de montée depuis Dakar. Pour Dakar et Mbour, choisissez aussi le point précis. Ouvrez « Choisir ma place » et touchez un numéro disponible. Touchez-le de nouveau pour revenir au placement automatique.</p><Legend/><p>Une demande en attente ne réduit pas le nombre de places libres.</p></>}
{i===2&&<><p>Comparez « Total » et « Montant à régler ». Exemple fictif pour deux tarifs de 8 500 F CFA avec un acompte non remboursable de 1 500 F CFA chacun, vous versez 3 000 F CFA et il reste 14 000 F CFA. En intégral, vous versez 17 000 F CFA. Les tarifs de votre fiche font foi.</p>
<div className="bdlinks">{services.map((s,k)=><button key={s} aria-pressed={k===m} onClick={()=>M(k)}>{s}</button>)}</div>
<ol>{['Choisissez le bus et renseignez chaque passager.','Relisez les noms, les arrêts, les prix et le total.', 'Vérifiez le montant, acceptez les conditions et choisissez '+method+'.',...(method==='Wave'?['Après avoir accepté les conditions, choisissez Wave et appuyez sur « Payer avec Wave ».','Vérifiez que les frais indiqués sont de 0 F CFA.']:['Appuyez sur « Enregistrer et voir les instructions ».','Dans Mes billets, copiez le numéro '+method+' après vérification.','Ouvrez '+method+' sur votre téléphone.','Choisissez l’envoi d’argent ou le transfert vers un numéro.','Collez le numéro copié.']),'Comparez le nom du bénéficiaire avec celui confirmé par le responsable. En cas de doute, arrêtez-vous.','Saisissez exactement le montant demandé, sans confondre total et acompte.','Contrôlez le bénéficiaire, le montant et les frais éventuels. Confirmez dans l’application et gardez la référence.','Revenez sur le site dans Mes billets.','Saisissez la référence et appuyez sur « Signaler un paiement déjà effectué ». Pour un paiement groupé, indiquez la même référence sur chaque fiche concernée.','Appuyez sur « Consulter / Actualiser » et contrôlez chaque statut.'].map(v=><li key={v}>{v}</li>)}</ol>
{standalone?<button onClick={()=>go('mine')}>Voir les instructions de ma réservation</button>:<Payment key={method} cfg={cfg} method={method}/>}
<p>Le responsable confirme la place après vérification du versement. Votre code secret se saisit uniquement dans votre application de paiement.</p></>}
{i===3&&<><p>Le compte à rebours de cinq minutes apparaît dans Mes billets. Une demande non réglée et non déclarée expire. Si vous avez déjà payé, signalez la référence même après le délai. Ne recommencez pas le transfert.</p>{statuses.map(([s,t])=><p key={s}><strong>{s}</strong> — {t}</p>)}</>}
{i===4&&<><p>Dans « Mes billets », entrez le numéro du premier passager et le code conservé avec « Copier mon code ». Actualisez avant le départ pour vérifier le bus, le siège, le lieu et l’heure. Après paiement intégral confirmé, imprimez ou enregistrez chaque billet en PDF avec son code QR.</p><p>« Information » présente le responsable, les avantages, le contact et le groupe WhatsApp. Dans « Notes », choisissez de 1 à 5 étoiles. Vous pouvez modifier votre choix avant de toucher « Valider ma note ». « Partager le site » fournit un lien et un code QR, sans votre code confidentiel.</p></>}
</details>)}
<h3>Que se passe-t-il après votre réservation ?</h3><p>Une fois enregistrée, chaque fiche rejoint le bus choisi dans la liste du responsable. Il vérifie les versements et prépare la liste de départ. Les messages WhatsApp automatiques ne sont pas confirmés comme actifs. Fiez-vous à Mes billets.</p>
<Receipt/><h3>Questions fréquentes</h3>{faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}
<a className="bdcontact" href="https://wa.me/221783097813" target="_blank" rel="noreferrer">Contacter le responsable sur WhatsApp ↗</a></section>}
const people=['Awa Exemple','Moussa Démo','Marième Test','Ali Exemple','Fatou Démo']
const make=i=>({name:people[i],phone:'00 000 00 0'+i,stop:i?'Mbour':'Dakar',seat:i+1})
const fare={Dakar:8500,Mbour:8500,Kaolack:8000}
function Receipt({rows=[make(0),make(1)],bus='Bus 1',trip='Ziguinchor',method='Wave',deposit=true}){
const sum=rows.reduce((n,p)=>n+fare[p.stop],0),paid=deposit?1500*rows.length:sum
return <div className="bdreceipt"><small>EXEMPLE FICTIF · VUE DU RESPONSABLE</small><h3>{trip} · {bus}</h3><p>12 mars 2030 à 14 h 10 · Dossier DÉMO-01</p>
{rows.map((p,i)=><p key={i}><strong>{p.name}</strong> · {p.phone}<br/>Siège {p.seat} → {p.stop} · {money(fare[p.stop])}</p>)}
<p>{method} · {deposit?'Acompte confirmé':'Payé · Confirmé'}<br/>Total {money(sum)} · Versé {money(paid)} · Solde {money(sum-paid)}</p>
<details><summary>Exemple WhatsApp fictif · non envoyé</summary><p>Versement validé pour {rows.map(p=>p.name).join(', ')} · {bus} · {method} · {money(paid)} reçus. Solde {money(sum-paid)}.</p></details></div>}
export function Demo({go}){
const [step,S]=useState(1),[bus,B]=useState('Bus 1'),[trip,T]=useState('Ziguinchor'),[rows,R]=useState([make(0)]),[method,M]=useState('Wave'),[deposit,D]=useState(true),[end,E]=useState(0),[left,L]=useState(300)
useEffect(()=>{if(step!==3)return;const id=setInterval(()=>L(Math.max(0,Math.ceil((end-Date.now())/1000))),500);return()=>clearInterval(id)},[step,end])
const sum=rows.reduce((n,p)=>n+fare[p.stop],0)
return <section className="bdguide"><small>SIMULATION GRATUITE · ÉTAPE {step}/4</small><h2>Apprendre à réserver</h2><p>Aucun envoi, aucun paiement. Utilisez uniquement les identités fictives proposées.</p>
{step===1&&<><label>Départ fictif<select value={trip} onChange={e=>T(e.target.value)}><option>Ziguinchor</option><option>Bignona</option></select></label><label>Bus<select value={bus} onChange={e=>B(e.target.value)}><option>Bus 1</option><option>Bus 2</option></select></label><p>12 mars 2030 · {bus==='Bus 1'?'17 h':'19 h'} · 12 sièges</p></>}
{step===2&&<>{rows.map((p,i)=>{
const patch=v=>R(rows.map((a,k)=>k===i?{...a,...v}:a))
return <fieldset key={i}><legend>Passager {i+1}</legend><label>Identité et téléphone fictifs<select value={p.name} onChange={e=>{const v=make(people.indexOf(e.target.value));patch({name:v.name,phone:v.phone})}}>{people.map((name,k)=><option key={name} disabled={rows.some((a,j)=>j!==i&&a.name===name)} value={name}>{name} · {make(k).phone}</option>)}</select></label>
<label>Destination<select value={p.stop} onChange={e=>patch({stop:e.target.value})}>{Object.keys(fare).map(s=><option key={s} value={s}>{s} · {money(fare[s])}</option>)}</select></label>
<p>Embarquement à {trip}</p><details><summary>Choisir ma place · {p.seat}</summary><Plan slots={Array(5).fill('Disponible')} pick={p.seat} others={rows.filter(a=>a!==p).map(a=>a.seat)} change={seat=>patch({seat:seat||p.seat})}/></details></fieldset>})}
<button disabled={rows.length>=5} onClick={()=>R([...rows,{...make(people.findIndex(n=>!rows.some(p=>p.name===n))),seat:[1,2,3,4,5].find(n=>!rows.some(p=>p.seat===n))}])}>Ajouter un ami</button>
{rows.length>1&&<button onClick={()=>R(rows.slice(0,-1))}>Retirer le dernier</button>}<p>Total fictif · {money(sum)}</p></>}
{step===3&&<><h3>{trip} · {bus} · {money(sum)}</h3>{rows.map(p=><p key={p.name}>{p.name} · {p.stop}</p>)}
<label>Règlement<select value={+deposit} onChange={e=>D(!!+e.target.value)}><option value="1">Acompte de 1 500 F par personne</option><option value="0">Intégral</option></select></label><label>Service souhaité<select value={method} onChange={e=>M(e.target.value)}>{services.map(m=><option key={m}>{m}</option>)}</select></label>
<h2>{String(Math.floor(left/60)).padStart(2,'0')}:{String(left%60).padStart(2,'0')}</h2><Payment key={method} practice method={method} amount={deposit?1500*rows.length:sum}/>{!left&&<p>Délai expiré. Simulez le signalement d’un versement déjà fait sans repayer.</p>}</>}
{step===4&&<><p>Simulation terminée. Voici ce que le responsable pourrait consulter après vérification.</p><Receipt {...{rows,trip,bus,method,deposit}}/></>}
<div className="bdlinks">{step>1&&step<4&&<button onClick={()=>S(step-1)}>Retour</button>}
<button className="primary" onClick={()=>{if(step===2){L(300);E(Date.now()+300000)}if(step===4){R([make(0)]);B('Bus 1');T('Ziguinchor');D(true);M('Wave')}S(step%4+1)}}>{['Inscrire les passagers','Simuler le paiement',left?'Simuler la validation':'Simuler la vérification tardive','Recommencer'][step-1]}</button><button onClick={()=>go('guide')}>Retour au guide</button></div></section>}
