codeunit 50104 "QW Item Note"
{
    procedure Describe(var Item: Record "QW Item")
    begin
        with Item do
            Description := 'Checked';
    end;
}
