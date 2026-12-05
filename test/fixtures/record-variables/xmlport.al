xmlport 50191 "Customer Export"
{
    schema
    {
        textelement(Root)
        {
            tableelement(Cust; Customer)
            {
                fieldelement(No; Cust."No.") { }

                tableelement(TempItem; Item)
                {
                    UseTemporary = true;
                    fieldelement(ItemNo; TempItem."No.") { }

                    trigger OnAfterGetRecord()
                    var
                        Vendor: Record Vendor;
                    begin
                        if Vendor.IsEmpty() then;
                    end;
                }
            }
        }
    }

    var
        Location: Record Location;
}
