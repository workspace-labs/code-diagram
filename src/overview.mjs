// The order is also the reading order on the first page.
const absentParts = new Map([
  ['Frontend', 'This project has no frontend.'],
  ['Backend', 'This project has no backend.'],
  ['API', 'This project has no API.'],
  ['Database', 'This project has no database.'],
  ['Keys and secrets', 'This project has no keys or secrets.'],
]);

export function overviewLabel(card, number) {
  return absentParts.has(card?.title) ? `Card ${number} "${card.title}"` : `Card ${number}`;
}

export function checkOverviewParts(cards, problems) {
  const seen = new Set();
  for (const [index, card] of cards.entries()) {
    const title = card?.title;
    if (!absentParts.has(title)) {
      problems.push(`Card ${index + 1}: choose one of the five parts: ${[...absentParts.keys()].join(', ')}.`);
    } else if (seen.has(title)) {
      problems.push(`Card ${index + 1}: ${title} is listed more than once. Give each part one card.`);
    } else {
      seen.add(title);
    }
  }
  for (const title of absentParts.keys()) {
    if (!seen.has(title)) problems.push(`The first page is missing the card for ${title}.`);
  }
}

export function buildOverview(cards) {
  const byTitle = new Map(cards.map(card => [card.title, card]));
  return {
    overview: true,
    name: 'What this project has',
    cards: Array.from(absentParts, ([title, description]) => {
      const card = byTitle.get(title);
      return card.status === 'missing' ? { title, status: 'missing', description } : card;
    }),
  };
}
