// Cust1: Record Customer;
/// <summary>var Cust2: Record Customer;</summary>
/* codeunit 1 X { var Cust3: Record Customer; } */
codeunit 50102 "Comments // not a comment"
{
    var
        // Cust4: Record Customer;
        /* Cust5: Record Customer;
           Cust6: Record Customer; */
        Real: /* inline */ Record /* here */ Customer; // Cust7: Record Customer;
        "It's // fine": Record Item;

    procedure Text()
    var
        Txt: Text;
        Vendor: Record Vendor;
    begin
        Txt := 'It''s { begin } procedure Fake(Cust: Record Customer)';
        Txt := @'multi
line '' begin
procedure Fake2(Cust: Record Customer)
';
    end;

    procedure After(Cust: Record Customer)
    begin
    end;
}
