import { OUTFIT_SWATCHES } from '../engine/character.js';
import { VALID_WORLDS, sanitizeHeroName } from '../state.js';

const HERO_OPTIONS = [
  { id: 'knight', label: 'Knight', role: 'Sword & Shield' },
  { id: 'ranger', label: 'Ranger', role: 'Hood & Crossbow' },
  { id: 'mage', label: 'Mage', role: 'Arcane Staff' }
];

const WORLD_LABELS = {
  dungeon: 'Dungeon',
  jungle: 'Jungle',
  ice: 'Ice'
};

/**
 * Screen 1 — Hero Customization framed beside the live interactive 3D turntable pedestal.
 */
export function createHeroScreen({
  container,
  appState,
  screenManager,
  onSelectHero,
  onSelectOutfitColor,
  onSelectWorld
}) {
  container.innerHTML = `
    <div class="hero-screen-layout">
      <aside class="side-panel hero-panel" aria-label="Hero Customization">
        <div class="panel-header">
          <div>
            <div class="eyebrow">Step 1 of 3</div>
            <h2 class="panel-title">Hero Customization</h2>
          </div>
          <span id="heroDailyBadge" class="badge-pill is-hidden">Daily Challenge</span>
        </div>

        <div class="panel-body">
          <section class="field-group">
            <label class="field-label" for="heroNameInput">Hero Name</label>
            <input
              id="heroNameInput"
              class="text-input"
              type="text"
              maxlength="20"
              autocomplete="off"
              spellcheck="false"
              placeholder="Explorer"
            >
            <span class="field-hint">Max 20 characters. Blank defaults to Explorer.</span>
          </section>

          <section class="field-group">
            <div class="field-label">Choose Hero</div>
            <div class="hero-choice-grid" id="heroChoiceGrid">
              ${HERO_OPTIONS.map((h) => `
                <button type="button" class="choice-card" data-hero-id="${h.id}">
                  <span class="choice-title">${h.label}</span>
                  <span class="choice-sub">${h.role}</span>
                </button>
              `).join('')}
            </div>
          </section>

          <section class="field-group">
            <div class="field-label-row">
              <span class="field-label">Outfit Color</span>
              <span id="heroColorLabel" class="mono-muted">Cobalt</span>
            </div>
            <div class="swatch-grid" id="heroSwatchGrid">
              ${OUTFIT_SWATCHES.map((sw) => `
                <button
                  type="button"
                  class="swatch-btn swatch-btn-lg"
                  data-swatch-hex="${sw.hex}"
                  title="${sw.label}"
                  aria-label="Outfit color ${sw.label}"
                  style="background-color: ${sw.hex};"
                ></button>
              `).join('')}
            </div>
          </section>

          <section class="field-group">
            <div class="field-label">World Preview</div>
            <div class="seg-group seg-3">
              ${VALID_WORLDS.map((w) => `
                <button type="button" class="seg-btn" data-hero-world="${w}">${WORLD_LABELS[w]}</button>
              `).join('')}
            </div>
          </section>
        </div>

        <div class="panel-footer">
          <button id="heroBackBtn" type="button" class="btn">Back to Menu</button>
          <button id="heroNextBtn" type="button" class="btn btn-primary">Next: Maze Setup</button>
        </div>
      </aside>

      <div class="turntable-hint-wrap">
        <div class="turntable-hint">Drag 3D hero to rotate</div>
      </div>
    </div>
  `;

  const nameInput = container.querySelector('#heroNameInput');
  const dailyBadge = container.querySelector('#heroDailyBadge');
  const colorLabel = container.querySelector('#heroColorLabel');
  const heroBtns = Array.from(container.querySelectorAll('[data-hero-id]'));
  const swatchBtns = Array.from(container.querySelectorAll('[data-swatch-hex]'));
  const worldBtns = Array.from(container.querySelectorAll('[data-hero-world]'));
  const backBtn = container.querySelector('#heroBackBtn');
  const nextBtn = container.querySelector('#heroNextBtn');

  function sync() {
    const { hero, world, mazeConfig } = appState.state;

    if (document.activeElement !== nameInput) {
      nameInput.value = hero.name;
    }

    if (mazeConfig.isDaily) {
      dailyBadge.textContent = mazeConfig.dailyDate
        ? `Daily • ${mazeConfig.dailyDate}`
        : 'Daily Challenge';
      dailyBadge.classList.remove('is-hidden');
    } else {
      dailyBadge.classList.add('is-hidden');
    }

    heroBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.heroId === hero.modelId);
    });

    const activeHex = hero.outfitColor.toLowerCase();
    let matchedLabel = 'Custom';
    swatchBtns.forEach((btn) => {
      const isMatch = btn.dataset.swatchHex.toLowerCase() === activeHex;
      btn.classList.toggle('is-active', isMatch);
      if (isMatch) {
        matchedLabel = btn.title || matchedLabel;
      }
    });
    colorLabel.textContent = matchedLabel;

    worldBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.heroWorld === world);
    });
  }

  function commitNameInput() {
    const sanitized = sanitizeHeroName(nameInput.value);
    appState.setHero({ name: sanitized });
    nameInput.value = sanitized;
  }

  nameInput.addEventListener('input', () => {
    const trimmed = nameInput.value.trim();
    if (trimmed.length > 0) {
      appState.setHero({ name: nameInput.value });
    }
  });

  nameInput.addEventListener('blur', commitNameInput);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      commitNameInput();
      nameInput.blur();
    }
  });

  heroBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const heroId = btn.dataset.heroId;
      onSelectHero(heroId, { flourish: true });
      sync();
    });
  });

  swatchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectOutfitColor(btn.dataset.swatchHex);
      sync();
    });
  });

  worldBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectWorld(btn.dataset.heroWorld);
      sync();
    });
  });

  backBtn.addEventListener('click', () => {
    commitNameInput();
    screenManager.goTo('menu');
  });

  nextBtn.addEventListener('click', () => {
    commitNameInput();
    screenManager.goTo('setup');
  });

  appState.subscribe(() => sync());
  sync();

  return {
    sync,
    commitNameInput
  };
}
