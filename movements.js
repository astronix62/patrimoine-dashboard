// Compatibilité avec les bases sans RPC. Activer uniquement après validation
// du schéma, des politiques et du déploiement de database/movements.sql.

const movementGuard = (() => {
  const panel=document.getElementById('movementStatus');
  let active=null, issue='';
  const key=()=> 'patrimoine:verification:'+currentUserId;
  function mark(value){
    issue=value;
    try{if(value)localStorage.setItem(key(),value);else localStorage.removeItem(key())}catch{}
  }
  function display(){
    panel.replaceChildren();
    panel.hidden=!currentUserId || !issue;
    if(panel.hidden)return;
    const message=issue==='partial'?'Mouvement enregistré. Solde à vérifier.':
      'Résultat de l’opération incertain. Vérifiez les mouvements et les soldes avant toute nouvelle saisie.';
    const verify=document.createElement('button');
    verify.className='btn btn-ghost btn-sm';
    verify.textContent='Relire les comptes et vérifier';
    verify.onclick=async()=>{
      if(active || dataLoad.busy())return;
      const session=sessionGeneration;
      verify.disabled=true;
      await dataLoad.load(['accounts','transactions','objectives',...(integrity.enabled()?['history']:[])]);
      if(session!==sessionGeneration)return;
      verify.disabled=false;
      if(!dataLoad.ready('accounts','transactions','objectives'))return;
      showPage('comptes');
      openReconcile();
      const done=document.createElement('button');
      done.className='btn btn-ghost';
      done.textContent='J’ai vérifié mes mouvements et soldes';
      done.onclick=()=>{
        if(session!==sessionGeneration)return;
        mark('');display();closeModal('reconcile');
      };
      document.getElementById('reconcileBody').append(done);
    };
    panel.append(message,' ',verify);
  }
  function reset(){
    active=null;
    issue='';
    try{if(currentUserId)issue=localStorage.getItem(key())||''}catch{}
    display();
  }
  async function run(action,arg){
    if(active || !requireLogin())return;
    if(issue){display();showToast('Vérification des soldes requise avant une nouvelle opération.','error');return}
    const generation=sessionGeneration;
    const job=active={generation};
    try{
      await action(arg);
    }catch{
      if(generation!==sessionGeneration)return;
      if(issue)display();
      showToast(issue?'Résultat à vérifier. Ne répétez pas la saisie.':
        job.saved?'Enregistrement confirmé. Actualisez l’affichage.':'Opération interrompue avant enregistrement.','error');
    }finally{
      if(active===job)active=null;
    }
  }
  async function commit(rows,old=null){
    const useMovementRPC=integrity.enabled();
    const job=active;
    if(!job || job.generation!==sessionGeneration)return false;
    const current=()=>active===job && job.generation===sessionGeneration;
    const changes=new Map();
    function delta(acc,value){
      if(!acc)throw new Error('Compte introuvable');
      changes.set(acc,(changes.get(acc)||0)+value);
    }
    const sign=t=>t.type==='income'?t.amount:-t.amount;
    if(old)delta(transactionAccount(old),-sign(old));
    for(const row of rows){
      if(!Number.isFinite(row.amount)||row.amount<=0||!['income','expense'].includes(row.type)||!validImportDate(row.date)){
        showToast('Vérifiez la date, le montant et le type de mouvement.','error');
        return false;
      }
      delta(accountById(row.account_id),sign(row));
    }
    const before=old?{id:old.id,account_id:old.account_id,amount:old.amount,type:old.type,date:old.date,description:old.desc,category:old.cat}:null;
    const mode=old?(rows.length?'edit':'delete'):'add';
    const actionId=crypto.randomUUID();
    mark('unknown');
    let result;
    if(useMovementRPC){
      result=await supabaseClient.rpc('apply_movements',{request_id:actionId,operation:mode,items:rows,previous:before});
    }else if(!old){
      const insert=supabaseClient.from('transactions').insert(rows.length===1?rows[0]:rows).select();
      result=await (rows.length===1?insert.single():insert);
    }else{
      const table=supabaseClient.from('transactions');
      let q=(rows.length?table.update(rows[0]):table.delete()).eq('user_id',currentUserId);
      for(const [field,value] of Object.entries(before)){
        q=value==null?q.is(field,null):q.eq(field,value);
      }
      result=await q.select('id').single();
    }
    if(!current())return false;
    if(result.error){
      if(result.status>=400 && result.status<500 && result.status!==408){
        mark('');
        showToast('Écriture refusée ou conflit. Actualisez les données avant de continuer.','error');
      }else{
        display();
        showToast('Résultat incertain. Ne répétez pas la saisie.','error');
      }
      return false;
    }
    job.saved=true;
    const failures=[];
    if(!useMovementRPC){
      mark('partial');
      for(const [account,change] of changes){
        if(!current())return false;
        if(!await applyBalanceChange(account,change))failures.push(account);
      }
    }
    if(!current())return false;
    const inserted=Array.isArray(result.data)?result.data:[result.data];
    if(useMovementRPC || (!old && (inserted.length!==rows.length || !inserted.every(t=>t?.id!=null)))){
      await dataLoad.load(['accounts','transactions','objectives',...(integrity.enabled()?['history']:[])]);
      if(!current())return false;
    }else{
      if(old) D.transactions=D.transactions.filter(t=>t!==old);
      rows.forEach((row,i)=>{
        const t=old?row:inserted[i];
        D.transactions.unshift({id:old?.id??t.id,date:t.date,account:t.account_name,desc:t.description,
          cat:t.category,amount:Number(t.amount),type:t.type,account_id:t.account_id});
      });
      D.transactions.sort((a,b)=>b.date.localeCompare(a.date));
    }
    mark(failures.length?'partial':'');
    display();
    if(failures.length)showToast('Opération partielle. Vérifiez les soldes.','error');
    return true;
  }
  return {reset,run,commit,blocked:()=>!!active||!!issue,confirmed:()=>!issue};
})();

