; Lesson 05: Move a sprite by one block
; Assemble with lwasm --format=decb --output=BLOCKS.BIN scroll-one-block-mo5.asm
; Mount the K7 and enter LOADM"",,R in MO5 BASIC.
;
; The lesson core draws the pixels. MO5 setup prepares the video RAM
; and restores the caller's state. Timing pauses are for hardware playback.
; The browser uses its own timer to pace the same drawing operations.
;
; Clock counts assume a 1 MHz MC6809E and exclude interrupts.

VIDEO_PORT EQU $A7C0
SCREEN_END EQU $1F40  ; First byte past the 8,000-byte visible screen.

    ORG  $6000
; ---- MO5 SETUP AND CLEANUP (hardware only) ----
start:
    PSHS D,X,U        ; Save the BASIC caller's accumulators and pointers.
    LDA  VIDEO_PORT
    PSHS A            ; Save the entire port so the original state can be restored.
    ANDA #$FE         ; Clear bit 0 to select color RAM.
    STA  VIDEO_PORT   ; Addresses $0000-$1F3F now select color bytes.
    LDU  #$0000       ; The two video planes share the same address window.
    LDA  #$70         ; White foreground (7), black background (0).
; Each color byte takes 14 clocks here, about 112 ms for 8,000 bytes.
color_loop:
    STA  ,U+          ; Give each group of eight pixels the same colors.
    CMPU #SCREEN_END
    BNE  color_loop   ; Stop after the last visible color byte.
    LDA  VIDEO_PORT
    ORA  #1           ; Set bit 0 to select shape RAM.
    STA  VIDEO_PORT   ; Writes to the same window now change pixel shapes.
    JSR  preset_tile  ; Match the diagonal tile the browser preloads.
    BSR  lesson_code  ; Run the drawing routine with shape RAM selected.
    PULS A            ; Retrieve the original port value.
    STA  VIDEO_PORT   ; Restore the previous video bank and port settings.
    PULS D,X,U,PC     ; Restore registers and return to BASIC.

; ---- LESSON CORE (browser drawing logic) ----
; The restore-and-draw loop takes 34 clocks per scanline.
lesson_code:
; The diagonal background is already drawn in shape RAM.
    LDX  #$0F14       ; Top row of block (20, 12).
    BSR  frame       ; Draw the starting position.
    JSR  pause_hardware ; Let the player see the starting frame.
    LEAX 1,X         ; Move one block (eight pixels) to the right.
    BSR  frame       ; Restore the old block and draw the new one.
    RTS

frame:
    LDU  #sprite      ; Reuse the same eight sprite bytes.
    LDB  #8
row:
    LDA  -16,X       ; Read the pattern from an untouched block.
    STA  -1,X        ; Restore the block just to the left.
    LDA  ,U+
    ORA  ,X          ; Keep the pattern in the destination.
    STA  ,X
    LEAX 40,X        ; Next scanline in this block.
    DECB
    BNE  row
    LEAX -320,X      ; Back up eight scanlines.
frame_done:
    RTS

; ---- HARDWARE TIMING (display pacing only) ----
pause_hardware:
    PSHS X            ; Save the drawing pointer. 7 clocks.
    LDX  #$7530       ; Set the 16-bit wait counter to 30,000. 3 clocks.
pause_loop:
    LEAX -1,X         ; Decrement X and set Z when it reaches zero. 5 clocks.
    BNE  pause_loop   ; Repeat while X is nonzero. 3 clocks.
    PULS X,PC         ; Restore X and return to the lesson. 9 clocks.

; With the 8-clock JSR, the first frame holds for 240,027 clocks,
; or about 240 ms at 1 MHz.

; ---- MO5 STARTING BITMAP (the browser preloads this pattern) ----
preset_tile:
    LDU  #$0000       ; Destination starts at the top-left screen byte.
tile_again:
    LDX  #setup_tile  ; Repeat the same eight bytes down the screen.
    LDA  ,X+
tile_row:
    LDB  #40          ; Repeat one pattern byte across a 320-pixel scanline.
tile_column:
    STA  ,U+          ; Write one background byte and advance U.
    DECB              ; Count down the remaining columns.
    BNE  tile_column  ; This inner loop takes 11 clocks per byte.
    LDA  ,X+          ; Fetch the byte for the next scanline.
    BNE  tile_row     ; A zero entry ends the tile.
    CMPU #SCREEN_END
    BNE  tile_again   ; A 200-line screen contains 25 repetitions.
    RTS

setup_tile:
    FCB  %10000000,%01000000,%00100000,%00010000
    FCB  %00001000,%00000100,%00000010,%00000001
    FCB  0            ; Sentinel for the setup routine.

; ---- LESSON DATA ----
; The same eight-byte arrow is drawn at each position.
sprite:
    FCB  %00010000
    FCB  %00011000
    FCB  %00011100
    FCB  %11111110
    FCB  %11111110
    FCB  %00011100
    FCB  %00011000
    FCB  %00010000

    END  start
