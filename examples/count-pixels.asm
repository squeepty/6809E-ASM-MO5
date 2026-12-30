; Lesson 01: Count to 10
; Assemble with lwasm --format=decb --output=COUNT.BIN count-pixels.asm
; Mount the K7 and enter LOADM"",,R in MO5 BASIC.
;
; The lesson core draws the pixels. MO5 setup prepares the video RAM
; and restores the caller's state. Timing pauses are for hardware playback.
; The browser uses its own timer to pace the same drawing operations.
;
; Clock counts assume a 1 MHz MC6809E and exclude interrupts.

VIDEO_PORT  EQU $A7C0
SCREEN_BYTE EQU $0F14

    ORG  $6000
; ---- MO5 SETUP (hardware only) ----
; This section takes 44 clocks.
start:
    PSHS X            ; The wait loop borrows X. Save the caller's value.
    LDA  VIDEO_PORT
    PSHS A            ; Save the video port for the return to BASIC.
    ANDA #$FE         ; Clear bit 0 and retain the other port bits.
    STA  VIDEO_PORT   ; The screen window now addresses color RAM.
    LDA  #$70         ; White foreground (7), black background (0).
    STA  SCREEN_BYTE  ; Give just this eight-pixel group its colors.
    LDA  VIDEO_PORT
    ORA  #1           ; Set bit 0 to select shape RAM at the same addresses.
    STA  VIDEO_PORT

; ---- LESSON CORE (count and draw) ----
    LDA  #1           ; A is both the counter and the eight-pixel row.
count:
    STA  SCREEN_BYTE  ; Bit 7 is the leftmost pixel, bit 0 the rightmost.

; ---- HARDWARE TIMING (inside the loop) ----
    LDX  #$C000       ; 49,152 iterations, about 393 ms at 1 MHz.
wait:
    LEAX -1,X         ; 5 clocks. Update Z when X reaches zero.
    BNE  wait         ; 3 clocks. A retains the count throughout this wait.
                      ; Total pause: 393,219 clocks including LDX.

; ---- LESSON CORE (advance) ----
    INCA             ; The next pass draws the next number.
    CMPA #11         ; Stop before writing 11.
    BNE  count       ; Draw, advance and test cost 12 clocks per value.

; ---- MO5 CLEANUP (hardware only) ----
; This section takes 20 clocks including the return to BASIC.
    PULS A
    STA  VIDEO_PORT  ; Restore the original bank and other port settings.
    PULS X,PC        ; Restore X and return to the BASIC caller.

    END  start
