codeunit 50205 Chains
{
    procedure Numbers(A: Integer; Cust: Record Customer)
    begin
        if A = 1 then
            First()
        else
            if A = 2 then begin
                First();
                Second();
            end else
                if A = 3 then
                    Second()
                else
                    Third();
        if Cust."No. Series" = 1 then
            First()
        else
            if Cust."No. Series" = 2 then
                Second()
            else
                if Cust."No. Series" = 3 then
                    Third();
        if A = 1 then
            First()
        else
            if A = 2 then
                Second();
        First();
    end;
}
