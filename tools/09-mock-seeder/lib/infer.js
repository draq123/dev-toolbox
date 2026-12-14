import {
  COMPANIES, COUNTRIES, CITIES, FIRST_NAMES, JOBS, LAST_NAMES, LOREM, STREETS,
  TAGS, WORDS, digits, intBetween, pick, rng, uuid,
} from "./data.js";

const ENUMS = {
  status: ["active", "pending", "inactive", "archived"],
  state_status: ["open", "in_progress", "closed"],
  role: ["admin", "editor", "viewer", "owner"],
  category: ["general", "news", "product", "support"],
  type: ["standard", "premium", "trial"],
  plan: ["free", "pro", "enterprise"],
  currency: ["USD", "EUR", "GBP", "JPY"],
  country: ["United States", "Germany", "Japan", "Brazil", "India"],
  priority: ["low", "medium", "high", "urgent"],
};

const RULES = [
  [/uuid|guid/, "uuid"],
  [/e[-_]?mail/, "email"],
  [/user_?name|handle|nickname/, "username"],
  [/first_?name|given_?name/, "firstName"],
  [/last_?name|surname|family_?name/, "lastName"],
  [/^(full_?name|display_?name|name)$/, "fullName"],
  [/phone|mobile|telephone|^tel$/, "phone"],
  [/avatar|image|photo|thumbnail|picture|^img$/, "image"],
  [/url|website|link|href/, "url"],
  [/company|organi[sz]ation|employer/, "company"],
  [/job_?title|position|occupation/, "jobTitle"],
  [/street|address/, "streetAddress"],
  [/^(city|town)$/, "city"],
  [/^country$/, "country"],
  [/zip|postal/, "zip"],
  [/^(latitude|lat)$/, "latitude"],
  [/^(longitude|lng|lon)$/, "longitude"],
  [/price|amount|salary|cost|total|balance|revenue|fee/, "price"],
  [/currency/, "currency"],
  [/^(is|has|can|should)_|^(enabled|active|verified|flagged|visible|archived)$/, "boolean"],
  [/^(created|updated|deleted|published|expires|started|ended)_(at|on|date)$|_at$|^(date|datetime|timestamp|dob|birthday)$/, "datetime"],
  [/^time$|_time$/, "time"],
  [/(^|_)(count|quantity|qty|stock|views|likes|clicks|number|num|score|rating|age)$/, "integer"],
  [/color|colour/, "color"],
  [/^ip(_address)?$/, "ip"],
  [/slug/, "slug"],
  [/description|bio|summary|content|body|comment|notes?|message/, "sentence"],
  [/tags|labels|keywords/, "tags"],
  [/status/, "enum"],
  [/^(role|category|priority|plan|type)$/, "enum"],
  [/title|headline|subject/, "title"],
  [/^id$|_id$/, "id"],
];

function blank(value) {
  return value === undefined || value === null || value === "";
}

function scalarDetails(value) {
  if (typeof value === "number") return Number.isInteger(value) ? "integer" : "float";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "string") {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return "uuid";
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return "email";
    if (/^https?:\/\//.test(value)) return "url";
    if (/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(value)) return "datetime";
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(value)) return "time";
    if (/^-?\d+(\.\d+)?$/.test(value)) return value.includes(".") ? "float" : "numericString";
    return value.length > 40 ? "sentence" : "word";
  }
  return "word";
}

/** Choose a mock type for one field. */
export function inferType(field, value) {
  const name = String(field).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  for (const [pattern, type] of RULES) {
    if (!pattern.test(name)) continue;
    if (type === "enum") {
      if (name.includes("currency")) return "currency";
      return "enum";
    }
    if (type === "id") {
      if (typeof value === "number") return "integer";
      if (typeof value === "string" && value.length > 8) return "uuid";
      return "id";
    }
    if (type === "integer" && typeof value === "number" && !Number.isInteger(value)) return "float";
    return type;
  }
  if (blank(value)) return "word";
  return scalarDetails(value);
}

/**
 * Build a schema description from a sample record.
 * Accepts a single object, an array of objects, or a value to classify.
 */
export function inferSchema(sample) {
  if (Array.isArray(sample)) return inferSchema(sample[0] ?? {});
  if (sample === null || typeof sample !== "object") return { type: inferType("value", sample), sample };
  const schema = {};
  for (const [field, value] of Object.entries(sample)) {
    schema[field] = inferField(field, value);
  }
  return schema;
}

function inferField(field, value) {
  if (Array.isArray(value)) {
    const first = value.find((item) => item !== null && item !== undefined);
    if (first && typeof first === "object" && !Array.isArray(first)) {
      return { type: "arrayObject", schema: inferSchema(first) };
    }
    return { type: "arrayScalar", itemType: first === undefined ? "word" : scalarDetails(first) };
  }
  if (value && typeof value === "object") {
    return { type: "object", schema: inferSchema(value) };
  }
  const type = inferType(field, value);
  const fieldKey = field.toLowerCase().replace(/[-_]/g, "_");
  return { type, enum: type === "enum" ? (ENUMS[fieldKey] ?? ENUMS[`${fieldKey}_status`] ?? ["alpha", "beta", "gamma"]) : undefined };
}

