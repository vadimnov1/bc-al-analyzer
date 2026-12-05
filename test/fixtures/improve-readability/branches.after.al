codeunit 50201 Branches
{
    var
        MissingLbl: Label 'Missing';

    procedure ElseAfterExit(A: Integer): Integer
    begin
        if A = 1 then
            exit(1);
        if A = 2 then
            exit(2);
        First();
        exit(3);
    end;

    procedure ElseAfterError(A: Integer; Info: ErrorInfo)
    begin
        if A = 1 then
            Error('Text');
        First();
        if A = 2 then begin
            Second();
            Error(MissingLbl);
        end;
        Second();
        if A = 3 then
            Error(Info)
        else
            Second();
        First();
    end;

    procedure BeginEnd(A: Boolean; B: Boolean)
    begin
        while A do
            First();
        if A then
            First()
        else
            Second();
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
                First();
        end;
        First();
    end;

    procedure Returns(A: Integer): Boolean
    begin
        exit(A = 1);
    end;

    procedure ReturnsOpposite(A: Integer): Boolean
    begin
        exit(A <> 1);
    end;
}
