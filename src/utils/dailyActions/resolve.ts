import {catalog} from './catalog.ts'
const rules: [string,RegExp][]=[
 ['savings',/(?<!ani )biriktir|birikim|\bsave (up|for)/],
 ['shared',/(birlikte|ortak|kurdugumuz|together).*(is kur|is[t ]|marka|proje)|our .*together/],
 ['focus',/derin calis|deep work|kesintisiz calis|bildirimleri|odaklan/],
 ['reading',/kitap oku|sayfa oku|read daily/],
 ['calm',/huzur|sessiz bir mola|kendime zaman|calmer|nefes almak ist/],
 ['strength',/barfiks|muscle.up|pull.up|amut/],
 ['run',/kosmak|kosu|maraton|run a/],
 ['movement',/spor yap|yuru|sporu|exercise/],
 ['pet',/sahiplen|adopt/],
 ['relocate',/tasinmak|move to|kenarinda yasa|evime cik/],
 ['decor',/yenilemek|duzenlemek|redecorate/],
 ['travel',/seyahat|tatil|gitmek|visit |travel to|\btrip\b/],
 ['startup',/isimi kur|markami|girisimi|start my business/],
 ['music',/sarki|album|release a single/],
 ['content',/instagram|youtube|reels|grow my audience/],
 ['career',/is bul|is degistir|new job|isime basvur/],
 ['language',/ingilizce|almanca|ispanyolca|french|learn english/],
 ['instrument',/piyano|piano|gitar|keman|guitar|violin/],
 ['photo',/fotograf cek|fotografcil|photography/],
 ['study',/excel|veri analizi|statistics|ders calis/],
 ['writing',/kitap yaz|roman|novel|yazi yaz/],
 ['partner',/sevgilim|esimle|partner/],
 ['family',/ailem|annem|babam|family/],
 ['social',/yeni insan|sosyal cevre|new friends|yeni arkadas/],
 ['friends',/arkadas|dostlar|my friends/],
 ['project',/uygulama|proje|portfolio/]
]
const norm=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ı','i').trim()
export function resolve(title:string,manual?:string,choice?:string,why=''){
 const s=norm(title)
 const result=(route:string,topics:string[],kind='-')=>({route,topics,kind})
 const reflect=()=>result('reflect',['explore'])
 const ask=(...options:string[])=>result('ask',options)
 if(!/[a-z]/.test(s)||/^(img_|https?:)|yayinladim/.test(s))return result('skip',[])
 if(/istemiyorum|\bnot\b|don't/.test(s))return reflect()
 const buy=/\b(buy|purchase|satın|satin|almak|alacagim)\b/.test(s)&&!/dersi? almak|nefes almak/.test(s)
 const saving=rules[0][1].test(s)
 if(!choice&&!manual&&!saving){
 if(/ev almak ve .*gitmek/.test(s))return ask('property','travel')
 if(/travel or move/.test(s))return ask('travel','relocate')
 if(/^(piyano|gitar|piano|guitar|keman)$/.test(s))return ask('instrument','buy','explore')
 if(/^(golden retriever|kopek|kedi|dog|cat)$/.test(s))return ask('pet','explore')
 if(/^(deniz kenarinda villa|villa)$/.test(s))return ask('travel','relocate','property')
 if(s==='bahceli ev')return ask('relocate','property','explore')
 if(/^(satin )?almak$/.test(s))return ask('explore')
 }
 let topic=rules.find(([,r])=>r.test(s))?.[0]
 if(!topic&&why&&manual)topic=rules.find(([,r])=>r.test(norm(why)))?.[0]
 if((buy&&!saving)||manual==='purchase')topic=/\bev\b|villa|yazlik|apartment|house/.test(s)?'property':/araba|porsche|mustang|\bcar\b/.test(s)?'car':'buy'
 if(choice)topic=choice
 if(/yeni bir hayat|ozgur hisset|fresh start|kendimi kesfet/.test(s)&&!topic)return result('reflect',['explore'],'general')
 if(!topic||topic==='explore')return reflect()
 const kinds=catalog.find(a=>a.topic===topic)?.plan_kinds.split(',')??[]
 if(!kinds.length||manual&&!kinds.includes(manual))return reflect()
 const habit=/her (gun|sabah|aksam)|daily|every day/.test(s)
 return result('match',[topic],manual||(habit&&kinds.includes('habit')?'habit':topic==='calm'?'general':kinds[0]))
}
