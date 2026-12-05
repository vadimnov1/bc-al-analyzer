table 50110 "Loyalty Card"
{
    fields
    {
        field(1; "No."; Code[20])
        {
            trigger OnValidate()
            var
                Customer: Record Customer;
            begin
                if Customer.Get("No.") then;
            end;
        }
    }

    trigger OnInsert()
    begin
    end;
}

tableextension 50111 "Customer Ext" extends Customer
{
    fields
    {
        field(50100; "Loyalty No."; Code[20]) { }
    }
}
