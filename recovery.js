// Capture the redirect intent before the SDK consumes its fragment.
// Only an authenticated session from the SDK can authorize updateUser.
const recovery = (() => {
  const marker='patrimoine:recovery';
  const fragment=new URLSearchParams(location.hash.slice(1));
  let requested=fragment.get('type')==='recovery';
  const expired=fragment.has('error') && fragment.get('error_code')==='otp_expired';
  let uid,dialog,form,status,done,busy;
  try{uid=sessionStorage.getItem(marker)}catch{}
  function remember(id){
    uid=id;
    try{if(id)sessionStorage.setItem(marker,id);else sessionStorage.removeItem(marker)}catch{}
  }
  function clear(){
    remember(null);
    requested=false;
    dialog?.close();
    form?.reset();
    done=false;
  }
  function show(session){
    if(!session?.user || (!requested && uid!==session.user.id))return false;
    requested=false;
    remember(session.user.id);
    if(dialog?.open)return true;
    if(!dialog){
      dialog=document.createElement('dialog');
      dialog.id='recovery';
      dialog.setAttribute('aria-labelledby','recoveryTitle');
      dialog.innerHTML=`<form>
        <h2 id="recoveryTitle">Nouveau mot de passe</h2>
        <label>Mot de passe · 8 caractères minimum
          <input class="form-input" type="password" id="newPassword" autocomplete="new-password" minlength="8" required autofocus></label>
        <label>Confirmation
          <input class="form-input" type="password" id="repeatPassword" autocomplete="new-password" required></label>
        <p role="status"></p>
        <button class="btn btn-gold" type="submit">Enregistrer le mot de passe</button>
        <button class="btn btn-ghost" type="button">Annuler et se déconnecter</button>
        </form>`;
      document.body.append(dialog);
      form=dialog.querySelector('form');
      status=dialog.querySelector('p');
      form.addEventListener('submit',e=>{e.preventDefault();finish(true)});
      dialog.querySelector('[type=button]').onclick=()=>finish(false);
      dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false)});
    }
    status.textContent='';
    dialog.showModal();
    return true;
  }
  async function finish(save){
    if(busy||!uid)return;
    const owner=uid;
    const [password,confirm]=form.querySelectorAll('input');
    if(save&&!done && password.value!==confirm.value){
      status.textContent='Les mots de passe ne correspondent pas.';
      return;
    }
    busy=true;
    const buttons=form.querySelectorAll('button');
    buttons.forEach(b=>b.disabled=true);
    try{
      const auth=supabaseClient.auth;
      const session=(await auth.getSession()).data.session;
      if(!owner || uid!==owner || session?.user.id!==owner)throw Error();
      if(save&&!done){
        const {error}=await auth.updateUser({password:password.value});
        if(error)throw error;
        if(uid!==owner)return;
        done=true;
        form.reset();
      }
      const updated=done;
      const {error}=await auth.signOut({scope:'local'});
      if(error)throw error;
      clear();
      await window.refreshAuthUI(null);
      if(updated)showToast('Mot de passe mis à jour. Reconnectez-vous.');
    }catch{
      status.textContent=done?'Mot de passe modifié. Réessayez la déconnexion.':
        'Opération non confirmée. Vérifiez le réseau ou demandez un nouveau lien de récupération.';
    }finally{
      buttons.forEach(b=>b.disabled=false);
      busy=false;
    }
  }
  return {expired,show,clear,request(){requested=true}};
})();
