#define CLEAN
codeunit 50130 Conditional
{
#if CLEAN
    procedure Post(Cust: Record Customer)
#else
    procedure Post(Vend: Record Vendor; Quiet: Boolean)
#endif
    var
        Item: Record Item;
#if not CLEAN
        OldItem: Record Item;
#elif OTHER
        Other: Record "Item Category";
#endif
    begin
#if CLEAN
        if true then begin
#else
        if false then begin
#endif
        end;
    end;

    #region Helpers: Record Customer
    procedure After(Last: Record Location)
    begin
    end;
    #endregion
#pragma warning disable AL0432
    var
        Global: Record Location;
#pragma warning restore AL0432
}