export function generateValue(item, random, { field = "" } = {}) {
  const { type } = item;
  switch (type) {
    case "uuid":
      return uuid(random);
    case "id":
      return intBetween(random, 1, 9999);
    case "email": {
      const first = pick(random, FIRST_NAMES).toLowerCase();
      const last = pick(random, LAST_NAMES).toLowerCase().replace(/[^a-z]/g, "");
      const domain = pick(random, ["example.com", "mail.test", "inbox.dev", "corp.test"]);
      return `${first}.${last}${intBetween(random, 1, 99)}@${domain}`;
    }
    case "firstName":
      return pick(random, FIRST_NAMES);
    case "lastName":
      return pick(random, LAST_NAMES);
    case "fullName":
      return `${pick(random, FIRST_NAMES)} ${pick(random, LAST_NAMES)}`;
    case "username":
      return `${pick(random, WORDS)}_${intBetween(random, 10, 999)}`;
    case "phone":
      return `+1 ${digits(random, 3)} ${digits(random, 3)} ${digits(random, 4)}`;
    case "image":
      return `https://picsum.photos/seed/${pick(random, WORDS)}${intBetween(random, 1, 99)}/400/300`;
    case "url":
      return `https://${pick(random, WORDS)}.example.com/${pick(random, WORDS)}`;
    case "company":
      return pick(random, COMPANIES);
    case "jobTitle":
      return pick(random, JOBS);
    case "streetAddress":
      return `${intBetween(random, 1, 999)} ${pick(random, STREETS)}`;
    case "city":
      return pick(random, CITIES);
    case "country":
      return pick(random, COUNTRIES);
    case "zip":
      return digits(random, 5);
    case "latitude":
      return Number((random() * 180 - 90).toFixed(4));
    case "longitude":
      return Number((random() * 360 - 180).toFixed(4));
    case "price":
      return Number((intBetween(random, 100, 250_000) / 100).toFixed(2));
    case "currency":
      return pick(random, ENUMS.currency);
    case "datetime": {
      const start = Date.UTC(2024, 0, 1);
      const span = 2 * 365 * 86_400_000;
      return new Date(start + Math.floor(random() * span)).toISOString();
    }
    case "time":
      return `${String(intBetween(random, 0, 23)).padStart(2, "0")}:${String(intBetween(random, 0, 59)).padStart(2, "0")}`;
    case "integer":
      return intBetween(random, 1, 1000);
    case "float":
      return Number((random() * 1000).toFixed(2));
    case "numericString":
      return String(intBetween(random, 1, 9999));
    case "boolean":
      return random() > 0.5;
    case "color":
      return `#${Array.from({ length: 6 }, () => "0123456789abcdef"[intBetween(random, 0, 15)]).join("")}`;
    case "ip":
      return `192.168.${intBetween(random, 0, 255)}.${intBetween(random, 1, 254)}`;
    case "slug":
      return `${pick(random, WORDS)}-${pick(random, WORDS)}-${intBetween(random, 1, 99)}`;
    case "sentence": {
      const length = intBetween(random, 5, 12);
      const words = Array.from({ length }, () => pick(random, random() > 0.4 ? LOREM : WORDS));
      return words.join(" ").replace(/^./, (c) => c.toUpperCase()) + ".";
    }
    case "title":
      return `${pick(random, WORDS)} ${pick(random, WORDS)} ${pick(random, WORDS)}`.replace(/\b\w/g, (c) => c.toUpperCase());
    case "tags":
      return Array.from({ length: intBetween(random, 1, 3) }, () => pick(random, TAGS))
        .filter((tag, index, all) => all.indexOf(tag) === index);
    case "enum":
      return pick(random, item.enum ?? ["alpha", "beta", "gamma"]);
    case "word":
    default:
      return pick(random, WORDS);
  }
}

export function generateRecord(schema, random) {
  const record = {};
  for (const [field, item] of Object.entries(schema)) {
    if (item.type === "object") record[field] = generateRecord(item.schema, random);
    else if (item.type === "arrayObject") {
      record[field] = Array.from({ length: intBetween(random, 1, 2) }, () => generateRecord(item.schema, random));
    } else if (item.type === "arrayScalar") {
      record[field] = Array.from({ length: intBetween(random, 1, 3) }, () => generateValue({ type: item.itemType }, random));
    } else {
      record[field] = generateValue(item, random, { field });
    }
  }
  return record;
}

export function generateRows(schema, count, seed = 42) {
  const random = rng(seed);
  return Array.from({ length: count }, () => generateRecord(schema, random));
}
