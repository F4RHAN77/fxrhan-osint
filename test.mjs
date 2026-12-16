import test from "node:test";
import assert from "node:assert/strict";
import { csvParse, splitSql, splitSqlList, sqlVal, parseValues } from "./worker.js";

test("CSV parser handles quoted commas, escaped quotes and CRLF", () => {
  const rows = csvParse('id,name,note\r\n1,"Farhan","hello, world"\r\n2,"A ""quoted"" value","line 2"\r\n');
  assert.deepEqual(rows, [
    { id: "1", name: "Farhan", note: "hello, world" },
    { id: "2", name: 'A "quoted" value', note: "line 2" }
  ]);
});

test("CSV parser rejects duplicate normalized headers", () => {
  assert.throws(() => csvParse("first-name,first name\na,b\n"), /unique/);
});

test("CSV parser rejects unclosed quoted fields", () => {
  assert.throws(() => csvParse('id,name\n1,"unfinished\n'), /unclosed/);
});

test("SQL splitter ignores semicolons inside strings and comments", () => {
  const statements = splitSql("/* header; */ INSERT INTO t VALUES ('a;b'); -- tail;\nSELECT 2;");
  assert.equal(statements.length, 2);
  assert.match(statements[0], /a;b/);
  assert.equal(statements[1], "SELECT 2");
});

test("SQL list splitter respects nested parentheses and quoted commas", () => {
  assert.deepEqual(splitSqlList("id, VARCHAR(20), COALESCE('a,b', 'c')"), [
    "id", "VARCHAR(20)", "COALESCE('a,b', 'c')"
  ]);
});

test("SQL values parse NULL, numbers and escaped strings", () => {
  assert.equal(sqlVal("NULL"), null);
  assert.equal(sqlVal("42"), 42);
  assert.equal(sqlVal("'O''Reilly'"), "O'Reilly");
  assert.deepEqual(parseValues("(1,'alpha'),(2,'beta;gamma')"), [
    [1, "alpha"], [2, "beta;gamma"]
  ]);
});

test("SQL parser rejects unsupported unquoted expressions", () => {
  assert.throws(() => sqlVal("CURRENT_TIMESTAMP"), /Unsupported SQL value/);
});
