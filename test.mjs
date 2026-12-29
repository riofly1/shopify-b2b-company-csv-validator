import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  canonicalizeTaxId,
  isValidAustralianAbn,
  parseCsv,
  validateMigrationRecords
} from "./validator.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sampleCsv = fs.readFileSync(path.join(__dirname, "sample-wholesale-migration.csv"), "utf8");
const { records } = parseCsv(sampleCsv);
const results = validateMigrationRecords(records);

// 1. Germany spurious zoneCode ("BE") stripped automatically without blocking import
assert.equal(results[0].normalizedCountryCode, "DE");
assert.equal(results[0].normalizedZoneCode, "");
assert.equal(results[0].recommendedAction, "CREATE_NEW_COMPANY_AND_LOCATION");

// 2. Second buyer from Nordic Trade GmbH detected as multi-buyer merge into Line 2
assert.equal(results[1].recommendedAction, "ADD_CONTACT_TO_EXISTING_COMPANY_LINE_2");
assert.equal(results[1].canonicalTaxId, "DE123456789");

// 3. Greece ISO "GR" + "GR094014201" normalized to VIES "EL094014201"
assert.equal(canonicalizeTaxId("GR", "GR094014201"), "EL094014201");
assert.equal(results[2].canonicalTaxId, "EL094014201");
assert.equal(results[2].recommendedAction, "CREATE_NEW_COMPANY_AND_LOCATION");

// 4. Australian ABN Modulus-89 checksum pass & fail
assert.equal(isValidAustralianAbn("51 824 753 556"), true);
assert.equal(isValidAustralianAbn("51 824 753 557"), false);
assert.equal(results[3].recommendedAction, "CREATE_NEW_COMPANY_AND_LOCATION");
assert.equal(results[4].recommendedAction, "FIX_BEFORE_IMPORT");

// 5. US missing mandatory ISO zoneCode caught before GraphQL companyLocationAssignAddress fails
assert.equal(results[5].recommendedAction, "FIX_BEFORE_IMPORT");
assert.ok(results[5].errors.some((e) => e.includes("zone_code for US")));

// 6. Northern Ireland XI EU VAT protocol accepted cleanly
assert.equal(results[6].canonicalTaxId, "XI123456789");
assert.equal(results[6].recommendedAction, "CREATE_NEW_COMPANY_AND_LOCATION");

console.log("ALL_TESTS_PASSED: 6/6 Shopify B2B Company CSV pre-flight assertions succeeded.");
