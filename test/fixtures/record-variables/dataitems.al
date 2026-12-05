report 50120 "Customer List"
{
    dataset
    {
        dataitem(Cust; Customer)
        {
            RequestFilterFields = "No.";
            column(No; "No.") { }

            dataitem(TempLine; "Sales Line")
            {
                UseTemporary = true;
                column(LineNo; "Line No.") { }

                trigger OnAfterGetRecord()
                var
                    Item: Record Item;
                begin
                end;
            }
        }
    }

    requestpage
    {
        SourceTable = "Report Setup";

        layout
        {
            area(Content)
            {
                field(Name; Rec.Name) { }
            }
        }
    }

    var
        Setup: Record "Company Information";
}

query 50121 "Top Customers"
{
    elements
    {
        dataitem(QCust; Customer)
        {
            column(Name; Name) { }
            dataitem(Entry; "Cust. Ledger Entry")
            {
                DataItemLink = "Customer No." = QCust."No.";
                column(Amount; Amount) { }
            }
        }
    }
}

reportextension 50122 "Customer List Ext" extends "Customer List"
{
    dataset
    {
        addafter(Cust)
        {
            dataitem(ExtVendor; Vendor)
            {
            }
        }
    }
}
