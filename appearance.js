// Les préférences de présentation ne sont jamais une source d’autorisation.
window.appearance=(()=>{
  const root=document.documentElement;
  const host=document.getElementById('themes');
  const labels=['Fond','Surface','Surface secondaire','Accent','Accent secondaire','Texte','Texte secondaire','Bordures','Courbe principale','Série 2','Série 3','Série 4'];
  const names={signature:'Signature',platinum:'Platinum',midnight:'Midnight',ivory:'Ivory',custom:'Personnalisé'};
  const palettes={
    signature:'080808 111111 1c1c1c c8a84b e8c96a ffffff b0b0b0 2a2a2a c8a84b 70aff2 6acba1 e9a277',
    platinum:'101010 1d1d1d 3b3b3b c5ccd5 e3e7ed f1f1f1 c1c4cb 4a4b50 c5ccd5 88b5e3 7fcdba cd9ac7',
    midnight:'0b1220 162235 293b51 d8be85 f3dca7 e9edf5 b5c6e0 3e526a d8be85 79b7fb 6dceca c1a3ed',
    ivory:'f1eee7 fffcf6 ddd6c8 96753a 69501f 29251e 5c564e b7ad9c 856327 29669b 21785e 93446e'
  };
  for(const key in palettes)palettes[key]=palettes[key].split(' ').map(v=>'#'+v);
  const hex=v=>typeof v==='string' && /^#[\da-f]{6}$/i.test(v);
  function parse(value){
    if(!value || !Object.hasOwn(names,value.name) || !Array.isArray(value.custom) ||
      value.custom.length!==labels.length || !value.custom.every(hex) || !Number.isSafeInteger(value.at))return null;
    return {name:value.name,custom:value.custom.slice(),at:value.at};
  }
  function luminance(c){
    const [r,g,b]=c.slice(1).match(/../g).map(pair=>{
      const v=parseInt(pair,16)/255;
      return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);
    });
    return .2126*r+.7152*g+.0722*b;
  }
  function contrast(a,b){
    const x=luminance(a),y=luminance(b);
    return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
  }
  const initial=()=>({name:'signature',custom:palettes.signature.slice(),at:0});
  let userId=null,saved=initial(),name='signature',custom=saved.custom.slice(),frame;
  const key=()=> 'patrimoine:apparence:v1:'+userId;
  const palette=()=>palettes[name]||custom;
  const fields=[];
  let editedCustom=false;
  const edited=new Set();
  const status=host.querySelector('[role=status]');
  const warn=host.querySelector('[role=alert]');
  const apply=host.querySelector('#themeApply');
  const sync=host.querySelector('#themeSync');
  const editor=host.querySelector('#themeColors');
  const set=(token,value)=>{root.style.setProperty('--'+token,value);edited.add(token)};
  let themeTimer;
  function changePalette(){
    if(!userId || matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    clearTimeout(themeTimer);
    root.classList.add('theme-changing');
    themeTimer=setTimeout(()=>root.classList.remove('theme-changing'),2050);
  }
  const scope=host.querySelector('#syncScope');
  function scopeText(){scope.textContent=sync.checked?'Sur ce compte après enregistrement':'Sur cet appareil uniquement'}
  sync.onchange=scopeText;
  function preview(repaint=true){
    const [bg,panel,raised,accent,light,text,sub,line]=palette();
    const bright=luminance(bg)>.4;
    for(const token of edited)root.style.removeProperty('--'+token);
    edited.clear();
    root.style.removeProperty('color-scheme');
    delete root.dataset.theme;
    if(name!=='signature'){
      root.dataset.theme=name;
      root.style.colorScheme=bright?'light':'dark';

      const readableAccent=contrast(accent,panel)>=4.5?accent:contrast(light,panel)>=4.5?light:text;
      const on=contrast(readableAccent,'#080808')>=4.5?'#080808':'#ffffff';
      const roles={
        canvas:bg,'panel-base':panel,'panel-raised':panel,'panel-active':raised,'panel-inset':bg,
        accent,'accent-light':light,ink:text,'ink-secondary':sub,'ink-muted':sub,'ink-on-accent':on,line,
        'line-subtle':line+'88',gold:readableAccent,'gold-light':contrast(light,panel)>=4.5?light:text,
        'action-fill':contrast(on,light)>=4.5?'linear-gradient(180deg,var(--accent-light),var(--gold))':readableAccent,
        'shadow-card':bright?'0 5px 22px #3c30140e':'0 6px 20px #0002',
        'shadow-dialog':bright?'0 18px 64px #47351429':'0 18px 60px #0008',
        'theme-line':palette()[8], 'theme-line-fill':palette()[8]+'28',
        'theme-on':on,'theme-link':readableAccent,'theme-label':sub
      };
      if(bright)Object.assign(roles,{gain:'#096142',loss:'#a62e29',info:'#195784',warning:'#834410'});
      Object.entries(roles).forEach(([k,v])=>set(k,v));
    }
    document.querySelector('meta[name=theme-color]').content=name==='signature'?'#0A0A0A':bg;
    const low=[bg,panel,raised].some(c=>contrast(c,text)<4.5 || contrast(c,sub)<4.5)
      || contrast(panel,accent)<3 || contrast(panel,light)<3 || custom.slice(8).some(c=>contrast(panel,c)<3);
    const invalid=fields.some(f=>f.box.getAttribute('aria-invalid')==='true');
    apply.disabled=name==='custom'&&invalid;
    warn.textContent=name!=='custom'?'':invalid?'Saisissez six chiffres hexadécimaux après #.':
      low?'Contraste faible. Visez 4,5:1 pour les textes et 3:1 pour les éléments graphiques.':'';
    editor.hidden=name!=='custom';
    host.querySelectorAll('[name=theme]').forEach(radio=>{
      radio.checked=radio.value===name;
      radio.closest('label').querySelector('small').textContent=radio.value===saved.name?'Enregistré':radio.checked?'Aperçu':'';
    });
    if(!repaint)return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(!userId)return;
      renderOverview();
      if(charts.evoDetailChart)renderEvolution();
      if(charts.catChart||charts.distChart)renderAnalyse();
      if(charts.projChart)updateProjChart();
      if(charts.goalSimChart)updateGoalSimChart();
      if(document.getElementById('modal-health')?.classList.contains('show'))renderHealthDashboard();
    });
  }
  for(const [id,title] of Object.entries(names)){
    const card=document.createElement('label');
    card.className='theme-card';
    card.innerHTML=`<input type="radio" name="theme" value="${id}"><span class="theme-sample" aria-hidden="true">
      <svg viewBox="0 0 124 55" fill="none"><rect x="5" y="5" width="23" height="45" rx="3" fill="var(--p1)"/>
      <path d="M11 13h11M11 20h8M11 26h6" stroke="var(--p3)" stroke-width="2" stroke-linecap="round"/>
      <rect x="33" y="5" width="86" height="45" rx="3" fill="var(--p1)"/>
      <path d="M41 14h24" stroke="var(--p5)" stroke-width="3"/><path d="M41 20h14" stroke="var(--p6)" stroke-width="2"/>
      <path d="M40 43L60 32L76 35L89 24L100 26L112 13V46H40Z" fill="var(--p3)" opacity=".15"/>
      <path d="M40 43L60 32L76 35L89 24L100 26L112 13" stroke="var(--p3)" stroke-width="2"/></svg></span>
      <b>${title}</b><span class="theme-swatches" aria-hidden="true"><i></i><i></i><i></i><i></i></span><small></small>`;
    host.querySelector('#themeCards').append(card);
    (palettes[id]||custom).forEach((value,i)=>card.style.setProperty('--p'+i,value));
    card.querySelector('input').onchange=()=>{
      if(id==='custom'&&name!=='custom'&&!saved.at&&!editedCustom)custom=palette().slice();
      changePalette();
      name=id;
      resetFields();
      status.textContent='Aperçu · '+title;
      preview();
    };
  }
  const customCard=host.querySelector('[value=custom]').closest('label');
  for(const [i,title] of labels.entries()){
    const field=document.createElement('div');
    field.innerHTML=`<label for="hex${i}">${title}</label><input type="color" aria-label="Choisir · ${title}"><input type="text" id="hex${i}" maxlength="7" spellcheck="false" autocomplete="off" autocapitalize="off">`;
    const [picker,box]=field.querySelectorAll('input');
    fields.push({picker,box});
    function change(value){
      box.setAttribute('aria-invalid',String(!hex(value)));
      if(hex(value)){
        picker.value=value;
        editedCustom=true;
        custom[i]=value;
        customCard.style.setProperty('--p'+i,value);
      }
      status.textContent='Aperçu · Personnalisé';
      preview();
    }
    picker.oninput=()=>change(box.value=picker.value);
    box.oninput=()=>change(box.value.trim());
    editor.append(field);
  }
  function resetFields(){
    fields.forEach(({picker,box},i)=>{
      picker.value=box.value=custom[i];
      box.removeAttribute('aria-invalid');
      customCard.style.setProperty('--p'+i,custom[i]);
    });
  }
  function restore(value,redraw=true){
    if(redraw)changePalette();
    editedCustom=false;
    name=value.name;
    custom=value.custom.slice();
    status.textContent='';
    resetFields();
    preview(redraw);
  }
  host.querySelector('#themeCancel').onclick=()=>restore(saved);
  host.querySelector('#themeRestore').onclick=()=>restore({...saved,name:'custom'});
  host.querySelector('#themeSignature').onclick=()=>restore({...saved,name:'signature'});
  apply.onclick=async()=>{
    if(!userId||apply.disabled||apply.getAttribute('aria-busy')==='true')return;
    const owner=userId;
    saved={name,custom:custom.slice(),at:Date.now()};
    let local=false;
    try{localStorage.setItem(key(),JSON.stringify(saved));local=true}catch{}
    preview(false);
    status.textContent=local?'Thème enregistré sur cet appareil.':'Stockage indisponible. Thème temporaire.';
    if(!sync.checked)return;
    apply.setAttribute('aria-busy','true');
    status.textContent='Synchronisation…';
    try{
      const {error}=await supabaseClient.auth.updateUser({data:{patrimoine_appearance:saved}});
      if(error)throw error;
      if(owner===userId)status.textContent='Thème synchronisé avec le compte.';
    }catch{
      if(owner===userId)status.textContent=local?'Synchronisation impossible. Thème conservé sur cet appareil.':'Échec de la sauvegarde. Thème temporaire.';
    }finally{if(owner===userId)apply.removeAttribute('aria-busy')}
  };
  function setUser(user){
    const id=user?.id||null;
    if(id===userId)return;
    cancelAnimationFrame(frame);
    clearTimeout(themeTimer);
    root.classList.remove('theme-changing');
    userId=id;
    let local;
    if(id)try{local=parse(JSON.parse(localStorage.getItem(key())))}catch{}
    const remote=parse(user?.user_metadata?.patrimoine_appearance);
    saved=remote && (!local||remote.at>local.at)?remote:local||initial();
    sync.checked=false;
    scopeText();
    apply.removeAttribute('aria-busy');
    restore(saved,false);
  }
  function series(type){
    if(name==='signature')return null;
    const i=['banque','livret','especes','invest'].indexOf(type);
    return i===-1?null:palette()[8+(i+1)%4];
  }
  function stylePlot(config,id){
    if(name==='signature')return;
    const colors=palette(), [,panel,,,,text,sub,line,main]=colors;
    const opts=config.options;
    for(const axis of Object.values(opts.scales||{})){
      axis.ticks={...axis.ticks,color:sub};
      axis.grid={...axis.grid,color:line+'66'};
    }
    const plugins=opts.plugins||={};
    if(plugins.legend?.labels)plugins.legend.labels.color=sub;
    Object.assign(plugins.tooltip||={}, {backgroundColor:panel,borderColor:line,borderWidth:1,titleColor:text,bodyColor:text});
    for(const [i,set] of config.data.datasets.entries()){
      if(['pie','doughnut'].includes(config.type))set.borderColor=panel;
      else if(id==='growthChart'||(id==='distChart'&&!document.querySelector('#page-analyse.analysis-ready'))){
        set.backgroundColor=set.data.map(n=>n<0?getComputedStyle(root).getPropertyValue('--loss').trim():n===0?sub:main);
      }else if(config.type==='line' && (!id.startsWith('spark-')||id==='spark-total') && id!=='evoDetailChart'){
        const c=colors[8+(i%4)];
        set.borderColor=c;
        set.pointBackgroundColor=c;
        if(set.fill)set.backgroundColor=c+'20';
      }
    }
  }
  restore(saved,false);
  return {setUser,stylePlot,series};
})();
