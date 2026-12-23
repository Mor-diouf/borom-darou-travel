export function ready(env){
 return !!(env.WA_TOKEN && /^\d+$/.test(env.WA_PHONE_ID) && /^v\d+\.\d+$/.test(env.WA_VERSION) && env.WA_CODE_TEMPLATE && env.WA_LANGUAGE)
}
export async function deliver(env,phone,code){
 if(!ready(env)||!/^\d{9}$/.test(phone))return false
 try{
 const template={name:env.WA_CODE_TEMPLATE,language:{code:env.WA_LANGUAGE},components:[{type:'body',parameters:[{type:'text',text:code}]}]}
 const r=await fetch('https://graph.facebook.com/'+env.WA_VERSION+'/'+env.WA_PHONE_ID+'/messages',{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+env.WA_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:'221'+phone,type:'template',template})})
 return !!(r.ok&&(await r.json()).messages?.[0]?.id)
 }catch{return false}
}
