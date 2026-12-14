import test from "node:test";
import assert from "node:assert/strict";
import { inferSchema, inferType, generateRows } from "../lib/infer.js";
import { parseCsv, toCsv, csvSample } from "../lib/csv.js";

test("infers types from field names", () => {
  assert.equal(inferType("email", "a@b.co"), "email");
  assert.equal(inferType("full_name", ""), "fullName");
  assert.equal(inferType("userName", ""), "username");
  assert.equal(inferType("created_at", ""), "datetime");
  assert.equal(inferType("deleted_at", ""), "datetime");
  assert.equal(inferType("is_active", true), "boolean");
  assert.equal(inferType("viewCount", 3), "integer");
  assert.equal(inferType("account_id", 12), "integer");
  assert.equal(inferType("price", 9.99), "price");
  assert.equal(inferType("status", "active"), "enum");
  assert.equal(inferType("owner_id", "c1f0b4e0-1111-4222-8333-123456789abc"), "uuid");
  assert.equal(inferType("notes", "hello there"), "sentence");
});

test("infers nested objects and arrays", () => {
  const schema = inferSchema({
    id: 1,
    profile: { city: "Berlin", zip: "10115" },
    tags: ["a", "b"],
    items: [{ sku: "x", qty: 2 }],
  });
  assert.equal(schema.profile.type, "object");
  assert.equal(schema.profile.schema.city.type, "city");
  assert.equal(schema.tags.type, "arrayScalar");
  assert.equal(schema.items.type, "arrayObject");
  assert.equal(schema.items.schema.qty.type, "integer");
});

test("generates deterministic rows with plausible values", () => {
  const schema = inferSchema({ email: "", full_name: "", created_at: "", price: 0, is_active: true, status: "active" });
  const a = generateRows(schema, 25, 7);
  const b = generateRows(schema, 25, 7);
  const c = generateRows(schema, 25, 8);
  assert.equal(a.length, 25);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.match(a[0].email, /^[a-z]+\.[a-z]+\d+@/);
  assert.match(a[0].created_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(typeof a[0].price, "number");
  assert.equal(typeof a[0].is_active, "boolean");
  assert.ok(["active", "pending", "inactive", "archived"].includes(a[0].status));
});

test("handles records that are only arrays or scalars", () => {
  const schema = inferSchema([{ admin: true }]);
  assert.equal(schema.admin.type, "boolean");
});

test("CSV parsing handles quotes, commas and CRLF", () => {
  const rows = parseCsv('name,note\r\n"Doe, Jane","line 1\nline 2"\r\n"say ""hi""",plain\r\n');
  assert.deepEqual(rows, [
    ["name", "note"],
    ["Doe, Jane", "line 1\nline 2"],
    ['say "hi"', "plain"],
  ]);
});

test("CSV sample inference and writing round-trip", () => {
  const text = "email,created_at,price,is_active\nsomeone@example.com,2025-01-01,19.99,true\n";
  const { header, sample } = csvSample(text);
  assert.deepEqual(header, ["email", "created_at", "price", "is_active"]);
  const schema = inferSchema(sample);
  assert.equal(schema.email.type, "email");
  assert.equal(schema.created_at.type, "datetime");

  const rows = generateRows(schema, 3, 1);
  const csv = toCsv(rows, header);
  const parsed = parseCsv(csv);
  assert.equal(parsed.length, 4);
  assert.deepEqual(parsed[0], header);
  assert.match(parsed[1][0], /@/);
});
