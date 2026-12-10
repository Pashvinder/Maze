/**
 * Screen router & reusable Loading Overlay controller for MazeQuest 3D.
 * Manages smooth opacity/fade transitions between:
 * menu | hero | setup | mode | game | result | stats
 */

export const SCREEN_IDS = ['menu', 'hero', 'setup', 'mode', 'game', 'result', 'stats'];

const FADE_MS = 180;

export function createScreenManager({ loadingOverlay = null, loadingLabel = null } = {}) {
  const registry = new Map();
  let currentScreen = null;
  let previousScreen = 'menu';
  let transitionToken = 0;
  let pendingTimers = [];
  let loadingCount = 0;
  let loadingHideTimer = null;

  function clearTimers() {
    for (const id of pendingTimers) {
      clearTimeout(id);
    }
    pendingTimers = [];
  }

  function register(id, config) {
    if (!SCREEN_IDS.includes(id)) {
      throw new Error(`Unknown screen id: ${id}`);
    }
    const element = config.element;
    if (!element) {
      throw new Error(`Screen element missing for "${id}"`);
    }
    element.classList.add('screen-layer', 'is-hidden');
    element.classList.remove('is-visible');
    element.setAttribute('aria-hidden', 'true');

    registry.set(id, {
      id,
      element,
      onEnter: config.onEnter || null,
      onLeave: config.onLeave || null
    });
  }

  async function goTo(targetId, payload = {}) {
    const nextEntry = registry.get(targetId);
    if (!nextEntry) {
      throw new Error(`Screen "${targetId}" is not registered.`);
    }
    if (currentScreen === targetId && !payload.force) {
      return;
    }

    const token = ++transitionToken;
    clearTimers();

    const prevId = currentScreen;
    const prevEntry = prevId ? registry.get(prevId) : null;

    if (prevId && prevId !== targetId) {
      previousScreen = prevId;
    }

    if (prevEntry && prevEntry.onLeave) {
      await prevEntry.onLeave(targetId, payload);
      if (token !== transitionToken) return;
    }

    // Hide any other screen layers cleanly before revealing target
    for (const [id, entry] of registry.entries()) {
      if (id === targetId || id === prevId) continue;
      entry.element.classList.remove('is-visible');
      entry.element.classList.add('is-hidden');
      entry.element.setAttribute('aria-hidden', 'true');
    }

    if (prevEntry && prevId !== targetId) {
      prevEntry.element.classList.remove('is-visible');
      prevEntry.element.setAttribute('aria-hidden', 'true');
      const hideTimer = setTimeout(() => {
        if (token !== transitionToken) return;
        if (currentScreen !== prevId) {
          prevEntry.element.classList.add('is-hidden');
        }
      }, FADE_MS);
      pendingTimers.push(hideTimer);
    }

    currentScreen = targetId;

    if (nextEntry.onEnter) {
      await nextEntry.onEnter(prevId, payload);
      if (token !== transitionToken) return;
    }

    nextEntry.element.classList.remove('is-hidden');
    nextEntry.element.setAttribute('aria-hidden', 'false');
    // Force reflow so CSS opacity transition always triggers smoothly
    void nextEntry.element.offsetWidth;
    nextEntry.element.classList.add('is-visible');
  }

  function goBack(fallback = 'menu', payload = {}) {
    const target = registry.has(previousScreen) && previousScreen !== currentScreen
      ? previousScreen
      : fallback;
    return goTo(target, payload);
  }

  function showLoading(label = 'Loading...') {
    loadingCount += 1;
    if (loadingHideTimer) {
      clearTimeout(loadingHideTimer);
      loadingHideTimer = null;
    }
    if (!loadingOverlay) return;
    if (loadingLabel) {
      loadingLabel.textContent = label;
    }
    loadingOverlay.classList.remove('is-hidden');
    void loadingOverlay.offsetWidth;
    loadingOverlay.classList.add('is-visible');
    loadingOverlay.setAttribute('aria-hidden', 'false');
  }

  function hideLoading(force = false) {
    loadingCount = force ? 0 : Math.max(0, loadingCount - 1);
    if (loadingCount > 0 || !loadingOverlay) return;
    loadingOverlay.classList.remove('is-visible');
    loadingOverlay.setAttribute('aria-hidden', 'true');
    if (loadingHideTimer) {
      clearTimeout(loadingHideTimer);
    }
    loadingHideTimer = setTimeout(() => {
      loadingHideTimer = null;
      if (loadingCount === 0) {
        loadingOverlay.classList.add('is-hidden');
      }
    }, 150);
  }

  return {
    register,
    goTo,
    goBack,
    showLoading,
    hideLoading,
    getCurrentScreen: () => currentScreen,
    getPreviousScreen: () => previousScreen,
    isLoading: () => loadingCount > 0
  };
}
