'use strict';

const byId = (id) => document.getElementById(id);
const french = document.documentElement.lang === 'fr';
const text = (english, frenchText) => french ? frenchText : english;
const stateLabels = french
  ? { ready: 'Prêt', running: 'En cours', paused: 'En pause', done: 'Terminé', error: 'Erreur' }
  : { ready: 'Ready', running: 'Running', paused: 'Paused', done: 'Complete', error: 'Error' };
const source = byId('source');
const starterSource = source.defaultValue;
const runBatch = Number(source.dataset.runBatch);
const highlightFirstExecution = source.hasAttribute('data-highlight-first-execution');
const mirror = byId('editor-mirror');
const assemblyDisplay = byId('assembly-display');
const lineNumbers = byId('line-numbers');
const restore = byId('restore');
const copyButton = byId('copy-source');
const copyStatus = byId('copy-status');
const runButton = byId('run');
const stepButton = byId('step');
const status = byId('machine-status');
const trace = byId('trace-values');
const traceAddress = trace?.dataset.address ? Number(trace.dataset.address) : undefined;
const instructionCount = byId('instruction-count');
const executedAddresses = new Set();
const frameOutput = byId('scroll-frame');
const frameInterval = Number(frameOutput?.dataset.frameInterval) || 240;
const frameCheckpointLabels = frameOutput?.dataset.frameCheckpoints?.split(/\s+/) ?? [];
const previewWriteInterval = Number(frameOutput?.dataset.previewWriteInterval) || 0;
const frameStep = Number(frameOutput?.dataset.frameStep) || 1;
const frameAddressRegister = frameOutput?.dataset.frameAddressRegister;
const instructionLimit = Number(source.dataset.instructionLimit) || (frameOutput ? 768 : undefined);
const traceDetail = byId('trace-detail');
const readyHint = traceDetail.textContent;
const announcement = byId('announcement');
const conceptButtons = [...document.querySelectorAll('[data-concept]')];
const registerOutputs = [...document.querySelectorAll('[data-register]')];
const { assemble, start, step, hex, mnemonics, origin } = MC6809Lesson;

const screen = byId('mo5-screen');
const bankedVideo = screen?.dataset.bankedVideo === 'true';
const sprite = screen ? createSpritePreview(screen, Boolean(frameAddressRegister)) : null;
const concepts = conceptButtons.map((button) => ({
  mnemonics: button.dataset.mnemonics?.split(/\s+/) ?? [],
  instructions: button.dataset.instructions?.split('|').map(instructionKey) ?? [],
}));
const assemblyTokens = new RegExp(
  '(;.*)|([a-z_]\\w*:)|\\b(' + mnemonics.join('|') + ')\\b|(#[ \\t]*(?:\\$[\\da-f]+|%[01]+|\\d+)|\\$[\\da-f]+|%[01]+)|([^;#%\\w$]+|[\\s\\S])',
  'gi'
);

let cpu = null;
let timer = null;
let copyResetTimer;
let failure = null;
let selectedConcept = null;
let codeLines = [];
let gutterLines = [];
let previousWriteCount = -1;
let frameBoundary;
let frameCheckpoints = new Set();
let pendingFrameCheckpoints = new Set();
let completedFrames = 0;

function instructionKey(line) {
  return line.split(';', 1)[0].replace(/^\s*[a-z_]\w*:/i, '').replace(/\s+/g, '').toUpperCase();
}

function formatAssembly() {
  codeLines = [];
  gutterLines = [];
  source.value.split('\n').forEach((line, index) => {
    const number = document.createElement('span');
    number.textContent = String(index + 1).padStart(2, '0');
    gutterLines.push(number);

    const row = document.createElement('span');
    row.className = 'code-line';
    row.dataset.instruction = instructionKey(line);
    const parts = line.matchAll(assemblyTokens);
    for (const [text, comment, label, mnemonic, literal] of parts) {
      const token = document.createElement('span');
      token.className = comment ? 'comment' : label ? 'label' : mnemonic ? 'keyword' : literal ? 'number' : '';
      if (literal?.startsWith('%') && /^\s*(?:[a-z_]\w*:\s*)?FCB\b/i.test(line)) {
        token.append('%');
        for (const bit of literal.slice(1)) {
          const digit = document.createElement('span');
          digit.className = bit === '1' ? 'bit-on' : 'bit-off';
          digit.textContent = bit;
          token.append(digit);
        }
      } else {
        token.textContent = text;
      }
      row.append(token);
    }
    codeLines.push(row);
  });
  assemblyDisplay.replaceChildren(...codeLines);
  lineNumbers.replaceChildren(...gutterLines);
  synchronizeScroll();
}

