export type Entry={day:string,item:string,action:string,minutes:number,choice?:string,done?:string,proof?:string,created?:boolean}
const prefix='mine_daily_v1:'
const memory=new Map<string,Entry[]>()
export function historyFor(board:string,day:string){
 let rows=memory.get(board)
 if(!rows)try{const parsed=JSON.parse(localStorage.getItem(prefix+board)||'[]')
 if(Array.isArray(parsed))rows=parsed.filter(x=>x&&typeof x.action==='string'&&[5,10,15].includes(x.minutes))
 }catch{/* private mode */}
 return (rows??[]).filter(x=>x.day<=day&&Date.parse(day)-Date.parse(x.day)<=7*86400000)
}
export function save(board:string,row:Entry){
 const rows=historyFor(board,row.day).filter(x=>x.day!==row.day||x.item!==row.item||x.action!==row.action)
 rows.push(row)
 memory.set(board,rows)
 try{localStorage.setItem(prefix+board,JSON.stringify(rows))}catch{/* memory only */}
}
export function clearDaily(board?:string){
 if(board)memory.delete(board);else memory.clear()
 try{for(const k of Object.keys(localStorage))if(board?k===prefix+board:k.startsWith(prefix))localStorage.removeItem(k)}catch{/* unavailable */}
}
export function stamp(value:unknown){
 let n=2166136261
 for(const c of JSON.stringify(value))n=Math.imul(n^c.charCodeAt(0),16777619)
 return (n>>>0).toString(36)
}
