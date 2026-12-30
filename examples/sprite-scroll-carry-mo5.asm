; Lesson 06 alternative: Move a sprite with carry
; Assemble with lwasm --format=decb --output=CARRY.BIN sprite-scroll-carry-mo5.asm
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
; A pair of LSRA/RORB takes 4 clocks. Each pass through the shift loop
; takes 14 clocks including DEC and BNE.
lesson_code:
    LDA  #0           ; Start with the unshifted sprite.
    STA  shift_count  ; First frame has no shift
    LDX  #$0F14       ; Left screen block
frame:
    LDU  #sprite      ; Read the same sprite each frame
row:
    LDA  shift_count  ; Read the frame offset in pixels.
    STA  shifts_left  ; Each row gets its own copy of the shift count.
    LDA  ,U+          ; A begins with the original row
    LDB  #0           ; B begins with an empty right byte
    TST  shifts_left  ; Test whether this row needs any shifts.
    BEQ  draw_row     ; Offset zero can be drawn immediately.
shift_row:
    LSRA              ; A's low bit goes into carry
    RORB              ; Carry goes into B's high bit
    DEC  shifts_left  ; Count one bit transfer through carry.
    BNE  shift_row    ; Repeat until the requested offset is reached.
draw_row:
    STA  ,X           ; Left block gets A
    STB  1,X          ; Right block gets B
    LEAX 40,X         ; Move down one scanline
    CMPU #sprite_end  ; Test whether all eight original rows were read.
    BNE  row          ; Repeat using the next original sprite row.
frame_done:
    JSR  pause_hardware ; Hardware timing only.
    LEAX -320,X       ; Return to the top of the block
    LDA  shift_count  ; Read the frame offset in pixels.
    INCA              ; Advance the frame offset by one pixel.
    CMPA #9           ; Offsets 0 through 8 are complete
    BEQ  done         ; Return after the frame at an offset of eight.
    STA  shift_count  ; Keep the new offset for every row in the next frame.
    BRA  frame        ; Restart the same sprite data.
done:
    RTS               ; Return to the hardware wrapper.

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
; One eight-byte sprite and two bytes of writable loop state.
sprite:
    FCB  %00010000
    FCB  %00011000
    FCB  %00011100
    FCB  %11111110
    FCB  %11111110
    FCB  %00011100
    FCB  %00011000
    FCB  %00010000
sprite_end:
shift_count: FCB 0    ; Pixel offset of the frame
shifts_left: FCB 0    ; Shifts remaining for this row

    END  start
