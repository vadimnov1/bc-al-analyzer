#if not CLEAN24
#pragma warning disable AL0432
codeunit 50170 "Versioned" implements IOld, INew
#pragma warning restore AL0432
#else
codeunit 50170 "Versioned" implements INew
#endif
{
    TableNo = Vendor;

    procedure Use(Cust: Record Customer)
    begin
    end;
}

#if OLD
table 50171 "Old Only"
{
}
#endif