async function conditionalBalance(account,values){
  const generation=sessionGeneration;
  const result=await supabaseClient.from('accounts').update(values)
    .eq('user_id',currentUserId).eq('id',account.id).eq('balance',account.balance).select('id').single();
  if(generation!==sessionGeneration||!D.accounts.includes(account))return false;
  if(result.error){
    showToast('Solde non confirmé. Vérifiez le compte avant de poursuivre.','error');
    return false;
  }
  if(integrity.enabled())void dataLoad.load(['history']);
  return true;
}
async function applyBalanceChange(account,change){
  if(!change)return true;
  if(!D.accounts.includes(account))return false;
  const balance=Number((account.balance+change).toFixed(8));
  if(!Number.isFinite(balance)||!await conditionalBalance(account,{balance}))return false;
  account.balance=balance;
  const {failed}=await syncLinkedObjectivesForAccount(account);
  return !failed;
}

// Ne jamais transformer un succès distant en échec d’enregistrement.
function afterSave(render){
  try{render()}catch{showToast('Enregistrement confirmé. Actualisez l’affichage.','error')}
}


const savingActions=new Map();
async function saveOnce(name,fn){
  const generation=sessionGeneration;
  if(savingActions.get(name)===generation)return;
  if(movementGuard.blocked()&&['addAccount','saveEditAccount','deleteAccount','quickEditBalance'].includes(name)){
    showToast('Vérifiez ou terminez l’opération en cours.','error');return;
  }
  savingActions.set(name,generation);
  try{return await fn()}
  catch{if(generation===sessionGeneration)showToast('Résultat incertain. Vérifiez vos données avant de recommencer.','error')}
  finally{if(savingActions.get(name)===generation)savingActions.delete(name)}
}
