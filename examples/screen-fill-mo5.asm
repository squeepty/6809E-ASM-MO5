; Lesson 03: Fill the screen with a pattern
; Assemble with lwasm --format=decb --output=FILL.BIN screen-fill-mo5.asm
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
    BSR  lesson_code  ; Run the drawing routine with shape RAM selected.
    PULS A            ; Retrieve the original port value.
    STA  VIDEO_PORT   ; Restore the previous video bank and port settings.
    PULS D,X,U,PC     ; Restore registers and return to BASIC.

; ---- LESSON CORE (browser drawing logic) ----
; The inner loop writes one screen byte every 11 clocks.
lesson_code:
; Start with shape RAM selected.
fill_background:
    LDU  #$0000      ; First byte of shape RAM
bg_tile:
    LDX  #background ; Restart the eight-row tile
    LDA  ,X+         ; Read the first row byte
bg_row:
    LDB  #40         ; 40 bytes per scanline
bg_column:
    STA  ,U+         ; Write the row byte and advance U
    DECB              ; Count one byte written in this scanline.
    BNE  bg_column    ; Write the same byte across all 40 columns.
    LDA  ,X+         ; Read the next row byte
    BNE  bg_row      ; Zero marks the end of the tile
    JSR  pause_hardware ; Hardware timing only.
    CMPU #$1F40      ; First byte past visible shape RAM
    BNE  bg_tile      ; Repeat the tile until U reaches the end of the screen.
    RTS               ; All 200 scanlines now contain the pattern.

; ---- HARDWARE TIMING (display pacing only) ----
pause_hardware:
    PSHS X            ; Save the drawing pointer. 7 clocks.
    LDX  #$2710       ; Set the 16-bit wait counter to 10,000. 3 clocks.
pause_loop:
    LEAX -1,X         ; Decrement X and set Z when it reaches zero. 5 clocks.
    BNE  pause_loop   ; Repeat while X is nonzero. 3 clocks.
    PULS X,PC         ; Restore X and return to the lesson. 9 clocks.

; With the 8-clock JSR, this pause costs 80,027 clocks per eight-row tile,
; or about 80 ms at 1 MHz. The pause changes condition flags.
; Each caller tests fresh flags after returning.

; ---- LESSON DATA ----
; These eight rows repeat. The zero byte is a sentinel.
background:
    FCB  %10000000
    FCB  %01000000
    FCB  %00100000
    FCB  %00010000
    FCB  %00001000
    FCB  %00000100
    FCB  %00000010
    FCB  %00000001
    FCB  0           ; End marker

    END  start
