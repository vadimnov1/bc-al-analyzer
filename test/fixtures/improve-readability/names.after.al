codeunit 50209 "Own Continue"
{
    procedure Loop(Rec: Record Customer)
    begin
        repeat
            if Rec.Mark() then begin
                First();
                Second();
            end;
        until Rec.Next() = 0;
        First();
    end;

    local procedure Continue()
    begin
    end;
}

page 50210 "Error From Table"
{
    SourceTable = Customer;

    local procedure Loop(A: Boolean)
    begin
        repeat
            if A then begin
                First();
                Second();
            end;
        until Next() = 0;
        if A then
            Error('x')
        else
            First();
        First();
    end;
}

codeunit 50211 "Inside With"
{
    procedure Loop(Customer: Record Customer; A: Boolean)
    begin
        with Customer do begin
            repeat
                if A then begin
                    First();
                    Second();
                end;
            until Next() = 0;
            if A then
                Error('x')
            else
                First();
        end;
        First();
    end;
}

codeunit 50212 "Equal Values"
{
    procedure Chain(A: Integer; B: Byte)
    begin
        if A = 1 then
            First()
        else
            if A = 01 then
                Second()
            else
                if A = 3 then
                    Third();
        if B = 1 then
            First()
        else
            if B = 2 then
                Second()
            else
                if B = 1000 then
                    Third();
        First();
    end;
}
