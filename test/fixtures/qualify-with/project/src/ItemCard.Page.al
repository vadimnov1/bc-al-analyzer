page 50101 "QW Item Card"
{
    PageType = Card;
    SourceTable = "QW Item";

    layout
    {
        area(Content)
        {
            field(ItemNo; "No.") { }
            field(ItemDescription; Description) { }
        }
    }

    trigger OnAfterGetRecord()
    begin
        if Description = '' then
            Quantity := 0;
    end;
}
