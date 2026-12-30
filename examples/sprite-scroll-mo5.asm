; Lesson 06: Move a sprite by one pixel
; Assemble with lwasm --format=decb --output=SCROLL1.BIN sprite-scroll-mo5.asm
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
    JSR  clear_shape  ; Begin with a blank shape plane, as in the browser.
    BSR  lesson_code  ; Run the drawing routine with shape RAM selected.
    PULS A            ; Retrieve the original port value.
    STA  VIDEO_PORT   ; Restore the previous video bank and port settings.
    PULS D,X,U,PC     ; Restore registers and return to BASIC.

; ---- LESSON CORE (browser drawing logic) ----
; The copy loop takes 31 clocks per row.
lesson_code:
    LDU  #frames     ; Start at the original sprite
frame:
    LDX  #$0F14      ; Left screen block
    LDB  #8          ; Eight rows per frame
row:
    LDA  ,U+         ; Read the left byte
    STA  ,X          ; Write the left block
    LDA  ,U+         ; Read the right byte
    STA  1,X         ; Write the right block
    LEAX 40,X        ; Move both blocks down one row
    DECB              ; Count one completed pair of screen bytes.
    BNE  row          ; Draw all eight scanlines before showing the frame.
frame_done:
    JSR  pause_hardware ; Hardware timing only.
    CMPU #frames_end ; Finished reading the frame table?
    BNE  frame        ; Advance to the next pre-shifted sprite while data remains.
    RTS               ; The nine frames are complete.

; ---- HARDWARE TIMING (display pacing only) ----
pause_hardware:
    PSHS X            ; Save the drawing pointer. 7 clocks.
    LDX  #$7530       ; Set the 16-bit wait counter to 30,000. 3 clocks.
pause_loop:
    LEAX -1,X         ; Decrement X and set Z when it reaches zero. 5 clocks.
    BNE  pause_loop   ; Repeat while X is nonzero. 3 clocks.
    PULS X,PC         ; Restore X and return to the lesson. 9 clocks.

; With the 8-clock JSR, this pause costs 240,027 clocks per frame,
; or about 240 ms at 1 MHz. The pause changes condition flags.
; Each caller tests fresh flags after returning.

; ---- MO5 STARTING BITMAP (hardware only) ----
clear_shape:
    LDU  #$0000       ; One screen byte represents eight horizontal pixels.
    CLRA              ; An all-zero byte gives eight background pixels.
; The shape clear also takes 14 clocks per byte, about 112 ms total.
clear_loop:
    STA  ,U+
    CMPU #SCREEN_END
    BNE  clear_loop   ; Clear the visible shape plane only.
    RTS

; ---- LESSON DATA ----
; Every frame occupies 16 bytes. Nine frames cover offsets 0 through 8.
; Each row is stored as a left byte and a right byte.
frames:
shift0: ; 0 px right
  FCB %00010000,%00000000
  FCB %00011000,%00000000
  FCB %00011100,%00000000
  FCB %11111110,%00000000
  FCB %11111110,%00000000
  FCB %00011100,%00000000
  FCB %00011000,%00000000
  FCB %00010000,%00000000

shift1: ; 1 px right
  FCB %00001000,%00000000
  FCB %00001100,%00000000
  FCB %00001110,%00000000
  FCB %01111111,%00000000
  FCB %01111111,%00000000
  FCB %00001110,%00000000
  FCB %00001100,%00000000
  FCB %00001000,%00000000

shift2: ; 2 px right
  FCB %00000100,%00000000
  FCB %00000110,%00000000
  FCB %00000111,%00000000
  FCB %00111111,%10000000
  FCB %00111111,%10000000
  FCB %00000111,%00000000
  FCB %00000110,%00000000
  FCB %00000100,%00000000

shift3: ; 3 px right
  FCB %00000010,%00000000
  FCB %00000011,%00000000
  FCB %00000011,%10000000
  FCB %00011111,%11000000
  FCB %00011111,%11000000
  FCB %00000011,%10000000
  FCB %00000011,%00000000
  FCB %00000010,%00000000

shift4: ; 4 px right
  FCB %00000001,%00000000
  FCB %00000001,%10000000
  FCB %00000001,%11000000
  FCB %00001111,%11100000
  FCB %00001111,%11100000
  FCB %00000001,%11000000
  FCB %00000001,%10000000
  FCB %00000001,%00000000

shift5: ; 5 px right
  FCB %00000000,%10000000
  FCB %00000000,%11000000
  FCB %00000000,%11100000
  FCB %00000111,%11110000
  FCB %00000111,%11110000
  FCB %00000000,%11100000
  FCB %00000000,%11000000
  FCB %00000000,%10000000

shift6: ; 6 px right
  FCB %00000000,%01000000
  FCB %00000000,%01100000
  FCB %00000000,%01110000
  FCB %00000011,%11111000
  FCB %00000011,%11111000
  FCB %00000000,%01110000
  FCB %00000000,%01100000
  FCB %00000000,%01000000

shift7: ; 7 px right
  FCB %00000000,%00100000
  FCB %00000000,%00110000
  FCB %00000000,%00111000
  FCB %00000001,%11111100
  FCB %00000001,%11111100
  FCB %00000000,%00111000
  FCB %00000000,%00110000
  FCB %00000000,%00100000

shift8: ; 8 px right
  FCB %00000000,%00010000
  FCB %00000000,%00011000
  FCB %00000000,%00011100
  FCB %00000000,%11111110
  FCB %00000000,%11111110
  FCB %00000000,%00011100
  FCB %00000000,%00011000
  FCB %00000000,%00010000
frames_end:

    END  start
