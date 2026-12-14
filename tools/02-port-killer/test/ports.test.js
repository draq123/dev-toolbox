import test from "node:test";
import assert from "node:assert/strict";
import { parseNetstat, parseLsof, parseSs } from "../lib/ports.js";

test("parses Windows netstat output with process names", () => {
  const text = `
  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1234
  TCP    127.0.0.1:3000         0.0.0.0:0              LISTENING       5678
  TCP    0.0.0.0:5432           0.0.0.0:0              LISTENING       9012
  TCP    127.0.0.1:50000        127.0.0.1:3000         ESTABLISHED     5678
  TCP    [::]:8080              [::]:0                 LISTENING       3456
`;
  const rows = parseNetstat(text, new Map([[5678, "node.exe"], [9012, "postgres.exe"]]));
  assert.deepEqual(rows.map((r) => [r.port, r.pid, r.process]), [
    [135, 1234, "?"],
    [3000, 5678, "node.exe"],
    [5432, 9012, "postgres.exe"],
    [8080, 3456, "?"],
  ]);
});

test("parses lsof output", () => {
  const text = `COMMAND   PID   USER   FD   TYPE             DEVICE SIZE/OFF NODE NAME
node    5678 chiri   23u  IPv6 0x1234567890      0t0  TCP *:3000 (LISTEN)
postgres 9012 chiri  7u  IPv4 0xabc             0t0  TCP 127.0.0.1:5432 (LISTEN)
`;
  const rows = parseLsof(text);
  assert.deepEqual(rows.map((r) => [r.port, r.pid, r.process]), [
    [3000, 5678, "node"],
    [5432, 9012, "postgres"],
  ]);
});

test("parses ss output", () => {
  const text = `State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process
LISTEN 0      511          0.0.0.0:3000      0.0.0.0:*     users:(("node",pid=5678,fd=23))
LISTEN 0      128             [::]:8080         [::]:*     users:(("nginx",pid=42,fd=6))
`;
  const rows = parseSs(text);
  assert.deepEqual(rows.map((r) => [r.port, r.pid, r.process]), [
    [3000, 5678, "node"],
    [8080, 42, "nginx"],
  ]);
});
