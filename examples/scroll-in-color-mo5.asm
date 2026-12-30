; Lesson 09: Move a sprite through colors
; Assemble with lwasm --format=decb --output=COLOR.BIN scroll-in-color-mo5.asm
; Mount the K7 and enter LOADM"",,R in MO5 BASIC.
;
; The lesson core sets the colors and draws the pixels. The MO5 wrapper
; preserves the BASIC caller's state. Timing pauses are for hardware playback.
; The browser uses its own timer to pace the same drawing operations.
;
; Clock counts assume a 1 MHz MC6809E and exclude interrupts.

VIDEO_PORT EQU $A7C0

    ORG  $6000
; ---- MO5 SETUP AND CLEANUP (hardware only) ----
start:
    PSHS D,X,U        ; Save the BASIC caller's accumulators and pointers.
    LDA  VIDEO_PORT
    PSHS A            ; Save the entire port so the original state can be restored.
    BSR  lesson_code  ; Preset the colors, then draw and move the arrow in shape RAM.
    PULS A            ; Retrieve the original port value.
    STA  VIDEO_PORT   ; Restore the previous video bank and port settings.
    PULS D,X,U,PC     ; Restore registers and return to BASIC.

; ---- LESSON CORE (browser drawing logic) ----
; The overlay loop takes 51 clocks per row. The background fill writes
; one byte every 11 clocks in its inner loop.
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
    LDX  #$0F15       ; Block (21, 12), just right of the starting block.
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

; Select shape RAM at the same addresses to fill the screen and move the arrow.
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

; Move from screen block (20, 12) to (30, 12).
    LDX  #$0F14
block:
    LDU  #shifts     ; Reuse the eight shifts in each block
frame:
    LDB  #8
row:
    LDA  -16,X       ; Read the pattern from an untouched block
    STA  -1,X        ; Restore the block just to the left
    LDA  ,U+
    ORA  -16,X       ; Combine the new left byte with the pattern
    STA  ,X
    LDA  ,U+
    ORA  -16,X       ; Combine the new right byte with the pattern
    STA  1,X
    LEAX 40,X        ; Next scanline
    DECB              ; Count down the rows in this sprite frame.
    BNE  row          ; Draw all eight rows of the sprite.
    LEAX -320,X      ; Back to the top of the current block
frame_done:
    JSR  pause_hardware ; Hardware timing only.
    CMPX #$0F1E      ; The final block needs only its first frame
    BNE  next_shift   ; When the final block is reached, leave its first frame displayed.
    RTS               ; Return to the MO5 wrapper.
next_shift:
    CMPU #shifts_end  ; Test whether all eight offsets in this block were drawn.
    BNE  frame        ; Reuse X and draw the next pre-shifted version.
    LEAX 1,X         ; Eight pixel shifts completed. Move one block.
    BRA  block        ; Restart the shift table at the new screen block.

; ---- HARDWARE TIMING (display pacing only) ----
pause_hardware:
    PSHS X            ; Save the drawing pointer. 7 clocks.
    LDX  #$2000       ; Set the 16-bit wait counter to 8,192. 3 clocks.
pause_loop:
    LEAX -1,X         ; Decrement X and set Z when it reaches zero. 5 clocks.
    BNE  pause_loop   ; Repeat while X is nonzero. 3 clocks.
    PULS X,PC         ; Restore X and return to the lesson. 9 clocks.

; With the 8-clock JSR, this pause costs 65,563 clocks per frame,
; or about 66 ms at 1 MHz. The pause changes condition flags.
; Each caller tests fresh flags after returning.

; ---- LESSON DATA ----
; One packed color byte for each block, from left to right.
track_colors:
    FCB  $74,$B1,$06,$F4,$A5,$D0,$35,$49,$E1,$0F
track_colors_end:

; A nine-byte background table and eight 16-byte sprite offsets.
background:
    FCB  %10000000,%01000000,%00100000,%00010000
    FCB  %00001000,%00000100,%00000010,%00000001
    FCB  0

; Each pair holds the left and right bytes of one sprite row.
shifts:
shift0: ; 0 px right
    FCB  $10,$00,$18,$00,$1C,$00,$FE,$00
    FCB  $FE,$00,$1C,$00,$18,$00,$10,$00
shift1: ; 1 px right
    FCB  $08,$00,$0C,$00,$0E,$00,$7F,$00
    FCB  $7F,$00,$0E,$00,$0C,$00,$08,$00
shift2: ; 2 px right
    FCB  $04,$00,$06,$00,$07,$00,$3F,$80
    FCB  $3F,$80,$07,$00,$06,$00,$04,$00
shift3: ; 3 px right
    FCB  $02,$00,$03,$00,$03,$80,$1F,$C0
    FCB  $1F,$C0,$03,$80,$03,$00,$02,$00
shift4: ; 4 px right
    FCB  $01,$00,$01,$80,$01,$C0,$0F,$E0
    FCB  $0F,$E0,$01,$C0,$01,$80,$01,$00
shift5: ; 5 px right
    FCB  $00,$80,$00,$C0,$00,$E0,$07,$F0
    FCB  $07,$F0,$00,$E0,$00,$C0,$00,$80
shift6: ; 6 px right
    FCB  $00,$40,$00,$60,$00,$70,$03,$F8
    FCB  $03,$F8,$00,$70,$00,$60,$00,$40
shift7: ; 7 px right
    FCB  $00,$20,$00,$30,$00,$38,$01,$FC
    FCB  $01,$FC,$00,$38,$00,$30,$00,$20
shifts_end:

    END  start
