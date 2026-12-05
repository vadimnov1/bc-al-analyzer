codeunit 50206 Skipped
{
    procedure Preprocessor(A: Boolean)
    begin
#if CLEAN
        if A = true then
            First();
#endif
        First();
    end;

    procedure Unclosed(A: Boolean)
    begin
        if A = true then begin
            First();
    end;

    procedure Fine(A: Boolean)
    begin
        if A = true then
            First();
        First();
    end;
}
