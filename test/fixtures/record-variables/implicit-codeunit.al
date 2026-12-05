codeunit 50115 "Post Order"
{
    TableNo = "Sales Header";
    Permissions = tabledata "Sales Line" = rm,
                  tabledata Customer = r;

    trigger OnRun()
    begin
        Rec.Find();
    end;
}

codeunit 50116 "No TableNo"
{
    trigger OnRun()
    begin
    end;
}
