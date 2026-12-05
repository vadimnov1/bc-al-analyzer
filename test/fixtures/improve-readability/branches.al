codeunit 50201 Branches
{
    var
        MissingLbl: Label 'Missing';

    procedure ElseAfterExit(A: Integer): Integer
    begin
        if A = 1 then
            exit(1)
        else
            if A = 2 then begin
                exit(2);
            end else begin
                First();
                exit(3);
            end;
    end;

    procedure ElseAfterError(A: Integer; Info: ErrorInfo)
    begin
        if A = 1 then
            Error('Text')
        else
            First();
        if A = 2 then begin
            Second();
            Error(MissingLbl);
        end else
            Second();
        if A = 3 then
            Error(Info)
        else
            Second();
        First();
    end;

    procedure BeginEnd(A: Boolean; B: Boolean)
    begin
        while A do begin
            First();
        end;
        if A then begin
            First();
        end else begin
            Second();
        end;
        if A then begin
            if B then
                First();
        end else
            Second();
        if B then begin
            // kept because of the comment
            First();
        end;
        case A of
            true:
                begin
                    First();
                end;
        end;
        First();
    end;

    procedure Returns(A: Integer): Boolean
    begin
        if A = 1 then
            exit(true)
        else
            exit(false);
    end;

    procedure ReturnsOpposite(A: Integer): Boolean
    begin
        if A = 1 then begin
            exit(false);
        end else begin
            exit(true);
        end;
    end;
}
