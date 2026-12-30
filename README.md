# 6809E ASM Intro for MO5

An interactive introduction to the Thomson MO5’s MC6809E processor.

Live here https://squeepty.github.io/6809E-ASM-MO5/ 🔥

1. [Count to 10](index.html) writes ten numbers to shape RAM at `$0F14`. The monitor traces each number and shows its eight-pixel pattern.
2. [Draw an 8×8 sprite](sprite.html) copies eight binary bytes to shape RAM with a nine-instruction routine. The screen preview and zoom update as each row is written.
3. [Fill the screen with a pattern](screen-fill.html) repeats an eight-row tile across all 8,000 bytes of visible shape RAM. The monitor shows the diagonal pattern as it fills in.
4. [Overlay a sprite with OR](sprite-or.html) uses `ORA ,X` before each write to keep the diagonal lines in a preloaded background. The monitor shows the last sprite byte, screen byte, and OR result in binary. Try `EORA ,X` to see how XOR renders the overlap.
5. [Move a sprite by one block](scroll-one-block.html) moves the arrow eight pixels to the right once. The zoom shows the restored block beside the redrawn arrow.
6. [Move a sprite by one pixel](sprite-scroll.html) draws nine pre-shifted versions of the original arrow across two adjacent screen blocks. Each version uses 16 bytes in memory. Run plays the completed frames and Step advances one instruction.
   - [Move a sprite with carry](sprite-scroll-carry.html) makes the same nine frames from one eight-byte sprite. `LSRA` shifts each row right and `RORB` carries the outgoing bit into the second screen block.
7. [Move a sprite through 10 blocks](scroll-ten-blocks.html) fills shape RAM and moves the arrow 80 pixels to the right. The program restores the pattern behind the arrow and uses OR to draw each frame.
8. [Add colors](add-color.html) draws the diagonal pattern with ten foreground/background pairs from color RAM.
9. [Move a sprite through colors](scroll-in-color.html) draws the same color pattern and moves the arrow across it.
10. [Move a multi colors sprite](moving-colors.html) moves a blue, white, and red arrow across preset colors on a black screen, then updates the color bytes on every step down.

Open `index.html` in a browser. The app has no build step or runtime dependencies. To serve it locally, run `python3 -m http.server 8080 --bind 127.0.0.1` from this directory and open [localhost:8080](http://localhost:8080).

Every lesson header offers the current editor fragment, the complete MO5 source for the starter code, and its assembled K7 cassette. Mount the cassette in an MO5 or MO5 emulator, then enter `LOADM"",,R` in MO5 BASIC.

The complete sources identify the lesson core, MO5 video setup and cleanup, and the hardware pacing loops. Timing comments give CPU clock counts and the approximate delay at 1 MHz. Browser playback uses its own timer. [Motorola MC6809E instruction timings](https://www.maddes.net/m6809pm/appendix_d.htm)

The browser assembles real MC6809E machine bytes and runs them in a teaching model with a 64 KiB address space. Programs load at `$2200` and start with a return address on the stack. The model implements the zero and carry flags. The default limit is 512 instructions, with 30,000 for the screen fill, 1,024 for movement by whole blocks, 768 for the pre-shifted sprite, 3,000 for the carry alternative, 40,000 for the ten-block move, 55,000 for the static color fill, 60,000 for movement across preset colors, and 65,000 for the multicolor sprite. Operands accept decimal, `$` hexadecimal, and `%` binary notation. `FCB` emits one or more comma-separated bytes. `LDX`, `LDU`, `CMPX`, and `CMPU` accept immediate label addresses. `LDA`, `STA`, `STB`, `ORA`, `EORA`, `LEAX`, and `LEAU` support X and U indexing with signed offsets and single-byte post-increment. `BSR` calls a routine that returns with `RTS`.

The video preview displays the 8,000 visible bytes of MO5 shape RAM starting at `$0000`, with 40 bytes per scanline. The arrow starts at `$0F14`, corresponding to pixel (160, 96) and zero-based 8×8 block (20, 12). The color lessons also model the color plane and bit 0 of `$A7C0`, which selects the active video bank. Earlier previews use fixed foreground and background colors.

## References and assets

- [MC6809E reference](reference.html) with diagrams for MO5 video memory, the registers and addressing modes, and examples for the instructions and directives.
- [Motorola MC6809/MC6809E programming manual](https://www.maddes.net/m6809pm/appendix_a.htm)
- [Thomson MO5 technical manual, memory map](https://www.retronik.fr/DOCUMENTS/Info/Thomson_MOTO/Le%20Manuel%20Technique%20du%20MO5%20%28Oury%20-%20Cedic%20Nathan%201985%29.pdf#page=60)
- [Clefs pour MO5, screen memory organization](https://www.retronik.fr/DOCUMENTS/Info/Thomson_MOTO/Clefs%20Pour%20MO5%20%28Blanchard%20-%20Memento%20PSI%201985%29.pdf#page=112)
- [Thomson MO5 at the HomeComputerMuseum](https://www.homecomputermuseum.nl/en/collectie/thomson/thomson-mo5/)
- [Thomson MO5 photo by Rama, cropped on Wikimedia Commons and adapted here with a transparent background](https://commons.wikimedia.org/wiki/File:Thomson_MO5-CnAM_437370-IMG_5380-white_(cropped).jpg), [CC BY-SA 3.0 FR](https://creativecommons.org/licenses/by-sa/3.0/fr/)
- Space Grotesk and IBM Plex Mono are bundled with their SIL Open Font License files in `assets/`.
