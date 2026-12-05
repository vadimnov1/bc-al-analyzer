codeunit 50204 Loops
{
    procedure Repeats(Rec: Record Customer)
    begin
        repeat
            First();
            if Rec.Blocked <> Rec.Blocked::" " then
                continue;
            Second();
            Rec.Modify();
        until Rec.Next() = 0;
        First();
    end;

    procedure Whiles(A: Boolean; B: Boolean)
    begin
        while A do begin
            if not B then
                continue;
            First();
            Second();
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
