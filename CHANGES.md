# Changes

## Saved audits buttons in one even row
- The **Open**, **Rename** and **Delete** buttons beside each saved audit are now the same width and height and sit side by side in one row, instead of stacking with different widths (Ali, 21 Dec 2026). The audit name column wraps a little more to make room. If a window is too narrow for the row, the table scrolls sideways inside its box.
- Layout only; the buttons do the same as before.

## Saved audits table fits its box
- On **Load your file**, the **Saved audits in this browser** table no longer runs past the right edge of its box. Long audit names and file names now wrap onto a second line; the period and the **Last saved** date stay on one line, and the Open, Rename and Delete buttons stack if space is short. On a very narrow window the table scrolls sideways inside its box instead of being cut off.
- Layout only (CSS for `#savedList`); no saved data or other screen changed.

## Explanatory Notes for chapters 1 to 27
- `en-data.js` rebuilt from the notes repository with the new pages for chapters 1 to 27 (pull request "Add pages for chapters 1 to 27" in HS-Code-Pakistan-Explanatory-Notes): 42 chapters, 632 headings (11 deleted), 8 Section boxes, about 3.7 MB.
- Sections III, IV and V have no Section Notes file, so their box names the Section and its chapters only (Ali, 21 Dec 2026). Heading 15.21 is the copy Ali chose ("or melted, pressed or refined").

## WCO opinions completed from the Janron Consult page
- `cl-data.js` rebuilt from the Yusr Classification Library's `data.json` after its PR #3: 1,064 WCO opinions, up from 1,061. 14 opinions that stopped short now have their closing lines and adoption year, and 3 more joined records are one opinion each.
- The added text comes from the Janron Consult WCO opinions page and is not checked against an official WCO copy; the library notes this on each of those opinions.
- No code changed. Pakistan rulings are unchanged.

## WCO opinions corrected in the classification data
- `cl-data.js` rebuilt from the Yusr Classification Library's corrected `data.json` (its PR #2): 1,061 WCO opinions, up from 1,048. 11 records that held two or more opinions are now one opinion each, with their own year.
- The fabric opinions of chapters 50 to 55 no longer show beside items under 4911.99, 5208.51, 5305.00 or 5407.20; they are chapter-level opinions and are listed for no 6-digit subheading. Four chocolate opinions moved from 1806.32 to 1806.90 and the bone graft substitute from 3003.90 to 3004.20.
- No code changed. Pakistan rulings are unchanged.

## Explanatory Notes beside the HS flags
- Each group on the **HS flags** card now shows Ali's Explanatory Notes for the heading of each PCT in the group, the ruling's PCT and the correct PCT recorded (a PCT is linked to its 4-digit heading: 8419.8990 -> 84.19). A click opens the note in a reading window with the Section Notes and Chapter Notes above it.
- Reading only: no item is flagged from the notes, and nothing is guessed. A heading whose chapter is not in the notes yet shows "No note yet"; a deleted heading shows "Deleted heading".
- Notes data: new `en-data.js`, built by `tools/build-en-data.js` from the chapter pages of aliraoqau/HS-Code-Pakistan-Explanatory-Notes. Built 20 Dec 2026: chapters 28 to 40, 84 and 85, 361 headings (5 deleted), 3 Section Notes, 55 pictures (about 2.9 MB). Run the script again when chapters are added (Ali, 21 Dec 2026: go with what is there now, update as chapters are finished). Only plain note markup is copied; scripts, links, buttons and events are taken out.
- Code: `audit-hs.js` (`prepareEn`, `headingOf`, `enFor`), `index.html` (button list per group, reading window, source line). Tests in `tests/en.test.js` (made-up notes and pages).

## HS flags (Yusr Audit Tool, roadmap step 6)
- New **HS flags** card on step 2, under Valuation ruling checks. It looks at items with a GD date from 1 July 2022 (FY 2022-23) onwards and compares the assessed HS code (or, by choice, the declared HS code). The tool never picks a PCT.
- **Same description, different PCTs**: items whose descriptions are identical once case, spaces and punctuation are set aside, cleared under more than one PCT, form a flagged group, with each PCT's items, GDs and importers, and a note when one importer used more than one PCT.
- **Find goods by words**: the officer types words; an item is found when its description has every word (a word also finds longer words starting with it). The words can be kept as a group.
- **Classification rulings**: each Classification Committee ruling of the Yusr Classification Library is shown beside the items whose description has every word of its title (joining words such as and, of, for, with not needed). The ruling's PCT is the one in its file name (Ali, 20 Dec 2026: the PCT the Committee decided, binding until rescinded). Items under another PCT make it "Ruling gives another PCT"; the 7 rulings whose file name gives two codes, a short code or none are "To check" (read the PDF). Nothing counts until the officer confirms the ruling covers the goods. A ruling binds GDs cleared after its date and is supporting evidence only for earlier GDs (Ali, 20 Dec 2026); the GD date is compared with the ruling's issue date (46 of 63 rulings have one in the library, read from the PDFs; the other 17 have the year only, so items in that year are marked "date to check in the PDF"), and the findings card counts binding, evidence-only and to-check items apart.
- The officer records per group or ruling: one PCT is correct (typed, 8 digits) or not the same goods / ruling does not cover them, with a note and their name. Items under another PCT than the one recorded count as **Under another PCT**. Each result and each kept or dropped word group is a line in the decision log (CSV type "HS flags"); `decisions.hs` and `decisions.hsWords` hold them (older saves open empty). The basis chosen is saved with the audit (`hsBasis`).
- **HS code changed at assessment**: declared and assessed HS codes that differ, listed by pair, for information. **WCO classification opinions** for the 6-digit subheadings in the file, for reading only.
- The **Findings and decisions** card has an **HS flags** column per GD. **Download the flags** gives one CSV line per item of each group and per item changed at assessment.
- Classification data: new `cl-data.js`, built by `tools/build-cl-data.js` from the library's `data.json`: 63 Pakistan rulings (56 with one 8-digit PCT in the file name, 46 with an issue date) and 1,048 WCO opinions. Built from the library's PR #1 branch, which adds the dates.
- Code: new `audit-hs.js` (loaded after `cl-data.js`). Tests in `tests/hs.test.js`.
- Not done yet: the correct PCT is not carried into the Classification aspect or the notice form by itself (type it there as now); the issue date of 17 rulings whose date is unclear in the PDF.

