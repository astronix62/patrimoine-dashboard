// Dessin local et autonome. Aucune lecture distante, aucun calcul de solde.
window.temple = (() => {
  const metals = {
    gold: ['#392004','#ae6b21','#ffdc78','#fff1b1','#c48b37','#8d5316','#4c2706','#edb951'],
    silver: ['#262832','#959aa0','#e6e8ed','#ffffff','#babbbe','#727680','#393a41','#d9dde1'],
    stone: ['#030405','#292727','#525050','#a39e95','#373635','#141313','#070606','#77736b'],
    bronze: ['#361909','#90522c','#e7a36d','#ffd7a6','#a86236','#80401f','#492009','#d18650']
  };
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const gradient=(id,colors,vertical=false)=>`<linearGradient id="t-${id}" ${vertical?'x2="0" y2="1"':''}>
    ${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  function material(key,colors){
    const paint=`url(#t-${key})`, trim=`url(#t-${key}-trim)`;
    const ring=(y,x,w,h)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.7" fill="${paint}" stroke="#0a0604" stroke-width=".7"/>
      <path d="M${x+1} ${y+.8}h${w-2}" stroke="${colors[3]}" opacity=".68"/>`;
    const collar=key==='stone'?'url(#t-gold)':paint;
    return gradient(key,colors)+gradient(key+'-trim',[colors[1],colors[3],colors[4],colors[0]],true)+`
      <g id="t-${key}-cap">
        ${ring(1,2,140,6)}${ring(7,6,132,5)}
        <path d="M12 12H132L113 42H31Z" fill="${paint}"/>
        <path d="${repeat(17,i=>`M${18+6.6*i} 13q3 15 6 0`)}" fill="${trim}" stroke="#0008" stroke-width=".7"/>
        <path d="${repeat(9,i=>`M${32+9*i} 36q-5 -9 4 -14q8 6 4 14`)}" fill="${trim}" stroke="#0008" stroke-width=".7"/>
        ${[0,1].map(i=>`<g transform="${i?'translate(144) scale(-1 1)':''}">
          <path d="M40 20C18 1 1 17 10 29S33 34 29 24Q26 16 19 21Q14 27 21 28"
            fill="${colors[0]}" stroke="${trim}" stroke-width="4.5" stroke-linecap="round"/>
          <path d="M17 33q12 4 20 0l-4 7z" fill="${paint}"/></g>`).join('')}
        ${ring(36,25,94,5)}${ring(41,28,88,5)}
        <rect x="29" y="46" width="86" height="3" fill="${collar}"/>
      </g>
      <g id="t-${key}-shaft">
        <path d="M31 0H113L118 200H26Z" fill="${paint}"/>
        <path d="${repeat(13,i=>`M${32+i*6.2} 0l${(i-6)*.8} 200`)}" stroke="#000" opacity=".37" stroke-width="4.1"/>
        <path d="${repeat(13,i=>`M${34.4+i*6.2} 0l${(i-6)*.8} 200`)}" stroke="${colors[3]}" opacity=".55" stroke-width="1"/>
        ${key==='stone'?'<path d="M31 57l16-6 7 3 12-6 6 1 20-6 5-6 16-9M32 63l17-12m68 83-10 7-12 1-14 8-2 5-23 4-9 5-18 4m50-13-4 9-17 10" stroke="#dbd6ca" fill="none" opacity=".4" stroke-width=".8"/>':''}
        <path d="M31 0H113L118 200H26Z" fill="url(#t-edge)"/>
      </g>
      <g id="t-${key}-base">
        ${ring(0,23,98,6)}${ring(6,20,104,4)}
        <rect x="19" y="10" width="106" height="4" fill="${collar}"/>
        ${ring(14,15,114,7)}${ring(21,10,124,5)}${ring(26,3,138,9)}
      </g>`;
  }
  function backdrop(){
    return `<svg class="capital-scenery" aria-hidden="true" viewBox="0 0 1200 560" preserveAspectRatio="none">
      <defs>
        ${Object.entries(metals).map(([k,v])=>material(k,v)).join('')}
        <linearGradient id="t-edge" x2="0" y2="1"><stop stop-color="#000" stop-opacity=".8"/><stop offset=".13" stop-color="#000" stop-opacity=".04"/><stop offset=".75" stop-color="#000" stop-opacity="0"/><stop offset=".96" stop-color="#080402" stop-opacity=".38"/><stop offset="1" stop-color="#ffc367" stop-opacity=".32"/></linearGradient>
        ${gradient('marble',['#080708','#242220','#0c0b0b','#302b27','#131212','#090808','#25211f','#070707'])}
        ${gradient('step',['#77664c','#221d17','#100e0c','#050505'],true)}
        <radialGradient id="t-glow"><stop stop-color="var(--accent)" stop-opacity=".28"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></radialGradient>
        <pattern id="t-greek" patternUnits="userSpaceOnUse" width="26" height="12"><path d="M0 1h23v10H6V5h11v2H10M26 11H25V0" fill="none" stroke="#bc9452" stroke-width="1.1"/></pattern>
        <pattern id="t-veins" patternUnits="userSpaceOnUse" width="416" height="139"><path d="M0 88l26 -14 42 3 35 -17 13 3 51 -34 17 5 37 -31M86 69l17 2 22 -6 25 3 12 -9M280 139l12 -24 45 -19 13 -15 32 -1 34 -13M240 82l20 -8 19 2 3 -8 62 -22" fill="none" stroke="#d7ccbb" opacity=".16" stroke-width="1"/></pattern>
        <g id="t-wall">
          <path d="M0 0H105L148 425 0 482Z" fill="url(#t-marble)"/>
          ${repeat(3,i=>`<path d="M${i*40} 0V${465-i*14}h36V0" fill="url(#t-marble)" stroke="#65563d" stroke-width=".7"/>`)}
          <path d="M0 0H105L148 425 0 482Z" fill="url(#t-veins)"/>
          <path d="M0 75H177V106H0M0 399H126V425L0 469" fill="url(#t-step)"/>
        </g>
        <g id="t-laurel">
          <path d="M587 79Q535 88 503 59" stroke="#cca764" fill="none"/>
          ${repeat(11,i=>`<path transform="translate(${581-i*7.1} ${80+i*.8-i*i*.25}) rotate(${i*3.2-5})" d="M0 0q-10 -2 -12 -10q8 1 12 10q-8 9 -15 6q6 -6 15 -6" fill="url(#t-gold)"/>`)}
        </g>
      </defs>
      <use href="#t-wall"/><use href="#t-wall" transform="translate(1200) scale(-1 1)"/>
      <ellipse cx="600" cy="359" rx="618" ry="306" fill="url(#t-glow)" opacity=".6"/>
      ${repeat(11,i=>`<rect x="${140+i*84}" y="129" width="78" height="310" rx="2" fill="#14100b" opacity=".13" stroke="#be9657" stroke-width=".8"/>`)}
      <path d="M25 110L600 8 1175 110Z" fill="url(#t-marble)" stroke="url(#t-gold)" stroke-width="3"/>
      <path d="M25 110L600 8 1175 110Z" fill="url(#t-veins)"/>
      <path d="M85 101L600 18 1115 101ZM155 96L600 26 1045 96Z" stroke="#a98955" stroke-width="1" fill="#060505" fill-opacity=".4"/>
      <path d="M240 87L460 64 406 78Z M960 87L740 64 794 78Z" fill="url(#t-gold)" opacity=".52"/>
      <use href="#t-laurel"/><use href="#t-laurel" transform="translate(1200) scale(-1 1)"/>
      <circle cx="600" cy="62" r="32" fill="#100e0b" stroke="#98743a"/>
      ${repeat(32,i=>`<path d="M600 34l1.5 ${i%2?7:13}h-3Z" fill="#e1ba74" transform="rotate(${11.25*i} 600 62)"/>`)}
      <circle cx="600" cy="62" r="14" fill="url(#t-gold)" stroke="#fbe8b6"/>
      <path d="M34 111H1166V159H34Z" fill="url(#t-marble)" stroke="#7b5d33"/>
      <path d="M34 111H1166V159H34Z" fill="url(#t-veins)"/>
      ${[104,111,154,161].map(y=>`<path d="M20 ${y}H1180" stroke="url(#t-gold)" stroke-width="${y%2?2:4}"/>`).join('')}
      <path d="M55 126H340V138H55ZM860 126H1145V138H860Z" fill="url(#t-greek)"/>
      <path d="M65 165H1135L1104 181H96Z" fill="url(#t-step)"/>
      <path d="M0 487L134 419H1066L1200 487V560H0" fill="url(#t-marble)"/>
      <path d="${repeat(19,i=>`M${165+48*i} 419L${(i-9)*110+600} 560`)}" fill="none" stroke="#c7a86c" opacity=".14"/>
      ${[423,432,447,459].map(y=>`<path d="M0 ${y}H1200" stroke="#edbe75" opacity=".2"/>`).join('')}
      <rect y="466" width="1200" height="94" fill="url(#t-step)"/>
      <rect y="466" width="1200" height="94" fill="url(#t-veins)"/>
      <path d="M0 466H1200M0 554H1200" stroke="url(#t-gold)" stroke-width="2"/>
    </svg>
    <div class="capital-motto">FORTUNA · IMPERIUM · PATRIMONIUM</div>`;
  }

  function rank(accounts,order){
    const positive=accounts.filter(a=>a.balance>0).sort((a,b)=>b.balance-a.balance ||
      (String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0));
    const top=positive.length>5?[...positive.slice(0,4),positive.at(-1)]:positive;
    const columns=top.map((a,i)=>({a,metal:i===0?'gold':i===1?'silver':i===top.length-1?'bronze':'stone',
      scale:.35+.65*Math.sqrt(a.balance/top[0].balance)}));
    if(order==='asc')columns.reverse();
    const arranged=order==='center'?[...columns.filter((_,i)=>i%2).reverse(),...columns.filter((_,i)=>i%2===0)]:columns;
    return {columns:arranged,positive:positive.length,share:top.length?
      top.reduce((n,a)=>n+a.balance,0)/positive.reduce((n,a)=>n+a.balance,0):null};
  }

  function render(host,accounts,order){
    const start=performance.now();
    const result=rank(accounts,order);
    const sig=JSON.stringify([order,getCurrency().code,result.columns.map(({a})=>[a.id,a.name,a.balance])]);
    if(host.dataset.scene===sig)return result;
    const animate=!matchMedia('(prefers-reduced-motion: reduce)').matches && !!host.closest('.page.active');
    // Préparer le dessin hors du document et mesurer ensemble les fûts une fois posés.
    const existing=host.querySelector('.colonnade');
    const row=existing||document.createElement('div');
    if(!existing)row.className='colonnade';
    const prev=new Map([...row.querySelectorAll('button[data-account]')].map(btn=>[btn.dataset.account,{
      left:btn.getBoundingClientRect().left,height:btn.querySelector('.shaft').getBoundingClientRect().height,
      focus:document.activeElement===btn
    }]));
    if(!result.columns.length){
      row.innerHTML='<div class="capital-empty">Aucun solde positif à représenter.<br><button class="btn btn-ghost" data-jump="accounts">Voir les comptes</button></div>';
    }else{
      row.classList.toggle('long-amount',result.columns.some(({a})=>fmt(a.balance).length>13));
      row.innerHTML=result.columns.map(({a,metal,scale})=>{
        const part=(name,h)=>`<svg aria-hidden="true" class="${name}" viewBox="0 0 144 ${h}" preserveAspectRatio="none"><use href="#t-${metal}-${name}"/></svg>`;
        const amount=fmt(a.balance);
        // Une coupure éventuelle se fait entre deux groupes de milliers.
        const text=escHtml(amount).replace(/([,\u202f])(?=\d{3})/g,'$1<wbr>');
        return `<button type="button" class="pillar ${metal}" data-account="${escHtml(a.id)}" style="--height:${scale*100}%" title="${escHtml(a.name)} · ${escHtml(amount)}">
           <span class="column-art"><span class="capital-head">
             <b class="pillar-amount" style="--chars:${amount.length}">${text}</b>${part('cap',49)}</span>${part('shaft',200)}${part('base',36)}</span>
           <span class="plaque"><span>${escHtml(a.name)}</span></span></button>`;
      }).join('');
    }
    if(!existing){
      const template=document.createElement('template');
      template.innerHTML=backdrop();
      host.replaceChildren(template.content,row);
    }
    if(result.columns.length && (animate||prev.size)){
      const nodes=[...row.querySelectorAll('button')].map(btn=>{
        const shaft=btn.querySelector('.shaft');
        return {btn,shaft,h:shaft.clientHeight||1,left:prev.size?btn.getBoundingClientRect().left:0};
      });
      // Si la construction dépasse le budget d’interaction, montrer directement
      // les montants. Réévaluer à chaque changement, sans détecter le navigateur.
      result.buildMs=performance.now()-start;
      const play=animate && result.buildMs<=100;
      const moving=nodes.some(({btn,left})=>prev.has(btn.dataset.account)&&Math.abs(prev.get(btn.dataset.account).left-left)>1);
      for(const {btn,shaft,h,left} of nodes){
        const old=prev.get(btn.dataset.account);
        if(old?.focus)btn.focus({preventScroll:true});
        if(!play || !btn.animate)continue;
        const motion={duration:old?740:890,easing:'cubic-bezier(.2,.72,.2,1)'};
        const from=Math.min(old?.height??0,h*100/parseFloat(btn.style.getPropertyValue('--height')));
        // Les colonnes se croisent lors d’un tri. Révéler les chiffres après le passage.
        if(moving)btn.querySelector('.pillar-amount').animate(
          [{opacity:0},{opacity:1}],{delay:740,duration:150,fill:'backwards'});
        if(old && old.left!==left)btn.animate([{transform:'translateX('+(old.left-left)+'px)'},{transform:'none'}],motion);
        shaft.animate([{transform:'scaleY('+from/h+')'},{transform:'none'}],motion);
        btn.querySelector('.capital-head').animate([{transform:'translateY('+(h-from)+'px)'},{transform:'none'}],motion);
        if(!old)btn.querySelector('.plaque').animate([{opacity:0},{opacity:1}],{...motion,duration:480});
      }
    }
    host.dataset.scene=sig;
    return result;
  }
  return {render,rank};
})();
