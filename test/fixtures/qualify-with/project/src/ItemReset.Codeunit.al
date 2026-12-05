codeunit 50103 "QW Item Reset"
{
    procedure Reset(var Item: Record "QW Item")
    begin
        with Item do
            Quantity := 0;
    end;
}
