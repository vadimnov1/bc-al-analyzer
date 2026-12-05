codeunit 50102 "QW Item Tools"
{
    procedure Rename(var Item: Record "QW Item"; NewDescription: Text[100])
    begin
        with Item do begin
            Description := NewDescription;
            Modify();
        end;
    end;

    procedure Copy(var FromItem: Record "QW Item"; var ToItem: Record "QW Item")
    begin
        with ToItem do begin
            Init();
            with FromItem do
                ToItem.Description := Description;
            Insert();
        end;
    end;
}
