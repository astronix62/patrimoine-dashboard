// L'identité d'une série est l'identifiant au relevé. Pas de rapprochement par nom ou par type.
const integrity=(()=>{
  const el=id=>document.getElementById(id);
  const caption={open:'Provisoire',closed:'Clôturé',manual:'Corrigé manuellement'};
  const label=h=>(caption[h.phase]||'Ancien relevé')+(h.complete?'':' · détail incomplet');
  let supported=false,draft,reader=0,opening='',openingError=false;
  const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit'});
  const period=(now=new Date())=>paris.format(now);
  function monthText(date){
    const m=String(date).slice(0,7);
    return MOIS_AFFICHAGE[Number(m.slice(5,7))-1]+' '+m.slice(0,4);
  }
  // Un rattrapage par session et période, sans montant ni date fournis par le client.
  async function ensureMonth(retry=false){
    if(!supported||!currentUserId||!D.accounts.length||!dataLoad.ready('history','accounts'))return;
    const session=sessionGeneration,month=period();
    if(D.history.some(h=>h.month_date.slice(0,7)===month)){openingError=false;return}
    if(opening===month&&(!retry||!openingError))return;
    opening=month;openingError=false;
    const control=new AbortController(),timer=setTimeout(()=>control.abort(),8000);
    try{
      const {data,error}=await supabaseClient.rpc('ensure_current_month').abortSignal(control.signal);
      if(session!==sessionGeneration||opening!==month)return;
      if(error||data!==month)throw Error();
      await dataLoad.load(['history','scores']);
      if(session!==sessionGeneration||opening!==month)return;
      openingError=!dataLoad.ready('history')||!D.history.some(h=>h.month_date.slice(0,7)===month);
    }catch{if(session===sessionGeneration&&opening===month)openingError=true}
    finally{clearTimeout(timer)}
    if(session!==sessionGeneration||opening!==month)return;
    if(openingError)showToast('Ouverture du mois non confirmée. Réessayez dans Paramètres › Automatismes.','error');
    if(!retry&&!openingError&&!el('prefs-automation').hidden)void events();
  }
  function detect(row){
    if(!supported && row && ['archived_at','revision','measured_at'].some(k=>Object.hasOwn(row,k))){
      supported=true;
      if(typeof portable!=='undefined')portable.configure(true);
    }
  }
  function reset(){
    supported=false;draft=null;reader++;opening='';openingError=false;
    if(typeof portable!=='undefined')portable.configure(false);
    D.archivedAccounts=[];
    for(const id of ['editHistAccountFields','histAccountFields'])el(id).oninput=null;
    for(const id of ['automationLog','coverage','archivedAccounts','portableStatus'])el(id)?.replaceChildren();
    el('archivedAccounts').hidden=true;
    el('portableImport').value='';
  }
  function decode(h,local){
    const values=normalizeHistoryAccountValues(h.account_values);
    return {accountValues:values,phase:h.phase,revision:h.revision,complete:h.complete===true,
      snapshot:h.snapshot,captured:h.captured_at,recorded:h.recorded_at,
      original:typeof h.account_values==='string'?values:h.account_values,
      unreadable:h.account_values!=null&&(!values||typeof h.account_values==='string'),
      clue:normalizeHistoryAccountValues(local)};
  }
  const accounts=()=>[...D.accounts,...D.archivedAccounts||[]];
  const known=(h,id)=>Object.hasOwn(h?.accountValues||{},id);
  function name(h,id){
    const historic=h?.snapshot?.accounts?.[id]?.name;
    const a=accounts().find(x=>String(x.id)===id);
    return historic || (a?a.name+(known(h,id)?' (nom actuel)':''):'Ancien compte · '+id);
  }
  function series(){
    const map=new Map(accounts().map(a=>[String(a.id),{...a,name:a.name+(a.archived_at?' · archivé':'')}]));
    for(const h of D.history)for(const id of Object.keys(h.accountValues||{})){
      const meta=h.snapshot?.accounts?.[id];
      if(!map.has(id)||map.get(id).historic && meta)map.set(id,{id,name:name(h,id),type:meta?.type||'other',historic:true});
    }
    const rows=[...map.values()],counts=new Map();
    for(const a of rows)counts.set(a.name,(counts.get(a.name)||0)+1);
    return rows.map(a=>counts.get(a.name)>1?{...a,name:a.name+' · '+a.id}:a);
  }
  const month=h=>Number(h.month_date.slice(0,4))*12+Number(h.month_date.slice(5,7));
  const gap=(a,b)=>a&&b&&month(b)-month(a)>1;
  // Une colonne par mois civil. Les cases vides ne sont jamais des relevés.
  const timeline=(rows,map=r=>r)=>rows.flatMap((r,i)=>{
    const missing=gap(rows[i-1],r)?month(r)-month(rows[i-1])-1:0;
    return [...Array(missing).fill(null),map(r,i)];
  });
  const ticks=(rows,axis)=>axis.map((_,i)=>{
    const m=month(rows[0])-1+i;
    return MOIS_AFFICHAGE[m%12]+' '+Math.floor(m/12);
  });
  function bridges(values,axis,rows,id){
    let previous=null;
    const pairs=[];
    values.forEach((value,i)=>{
      if(Number.isFinite(value)){
        if(previous!==null && previous+1<i)pairs.push([previous,i]);
        previous=i;
      }else if(id!=null && axis[i]!=null){
        const row=rows[axis[i]];
        // Une absence certifiée interrompt la série, même après réactivation.
        if(row.complete && !known(row,String(id)))previous=null;
      }
    });
    return pairs;
  }
  function summary(rows){
    const partial=rows.filter(h=>!h.complete).length;
    el('coverage').textContent=[partial?partial+(partial===1?' relevé':' relevés')+' au détail incomplet ou non certifié. Seuls les soldes connus sont représentés.':'',
      rows.some((h,i)=>gap(rows[i-1],h))?'Des mois sont absents.':'',
      rows.some(h=>h.clue&&!h.complete)?'Des copies locales sont à vérifier dans le détail.':''].filter(Boolean).join(' ');
  }

  // Les additions du formulaire sont décimales. Le serveur compare le total exact et la révision.
  const decimal=/^-?\d{1,12}(?:\.\d{1,2})?$/;
  function units(s){
    const [whole,fraction='']=s.replace('-','').split('.');
    return BigInt(whole+fraction.padEnd(2,'0'))*(s.startsWith('-')?-1n:1n);
  }
  const format=n=>(n<0n?'-':'')+String((n<0n?-n:n)/100n)+
    ('.'+String((n<0n?-n:n)%100n).padStart(2,'0')).replace(/0+$/,'').replace(/\.$/,'');
  const read=input=>input.value.trim().replace(',','.');
  function editor(h){
    const box=el(h?'editHistAccountFields':'histAccountFields');
    const total=el(h?'editHistTotalPreview':'histTotalPreview');
    const ids=[...new Set([...Object.keys(h?.accountValues||{}),...accounts().map(a=>String(a.id))])];
    const state=draft={h,box,ids,session:sessionGeneration};
    if(h)el('editHistMois').value=h.m;
    const fields=ids.map((id,i)=>{
      const v=h?.accountValues?.[id],meta=h?.snapshot?.accounts?.[id];
      const hint=known(h,id)?(v==null?'Inconnu':meta?.type||'Type historique inconnu'):
        h?.complete?'Absent du relevé':'Présence non établie';
      return `<label class="balance-entry"><span>${escHtml(name(h,id))}<small>${escHtml(hint)} · ${escHtml(id)}</small></span>
       <input id="${h?'editHist':'hist'}Account${i}" class="form-input" inputmode="decimal" placeholder="—" value="${v==null?'':escHtml(h.original?.[id]??v)}"></label>`;
    });
    const clues=Object.entries(h?.clue||{}).filter(([id,v])=>v!=null&&v!==h.accountValues?.[id]);
    const canStage=clues.some(([id,v])=>ids.includes(id)&&h.accountValues?.[id]==null&&decimal.test(String(v)));
    const groups=h?[['Livret',h.livret],['Banque',h.banque],['Espèces',h.esp]].filter(([,v])=>v!=null):[];
    const currency=h?.snapshot?.currency;
    const blank=!h&&!supported&&!ids.length&&!D.history.length;
    const hasDetails=ids.some(id=>h?.accountValues?.[id]!=null);
    box.innerHTML=`<p>${h?label(h)+' · '+escHtml(currency||'Devise non documentée'):'Saisie manuelle'}</p>
      ${h&&!h.complete?'<p class="expense-data-warning">Répartition incomplète. Total enregistré conservé, même si des soldes sont inconnus.</p>':''}
      ${h?.captured?'<small>Photographie du '+stamp(h.captured)+'</small>':''}
      ${h?.phase==='manual'?'<small>Dernière correction le '+stamp(h.recorded)+'</small>':''}
      ${h?.unreadable?'<p>Format historique à vérifier. Modification bloquée.</p>':''}
      ${blank?'<p>La saisie du total seul nécessite le service de relevés versionnés. Sa disponibilité sera vérifiée avant confirmation.</p>':!supported?(h?'<p>Consultation uniquement jusqu’à l’activation du versionnement. Conservez les copies locales depuis Paramètres.</p>':'<p>Le service de relevés versionnés est indisponible. Tous les soldes sont requis ici. Seuls le total et les catégories seront synchronisés. Ne saisissez aucun solde incertain.</p>'):''}
      ${groups.length?'<small>Catégories enregistrées · '+groups.map(([k,v])=>k+' '+v).join(' · ')+'</small>':''}
      ${clues.length?`<details data-clues><summary>Copie locale à vérifier</summary>
        <p>Cette copie peut être ancienne. Vérifiez les identifiants sur vos justificatifs.</p>
        ${clues.map(([k,v])=>escHtml(name(h,k))+' · '+escHtml(k)+' · '+v).join('<br>')}
        ${canStage&&supported&&!h.unreadable?'<p><button type="button" class="btn btn-ghost" data-preview>Préremplir les champs vides</button></p><small>Les comptes non reconnus restent à part. Aucun enregistrement automatique.</small>':''}
      </details>`:''}
      <label class="balance-entry">Total du relevé<input class="form-input" data-total inputmode="decimal" value="${h?.total??''}" placeholder="Obligatoire"></label>
      ${supported?' <p class="s-desc">Le total seul suffit. Vous pouvez ajouter les soldes connus et laisser les autres champs vides.</p>':''}
      ${fields.filter((_,i)=>known(h,ids[i])).join('')}
      ${ids.some(id=>!known(h,id))?' <details '+((h&&!hasDetails)||(!h&&supported)?'':'open')+'><summary>Renseigner des comptes attestés</summary><p>Uniquement si vous confirmez leur présence ce mois-là. Les noms et types actuels seront associés aux nouvelles lignes.</p>'+fields.filter((_,i)=>!known(h,ids[i])).join('')+'</details>':''}
      <label ${!ids.length?'hidden':''}><input type="checkbox" data-cert ${h?.complete?'checked':''}> Je confirme que cette répartition est exhaustive.</label>
      ${supported?'<small>Une correction manuelle protège le relevé des mises à jour automatiques. Le total ne change que si vous le modifiez.</small>':''}
      <div data-versions></div>`;
    state.inputs=ids.map((_,i)=>el((h?'editHist':'hist')+'Account'+i));
    state.amount=box.querySelector('[data-total]');
    state.cert=box.querySelector('[data-cert]');
    const readOnly=!!h&&(!supported||h.revision==null||h.unreadable);
    if(readOnly)for(const input of box.querySelectorAll('input'))input.disabled=true;
    box.closest('.modal').querySelector('.btn-gold').disabled=readOnly;
    box.oninput=()=>{
      const values=state.inputs.map(read).filter(Boolean);
      total.textContent=values.length&&values.every(v=>decimal.test(v))?format(values.reduce((n,v)=>n+units(v),0n)):'—';
    };
    const preview=box.querySelector('[data-preview]');
    if(preview)preview.onclick=()=>{
      if(draft!==state||sessionGeneration!==state.session)return;
      for(const [id,v] of clues){
        const input=state.inputs[ids.indexOf(id)];
        if(!input||read(input)||h.accountValues?.[id]!=null||!decimal.test(String(v)))continue;
        input.value=String(v);
        const fold=input.closest('details');
        if(fold)fold.open=true;
        state.cert.checked=false;
        state.previewed=true;
      }
      box.oninput();
    };
    box.oninput();
    if(h&&supported&&h.revision>0)versions(state);
  }
  async function versions(state){
    const {box,h}=state,slot=box.querySelector('[data-versions]');
    slot.textContent='Recherche des versions…';
    const {data,error}=await supabaseClient.from('history_versions').select('revision,previous,saved_at,action,restored_from')
      .eq('user_id',currentUserId).eq('entry',String(h.id)).order('revision',{ascending:false});
    if(draft!==state)return;
    slot.replaceChildren();
    if(error){slot.textContent='Versions indisponibles. Rouvrez ce relevé.';return}
    if(!data.length)return;
    const details=document.createElement('details');
    details.innerHTML='<summary>Versions précédentes</summary>';
    for(const v of data){
      const button=document.createElement('button');
      button.className='btn btn-ghost';
      button.textContent='Comparer v'+v.revision+' · '+stamp(v.saved_at)+(v.action==='restore'?' · avant restauration':'');
      button.onclick=()=>saveOnce('saveEditHistorique',()=>save(false,v));
      details.append(button);
    }
    slot.append(details);
  }
  // Compatibilité avant migration. Insertion explicite seulement, sans remplacement
  // de relevé, de copie locale ou de solde inconnu. Jamais de repli après un refus du RPC.
  async function addBeforeMigration(state,when,next,changes,diff){
    const fail=message=>showToast(message,'error');
    if(!state.cert.checked||!D.accounts.length||D.accounts.some(a=>!Object.hasOwn(changes,a.id))||
       Object.keys(changes).length!==D.accounts.length)
      return fail('Renseignez et confirmez tous les soldes pour ce nouveau relevé. Un montant inconnu doit rester vide.');
    const month=period();
    if(when.slice(0,7)>month)return fail('Le mois ne peut pas être futur.');
    const groups={livret:0n,banque:0n,especes:0n};
    let total=0n;
    for(const a of D.accounts){
      const n=units(changes[a.id]);
      total+=n;
      if(Object.hasOwn(groups,a.type))groups[a.type]+=n;
    }
    if(units(next)!==total)return fail('Le total doit correspondre à la somme des soldes.');
    const key=historyAccountValuesStorageKey();
    function localCopy(){
      const raw=localStorage.getItem(key),saved=raw===null?{}:JSON.parse(raw);
      if(!saved||typeof saved!=='object'||Array.isArray(saved)||Object.keys(saved).some(k=>k.slice(0,7)===when.slice(0,7)))throw Error();
      return saved;
    }
    try{localCopy()}catch{return fail('Copie locale existante ou inaccessible. Aucun enregistrement.')}
    if(!confirm(['Ajouter le relevé de '+when.slice(0,7),'Total · '+next,...diff,
      'Seuls les agrégats seront synchronisés. Les soldes par compte resteront dans ce navigateur. Confirmer ?'].join('\n')))return;
    const {data,error}=await supabaseClient.from('net_worth_history').insert({
      user_id:currentUserId,month_date:when,month_label:el('histMois').value.trim(),total:next,
      livret:format(groups.livret),banque:format(groups.banque),especes:format(groups.especes)
    }).select('id,month_date').single();
    if(state.session!==sessionGeneration)return;
    if(error||data?.id==null||data.month_date!==when)return fail('Ajout non confirmé. Relisez les relevés avant toute nouvelle saisie.');
    try{
      const saved=localCopy();
      saved[when]=changes;
      localStorage.setItem(key,JSON.stringify(saved));
    }catch{
      await dataLoad.load(['history']);
      if(state.session===sessionGeneration)return fail('Total enregistré. Copie locale impossible. Conservez les soldes saisis et ne renvoyez pas ce mois.');
      return;
    }
    await dataLoad.load(['history']);
    if(state.session!==sessionGeneration)return;
    if(draft===state)closeModal('addHistorique');
    showToast(dataLoad.ready('history')?'Relevé ajouté. Pensez à exporter la copie locale.':'Ajout confirmé. Relisez les relevés.');
  }
  async function save(add,version){
    const state=draft;
    if(!state||(!supported&&(!add||version))||state.session!==sessionGeneration||!requireLogin())return;
    const {h,ids,inputs,amount,cert}=state;
    if(!!h===add||h?.unreadable||h&&(!D.history.includes(h)||h.revision==null))return showToast('Rouvrez ce relevé.','error');
    const when=h?.month_date||moisLabelToDate(el('histMois').value.trim());
    if(!when)return showToast('Mois invalide. Précisez juin ou juillet, ou utilisez AAAA-MM.','error');
    if(!h&&when.slice(0,7)>period())return showToast('Le mois ne peut pas être futur.','error');
    if(!h&&D.history.some(x=>x.month_date.slice(0,7)===when.slice(0,7)))return showToast('Relevé existant. Utilisez Modifier un mois.','error');
    const previous=version?.previous;
    const next=previous?String(previous.total):read(amount);
    const complete=previous?previous.complete:cert.checked;
    if(!decimal.test(next))return showToast('Indiquez un total avec deux décimales au maximum.','error');
    const changes=Object.create(null),diff=[];
    const before=h?.original||{},after=previous?.account_values||{};
    const value=(src,key)=>Object.hasOwn(src,key)?src[key]??'inconnu':'absent du relevé';
    if(previous){
      for(const id of new Set([...Object.keys(before),...Object.keys(after)])){
        const wasMeta=h.snapshot?.accounts?.[id],nowMeta=previous.snapshot?.accounts?.[id];
        if(wasMeta?.name!==nowMeta?.name||wasMeta?.type!==nowMeta?.type){
          diff.push(id+' · '+(wasMeta?.name||'—')+' ('+(wasMeta?.type||'—')+') → '+(nowMeta?.name||'—')+' ('+(nowMeta?.type||'—')+')');
        }
        const was=value(before,id),now=value(after,id);
        if(was!==now)diff.push(name(h,id)+' · '+was+' → '+now);
      }
    }else{
      for(const [i,id] of ids.entries()){
        const v=read(inputs[i]);
        if(!v&&h?.accountValues?.[id]==null)continue;
        if(!decimal.test(v))return showToast('Vérifiez les soldes. Aucun solde connu ne peut être effacé.','error');
        if(inputs[i].defaultValue===v||decimal.test(inputs[i].defaultValue)&&units(inputs[i].defaultValue)===units(v))continue;
        changes[id]=v;
        diff.push(name(h,id)+' · '+value(before,id)+' → '+v);
      }
    }
    if(!version&&complete){
      const amounts=inputs.map(read).filter(Boolean);
      if(!amounts.length||amounts.reduce((sum,n)=>sum+units(n),0n)!==units(next))
        return showToast('La répartition déclarée exhaustive doit correspondre au total.','error');
    }
    if(!supported){
      if(ids.length||D.history.length)return addBeforeMigration(state,when,next,changes,diff);
      // Un profil entièrement vide ne permet pas de reconnaître le schéma par ses lignes.
      // Vérifier les colonnes uniquement à la demande, sans écrire ni simuler un compte.
      const probe=await supabaseClient.from('net_worth_history').select('revision,phase,complete').eq('user_id',currentUserId).limit(1);
      if(draft!==state||sessionGeneration!==state.session)return;
      if(probe.error||!Array.isArray(probe.data))return showToast('Service de relevés versionnés indisponible. Aucun enregistrement.','error');
      if(probe.data.length)return showToast('Historique modifié. Actualisez avant de continuer.','error');
    }
    if(complete!==!!h?.complete)diff.push(complete?'Répartition exhaustive':'Répartition partielle');
    if(h&&!diff.length&&units(String(h.total))===units(next)&&!version)return showToast('Aucune modification.');
    if(h&&!h.complete)diff.unshift('Répartition initiale incomplète. Les valeurs non renseignées restent inconnues.');
    if(!version&&state.previewed)diff.unshift('Préremplissage depuis cet appareil. Vérifiez chaque montant.');
    if(!version&&complete&&h)diff.push('Les catégories seront recalculées selon les types associés aux soldes confirmés.');
    const prompt=(version?'Restaurer la version '+version.revision:'Enregistrer le relevé')+' · '+when.slice(0,7)+
      '\nTotal · '+(h?.total??'—')+' → '+next+'\n'+diff.join('\n')+
      '\nSeul ce mois sera modifié. Confirmer ?';
    if(!confirm(prompt))return;
    const {error,data}=await supabaseClient.rpc('revise_month',{entry:h?String(h.id):null,expected:h?.revision??-1,
      period_start:when.slice(0,7)+'-01',amount:h&&next===String(h.total)?null:next,changes,certified:complete,restore:version?.revision??null});
    if(state.session!==sessionGeneration)return;
    if(error||typeof data!=='boolean'){
      showToast(error?.code==='40001'?'Conflit de version. Actualisez le relevé.':'Enregistrement non confirmé. Vérifiez le mois, la répartition et la connexion.','error');
      if(error?.code==='40001')await dataLoad.load(['history']);
      return;
    }
    if(data)await dataLoad.load(['history']);
    if(state.session!==sessionGeneration)return;
    if(draft===state)closeModal(add?'addHistorique':'editHistorique');
    if(data&&!dataLoad.ready('history'))return showToast('Enregistrement confirmé. Relisez l’historique.','error');
    showToast(data?'Relevé enregistré':'Aucune modification.');
  }
  async function archive(a,on){
    if(!a||!requireLogin()||movementGuard.blocked())return;
    if(!supported)return showToast('Archivage non configuré. Compte conservé.','error');
    if(a.balance!==0)return showToast('Solde non nul. Le compte reste actif. Aucun transfert automatique.','error');
    if(D.objectives.some(o=>String(o.accountId)===String(a.id)))return showToast('Détachez d’abord les objectifs liés.','error');
    if(!confirm((on?'Archiver':'Réactiver')+' « '+a.name+' » ? Les relevés et transactions seront conservés.'))return;
    const current=sessionGeneration;
    const {data,error}=await supabaseClient.rpc('archive_account',{entry:String(a.id),archive:on});
    if(current!==sessionGeneration)return;
    if(error||data!==true)return showToast('Opération non confirmée. Relisez le compte.','error');
    await dataLoad.load(['accounts','history','objectives']);
  }
  function archives(){
    const host=el('archivedAccounts'),rows=D.archivedAccounts||[],counts=new Map();
    if(rows.length)for(const t of D.transactions){
      const id=String(t.account_id);
      counts.set(id,(counts.get(id)||0)+1);
    }
    host.hidden=!rows.length;
    host.innerHTML='<h3>Comptes archivés</h3>'+rows.map((a,i)=>`<div><span>${escHtml(a.name)} · ${escHtml(accTypeLabel(a.type))} · ${fmt(a.balance)}
      <small>Archivé le ${stamp(a.archived_at)} · ${dataLoad.ready('transactions')?(counts.get(String(a.id))||0)+' mouvement(s)':'Mouvements indisponibles'}</small></span>
      <button class="btn btn-ghost" data-index="${i}">Réactiver</button></div>`).join('');
    for(const b of host.querySelectorAll('button'))b.onclick=()=>saveOnce('deleteAccount',()=>archive(rows[b.dataset.index],false));
  }
  function stamp(value){
    return value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'}):'—';
  }
  async function events(){
    const host=el('automationLog'),id=++reader;
    if(!currentUserId)return;
    host.textContent='En cours de vérification…';
    if(openingError)await ensureMonth(true);
    if(id!==reader)return;
    if(!supported&&D.accounts.length&&dataLoad.ready('accounts')){
      const key=period();
      const status=!dataLoad.ready('history')?'Historique indisponible':
        D.history.some(h=>h.month_date.slice(0,7)===key)?'Relevé présent':'Aucun relevé enregistré';
      host.innerHTML=`<p><b>${monthText(key)}</b> · ${status}</p>
        <div class="automation-grid">
          <article><h3>Relevé provisoire</h3><b>Service non configuré</b><small>La création mensuelle attend l’activation du service sur le serveur.</small></article>
          <article><h3>Clôture patrimoniale</h3><b>Inactive</b><small>Les mois absents ne sont pas reconstitués.</small></article>
          <article><h3>Santé financière</h3><b>Historique mensuel inactif</b><small>Les copies locales sont exportables depuis Données.</small></article>
        </div>`;
      return;
    }
    const {data,error}=await supabaseClient.from('automation_events').select('task,period,outcome,attempted,succeeded')
      .eq('user_id',currentUserId).order('attempted',{ascending:false}).limit(120);
    if(id!==reader)return;
    if(error||!Array.isArray(data)){
      host.textContent=['PGRST205','42P01'].includes(error?.code)?'Service non configuré.':'État inconnu. Vérification indisponible.';
      return;
    }
    const tasks={cycle:'Contrôle quotidien',close:'Clôture patrimoniale',health:'Santé financière',capture:'Relevé provisoire',check:'Intégrité des soldes'};
    const result={ok:'Réussi',failed:'Échec · nouvelle tentative nécessaire',partial:'À vérifier',protected:'Relevé préservé',missing:'Données manquantes'};
    const current=D.history.find(h=>h.month_date.slice(0,7)===period());
    const monthStatus=!dataLoad.ready('history')?'État du mois inconnu':current?label(current):openingError?'Ouverture non confirmée · actualisez pour réessayer':'En attente de capture';
    host.innerHTML=`<p><b>${monthText(period())}</b> · ${monthStatus}</p>${D.objectives.some(o=>o.localLink)?'<p class="expense-data-warning">Un objectif est lié uniquement sur cet appareil. Vérifiez et enregistrez son lien dans Objectifs. Le score serveur peut différer.</p>':''}<p>${data.length?'Dernières opérations enregistrées':'En attente de la première exécution'} · Planification non vérifiée</p>
      <div class="automation-grid">${Object.entries(tasks).map(([key,title])=>{
        const list=data.filter(r=>r.task===key),last=list[0];
        const success=list.map(r=>r.succeeded).filter(Boolean).sort().at(-1);
        return `<article><h3>${title}</h3><b>${last?result[last.outcome]||'État inconnu':'En attente'}</b>
         <small>Dernier essai · ${stamp(last?.attempted)}</small><small>Dernière réussite · ${stamp(success)}</small></article>`;
      }).join('')}</div>
      <p>Prochaine exécution inconnue. La période change le 1er à minuit, heure de Paris.</p>
      <details open><summary>Journal mensuel · dernier essai par opération</summary>${data.map(r=>`<div><span>${tasks[r.task]||'Opération'} · ${escHtml(r.period.slice(0,7))}
       <small>${stamp(r.attempted)}</small></span><b>${result[r.outcome]||'État inconnu'}</b></div>`).join('')}</details>`;
  }
  return {period,monthText,ensureMonth,detect,enabled:()=>supported,reset,decode,name,series,gap,timeline,ticks,bridges,summary,label,editor,save,archive,archives,events};
})();
