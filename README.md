# Yusr Audit Tool

A browser-based tool for Pakistan Customs post-clearance audits, built from a copy of the Yusr Audit Workbench as the first part of Yusr AI tools for Customs. Everything runs in your browser. Your data is never uploaded anywhere.

To use it, open `index.html` from this folder (it needs `audit-core.js`, `audit-engine.js`, `audit-docs.js`, `audit-decisions.js`, `schedule-data.js`, `audit-exemptions.js`, `vr-data.js` and `audit-valuation.js` beside it, and an internet connection the first time to load the Excel library).

## Audits supported
- **Valuation**: duty and tax difference on a revised assessed value
- **Classification**: re-audit under a new HS code (0000.0000 format), with the concession applied per item or per importer
- **Exemption**: levies on concessions that were wrongly claimed
- **GST on Third Schedule goods**: ((assessed value + duties paid, excluding ST/AST/GST) x 1.3 x paid ST rate) - ST/AST/GST paid

## Tax bases
- CD, ACD, RD, FED and ADD: on the assessed value
- ST and AST: on value + CD + ACD + RD + FED (ADD is left out)
- ADD is left out of the ST, IT and GST bases

## How to use
1. Open `index.html`, with `audit-core.js`, `audit-engine.js`, `audit-docs.js`, `audit-decisions.js`, `schedule-data.js`, `audit-exemptions.js`, `vr-data.js` and `audit-valuation.js` in the same folder.
2. Upload your GD data in Excel and choose the audit type.
3. Preview the results (tabs: Summary of Audit, GD Wise Summary, Audit Working), use **Print Summary** (it prints through the importer-wise table) or **Print GD Wise Summary** (the GD-wise summary alone, A4 landscape), and download `_audit.xlsx`.

## Data checks
When a sheet is loaded, every row is checked before the audit, and step 2 opens with a **Data checks** card: repeated GD items, rows with no GD number, GD numbers written unlike the others, rows of one GD with a different date, NTN or importer, unreadable or out-of-range GD dates, invalid HS codes, blank or zero import values, negative amounts, rows with no paid amounts, Statutory that is not Paid + Exempted, and cells that are not numbers. Each problem is listed by Excel row number with its GD number, column and value, and **Download the list** saves them all as a CSV file for Excel. Your file is never changed.

- **Must fix**: a tax amount or the import value that is not a number. The audit stays blocked until the file is corrected.
- **Check**: the audit can go ahead, but the figures for those rows may be wrong.
- **For information**: numbers typed as text in value columns, which are read as numbers.

Blank tax cells are read as 0; the Checks section shows how many are blank in each column and where.

