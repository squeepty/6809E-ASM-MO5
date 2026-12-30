; Lesson 10: Move a multi colors sprite
; Assemble with lwasm --format=decb --output=MOVECLR.BIN moving-colors-mo5.asm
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
    BSR  lesson_code  ; Move the arrow right, then down.
    PULS A            ; Retrieve the original port value.
    STA  VIDEO_PORT   ; Restore the previous video bank and port settings.
    PULS D,X,U,PC     ; Restore registers and return to BASIC.

; ---- LESSON CORE (browser drawing logic) ----
lesson_code:
; Start with an empty shape plane.
    LDA  VIDEO_PORT
    ORA  #1           ; Select shape RAM.
    STA  VIDEO_PORT
    LDU  #$0000
    LDA  #0
clear_shapes:
    STA  ,U+
    CMPU #$1F40
    BNE  clear_shapes

; Use white on black as the default color pair.
    LDA  VIDEO_PORT
    ANDA #$FE         ; Select color RAM.
    STA  VIDEO_PORT
    LDU  #$0000
    LDA  #$70
color_screen:
    STA  ,U+
    CMPU #$1F40
    BNE  color_screen

; Preset the same eight colors across all eleven columns of the route.
    LDX  #arrow_colors
    LDU  #$0F14       ; Pixel (160, 96).
preset_row:
    LDA  ,X+
    LDB  #11          ; Columns 20 through 30, including both endpoints.
preset_column:
    STA  ,U+
    DECB
    BNE  preset_column
    LEAU 29,U         ; Skip the rest of the 40-byte scanline.
    CMPX #arrow_colors_end
    BNE  preset_row

; Move the arrow 80 pixels right. Only the shape bytes change here.
    LDA  VIDEO_PORT
    ORA  #1
    STA  VIDEO_PORT
    LDX  #$0F14
right_block:
    LDU  #shifts
right_frame:
    LDB  #8
right_row:
    LDA  #0
    STA  -1,X         ; Clear the trailing block.
    LDA  ,U+
    STA  ,X
    LDA  ,U+
    STA  1,X
    LEAX 40,X
    DECB
    BNE  right_row
    LEAX -320,X
    BSR  frame_done
    CMPX #$0F1E       ; Turn at pixel (240, 96).
    BEQ  move_down
    CMPU #shifts_end
    BNE  right_frame
    LEAX 1,X
    BRA  right_block

; Move the arrow 32 scanlines down. Move the color bytes as well as the shape.
move_down:
    LDA  #0
    STA  ,X           ; Erase the old top row in shape RAM.
    LEAX 40,X         ; X now points to the new top row.
    BSR  move_row_colors

    LDU  #shifts      ; Use shift0, the block-aligned arrow.
    LDB  #8
down_row:
    LDA  ,U+
    STA  ,X
    LEAU 1,U          ; Skip the empty right-hand byte of shift0.
    LEAX 40,X
    DECB
    BNE  down_row
    LEAX -320,X
    BSR  frame_done
    CMPX #$141E       ; Stop at pixel (240, 128).
    BNE  move_down
    RTS

frame_done:
    JSR  pause_hardware ; Hardware timing only.
    RTS

move_row_colors:
    LDA  VIDEO_PORT
    ANDA #$FE
    STA  VIDEO_PORT
    LDA  #$70
    STA  -40,X        ; Restore the old top row's default color.
    LDU  #arrow_colors
    LDB  #8
down_color_row:
    LDA  ,U+
    STA  ,X
    LEAX 40,X
    DECB
    BNE  down_color_row
    LEAX -320,X       ; Back to the new top for the shape write.
    LDA  VIDEO_PORT
    ORA  #1
    STA  VIDEO_PORT
    RTS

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
; Eight foreground colors on black, one byte per arrow row.
arrow_colors:
    FCB  $40,$40,$40,$70,$70,$10,$10,$10
arrow_colors_end:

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
