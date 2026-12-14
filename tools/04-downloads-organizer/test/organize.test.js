import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readdir, utimes } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { categoryFor, planMoves, applyMoves, undo, DEFAULT_RULES } from "../lib/organize.js";

test("categoryFor maps extensions case-insensitively", () => {
  assert.equal(categoryFor("photo.JPG"), "Images");
  assert.equal(categoryFor("report.pdf"), "Documents");
  assert.equal(categoryFor("archive.tar.gz"), "Archives");
  assert.equal(categoryFor("setup.exe"), "Installers");
  assert.equal(categoryFor("song.flac"), "Audio");
  assert.equal(categoryFor("clip.mkv"), "Video");
  assert.equal(categoryFor("index.ts"), "Code");
  assert.equal(categoryFor("weird.xyz"), "Other");
});

test("custom rules override the defaults", () => {
  assert.equal(categoryFor("shot.png", { Screenshots: [".png"] }), "Screenshots");
});

test("planMoves ignores directories, hidden files and new files", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "organize-"));
  await writeFile(path.join(dir, "a.png"), "x");
  await writeFile(path.join(dir, "b.pdf"), "x");
  await writeFile(path.join(dir, ".hidden"), "x");
  await mkdir(path.join(dir, "subfolder"));

  const all = await planMoves(dir);
  assert.deepEqual(all.map((m) => m.category).sort(), ["Documents", "Images"]);

  const old = Date.now() - 10 * 86_400_000;
  await utimes(path.join(dir, "a.png"), old / 1000, old / 1000);
  const aged = await planMoves(dir, { ageDays: 5 });
  assert.deepEqual(aged.map((m) => path.basename(m.from)), ["a.png"]);
});

test("applyMoves sorts files and undo restores them", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "organize-"));
  const journal = path.join(dir, ".journal.jsonl");
  await writeFile(path.join(dir, "pic.png"), "x");
  await writeFile(path.join(dir, "doc.pdf"), "x");

  const moves = await planMoves(dir, { rules: DEFAULT_RULES });
  const done = await applyMoves(moves, { journal });
  assert.equal(done.length, 2);
  assert.deepEqual((await readdir(dir)).sort(), [".journal.jsonl", "Documents", "Images"]);
  assert.deepEqual(await readdir(path.join(dir, "Images")), ["pic.png"]);

  const { restored } = await undo({ journal });
  assert.equal(restored.length, 2);
  assert.deepEqual((await readdir(dir)).sort(), ["doc.pdf", "pic.png"]);
});

test("collisions get a numbered suffix", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "organize-"));
  await writeFile(path.join(dir, "same.png"), "1");
  await mkdir(path.join(dir, "Images"));
  await writeFile(path.join(dir, "Images", "same.png"), "2");
  const [move] = await planMoves(dir);
  assert.equal(path.basename(move.to), "same (1).png");
});
