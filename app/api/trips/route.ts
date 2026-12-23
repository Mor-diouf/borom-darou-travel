import {adminRead,post} from '../../service'
export const dynamic='force-dynamic'
export async function GET(){return adminRead()}
export async function POST(req:Request){return post(req,true)}
