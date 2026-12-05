table 50100 "QW Item"
{
    fields
    {
        field(1; "No."; Code[20]) { }
        field(2; Description; Text[100]) { }
        field(3; Quantity; Decimal) { }
    }

    keys
    {
        key(PK; "No.") { }
    }
}