function synchronizeScroll() {
  mirror.scrollTop = source.scrollTop;
  mirror.scrollLeft = source.scrollLeft;
  lineNumbers.scrollTop = source.scrollTop;
}

function revealCodeLine(index) {
  const row = codeLines[index];
  if (!row) return;
  if (row.offsetTop < source.scrollTop) {
    source.scrollTop = row.offsetTop - 12;
  } else if (row.offsetTop + row.offsetHeight > source.scrollTop + source.clientHeight) {
    source.scrollTop = row.offsetTop + row.offsetHeight - source.clientHeight + 12;
  }
  synchronizeScroll();
}

function matchesConcept(group, row, mnemonic = row?.querySelector('.keyword')?.textContent.toUpperCase()) {
  return group.mnemonics.includes(mnemonic) || group.instructions.includes(row?.dataset.instruction);
}

function renderHighlights() {
  const activeLine = failure ? failure.line : cpu?.last?.line;
  const concept = selectedConcept ?? concepts.findIndex((group) =>
    matchesConcept(group, codeLines[activeLine], cpu?.last?.mnemonic)
  );
  const selectedGroup = concepts[selectedConcept];

  codeLines.forEach((row, index) => {
    const highlighted = selectedGroup ? matchesConcept(selectedGroup, row) : activeLine === index;
    row.classList.toggle('highlight', highlighted);
    row.classList.toggle('error-line', Boolean(failure && activeLine === index));
    gutterLines[index].classList.toggle('highlight', highlighted);
  });
  conceptButtons.forEach((button, index) => {
    button.classList.toggle('active', concept === index && !failure);
    button.setAttribute('aria-pressed', String(selectedConcept === index));
  });
  if (selectedGroup) {
    revealCodeLine(codeLines.findIndex((row) => row.classList.contains('highlight')));
  } else {
    revealCodeLine(activeLine);
  }
}

function renderTrace(writes) {
  if (writes.length === previousWriteCount) return;
  previousWriteCount = writes.length;
  const cells = Array.from({ length: Math.max(writes.length, 10) }, (_, index) => {
    const cell = document.createElement('li');
    if (index >= writes.length) {
      cell.className = 'empty';
      cell.textContent = '·';
      cell.setAttribute('aria-hidden', 'true');
    } else {
      cell.classList.toggle('latest', index === writes.length - 1);
      cell.textContent = String(writes[index]).padStart(2, '0');
    }
    return cell;
  });
  trace.replaceChildren(...cells);
  trace.scrollTop = trace.scrollHeight;
}

function valueCount(count) {
  return count + text(count === 1 ? ' value' : ' values', count > 1 ? ' valeurs' : ' valeur');
}