## Notice u/s 26A in the approved layout (Yusr Audit Tool, roadmap step 8)
- **Prepare Audit Notice** now makes the **Notice u/s 26A** in the Directorate's approved layout (the newest notices of August to October 2026, and the M.A. Oils and Ittefaq Agro drafts Ali approved on 21 December 2026). A4, Times New Roman, letterhead with "Tel:", `C. No. ... Dated: ...`, `M/s NAME (NTN No. ...),` and the address, subject "NOTICE U/S 26A OF THE CUSTOMS ACT, 1969.", an unnumbered first paragraph, paras 02 to 04, Encl, signer.
- **Only accepted findings**: the notice holds the GDs marked Accepted under Findings and decisions, for one importer (**Notice for** lists the importers of the accepted GDs; with more than one, the officer chooses). Para 03 gives their total short payment as worked out by the tool, "approximately Rs. .../-" in whole rupees. Open, rejected and deferred GDs stay out, and the card says how many.
- **By issue** (Ali's wording of 21 December 2026):
  - Classification: ground "mis-classification", paras 02 and 03 as approved.
  - Valuation: ground "non-application of relevant Valuation Ruling"; para 02 "... without the application of the relevant Valuation Ruling [No. and date]"; para 03 "... is of the opinion that the clearance of the subject goods has resulted in short payment of the legitimate duty and taxes due to the national exchequer." (no amount, no "misclassified").
  - Exemption: ground "inadmissible exemption of [exemption]"; para 02 "... with inadmissible benefit of [exemption, SRO or Schedule and serial]"; para 03 as for valuation.
  - The ruling and the exemption are always printed in yellow, typed or not, so the officer checks them in Word.
  - GST and other issues: para 02 is typed by the officer. Paras 02 and 03 can be typed over in the form.
- **One GD**: the first paragraph reads "an import consignment vide no. [GD] cleared by your firm has been selected" and para 04 "pertaining to the GD No. [GD]", as in the samples.
- **Para 04 documents**: "invoices, LC/Bank contract, Product Brochure/Catalogue and all other relevant documents" (Ali, 21 December 2026), editable.
- **Annexure**: Sr., GD No, Goods Description, PCT Code (assessed), Import Value (PKR) (the assessed import value), and the total; no audited PCT, quantity or short-paid column. One row per item: the GD number repeats for each item of a GD (Ali, 21 December 2026).
- **Nothing defaulted that the officer must type**: C. No., date, address, office phone, signer's name and designation start blank (the old phone number, "PCA/    /2026/Audit/East" and "Assistant Director" are gone, also from forms kept in the browser by the earlier version). Blanks are printed as yellow [placeholders] in Word, and the message after making the notice lists them. The ground follows the issue (above) and can be typed over.
- **Filled in from the audit**: importer, NTN, declared PCT(s), PCT proposed, the goods name when the GDs have one description, the ruling (number and date) picked on the Valuation ruling checks card where it was not applied, and the SRO and serial (as written in the file) of the exemption claims that do not match.
- **Saved for later stages**: each notice made is kept with the audit (`decisions.notices` in autosave and the `.yusr` file; older files open with none) with its C. No., date, importer, issue, reason, and for each GD the value and the paid, payable and difference of every duty and tax with the rates used, and the totals. **Notices made in this audit** lists them. Making a notice again with the same C. No. and importer replaces the saved one. Each time is a line in the change log and its CSV (type "Notice u/s 26A").
- Fixed from the old notice: the "26A&" typo, the old opening line and numbering, "misclassification" as the ground, NTN on its own line with an "Address:" label, no amount in para 03, the 5-column Annexure with the declared PCT, and the phone under the signature.
- The Audit Observation is unchanged, apart from the shared form no longer starting with a phone number, C. No. or "Assistant Director". The Issue list gains "Other".
- Code: `audit-docs.js` (`noticeParts`, `notice`, `noticeRecord`, `noticeDefaults`, `importers`; `collect` takes `only` and `importer`), `audit-decisions.js` (`recordNotice`, `notices`), `index.html` (form and list). Tests in `tests/notice.test.js`.
- Still open: exact rupees or rounded millions (exact rupees used, as in the newest notices); the reminder and revised notice; letterhead printed or pre-printed paper.

## Rates worked out from the file are no longer rounded (first test on sample data)
- The paid and statutory rate of each levy is worked out from the file's amounts (amount / its base x 100). It was rounded to 4 decimals before it was used again, so "Not allowed: statutory rate" did not give back the file's statutory amounts and "Keep as paid" did not give back the paid amounts. On a 24-GD sample (Rs 1.44 billion) the total was Rs 886 too high, with a few rupees of false difference on GDs that paid in full.
- The rate is now kept in full in the cell (the Audit Working sheet still shows it to 2 decimals). Statutory and paid amounts now come back to the paisa. Test in `tests/engine-rates.test.js`.

## Valuation ruling checks (Yusr Audit Tool, roadmap step 5)
- New **Valuation ruling checks** card on step 2, under Exemption checks. Each item whose HS code a ruling of the Yusr VR Library lists, with a GD date from 1 July 2022 (FY 2022-23) onwards, is compared with the rulings in force on its GD date.
- **What each quantity unit means**: the file's quantity unit codes (Quantity_Unit_Code, for example "u" and "KG") are listed once with their count. The officer says which unit each is (Pc, Set, Kg, Sqm, L, KW, KVA, KWh, Watt, or another unit that is not compared). The tool does not read it from the letters. Remembered in the browser and saved with the audit (`unitMap` in the `.yusr` file; older files open without it).
- Automatic check per item: the assessed unit price (Unit_Price; Assessed Value F.C / Quantity when that column is missing), a CIF value, compared as it is (no conversion, Ali's decision of 20 Dec 2026) with every ruling value in force on the GD date for the item's HS code in the same unit, across rows, origin columns and brand categories. "Below every ruling value" only when the price is below all of them; below some and not others, or anything the data cannot settle, is "To check" with the reason: not US$, unit not set or not the ruling's unit, an adjustment in the ruling, a row amended after the GD date, a ruling set aside, a missing price or date. Rulings with no effective date in the library count from their own date (confirmed by Ali). "No ruling for the date" when the library's rulings for the HS code start after the GD date or ended before it.
- The officer records **Ruling applies** with the row that applies (rows in force on the GD date, in the item's unit, filled when the list is opened), optionally a US$ value to use instead of the printed one, or **Ruling does not apply**, with a note and their name. Below the picked row the item is **Ruling not applied**, with the shortfall per unit and in total in US$. Each result is a line in the decision log (CSV type "Valuation ruling"); `decisions.valuation` holds the results (older saves open empty).
- The **Findings and decisions** card has a **Valuation rulings** column per GD. **Download the checks** gives one CSV line per item.
- Ruling data: new `vr-data.js`, built by `tools/build-vr-data.js` from the Yusr VR Library's `vr/manifest.js` and `vr/vr-<year>.js`. Built 20 Dec 2026 from the library built 11 Nov 2026: 100 rulings dated 05-11-2025 to 28-10-2026, 4,265 rows. 156 rows have no PCT in the library (VR 2035, 2069, 2070, 2101/2026) and cannot be matched by HS code; they are listed in the file.
- Code: new `audit-valuation.js` (loaded after `vr-data.js`); `audit-decisions.js` keeps the officer results. Tests in `tests/valuation.test.js`.
- Not done yet: the valuation results in the downloaded workbook and the 26A notice wording ("goods were cleared without the application of the relevant Valuation Ruling", roadmap step 8); the rupee duty and tax difference on the shortfall (the Valuation audit aspect still takes the audited price typed in Excel); rulings older than November 2025, which are not in the library.

## Exemption checks: what PRAL files show
- Checked against Ali's own PRAL files (Adjudication folder, 21 Dec 2026). The claim columns are headed SRO1 / Srl1 / Duty_ID1 (or SRO_SERIAL1 / DUTY_ID1), up to five slots, after the "item id 4" marker. The tool already reads them by their place.
- PRAL writes the part of the Fifth Schedule in the SRO column (for example "5th Schedule(Customs Duty)- Part III"), and the serial alone in the serial column. When the SRO value names a part, only that part of the Fifth Schedule is looked at, because serial numbers start again in each part. A serial that is not in that part is reported with the parts it is in.
- PRAL writes the Sixth and Eighth Schedules without the table ("6th Schedule (Sales Tax)", "6th Schedule", "8th Schedule (Sales Tax)"). When the calculator lists PCTs for a serial in one table but the serial also stands in another table where it lists none (such as "respective headings" or plant and machinery entries), an HS code that is not listed is now "To check", not "Does not match".
- The mapping of SRO values to schedules is still set by the officer.

## Exemption checks (Yusr Audit Tool, roadmap step 4)
- New **Exemption checks** card on step 2, under Data checks. Every exemption claimed in the file (the SRO, serial and duty head columns after the last "Item id" marker, read three at a time as before) is matched to the Fifth Schedule (Customs Act) and the Sixth and Eighth Schedules (Sales Tax Act) for the financial year of its GD date (1 July to 30 June).
- **What each SRO value means**: the file's own wording of the SRO or schedule is listed once with its count and the duty heads seen. The officer says which schedule each value is (or "Another SRO", not checked here). The tool does not read it from the words, and claims stay "To check" until it is set. The choice is remembered in the browser and saved with the audit.
- Automatic checks per claim: the serial is in that schedule for that year; the item's HS code (assessed, else HS code, else declared) is listed under the serial; for CD, ACD and RD, where the calculator gives one plain percentage and the claim's duty head names that levy, the levy was not paid below that rate on the assessed import value (Rs 1 tolerance). Anything the data cannot settle is "To check" with the reason, never assumed: an unread serial, no GD date, a year or schedule with no data, a serial with no PCT list, a rate written as more than one figure, sales tax rates.
- Claims are grouped per GD and claim. The officer records the conditions as Conditions met, Conditions not met or Not enough proof, with a note of what was checked and their name. Each result is a line in the decision log (CSV type "Exemption conditions"). Final result: Does not match (a check failed or conditions not met), Passed (all checks and conditions met), otherwise To check.
- The **Findings and decisions** card has an **Exemption checks** column per GD. **Download the checks** gives one CSV line per item and claim.
- Schedule data: new `schedule-data.js`, built by `tools/build-schedule-data.js` from Calculator V4's `tariff-<FY>.js` (its Fifth Schedule column and Sixth/Eighth Schedule notes per PCT) and `schedules-<FY>-*.js` (the printed pages). Built 20 Dec 2026: FY 2022-23 (pages only, no tariff), 2023-24, 2024-25, 2025-26 (no Fifth Schedule pages), 2026-27. 5 calculator lines could not be read (Part-II preamble notes) and are listed in the file.
- Code: new `audit-exemptions.js` (loaded after `schedule-data.js`); `audit-decisions.js` keeps the officer results (`exemptions` field, older saves open empty). Tests in `tests/exemptions.test.js`.
- Not done yet: the exemption results in the downloaded workbook and the 26A notice wording ("with inadmissible benefit of ...", roadmap step 8); a link from a failed claim to the Exemption audit scope.

## Decision and change log (Yusr Audit Tool, second MVP step)
- New **Findings and decisions** card on step 4 (Review findings). Each GD with a difference in the audit shown (the GDs of the GD-wise tables) is a finding. The officer marks it Accepted, Rejected or Deferred (or back to Open) with a reason, and **Record** writes it to the log. A name and a reason are required. The name is remembered in this browser.
- **Set every open finding shown to ...** applies one decision and reason to all open findings in the filtered list, one log line per GD, after a confirmation.
- **Show** (All, Open, Accepted, Rejected, Deferred, Difference changed since the decision) and **Find** (GD or importer) narrow the list. The card shows the first 500.
- **Change log**: date and time, name, old and new decision, reason, earlier reason and the difference at that moment. An "Audit worked out" line is added whenever the audit is worked out with settings or totals that differ from the last time (aspects, items, difference, and the difference before). Lines are only added, never changed. **Download the log** gives a CSV for Excel.
- A finding whose difference has moved by Rs 1 or more since it was decided is marked with the old amount. Decisions on GDs not in the audit shown (another subset or other settings) are kept and counted.
- Saved with the audit: autosave and the `.yusr` project file carry the decisions and the log (new `decisions` field; older `.yusr` files open with an empty log, and the file version is unchanged). Uploading a new file starts an empty log.
- Decisions do not change any figure, the workbook, or the Notice and Observation.
- Code: new `audit-decisions.js` (loaded after `audit-docs.js`); tests in `tests/decisions.test.js`.
- Not done yet: decisions in the downloaded workbook (a Decision Log sheet or a Decision column on the GD-wise sheets), and leaving rejected findings out of the totals.

## Yusr Audit Tool branding, blue colours
- The page is now **Yusr Audit Tool**: header "Yusr Audit Tool by MuhammadAli" with **Rao** in a blue box directly beside it (no gap), and the footer "Yusr Audit Tool by MuhammadAli[Rao]" with "Appraising Officer (muhammadalicustoms@gmail.com)" on the next line. The browser tab reads "Yusr Audit Tool by MuhammadAliRao".
- The same name is on every sheet and print that carried the old one: the brand row with the Rao box on Summary and GD Wise sheets, the Excel page footers, the print headers, and the "Prepared By" line ("Prepared By: Yusr Audit Tool by MuhammadAliRao | Appraising Officer | muhammadalicustoms@gmail.com"). Sheet protection still finds the Prepared By row. The Rao box (or bold blue Rao in plain-text footers) follows "MuhammadAli" with no gap in the page, preview, print and Excel footers.
- The purple colours (buttons, step rail, banner, links, light-mode page tint) are replaced with blues, using the same dark blue (#1F4E79) as the Rao box in the workbook. Layout is unchanged.
- Word documents (Notice, Observation) record "Yusr Audit Tool" as their author; `.yusr` project files record "Yusr Audit Tool" as the app. Old `.yusr` files still open. Browser storage keys are unchanged, so saved audits and settings carry over.

## Data checks on upload (Yusr Audit Tool, first MVP step)
- New **Data checks** card at the top of step 2. Every row of the sheet is checked when it is loaded, and the problems are listed by Excel row number, GD number, column and value. Nothing in the file is changed.
- Checks (level in brackets):
  - Not a number (must fix): a tax amount or the assessed import value that cannot be read as a number. The audit stays blocked, as before for the tax blocks; the import value column is now included.
  - Repeated GD item (check): the same GD number and item number on more than one row, named against the first row, so an item is not counted twice without notice.
  - No GD number (check): the rows that are left out, now listed by row number (before, only their count was shown).
  - GD details differ (check): rows of one GD with a different GD date, NTN or importer name (case and extra spaces are ignored).
  - Unusual GD number (check): a GD number written unlike the others, when at least 80% of the file shares one pattern.
  - No item number (check): item number blank, so repeats cannot be checked for that row.
  - GD date not readable (check): blank or unreadable GD date, when the GD number carries no date either (such rows fall out of a fiscal-year or date selection).
  - GD date out of range (check): before 2000 or later than today.
  - HS code not valid (check): Assessed, Declared or HS_Code that cannot be read as 0000.0000 (zeros lost by Excel are fine). A column blank in every row is not checked.
  - No import value (check): assessed import value blank or 0. Negative amount (check): a tax amount or import value below 0.
  - Value not a number (check): quantity, unit price or exchange rate that cannot be read, so the audit takes it as 0.
  - No paid amounts (check): every Paid cell of the row blank.
  - Statutory not Paid + Exempted (check): the existing reconciliation, now listed row by row and levy by levy.
  - Number stored as text (for information): see the fix below.
- **Blank tax cells** are still read as 0 (the audit needs a number), but the Checks section now says, column by column, how many are blank and in which rows, instead of one overall count.
- **Download the list (CSV, opens in Excel)** gives every problem, one line each. The card shows the first 500.
- **Fix: numbers typed as text in the value columns.** Assessed/Declared import value, Quantity, Unit_Price, Exchange_Rate and Assessed value (F.C) typed as text (for example `1,250,000` or `Rs 1,250,000`) were taken as 0 by the audit, while the import value total on step 2 read them correctly. They are now read as numbers by the same rule as the tax amounts. In a test file one such row had turned a no-change valuation into a negative evasion of Rs 48,728; it now comes out as 0. Text that still cannot be read in the import value column blocks the audit; in the other value columns it is flagged.
- `isoDay` (GD date reading) moved from `index.html` into `audit-core.js` unchanged, so the checks and the fiscal-year filter read dates the same way. `audit-core.js` also has `normalizeHS`, the same rule as `AuditEngine.normalizeHS` (a test keeps them in step).
- Tests: `tests/data-checks.test.js`, run with `node --test` in the repository folder (Node 18 or later).
- Not done yet: leaving flagged rows out of the audit (quarantine). Rows are only reported for now, because leaving rows out changes the figures and the saved selections.






## Prepared By line and sheet protection
- Text: "Prepared By: Yusr Audit Workbench by Ali Rao | Appraising Officer | muhammadalicustoms@gmail.com" (small italic, Rao in blue).
- Summary sheets (per audit, subset, Consolidated): a merged row right after the main table (after the Total / by-subset Total), before Notes, within the table width.
- GD Wise Summary sheets (single, GDW, Consol.): a row right after the total row, and in the print footer of every page (centre), with the file name on the left and Page &P of &N | date on the right.
- Print Summary: the same line after the summary table, before Notes; on the GD page after the table and in the page footer of every landscape page.
- These sheets are protected: only the brand row and the Prepared By row are locked; all other cells are unlocked; formatting, column/row resize, select, sort and autofilter allowed. Password: constant SHEET_PW in index.html (see README). Not on the Notice or Observation, and Working sheets are not protected.

## Rao aligned with the table
- On every summary-type sheet the brand row now stays inside the table's width. The table's last column is split into a wide part and a narrow 5.5 part; table cells span both (merged), and Rao sits in the narrow part, flush with the table's right edge. Print areas end at the table edge.
- Long note lines on the Summary (e.g. "Highlighted rows ...") now wrap with a taller row instead of being cut off.

## GD Wise Summary for every audit and subset; Summary sheets restyled
- A single all-items audit now gets a **GD Wise Summary** sheet, and every subset gets **<subset> GDW**, placed right after its Summary sheet. It lists only that audit's/subset's GDs with a differential: Sr. No, GD No, Importer Name, Paid Total, Audited Total, Evaded Total, with a total row equal to that Summary's evaded total. Landscape A4, 1 page wide, header row repeated, brand row with Rao in the blue box, footer.
- The importer-wise and GD-wise differential tables moved off the Summary sheet onto **GD Wise Differential** / **<subset> GDD** (formulas rebased), so each Summary is a clean portrait page in the same format as the Consolidated Summary (fonts, borders, section fills, widths 34/12/20/20/20). The GDW totals are formulas into the GDD sheet, or values if it is excluded.
- These sheets go with the Summary option in the download dialog. Print Summary for a single audit adds the landscape GD-wise Summary page; the importer-wise table prints on its own landscape page.

## Download choices, GD-wise Summary, subset sheet names
- **Download audit workbook** now asks which sheets to keep. The original sheet(s) are always kept (shown ticked and locked). With subsets: **Subset Summary sheets** (on), **Subset Working sheets** (off), **Consolidated** (on). Without subsets: **Summary of Audit** and **Audit Working** (both on). The choice is remembered for the session and saved in autosave / `.yusr`. A formula pointing at a sheet you leave out is replaced by its worked-out value, so no formula refers to a missing sheet.
- **Consol. GD Wise Summary**: a new sheet right after the Consolidated Summary, part of the **Consolidated** option. Columns are Sr. No (from 1), GD No, Importer Name, Paid Total, Audited Total and Evaded Total, with a total row. It lists every GD with a differential in the ticked subsets, and a GD found in several subsets appears once with its figures added up. Paid and Audited Totals are live formulas over the subset Summary sheets, and Evaded = Audited - Paid. The total equals the consolidated evaded figure. It prints A4 landscape, fit to one page wide, with the header row repeated on every page; the Consolidated Summary stays portrait.
- **Print Summary**: when subsets are ticked, a landscape page (CSS named page `gdland`) with the same consolidated GD-wise Summary is added after the summary.
- **Subset sheet name and description**: each row in the consolidation table has an editable sheet name and an optional short description. The name is checked: at most 31 characters, none of `[ ] : * ? / \`, and different from every other sheet. By default it is the auto name. The Working sheet takes the same name plus ` WS`. The description appears under the heading of that subset's Summary sheet, and in the Consolidated Summary by-subset rows when it fits. Both are saved.
- **Step 4 layout**: the consolidation table has been regrouped (Use | Subset and period | Sheet name & description | Figures | Remove) and wraps, so Remove stays inside the card at 1024-1366 px.
- **Preview branding**: "Yusr Audit Workbench by Ali" and the blue **Rao** box now show in one cell.

## Saving your work (autosave, resume, saved audits, project file)
- **Autosave**: after every edit, tick, step or subset change the whole session (uploaded workbook, sheet, removed columns, scope selections, levy settings and rates, subsets, documents form, current step) is saved in this browser's IndexedDB. Nothing leaves the browser.
- **Resume prompt** on reload: importer, period, file and last-saved date/time, with **Resume** / **Start fresh**.
- **Saved audits** list on step 1, one per importer + period: Open, Rename, Delete.
- **Save Project** downloads one `.yusr` file (JSON, `format: yusr-audit-project`, `version: 1`, workbook embedded); **Open Project** restores it fully on any computer and saves it to that browser too.
- Restored audits give byte-for-byte the same workbook figures (tested: refresh and project round trip).

## Consolidation refinements (subset period, no duplicates, zero-rate warning)
- Fiscal years: checkbox list, any combination (FY 2021-22 + FY 2023-24); custom From/To still available.
- Auto label always states the time basis then the audit type: `FY 2025-26`, `FY 2021-22 to FY 2023-24` (consecutive), `FY 2021-22, FY 2023-24` (non-consecutive), `01-Jan-2025 to 31-Dec-2025`, `All dates (06-Oct-2021 to 02-Apr-2026)`, `Selected items (N) · <FY or actual date span>`.
- Period stored separately; new **Period** column next to **Subset** in Consol. GD Wise Differential, Consolidated Working Sheet and the on-screen list.
- After Add to consolidation the button reads **Already in consolidation** (disabled) until the item set or settings change.
- **Skip items already consolidated** (default on) removes items already in a ticked subset from the new selection; scope count shows how many. Overlap warning kept as backstop.
- Classification: warning when a levy rate for the audited HS code is 0% while that levy was paid (e.g. RD 0% turning RD paid into large negative evasion).

1. **Statutory rates on the statutory base** (audit-engine.js ~L120-136). The statutory rate is now statutory amount / (value + statutory CD/ACD/RD, plus statutory ST/AST for IT). Previously it divided by the paid base, which inflated ST/AST/IT/GST rates whenever CD/RD was exempted. The same change applies to the Excel formulas. The paid rate is unchanged.
2. **Missing Statutory column for a denied levy** (audit-engine.js ~L195-199). The levy is now audited at the paid rate and a warning is shown, instead of being charged at 0% (which produced a negative "evasion").
3. **GST rate** (audit-engine.js ~L230-237). The GST rate now uses the ST statutory rate only when that column exists. Before, when another audit aspect was ticked and the ST Statutory column was missing, the rate came out as **0%**; this was found while testing. When there is no column it falls back to 18% and shows a warning.
4. **Number parsing** (audit-core.js L17-28). Values like `(x)` are now read as -x, and Rs/PKR, commas and spaces are stripped. Any cell that still can't be read is listed with its address (audit-core.js ~L239-242). The audit build is blocked with a clear message until it's fixed (audit-engine.js ~L36-39).
5. **No-change valuation** (audit-engine.js ~L149-172). Value F.C, insurance, landing charges and Audited Value F.C are no longer rounded. Only the rupee results are rounded, so leaving the audited price blank now reproduces the assessed value exactly.
6. **Heading row** (audit-core.js L71-85). The heading row must now contain a GD-number heading and at least 2 "Item id" headings.
7. **Warnings are visible**. They appear on the review step (index.html L1443) and as "Warning:" notes in the Summary of Audit sheet (audit-engine.js L616).

The GST retail-price base (value + CD + ACD + RD + IT) is unchanged, as confirmed by the user.

## Classification: concession only for importers who claimed at assessment
- New optional input per levy in "Concession rate if claimed" mode: *Statutory rate % at audited HS (non-claimers)*. Items that did not claim pay this rate; left blank, the old behaviour (each item's own statutory rate) is kept. Shown as an input column "`<levy>` statutory rate at audited HS" in Audit Working.
- "Claimed" now also needs the paid rate to be below the statutory rate (not just Exempted > 0). Before, a CD-only claim made ST look claimed, because the lower CD lowers the ST base and leaves an ST Exempted amount above zero.

## Classification: who gets the concession rate (per item / per importer)
- New select "Concession rate given to" in the Classification panel: **Per item** (default: only the items that claimed, levy by levy) or **Per importer**. With Per importer, if an importer claimed the exemption on a levy for any item, all its items under the **same Assessed HS code** get the concession rate for that levy; its items under other HS codes are judged on their own group.
- Importer = NTN column (Importer_Name if there is no NTN); HS = Assessed_Hs_Code. If either is missing, it falls back to Per item and shows a warning.
- Audit Working gets helper columns "`<levy>` claimed (item)" (1/0) and, with Per importer, "`<levy>` claimed (importer + HS code)" = COUNTIFS over importer, HS code and the item flag. The audited rate uses that flag.
- The Summary of Audit sheet shows a "Concession given to" row.

## HS code and importer normalisation (for grouping and display)
- `normalizeHS()`: Pakistan HS codes are 8 digits as 0000.0000, and leading and trailing zeros are restored, never trimmed (8419.899 -> 8419.8990, 401.1 -> 0401.1000, 84198990 -> 8419.8990, 8419.89.90 -> 8419.8990). Seven bare digits are assumed to have lost a leading zero (4011000 -> 0401.1000). Codes that cannot be made into 4+4 digits are kept as they are and listed in a warning.
- Audit Working gets "Assessed HS (normalised)" (text) whenever Classification is on. The audited HS code in the Summary is normalised too. The original data columns are not touched.
- Importer key per row: the NTN if present, otherwise the Importer_Name.
  - NTN is kept as text, so leading zeros stay. Spaces and dashes are removed and case is ignored. NTN cells that Excel stored as numbers are listed in a warning.
  - Importer_Name is trimmed, inner spaces are collapsed and case is ignored.
  - Shown as "Importer (normalised)" when the concession is given per importer.
- Per-importer grouping uses SUMPRODUCT exact matches on these two text columns. COUNTIFS was not used because it would treat 01234567 and 1234567 as the same number.
- The importer-wise Summary block now uses the same key in JS and Excel.

## GST (Third Schedule) per the audit formula
- GST rate = the rate at which ST was paid on the item: paid ST / (value + paid CD + ACD + RD). Items that paid no ST get 0% and no GST is due on them (differential 0); a warning gives their count.
- Retail price base now also includes every other paid head (FED, surcharge, penalty, service charge, ...) except ST, AST and GST.
- "General Sales Tax" headings are now recognised as GST, so GST paid is subtracted when that column exists.
- A negative GST result (paid ST + AST + GST above the GST worked out) counts as 0: audited GST is never below GST paid.

## FED and Anti-Dumping Duty
- Federal Excise Duty (FED) is now an audited levy (charged on the assessed import value only, no CD/ACD/RD in its base) and is part of the ST and AST base (value + CD + ACD + RD + FED), so also of the IT base. The GST paid-rate base includes FED too.
- Anti-Dumping Duty (ADD) headings ("Anti Dumping Duty", "ADD") are recognised as their own head. ADD is now an audited levy charged on the assessed import value only (valuation, classification and exemption affect it like FED; ADD card and "not due" tick box added). ADD stays out of the ST/AST/IT base and of the GST retail-price base.
- FED card added to the classification and exemption options.


## Negative differences (valuation, classification, exemption)

- When a levy is audited below what was paid, the review step lists every such item and levy (row, GD, item, importer, levy, amount) highlighted, and asks what to do: (a) set to 0, (b) keep negative and include in the totals, (c) keep negative on the item row but leave out of the totals. Nothing is preselected; the download stays disabled until a choice is made.
- In Excel: (a) the levy differential is `MAX(0, audited - paid)`; (b) it is `audited - paid`; (c) a "differential (calculated)" column keeps the negative and the "differential (counted)" column is `MAX(0, calculated)`, which all totals use. Negative cells are highlighted by conditional formatting.
- The Summary of Audit states the choice, the number of negative item levies and their sum (formulas). GST is still always clamped at 0.

## Evasion rows highlighted

- On the Audit Working sheet every item whose Total Evaded is above 0 has its whole row filled a soft pale yellow (FFF9C4) and its Total Evaded cell in bold dark red (8B0000), by a formula-based conditional format (`$<Total Evaded>2>0`) so it stays live. Total Evaded already uses the counted differences, so the set-to-0 / exclude choices are respected. Red negative cells keep priority; the pale yellow beats the pink scope shading.
- The Summary of Audit has a legend line "Highlighted rows in Audit Working = evasion found" with the count (`COUNTIF(Total Evaded,">0")`).
- A single-file version of the page (audit-core.js and audit-engine.js inlined) is built by the test kit as `Yusr-Audit-Workbench-single-file.html`.

## Frozen heading

- The Audit Working heading row is frozen (`views: [{ state: 'frozen', ySplit: 1 }]`); no columns are frozen.

## Print Summary

- The Summary of Audit now puts the GD-wise table last (after the notes), so everything from the title through the importer-wise table, plus the notes, warnings, negatives and highlight legend, is one block at the top.
- Review step: a "Print Summary" button (disabled until the audit is worked out) prints that block, without the GD-wise table, from a print-only section: A4, portrait or landscape when the table is wide, borders, rows not split across pages, the importer-wise heading rows repeated on every page, and a footer with the tool name, file and date. Everything else on the page is hidden when printing.
- The downloaded Summary of Audit sheet has the same print area (A1 to the end of that block), A4, fit to one page wide, landscape when wide, with a footer (tool name, date, page x of y).

## Timeline subsets and consolidation

- Audit scope, GD date: a "Fiscal year" list (Pakistan FY, 1 Jul to 30 Jun, e.g. "FY 2024-25") showing only the fiscal years found in the file, with item counts; picking one fills From/To. "Custom range" keeps free From/To dates.
- GD dates are read from GD_Date (also GDate, Date of GD, GD Filing Date): Excel dates, serial numbers, ISO text and dd-mm-yyyy, dd/mm/yyyy, dd.mm.yyyy, dd-Mon-yyyy text. When the column is missing or a cell is blank, the date at the end of the GD number is used (KPAF-HC-54391-20-02-2026 -> 20-Feb-2026).
- Review step and preview: "Add to consolidation" saves the worked-out audit as a subset with a label (suggested, e.g. "FY 2024-25 GST", editable). Each subset keeps its own settings (aspects, rates, uplift, HS code, negative-difference choice), so each fiscal year can use its own rates. The scope step also has a tick box to add the subset automatically when the audit is worked out.
- A list of saved subsets (items, evasion rows, evaded amount) with an Include tick box and Remove. Subsets are cleared when another file or sheet is loaded.
- If an item is in more than one ticked subset, a warning lists them; the download is refused until a subset is unticked or "Count them anyway" is ticked.
- Download with ticked subsets: for each subset "W<n> <label>" (Audit Working) and "S<n> <label>" (Summary of Audit), names cleaned and cut to 31 characters, plus:
  - "Consol. GD Wise Differential" (Excel limits sheet names to 31 characters; the full title is in A1): every subset's GD-wise rows with a Subset / FY column, levy columns joined across subsets, a subtotal per subset and a grand total. Cells are live formulas pointing at each subset's Summary sheet.
  - "Consolidated Working Sheet": only the evasion rows (Total Evaded above 0) of every subset, with Subset / FY, source sheet and row, the original data, and the calculated columns as live links to the subset's working sheet; pale yellow rows, Total Evaded bold dark red, heading row frozen, filter and a Total Evaded total.
- With no ticked subsets the download is exactly as before. Print Summary still prints the audit currently shown.

## Documents (Audit Notice, Audit Observation)

- New file `audit-docs.js` (no library: it writes the Word XML and zips it itself, so it works offline). The review step has a "Documents" panel with a form (importer, NTN, address, issue, goods, declared/correct PCT, letter numbers and dates, signatories, reply details). The form is kept in this browser's localStorage only. Two buttons make editable .docx files:
  - Audit Notice u/s 26A: no amount anywhere; paras 02, 03 (standard wording per issue, or your own), 04 documents request; Annexure (Sr, GD Number, PCT heading, Description, Import Value, total) of every item of the GDs with a differential.
  - Audit Observation: replied or no-reply wording (with an optional extension-request line), the finding with Rs. X/-, and the seven-day pay-or-respond para.
- Figures come from the audit shown, or from the ticked subsets when consolidating. GD amounts are rounded to the rupee per levy; only GDs with a differential are listed. NTN and HS codes stay as text; amounts have commas; dates are dd.mm.yyyy.
- `AuditEngine.build` also returns `docItems` (in-scope items with per-levy paid, payable and rates) for this. The builders are listed in `AuditDocs.BUILDERS`, so another document (e.g. a Contravention Report, not built yet) can be added later.

## Subset downloads, document picker, branding
- Subset downloads: each ticked subset now gets only its Summary sheet ("Summary <label>"). Its Audit Working sheet is used to work out the figures and then dropped, and any formula that pointed at it is replaced by its value. With consolidation the file also holds a new **Consolidated Summary** (levy-wise, live sums of the subset Summaries, same print setup), Consol. GD Wise Differential and Consolidated Working Sheet. Sheet names are unique and at most 31 characters.
- Documents: the panel stays hidden until you click "Prepare Audit Notice" or "Prepare Audit Observation". Each shows the shared case fields plus that document's own fields and button. Entries are still saved in the browser.
- Branding on Summary of Audit and Consolidated Summary: "Yusr Audit Workbench by Ali" with a blue "Rao" box next to the heading. Excel footer: "Yusr Audit Workbench by Ali **Rao** | file | Page x of y | printed date time". Print Summary has the same heading and footer, with page numbers at the bottom right. The Notice and Observation .docx files are not branded.

### Brand box fit
- "Rao" now sits alone in a narrow blue cell (white bold, centred, ~5.5 wide) at a spare column on the right of every summary-type sheet; "Yusr Audit Workbench by Ali" is merged and right-aligned up to it. Print area widened by that one column, so tables are not distorted.
- Print Summary and preview use a tight inline blue span (padding 0 4px, small radius).
- Excel footers can't carry a fill, so they keep the text with "Rao" in blue.

## GD Wise Summary preview tab and Print GD Wise Summary
- Preview now has a "GD Wise Summary" tab (Sr. No, GD No, Importer Name, Paid/Audited/Evaded Total, total row, Prepared By line, Rao in blue box). When ticked subsets exist, the consolidated GD-wise summary is shown below.
- New "Print GD Wise Summary" button next to Print Summary: prints only the GD-wise summary on A4 landscape, columns fitted to page width, branding in header/footer, Prepared By line after the table and in the page footer.
- The GD-wise total row prints once at the end (no longer repeated on every page).
- Print fixes: page margins now print white (dark theme no longer bleeds into the margins) for Print Summary and Print GD Wise Summary; Print GD Wise Summary puts the brand line and Prepared By line in the page margin footer so they never overlap table rows; extra bottom space reserved in Print Summary.
- Print fit fix: printed pages no longer force A4 (they follow the paper chosen in the print dialog, still landscape for GD-wise), all print offsets/margins on the page wrapper reset, GD-wise and importer-wise tables use table-layout fixed, width 100%, box-sizing and percentage column widths; Importer Name wraps. Fixes Sr. No column / title being cut off on the left when printing on a real printer.
