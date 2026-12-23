"use client"
import {useEffect,useState} from 'react'
export default function Access({wrong=false}){
const [ua,U]=useState(''),[msg,M]=useState('')
useEffect(()=>{U(navigator.userAgent);const check=e=>{if(e.persisted)location.reload()};window.addEventListener('pageshow',check);return()=>window.removeEventListener('pageshow',check)},[])
const url='https://borom-darou-travel-uasz.gleamingbloom8.chatgpt.site/administration'
const signin='/signin-with-chatgpt?return_to=%2Fadministration'
return <main className="box login"><h1>Administration</h1><p>{wrong?'Ce compte ChatGPT ne correspond pas au responsable. Choisissez le compte propriétaire.':'Ce navigateur ne dispose pas de votre session administrateur. Connectez-vous avec le compte ChatGPT du responsable.'}</p>
<a className="primary" target="_top" href={signin}>Se connecter avec ChatGPT</a>
<a target="_top" href="/signout-with-chatgpt?return_to=%2Fadministration">Changer de compte</a>
<button onClick={()=>location.reload()}>Réessayer la connexion</button>
<h2>Lien ouvert depuis WhatsApp ?</h2><p>Dans le menu du lien, choisissez « Ouvrir dans le navigateur ». Sur iPhone, utilisez Safari. Sur Android, utilisez Chrome. Si nécessaire, copiez le lien puis collez-le dans le navigateur où vous utilisez ChatGPT.</p>
{/Android/i.test(ua)&&<a href={'intent://'+url.slice(8)+'#Intent;scheme=https;package=com.android.chrome;end'}>Ouvrir dans Chrome</a>}
<button onClick={async()=>{try{await navigator.clipboard.writeText(url);M('Lien copié. Ouvrez Chrome ou Safari et collez-le.')}catch{prompt('Copiez le lien',url)}}}>Copier le lien pour Chrome ou Safari</button><p>{msg}</p>
<p>Si la connexion revient ici, vérifiez que les cookies du site sont autorisés et que vous utilisez le même compte ChatGPT que sur votre ordinateur.</p><a href="/">Retourner à l’accueil</a></main>}
