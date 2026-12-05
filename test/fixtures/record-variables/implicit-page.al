page 50112 "Loyalty Cards"
{
    PageType = List;
    SourceTable = "Loyalty Card";
    SourceTableTemporary = true;

    layout
    {
        area(Content)
        {
            repeater(Cards)
            {
                field("No."; Rec."No.") { }
            }
        }
    }
}

page 50113 "No Source"
{
    PageType = RoleCenter;
}

pageextension 50114 "Customer Card Ext" extends "Customer Card"
{
}

pagecustomization "My Customization" customizes "Customer Card"
{
}
