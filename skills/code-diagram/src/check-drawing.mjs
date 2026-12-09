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

export function checkStrip({ checked, total, legacyWording = false }) {
  const complete = checked === total;
  let sentence = 'The files exist, but nobody checked that the cards say what the files do.';
  if (checked > 0) {
    const cards = checked === 1 && !legacyWording ? 'card' : 'cards';
    const other = total - checked;
    const show = other === 1 && !legacyWording ? 'shows' : 'show';
    sentence = complete ? 'A fresh agent opened every file and agreed with every card.'
      : `A fresh agent agreed with ${checked} ${cards}. The other ${other} ${show} FILE FOUND ONLY.`;
  }
  const honesty = 'Drawn by an AI agent from the code. It can be wrong: select a card to see the real lines. It shows how the project works and does not look for what is wrong.';
  return `<div class="check-strip"><b class="check-count ${complete ? 'checked' : 'found-only'}">${checked} OF ${total} CHECKED</b><p>${sentence}</p><p class="check-honesty">${honesty}</p></div>`;
}
