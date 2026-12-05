#if not CLEAN25
codeunit 50180 Straddle
{
    procedure BodyEndsInBranch()
    begin
#if A
        Message('a');
    end;
#else
        Message('b');
    end;
#endif

    procedure LocalsInBranch()
    var
#if A
        C: Record Customer;
    begin
    end;
#else
        V: Record Vendor;
    begin
    end;
#endif

    procedure BeginInBranch()
#if A
    begin
        Message('a');
#else
    begin
        Message('b');
#endif
    end;

#if A
    procedure ParametersInBranch(Cust: Record Customer)
#else
    procedure ParametersInBranch(Vend: Record Vendor)
#endif
    var
        Item: Record Item;
    begin
    end;

    procedure ListClosedInBranch(
#if A
        Cust2: Record Customer)
#else
        Vend2: Record Vendor)
#endif
    var
        Item2: Record Item;
    begin
    end;

    procedure ReturnInBranch()
#if A
    : Boolean
#elif B
    Res: Record Vendor
#else
    Other: Record Customer
#endif
    var
        Item3: Record Item;
    begin
    end;

    var
        G: Record Location;
#if A
#if not A
        Unreachable: Record Location;
#endif
#endif
#if A and (B or not CLEAN25)
        Combined: Record Location;
#endif
}
#endif
