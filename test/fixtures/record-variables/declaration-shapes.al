namespace Contoso.Sales;

using Microsoft.Sales.Customer;

codeunit 50104 Shapes
{
    var
        C1, C2: Record Customer;
        Arr: array[10] of Record Customer;
        Grid: array[2, 3] of Record "Sales Line" temporary;
        ById: Record 18;
        Qualified: Record Microsoft.Sales.Customer.Customer;
        "My Cust": Record Customer;
        [SecurityFiltering(SecurityFilter::Filtered)]
        Filtered: Record "Cust. Ledger Entry";

    [IntegrationEvent(false, false)]
    procedure OnAfterPost(var Temp: Record "Sales Line" temporary)
    begin
    end;
}
