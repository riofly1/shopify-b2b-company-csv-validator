#!/usr/bin/env node
/**
 * shopify-b2b-company-csv-validator
 * Zero-dependency pre-flight validator & normalizer for Shopify B2B Company / CompanyLocation CSV migrations.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EU_VAT_PREFIX_COUNTRIES = new Set([
  "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI",
  "FR", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT",
  "NL", "PL", "PT", "RO", "SE", "SI", "SK", "XI"
]);

export const COUNTRIES_REQUIRING_ZONECODE = new Set([
  "AE", "AU", "BR", "CA", "CN", "ES", "IE", "IN", "IT", "JP", "MX", "MY", "US"
]);

export const COUNTRIES_REJECTING_ZONECODE = new Set([
  "AT", "BE", "CZ", "DE", "DK", "EE", "FI", "FR", "GB", "GR",
  "HR", "HU", "LT", "LU", "LV", "NL", "NO", "PL", "PT", "SE", "SG", "SI", "SK", "XI"
]);

export const COUNTRIES_WITHOUT_POSTAL_CODE = new Set([
  "AE", "AG", "AO", "AW", "BF", "BI", "BJ", "BM", "BO", "BS", "BW",
  "BZ", "CD", "CF", "CG", "CI", "CK", "CM", "CW", "DJ", "DM", "ER", "FJ",
  "GD", "GH", "GM", "GQ", "GY", "HK", "IE", "JM", "KE", "KI", "KM", "KN",
  "KP", "LC", "ML", "MO", "MR", "MW", "NA", "NR", "NU", "PA", "QA", "RW",
  "SB", "SC", "SL", "SR", "ST", "SY", "TF", "TG", "TK", "TL", "TO", "TT",
  "TV", "TZ", "UG", "VU", "WS", "YE", "ZW"
]);

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "outlook.com", "hotmail.com",
  "icloud.com", "aol.com", "proton.me", "protonmail.com", "live.com", "msn.com"
]);

export function canonicalizeTaxId(countryCode, raw) {
  if (!raw) return "";
  const cleaned = String(raw).replace(/[\s\-.]/g, "").toUpperCase();
  if (!cleaned) return "";
  const cc = String(countryCode || "").trim().toUpperCase();
  if (cc === "GR") {
    if (cleaned.startsWith("EL")) return cleaned.slice(0, 48);
    if (cleaned.startsWith("GR")) return ("EL" + cleaned.slice(2)).slice(0, 48);
    return ("EL" + cleaned).slice(0, 48);
  }
  if (EU_VAT_PREFIX_COUNTRIES.has(cc)) {
    return (cleaned.startsWith(cc) ? cleaned : cc + cleaned).slice(0, 48);
  }
  if (cc === "GB") {
    return (cleaned.startsWith("GB") ? cleaned : "GB" + cleaned).slice(0, 48);
  }
  return cleaned.slice(0, 48);
}

export function isValidAustralianAbn(raw) {
  const digits = String(raw || "").replace(/[\s\-.]/g, "");
  if (!/^\d{11}$/.test(digits)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  let sum = 0;
  for (let i = 0; i < 11; i += 1) {
    const d = Number(digits[i]);
    sum += (i === 0 ? d - 1 : d) * weights[i];
  }
  return sum > 0 && sum % 89 === 0;
}

export function validateTaxId(countryCode, rawTaxId) {
  const cc = String(countryCode || "").trim().toUpperCase();
  const raw = String(rawTaxId || "").trim();
  if (!raw) {
    return { status: "EMPTY", canonicalTaxId: "", note: "No tax ID provided" };
  }
  const canonical = canonicalizeTaxId(cc, raw);

  if (EU_VAT_PREFIX_COUNTRIES.has(cc)) {
    const prefix = cc === "GR" ? "EL" : cc;
    const ok = canonical.startsWith(prefix) && /^[A-Z]{2}[A-Z0-9]{6,12}$/.test(canonical);
    const grNote = cc === "GR" && raw.toUpperCase().startsWith("GR")
      ? " (normalized ISO GR -> VIES EL prefix)"
      : "";
    return {
      status: ok ? "VALID" : "INVALID_TAX_ID",
      canonicalTaxId: canonical,
      note: ok
        ? `Valid EU/XI VAT syntax${grNote}`
        : `Expected ${prefix} + 6-12 alphanumeric chars`
    };
  }

  if (cc === "AU") {
    const ok = isValidAustralianAbn(raw);
    return {
      status: ok ? "VALID" : "INVALID_TAX_ID",
      canonicalTaxId: canonical,
      note: ok ? "Passed ATO ABN Modulus-89 checksum" : "Failed 11-digit Australian ABN Modulus-89 checksum"
    };
  }

  if (cc === "US") {
    const ok = /^\d{2}-?\d{7}$/.test(raw.replace(/\s+/g, ""));
    return {
      status: ok ? "VALID" : "INVALID_TAX_ID",
      canonicalTaxId: canonical,
      note: ok ? "Valid 9-digit US EIN syntax" : "Expected 9-digit US EIN (XX-XXXXXXX)"
    };
  }

  if (cc === "GB") {
    const body = canonical.startsWith("GB") ? canonical.slice(2) : canonical;
    if (canonical.startsWith("GBXI") || raw.toUpperCase().startsWith("XI")) {
      return {
        status: "INVALID_TAX_ID",
        canonicalTaxId: raw.toUpperCase().replace(/[\s\-.]/g, ""),
        note: "Northern Ireland XI VAT detected under country GB; use country_code XI for VIES intra-EU rules"
      };
    }
    const ok = /^(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/.test(body);
    return {
      status: ok ? "VALID" : "INVALID_TAX_ID",
      canonicalTaxId: canonical,
      note: ok ? "Valid HMRC UK VAT format" : "Expected 9/12-digit UK VAT or GD###/HA###"
    };
  }

  if (cc === "CA") {
    const ok = /^\d{9}(RT\d{4})?$/.test(canonical);
    return {
      status: ok ? "VALID" : "INVALID_TAX_ID",
      canonicalTaxId: canonical,
      note: ok ? "Valid Canada BN / GST-HST format" : "Expected 9-digit BN or 15-char RT0001 GST/HST"
    };
  }

  const genericOk = /^[A-Z0-9]{5,24}$/.test(canonical);
  return {
    status: genericOk ? "VALID" : "INVALID_TAX_ID",
    canonicalTaxId: canonical,
    note: genericOk ? "Generic alphanumeric tax ID accepted" : "Expected 5-24 alphanumeric characters"
  };
}

export function validateCompanyLocationAddress({ countryCode, zoneCode, address1, city, zip }) {
  const cc = String(countryCode || "").trim().toUpperCase();
  const rawZone = String(zoneCode || "").trim().toUpperCase();
  const errors = [];
  const warnings = [];
  let normalizedZoneCode = rawZone;

  if (!cc || !/^[A-Z]{2}$/.test(cc)) {
    errors.push("Missing or invalid 2-letter ISO country_code");
  }
  if (!String(address1 || "").trim()) {
    errors.push("Missing address1 (leaves CompanyLocation without default shipping address, blocking B2B draftOrder invoice checkout)");
  }
  if (!String(city || "").trim()) {
    errors.push("Missing city");
  }
  if (cc && !COUNTRIES_WITHOUT_POSTAL_CODE.has(cc) && !String(zip || "").trim()) {
    errors.push(`Missing postal/zip code for ${cc}`);
  }

  if (COUNTRIES_REQUIRING_ZONECODE.has(cc)) {
    if (!rawZone) {
      errors.push(`Missing required ISO province/state zone_code for ${cc} (Shopify CompanyAddressInput rejects blank zoneCode)`);
    } else if (!/^[A-Z0-9]{1,3}$/.test(rawZone)) {
      errors.push(`zone_code "${zoneCode}" for ${cc} looks like a full state name instead of short ISO subdivision code (e.g. CA, NY, NSW, ON)`);
    }
  } else if (COUNTRIES_REJECTING_ZONECODE.has(cc) && rawZone) {
    warnings.push(`Stripped zone_code "${rawZone}" for ${cc} (Shopify CompanyAddressInput does not use subdivision codes for ${cc})`);
    normalizedZoneCode = "";
  }

  return { normalizedCountryCode: cc, normalizedZoneCode, errors, warnings };
}

export function parseCsv(text) {
  const rows = [];
  let cur = "";
  let row = [];
  let inQuotes = false;
  const src = String(text || "").replace(/^\uFEFF/, "");

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cur);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cur = "";
    } else {
      cur += ch;
    }
  }
  row.push(cur);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  if (rows.length === 0) return { headers: [], records: [] };

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const records = rows.slice(1).map((cols, idx) => {
    const obj = { __line: idx + 2 };
    headers.forEach((h, colIdx) => {
      obj[h] = (cols[colIdx] || "").trim();
    });
    return obj;
  });
  return { headers, records };
}

export function validateMigrationRecords(records) {
  const seenByTaxId = new Map();
  const seenByDomain = new Map();
  const seenByCompanyName = new Map();

  return records.map((rec) => {
    const companyName = rec.company_name || rec.company || "";
    const email = (rec.email || rec.contact_email || "").toLowerCase();
    const countryCode = rec.country_code || rec.country || "";
    const zoneCode = rec.zone_code || rec.province_code || rec.state || "";
    const rawTaxId = rec.tax_id || rec.vat_id || "";
    const address1 = rec.address1 || rec.street || "";
    const city = rec.city || "";
    const zip = rec.zip || rec.postal_code || "";

    const tax = validateTaxId(countryCode, rawTaxId);
    const addr = validateCompanyLocationAddress({ countryCode, zoneCode, address1, city, zip });

    const errors = [...addr.errors];
    const warnings = [...addr.warnings];
    if (!companyName.trim()) errors.push("Missing company_name");
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Missing or invalid buyer email");
    if (tax.status === "INVALID_TAX_ID") errors.push(tax.note);

    // 4-way multi-buyer duplicate Company detection
    let mergeTarget = null;
    const normName = companyName.toLowerCase().replace(/[^a-z0-9]/g, "");
    const domain = email.includes("@") ? email.split("@")[1] : "";

    if (tax.canonicalTaxId && tax.status === "VALID" && seenByTaxId.has(tax.canonicalTaxId)) {
      mergeTarget = { reason: `shared canonical tax_id (${tax.canonicalTaxId})`, firstLine: seenByTaxId.get(tax.canonicalTaxId) };
    } else if (domain && !FREE_EMAIL_DOMAINS.has(domain) && seenByDomain.has(domain)) {
      mergeTarget = { reason: `shared corporate email domain (@${domain})`, firstLine: seenByDomain.get(domain) };
    } else if (normName && seenByCompanyName.has(normName)) {
      mergeTarget = { reason: `matching normalized company_name`, firstLine: seenByCompanyName.get(normName) };
    }

    if (!mergeTarget) {
      if (tax.canonicalTaxId && tax.status === "VALID") seenByTaxId.set(tax.canonicalTaxId, rec.__line);
      if (domain && !FREE_EMAIL_DOMAINS.has(domain)) seenByDomain.set(domain, rec.__line);
      if (normName) seenByCompanyName.set(normName, rec.__line);
    } else {
      warnings.push(`Multi-buyer match with line ${mergeTarget.firstLine} via ${mergeTarget.reason} -> attach as CompanyContact to existing Company instead of creating duplicate Company`);
    }

    return {
      line: rec.__line,
      companyName,
      email,
      normalizedCountryCode: addr.normalizedCountryCode,
      normalizedZoneCode: addr.normalizedZoneCode,
      canonicalTaxId: tax.canonicalTaxId,
      taxStatus: tax.status,
      taxNote: tax.note,
      recommendedAction: errors.length > 0
        ? "FIX_BEFORE_IMPORT"
        : mergeTarget
          ? `ADD_CONTACT_TO_EXISTING_COMPANY_LINE_${mergeTarget.firstLine}`
          : "CREATE_NEW_COMPANY_AND_LOCATION",
      errors,
      warnings
    };
  });
}

function toCsvField(val) {
  const s = String(val ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// CLI execution
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    console.log("Usage: node validator.mjs <input.csv> [--out report.csv] [--json]");
    process.exit(0);
  }
  const inputPath = args[0];
  const outIdx = args.indexOf("--out");
  const outPath = outIdx !== -1 ? args[outIdx + 1] : null;
  const asJson = args.includes("--json");

  const rawCsv = fs.readFileSync(inputPath, "utf8");
  const { records } = parseCsv(rawCsv);
  const results = validateMigrationRecords(records);

  const summary = {
    totalRows: results.length,
    readyNewCompanies: results.filter((r) => r.recommendedAction === "CREATE_NEW_COMPANY_AND_LOCATION").length,
    multiBuyerMerges: results.filter((r) => r.recommendedAction.startsWith("ADD_CONTACT_TO_EXISTING_COMPANY")).length,
    rowsBlockingImport: results.filter((r) => r.recommendedAction === "FIX_BEFORE_IMPORT").length
  };

  if (asJson) {
    console.log(JSON.stringify({ summary, results }, null, 2));
  } else {
    console.log(`=== Shopify B2B Company & CompanyLocation CSV Pre-Flight Report ===`);
    console.log(`Total rows: ${summary.totalRows} | Create new Company: ${summary.readyNewCompanies} | Attach 2nd buyer to existing Company: ${summary.multiBuyerMerges} | Fix before import: ${summary.rowsBlockingImport}\n`);
    for (const r of results) {
      console.log(`[Line ${r.line}] ${r.companyName || "(no company)"} <${r.email}> -> ${r.recommendedAction}`);
      console.log(`  Country/Zone: ${r.normalizedCountryCode || "?"}${r.normalizedZoneCode ? "-" + r.normalizedZoneCode : ""} | Canonical Tax ID: ${r.canonicalTaxId || "(none)"} [${r.taxNote}]`);
      for (const err of r.errors) console.log(`  [ERROR] ${err}`);
      for (const warn of r.warnings) console.log(`  [WARN]  ${warn}`);
    }
  }

  if (outPath) {
    const outHeaders = ["line", "company_name", "email", "normalized_country_code", "normalized_zone_code", "canonical_tax_id", "recommended_action", "errors", "warnings"];
    const lines = [
      outHeaders.join(","),
      ...results.map((r) => [
        r.line, r.companyName, r.email, r.normalizedCountryCode, r.normalizedZoneCode,
        r.canonicalTaxId, r.recommendedAction, r.errors.join(" | "), r.warnings.join(" | ")
      ].map(toCsvField).join(","))
    ];
    fs.writeFileSync(outPath, lines.join("\n") + "\n", "utf8");
    console.log(`\nWrote normalized migration report CSV to: ${outPath}`);
  }

  process.exit(summary.rowsBlockingImport > 0 ? 1 : 0);
}
