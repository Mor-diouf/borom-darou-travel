import {ClipboardCheck, Armchair, MessagesSquare, ShieldCheck, Ticket, ArrowRight} from 'lucide-react'
import {intro} from './model'
import styles from './advantages.module.css'

const themes = [
  [ClipboardCheck,'Une organisation transparente','une organisation rigoureuse, transparente et responsable'],
  [Armchair,'Un voyage confortable et accessible','un voyage confortable, accessible'],
  [MessagesSquare,'Une information rapide','avant, pendant et après chaque caravane']
]

export default function Commitments({trips, text}){
  const [first,second,third,signature]=intro.split('\n\n')
  const url=trips.length===1 && trips[0].free ? '/reservation?v='+encodeURIComponent(trips[0].id) : '/reservation'
  const custom=text?.trim() && text.trim()!==intro.trim()
  return <section className={styles.perks} aria-labelledby="engagements-title">
    <h2 id="engagements-title"><ShieldCheck aria-hidden="true"/> NOS ENGAGEMENTS</h2>
    {custom ? <p className="prose">{text}</p> :
      <div className={styles.grid+' '+styles.promises}>
        {[first,second,third].map((paragraph,i)=>{
          const [Icon,title,highlight]=themes[i]
          const [before,after]=paragraph.split(highlight)
          return <article key={title} style={{animationDelay:i*60+'ms'}}>
            <div className={styles.row}><Icon aria-hidden="true"/><b>0{i+1}</b></div>
            <h3>{title}</h3>
            <p>{before}<strong>{highlight}</strong>{after}</p>
          </article>
        })}
      </div>}
    <div className={styles.banner}>
      {!custom&&<p>{signature}</p>}
      <a href={url}><Ticket aria-hidden="true"/> RÉSERVER MA PLACE <ArrowRight aria-hidden="true"/></a>
    </div>
  </section>
}
