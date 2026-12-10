export function checkMark(checked) {
  return checked
    ? '<span class="check-mark checked">CHECKED</span>'
    : '<span class="check-mark found-only">FILE FOUND ONLY</span>';
}

export function checkNote(checked, rechecked = false) {
  if (checked && rechecked) return '<p class="check-note">A fresh agent read the current lines after the change and agreed with this box.</p>';
  const sentence = checked
    ? 'A fresh agent, which did not draw this card, read these lines and agreed with the words above.'
    : 'Nobody checked the words above against these lines. Read them yourself, or ask for a check.';
  return `<p class="check-note">${sentence}</p>`;
}

export const allAgreed = 'For each card, a fresh agent read the cited lines and agreed with its description.';

export function checkStrip({ checked, total, legacyWording = false, oldComplete = false }) {
  const complete = checked === total;
  let sentence = 'The files exist, but nobody checked that the cards say what the files do.';
  if (checked > 0) {
    const cards = checked === 1 && !legacyWording ? 'card' : 'cards';
    const other = total - checked;
    const show = other === 1 && !legacyWording ? 'shows' : 'show';
    if (complete) {
      sentence = oldComplete ? 'A fresh agent opened every file and agreed with every card.' : allAgreed;
    } else {
      sentence = `A fresh agent agreed with ${checked} ${cards}. The other ${other} ${show} FILE FOUND ONLY.`;
    }
  }
  const honesty = 'Drawn by an AI agent from the code. It can be wrong: select a card to see the real lines. It shows how the project works and does not look for what is wrong.';
  return `<div class="check-strip"><b class="check-count ${complete ? 'checked' : 'found-only'}">${checked} OF ${total} CHECKED</b><p>${sentence}</p><p class="check-honesty">${honesty}</p></div>`;
}

// 0.5.0 rebuilds the whole inner strip byte for byte before checking its seal.
// Keep that strip in its released form. The adjacent paragraph stays in the
// file through mark and apply, and follows the count written by either tool.
const bannerStart = '<div class="check-banner check-strip">';
export const checkBannerStyle = `<style id="reading-caption">
.check-banner { display: contents; }
.check-banner::before, .check-banner > .reading-caption,
.check-banner > .check-strip > .check-count.checked + p { display: none; }
.check-banner > .check-strip > .check-count.checked + p + .check-honesty::before {
  content: "${allAgreed}"; display: block; color: var(--text); font-size: 13px;
}
@supports selector(:has(*)) {
  .check-banner:has(> .check-strip > .check-count.checked) { display: flex; }
  .by-hand .check-banner:has(> .check-strip > .check-count.checked)::before { display: block; }
  .check-banner > .check-strip:has(> .check-count.checked) { display: contents; }
  .check-banner > .check-strip:has(> .check-count.checked)::before,
  .check-banner > .check-strip > .check-count.checked + p + .check-honesty::before { display: none; }
  .check-banner:has(> .check-strip > .check-count.checked) > .reading-caption { display: block; }
  .check-banner > .check-strip > .check-count.checked { order: -1; }
  .check-banner > .comparison-guidance { flex-basis: 100%; }
}
</style>`;

export function checkBanner(counts) {
  const strip = checkStrip({ ...counts, oldComplete: true });
  if (!counts.total || counts.checked !== counts.total) return strip;
  return bannerStart + '<p class="reading-caption">' + allAgreed + '</p>' + strip + '</div>';
}

export function updateCheckBanner(html, gained) {
  const hasBanner = html.includes(bannerStart);
  html = html.replace(/<div class="check-strip"><b class="check-count [^"]+">(\d+) OF (\d+) CHECKED<[\s\S]*?<\/div>/u,
    (_, checked, total) => {
      const counts = { checked: Number(checked) + gained, total: Number(total) };
      return hasBanner ? checkStrip({ ...counts, oldComplete: true }) : checkBanner(counts);
    });
  return html.includes(checkBannerStyle) ? html : html.replace('</head>', () => checkBannerStyle + '\n</head>');
}
