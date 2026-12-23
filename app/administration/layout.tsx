import {owner} from '../service'
import {getChatGPTUser} from '../chatgpt-auth'
import Access from './access'
export const dynamic='force-dynamic'
export default async function Layout({children}:{children:React.ReactNode}){
return await owner()?children:<Access wrong={!!await getChatGPTUser()}/>
}
