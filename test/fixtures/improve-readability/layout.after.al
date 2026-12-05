codeunit 50203 Layout
{
    procedure OneLine(A: Boolean)
    begin
        First();
        Second();
    end;

    procedure Redundant(A: Boolean)
    begin
        First();
        if A then;
        while A do;
        Second();
        ; // kept with its comment
        exit;
    end;

    procedure Trailing(A: Boolean)
    begin
        First(); // one
        Second(); /* two */ Third();
        if A then begin
            First();
            Second()
        end;
        repeat
            First();
        until A;
        First();
    end;

    procedure OnlyExit()
    begin
        exit;
    end;

    trigger OnQueryClosePage(): Boolean
    begin
        First();
        exit;
    end;
}
