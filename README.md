# MTD for Income Tax: am I in?

Sole traders and landlords in the UK move to Making Tax Digital for Income Tax in 2026, 2027 or 2028 depending on their income, and most don't know which year is theirs: this checker tells you in a few questions.

**Use it free:** https://hmsk.life/tools/mtd-checker/

[![MTD for Income Tax: am I in?: screenshot](https://hmsk.life/assets/images/tools/mtd-checker.png)](https://hmsk.life/tools/mtd-checker/)

## What it does

- Asks up to five questions (self-employment or property income? an exemption? qualifying income over £50,000 in 2024-25, over £30,000 in 2025-26, over £20,000 in 2026-27?) and updates the result as you answer.
- Shows your start date: 6 April 2026, 6 April 2027, 6 April 2028, or not yet / not at all. "Not sure" answers give the earliest possible date and the latest one.
- Adds up qualifying income for you (self-employment turnover plus your share of property income, before expenses).
- Lists your next five deadlines: quarterly updates on 7 August, 7 November, 7 February and 7 May, and the tax return on 31 January, marking where late-update penalty points do not apply yet (2026-27).
- Creates a calendar file (.ics, RFC 5545) with those deadlines and an alert 7 days before each, in the browser. Nothing is sent to a server.
- English and German (`?lang=de`), answers in the URL hash so a result can be shared, kept in local storage on your device, print-friendly.

## Quick start

It is a static page with no build step and no dependencies.

```sh
python3 -m http.server 8080 --directory public   # then open http://localhost:8080
```

Or copy the `public/` folder to any web server. Site links (tool page, imprint, invoice tool, email signup) point to
`https://hmsk.life`; change `siteBase` in `public/config.js` for your own copy.

## Tests

The decision logic, the deadline schedule and the .ics generation live in `public/logic.js` (no DOM) and are tested
with Node's built-in test runner (Node 18+):

```sh
node --test tests/
```

The tests check every combination of answers against a separate decision table, the thresholds (strictly "over"),
the qualifying income sum (GOV.UK's own examples), the quarterly and tax return deadlines, penalty points from 2027-28,
the shareable hash, and .ics validity (CRLF, 75-octet line folding without splitting UTF-8 characters, alert offset).

## Sources

HMRC guidance on GOV.UK, checked 19 October 2026:
[Find out if and when you need to use MTD for Income Tax](https://www.gov.uk/guidance/find-out-if-and-when-you-need-to-use-making-tax-digital-for-income-tax) (updated 26 March 2026),
[Work out your qualifying income](https://www.gov.uk/guidance/work-out-your-qualifying-income-for-making-tax-digital-for-income-tax) (11 September 2026),
[Find out if you can get an exemption](https://www.gov.uk/guidance/find-out-if-you-can-get-an-exemption-from-making-tax-digital-for-income-tax) (28 May 2026),
[Send quarterly updates](https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/send-quarterly-updates) (16 October 2026),
[Sign up](https://www.gov.uk/guidance/sign-up-for-making-tax-digital-for-income-tax) (13 October 2026).

Not tax advice.

## License

MIT, see [LICENSE](LICENSE). Fonts: Newsreader and Public Sans (SIL Open Font License), in `public/fonts/`; the shared hmsk.life look is in `public/letterpress.css`.
