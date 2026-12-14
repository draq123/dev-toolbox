#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { inferSchema, generateRows } from "../lib/infer.js";
import { csvSample, toCsv } from "../lib/csv.js";

const HELP = `mock-seeder - turn a sample record into thousands of realistic fake rows

Usage:
  mock-seeder --in sample.json --count 1000 --out seed.json

Options:
  --in <file>       Sample .json (object or array) or .csv with a header row
  --count <n>       Rows to generate                              (default: 1000)
  --out <file>      Output file (.json or .csv). Omit to print to stdout
  --format <fmt>    json | csv (default: from --out extension, else json)
  --seed <n>        Random seed for reproducible data                (default: 42)
  --pretty          Indent JSON output
  --explain         Print the inferred field types and exit
  --no-color        Disable ANSI colors
  -h, --help        Show this help

Examples:
  echo '{"email":"","full_name":"","created_at":"","price":0}' > sample.json
  mock-seeder --in sample.json --count 5000 --out users.json

  printf 'email,name,created_at,price\\n' > sample.csv
  mock-seeder --in sample.csv --count 2000 --out users.csv
`;

const col = (code) => (text) => (process.env.NO_COLOR || !process.stdout.isTTY ? String(text) : `\u001b[${code}m${text}\u001b[0m`);
const bold = col(1), dim = col(2), green = col(32), red = col(31), cyan = col(36);

export async function run(argv = process.argv.slice(2), io = { out: (text) => process.stdout.write(text), err: console.error }) {
  const { values } = parseArgs({
    args: argv,
    options: {
      in: { type: "string" },
      count: { type: "string", default: "1000" },
      out: { type: "string" },
      format: { type: "string" },
      seed: { type: "string", default: "42" },
      pretty: { type: "boolean", default: false },
      explain: { type: "boolean", default: false },
      "no-color": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values["no-color"]) process.env.NO_COLOR = "1";
  if (values.help) {
    io.out(HELP.trimEnd() + "\n");
    return 0;
  }
  if (!values.in) {
    io.err(red("Missing --in <sample.json|sample.csv>. Try --help."));
    return 1;
  }

  const inputPath = path.resolve(values.in);
  let text;
  try {
    text = await readFile(inputPath, "utf8");
  } catch (err) {
    io.err(red(`Cannot read ${values.in}: ${err.message}`));
    return 1;
  }

  const ext = path.extname(inputPath).toLowerCase();
  let schema;
  if (ext === ".csv" || ext === ".tsv") {
    const { header, sample } = csvSample(text);
    if (header.length === 0) {
      io.err(red("CSV sample has no header row."));
      return 1;
    }
    schema = inferSchema(sample);
  } else {
    let sample;
    try {
      sample = JSON.parse(text);
    } catch (err) {
      io.err(red(`Invalid JSON: ${err.message}`));
      return 1;
    }
    if (Array.isArray(sample) && sample.length === 0) {
      io.err(red("JSON sample is an empty array; add one example record."));
      return 1;
    }
    schema = inferSchema(sample);
  }

  if (values.explain) {
    io.out(`${bold("inferred schema")} ${dim(inputPath)}\n\n`);
    for (const [field, item] of Object.entries(schema)) {
      const extra = item.type === "enum" ? dim(` (${item.enum.join(" | ")})`) : "";
      io.out(`  ${cyan(field.padEnd(20))} ${item.type}${extra}\n`);
    }
    return 0;
  }

  const count = Math.max(1, Number(values.count) || 1000);
  const seed = Number(values.seed) || 42;
  const rows = generateRows(schema, count, seed);

  const format = (values.format ?? (values.out && path.extname(values.out).toLowerCase() === ".csv" ? "csv" : "json")).toLowerCase();
  if (!["json", "csv"].includes(format)) {
    io.err(red(`Unknown --format ${format}`));
    return 1;
  }

  const body = format === "csv"
    ? toCsv(rows, Object.keys(schema))
    : JSON.stringify(rows, null, values.pretty ? 2 : 0) + "\n";

  if (values.out) {
    const outPath = path.resolve(values.out);
    await writeFile(outPath, body, "utf8");
    io.err(green(`✔ Wrote ${count} ${format.toUpperCase()} rows to ${path.relative(process.cwd(), outPath)}`) + dim(` (seed ${seed})`));
  } else {
    io.out(body);
  }
  return 0;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  run().then((code) => { process.exitCode = code; }).catch((err) => {
    console.error(red(err.stack ?? String(err)));
    process.exitCode = 1;
  });
}
