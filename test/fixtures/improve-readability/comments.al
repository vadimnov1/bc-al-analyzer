codeunit 50208 Comments
{
    procedure CaseElse(A: Integer; B: Boolean): Integer
    begin
        case A of
            1:
                First();
            else
                if B then exit(1) else begin
                    Second(); // note
                end; Third();
        end;
        Fourth();
    end;

    procedure CommentAfterEnd(B: Boolean): Integer
    begin
        if B then exit(1) else begin
            Second(); // note
        end; /* next */ Third();
        First();
        if B then begin
            Second();
            Third();
        end; // if B
    end;

    procedure LastComment(B: Boolean)
    begin
        if B then begin
            Second();
            Third(); // last
        end;
    end;

    procedure SharedComment(B: Boolean)
    begin
        First(); Second(); // both
        if B then begin
            First();
        end; // single
        Third();
    end;
}
