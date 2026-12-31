// JSON d'archive. Le texte provenant du serveur reste intact (y compris les décimales).
// L'empreinte détecte une altération accidentelle. Elle ne sert jamais de preuve d'identité.
const portable=(()=>{
  const columns={
    accounts:'id name type bank icon balance archived_at',
    transactions:'id account_id account_name date description category amount type',
    objectives:'id name target current target_date color is_main account_id sort_order',
    net_worth_history:'id month_date month_label total livret banque especes account_values snapshot revision phase complete captured_at recorded_at created_at',
    history_versions:'entry revision saved_at action restored_from previous',
    score_history:'month score goal epargne coussin regularite diversite method measured_at period details created_at',
    profiles:'prenom situation age charges horizon',settings:'revenu budget goal currency date_format',
    account_types:'value label',transaction_categories:'label',
    notification_prefs:'push_enabled notif_mensuel notif_objectif notif_hebdo last_mensuel_sent last_hebdo_sent'
  };
  const names=Object.keys(columns);
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const check=(v,why='Structure incompatible')=>{if(!v)throw new Error(why)};
  const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),
    b=>b.toString(16).padStart(2,'0')).join('');
  const key=(name,r)=>String(({score_history:r.month,history_versions:r.entry+'@'+r.revision,
    account_types:r.value,transaction_categories:r.label})[name]??r.id??'unique');
  const id=v=>typeof v==='string'?/^[\w.-]{1,100}$/.test(v):Number.isSafeInteger(v);
  const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  function money(n){
    check(['string','number'].includes(typeof n)&&/^-?\d{1,12}(?:\.\d{1,2})?$/.test(String(n)),'Montant invalide');
  }
  function parse(raw){
    check(typeof raw==='string'&&raw.length<=25000000);
    const data=JSON.parse(raw,(k,v)=>{
      check(!['__proto__','constructor','prototype','user_id','owner_id','access_token','refresh_token','password'].includes(k));
      return v;
    });
    check(object(data)&&Object.keys(data).length===names.length);
    const lists={};
    for(const n of names){
      check(Object.hasOwn(data,n)&&(Array.isArray(data[n])||data[n]===null));
      const map=lists[n]=new Map();
      for(const row of data[n]||[]){
        const allowed=columns[n].split(' ');
        check(object(row)&&Object.keys(row).length===allowed.length&&allowed.every(k=>Object.hasOwn(row,k)));
        if('id' in row)check(id(row.id));
        const k=key(n,row);
        check(!map.has(k),'Doublon');map.set(k,row);
      }
    }
    const seen=new Set();
    function history(r){
      check(validDate(r.month_date)&&Number.isSafeInteger(r.revision)&&r.revision>=0);
      money(r.total);
      for(const field of ['livret','banque','especes'])if(r[field]!=null)money(r[field]);
      if(r.account_values!==null){
        check(object(r.account_values));
        for(const [k,n] of Object.entries(r.account_values)){check(id(k));if(n!==null)money(n)}
      }
    }
    for(const a of lists.accounts.values()){
      money(a.balance);
      check(typeof a.name==='string'&&typeof a.type==='string'&&(!a.archived_at||Number(a.balance)===0));
    }
    for(const t of lists.transactions.values()){
      money(t.amount);
      check(validDate(t.date)&&['income','expense'].includes(t.type)&&t.amount>0);
      check(t.account_id==null||lists.accounts.has(String(t.account_id)),'Transaction sans compte référencé');
    }
    for(const o of lists.objectives.values()){
      money(o.current);money(o.target);
      check(o.target>0&&(o.account_id==null||o.account_id==='__total__'||lists.accounts.has(String(o.account_id))),'Objectif incompatible');
    }
    for(const r of lists.net_worth_history.values()){
      history(r);
      const m=r.month_date.slice(0,7);check(!seen.has(m),'Période en double');seen.add(m);
    }
    for(const r of lists.history_versions.values()){
      const current=lists.net_worth_history.get(String(r.entry));
      check(current&&object(r.previous)&&String(r.previous.id)===String(r.entry)&&r.previous.revision===r.revision&&r.revision<current.revision&&current.month_date===r.previous.month_date,'Version orpheline');
      history(r.previous);
    }
    for(const s of lists.score_history.values())check(validDate(s.month)&&Number.isInteger(s.score)&&s.score>=0&&s.score<=100);
    for(const s of lists.settings.values())for(const k of ['goal','budget','revenu'])if(s[k]!==null)money(s[k]);
    for(const p of lists.profiles.values())if(p.charges!==null)money(p.charges);
    return lists;
  }
  async function wrap(raw,uid,preferences={}){
    check(uid&&typeof raw==='string');
    const payload=JSON.stringify({format:'patrimoine/1',date:new Date().toISOString(),scope:await hash('profil/'+uid),raw,preferences});
    return JSON.stringify({payload,sha256:await hash(payload)});
  }
  async function inspect(file,uid,current){
    check(typeof file==='string'&&file.length<32000000);
    const {payload,sha256}=JSON.parse(file);
    check(typeof payload==='string'&&await hash(payload)===sha256,'Empreinte invalide');
    const v=JSON.parse(payload);
    check(v.format==='patrimoine/1'&&Number.isFinite(Date.parse(v.date)),'Version incompatible');
    check(uid&&v.scope===await hash('profil/'+uid),'Autre utilisateur');
    const data=parse(v.raw),existing=parse(current);
    let count=0,added=0,modified=0,missing=0;
    for(const n of names){
      for(const [id,row] of data[n]){
        count++;
        if(!existing[n].has(id))added++;
        else if(JSON.stringify(row)!==JSON.stringify(existing[n].get(id)))modified++;
      }
      for(const k of existing[n].keys())if(!data[n].has(k))missing++;
    }
    return {date:v.date,count,added,modified,missing,raw:v.raw};
  }
  if(typeof module!=='undefined')return {wrap,inspect,parse};
  const status=document.getElementById('portableStatus');
  const save=document.getElementById('portableExport'),input=document.getElementById('portableImport');
  const local=(key,filter)=>{
    try{return filter(JSON.parse(localStorage.getItem(key)))}catch{return null}
  };
  function preferences(uid){
    const theme=local('patrimoine:apparence:v1:'+uid,x=>['signature','midnight','ivory','platinum','custom'].includes(x.name)&&Number.isSafeInteger(x.at)
      ?{name:x.name,at:x.at,custom:x.custom.filter(c=>typeof c==='string'&&/^#[\da-f]{6}$/i.test(c))}:null);
    const order=local(objectiveOrderStorageKey(),x=>x.filter(id));
    const links=Object.fromEntries(Object.entries(readObjectiveAccountLinks()||{}).filter(([a,b])=>id(a)&&id(b)));
    const history=Object.fromEntries(Object.entries(readHistoryAccountValues()||{}).filter(([k])=>validDate(k)).map(([k,v])=>[k,normalizeHistoryAccountValues(v)]));
    const scores=readScoreHistoryLocal().filter(x=>validDate(x.month)&&Number.isFinite(x.score)).map(x=>({
      month:x.month,...Object.fromEntries(['score','goal','epargne','coussin','regularite','diversite'].filter(k=>Number.isFinite(x[k])).map(k=>[k,x[k]]))
    }));
    const series=Object.fromEntries(Object.entries(readEvoSeriesPrefs()).filter(([k,v])=>id(k)&&typeof v==='boolean'));
    return {theme,order,links,history,scores,series};
  }
  const title=document.getElementById('portableTitle'),info=document.getElementById('portableInfo');
  const localText=[title.textContent,info.textContent,save.textContent];
  function configure(enabled){
    [title.textContent,info.textContent,save.textContent]=enabled?
      ['Sauvegarde personnelle','JSON non chiffré contenant vos données financières. Conservez-le en lieu sûr.','Exporter en JSON']:localText;
    document.getElementById('portableCheck').hidden=!enabled;
    document.getElementById('portableCheck').style.display=enabled?'':'none';
  }
  function download(text,name){
    const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=name+'-'+localTodayStr()+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  let job=0;
  async function action(file){
    const uid=currentUserId,session=sessionGeneration,seq=++job;
    const active=()=>session===sessionGeneration&&uid===currentUserId&&seq===job;
    if(!uid)return;
    status.textContent='Vérification en cours…';
    try{
      // Avant activation du versionnement, exporter uniquement les indices du profil actif.
      // Format séparé, jamais accepté comme une sauvegarde serveur.
      if(!integrity.enabled()){
        check(!file);
        const {history,scores}=preferences(uid);
        const months=Object.keys(history).length;
        if(!months&&!scores.length){
          status.textContent='Aucune copie locale lisible sur ce navigateur. Vérifiez aussi vos anciens appareils.';
          return;
        }
        const scope=await hash('profil/'+uid);
        const payload=JSON.stringify({format:'patrimoine-local/1',date:new Date().toISOString(),scope,history,scores});
        const sha256=await hash(payload);
        if(!active()||integrity.enabled())return;
        download(JSON.stringify({payload,sha256}),'patrimoine-local');
        status.textContent=`Copie locale · ${months} mois et ${scores.length} mesures du score. Les données du serveur ne sont pas incluses.`;
        return;
      }
      check(!file||file.size<32000000);
      const {data,error}=await supabaseClient.rpc('portable_data');
      if(!active())return;
      check(!error&&typeof data==='string');
      if(file){
        const result=await inspect(await file.text(),uid,data);
        if(active())status.textContent=`Format 1 · ${new Date(result.date).toLocaleString('fr-FR')} · Empreinte et structure vérifiées
${result.count} objets serveur · ${result.added} nouveaux · ${result.modified} conflits potentiels · ${result.missing} absents du fichier.
Aucun objet incompatible détecté par les contrôles locaux. Préférences locales hors comparaison. Aucune écriture. Une restauration nécessiterait un contrôle serveur.`;
      }else{
        const text=await wrap(data,uid,preferences(uid));
        if(!active())return;
        download(text,'patrimoine');
        status.textContent='Export généré. Vérifiez le fichier avant de le conserver en lieu sûr.';
      }
    }catch{
      if(active())status.textContent=file?'Fichier incompatible, altéré, lié à un autre compte ou comparaison indisponible. Aucune écriture.':'Export indisponible. Vérifiez la connexion et la configuration serveur.';
    }finally{if(active())input.value=''}
  }
  save.onclick=()=>action();
  input.onchange=()=>{if(input.files[0])action(input.files[0])};
  configure(false);
  return {inspect,configure};
})();
if(typeof module!=='undefined')module.exports=portable;
