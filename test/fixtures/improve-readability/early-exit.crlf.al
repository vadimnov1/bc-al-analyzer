codeunit 50207 "Early Exit"
{
    procedure Loop()
    var
        Rec: Record Customer;
    begin
        IF Rec.FindSet() then
            repeat
                Rec.Modify();
            until Rec.Next() = 0;
    end;

    procedure LoopInBlock(Amount: Decimal)
    var
        Rec: Record Customer;
    begin
        Rec.SetRange(Blocked);
        if Rec.FindSet() and (Amount <> 0) then begin
            // Every customer
            repeat
                Rec.Modify();
            until Rec.Next() = 0;
        end;
    end;

    procedure SeveralStatements(Amount: Decimal)
    begin
        if Amount > 10 then begin
            First();
            if Amount > 20 then begin
                Second(); // comment
                Third(@'a
            b');
            end;
        end;
    end;

    procedure Unnamed(Amount: Decimal): Integer
    begin
        if not (Amount in [1 .. 5]) then begin
            First();
            exit(5);
        end;
    end;

    procedure KeptNotLast()
    var
        Rec: Record Customer;
    begin
        if Rec.FindSet() then
            repeat
                Rec.Modify();
            until Rec.Next() = 0;
        First();
    end;

    procedure KeptNamedReturn() Result: Integer
    var
        Rec: Record Customer;
    begin
        Result := 1;
        if Rec.FindSet() then
            repeat
                Result += 1;
            until Rec.Next() = 0;
    end;

    procedure KeptElse(Amount: Decimal)
    begin
        if Amount > 10 then begin
            First();
            Second();
        end else
            Third('');
    end;

    procedure KeptShort(Amount: Decimal)
    begin
        if Amount > 10 then
            First();
    end;
}
