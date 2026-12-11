/**
 * Renders an inline geometric SVG Sun / Moon icon and Day / Night label
 * on toggle buttons without emojis or duplicated markup.
 */
function buildTimeSvg(isNight) {
  if (isNight) {
    return '<svg class="btn-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
  }
  return '<svg class="btn-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"></circle><line x1="12" y1="2" x2="12" y2="4.5"></line><line x1="12" y1="19.5" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="6.7" y2="6.7"></line><line x1="17.3" y1="17.3" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="4.5" y2="12"></line><line x1="19.5" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="6.7" y2="17.3"></line><line x1="17.3" y1="6.7" x2="19.07" y2="4.93"></line></svg>';
}

export function updateTimeToggleButton(btn, timeOfDay) {
  if (!btn) return;
  const isNight = timeOfDay === 'night';
  btn.setAttribute('aria-pressed', String(isNight));
  btn.classList.toggle('is-active', isNight);
  btn.innerHTML = `${buildTimeSvg(isNight)}<span>Sky: ${isNight ? 'Night' : 'Day'}</span>`;
}
