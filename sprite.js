'use strict';

// MO5 palette in PBGR order. RGB approximates the technical manual's PROM levels.
const mo5Palette = [
  '#000000', '#ff5555', '#00ff00', '#ffff00', '#5555ff', '#ff00ff', '#55ffff', '#ffffff',
  '#aaaaaa', '#ffaaaa', '#aaffaa', '#ffffaa', '#55aaff', '#ffaaff', '#aaffff', '#ffaa55',
];

function createSpritePreview(screen, followFrames) {
  const french = document.documentElement.lang === 'fr';
  const bytesPerLine = screen.width / 8;
  const screenBytes = bytesPerLine * screen.height;
  const blockCount = screen.dataset.blocks === '2' ? 2 : 1;
  const blockRows = screen.dataset.blockRows === '2' ? 2 : 1;
  const bankedVideo = screen.dataset.bankedVideo === 'true';
  const previewWidth = blockCount * 8;
  const previewHeight = screen.dataset.rows === '1' ? 1 : blockRows * 8;
  const fixedAddress = screen.dataset.previewAddress === undefined ? null : Number(screen.dataset.previewAddress);
  const starterAddress = fixedAddress ?? 0x0f14;
  const context = screen.getContext('2d');
  const zoom = document.getElementById('sprite-zoom');
  const rowOutput = document.getElementById('sprite-rows');
  const byteOutput = document.getElementById('sprite-byte');
  const screenOutput = document.getElementById('screen-bytes');
  const position = document.getElementById('sprite-position');
  const orOutputs = [...document.querySelectorAll('[data-or-value]')];
  const colorOutputs = [...document.querySelectorAll('[data-color-byte]')];
  const background = new Uint8Array(screenBytes);
  if (screen.dataset.background === 'diagonal') {
    for (let row = 0; row < screen.height; row++) {
      const diagonal = 0x80 >> (row % 8);
      const start = row * bytesPerLine;
      background.fill(diagonal, start, start + bytesPerLine);
    }
  }
  const pixels = zoom ? Array.from({ length: previewWidth * previewHeight }, () => {
    const pixel = document.createElement('span');
    pixel.setAttribute('aria-hidden', 'true');
    return pixel;
  }) : [];
  zoom?.append(...pixels);

  const writes = new Set();
  let blockAddress = null;
  let rowsWritten = 0;
  let dirty = true;

  function initialize(ram) {
    ram.set(background);
  }

  function showOr(values) {
    for (const output of orOutputs) {
      const value = values?.[output.dataset.orValue];
      output.textContent = value === undefined ? '—' : value.toString(2).padStart(8, '0');
    }
  }

  function recordInstruction({ writeAddress, colorWrite, bitwiseOr }) {
    if (bitwiseOr) showOr(bitwiseOr);
    if (writeAddress === undefined || writeAddress >= screenBytes) return;
    dirty = true;
    if (colorWrite) return;
    if (!followFrames && fixedAddress === null) blockAddress ??= writeAddress;
    writes.add(writeAddress);
  }

  function isPreviewAddress(address) {
    if (!zoom || address === undefined || address >= screenBytes) return false;
    const start = blockAddress ?? starterAddress;
    const column = address % bytesPerLine - start % bytesPerLine;
    const scanline = Math.floor(start / bytesPerLine);
    const top = blockRows === 2 ? scanline - scanline % 8 : scanline;
    const row = Math.floor(address / bytesPerLine) - top;
    return column >= 0 && column < blockCount && row >= 0 && row < previewHeight;
  }

  function setPreviewAddress(address) {
    blockAddress = address;
    dirty = true;
  }

  function render(ram, colorRam) {
    if (!dirty) return;
    dirty = false;

    const memory = ram ?? background;
    if (bankedVideo) {
      context.fillStyle = mo5Palette[0];
      context.fillRect(0, 0, screen.width, screen.height);
    } else {
      context.clearRect(0, 0, screen.width, screen.height);
    }
    context.fillStyle = '#d8d0ff';
    for (let index = 0; index < screenBytes; index++) {
      const value = memory[index];
      const attribute = colorRam?.[index] ?? 0;
      const backgroundColor = attribute & 0x0f;
      if (!value && !backgroundColor) continue;
      const column = (index % bytesPerLine) * 8;
      const line = Math.floor(index / bytesPerLine);
      if (backgroundColor) {
        context.fillStyle = mo5Palette[backgroundColor];
        context.fillRect(column, line, 8, 1);
      }
      if (colorRam) context.fillStyle = mo5Palette[attribute >> 4];
      for (let bit = 0; bit < 8; bit++) {
        if (value & (0x80 >> bit)) context.fillRect(column + bit, line, 1, 1);
      }
    }
    if (screenOutput) screenOutput.textContent = screenWriteSummary();
    if (!zoom) return;

    const address = blockAddress ?? starterAddress;
    const blockColumn = address % bytesPerLine;
    const x = blockColumn * 8;
    const y = Math.floor(address / bytesPerLine);
    const blockRow = Math.floor(y / 8);
    const previewY = blockRows === 2 ? blockRow * 8 : y;
    const previewAddress = previewY * bytesPerLine + blockColumn;
    context.strokeStyle = '#9084ee';
    context.strokeRect(x - 1.5, previewY - 1.5, previewWidth + 3, previewHeight + 3);
    for (const output of colorOutputs) {
      const block = Number(output.dataset.colorByte);
      const value = blockColumn + block < bytesPerLine ? colorRam?.[address + block] : undefined;
      output.textContent = value === undefined ? '—' : MC6809Lesson.hex(value);
    }

    const binaryRows = [];
    rowsWritten = 0;
    for (let row = 0; row < previewHeight; row++) {
      const rowAddress = previewAddress + row * bytesPerLine;
      let bits = '';
      let rowWritten = true;
      for (let block = 0; block < blockCount; block++) {
        const cellAddress = rowAddress + block;
        const visible = cellAddress < screenBytes && blockColumn + block < bytesPerLine;
        const value = visible ? memory[cellAddress] : 0;
        bits += value.toString(2).padStart(8, '0');
        rowWritten &&= visible && writes.has(cellAddress);
        const attribute = (visible ? colorRam?.[cellAddress] : undefined) ?? 0;
        for (let bit = 0; bit < 8; bit++) {
          const pixel = pixels[row * previewWidth + block * 8 + bit];
          const lit = Boolean(value & (0x80 >> bit));
          pixel.classList.toggle('lit', lit);
          if (bankedVideo) pixel.style.backgroundColor = mo5Palette[lit ? attribute >> 4 : attribute & 0x0f];
        }
      }
      if (rowWritten) rowsWritten++;
      binaryRows.push(bits);
    }

    const blockLocation = blockColumn + ', ' + blockRow;
    const pixelLocation = x + ', ' + y;
    const startAddress = MC6809Lesson.hex(address, 4);
    const blockLabels = french ? ['Bloc', 'Bloc gauche', 'Bloc supérieur gauche'] : ['Block', 'Left block', 'Top-left block'];
    const positionLabel = blockLabels[blockRows === 2 ? 2 : blockCount - 1];
    const blockPrefix = previewHeight === 1 ? '' : positionLabel + ' (' + blockLocation + ') · ';
    position.textContent = blockPrefix + 'Pixel (' + pixelLocation + ') · ';
    const addressLabel = document.createElement('code');
    addressLabel.textContent = startAddress;
    position.append(addressLabel);
    screen.setAttribute('aria-label', french
      ? `Écran du MO5 avec un cadre au pixel (${x}, ${previewY})`
      : `MO5 screen with the preview outlined at pixel ${x}, ${previewY}`);
    zoom.setAttribute('aria-label', french
      ? `Aperçu de ${previewWidth} pixels sur ${previewHeight}. Lignes en binaire : ${binaryRows.join(', ')}.`
      : `${previewWidth} by ${previewHeight} pixel preview. Binary rows: ${binaryRows.join(', ')}.`);
    if (rowOutput) rowOutput.textContent = rowWriteSummary();
    if (byteOutput) byteOutput.textContent = binaryRows[0];
  }

  function reset() {
    writes.clear();
    blockAddress = null;
    dirty = true;
    showOr();
  }

  function screenWriteSummary() {
    if (french) {
      return `${writes.size} ${writes.size > 1 ? 'octets écrits' : 'octet écrit'} sur ${screenBytes.toLocaleString('fr-FR')}`;
    }
    return writes.size + ' of ' + screenBytes + ' bytes written';
  }

  function rowWriteSummary() {
    return french
      ? `${rowsWritten} ${rowsWritten > 1 ? 'lignes écrites' : 'ligne écrite'} sur ${previewHeight}`
      : `${rowsWritten} of ${previewHeight} rows written`;
  }

  function summary() {
    if (screenOutput) return screenWriteSummary() + '.';
    return rowWriteSummary() + (french ? ' dans l’aperçu.' : ' in the pixel preview.');
  }

  return { initialize, recordInstruction, isPreviewAddress, setPreviewAddress, render, reset, summary };
}
