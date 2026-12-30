// Une seule source de calcul : le détail non arrondi produit par calcScore().
function openHealthDashboard() {
  renderHealthDashboard();
  openModal('health');
}

function renderHealthDashboard() {
  const panel = document.getElementById('diagnostic');
  const b = D.scoreBreakdown;
  const number = value => value.toLocaleString('fr-FR', {maximumFractionDigits:2});
  const history = (D.scoreHistory || []).filter(r => r && Number.isFinite(r.score) &&
    /^\d{4}-\d{2}-\d{2}$/.test(r.month) && r.month <= currentPeriodKey() &&
    Number.isFinite(Date.parse(r.month)));
  if (!b) {
    panel.innerHTML = `<section class="diagnostic-empty">
      ${uiIcon('heart-pulse')}<h3>En attente de données</h3>
      <p>${dataLoad.ready(...dataLoad.essentials)?'Ajoutez un compte ou un objectif pour obtenir votre premier diagnostic.':'Le diagnostic attend les données financières nécessaires.'}</p>
      </section>`;
    if (history.length) drawScoreHistory(panel, history);
    return;
  }
  const prev = history.filter(r => r.month < currentPeriodKey()).at(-1);
  const delta = prev ? b.score - prev.score : null;
  const evolution = !prev ? 'Première mesure' : delta === 0 ? 'Stable · 0 pt' :
    `${uiIcon(delta > 0 ? 'trending-up' : 'trending-down')} ${delta > 0 ? '+' : ''}${number(delta)} pt`;
  const rows = [
    {key:'goal', title:'Objectif', icon:'target', color:'#e6c27b', score:b.pctGoal,
      estimated:b.defaultGoal,
      missing:!b.goal && 'Objectif non défini',
      detail:`${b.goalName} · ${fmt(b.reached)} sur ${fmt(b.goal)}. Il reste ${fmt(Math.max(0,b.goal-b.reached))} à atteindre.`,
      advice:`Il reste ${fmt(Math.max(0,b.goal-b.reached))} pour « ${b.goalName} », soit environ ${fmt(Math.ceil((b.goal-b.reached)/12))} par mois sur un an.`},
    {key:'epargne', title:'Hausses / revenu', icon:'piggy-bank', color:'#7cd7bc', score:b.pctEpargne,
      estimated:b.defaultSettings || !b.periods,
      missing:!(b.revenu > 0) && 'Revenu non défini ou nul',
      detail:b.periods && b.revenu>0 ? `Ce ratio ne mesure pas votre épargne moyenne. ${fmt(b.avgEpargne)} de hausse moyenne pour ${fmt(b.revenu)} de revenu (${number(b.avgEpargne/b.revenu*100)} %). Le maximum est atteint à 50 %.` :
        'Hausse inconnue. Le calcul utilise provisoirement zéro tant que deux relevés ne sont pas disponibles.',
      advice:'Les hausses incluent aussi la valorisation des actifs. Comparez-les aux flux saisis dans Analyse.'},
    {key:'coussin', title:'Réserve de sécurité', icon:'shield-check', color:'#8cbcee', score:b.pctCoussin,
      estimated:b.estimatedCharges,
      missing:!b.charges && 'Charges et budget non définis',
      detail:`${fmt(b.liquidite)} de liquidités pour ${fmt(b.charges)} de charges mensuelles. Couverture de ${number(Math.max(0,b.moisReserve))} mois sur ${b.cibleCoussin} visés.`,
      advice:`Il manque ${fmt(Math.max(0,b.cibleCoussin*b.charges-b.liquidite))} de liquidités pour couvrir ${b.cibleCoussin} mois de charges.`},
    {key:'regularite', title:'Régularité', icon:'trending-up', color:'#bfa7ed', score:b.pctRegularite,
      missing:!b.periods && 'Deux relevés au minimum sont nécessaires',
      detail:`${b.pctRegularite} % de variations positives ou nulles sur les ${b.periods} derniers intervalles entre relevés.`,
      advice:'Comparez vos relevés mensuels pour repérer les baisses et ajuster vos versements réguliers.'},
    {key:'diversite', title:'Diversification', icon:'layout-grid', color:'#eea387', score:b.pctDiversite,
      detail:`${b.typesDifferents} catégorie(s) de comptes. Le barème attribue le maximum à partir de trois catégories distinctes.`,
      advice:'Le barème compte les catégories de comptes. Vérifiez la répartition des avoirs et leurs risques réels.'}
  ].map((r,index) => {
    const theme=document.documentElement.dataset.theme;
    if(theme)r.color=index===0?rootSeriesColor():appearance.series(['','livret','banque','invest','especes'][index]);
    const weight = b.weights[r.key];
    return {...r, weight, points:r.score*weight, gap:(100-r.score)*weight};
  });
  const missing = rows.filter(r => r.missing);
  const measured = rows.filter(r => !r.missing &&
    (r.key !== 'epargne' || (b.periods && !b.defaultSettings)) &&
    (r.key !== 'coussin' || !b.estimatedCharges) &&
    (r.key !== 'goal' || !b.defaultGoal));
  const strength = measured.filter(r => r.score > 50).sort((a,b) => b.points-a.points)[0];
  const priority = measured.filter(r => r.gap > .01).sort((a,b) => b.gap-a.gap)[0];
  const total = rows.reduce((sum,r) => sum+r.points,0);
  const ticks = Array.from({length:100}, (_,i) =>
    `<line transform="rotate(${-144+(i+.5)*2.88})" y1="-104" y2="${i%5 ? -93 : -86}" stroke="${i < b.score ? 'var(--gold-light)' : 'var(--border)'}"/>`).join('');
  panel.innerHTML = `
    <section class="diagnostic-score">
      <h3>Score global</h3><span class="sr-only">${b.score} sur 100</span>
      <svg viewBox="-116 -113 232 210" aria-hidden="true">
        <g stroke-width="2.4" stroke-linecap="round">${ticks}</g>
        <circle r="78" fill="none" stroke="var(--line-warm)"/>
        <circle r="78" fill="none" stroke="var(--gold)" stroke-width="2" pathLength="100"
          transform="rotate(126)" stroke-dasharray="${b.score*.8} 100"/>
        <text y="6" class="dial-value">${b.score}</text><text y="31">SUR 100</text>
        <text x="-58" y="95">0</text><text x="58" y="95">100</text>
      </svg>
      <strong>${b.label}</strong>
      <div class="diagnostic-delta ${delta > 0 ? 'gain' : delta < 0 ? 'loss' : ''}">${evolution}</div>
      ${prev ? '<small>Depuis la mesure précédente</small>' : ''}
    </section>
    <section class="diagnostic-factors">
      <h3>Composition du score <span>${number(total)} points sur 100</span></h3>
      <div class="contributions" role="progressbar" aria-label="Score global" aria-valuenow="${b.score}" aria-valuemin="0" aria-valuemax="100">
        <i style="width:${b.score}%"></i>
      </div>
      <div class="factor factor-head"><span>Dimension</span><span>Note</span><span>Poids</span><span>Points</span></div>
      ${rows.map(r => `<button type="button" class="factor" data-factor="${r.key}" aria-pressed="false"
        aria-label="${r.title}, note ${number(r.score)} sur 100${r.missing ? ' par défaut' : r.estimated ? ' estimée' : ''}, poids ${number(r.weight*100)} %, contribution ${number(r.points)} points"
        aria-controls="factorDetail" style="--accent:${r.color}">
        <span>${uiIcon(r.icon)}<span>${r.title}${r.missing ? '<small>Par défaut</small>' : r.estimated ? '<small>Estimation</small>' : ''}</span></span>
        <span class="factor-grade"><i aria-hidden="true" style="--pct:${r.score}%"></i>${number(r.score)}<small>/100</small></span><span>${number(r.weight*100)} %</span>
        <b>${number(r.points)}</b></button>`).join('')}
      <p id="factorDetail" aria-live="polite"></p>
    </section>
    <div class="diagnostic-insights">
      <section><h3>Lecture du score</h3>
        ${strength ? `<p>${uiIcon('circle-check')}<span><b>Point fort · ${strength.title}</b>${number(strength.points)} points apportés sur ${number(strength.weight*100)} possibles.</span></p>` : ''}
        ${priority ? `<p>${uiIcon('target')}<span><b>Écart principal · ${priority.title}</b>${number(priority.gap)} points à gagner. ${escapeHtml(priority.advice)}</span></p>` : ''}
        ${measured.filter(r => r !== priority && r.score < 60).map(r =>
          `<p>${uiIcon(r.icon)}<span><b>${r.title}</b>${escapeHtml(r.advice)}</span></p>`).join('')}
      </section>
    </div>`;
  const info = [];
  if (b.defaultSettings) info.push('Montants non renseignés. Complétez les valeurs dans Paramètres, rubrique Finances.');
  else if (b.defaultGoal) info.push('La cible globale est à définir.');
  if(b.legacyAmounts)info.push('Les montants enregistrés correspondent aux anciens préréglages. Vérifiez vos paramètres.');
  missing.forEach(r => info.push(r.title + ' · ' + r.missing + '. Note neutre de 50/100 par défaut.'));
  if (!b.periods && b.revenu > 0) info.push('Hausse provisoirement fixée à zéro faute d’historique.');
  if (b.estimatedCharges) info.push('Charges estimées à 60 % du budget, soit ' + fmt(b.charges) + ' par mois.');
  if (info.length) {
    panel.querySelector('.diagnostic-insights section').insertAdjacentHTML('beforeend',
      `<p>${uiIcon('info')}<span><b>Données à préciser</b>${info.map(escapeHtml).join('<br>')}</span></p>`);
  }
  const factors = panel.querySelectorAll('button.factor');
  function select(index) {
    const r = rows[index];
    factors.forEach((btn,i) => btn.setAttribute('aria-pressed',String(i===index)));
    const detail = panel.querySelector('#factorDetail');
    detail.style.setProperty('--accent',r.color);
    const note = r.missing ? r.missing + '. Note neutre de 50/100 par défaut.' : r.detail;
    detail.textContent = (r.estimated && !r.missing ? 'Estimation · ' : '') + note;
  }
  factors.forEach((btn,i) => btn.addEventListener('click',() => select(i)));
  select(missing.length ? rows.indexOf(missing[0]) : 0);
  drawScoreHistory(panel,history);
  panel.insertAdjacentHTML('beforeend',`<details><summary>Comment le score est-il calculé ?</summary>
    <p>Chaque note sur 100 est multipliée par son poids, adapté à votre situation et à votre horizon.
    La somme est arrondie une seule fois après le calcul. Les valeurs affichées sont arrondies à deux décimales au maximum.
    La partie colorée représente les points obtenus et la partie sombre les points restants.
    Le ratio hausses / revenu retient uniquement les hausses sur les douze dernières variations. Les liquidités regroupent les comptes bancaires et les espèces.</p></details>`);
}

