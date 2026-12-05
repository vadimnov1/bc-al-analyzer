#if A
table 50181 "Three Headers"
#elif B
table 50181 "Three Headers"
#else
table 50181 "Three Headers"
#endif
{
}

#if A
table 50182 "Own Braces"
{
#else
table 50182 "Own Braces"
{
    Access = Internal;
#endif
    procedure Use(Cust: Record Customer)
    begin
    end;
}

codeunit 50183 "Conditional TableNo"
{
#if A
    TableNo = Customer;
#endif
}

page 50184 "Two Sources"
{
#if A
    SourceTable = Customer;
#else
    SourceTable = Vendor;
#endif

    actions
    {
        area(Processing)
        {
#if not CLEAN25
            action(Old)
            {
                trigger OnAction()
                begin
#if A
                    Message('a');
                end;
#else
                    Message('b');
                end;
#endif
            }
#endif
            action(New)
            {
                trigger OnAction()
                var
                    Item: Record Item;
                begin
                end;
            }
        }
    }

    procedure Last(Loc: Record Location)
    begin
    end;
}
