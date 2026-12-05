codeunit 50204 Loops
{
    procedure Repeats(Rec: Record Customer)
    begin
        repeat
            First();
            if Rec.Blocked = Rec.Blocked::" " then begin
                Second();
                Rec.Modify();
            end;
        until Rec.Next() = 0;
        First();
    end;

    procedure Whiles(A: Boolean; B: Boolean)
    begin
        while A do begin
            if B then begin
                First();
                Second();
            end;
        end;
        First();
    end;

    procedure KeptShort(Rec: Record Customer)
    begin
        repeat
            if Rec.Mark() then
                First();
        until Rec.Next() = 0;
        First();
    end;
}
