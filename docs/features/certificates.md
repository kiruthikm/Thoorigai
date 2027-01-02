# Certificate flow

1. An admin opens a student's certificate page and issues the certificate. Printing issues it first if needed.
2. The database issues it in one transaction (`issue_certificate`): it checks the fee is fully paid (HTTP 409 otherwise), allows one active certificate per student, even if the course has since been renamed, numbers it `TAI-<year>-nnnn` from a sequence, takes the student's name and course from the student record, and creates the verification record in the same step.
3. The certificate's QR code and link open its public credential page, `/verify/<code>`. It shows the student's full name, the course, the issue date, the credential ID and skills, and has an **Add to LinkedIn profile** button. See [public credential verification](public-verification.md).
4. **Correct** (admins): open the certificate, change any printed detail (name, course, duration, dates, skills, signatories, issue date) and choose **Save changes**. `PUT /api/certificates` calls `update_certificate`, which changes the same certificate: the number, the student, the enrolled course and the verification code stay, so a QR code already printed opens the corrected certificate. The public page is cleared at once and the old and new values go to the audit log. Nothing is written back to the student: the student page, the Certificates list and its sorting keep the name on the student record, and the list's search finds both names. Moderators can open and print an issued certificate but not change it, and a revoked one is locked for everyone.
5. **Revoke** (admins, with a reason) keeps the record, marks it revoked and makes its QR code stop verifying. The public page then shows "We couldn't verify this credential". A replacement can then be issued.

On screen the preview follows what is typed, but the printed copy of an issued certificate is always what is on record: with unsaved changes, **Save & Print** saves first. The issue page opens the existing certificate when the student already has an active one.

Bulk issue by batch is not implemented.

## Studios and wording

Every course belongs to a studio (**Learning**, **Product** or **Marketing**) and is either a course or an internship; both are chosen on the course form. Picking an internship category sets Product Studio and Internship.

|           | Course                                 | Internship                                |
| --------- | -------------------------------------- | ----------------------------------------- |
| Title     | Certificate of Completion              | Certificate of Internship                 |
| Sentence  | … completed the 3-month X Program at … | … completed a 4-week internship in X at … |
| Issuer    | ThoorigAI Infotech – Learning Studio   | ThoorigAI Infotech – Product Studio       |
| Signatory | Trainer                                | Internship Mentor                         |
| Number    | TAI-LS-2027-0001 (MS for Marketing)    | TAI-PS-2027-0001                          |

One sequence numbers all three studios. The issue page prefills the printed name (the course's **Name on certificate**, or its name) and the duration (from the course length); both can be changed, and an empty duration is left out. The student name comes from the student record when the certificate is issued.

The certificate stores its studio, type, printed name and duration when it is issued, so changing a course never rewrites one. Certificates issued before studios have none of these and are drawn as they always were: no studio line, "at ThoorigAI Infotech LLP", and numbers without a studio code.

### The length and the dates

A certificate must not print a length that its own dates contradict, such as "4-week" from 18 December to 2 January. The rules are in `lib/certificate-length.ts`.

- **A new certificate** starts with the course length while the dates fit it. When they do not, it starts with what the dates show ("2-week"), and the form says so. When a hold or holidays made the course run longer, the length is left out instead; an end date someone set by hand counts as the real length. The field follows the dates until someone types in it.
- **A warning** under **Duration** appears when the length typed, or the one on an issued certificate, does not fit the dates. It offers the length the dates show, or to leave it out. Saving is not blocked.
- **A few days either way fit:** up to 4 or 5 days shorter, because a course ends on its last class day before a weekend or holiday, and up to 6 days longer (4 under four weeks). From about two months, a tenth of the length.
- A length that cannot be read, such as "Weekend batch", is never questioned, and nothing changes an issued certificate by itself.

## How the certificate looks

The certificate is drawn live from one component, `CertificateArtwork`, so a design change reaches every certificate at once, including ones issued earlier. Nothing about the design is stored in the database. The same component is used by the admin print page, the public `/verify/<code>` page and the PDF download. It is a 620 x 877 px design (A4 portrait); printing scales it by 1.28 to fill the page.

- **Colour:** coloured shards run off all four corners and down both sides (`CertificateBackdrop.tsx`). They use one hue wheel taken from the logo's rainbow, mirrored left and right. Navy is for text and gold for lines; the seal is gold foil on navy.
- **Type:** Playfair Display for the title and the name, EB Garamond for the running text, Great Vibes for "This is to certify that", Poppins for labels and names. All four are local files in `public/fonts` (licences in `public/fonts/licenses`), loaded by `modules/certificates/fonts.ts` only on pages that show a certificate.
- **Logo:** `public/thoorigai-logo-colour.webp`, the full-colour logo with its own "Colour your future" line on a transparent background. It is used on the certificate only; the rest of the app keeps `/thoorigai-logo.webp`.
- **Seal:** the company stamp's wording and layout on a gold foil seal (`CertificateFoilSeal.tsx`): a serrated gold edge, a navy enamel disc, the company name over the top and the town and PIN under the bottom in gold, a star at each side and the address in the middle. It is pressed on straight, 128 px wide, with a soft shadow. The wording is `SEAL_TEXT` in `CertificateSeal.tsx`, which is the company's purple stamp drawn as vector; that stamp is no longer on the certificate and is still used on the attendance log sheet. The company name comes from the brand. The town, PIN and address lines are copied from the physical stamp, so edit `SEAL_TEXT` if the stamp changes.
- **Bottom row:** certificate number on the left, date of issue on the right, the verification QR in the middle. The QR is drawn straight on the paper: dark navy on a transparent background, 288 px shown at 72 (`modules/certificates/qr.ts`, used by both places that make it). Do not give it a white background again; it blends in on purpose.
- **Signatures:** the signatories' images sit on the plain paper. They are transparent PNGs, so there is no box behind them.
- **Long content:** `certificateDensity` estimates how many lines the name, course and skills need and sets `data-density` to 0 (roomy) to 3 (tight). Level 1 trims only the sentence, box and skills; levels 2 and 3 also shrink the title, logo and name. The levels are CSS in `app/globals.css`, under `.ttk-certificate[data-density=...]`.

Two things to keep in mind when changing it:

- **The PDF is made by html-to-image**, which copies an element's computed styles but not CSS rules onto SVG children. Give SVG shapes and text their colour, width and size as attributes, as `CertificateFoilSeal.tsx` does; a class-styled seal came out as a black disc. Only the typeface comes from CSS, because next/font gives the font a generated name.
- **Two certificates are on the page at once** (the preview and the print copy), so every SVG `id` comes from `useId`. Duplicate ids make a hidden copy's gradients or text paths fail to draw.

The tests are `tests/components/CertificateArtwork.test.tsx` and `tests/certificate-qr.test.ts`, plus the end-to-end checks in `tests/credential-pages.spec.ts`.