function render(showSprite = true) {
  const running = timer !== null;
  const state = failure ? 'error' : cpu?.finished ? 'done' : running ? 'running' : cpu ? 'paused' : 'ready';
  status.dataset.state = state;
  status.textContent = stateLabels[state];
  byId('run-label').textContent = running ? 'Pause' : cpu && !failure && !cpu.finished
    ? text('Resume', 'Reprendre') : text('Run', 'Exécuter');
  byId('run-icon').textContent = running ? 'Ⅱ' : '▶';
  stepButton.disabled = running;
  restore.disabled = source.value === starterSource;

  const count = cpu?.count ?? 0;
  const registerValues = { count, pc: cpu?.finished ? null : cpu?.pc ?? origin };
  for (const output of registerOutputs) {
    const key = output.dataset.register;
    const value = key === 'pc' || key === 'count' ? registerValues[key] : count ? cpu[key] : null;
    let displayValue = value ?? '—';
    if (value !== null && output.dataset.hex) displayValue = hex(value, Number(output.dataset.hex));
    else if (value !== null && output.dataset.binary) displayValue = value.toString(2).padStart(Number(output.dataset.binary), '0');
    output.textContent = displayValue;
  }
  traceDetail.textContent = failure?.message ?? cpu?.last?.message ?? readyHint;
  if (frameOutput) {
    frameOutput.textContent = completedFrames && frameOutput.dataset.showOffset === 'true'
      ? (completedFrames - 1) * frameStep + text(' px right', ' px à droite')
      : completedFrames ? text('Frame ', 'Image ') + completedFrames : text('No frame yet', 'Aucune image pour l’instant');
  }
  if (showSprite) sprite?.render(cpu?.ram, cpu?.colorRam);
  if (instructionCount) {
    const singular = french ? count <= 1 : count === 1;
    instructionCount.textContent = count.toLocaleString(french ? 'fr-FR' : undefined) +
      (singular ? ' instruction' : ' instructions');
  }
  if (trace) {
    const writes = cpu?.writes ?? [];
    byId('write-count').textContent = valueCount(writes.length);
    renderTrace(writes);
  }
  renderHighlights();
}

function pause() {
  window.clearTimeout(timer);
  timer = null;
}

function reset() {
  pause();
  cpu = null;
  failure = null;
  selectedConcept = null;
  completedFrames = 0;
  executedAddresses.clear();
  sprite?.reset();
  announcement.textContent = '';
  render();
}

function prepare() {
  if (cpu && !cpu.finished && !failure) return true;
  cpu = null;
  failure = null;
  completedFrames = 0;
  executedAddresses.clear();
  sprite?.reset();
  try {
    const program = assemble(source.value);
    frameBoundary = program.labels.get(frameOutput?.dataset.frameBoundary);
    frameCheckpoints = new Set(frameBoundary === undefined ? [] : frameCheckpointLabels
      .map((label) => program.labels.get(label))
      .filter((address) => address !== frameBoundary && program.listing.has(address)));
    pendingFrameCheckpoints = new Set(frameCheckpoints);
    cpu = start(program, { instructionLimit, watchAddress: traceAddress, bankedVideo });
    sprite?.initialize(cpu.ram);
    return true;
  } catch (error) {
    failure = error;
    render();
    announcement.textContent = error.message;
    return false;
  }
}

function tick(count, announceStep = false) {
  let frameFinished = false;
  let firstExecution = false;
  try {
    for (let index = 0; index < count && !cpu.finished; index++) {
      const address = cpu.pc;
      step(cpu);
      sprite?.recordInstruction(cpu.last);
      if (highlightFirstExecution) {
        firstExecution = !executedAddresses.has(address);
        executedAddresses.add(address);
      }
      if (address === frameBoundary) {
        frameFinished = true;
        completedFrames++;
        pendingFrameCheckpoints = new Set(frameCheckpoints);
        if (frameAddressRegister) sprite?.setPreviewAddress(cpu[frameAddressRegister]);
        break;
      }
      const checkpoint = pendingFrameCheckpoints.delete(address);
      if (timer !== null && (firstExecution || checkpoint ||
        (previewWriteInterval && sprite?.isPreviewAddress(cpu.last.writeAddress)))) break;
    }
  } catch (error) {
    failure = error;
    pause();
  }
  if (cpu.finished) pause();
  const holdFrame = !previewWriteInterval && (frameCheckpoints.size || (highlightFirstExecution && frameBoundary !== undefined));
  render(timer === null || !holdFrame || frameFinished);

  if (failure) {
    announcement.textContent = failure.message;
  } else if (cpu.finished) {
    let result = french
      ? valueCount(cpu.writes.length) + (cpu.writes.length > 1 ? ' écrites.' : ' écrite.')
      : cpu.writes.length + ' values written.';
    if (completedFrames) {
      result = completedFrames + (completedFrames === 1
        ? text(' frame drawn.', ' image dessinée.') : text(' frames drawn.', ' images dessinées.'));
    } else if (sprite && !trace) {
      result = sprite.summary();
    }
    announcement.textContent = text('Program complete. ', 'Programme terminé. ') + result;
  } else if (announceStep) {
    announcement.textContent = cpu.last.message;
  }
  return firstExecution;
}

