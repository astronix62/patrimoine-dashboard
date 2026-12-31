// Changer de rubrique ne reconstruit pas les champs. Les brouillons restent
// dans le formulaire courant, jamais dans le stockage du navigateur.
const settingsUI = (() => {
  const panel = document.querySelector('#page-parametres .preferences');
  const tabs = [...panel.querySelectorAll('[role=tab]')];
  const sections = [...panel.querySelectorAll('[role=tabpanel]')];
  const selector = panel.querySelector('#settingsCategory');
  const names = Array.from(selector.options, option => option.text);
  const states = new Map();
  const messages = {
    idle: 'Enregistrement automatique à la modification',
    dirty: 'Modification à enregistrer',
    saving: 'Enregistrement en cours…',
    saved: 'Modifications enregistrées',
    error: 'Échec de l’enregistrement. Réessayez.'
  };

  function show(index, focus = false) {
    const changed = sections[index].hidden;
    tabs.forEach((tab,i) => {
      const current = i === index;
      tab.tabIndex = current ? 0 : -1;
      tab.setAttribute('aria-selected', String(current));
      sections[i].hidden = !current;
    });
    selector.selectedIndex = index;
    if (changed && sections[index].id==='prefs-automation') integrity.events();
    if (focus) tabs[index].focus();
    if (changed && sections[index].closest('.page.active') && currentUserId) window.enterWorkspace?.(sections[index], 'section');
  }
  selector.addEventListener('change', () => show(selector.selectedIndex));
  tabs.forEach((tab,i) => {
    tab.addEventListener('click', () => show(i));
    tab.addEventListener('keydown', e => {
      const index = {ArrowRight:i+1, ArrowLeft:i-1, Home:0, End:tabs.length-1}[e.key];
      if (index === undefined) return;
      e.preventDefault();
      show((index+tabs.length)%tabs.length, true);
    });
  });
  function set(group, state, message = messages[state]) {
    const entry = {state};
    states.set(group, entry);
    sections.forEach((section,i) => {
      if (section.dataset.group !== group) return;
      section.dataset.state = state;
      const label = section.querySelector('.save-state');
      label.textContent = message;
      tabs[i].dataset.state = state;
      const suffix = {error:' · erreur', dirty:' · à enregistrer', saving:' · en cours'}[state] || '';
      selector.options[i].text = names[i] + suffix;
      tabs[i].setAttribute('aria-label', names[i] + suffix);
      const button = section.querySelector('.settings-actions button');
      if (button) button.setAttribute('aria-busy',String(state === 'saving'));
    });
    return entry;
  }
  panel.addEventListener('input', e => {
    if (e.target.closest('#themes') || !e.target.matches('input,select') || e.target === selector || e.target.id === 'iphoneUiMode') return;
    const group = e.target.closest('[data-group]')?.dataset.group;
    if (group && states.get(group)?.state !== 'dirty') set(group,'dirty');
  });
  function clear(group) { set(group,'idle') }
  function reset() {
    show(0);
    ['profile','settings','notifications'].forEach(clear);
  }
  reset();
  return {
    set, clear, reset,
    isSaving(group, values) {
      // Un clic peut suivre immédiatement le changement déclenché par le flou.
      const current = states.get(group);
      return current?.state === 'saving' &&
        Object.keys(values).every(key => current.values[key] === values[key]);
    },
    hasDraft: group => ['dirty','saving','error'].includes(states.get(group)?.state),
    begin(group, values = {}) {
      // Un retour réseau tardif ne peut valider une saisie plus récente.
      const current = set(group,'saving');
      current.values = values;
      return (state,message) => {
        if (states.get(group) !== current) return false;
        set(group,state,message);
        return true;
      };
    }
  };
})();
