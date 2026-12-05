interface "IPrice Source"
{
    procedure GetPrice(Item: Record Item): Decimal;
    procedure SetCustomer(var Cust: Record Customer)
}

controladdin "My Addin"
{
    RequestedHeight = 300;
    event OnReady(Payload: Text);
    procedure Load(Data: JsonObject);
}

codeunit 50150 "Price Source" implements "IPrice Source", IOther
{
    trigger OnRun();
    var
        Item: Record Item;
    begin
    end;
}