function runWithFirstExecutionHighlights() {
  const batch = runBatch || 128;
  const interval = frameBoundary === undefined ? 32 : Math.max(24, frameInterval / (frameCheckpoints.size + 1));
  const advance = () => {
    const firstExecution = tick(batch);
    if (timer !== null) timer = window.setTimeout(advance, firstExecution ? 72 : interval);
  };
  timer = window.setTimeout(advance, 0);
  render();
}

function toggleRun() {
  if (timer !== null) {
    pause();
    render();
    announcement.textContent = text('Program paused.', 'Programme en pause.');
    return;
  }
  selectedConcept = null;
  if (!prepare()) return;
  if (highlightFirstExecution) {
    runWithFirstExecutionHighlights();
  } else if (previewWriteInterval || frameBoundary !== undefined) {
    const batch = runBatch || 128;
    const interval = previewWriteInterval || frameInterval / (frameCheckpoints.size + 1);
    timer = window.setInterval(() => tick(batch), interval);
    tick(batch);
  } else if (runBatch) {
    timer = window.setInterval(() => tick(runBatch), 32);
    tick(runBatch);
  } else {
    timer = window.setInterval(() => tick(cpu.count < 64 ? 1 : 8), 85);
    tick(1);
  }
}

async function copyCode(code) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(code);
      return true;
    } catch {
      // Some browsers block clipboard access when opening the lesson from disk.
    }
  }

  const previousFocus = document.activeElement;
  const selection = document.createElement('textarea');
  selection.className = 'visually-hidden';
  selection.value = code;
  selection.readOnly = true;
  selection.tabIndex = -1;
  document.body.append(selection);
  try {
    selection.focus({ preventScroll: true });
    selection.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    selection.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

copyButton.addEventListener('click', async () => {
  const copied = await copyCode(source.value);
  copyButton.textContent = copied ? text('Copied', 'Copié') : text('Copy failed', 'Échec de la copie');
  copyStatus.textContent = copied ? text('Assembly code copied.', 'Code assembleur copié.') : text(
    'Copy failed. Select the assembly code and copy it manually.',
    'Échec de la copie. Sélectionnez le code assembleur et copiez-le manuellement.',
  );
  window.clearTimeout(copyResetTimer);
  copyResetTimer = window.setTimeout(() => {
    copyButton.textContent = text('Copy', 'Copier');
    copyStatus.textContent = '';
  }, 2000);
});
copyButton.disabled = false;

function downloadText(text, filename) {
  const file = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

byId('download-fragment')?.addEventListener('click', (event) => {
  downloadText(source.value, event.currentTarget.dataset.filename);
});
runButton.addEventListener('click', toggleRun);
stepButton.addEventListener('click', () => {
  selectedConcept = null;
  if (prepare()) tick(1, true);
});
byId('reset').addEventListener('click', () => {
  reset();
  announcement.textContent = text('Program reset.', 'Programme réinitialisé.');
});
restore.addEventListener('click', () => {
  source.value = starterSource;
  source.scrollTop = 0;
  source.scrollLeft = 0;
  formatAssembly();
  reset();
  source.focus();
  announcement.textContent = text('Lesson code restored.', 'Code de la leçon rétabli.');
});
source.addEventListener('input', () => {
  formatAssembly();
  reset();
});
source.addEventListener('scroll', synchronizeScroll);
source.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    if (!event.repeat) toggleRun();
  }
});
conceptButtons.forEach((button, index) => {
  button.addEventListener('click', () => {
    if (timer !== null) pause();
    selectedConcept = selectedConcept === index ? null : index;
    render();
  });
});

const shortcutModifier = /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘' : 'Ctrl';
byId('run-shortcut').textContent = shortcutModifier + text(' + Enter', ' + Entrée');
formatAssembly();
render();
