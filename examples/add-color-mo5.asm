; Lesson 08: Add colors
; Assemble with lwasm --format=decb --output=COLORS.BIN add-color-mo5.asm
; Mount the K7 and enter LOADM"",,R in MO5 BASIC.
;
; The lesson core sets the colors and draws the pixels. The MO5 wrapper
; preserves the BASIC caller's state.
;
; Clock counts assume a 1 MHz MC6809E and exclude interrupts.

VIDEO_PORT EQU $A7C0

    ORG  $6000
; ---- MO5 SETUP AND CLEANUP (hardware only) ----
start:
    PSHS D,X,U        ; Save the BASIC caller's accumulators and pointers.
    LDA  VIDEO_PORT
    PSHS A            ; Save the entire port so the original state can be restored.
    BSR  lesson_code  ; Preset the colors, then draw the pattern in shape RAM.
    PULS A            ; Retrieve the original port value.
    STA  VIDEO_PORT   ; Restore the previous video bank and port settings.
    PULS D,X,U,PC     ; Restore registers and return to BASIC.

; ---- LESSON CORE (browser drawing logic) ----
; The shape fill writes one byte every 11 clocks in its inner loop.
lesson_code:
; Select color RAM and fill the screen with gray on black.
    LDA  VIDEO_PORT
    ANDA #$FE         ; Clear bit 0 to select color RAM.
    STA  VIDEO_PORT
    LDU  #$0000
    LDA  #$80         ; Foreground 8 (gray), background 0 (black).
color_screen:
    STA  ,U+
    CMPU #$1F40
    BNE  color_screen

; Give blocks 21 through 30 their own foreground and background.
    LDX  #$0F15       ; Top-left address of block (21, 12).
    LDU  #track_colors
color_block:
    LDA  ,U+          ; High nibble = foreground, low nibble = background.
    LDB  #8
color_row:
    STA  ,X
    LEAX 40,X         ; Same block column, next scanline.
    DECB
    BNE  color_row
    LEAX -319,X       ; Back up eight rows and advance one block.
    CMPU #track_colors_end
    BNE  color_block

; Select shape RAM at the same addresses to draw the pattern.
    LDA  VIDEO_PORT
    ORA  #1
    STA  VIDEO_PORT

; Fill visible shape RAM with the repeating diagonal tile.
    LDU  #$0000
bg_tile:
    LDX  #background
    LDA  ,X+
bg_row:
    LDB  #40
bg_column:
    STA  ,U+
    DECB              ; Count down the columns in this background scanline.
    BNE  bg_column    ; Repeat the tile byte across all 40 columns.
    LDA  ,X+
    BNE  bg_row      ; Zero marks the end of the tile
    CMPU #$1F40      ; First byte past visible shape RAM
    BNE  bg_tile      ; Repeat the diagonal tile down the screen.

    RTS               ; Return after drawing the pattern.

; ---- LESSON DATA ----
; One packed color byte for each block, from left to right.
track_colors:
    FCB  $74,$B1,$06,$F4,$A5,$D0,$35,$49,$E1,$0F
track_colors_end:

; Eight rows of shape data followed by a zero to end the tile.
background:
    FCB  %10000000,%01000000,%00100000,%00010000
    FCB  %00001000,%00000100,%00000010,%00000001
    FCB  0

    END  start
