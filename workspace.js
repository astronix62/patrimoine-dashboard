// Le document reste le seul défilement vertical du contenu principal.
const resetWorkspaceScroll = (() => {
  const root = document.documentElement;
  const app = document.querySelector('.app');
  const header = document.querySelector('.header');
  header.querySelector('.header-logo').addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
    event.preventDefault();
    if (active() && document.getElementById('page-overview').classList.contains('active')) resetWorkspaceScroll();
    else showPage('overview');
  });
  const session = document.getElementById('authStatusBar');
  const sidebar = document.getElementById('sidebar');
  const score = document.getElementById('scoreMini');
  const desktop = matchMedia('(min-width: 769px)');
  const active = () => desktop.matches && !root.classList.contains('is-mobile');
  let sessionHeight = 0, visible = -1;

  function updateSidebar() {
    const next = Math.max(0, sessionHeight - Math.max(0, scrollY));
    if (visible === next) return;
    visible = next;
    sidebar.style.setProperty('--session-visible', next + 'px');
    // Aucun écouteur bloquant sur le reste de la page.
    if (next > .5 && active()) app.addEventListener('wheel', firstStep, {passive:false});
    else app.removeEventListener('wheel', firstStep);
  }
  // Un contrôle déjà actif peut sortir de la zone visible après un zoom.
  // Déplacer uniquement la liste latérale, sans faire défiler la page.
  function revealFocus(){
    const target=document.activeElement;
    if(!active() || target===sidebar || !sidebar.contains(target))return;
    const rect=target.getBoundingClientRect();
    const area=sidebar.getBoundingClientRect();
    if(!rect.height || !area.height)return;
    const inset=parseFloat(getComputedStyle(sidebar).scrollPaddingTop)||0;
    const over=rect.bottom-area.bottom+inset;
    const under=rect.top-area.top-inset;
    if(over>0)sidebar.scrollTop+=Math.ceil(over);
    else if(under<0)sidebar.scrollTop+=Math.floor(under);
  }
  function measure() {
    // WebKit peut conserver la valeur de 100dvh du cadre précédent au redimensionnement.
    if(active()){
      const height=window.innerHeight+'px';
      if(root.style.getPropertyValue('--workspace-height')!==height)root.style.setProperty('--workspace-height',height);
    }else root.style.removeProperty('--workspace-height');
    // La hauteur effective peut différer de la consigne CSS pendant le zoom.
    // La colonne et la simulation consomment la même mesure.
    if(active()){
      const occupied=header.getBoundingClientRect().height+'px';
      if(root.style.getPropertyValue('--occupied-header')!==occupied)root.style.setProperty('--occupied-header',occupied);
    }else root.style.removeProperty('--occupied-header');
    const height = active() ? session.getBoundingClientRect().height : 0;
    if (height !== sessionHeight) root.style.setProperty('--session-height',height+'px');
    sessionHeight = height;
    updateSidebar();
    revealFocus();
  }
  sidebar.addEventListener('focusin',measure);
  // Un changement de bandeau peut modifier le cadre d’un graphique déjà
  // observé dans la même passe. Grouper ces écritures hors de cette passe.
  let measureFrame;
  const sizes = new ResizeObserver(() => {
    cancelAnimationFrame(measureFrame);
    measureFrame = requestAnimationFrame(measure);
  });
  sizes.observe(session);
  sizes.observe(header);
  desktop.addEventListener('change', measure);
  window.addEventListener('resize',measure,{passive:true});
  window.addEventListener('scroll', updateSidebar, {passive:true});
  measure();

  // Le premier cran peut dépasser la hauteur du bandeau. Ne borner que ce
  // franchissement, sans intercepter les gestes de zoom ni les listes internes.
  function atSession(event) {
    return active() && document.documentElement.scrollHeight > innerHeight && event.cancelable && !event.defaultPrevented &&
      !event.ctrlKey && !event.metaKey && !event.altKey && scrollY < sessionHeight - .5 &&
      !document.querySelector('.modal-overlay.show, #authModal.show');
  }
  function hideSession(event) {
    event.preventDefault();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({top:sessionHeight, behavior:reduced ? 'instant' : 'smooth'});
    if (reduced) updateSidebar();
  }
  function firstStep(event) {
    if (event.deltaY <= Math.abs(event.deltaX) || !atSession(event)) return;
    for (let node = event.target; node && node !== document.body; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + node.scrollTop + 1 &&
          /auto|scroll/.test(getComputedStyle(node).overflowY)) return;
    }
    const step = event.deltaMode === 0 ? event.deltaY : Infinity;
    if (step + scrollY <= sessionHeight) return;
    hideSession(event);
  }

  score.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) score.click();
  });
  document.addEventListener('keydown', event => {
    if (!['PageDown',' ','ArrowDown'].includes(event.key) || event.shiftKey || !atSession(event)) return;
    if (event.target.closest('input, textarea, select, button, [role=button], [contenteditable], .sidebar')) return;
    hideSession(event);
  });

  // Pendant une navigation, WebKit peut différer l’événement scroll jusqu’à
  // la prochaine image. Synchroniser la colonne dès le retour en haut.
  return function resetScroll() {
    if (!active()) return;
    window.scrollTo({top:0, behavior:'instant'});
    measure();
  };
})();

// L’entrée appartient à la révélation de la session, même si la page était déjà active.
const workspaceAnimations = new Set();
const quietWorkspace = matchMedia('(prefers-reduced-motion: reduce)');
function cancelWorkspaceMotion() {
  workspaceAnimations.forEach(animation => animation.cancel());
  workspaceAnimations.clear();
}
quietWorkspace.addEventListener('change', cancelWorkspaceMotion);
const motionStyle = getComputedStyle(document.documentElement);
function enterWorkspace(page, kind = 'page') {
  cancelWorkspaceMotion();
  if (!page || quietWorkspace.matches || isMobileView() || !page.animate) return;
  const token = key => motionStyle.getPropertyValue('--' + key).trim();
  const ms = key => parseFloat(token(key));
  const easing = token('ease');
  function play(el, frames, duration, delay = 0) {
    // Une feuille absente ou ancienne ne doit pas interrompre la navigation.
    if (!easing || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(delay)) return;
    const animation = el.animate(frames, { duration, delay, easing, fill:'backwards', id:kind });
    workspaceAnimations.add(animation);
    animation.onfinish = animation.oncancel = () => workspaceAnimations.delete(animation);
  }
  const session = kind === 'dashboard';
  // Le conteneur conserve sa géométrie pour le focus, le scroll et Chart.js.
  play(page, [{opacity:session ? .12 : .52}, {opacity:1}],
    ms(session ? 'session-entry' : kind === 'page' ? 'page-entry' : 'entrance'));
  if (kind === 'section') return;
  const rise = token('rise'), duration = ms('entrance'), step = ms('stagger');
  const widgets = page.querySelectorAll('.kpi-card, .panel, .preferences');
  let index = 0;
  for (const widget of widgets) {
    if (widget.closest('[hidden], [style*="display: none"], [style*="display:none"]')) continue;
    play(widget, [{opacity:.62,transform:'translateY('+rise+')'}, {opacity:1,transform:'none'}],
      duration, (session ? 110 : 0) + Math.min(index++,4)*step);
    if (index === 10) break;
  }
}
