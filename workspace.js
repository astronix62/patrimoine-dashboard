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
  function measure() {
    // WebKit peut conserver la valeur de 100dvh du cadre précédent au redimensionnement.
    if(active()){
      const height=window.innerHeight+'px';
      if(root.style.getPropertyValue('--workspace-height')!==height)root.style.setProperty('--workspace-height',height);
    }else root.style.removeProperty('--workspace-height');
    sessionHeight = active() ? session.getBoundingClientRect().height : 0;
    updateSidebar();
  }
  const sizes = new ResizeObserver(measure);
  sizes.observe(session);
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