## Exemption checks
Step 2 has an **Exemption checks** card when the file has exemption claim columns (SRO, serial and duty head, after the last "Item id" marker). Each claim is matched to the Fifth Schedule (Customs Act) and the Sixth and Eighth Schedules (Sales Tax Act) as held in Yusr Duty/Tax Calculator V4, for the financial year of the GD date.
1. **What each SRO value in your file means**: pick the schedule for each SRO value the file uses (or "Another SRO", which is not checked here). This is done once; the choice is remembered in this browser. PRAL writes, for example, "5th Schedule(Customs Duty)- Part III", "6th Schedule (Sales Tax)" or "8th Schedule (Sales Tax)". When a Fifth Schedule value names its part, only that part is looked at.
2. **Claims**: one line per GD and claim, with what the tool found:
   - the serial is in that schedule for that year (with the part or table and page of the calculator's copy);
   - the item's HS code is listed under that serial, or which serial lists it instead;
   - for CD, ACD and RD, the levy named by the claim's duty head was not paid below the serial's rate on the assessed import value.
3. Check the conditions shown (the calculator's condition text and the words printed at that serial), choose **Conditions met**, **Conditions not met** or **Not enough proof**, write what you checked and click **Record**. Each result goes into the change log with your name and time.

Result: **Does not match** when a check fails or you record conditions not met, **Passed** when every check matches and you record conditions met, otherwise **To check**, with the reason. Anything the data cannot settle stays To check: the tool never fills a gap from another year or guesses a rate. Sales tax rates are not compared; the Sixth Schedule has no rate to compare. The Findings and decisions card shows a short summary per GD, and **Download the checks** saves one CSV line per item and claim.

The schedule data is `schedule-data.js`. To rebuild it after the calculator's data changes, put a copy of the Yusr-Duty-Taxes-and-Tariff-V4 repository beside this one and run `node tools/build-schedule-data.js ..\Yusr-Duty-Taxes-and-Tariff-V4` in this folder.

## Valuation ruling checks
Step 2 has a **Valuation ruling checks** card. Each item whose HS code is listed in a valuation ruling of the Yusr VR Library is compared with the rulings that were in force on its GD date. Only GDs dated 1 July 2022 (FY 2022-23) or later are checked.
1. **What each quantity unit in your file means**: pick the unit for each quantity unit code the file uses (PRAL writes, for example, "u" and "KG"). This is done once; the choice is remembered in this browser and saved with the audit. Items stay "To check" until it is set.
2. **Items**: the assessed unit price (Unit_Price, which is Assessed Value F.C divided by Quantity in PRAL files, a CIF value) is compared as it is, with no conversion, with every ruling value in force on the GD date that lists the item's HS code (assessed HS code, else HS code, else declared), in the same unit: every row, origin column and brand category. The declared unit price is shown beside it.
   - **Below the ruling**: the price is below all of those values. The HS codes in a ruling are illustrative, so confirm that the goods are the ruling's goods.
   - **To check**: the price is below some values and not others (pick the row by the goods, origin or brand), or the tool cannot compare it, with the reason: a GD not in US$ (every ruling value is in US$), a unit not set or not the ruling's unit, a ruling with an adjustment (land route, whichever is higher, add-ons and the like), a ruling row amended after the GD date (the library holds only the amended value), or a ruling that was set aside.
   - **No ruling for the date**: the library's rulings for that HS code start after the GD date, or ended before it. The library holds rulings dated from 5 November 2025 only, so older GDs mostly land here.
3. For each item choose **Ruling applies** with the ruling row that applies (the list holds the rows in force on the GD date in the item's unit), or **Ruling does not apply**, write what you checked and click **Record**. Below the row you pick, the item is **Ruling not applied**, with the shortfall per unit and in total (US$). If the ruling's adjustment changes the value, type the value to use (US$ per unit) beside the row. Each result goes into the change log with your name and time.

The ruling values are C&F and the assessed price is CIF; they are compared as they are (your decision, 20 Dec 2026). A ruling is taken as in force from its effective date as the library gives it (or the ruling's date, or the addendum's date for rows an addendum added) until the date it was superseded. The tool never picks a row from the goods description, origin or brand by itself. The Findings and decisions card shows a short summary per GD, and **Download the checks** saves one CSV line per item, with the ruling values found, your row and the shortfall.

The ruling data is `vr-data.js`. To rebuild it after the VR Library changes, put a copy of the Yusr-VR-Library repository beside this one and run `node tools/build-vr-data.js ..\Yusr-VR-Library` in this folder.

## HS flags
Step 2 has an **HS flags** card, so a likely misclassification shows up without searching. Only GDs dated 1 July 2022 (FY 2022-23) or later are looked at. The tool never picks a PCT: whether goods are the same goods, and which PCT is right, is yours to say.
- **Compare by**: the assessed HS code (the default) or the declared HS code, when the file has both.
- **Same description, different PCTs**: items whose descriptions are the same word for word, once case, spaces and punctuation are set aside, but which were cleared under more than one PCT, are put in one group. The card shows each PCT with its items, GDs and importers, and says when one importer used more than one PCT.
- **Find goods by words**: type words from the goods description (for example *solvent extraction plant*). An item is found when its description has every word, and a word also finds longer words that start with it (*boiler* finds *boilers*). **Keep as a group** to record a result for those items; **Drop this group** removes it (the log keeps both).
- **Classification rulings**: a Classification Committee ruling of the Yusr Classification Library is shown beside the items whose description has every word of the ruling's title (the goods named before its PCT; *and*, *of*, *for*, *with*, *the*, *in*, *on*, *to*, *by*, *or* are not needed). The ruling's PCT is the one in its file name, which is the PCT the Committee decided (your confirmation, 20 Dec 2026). A ruling whose file name gives two codes, a 4- or 6-digit code or none is "To check": read the PCT in the PDF. A ruling binds GDs cleared after its date; for GDs cleared before it, it is supporting evidence or an argument for the classification discrepancy only (your decision, 20 Dec 2026). Each item is marked after the ruling (binding) or before it (supporting evidence only) by the ruling's issue date as the library holds it. Where the library has no clear date for a ruling (only the year), an item in that year is marked "date to check in the PDF"; an item on the ruling's own date is marked to check too. The findings card counts them apart.
- For each group or ruling, choose **Same goods: one PCT is correct** (for a ruling, **The ruling covers these goods**) and type the correct PCT, or **Not the same goods** (**The ruling does not cover these goods**), write what you checked and click **Record**. Every item of the group under another PCT is then counted as **Under another PCT**. Each result goes into the change log with your name and time.
- **HS code changed at assessment**: items whose declared and assessed HS codes differ, for information.
- **WCO classification opinions** of the library are listed for the 6-digit subheadings in your file, for reading only. No item is flagged from them.
- **Your Explanatory Notes** are shown beside each group as buttons, one per heading: the heading of each PCT in the group, the ruling's PCT and the correct PCT you record (8419.8990 opens heading 84.19). Click one to read the note in a window over the page, with the Section Notes and Chapter Notes above it; **Close** or Esc closes it. The notes are for reading only: no item is flagged from them. A heading whose chapter is not in your notes yet shows **No note yet**; nothing is put in its place.

The Findings and decisions card shows an **HS flags** column per GD (items under another PCT, items flagged to check, items changed at assessment). **Download the flags** saves one CSV line per item of each group and per item changed at assessment.

The classification data is `cl-data.js`. To rebuild it after the Classification Library changes, put a copy of the Yusr-classification-library repository beside this one and run `node tools/build-cl-data.js ..\Yusr-classification-library` in this folder.

The Explanatory Notes are `en-data.js` (chapters 1 to 22, 24 to 40, 84 and 85, and the Chapter Notes of chapter 23, as of 21 December 2026). When you add chapters to the HS-Code-Pakistan-Explanatory-Notes repository, put a copy of it beside this one and run `node tools/build-en-data.js ..\HS-Code-Pakistan-Explanatory-Notes` in this folder; the new chapters are picked up and the tool shows them after a reload. Keep `en-data.js` beside `index.html`.

## Findings and decisions
Step 4 has a **Findings and decisions** card with one line for each GD where the audit found a difference (the same GDs as the GD-wise tables).
1. Type your name once in **Your name**. It is written in the log with every decision and remembered in this browser.
2. For each GD choose **Accepted**, **Rejected**, **Deferred** (or back to **Open**), type the reason and click **Record**. A reason is always needed. **Set every open finding shown to** does the same for all open findings in the list, with one reason, and still writes one log line per GD.
3. Use **Show** and **Find** to narrow the list (for example only Deferred, or one importer).

The **Change log** lists every decision with its date and time, your name, the old and new decision, the reason and the difference at that moment. It also gets an "Audit worked out" line whenever the audit is worked out with different settings or figures, with the difference before and after. Lines are only ever added. If a GD's difference changes after you decided it (for example after a rate change), it is marked "was ..." so you can look at it again. **Download the log** saves it as a CSV file for Excel.

Decisions, exemption results, valuation ruling results and HS flag results do not change the figures or the workbook. The **Notice u/s 26A** holds only the GDs marked **Accepted** (see below); the Observation is unchanged. They are saved with the audit in this browser (autosave) and in the `.yusr` project file, and start empty when you upload a new file. A decision is kept per GD number, so it stays when you change the settings or move between subsets.

## Tests
With Node.js 18 or later installed, open a terminal in the repository folder and run `node --test`.

## What the workbook contains
- Your original data
- **Audit Working**: the heading row is frozen and evasion rows are highlighted
- **Summary of Audit**: totals, the importer-wise table and the GD-wise table. The print area ends at the importer-wise table.

See `CHANGES.md` for the fix history.


## Fiscal-year subsets and consolidation

For big files covering several financial years (with different rates):
1. On the audit step choose **Selected items only** and tick one or more **Fiscal years** (1 July to 30 June, consecutive or not) under GD date, or type your own From/To dates. **Skip items already consolidated** (ticked by default) leaves out items that are already in a ticked subset.
2. Set the audit settings for that year and continue to review.
3. Click **Add to consolidation** (on the review step or in the preview). Go back, pick the next year, change the rates and add it too.
4. Download. The workbook holds each subset's Summary sheet only (no per-subset working sheet), plus **Consolidated Summary** (levy-wise totals across the subsets), **Consol. GD Wise Differential** and **Consolidated Working Sheet** (only the rows where evasion was found). Both have a **Period** column next to **Subset**, so the time basis (e.g. FY 2025-26, FY 2021-22 to FY 2023-24, 01-Jan-2025 to 31-Dec-2025, All dates (...), Selected items (N) · ...) stays visible even if you edit the label. Once a subset is added, the button shows **Already in consolidation** until you change the items or settings.

If the same item falls in two ticked subsets you are warned, so it is not counted twice.

## Choosing sheets on download
When you click **Download audit workbook**, a dialog asks which sheets to keep. Your original sheet is always kept. With subsets you choose any mix of Subset Summary sheets, Subset Working sheets and Consolidated (Consolidated Summary, Consol. GD Wise Summary, Consol. GD Wise Differential, Consolidated Working Sheet). Without subsets you choose Summary of Audit and/or Audit Working. Formulas that point at a sheet you leave out are kept as values. The dialog remembers your last choice.

The **Consol. GD Wise Summary** sheet (Sr. No, GD No, Importer Name, Paid Total, Audited Total, Evaded Total) prints landscape, one page wide, with the header repeated on each page. In the consolidation table you can rename each subset's sheet (31 characters at most, none of `[ ] : * ? / \`, unique; the Working sheet gets ` WS`) and add a short description, which is shown on that subset's Summary sheet.

## Saving your work
- The workbench saves your audit automatically in this browser (nothing is uploaded). After a refresh or reopening the page, click **Resume**.
- Step 1 lists **Saved audits** (one per importer and period): Open, Rename or Delete.
- **Save Project** (top bar) downloads a `.yusr` file with the whole audit. **Open Project** restores it on any computer. Keep this file as a backup: clearing browser data deletes the autosaves.

## Documents

After working out the audit, the review step has **Prepare Audit Notice** and **Prepare Audit Observation** buttons. Pick one, fill in the form (it is saved in your browser only) and click its button to get an editable Word file. The figures come from the audit shown, or from the ticked subsets when you consolidate. Check and edit the wording in Word before issuing.

### Notice u/s 26A

The notice follows the Directorate's approved layout (the newest notices of August to October 2026 and the drafts approved on 21 December 2026), on A4:

- Letterhead, `C. No. ... Dated: ...`, `M/s IMPORTER (NTN No. ...),` with the address lines, and the subject **NOTICE U/S 26A OF THE CUSTOMS ACT, 1969.**
- First paragraph (section 26A & section 155M, SRO 1655(I)/2025), "on account of" the ground. With one GD it names the GD ("an import consignment vide no. ...").
- By issue: **Classification**: ground "mis-classification", para 02 with the declared PCT and the PCT proposed, para 03 with the total short payment ("approximately Rs. .../-"). **Valuation**: ground "non-application of relevant Valuation Ruling", para 02 "without the application of the relevant Valuation Ruling [No. and date]", para 03 "short payment of the legitimate duty and taxes due to the national exchequer". **Exemption**: ground "inadmissible exemption of [exemption]", para 02 "with inadmissible benefit of [exemption]", para 03 as for valuation. The ruling and the exemption are printed in yellow for you to check. For any other issue, type para 02 in the form.
- Para 04 asks for "invoices, LC/Bank contract, Product Brochure/Catalogue and all other relevant documents" (editable), then Encl and the signer.
- **Annexure** on its own page: Sr., GD No, Goods Description, PCT Code (the assessed PCT) and Import Value (PKR, the assessed import value), one row per item (the GD number repeats for each item of a GD), with the total.

Which GDs: those marked **Accepted** under **Findings and decisions**, for one importer. When the accepted GDs are of more than one importer, choose the importer under **Notice for**. The short payment is the tool's own difference for those GDs (all duties and taxes).

What you type: the C. No., date, address, office phone, signer's name and designation are never filled in by the tool. Whatever is left blank is printed as a yellow **[placeholder]** to fill in Word. The tool fills in the importer, NTN, declared PCT and PCT proposed from the file; the ground for the issue; the goods name when the GDs have one description; for valuation the ruling picked on the Valuation ruling checks card where it was not applied; and for exemption the SRO and serial (as written in the file) of the claims that do not match. Paras 02 and 03 can be typed over in the form.

Each notice made is **saved with the audit** (autosave and the `.yusr` file) and listed under **Notices made in this audit**, with what the observation and contravention report reuse: C. No., date, importer, issue, the GD list and, for each GD, the paid, payable and difference of every duty and tax with the rates used. Making it again with the same C. No. replaces the saved one. Each time is a line in the change log.

## Sheet protection (for Muhammad)

Summary sheets (Summary of Audit, subset Summaries, Consolidated Summary) and GD Wise Summary sheets (single, subset GDW, Consol.) are protected so that only the brand row and the **Prepared By** row are locked; every other cell stays editable, and formatting, column/row resizing, sorting and filtering are allowed. The password is the constant `SHEET_PW` in `index.html` (currently `YusrAliRao`); use it in Excel under Review > Unprotect Sheet. Change the constant to change it.
