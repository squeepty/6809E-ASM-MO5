'use strict';

const MC6809Lesson = (() => {
  const french = typeof document !== 'undefined' && document.documentElement?.lang === 'fr';
  const origin = 0x2200;
  const defaultWatchAddress = 0x2300;
  const stackAddress = 0x9ffe;
  const returnAddress = 0xffff;
  const defaultInstructionLimit = 512;
  const videoPort = 0xa7c0;
  const videoBankSize = 0x2000;

  const instructions = {
    LDA:  { opcode: 0x86, size: 2, mode: 'immediate' },
    LDB:  { opcode: 0xc6, size: 2, mode: 'immediate' },
    LDX:  { opcode: 0x8e, size: 3, mode: 'immediate-word' },
    LDU:  { opcode: 0xce, size: 3, mode: 'immediate-word' },
    ORA:  { opcode: 0x8a, size: 2, mode: 'immediate' },
    ANDA: { opcode: 0x84, size: 2, mode: 'immediate' },
    EORA: { opcode: 0x88, size: 2, mode: 'immediate' },
    STA:  { opcode: 0xb7, size: 3, mode: 'extended' },
    STB:  { opcode: 0xf7, size: 3, mode: 'extended' },
    LSRA: { opcode: 0x44, size: 1, mode: 'inherent' },
    RORB: { opcode: 0x56, size: 1, mode: 'inherent' },
    INCA: { opcode: 0x4c, size: 1, mode: 'inherent' },
    DEC:  { opcode: 0x7a, size: 3, mode: 'extended' },
    DECB: { opcode: 0x5a, size: 1, mode: 'inherent' },
    TST:  { opcode: 0x7d, size: 3, mode: 'extended' },
    CMPA: { opcode: 0x81, size: 2, mode: 'immediate' },
    CMPX: { opcode: 0x8c, size: 3, mode: 'immediate-word' },
    CMPU: { opcode: 0x1183, size: 4, mode: 'immediate-word' },
    BRA:  { opcode: 0x20, size: 2, mode: 'relative' },
    BNE:  { opcode: 0x26, size: 2, mode: 'relative' },
    BEQ:  { opcode: 0x27, size: 2, mode: 'relative' },
    BSR:  { opcode: 0x8d, size: 2, mode: 'relative' },
    LEAX: { opcode: 0x30, size: 2, mode: 'indexed' },
    LEAU: { opcode: 0x33, size: 2, mode: 'indexed' },
    RTS:  { opcode: 0x39, size: 1, mode: 'inherent' },
  };
  const indexed = {
    LDA: { opcode: 0xa6, size: 2, mode: 'indexed' },
    ORA: { opcode: 0xaa, size: 2, mode: 'indexed' },
    EORA: { opcode: 0xa8, size: 2, mode: 'indexed' },
    STA: { opcode: 0xa7, size: 2, mode: 'indexed' },
    STB: { opcode: 0xe7, size: 2, mode: 'indexed' },
  };
  const extended = {
    LDA: { opcode: 0xb6, size: 3, mode: 'extended' },
  };
  const variants = [...Object.entries(instructions), ...Object.entries(indexed), ...Object.entries(extended)];
  const opcodes = new Map(variants.map(([name, spec]) => [spec.opcode, { name, ...spec }]));
  const mnemonics = [...Object.keys(instructions), 'FCB'];
  const hex = (number, width = 2) => '$' + number.toString(16).toUpperCase().padStart(width, '0');

  class AssemblyError extends Error {
    constructor(line, message) {
      super(line === null ? message : (french ? 'Ligne ' : 'Line ') + (line + 1) + ' · ' + message);
      this.line = line;
    }
  }

  function readNumber(text, max, line) {
    let value = NaN;
    if (/^\$[\da-f]+$/i.test(text)) value = Number.parseInt(text.slice(1), 16);
    else if (/^%[01]+$/.test(text)) value = Number.parseInt(text.slice(1), 2);
    else if (/^\d+$/.test(text)) value = Number(text);

    if (!Number.isInteger(value) || value < 0 || value > max) {
      throw new AssemblyError(line, french ? `Nombre attendu entre 0 et ${max}.` : `Expected a number from 0 to ${max}.`);
    }
    return value;
  }

  function indexedBytes(operand, line) {
    const match = /^(-?\$[\da-f]+|-?%[01]+|-?\d+)?\s*,\s*([xu])(\+)?$/i.exec(operand);
    if (!match || (match[1] && match[3])) {
      throw new AssemblyError(line, french ? 'Utilisez ,X, ,U+ ou un déplacement signé à partir de X ou U.'
        : 'Use ,X, ,U+, or a signed offset from X or U.');
    }
    const [, offset, register, increment] = match;
    const registerBits = register.toUpperCase() === 'X' ? 0 : 0x40;
    if (increment) return [0x80 | registerBits];
    if (!offset) return [0x84 | registerBits];

    const negative = offset.startsWith('-');
    const magnitude = readNumber(negative ? offset.slice(1) : offset, negative ? 32768 : 32767, line);
    const value = negative ? -magnitude : magnitude;
    if (value >= -16 && value <= 15) return [registerBits | (value & 0x1f)];
    if (value >= -128 && value <= 127) return [0x88 | registerBits, value & 0xff];
    return [0x89 | registerBits, (value >> 8) & 0xff, value & 0xff];
  }

  function assemble(source) {
    const labels = new Map();
    const listing = new Map();
    const data = new Map();
    let address = origin;

    source.split('\n').forEach((raw, line) => {
      let code = raw.split(';', 1)[0].trim();
      const label = /^([a-z_][\w]*):/i.exec(code);
      if (label) {
        const name = label[1];
        if (labels.has(name)) throw new AssemblyError(line, french ? `Étiquette ${name} en double.` : `Duplicate label ${name}.`);
        labels.set(name, address);
        code = code.slice(label[0].length).trim();
      }
      if (!code) return;

      const [, token, operand = ''] = /^(\S+)(?:\s+(.+))?$/.exec(code);
      const mnemonic = token.toUpperCase();
      if (mnemonic === 'FCB') {
        const values = operand.split(',').map((value) => readNumber(value.trim(), 0xff, line));
        data.set(address, values);
        address += values.length;
        return;
      }
      let spec = Object.hasOwn(instructions, mnemonic) && instructions[mnemonic];
      if (operand.includes(',') && Object.hasOwn(indexed, mnemonic)) {
        spec = indexed[mnemonic];
      } else if (operand && !operand.startsWith('#') && Object.hasOwn(extended, mnemonic)) {
        spec = extended[mnemonic];
      }
      if (!spec) throw new AssemblyError(line, french ? `Instruction ${token} non prise en charge.` : `Unsupported instruction ${token}.`);
      const postbytes = spec.mode === 'indexed' ? indexedBytes(operand, line) : [];
      listing.set(address, { line, mnemonic, operand, spec, postbytes });
      address += spec.size + Math.max(0, postbytes.length - 1);
    });

    if (listing.size === 0) {
      throw new AssemblyError(null, french ? 'Saisissez une instruction à assembler.' : 'Enter an instruction to assemble.');
    }

    const bytes = new Uint8Array(address - origin);
    for (const [pc, values] of data) bytes.set(values, pc - origin);
    for (const [pc, { line, mnemonic, operand, spec, postbytes }] of listing) {
      const { opcode, size, mode } = spec;
      const index = pc - origin;
      const operandIndex = index + (opcode > 0xff ? 2 : 1);
      if (opcode > 0xff) bytes[index] = opcode >> 8;
      bytes[operandIndex - 1] = opcode & 0xff;
      switch (mode) {
        case 'inherent':
          if (operand) throw new AssemblyError(line, french ? `${mnemonic} ne prend aucun opérande.` : `${mnemonic} takes no operand.`);
          break;
        case 'immediate':
          if (!operand.startsWith('#')) {
            throw new AssemblyError(line, french ? 'Placez # devant la valeur immédiate.' : 'Use # before the immediate value.');
          }
          bytes[operandIndex] = readNumber(operand.slice(1).trim(), 0xff, line);
          break;
        case 'immediate-word': {
          if (!operand.startsWith('#')) {
            throw new AssemblyError(line, french ? 'Placez # devant la valeur immédiate ou l’étiquette.'
              : 'Use # before the immediate value or label.');
          }
          const argument = operand.slice(1).trim();
          const value = labels.get(argument) ?? readNumber(argument, 0xffff, line);
          bytes[operandIndex] = value >> 8;
          bytes[operandIndex + 1] = value & 0xff;
          break;
        }
        case 'indexed':
          bytes.set(postbytes, operandIndex);
          break;
        case 'extended': {
          const argument = operand.replace(/^>/, '').trim();
          const target = labels.get(argument) ?? readNumber(argument, 0xffff, line);
          bytes[operandIndex] = target >> 8;
          bytes[operandIndex + 1] = target & 0xff;
          break;
        }
        case 'relative': {
          const target = labels.get(operand);
          if (!listing.has(target)) {
            throw new AssemblyError(line, french ? 'La cible doit être une étiquette placée sur une instruction.'
              : 'Branch to a label on an instruction.');
          }
          const offset = target - (pc + size);
          if (offset < -128 || offset > 127) {
            throw new AssemblyError(line, french ? 'La cible est hors de portée d’un branchement court.'
              : 'Branch target is out of short branch range.');
          }
          bytes[operandIndex] = offset & 0xff;
          break;
        }
      }
    }
    return { bytes, listing, labels };
  }

  function start({ bytes, listing }, {
    instructionLimit = defaultInstructionLimit, watchAddress = defaultWatchAddress, bankedVideo = false,
  } = {}) {
    const ram = new Uint8Array(65536);
    const colorRam = bankedVideo ? new Uint8Array(videoBankSize) : null;
    if (bankedVideo) ram[videoPort] = 1;
    ram.set(bytes, origin);
    ram[stackAddress] = returnAddress >> 8;
    ram[stackAddress + 1] = returnAddress & 0xff;
    return {
      ram, colorRam, listing, pc: origin, a: 0, b: 0, x: 0, u: 0, z: 0, c: 0, stack: stackAddress,
      count: 0, instructionLimit, watchAddress, writes: [], last: null, finished: false,
    };
  }

  function decodeIndexed(cpu, postbyte, extension, nextByte) {
    if (postbyte & 0x20) throw new Error(french ? 'L’adressage indexé utilise uniquement X ou U.'
      : 'Only X and U indexed addressing is supported.');
    const register = postbyte & 0x40 ? 'u' : 'x';
    const base = cpu[register];
    if (postbyte < 0x80) {
      const offset = (postbyte & 0x0f) - (postbyte & 0x10);
      return { address: (base + offset) & 0xffff, extraBytes: 0 };
    }
    switch (postbyte & 0x1f) {
      case 0:
        cpu[register] = (base + 1) & 0xffff;
        return { address: base, extraBytes: 0 };
      case 4:
        return { address: base, extraBytes: 0 };
      case 8: {
        const offset = (extension & 0x7f) - (extension & 0x80);
        return { address: (base + offset) & 0xffff, extraBytes: 1 };
      }
      case 9: {
        const word = (extension << 8) | nextByte;
        const offset = (word & 0x7fff) - (word & 0x8000);
        return { address: (base + offset) & 0xffff, extraBytes: 2 };
      }
      default:
        throw new Error(french ? `Octet d’indexation ${hex(postbyte)} non pris en charge.` : `Unsupported indexed postbyte ${hex(postbyte)}.`);
    }
  }

  function step(cpu) {
    if (cpu.finished) return;
    if (cpu.count >= cpu.instructionLimit) {
      throw new Error(french ? `Arrêt à la limite de ${cpu.instructionLimit} instructions.`
        : `Stopped at the ${cpu.instructionLimit}-instruction limit.`);
    }

    const { ram, pc } = cpu;
    const firstByte = ram[pc];
    const prefixed = firstByte === 0x10 || firstByte === 0x11;
    const opcode = prefixed ? (firstByte << 8) | ram[(pc + 1) & 0xffff] : firstByte;
    const spec = opcodes.get(opcode);
    if (!spec) throw new Error(french ? `Aucune instruction prise en charge à l’adresse ${hex(pc, 4)}.`
      : `No supported instruction at ${hex(pc, 4)}.`);

    const operandAddress = pc + (prefixed ? 2 : 1);
    const operand = ram[operandAddress & 0xffff];
    const low = ram[(operandAddress + 1) & 0xffff];
    const effective = spec.mode === 'indexed'
      ? decodeIndexed(cpu, operand, low, ram[(operandAddress + 2) & 0xffff])
      : null;
    const address = spec.mode === 'extended' ? (operand << 8) | low : effective?.address;
    const colorAccess = cpu.colorRam && address < videoBankSize && (ram[videoPort] & 1) === 0;
    const memory = colorAccess ? cpu.colorRam : ram;
    let next = (pc + spec.size + (effective?.extraBytes ?? 0)) & 0xffff;
    let message;
    let writeAddress;
    let writeValue;
    let bitwiseOr;
    switch (spec.name) {
      case 'LDA':
        cpu.a = address === undefined ? operand : memory[address];
        cpu.z = Number(cpu.a === 0);
        message = french
          ? `LDA a chargé ${address === undefined ? cpu.a : hex(cpu.a) + ' depuis ' + hex(address, 4)} dans A.`
          : `LDA loaded ${address === undefined ? cpu.a : hex(cpu.a) + ' from ' + hex(address, 4)} into A.`;
        break;
      case 'LDB':
        cpu.b = operand;
        cpu.z = Number(cpu.b === 0);
        message = french ? `LDB a chargé ${cpu.b} dans B.` : `LDB loaded ${cpu.b} into B.`;
        break;
      case 'LDX':
      case 'LDU': {
        const register = spec.name[2];
        const value = (operand << 8) | low;
        cpu[register.toLowerCase()] = value;
        cpu.z = Number(value === 0);
        message = french ? `${spec.name} a chargé ${hex(value, 4)} dans ${register}.`
          : `${spec.name} loaded ${hex(value, 4)} into ${register}.`;
        break;
      }
      case 'ANDA':
        cpu.a &= operand;
        cpu.z = Number(cpu.a === 0);
        message = french ? `ANDA a appliqué le masque ${hex(operand)} à A et obtenu ${hex(cpu.a)}.`
          : `ANDA masked A with ${hex(operand)}, giving ${hex(cpu.a)}.`;
        break;
      case 'ORA':
      case 'EORA': {
        const accumulator = cpu.a;
        const value = effective ? memory[address] : operand;
        const isOr = spec.name === 'ORA';
        cpu.a = isOr ? accumulator | value : accumulator ^ value;
        cpu.z = Number(cpu.a === 0);
        if (isOr) bitwiseOr = { accumulator, operand: value, result: cpu.a };
        message = french ? `${spec.name} a combiné ${hex(accumulator)} et ${hex(value)} pour obtenir ${hex(cpu.a)}.`
          : `${spec.name} combined ${hex(accumulator)} and ${hex(value)} into ${hex(cpu.a)}.`;
        break;
      }
      case 'STA':
      case 'STB': {
        writeAddress = address;
        writeValue = spec.name === 'STA' ? cpu.a : cpu.b;
        cpu.z = Number(writeValue === 0);
        message = french ? `${spec.name} a écrit ${writeValue} à l’adresse ${hex(writeAddress, 4)}.`
          : `${spec.name} wrote ${writeValue} to ${hex(writeAddress, 4)}.`;
        break;
      }
      case 'LSRA':
        cpu.c = cpu.a & 1;
        cpu.a >>= 1;
        cpu.z = Number(cpu.a === 0);
        message = french ? `LSRA a décalé A et obtenu ${hex(cpu.a)}. C = ${cpu.c}.`
          : `LSRA shifted A to ${hex(cpu.a)}. C = ${cpu.c}.`;
        break;
      case 'RORB': {
        const carry = cpu.c;
        cpu.c = cpu.b & 1;
        cpu.b = (carry << 7) | (cpu.b >> 1);
        cpu.z = Number(cpu.b === 0);
        message = french ? `RORB a fait entrer ${carry} dans B, ce qui donne ${hex(cpu.b)}. C = ${cpu.c}.`
          : `RORB rotated ${carry} into B, giving ${hex(cpu.b)}. C = ${cpu.c}.`;
        break;
      }
      case 'INCA':
        cpu.a = (cpu.a + 1) & 0xff;
        cpu.z = Number(cpu.a === 0);
        message = french ? `INCA a incrémenté A à ${cpu.a}.` : `INCA advanced A to ${cpu.a}.`;
        break;
      case 'DEC':
        writeAddress = address;
        writeValue = (memory[address] - 1) & 0xff;
        cpu.z = Number(writeValue === 0);
        message = french ? `DEC a décrémenté l’octet à l’adresse ${hex(address, 4)}, qui vaut maintenant ${writeValue}.`
          : `DEC lowered the byte at ${hex(address, 4)} to ${writeValue}.`;
        break;
      case 'DECB':
        cpu.b = (cpu.b - 1) & 0xff;
        cpu.z = Number(cpu.b === 0);
        message = french ? `DECB a décrémenté B à ${cpu.b}.` : `DECB lowered B to ${cpu.b}.`;
        break;
      case 'TST':
        cpu.z = Number(memory[address] === 0);
        message = french ? `TST a testé l’octet à l’adresse ${hex(address, 4)}. Z = ${cpu.z}.`
          : `TST tested the byte at ${hex(address, 4)}. Z = ${cpu.z}.`;
        break;
      case 'LEAX':
        cpu.x = effective.address;
        cpu.z = Number(cpu.x === 0);
        message = french ? `LEAX a placé ${hex(cpu.x, 4)} dans X.` : `LEAX moved X to ${hex(cpu.x, 4)}.`;
        break;
      case 'LEAU':
        cpu.u = effective.address;
        message = french ? `LEAU a placé ${hex(cpu.u, 4)} dans U.` : `LEAU moved U to ${hex(cpu.u, 4)}.`;
        break;
      case 'CMPA':
        cpu.z = Number(cpu.a === operand);
        cpu.c = Number(cpu.a < operand);
        message = french ? `CMPA a comparé ${cpu.a} à ${operand}. Z = ${cpu.z}.`
          : `CMPA compared ${cpu.a} with ${operand}. Z = ${cpu.z}.`;
        break;
      case 'CMPX':
      case 'CMPU': {
        const register = spec.name[3];
        const current = cpu[register.toLowerCase()];
        const value = (operand << 8) | low;
        cpu.z = Number(current === value);
        cpu.c = Number(current < value);
        message = french ? `${spec.name} a comparé ${register} (${hex(current, 4)}) à ${hex(value, 4)}. Z = ${cpu.z}.`
          : `${spec.name} compared ${register} (${hex(current, 4)}) with ${hex(value, 4)}. Z = ${cpu.z}.`;
        break;
      }
      case 'BSR':
      case 'BRA':
      case 'BEQ':
      case 'BNE': {
        const conditional = spec.name === 'BEQ' || spec.name === 'BNE';
        const condition = conditional ? 'Z = ' + cpu.z + '. ' : '';
        const taken = !conditional || cpu.z === Number(spec.name === 'BEQ');
        if (taken) {
          if (spec.name === 'BSR') {
            cpu.stack = (cpu.stack - 2) & 0xffff;
            ram[cpu.stack] = next >> 8;
            ram[(cpu.stack + 1) & 0xffff] = next & 0xff;
          }
          next = (next + (operand < 128 ? operand : operand - 256)) & 0xffff;
          message = condition + (french ? `${spec.name} a branché à l’adresse ${hex(next, 4)}.`
            : `${spec.name} branched to ${hex(next, 4)}.`);
        } else {
          message = condition + (french ? `${spec.name} a poursuivi à l’instruction suivante.`
            : `${spec.name} continued to the next instruction.`);
        }
        break;
      }
      case 'RTS':
        next = (ram[cpu.stack] << 8) | ram[(cpu.stack + 1) & 0xffff];
        cpu.stack = (cpu.stack + 2) & 0xffff;
        cpu.finished = next === returnAddress;
        if (cpu.finished) {
          message = french ? 'RTS est revenu au moniteur de la leçon.' : 'RTS returned to the lesson monitor.';
        } else {
          message = french ? `RTS est revenu à l’adresse ${hex(next, 4)}.` : `RTS returned to ${hex(next, 4)}.`;
        }
        break;
    }
    if (writeAddress !== undefined) {
      memory[writeAddress] = writeValue;
      if (writeAddress === cpu.watchAddress) cpu.writes.push(writeValue);
      if (cpu.colorRam && writeAddress === videoPort) {
        message += (writeValue & 1)
          ? (french ? ' Mémoire de forme sélectionnée.' : ' Shape RAM selected.')
          : (french ? ' Mémoire de couleur sélectionnée.' : ' Color RAM selected.');
      }
    }
    cpu.last = {
      line: cpu.listing.get(pc)?.line, mnemonic: spec.name, message, writeAddress,
      colorWrite: Boolean(colorAccess && writeAddress !== undefined), bitwiseOr,
    };
    cpu.pc = next;
    cpu.count++;
  }

  return { assemble, start, step, hex, mnemonics, origin };
})();
