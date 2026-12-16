import test from "node:test";
import assert from "node:assert/strict";
import { splitSql, splitSqlList, sqlVal, parseValues, importSql } from "../worker.js";

test("splitSql preserves semicolons inside strings and removes SQL comments", () => {
  const source = "INSERT INTO t VALUES ('a;b'); -- comment with ;\nSELECT 1; /* block ; comment */ SELECT 2;";
  assert.deepEqual(splitSql(source), [
    "INSERT INTO t VALUES ('a;b')",
    "SELECT 1",
    "SELECT 2"
  ]);
});

test("splitSqlList respects nested parentheses and quoted commas", () => {
  assert.deepEqual(
    splitSqlList("id INT, name VARCHAR(30), note TEXT DEFAULT 'a,b', PRIMARY KEY (id)"),
    ["id INT", "name VARCHAR(30)", "note TEXT DEFAULT 'a,b'", "PRIMARY KEY (id)"]
  );
});

test("sqlVal handles numbers, NULL, doubled quotes and MySQL escapes", () => {
  assert.equal(sqlVal("42"), 42);
  assert.equal(sqlVal("NULL"), null);
  assert.equal(sqlVal("'it''s fine'"), "it's fine");
  assert.equal(sqlVal(String.raw`'line\\nfeed'`), "line\nfeed");
});

test("parseValues handles multiple rows, commas and escaped quotes", () => {
  assert.deepEqual(
    parseValues(String.raw`(1,'Alice, A','it''s ok',NULL),(2,'line\\nfeed','plain',3.5)`),
    [[1, "Alice, A", "it's ok", null], [2, "line\nfeed", "plain", 3.5]]
  );
});

test("importSql imports a basic MySQL dump into generated tables", async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return { run: async () => { calls.push({ sql, values }); return { success: true }; } };
        },
        run: async () => { calls.push({ sql, values: [] }); return { success: true }; }
      };
    },
    batch: async statements => {
      calls.push({ batchSize: statements.length });
      return statements.map(() => ({ success: true }));
    }
  };
  const created = [];
  const counts = await importSql(
    db,
    "12345678-1234-1234-1234-123456789012",
    "CREATE TABLE people (id INT NOT NULL, name VARCHAR(40), note TEXT, PRIMARY KEY (id));\nINSERT INTO people VALUES (1,'A, B','hello'),(2,'O''Neil','world');",
    created
  );
  assert.deepEqual(counts, { people: 2 });
  assert.equal(created.length, 1);
  assert.ok(calls.some(x => x.sql?.startsWith("CREATE TABLE")));
  assert.ok(calls.some(x => x.batchSize === 2));
});

test("importSql rejects unsupported executable statements", async () => {
  const db = { prepare() { throw new Error("DB should not be called"); } };
  await assert.rejects(
    importSql(db, "12345678-1234-1234-1234-123456789012", "UPDATE people SET name='x';", []),
    /Unsupported SQL statement/
  );
});
