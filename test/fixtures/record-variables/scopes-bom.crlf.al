codeunit 50160 "Sales Helper"
{
    var
        Customer: Record Customer;
        GLSetup: Record "General Ledger Setup";
        Counter: Integer;

    var
        Item: Record Item;

    trigger OnRun()
    var
        Vendor: Record Vendor;
    begin
        Vendor.FindFirst();
    end;

    procedure Post(var SalesHeader: Record "Sales Header"; Preview: Boolean; Cust: Record Customer): Boolean
    var
        SalesLine: Record "Sales Line";
    begin
        if Preview then
            exit(true);
    end;

    local procedure GetCustomer(No: Code[20]) Result: Record Customer
    begin
        Result.Get(No);
    end;

    internal procedure Unnamed(): Record Customer
    begin
    end;
}
