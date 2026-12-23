"use client"
import {locked,deadline,longDate} from './model'

import {useRef} from 'react'
import {Clock,Luggage,Megaphone,Timer,Wallet,Hourglass,Calendar,Coins,MapPin,Phone,Handshake,Ban,FileText} from 'lucide-react'
import {limitAt,stamp,money} from './model'
const sections=[
['Ponctualité et heure de rassemblement',Clock,<>Présentez-vous au lieu de rassemblement <b>au moins 2 heures avant le départ</b> pour faciliter l’enregistrement des bagages, l’appel et l’embarquement.</>],
['Surveillance et rangement des bagages',Luggage,'Assistez au rangement de vos bagages et repérez leur emplacement dans le bus pour éviter les pertes et les confusions. Inscrivez si possible votre nom et votre téléphone sur chaque bagage.'],
['Présence obligatoire lors de l’appel',Megaphone,'Après le rangement, restez près du lieu d’embarquement pour répondre à l’appel et identifier votre bus. Évitez de retourner dans vos chambres ou de vous éloigner vers les cantines.'],
['Gestion des retardataires',Timer,'En cas de retard, prévenez immédiatement le responsable. Par respect pour les autres passagers et les horaires, le bus ne pourra pas toujours attendre les absents.'],
['Réservation par acompte',Wallet,<>Si vous ne disposez pas encore de la totalité du tarif, versez <b>1 500 F CFA par personne</b>. Pour un groupe, multipliez cet acompte par le nombre de passagers. Le solde de chacun dépend de sa destination.</>],
['Délai de règlement du solde',Hourglass,<>Quel que soit votre arrêt, complétez votre paiement <b>au plus tard 1 heure avant le départ du bus</b>. <strong>Passé ce délai, si le solde reste impayé, le paiement du solde est suspendu. Votre place et votre acompte sont conservés. Contactez le responsable pour demander la réouverture du paiement, soumise à son autorisation.</strong></>],
['Empêchement et report de voyage',Calendar,<>Prévenez le responsable <b>au moins 12 heures avant le départ</b> pour permettre la réorganisation du voyage. En cas d’annulation tardive après paiement intégral, un report vers une prochaine caravane pourra être proposé selon les disponibilités. Si vous avez versé uniquement un acompte, vous le perdez. Des désistements multiples peuvent entraîner l’annulation de la caravane.</>],
['Annulation définitive et remboursement',Coins,<>Si vous annulez définitivement votre voyage, une retenue de <b>1 500 F CFA par personne</b> s’applique. <strong>L’acompte seul n’est donc pas remboursable en cas d’annulation volontaire.</strong></>],
['Dépassement de votre arrêt',MapPin,<>Si vous êtes présent à l’heure convenue et que notre bus dépasse votre arrêt par erreur, vous choisissez entre une réaffectation gratuite dans un autre bus et un <b>remboursement intégral sans retenue</b>.</>],
['Disponibilité et communication',Phone,'Fournissez un téléphone valide, restez joignable avant et pendant le voyage et consultez régulièrement les informations du responsable.'],
['Respect et bonne conduite',Handshake,'Respectez vos camarades, le chauffeur et les responsables. Suivez les consignes de sécurité et veillez à la propreté du bus et à la tranquillité des autres voyageurs.'],
['Objets et produits interdits',Ban,'Les produits illicites, dangereux ou interdits sont strictement prohibés. Vérifiez le contenu de vos bagages et évitez de transporter des colis dont vous ignorez le contenu ou la provenance.'],
['Documents de voyage',FileText,'Munissez-vous des pièces d’identité et des documents nécessaires à votre déplacement, notamment pour les trajets qui traversent une frontière.']]
export function Rules({modal=false}){
const ref=useRef(null)
function toggle(value){ref.current.querySelectorAll('details').forEach(d=>d.open=value)}
return <div className="rules13" ref={ref}>
<small>BOROM DAROU TRAVEL / UASZ</small><h2>Nos conditions de voyage</h2>
<p>Pour faciliter l’organisation des caravanes et respecter les horaires, nous invitons chaque passager à suivre ces 13 conditions.</p>
<div className="rbase"><h3>L’essentiel à retenir</h3><div className="rgrid">{['Rassemblement|2 h avant le départ','Acompte individuel|1 500 F CFA','Solde à régler|Au plus tard 1 h avant','Empêchement à signaler|Au moins 12 h avant','Annulation volontaire|1 500 F CFA retenus par personne','Arrêt dépassé par notre service|Autre bus ou remboursement intégral'].map(s=><div key={s}>{s.split('|')[0]}<br/><b>{s.split('|')[1]}</b></div>)}</div></div>
<div className="rtools">{['Tout afficher','Tout réduire'].map((s,i)=><button type="button" key={s} onClick={()=>toggle(!i)}>{s}</button>)}</div>
{['Organisation et embarquement','Réservation et paiement','Annulation, report et remboursement','Responsabilités des passagers'].map((title,k)=><section key={title}><h3>{title}</h3>{sections.map(([name,Icon,body],i)=>k!==(i<4?0:i<6?1:i<9?2:3)?null:<details key={name}><summary><Icon size={20}/><span>{String(i+1).padStart(2,'0')}</span>{name}</summary><div><p>{body}</p>{(i===4||i===7)&&<table><caption>Exemples en F CFA</caption><thead><tr>{(i===4?['Tarif','Acompte','Solde']:['Versé','Retenue','Remboursé']).map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{(i===4?[8000,8500]:[8000,8500,1500]).map(n=><tr key={n}><td>{n.toLocaleString('fr-FR')}</td><td>1 500</td><td>{(n-1500).toLocaleString('fr-FR')}</td></tr>)}</tbody></table>}</div></details>)}</section>)}
<p>Le premier paiement doit être signalé dans les 5 minutes. Seul un versement vérifié confirme une place disponible. En liste d’attente, attendez les instructions du responsable. Conservez votre code pour « Mes billets ».</p>
<div className="rend">Votre ponctualité facilite notre organisation.<br/>Votre collaboration garantit la réussite de nos caravanes.<br/><br/><b>BOROM DAROU TRAVEL / UASZ</b><br/>Votre confiance, notre responsabilité.<br/>Votre satisfaction, notre priorité.<br/>{!modal&&<a href="/reservation">Réserver ma place</a>}</div></div>}
export function Consent({accept,set,group,agree,confirmGroup,admin=false}){
const dialog=useRef(null),ok=accept&&(!group||agree)
return <div className="rcons"><h3>Acceptation des conditions de voyage</h3>
<button type="button" onClick={()=>{dialog.current.showModal();dialog.current.scrollTop=0}}>Lire les 13 conditions de voyage</button>
<dialog aria-label="Conditions de voyage" ref={dialog}><button type="button" onClick={()=>dialog.current.close()}>Fermer ×</button><Rules modal/></dialog>
<label><input type="checkbox" required checked={accept} onChange={e=>set(e.target.checked)}/>{admin?'Je confirme avoir recueilli l’accord du passager sur les 13 conditions.':'J’ai lu, compris et accepté les 13 conditions de voyage de BOROM DAROU TRAVEL / UASZ, notamment les modalités de paiement, les délais de règlement, les conditions d’annulation, de report et de remboursement.'}</label>
{group&&<label><input type="checkbox" required checked={agree} onChange={e=>confirmGroup(e.target.checked)}/>Je confirme avoir communiqué les conditions de voyage à toutes les personnes que j’inscris et avoir obtenu leur accord pour effectuer cette réservation.</label>}
<p role="status" style={{color:ok?'#076444':'#992e1b'}}>{ok?'✓ Conditions de voyage acceptées. Vous pouvez poursuivre votre réservation.':'Veuillez lire et accepter nos conditions de voyage avant de poursuivre votre réservation.'}</p></div>}
export function Balance({p,now}){
if(p.cancel||!p.paid||p.paid>=p.price||p.noSeat)return null
const s=Math.max(0,Math.ceil((deadline(p,p)-now)/1000))
if(locked(p,p,now)){
 const msg='Bonjour, je souhaite demander la réouverture du paiement de mon solde. '+p.name+' · '+p.bus+' · '+(p.destination==='Ziguinchor'?p.point+' → Ziguinchor':p.stop)+' · '+longDate(p.start)+' · '+money(p.price-p.paid)
 return <div className="rcons"><h3>Paiement du solde suspendu</h3><b>Délai de paiement expiré ou suspendu par le responsable.</b><p>Votre place et votre acompte sont conservés. {p.pending?'Versement en vérification. Ne payez pas à nouveau.':'Ne procédez à aucun nouveau versement sans autorisation. Demandez la réouverture du paiement.'}</p><a className="bdcontact" href={'https://wa.me/221783097813?text='+encodeURIComponent(msg)} target="_blank" rel="noreferrer">Contacter le responsable sur WhatsApp</a></div>
}
return <div className="rcons">Solde de {money(p.price-p.paid)} à régler avant le {longDate(deadline(p,p))} (Dakar)<h3>{p.pending?'Paiement en vérification':[Math.floor(s/3600)+' h',Math.floor(s/60)%60+' min',s%60+' s'].join(' ')}</h3>Après cette échéance, le paiement sera suspendu jusqu’à autorisation du responsable.</div>}
