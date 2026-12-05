codeunit 50101 "No Records"
{
    var
        RecRef: RecordRef;
        RecId: RecordId;
        FldRef: FieldRef;
        KeyReference: KeyRef;
        MyRecordCount: Integer;
        Record: Integer;
        Customers: List of [Code[20]];
        Choice: Option Record,Table," ";
        NotFoundLbl: Label 'Cust: Record Customer; not found', Comment = 'Item: Record Item;';

    procedure RecordCount(RecordNo: Integer): Integer
    begin
        exit(RecordNo);
    end;
}
