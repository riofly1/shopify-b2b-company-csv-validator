# `shopify-b2b-company-csv-validator`

Zero-dependency Node.js CLI and ES module to pre-validate legacy wholesale customer CSVs **before** importing or provisioning native Shopify B2B `Company`, `CompanyLocation`, and `CompanyContact` records via Admin GraphQL (`2026-10`) or CSV migration tools.

Prefer an instant browser UI with zero setup? Use the free client-side version (`connect-src 'none'`, zero data leaves your browser):  
**https://toviarc.com/tools/vat-tax-id-checker**

---

## Why This Exists (4 Native Shopify B2B Provisioning Traps)

When migrating wholesale customers from legacy customer-tag apps, Magento, WooCommerce, or NetSuite into native Shopify B2B `Companies` (now supported on Shopify Basic, Grow, Advanced, and Plus), bulk scripts frequently fail halfway through due to four undocumented or strict field rules:

1. **Shopify `CompanyAddressInput.zoneCode` 13-Country Subdivision Strictness**:
   - Shopify **requires** short ISO province/state codes (`zoneCode`, e.g., `CA`, `NY`, `ON`, `NSW`) for 13 countries (`AE, AU, BR, CA, CN, ES, IE, IN, IT, JP, MX, MY, US`). Passing a blank value or full state name (`"California"`) causes `companyLocationAssignAddress` to fail—often leaving a `(No address)` `CompanyLocation` that later blocks B2B `draftOrderCreate` invoice checkouts with `Missing shipping address`.
   - Conversely, passing leftover region strings for countries where Shopify does not use subdivision codes (`DE, FR, NL, GB, DK, SE`, etc.) triggers GraphQL address validation errors. This tool strips spurious `zoneCode` values for those countries automatically.
2. **Greece (`GR -> EL`) & Northern Ireland (`XI`) EU VIES Prefix Mismatches**:
   - Shopify address dropdowns use ISO-3166 country code `GR` for Greece, whereas EU VIES and `CompanyLocation.taxSettings.taxRegistrationId` require `EL` (`EL094014201`). Northern Ireland intra-EU B2B goods buyers require `XI` rather than `GB`.
3. **Mathematical Checksum & Tax ID Format Errors**:
   - Verifies 11-digit Australian Business Numbers (`ABN`) against the official ATO **Modulus-89** formula, plus EU/XI VAT syntax, 9-digit US EIN, UK HMRC VAT (`9/12`-digit or `GD/HA`), and Canada CRA `BN / RT0001` GST/HST formats.
4. **Multi-Buyer Duplicate `Company` Detection**:
   - Flags rows sharing the same canonical Tax/VAT ID, corporate email domain (excluding free webmail domains like `gmail.com`), or normalized company name so second buyers are attached as `CompanyContacts` to an existing `Company` rather than creating duplicate `Company` profiles that split order history or overwrite `Net 30` payment terms.

---

## Quick Start (Zero Dependencies, Node `>= 18`)

```bash
git clone https://github.com/riofly1/shopify-b2b-company-csv-validator.git
cd shopify-b2b-company-csv-validator

# Run built-in test suite
npm test

# Run against the included sample migration CSV
node validator.mjs ./sample-wholesale-migration.csv --out ./normalized-report.csv
```

### Expected CSV Columns (case-insensitive)
- `company_name` (or `company`)
- `email` (or `contact_email`)
- `country_code` (or `country`, 2-letter ISO code or `XI`)
- `zone_code` (or `province_code` / `state`)
- `address1` (or `street`), `city`, `zip` (or `postal_code`)
- `tax_id` (or `vat_id`)

---

## Programmatic Usage (ES Module)

```js
import {
  canonicalizeTaxId,
  isValidAustralianAbn,
  validateCompanyLocationAddress,
  validateMigrationRecords,
  parseCsv
} from "./validator.mjs";

console.log(canonicalizeTaxId("GR", "GR094014201")); // "EL094014201"
console.log(isValidAustralianAbn("51 824 753 556")); // true
```

---

## Related Shopify B2B Engineering Guides

- [Native Shopify B2B `CompanyLocation` + Sufio EU 0% VAT Invoice Field Contract & 2 Caveats](https://toviarc.com/blog/shopify-b2b-sufio-eu-vat-invoice-setup)
- [Migrating from Legacy Theme-Tag Wholesale Apps to 2026 Native Shopify B2B `Companies` (8-Step Zero-Residue Checklist)](https://toviarc.com/blog/migrate-legacy-wholesale-pricing-tags-to-native-shopify-b2b-companies)
- [Troubleshooting 0% Intra-EU B2B VAT Reverse Charge (`EL` & `XI` Rules)](https://toviarc.com/blog/shopify-eu-b2b-vat-reverse-charge-troubleshooting)

### Maintainer Note
Maintained by **Tovi Labs**. If you also need ongoing storefront wholesale application staging on Shopify (keeping unapproved leads outside `Customers`, private R2 PDF/HEIC tax certificate storage, and 1-click multi-buyer routing into existing `Companies`), see [Tovi Wholesale Registration](https://apps.shopify.com/b2b-wholesale-onboarding) ($0 on Partner Dev Stores).

## License
MIT