// Les relevés réels, espacés par observation, restent consultables au clavier.
function drawScoreHistory(panel, history) {
  const section = document.createElement('section');
  section.className = 'diagnostic-history';
  panel.append(section);
  const last = history.length - 1;
  const label = i => new Date(history[i].month + 'T12:00:00').toLocaleDateString('fr-FR',
    {day:'numeric', month:'short',year:'numeric'});
  section.innerHTML = '<h3>Évolution du score</h3>';
  if (last < 1) {
    section.classList.add('first-reading');
    section.innerHTML += `<p>${last === 0 ? label(0)+' · '+history[0].score+'/100' : 'En attente de mesure'}</p>
      <p>La courbe apparaîtra à la prochaine mesure. Une valeur est conservée par quinzaine.</p>`;
    return;
  }
  const x = i => i*100/last;
  const y = i => 100-history[i].score;
  const path = history.map((_,i) => `${x(i)},${y(i)}`).join(' ');
  section.innerHTML += `<output></output>
    <div class="history-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="scoreShade" x2="0" y2="1">
          <stop stop-color="var(--gold)" stop-opacity=".32"/><stop offset="1" stop-color="var(--gold)" stop-opacity="0"/>
        </linearGradient></defs>
        <polygon points="0,100 ${path} 100,100" fill="url(#scoreShade)"/>
        <polyline points="${path}" stroke="var(--gold-light)" stroke-width="2" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
      ${history.length <= 32 ? history.map((_,i) => `<i class="history-point" style="left:${x(i)}%;top:${y(i)}%"></i>`).join('') : ''}
      <span class="history-marker"></span>
      <input type="range" min="0" max="${last}" step="1" value="${last}" aria-label="Parcourir les mesures du score">
    </div>
    <div class="history-dates"><span>${label(0)}</span><span>${label(last)}</span></div>`;
  const slider = section.querySelector('input');
  const marker = section.querySelector('.history-marker');
  function display(i) {
    const description = label(i)+' · '+history[i].score+'/100';
    if (slider.valueAsNumber !== i) slider.value = i;
    slider.setAttribute('aria-valuetext', description);
    section.querySelector('output').textContent = description;
    marker.style.left = x(i)+'%';
    marker.style.top = y(i)+'%';
  }
  slider.addEventListener('input', () => display(slider.valueAsNumber));
  slider.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && !e.buttons) display(Math.round(Math.min(1,Math.max(0,e.offsetX/slider.clientWidth))*last));
  });
  display(last);
}
