import assert from 'node:assert/strict';

// Run in the rendered document. Inspect every frame, including the narrow Done
// strip. The inline proof links have always been borderless.
export function inspectFrames() {
  const board = document.querySelector('.composed-board');
  const hand = document.documentElement.classList.contains('by-hand');
  const compact = '.board-statement,.board-number,.board-caption,.board-write-line';
  const frames = [...board.querySelectorAll('.board-frame,.board-written,.board-box,.board-done')]
    .filter(el => !el.matches(compact));
  const problems = [];
  const nib = getComputedStyle(board);
  function hasMask(style) {
    return style.maskImage !== 'none' || style.webkitMaskBoxImageSource !== 'none';
  }
  // Guard against a fixture accidentally losing a whole class of frame.
  for (const kind of ['person','key','screen','brain','step','check','stop','data-node',
    'done','written','service','data','sheet','numbers']) {
    if (!frames.some(el => el.classList.contains('board-' + kind))) problems.push('missing ' + kind);
  }
  const plain = board.querySelectorAll(compact + ',.board-dot,.board-tag');
  for (const el of [...plain, ...document.querySelectorAll('.end-filter label, .end-filter span')]) {
    if ([null,'::before','::after'].some(pseudo => {
      const style = getComputedStyle(el, pseudo);
      return (!pseudo || style.content !== 'none') && hasMask(style);
    })) {
      problems.push('unexpected pen on ' + el.className);
    }
  }
  for (const el of frames) {
    const style = getComputedStyle(el);
    const question = el.matches('.board-check');
    const mask = question ? 'question' : el.matches('.board-stop') ? 'pill' : 'card';
    const pseudo = question ? '::after' : '::before';
    const edge = getComputedStyle(el, pseudo);
    if (hand) {
      const asset = nib.getPropertyValue('--pen-' + mask).trim();
      const corner = edge.webkitMaskBoxImageWidth;
      const validMask = mask === 'card'
        ? edge.webkitMaskBoxImageSource === asset && edge.webkitMaskBoxImageSlice === '18 fill' &&
          /^\d+(?:\.\d+)?px$/u.test(corner) && parseFloat(corner) > 0 && parseFloat(corner) <= 18 && edge.maskImage === 'none'
        : edge.maskImage === asset && edge.webkitMaskBoxImageSource === 'none';
      if (!asset || !validMask || edge.content === 'none' || edge.pointerEvents !== 'none' ||
          (style.borderTopWidth !== '0px' && style.borderTopColor !== 'rgba(0, 0, 0, 0)')) {
        problems.push('frame on ' + el.className);
      }
      el.dataset.testPen = pseudo.slice(2);
    } else if (hasMask(edge) || (!question && style.borderTopWidth === '0px')) {
      problems.push('Clean frame changed on ' + el.className);
    }
  }
  // The live path rules can change edge colour even when a card is faded.
  const colours = [];
  const radios = [...board.closest('.end-page').querySelectorAll('input')];
  for (const radio of radios) {
    radio.click();
    colours.push(frames.map(el => {
      if (hand) return getComputedStyle(el, '::' + el.dataset.testPen).backgroundColor;
      return el.matches('.board-check') ? getComputedStyle(el,'::before').backgroundColor : getComputedStyle(el).borderTopColor;
    }));
  }
  radios[0].click();
  return { problems, colours };
}

// Paint the real browser masks and the real glyphs/marks separately against
// black, without changing any box, font, clipping rule or paint transform.
// Intersecting the two pixel masks also checks the sloping sides of questions,
// curved ends of stops, vertical Done text and words clipped by a card.
export async function checkPaintClearance(browser, metrics, where) {
  const height = await browser.read("document.querySelector('.composed-board').offsetHeight");
  await browser.send('Emulation.setDeviceMetricsOverride', { ...metrics, height: height + 600 });
  const clip = await browser.read(`(() => {
    const board = document.querySelector('.composed-board');
    board.scrollIntoView({block:'center'});
    const rect = board.getBoundingClientRect();
    const x = Math.ceil(rect.left), y = Math.ceil(rect.top);
    if (y < 0 || rect.bottom > innerHeight) throw Error('Board outside the capture');
    return {x, y, width: Math.floor(rect.right) - x, height: Math.floor(rect.bottom) - y, scale:1};
  })()`);
  const sheets = `
    .composed-board {background:black !important;}
    .composed-board *, .composed-board ::before, .composed-board ::after {
      background:transparent !important; border-color:transparent !important;
      outline:none !important; box-shadow:none !important;
      color:transparent !important; -webkit-text-fill-color:transparent !important;
      fill:transparent !important; stroke:transparent !important;
    }
    [data-plate="edges"] [data-test-pen="before"]::before,
    [data-plate="edges"] [data-test-pen="after"]::after {background:white !important;}
    [data-plate="content"] .composed-board *, [data-plate="content"] .board-drop::before {
      color:white !important; -webkit-text-fill-color:white !important;
    }
    [data-plate="content"] .composed-board svg text {fill:white !important;}
    [data-plate="content"] .composed-board :is(.board-tag,.board-dot) {background:white !important;}
  `;
  await browser.read('document.head.appendChild(document.createElement("style")).textContent = ' + JSON.stringify(sheets));
  const plates = [];
  for (const plate of ['edges', 'content']) {
    await browser.read('document.documentElement.dataset.plate = ' + JSON.stringify(plate));
    const image = await browser.send('Page.captureScreenshot', { format:'png', clip });
    plates.push(image.data);
  }
  async function intersect(images) {
    async function readPixels(base64) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + base64;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    const [edges, content] = await Promise.all(images.map(readPixels));
    let edgePixels = 0, contentPixels = 0;
    const hits = [];
    for (let i = 0; i < edges.data.length; i += 4) {
      const ink = edges.data[i] > 32, mark = content.data[i] > 32;
      if (ink) edgePixels++;
      if (mark) contentPixels++;
      if (ink && mark && hits.length < 8) hits.push([i / 4 % edges.width, Math.floor(i / 4 / edges.width)]);
    }
    return { edgePixels, contentPixels, hits };
  }
  const result = await browser.read('(' + intersect.toString() + ')(' + JSON.stringify(plates) + ')');
  assert.ok(result.edgePixels > 100 && result.contentPixels > 100, 'both paint samples in ' + where);
  assert.deepEqual(result.hits, [], 'frame ink crossed words, dots or tags (board x,y) in ' + where);
}
