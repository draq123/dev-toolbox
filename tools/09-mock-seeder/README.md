# mock-seeder

Point it at one sample JSON record (or a CSV header) and it generates thousands of realistic rows for local databases, fixtures and frontend prototypes. Field names are inferred automatically: `email` becomes real-looking emails, `created_at` becomes ISO timestamps, `price` becomes money, `status` becomes a sensible enum, and nested objects/arrays are followed.

## Usage

```bash
# One sample record is enough
echo '{"email":"","full_name":"","created_at":"","price":0,"is_active":true}' > sample.json
node bin/mock-seeder.js --in sample.json --count 5000 --out users.json

# Same data every run
node bin/mock-seeder.js --in sample.json --count 200 --seed 7 --out users.json

# CSV in, CSV out
printf 'email,full_name,created_at,price\n' > sample.csv
node bin/mock-seeder.js --in sample.csv --count 2000 --out users.csv

# See what it inferred before generating
node bin/mock-seeder.js --in sample.json --explain
```

```text
inferred schema /home/me/sample.json

  email                email
  full_name            fullName
  is_active            boolean
  created_at           datetime
  price                price
  owner_id             uuid
  tags                 arrayScalar
  profile              object
```

## Inferred types

| Field name looks like | Generated value |
|-----------------------|-----------------|
| `email` | `ada.novak42@example.com` |
| `first_name`, `last_name`, `full_name`, `user_name` | names from a fixed pool |
| `created_at`, `updated_at`, `published_at`, `date` | ISO timestamps across 2024–2025 |
| `price`, `amount`, `salary`, `total` | 2-decimal money values |
| `id`, `owner_id`, `uuid` | integers or UUID v4s, matching the sample value type |
| `is_active`, `has_access`, `enabled` | booleans |
| `status`, `role`, `category`, `plan`, `priority` | enums |
| `city`, `country`, `zip`, `street`, `latitude`, `longitude` | geographic values |
| `avatar`, `image`, `photo` | `picsum.photos` URLs |
| `tags`, `labels` | short arrays of tags |
| `description`, `bio`, `notes` | lorem-style sentences |
| nested objects / arrays of objects | recursively generated |
| fallback | words or floats based on the sample |

You can seed with an empty string, `0`, `false` or a representative value; the field name is the main signal.

## Determinism

`--seed` controls a small PRNG (mulberry32). The same sample, count and seed always produce byte-identical output, which makes fixtures reviewable in PRs.

## Options

| Flag | Meaning |
|------|---------|
| `--in <file>` | Sample `.json` (object or array) or `.csv` with a header |
| `--count <n>` | Rows to generate (default 1000) |
| `--out <file>` | Write to file; `.csv` implies CSV |
| `--format <fmt>` | `json` or `csv` |
| `--seed <n>` | Reproducible random seed (default 42) |
| `--pretty` | Indent JSON |
| `--explain` | Print inferred field types and exit |

Without `--out`, output goes to stdout so it can be piped:

```bash
node bin/mock-seeder.js --in sample.json --count 50 | jq '.[0]'
```

## Notes

- CSV output flattens nested values with `JSON.stringify`, so keep nested fields out of CSV schemas if you need strict columns.
- Numbers stay numbers in JSON (`price: 19.99`) and are written as plain decimals in CSV.
- No Faker dependency: the data pools live in `lib/data.js` and are easy to extend.

## Tests

```bash
node --test
```

Covers field inference, nested schemas, deterministic generation, CSV quoting and a CSV round trip.
