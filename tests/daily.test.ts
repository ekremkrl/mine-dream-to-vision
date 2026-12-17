import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from '../src/utils/dailyActions/resolve.ts'
import {catalog} from '../src/utils/dailyActions/catalog.ts'
test('daily cases and translations',()=>{
 const rows=readFileSync(new URL('./MINE_Daily_Cases.tsv',import.meta.url),'utf8').trim().split('\n').slice(1)
 assert.equal(rows.length,150)
 const bad=[]
 for(const row of rows){
 const [id,title,route,topics,kind]=row.split('\t')
 const r=resolve(title)
 if(r.route!==route||r.kind!==kind||(r.topics.join(',')||'-')!==topics)bad.push([id,title,r])
 }
 assert.equal(bad.length,0)
 assert.equal(new Set(catalog.map(a=>a.action_id)).size,90)
 for(const a of catalog)for(const key of ['tr_5','tr_10','tr_15','en_5','en_10','en_15'] as const)assert.ok(a[key]?.trim())
})
import {select} from '../src/utils/dailyActions/select.ts'
import type {BoardItem,MonthlyActionStep} from '../src/types/board.ts'
const photo=(goalTitle:string,id='one')=>({id,goalTitle,type:'image',goalState:'active',src:'local'} as BoardItem)
const date='2027-06-10'
test('daily selection across 150 inputs, two display languages and three durations',()=>{
 const rows=readFileSync(new URL('./MINE_Daily_Cases.tsv',import.meta.url),'utf8').trim().split('\n').slice(1)
 for(const row of rows){
 const [,title,route,topics,kind,rule]=row.split('\t')
 for(const lang of ['tr','en'] as const)for(const min of [5,10,15] as const){
 const pick=select([photo(title)],[],'board',date,2027,true,'growth',[])
 if(route==='match'){
 assert.equal(pick.action.topic,topics,title)
 assert.ok(pick.action.plan_kinds.split(',').includes(kind))
 assert.ok(pick.action[`${lang}_${min}`].length>5)
 if(rule==='focus.B_first')assert.equal(pick.action.action_id,'focus.B')
 if(rule==='shared.A_only')assert.deepEqual(pick.pool.map(a=>a.action_id),['shared.A'])
 }else{
 assert.ok(pick.reflect)
 if(route==='ask')assert.equal(pick.ask.join(','),topics)
 }
 }
 }
})
test('same category items, monthly identity, year, practice, repeat and manual intent',()=>{
 const items=[photo('Piyano almak'),photo('Her gün 3 saat derin çalışma','two')]
 const s:MonthlyActionStep={id:'manual',title:'Bir konu seç',linkedItemId:'two',category:'growth',month:6,source:'custom',completed:false}
 const pick=select(items,[s],'board',date,2027,true,'growth',[])
 assert.equal(pick.id,'two')
 assert.equal(pick.exact,s)
 assert.ok(select(items,[s],'board',date,2028,true,'growth',[]).reflect)
 assert.equal(select(items,[{...s,month:7}],'board',date,2027,true,'growth',[]).exact,undefined)
 assert.equal(select(items,[{...s,completed:true}],'board',date,2027,true,'growth',[]).id,'one')
 assert.notEqual(select([items[1]],[],'board',date,2027,true,'growth',[{day:'2027-06-09',item:'two',minutes:10,action:'focus.B'}]).action.action_id,'focus.B')
 assert.equal(resolve('Piyano','purchase').topics[0],'buy')
})
