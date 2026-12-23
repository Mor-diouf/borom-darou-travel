import {publicRead,post} from '../../service'
export const dynamic='force-dynamic'
export async function GET(){return publicRead()}
export async function POST(req:Request){return post(req,false)}
