namespace Test.TestApp;

using Microsoft.Finance.Currency;
using Microsoft.Foundation.Company;
using Microsoft.Inventory.Item;
using Microsoft.Inventory.Location;
using Microsoft.Purchases.Vendor;
using Microsoft.Sales.Customer;
using Microsoft.Sales.Document;
using Microsoft.Sales.Setup;
using System.Utilities;

/// <summary>
/// Declares Record variables in as many ways as possible, next to look-alikes that must not count.
/// This comment is not code: FakeInDoc: Record Customer;
/// </summary>
codeunit 50000 "Record Showcase"
{
    TableNo = Customer;

    trigger OnRun()
    var
        TriggerItem: Record Item;
    begin
        TriggerItem.SetRange(Blocked, false);
        if TriggerItem.IsEmpty() then
            exit;
        Message(FakeInLabelLbl, Rec."No.");
    end;

    var
        GlobalCustomer: Record Customer;
        GlobalQuoted: Record "Sales Header";
        "Global Quoted Name": Record Vendor;
        GlobalTemp: Record "Sales Line" temporary;
        GlobalFirst, GlobalSecond, GlobalThird: Record Location;
        GlobalArray: array[5] of Record Item;
        GlobalTempArray: array[2, 3] of Record Currency temporary;
        GlobalQualified: Record Microsoft.Finance.GeneralLedger.Account."G/L Account";
        GlobalById: Record 18;
        globallowercase: record customer;
        [SecurityFiltering(SecurityFilter::Filtered)]
        GlobalFiltered: Record Vendor;
        GlobalSpaced  :  Record   "Company Information"  ;
        // GlobalCommented: Record Customer;
        /* GlobalBlockCommented: Record Customer;
           GlobalBlockCommented2: Record Customer; */
        GlobalAfterComment: /* Record Vendor */ Record Customer; // FakeAtEnd: Record Item;
        GlobalRecordRef: RecordRef;
        GlobalRecordId: RecordId;
        GlobalFieldRef: FieldRef;
        GlobalKeyRef: KeyRef;
        GlobalVariant: Variant;
        RecordCount: Integer;
        GlobalTexts: List of [Text];
        GlobalMap: Dictionary of [Code[20], Integer];
        GlobalRefArray: array[3] of RecordRef;
        GlobalOption: Option Record,Customer,Vendor;
        GlobalDocType: Enum "Sales Document Type";
        GlobalJson: JsonObject;
        GlobalPage: Page "Customer Card";
        GlobalSelf: Codeunit "Record Showcase";
        FakeInLabelLbl: Label 'Fake: Record Customer; it''s only %1', Comment = '%1 = Record Customer';

    var
        SecondSectionSetup: Record "Sales & Receivables Setup";
        SecondSectionFlag: Boolean;

    procedure ByValueAndByRef(CustomerByValue: Record Customer; var CustomerByRef: Record Customer; var TempLine: Record "Sales Line" temporary; Counter: Integer)
    begin
        CustomerByRef := CustomerByValue;
        TempLine.DeleteAll();
        RecordCount := Counter;
    end;

    procedure NamedReturn(CustomerNo: Code[20]) FoundCustomer: Record Customer
    begin
        FoundCustomer.Get(CustomerNo);
    end;

    procedure UnnamedReturn(): Record Vendor
    var
        LocalVendor: Record Vendor;
    begin
        LocalVendor.FindFirst();
        exit(LocalVendor);
    end;

    local procedure LocalDeclarations()
    var
        LocalA, LocalB: Record Item;
        TempLocal: Record Customer temporary;
        LocalArray: array[10] of Record "Sales Line";
        Number: Record Integer;
        LocalRef: RecordRef;
        LocalId: RecordId;
        LocalText: Text;
    begin
        LocalA.Copy(LocalB);
        TempLocal.Init();
        LocalArray[1].Init();
        Number.SetRange(Number, 1, 10);
        LocalRef.GetTable(LocalA);
        LocalId := LocalA.RecordId();
        LocalText := 'begin var FakeInString: Record Customer; end;';
        LocalText := @'multi-line
procedure FakeInVerbatim(Fake: Record Customer)
it''s still a string
';
        case LocalText of
            '':
                begin
                    RecordCount := 0;
                end;
            else
                RecordCount += 1;
        end;
    end;

    internal procedure ConditionalCode()
    var
#if SHOWCASE
        ConditionalCustomer: Record Customer;
#else
        ConditionalVendor: Record Vendor;
#endif
        AlwaysThere: Record Item;
    begin
#if SHOWCASE
        ConditionalCustomer.Init();
#else
        ConditionalVendor.Init();
#endif
        AlwaysThere.Init();
    end;

    procedure NoRecords(Reference: RecordRef; Id: RecordId): Boolean
    var
        Field: FieldRef;
        Total: Decimal;
    begin
        Field := Reference.Field(1);
        Total := Field.Length();
        exit((Total > 0) and (Reference.RecordId() = Id));
    end;

    #region Events, Record Customer
    [IntegrationEvent(false, false)]
    local procedure OnAfterShowcase(var SalesHeader: Record "Sales Header"; RunTrigger: Boolean)
    begin
    end;

    [EventSubscriber(ObjectType::Table, Database::Customer, OnAfterInsertEvent, '', false, false)]
    local procedure HandleCustomerInsert(var Rec: Record Customer; RunTrigger: Boolean)
    var
        Setup: Record "Sales & Receivables Setup";
    begin
        Setup.GetRecordOnce();
    end;
    #endregion
}
