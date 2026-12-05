codeunit 50202 Conditions
{
    procedure Booleans(A: Boolean; V: Variant; Cust: Record Customer)
    begin
        if A = true then
            First();
        if (A <> true) and (Cust.Get('1') = false) then
            First();
        while Cust."Privacy Blocked" = false do
            First();
        A := Cust.IsEmpty() = true;
        Call(A = true, A <> false);
        if V = true then
            First();
        if A = true and A then
            First();
        if not A = true then
            First();
        Message('A = true');
    end;

    procedure Negations(A: Integer; B: Integer)
    begin
        if not (A = B) then
            First();
        if not (A < B) and (B > 0) then
            First();
        if not (A + 1 >= B * 2) then
            First();
        if not ((A = B) or (B = 1)) then
            First();
        if not (A in [1, 2]) then
            First();
        if not (A /* why */ = B) then
            First();
        First();
    end;
}
