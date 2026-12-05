codeunit 50205 Chains
{
    procedure Numbers(A: Integer; Cust: Record Customer)
    begin
        case A of
            1:
                First();
            2:
                begin
                    First();
                    Second();
                end;
            3:
                Second();
            else
                Third();
        end;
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
