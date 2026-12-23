"use client"
export function Center({data,run}){
return <><p>Les alertes restent consultables ici. L’envoi WhatsApp est réservé au numéro du responsable.</p>
<p>{data.configured?'Paramètres WhatsApp présents. Vérifiez le modèle approuvé.':'WhatsApp non configuré. Les messages ne sont pas envoyés.'}</p>
<button type="button" disabled={!data.configured&&!data.enabled} onClick={()=>run({op:'toggle',enabled:!data.enabled})}>{data.enabled?'Désactiver':'Activer'} WhatsApp</button>
<button type="button" onClick={()=>run({op:'seen',through:data.latest})}>Tout marquer comme lu</button>
{!data.events.length&&<p>Aucune alerte.</p>}
{data.events.map(e=><article key={e.id} className={'notice '+(e.read?'':'unread')}><b>{e.title}</b><p>{new Date(e.at).toLocaleString('fr-FR',{timeZone:'UTC'})}</p>{e.body}{e.delivery&&<p>WhatsApp · {e.delivery}</p>}{['À envoyer','Échec'].includes(e.delivery)&&data.enabled&&<button type="button" onClick={()=>run({op:'retry',key:e.id})}>Autoriser et envoyer</button>}</article>)}</>}
