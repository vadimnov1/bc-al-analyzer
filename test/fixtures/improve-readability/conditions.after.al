codeunit 50202 Conditions
{
    procedure Booleans(A: Boolean; V: Variant; Cust: Record Customer)
    begin
        if A then
            First();
        if (not A) and (not Cust.Get('1')) then
            First();
        while not Cust."Privacy Blocked" do
            First();
        A := Cust.IsEmpty();
        Call(A, A);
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
        if A <> B then
            First();
        if (A >= B) and (B > 0) then
            First();
        if A + 1 < B * 2 then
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
