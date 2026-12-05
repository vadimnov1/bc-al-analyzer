codeunit 50103 "QW Item Reset"
{
    procedure Reset(var Item: Record "QW Item")
    begin
        Item.Quantity := 0;
    end;
}
