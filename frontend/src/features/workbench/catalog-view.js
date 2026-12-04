export function createCatalogView(root, { onSelect, onBack, signal }) {
  const back = root.querySelector('#catalog-back');
  const grid = root.querySelector('.catalog-grid');
  const chapters = new Map([...root.querySelectorAll('.course-card')].map(card => [card.dataset.chapter, {
    card,
    button: card.querySelector('.course-open'),
    heading: card.querySelector('.course-topics-heading'),
    topics: card.querySelector('.course-topics'),
  }]));
  let displayedChapter = '', overviewScroll = 0, motion = null;

  grid.addEventListener('click', event => {
    const button = event.target.closest('.course-open');
    if (button) onSelect(button.closest('.course-card').dataset.chapter);
  }, { signal });
  back.addEventListener('click', onBack, { signal });
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !displayedChapter) return;
    event.preventDefault();
    onBack();
  }, { signal });

  function render(chapter, restoreFocus) {
    const previous = displayedChapter;
    if (chapter && !previous) {
      if (restoreFocus) overviewScroll = window.scrollY;
      const height = grid.getBoundingClientRect().height;
      if (height > 0) grid.style.setProperty('--catalog-map-height', `${height}px`);
    } else if (!chapter) {
      grid.style.removeProperty('--catalog-map-height');
    }
    displayedChapter = chapter;
    if (chapter) root.dataset.openChapter = chapter;
    else delete root.dataset.openChapter;
    back.hidden = !chapter;
    for (const [id, { card, button, heading, topics }] of chapters) {
      const selected = chapter === id;
      card.hidden = Boolean(chapter) && !selected;
      button.hidden = selected;
      heading.hidden = topics.hidden = !selected;
    }
    if (restoreFocus) {
      (chapter ? back : chapters.get(previous)?.button)?.focus({ preventScroll: true });
      window.scrollTo({ top: chapter ? 0 : overviewScroll, behavior: 'instant' });
    }
  }

  function stopMotion() {
    if (!motion) return;
    motion.transition.skipTransition();
    motion.card.style.removeProperty('view-transition-name');
    motion = null;
  }

  return {
    hasChapter: chapter => chapters.has(chapter),
    showChapter(chapter, { animate = false } = {}) {
      stopMotion();
      if (chapter === displayedChapter) return;
      const card = chapters.get(chapter || displayedChapter).card;
      if (!animate || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        render(chapter, animate);
        return;
      }
      card.style.viewTransitionName = 'catalog-chapter';
      const next = { card };
      motion = next;
      const transition = document.startViewTransition(() => {
        if (motion === next) render(chapter, true);
      });
      next.transition = transition;
      const cleanup = () => {
        if (motion !== next) return;
        card.style.removeProperty('view-transition-name');
        motion = null;
      };
      transition.ready.catch(() => {});
      transition.finished.then(cleanup, cleanup);
    },
    destroy: stopMotion,
  };
}
