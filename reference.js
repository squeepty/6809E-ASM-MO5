'use strict';

const french = document.documentElement.lang === 'fr';
const column = document.getElementById('memory-column');
const scanline = document.getElementById('memory-row');
const offset = document.getElementById('memory-offset');
const position = document.getElementById('memory-position');
const value = document.getElementById('memory-value');
const bits = [...document.querySelectorAll('#memory-bits button')];

function hex(number, digits) {
  return '$' + number.toString(16).toUpperCase().padStart(digits, '0');
}

function showAddress() {
  const x = column.valueAsNumber;
  const y = scanline.valueAsNumber;
  if (!Number.isInteger(x) || x < 0 || x > 39 || !Number.isInteger(y) || y < 0 || y > 199) {
    offset.textContent = '—';
    position.textContent = french
      ? 'Choisissez une colonne d’octets de 0 à 39 et une ligne d’écran de 0 à 199.'
      : 'Use a byte column from 0 to 39 and a scanline from 0 to 199.';
    return;
  }
  const firstPixel = x * 8;
  offset.textContent = hex(y * 40 + x, 4);
  position.textContent = french
    ? `Pixels ${firstPixel} à ${firstPixel + 7} sur la ligne ${y}`
    : `Pixels ${firstPixel}–${firstPixel + 7} on scanline ${y}`;
}

column.addEventListener('input', showAddress);
scanline.addEventListener('input', showAddress);
showAddress();

bits.forEach((bit) => {
  bit.addEventListener('click', () => {
    const pressed = bit.getAttribute('aria-pressed') !== 'true';
    bit.setAttribute('aria-pressed', String(pressed));
    bit.textContent = pressed ? '1' : '0';
    const binary = bits.map((button) => button.textContent).join('');
    value.textContent = '%' + binary + ' · ' + hex(Number.parseInt(binary, 2), 2);
  });
});

const search = document.getElementById('mnemonic-query');
const result = document.getElementById('mnemonic-result');
const searchText = (text) => text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
const groups = [...document.querySelectorAll('.mnemonic-group')].map((element) => ({
  element,
  entries: [...element.querySelectorAll('.mnemonic-entry')].map((entry) => ({
    element: entry,
    text: searchText(entry.textContent),
  })),
}));

function filterMnemonics() {
  const query = searchText(search.value.trim());
  const terms = query ? query.split(/\s+/) : [];
  let matches = 0;
  for (const group of groups) {
    let groupMatches = 0;
    for (const entry of group.entries) {
      const visible = terms.every((term) => entry.text.includes(term));
      entry.element.hidden = !visible;
      if (visible) groupMatches++;
    }
    group.element.hidden = groupMatches === 0;
    matches += groupMatches;
  }
  if (!query) result.textContent = '';
  else if (matches) result.textContent = matches + (french
    ? (matches === 1 ? ' résultat' : ' résultats') : (matches === 1 ? ' match' : ' matches'));
  else result.textContent = french
    ? 'Aucun résultat. Essayez un mnémonique ou un terme comme « pile » ou « pixel ».'
    : 'No matches. Try a mnemonic or a term such as “stack” or “pixel”.';
}

search.addEventListener('input', filterMnemonics);
filterMnemonics();
document.getElementById('mnemonic-search').hidden = false;
