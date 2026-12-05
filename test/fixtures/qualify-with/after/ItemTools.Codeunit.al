codeunit 50102 "QW Item Tools"
{
    procedure Rename(var Item: Record "QW Item"; NewDescription: Text[100])
    begin
        Item.Description := NewDescription;
        Item.Modify();
    end;

    procedure Copy(var FromItem: Record "QW Item"; var ToItem: Record "QW Item")
    begin
        ToItem.Init();
        ToItem.Description := FromItem.Description;
        ToItem.Insert();
    end;
}
