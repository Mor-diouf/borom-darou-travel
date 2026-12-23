import {Handshake, MapPin, Luggage, BusFront, Ticket, ArrowRight, Sparkles} from 'lucide-react'
import styles from './advantages.module.css'

const benefits = [
  [Handshake, 'Voyagez entre étudiants et amis', <>Partagez votre voyage avec vos amis, camarades de classe, colocataires ou aînés de promotion, dans une ambiance fraternelle et conviviale, <strong>exclusivement réservée aux étudiants</strong>.</>],
  [MapPin, <>Embarquez <strong>directement à l’université</strong></>, <>Réservez votre place en ligne et prenez votre bus <strong>directement à l’université</strong> ou à votre arrêt habituel, sans avoir à vous déplacer jusqu’à la gare routière.</>],
  [Luggage, <>Dépensez moins, <strong>bagages gratuits</strong></>, <>Payez uniquement votre frais de transport selon votre destination. Vos bagages étudiants, en l’occurrence les valises et matelas sont transportés gratuitement, <strong>sans frais supplémentaires</strong>.</>],
  [BusFront, 'Profitez d’un voyage rapide et confortable', <>Bénéficiez de <strong>bus climatisés</strong>, de sièges confortables et d’<strong>horaires de départ fixés à l’avance</strong> pour limiter votre temps d’attente et optimiser votre trajet.</>]
]

export default function Advantages({trips,children}){
  const url = trips.length === 1 && trips[0].free ? '/reservation?v='+encodeURIComponent(trips[0].id) : '/reservation'
  return <section className={styles.perks} aria-labelledby="avantages-title">
    <h2 id="avantages-title"><Sparkles aria-hidden="true"/> LES AVANTAGES DE BOROM DAROU TRAVEL / UASZ</h2>
    <div className={styles.grid}>
      {benefits.map(([Icon,title,body],i)=><article key={i} style={{animationDelay:i*60+'ms'}}>
        <div className={styles.row}><Icon aria-hidden="true"/><b>0{i+1}</b></div>
        <h3>{title}</h3><p>{body}</p>
      </article>)}
    </div>
    {children}
    <div className={styles.banner}>
      <p>Entre étudiants, voyageons mieux, dépensons moins !</p>
      <a href={url}><Ticket aria-hidden="true"/> RÉSERVER MA PLACE <ArrowRight aria-hidden="true"/></a>
    </div>
  </section>
}
