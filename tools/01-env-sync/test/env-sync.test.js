import test from "node:test";
import assert from "node:assert/strict";
import { parseEnv, unquote } from "../lib/envfile.js";
import { scanSource } from "../lib/scan.js";

test("parses dotenv files with quotes, exports and comments", () => {
  const env = parseEnv(`
# comment
FOO=bar
export BAZ="hello world"
QUOTED='single # not a comment'
HASHED=value # trailing comment
EMPTY=
URL=https://example.com/?a=1#frag
`);
  assert.equal(env.get("FOO"), "bar");
  assert.equal(env.get("BAZ"), "hello world");
  assert.equal(env.get("QUOTED"), "single # not a comment");
  assert.equal(env.get("HASHED"), "value");
  assert.equal(env.get("EMPTY"), "");
  assert.equal(env.get("URL"), "https://example.com/?a=1#frag");
  assert.equal(env.size, 6);
});

test("unquote handles mismatched quotes and whitespace", () => {
  assert.equal(unquote('  "a"  '), "a");
  assert.equal(unquote("plain text"), "plain text");
});

test("scans JS for process.env and import.meta.env usage", () => {
  const keys = scanSource(`
    const a = process.env.API_KEY;
    const b = process.env["DB_HOST"];
    const c = import.meta.env.VITE_URL;
    const d = import.meta.env['VITE_FLAG'];
  `, "src/app.ts");
  assert.deepEqual([...keys].sort(), ["API_KEY", "DB_HOST", "VITE_FLAG", "VITE_URL"]);
});

test("scans Python, Go, Ruby, PHP and shell", () => {
  assert.deepEqual([...scanSource('x = os.getenv("PY_KEY")\ny = os.environ["PY2"]', "a.py")].sort(), ["PY2", "PY_KEY"]);
  assert.deepEqual([...scanSource('v := os.Getenv("GO_KEY")', "a.go")], ["GO_KEY"]);
  assert.deepEqual([...scanSource('ENV["RB_KEY"]', "a.rb")], ["RB_KEY"]);
  assert.deepEqual([...scanSource("getenv('PHP_KEY');", "a.php")], ["PHP_KEY"]);
  assert.deepEqual([...scanSource('echo "${SH_KEY}" && echo $SH_TWO', "a.sh")].sort(), ["SH_KEY", "SH_TWO"]);
});

test("does not scan unknown file types", () => {
  assert.equal(scanSource("process.env.NOPE", "notes.txt").size, 0);
});
