#pragma implicitwith disable
page 50101 "QW Item Card"
{
    PageType = Card;
    SourceTable = "QW Item";

    layout
    {
        area(Content)
        {
            field(ItemNo; Rec."No.") { }
            field(ItemDescription; Rec.Description) { }
        }
    }

    trigger OnAfterGetRecord()
    begin
        if Rec.Description = '' then
            Rec.Quantity := 0;
    end;
}

#pragma implicitwith restore
