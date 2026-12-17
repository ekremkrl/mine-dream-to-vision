import {catalog} from './catalog.ts'
import {resolve} from './resolve.ts'
import {stamp,type Entry} from './history.ts'
import type {BoardItem,MonthlyActionStep as Step} from '../../types/board.ts'

export function select(items:BoardItem[],steps:Step[],board:string,day:string,year:number,v2:boolean,lucky:string,history:Entry[],current?:Entry){
 const month=Number(day.slice(5,7)),same=year===Number(day.slice(0,4))
 const planned=steps.filter(s=>same&&!s.id.startsWith('astro-daily-'))
 const open=planned.filter(s=>s.month===month&&!s.completed&&!s.detachedGoalTitle)
 const eligible=items.filter(i=>resolve(i.goalTitle??'').route!=='skip'&&i.goalTitle?.trim()&&!i.isSelfPortrait&&!i.isSticker&&!i.achieved&&i.goalState!=='inspiration')
 const active=(i:BoardItem)=>v2?i.goalState==='active':i.goalState!=='dream'
 const candidates=eligible.filter(i=>!planned.some(s=>s.linkedItemId===i.id)||planned.some(s=>s.linkedItemId===i.id&&!s.completed))
 const rank=(i:BoardItem)=>active(i)?open.some(s=>s.linkedItemId===i.id)?0:1:2
 const seen=(i:BoardItem)=>history.filter(h=>h.item===i.id).at(-1)?.day??''
 candidates.sort((a,b)=>rank(a)-rank(b)||seen(a).localeCompare(seen(b))||Number(b.goalCategory===lucky)-Number(a.goalCategory===lucky)||stamp([board,day,a.id]).localeCompare(stamp([board,day,b.id])))
 const item:BoardItem|undefined=candidates.find(i=>i.id===current?.item)??candidates[0]
 const id=item?.id??''
 const choice=current?.item===id?current.choice:undefined
 const userStep=(s:Step)=>s.source==='custom'||s.editedFields?.includes('title')
 const linked=item&&active(item)?open.filter(s=>s.linkedItemId===id).sort((a,b)=>Number(!!userStep(b))-Number(!!userStep(a))):[]
 const step=linked[0]??(!item?open.find(s=>!s.linkedItemId&&userStep(s)):undefined)
 const exact=step&&userStep(step)&&!/(\d+\s*(dk|dakika|min|saat|hour|hr))/i.test(step.title)?step:undefined
 const r=resolve(item?.goalTitle??'',item?.kindSource==='manual'?item.planKind:undefined,choice,item?.goalWhy)
 const topic=r.topics[0]
 const stage=step?.templateKey?.split('.').at(-1)
 const finished=planned.filter(s=>s.completed&&s.linkedItemId===id).map(s=>s.templateKey?.split('.').at(-1))
 let pool=catalog.filter(a=>a.topic===topic&&r.route==='match'&&a.plan_kinds.split(',').includes(r.kind)
 &&(!stage||a.stage_codes.split(',').includes(stage))
 &&(a.repeatable==='1'||!a.stage_codes.split(',').some(s=>finished.includes(s)))
 &&(a.guard!=='fiction'||/roman|novel|kurgu|fiction/i.test(item?.goalTitle??''))
 &&(a.guard!=='shared_project'||!/kutla|celebrat/i.test(item?.goalTitle??''))
 &&(a.repeatable==='1'||!history.some(h=>h.item===id&&h.done&&h.action===a.action_id)))
 if(!pool.length&&stage==='feedback'&&r.kind==='project')pool=catalog.filter(a=>a.action_id==='project.C')
 const reflect=!same||(!exact&&(!item||!active(item)||!pool.length))
 if(!pool.length)pool=catalog.filter(a=>a.topic==='explore'&&(a.guard!=='image'||item?.src))
 const previous=(action:string)=>history.findLastIndex(h=>h.item===id&&h.action===action)
 const priority=(a:string)=>['focus.B','music.B','travel.A'].includes(a)?0:1
 pool.sort((a,b)=>previous(a.action_id)-previous(b.action_id)||priority(a.action_id)-priority(b.action_id))
 const action=pool.find(a=>current?.item===id&&current.action===a.action_id)??pool[0]
 return {item,exact,step,reflect,action,pool,ask:!exact&&r.route==='ask'?r.topics:[],choice,id}
}
