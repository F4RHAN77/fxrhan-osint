const ALLOWED_ORIGINS = new Set([
  "https://f4rhan77.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:5500"
]);
const headersFor = origin => ({
  "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "null",
  "Vary": "Origin",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,X-Admin-Key,X-API-Key",
  "Access-Control-Max-Age": "86400"
});
const json = (data, status=200, origin="") => new Response(JSON.stringify(data), {
  status, headers: {...headersFor(origin), "Content-Type":"application/json"}
});
const ident = s => {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(s)) throw new Error("Invalid identifier");
  return '"' + s + '"';
};
const getKey = req => req.headers.get("X-Admin-Key") || req.headers.get("X-API-Key") || "";
const validAdmin = (req,env) => !!env.ADMIN_KEY && req.headers.get("X-Admin-Key") === env.ADMIN_KEY;
const constantTimeEqual = (a,b) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
const sha256Hex = async value => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
};
const makeApiKey = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return "fx_" + btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
};
const validDatasetRead = async (req,env,datasetId) => {
  if (validAdmin(req,env)) return true;
  const supplied = req.headers.get("X-API-Key") || "";
  if (!supplied) return false;
  const row = await env.DB.prepare("SELECT api_key_hash FROM _fx_datasets WHERE id=?").bind(datasetId).first();
  if (!row?.api_key_hash) return false;
  return constantTimeEqual(await sha256Hex(supplied), row.api_key_hash);
};
const physicalName = (datasetId, logical) => "_fx_" + datasetId.replace(/-/g,"").slice(0,12) + "_" + logical.slice(0,40);
async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS _fx_datasets (id TEXT PRIMARY KEY,name TEXT,created_at TEXT,format TEXT,api_key_hash TEXT)").run();
  try { await db.prepare("ALTER TABLE _fx_datasets ADD COLUMN api_key_hash TEXT").run(); } catch {}
  await db.prepare("CREATE TABLE IF NOT EXISTS _fx_tables (dataset_id TEXT,table_name TEXT,physical_name TEXT,row_count INTEGER,columns_json TEXT,PRIMARY KEY(dataset_id,table_name))").run();
  try { await db.prepare("ALTER TABLE _fx_tables ADD COLUMN physical_name TEXT").run(); } catch {}
  await db.prepare("CREATE TABLE IF NOT EXISTS _fx_limits (bucket TEXT PRIMARY KEY,hits INTEGER,expires INTEGER)").run();
}
async function rateCheck(db, ip, kind, cap, windowSec) {
  const now = Math.floor(Date.now()/1000), bucket = kind + ":" + ip;
  const old = await db.prepare("SELECT hits,expires FROM _fx_limits WHERE bucket=?").bind(bucket).first();
  if (!old || old.expires <= now) {
    await db.prepare("INSERT OR REPLACE INTO _fx_limits(bucket,hits,expires) VALUES(?,?,?)").bind(bucket,1,now+windowSec).run();
    return true;
  }
  if (old.hits >= cap) return false;
  await db.prepare("UPDATE _fx_limits SET hits=hits+1 WHERE bucket=?").bind(bucket).run();
  return true;
}
function csvParse(s) {
  const rows=[]; let row=[], value="", quoted=false;
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(quoted && c==='"' && s[i+1]==='"'){value+='"';i++;}
    else if(c==='"') quoted=!quoted;
    else if(!quoted && c===","){row.push(value);value="";}
    else if(!quoted && (c==="\n" || c==="\r")){
      if(c==="\r" && s[i+1]==="\n") i++;
      row.push(value); if(row.some(x=>x!=="")) rows.push(row);
      row=[];value="";
    } else value+=c;
  }
  if(quoted) throw new Error("CSV has an unclosed quoted field");
  row.push(value); if(row.some(x=>x!=="")) rows.push(row);
  if(rows.length<2) throw new Error("CSV needs a header and at least one data row");
  const heads=rows.shift().map((x,i)=>{
    let n=x.trim().replace(/[^A-Za-z0-9_]/g,"_");
    if(!/^[A-Za-z_]/.test(n)) n="col_"+n;
    if(!n) n="col_"+i;
    return n.slice(0,63);
  });
  if(new Set(heads).size!==heads.length) throw new Error("CSV headers must be unique after normalization");
  return rows.map(r=>Object.fromEntries(heads.map((h,i)=>[h,r[i]??""])));
}
function splitSql(s) {
  const out=[]; let value="", quote=null, lineComment=false, blockComment=false;
  for(let i=0;i<s.length;i++){
    const c=s[i], n=s[i+1];
    if(lineComment){if(c==="\n"||c==="\r"){lineComment=false;value+=" ";}continue;}
    if(blockComment){if(c==="*"&&n==="/"){blockComment=false;i++;value+=" ";}continue;}
    if(quote){
      value+=c;
      if(c==="\\"){if(i+1<s.length)value+=s[++i];continue;}
      if(c===quote){if(n===quote){value+=s[++i];}else quote=null;}
      continue;
    }
    if(c==="'"||c===String.fromCharCode(34)||c===String.fromCharCode(96)){quote=c;value+=c;continue;}
    if(c==="/"&&n==="*"){blockComment=true;i++;continue;}
    if(c==="#"||(c==="-"&&n==="-"&&(i+2>=s.length||/\s/.test(s[i+2])))){lineComment=true;if(c==="-")i++;continue;}
    if(c===";"){if(value.trim())out.push(value.trim());value="";continue;}
    value+=c;
  }
  if(quote)throw new Error("SQL contains an unclosed quoted value or identifier");
  if(blockComment)throw new Error("SQL contains an unclosed block comment");
  if(value.trim())out.push(value.trim());
  return out;
}
function splitSqlList(s) {
  const out=[];let value="",quote=null,depth=0;
  for(let i=0;i<s.length;i++){
    const c=s[i],n=s[i+1];
    if(quote){value+=c;if(c==="\\"){if(i+1<s.length)value+=s[++i];continue;}if(c===quote){if(n===quote)value+=s[++i];else quote=null;}continue;}
    if(c==="'"||c===String.fromCharCode(34)||c===String.fromCharCode(96)){quote=c;value+=c;continue;}
    if(c==="(")depth++;else if(c===")")depth--;
    if(c===","&&depth===0){out.push(value.trim());value="";}else value+=c;
  }
  if(quote||depth!==0)throw new Error("Invalid SQL column or value list");
  if(value.trim())out.push(value.trim());
  return out;
}
function sqlVal(v) {
  if(/^NULL$/i.test(v))return null;
  if(/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(v))return Number(v);
  if(/^'.*'$/.test(v))return v.slice(1,-1).replace(/''/g,"'").replace(/\\([0nrtZ'"\\])/g,(_,c)=>({"0":"\0","n":"\n","r":"\r","t":"\t","Z":"\x1a","'":"'","\"":"\"","\\":"\\"}[c]));
  throw new Error("Unsupported SQL value: only quoted strings, numbers and NULL are accepted");
}
function parseValues(s) {
  const groups=[];let depth=0,quote=false,start=-1;
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(quote&&c==="\\"){i++;continue;}
    if(quote&&c==="'"&&s[i+1]==="'"){i++;continue;}
    if(c==="'")quote=!quote;
    else if(!quote&&c==="("){if(depth++===0)start=i+1;}
    else if(!quote&&c===")"){if(--depth<0)throw new Error("Invalid SQL VALUES syntax");if(depth===0)groups.push(s.slice(start,i));}
  }
  if(quote||depth!==0||!groups.length)throw new Error("Invalid SQL VALUES syntax");
  return groups.map(g=>{
    const vals=[];let v="",q=false;
    for(let i=0;i<g.length;i++){
      const c=g[i];
      if(q&&c==="\\"){v+=c;if(i+1<g.length)v+=g[++i];}
      else if(q&&c==="'"&&g[i+1]==="'"){v+="''";i++;}
      else if(c==="'"){q=!q;v+=c;}
      else if(!q&&c===","){vals.push(sqlVal(v.trim()));v="";}
      else v+=c;
    }
    vals.push(sqlVal(v.trim()));return vals;
  });
}
async function importSql(db,ds,source,created) {
  const defs=new Map(),inserts=[];
  for(const st of splitSql(source)){
    let m=st.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:[\x60"' ])?([A-Za-z_][\w]*)(?:[\x60"' ])?\s*\(([\s\S]*)\)\s*(?:ENGINE\s*=\s*\w+)?(?:\s+DEFAULT\s+CHARSET\s*=\s*\w+)?(?:\s+COLLATE\s*=\s*\w+)?\s*$/i);
    if(m){
      const cols=[];
      for(const part of splitSqlList(m[2])){
        const c=part.trim().match(/^(?:[\x60"' ])?([A-Za-z_][\w]*)(?:[\x60"' ])?\s+(?:TINYINT|SMALLINT|MEDIUMINT|INT|INTEGER|BIGINT|TEXT|MEDIUMTEXT|LONGTEXT|VARCHAR|CHAR|REAL|FLOAT|DOUBLE|NUMERIC|DECIMAL|DATE|DATETIME|TIMESTAMP|BLOB|BOOLEAN|ENUM|JSON)\b/i);
        if(c)cols.push(c[1]);
      }
      if(!cols.length)throw new Error("Could not read columns for SQL table "+m[1]);
      defs.set(m[1],cols);continue;
    }
    m=st.match(/^INSERT\s+(?:IGNORE\s+)?INTO\s+(?:[\x60"' ])?([A-Za-z_][\w]*)(?:[\x60"' ])?\s*(?:\(([^)]*)\))?\s+VALUES\s+([\s\S]+)$/i);
    if(m)inserts.push({table:m[1],cols:m[2]?splitSqlList(m[2]).map(x=>x.trim().replace(/^[\x60"']|[\x60"']$/g,"")):null,groups:parseValues(m[3])});
    else if(/^(?:SET\s+|LOCK\s+TABLES\b|UNLOCK\s+TABLES\b|ALTER\s+TABLE\b[\s\S]*\b(?:DISABLE|ENABLE)\s+KEYS\b|DROP\s+TABLE\b|PRAGMA\s+)/i.test(st))continue;
    else throw new Error("Unsupported SQL statement. Supported: CREATE TABLE and INSERT INTO ... VALUES, plus common MySQL dump setup/lock statements. Other DDL or data statements are not executed.");
  }
  if(!inserts.length)throw new Error("No supported INSERT statements found in SQL file");
  const grouped=new Map();
  for(const item of inserts){
    const cols=item.cols||defs.get(item.table);
    if(!cols||!cols.length)throw new Error("Missing CREATE TABLE column definition for "+item.table);
    if(item.groups.some(r=>r.length!==cols.length))throw new Error("Column/value count mismatch in "+item.table);
    if(!grouped.has(item.table))grouped.set(item.table,[]);
    for(const values of item.groups)grouped.get(item.table).push(Object.fromEntries(cols.map((c,i)=>[c,values[i]])));
  }
  const counts={};
  for(const [table,rows] of grouped)counts[table]=await createAndInsert(db,ds,table,rows,created);
  return counts;
}
async function createAndInsert(db, ds, logical, rows, created) {
  if(!rows.length) throw new Error("No records found in "+logical);
  if(!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(logical)) throw new Error("Unsupported table name: "+logical);
  const cols=[...new Set(rows.flatMap(Object.keys))];
  if(!cols.length || cols.length>80) throw new Error("Invalid or too many columns");
  cols.forEach(ident);
  const physical=physicalName(ds,logical); created.push(physical);
  await db.prepare("CREATE TABLE "+ident(physical)+" ("+cols.map(c=>ident(c)+" TEXT").join(",")+")").run();
  for(let i=0;i<rows.length;i+=40){
    const batch=rows.slice(i,i+40).map(r=>db.prepare("INSERT INTO "+ident(physical)+" ("+cols.map(ident).join(",")+") VALUES ("+cols.map(()=>"?").join(",")+")").bind(...cols.map(c=>r[c]==null?null:String(r[c]))));
    await db.batch(batch);
  }
  await db.prepare("INSERT INTO _fx_tables(dataset_id,table_name,physical_name,row_count,columns_json) VALUES(?,?,?,?,?)").bind(ds,logical,physical,rows.length,JSON.stringify(cols)).run();
  return rows.length;
}
async function importSql(db,ds,source,created) {
  const defs=new Map(), inserts=[];
  for(const st of splitSql(source)){
    let m=st.match(/^CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(?:[`"' ])?([A-Za-z_][\\w]*)(?:[`"' ])?\\s*\\(([\\s\\S]*)\\)\\s*(?:ENGINE\\s*=\\s*\\w+)?(?:\\s+DEFAULT\\s+CHARSET\\s*=\\w+)?(?:\\s+COLLATE\\s*=\\w+)?\\s*$/i);
    if(m){
      const cols=[];
      for(const part of splitSqlList(m[2])){
        const c=part.trim().match(/^(?:[`"' ])?([A-Za-z_][\\w]*)(?:[`"' ])?\\s+(?:TINYINT|SMALLINT|MEDIUMINT|INT|INTEGER|BIGINT|TEXT|MEDIUMTEXT|LONGTEXT|VARCHAR|CHAR|REAL|FLOAT|DOUBLE|NUMERIC|DECIMAL|DATE|DATETIME|TIMESTAMP|BLOB|BOOLEAN|ENUM|JSON)\\b/i);
        if(c)cols.push(c[1]);
      }
      if(!cols.length)throw new Error("Could not read columns for SQL table "+m[1]);
      defs.set(m[1],cols);continue;
    }
    m=st.match(/^INSERT\\s+(?:IGNORE\\s+)?INTO\\s+(?:[`"' ])?([A-Za-z_][\\w]*)(?:[`"' ])?\\s*(?:\\(([^)]*)\\))?\\s+VALUES\\s+([\\s\\S]+)$/i);
    if(m)inserts.push({table:m[1],cols:m[2]?splitSqlList(m[2]).map(x=>x.trim().replace(/^[`"']|[`"']$/g,"")):null,groups:parseValues(m[3])});
    else if(/^(?:SET\\s+|LOCK\\s+TABLES\\b|UNLOCK\\s+TABLES\\b|ALTER\\s+TABLE\\b[\\s\\S]*\\b(?:DISABLE|ENABLE)\\s+KEYS\\b|DROP\\s+TABLE\\b|PRAGMA\\s+)/i.test(st))continue;
    else throw new Error("Unsupported SQL statement. Supported: CREATE TABLE and INSERT INTO ... VALUES, plus common MySQL dump setup/lock statements. Other DDL or data statements are not executed.");
  }
  if(!inserts.length)throw new Error("No supported INSERT statements found in SQL file");
  const grouped=new Map();
  for(const item of inserts){
    const cols=item.cols||defs.get(item.table);
    if(!cols||!cols.length)throw new Error("Missing CREATE TABLE column definition for "+item.table);
    if(item.groups.some(r=>r.length!==cols.length))throw new Error("Column/value count mismatch in "+item.table);
    if(!grouped.has(item.table))grouped.set(item.table,[]);
    for(const values of item.groups)grouped.get(item.table).push(Object.fromEntries(cols.map((c,i)=>[c,values[i]])));
  }
  const counts={};
  for(const [table,rows] of grouped)counts[table]=await createAndInsert(db,ds,table,rows,created);
  return counts;
}
async function cleanup(db, ds, created) {
  for(const table of created){try{await db.prepare("DROP TABLE IF EXISTS "+ident(table)).run();}catch{}}
  try{await db.prepare("DELETE FROM _fx_tables WHERE dataset_id=?").bind(ds).run();}catch{}
  try{await db.prepare("DELETE FROM _fx_datasets WHERE id=?").bind(ds).run();}catch{}
}
export default {
  async fetch(req,env) {
    const origin=req.headers.get("Origin")||"", cors=headersFor(origin);
    if(req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
    try {
      if(!env.DB) return json({error:"D1 binding DB is missing"},503,origin);
      await ensure(env.DB);
      const url=new URL(req.url), path=url.pathname;
      if(path==="/health" && req.method==="GET") return json({ok:true,service:"FXRHAN OSINT API",storage:"D1",supported:["CSV","JSON","limited SQL"]},200,origin);
      if(path==="/api/import" && req.method==="POST"){
        if(!validAdmin(req,env)) return json({error:"Admin key required"},401,origin);
        if(!await rateCheck(env.DB,req.headers.get("CF-Connecting-IP")||"unknown","import",5,3600)) return json({error:"Import rate limit reached. Try again later."},429,origin);
        const form=await req.formData(), file=form.get("file");
        if(!(file instanceof File)) return json({error:"Upload a file using the file field"},400,origin);
        if(file.size===0) return json({error:"The selected file is empty"},400,origin);
        if(file.size>5*1024*1024) return json({error:"Maximum upload size is 5 MB"},413,origin);
        const name=file.name||"dataset", ext=name.split(".").pop().toLowerCase(), ds=crypto.randomUUID(), created=[];
        try {
          let tables={};
          if(ext==="csv"){
            const rows=csvParse(await file.text());
            const logical=(name.replace(/\.[^.]+$/,"").toLowerCase().replace(/[^a-z0-9_]/g,"_").replace(/^[^a-z_]+/,"data_")||"dataset").slice(0,55);
            tables={[logical]:await createAndInsert(env.DB,ds,logical,rows,created)};
          } else if(ext==="json"){
            const data=JSON.parse(await file.text());
            const rows=Array.isArray(data)?data:(Array.isArray(data?.data)?data.data:null);
            if(!rows?.length || rows.some(x=>!x||typeof x!=="object"||Array.isArray(x))) throw new Error("JSON must be an array of objects, or an object containing data:[...]");
            tables={data:await createAndInsert(env.DB,ds,"data",rows,created)};
          } else if(ext==="sql"){
            tables=await importSql(env.DB,ds,await file.text(),created);
          } else {
            return json({error:"Format not enabled yet. Current importer supports CSV, JSON and a limited CREATE TABLE + INSERT SQL subset. SQLite, XML, ZIP and encrypted formats need dedicated adapters."},415,origin);
          }
          const datasetApiKey = makeApiKey();
          const apiKeyHash = await sha256Hex(datasetApiKey);
          await env.DB.prepare("INSERT INTO _fx_datasets(id,name,created_at,format,api_key_hash) VALUES(?,?,?,?,?)").bind(ds,name,new Date().toISOString(),ext,apiKeyHash).run();
          return json({ok:true,dataset_id:ds,file:name,format:ext,tables,api_base:"/api/data/"+ds,api_key:datasetApiKey,auth:"Save this dataset-specific key now; it is shown only once. Send it in X-API-Key."},201,origin);
        } catch(e) { await cleanup(env.DB,ds,created); throw e; }
      }
      const rotateMatch = path.match(/^\/api\/keys\/rotate\/([a-f0-9-]{36})$/);
      if(rotateMatch && req.method==="POST"){
        if(!validAdmin(req,env)) return json({error:"Admin key required"},401,origin);
        const exists = await env.DB.prepare("SELECT id FROM _fx_datasets WHERE id=?").bind(rotateMatch[1]).first();
        if(!exists) return json({error:"Dataset not found"},404,origin);
        const nextKey = makeApiKey(), nextHash = await sha256Hex(nextKey);
        await env.DB.prepare("UPDATE _fx_datasets SET api_key_hash=? WHERE id=?").bind(nextHash,rotateMatch[1]).run();
        return json({ok:true,dataset_id:rotateMatch[1],api_key:nextKey,message:"Previous key revoked. Save this new key; it is shown only once."},200,origin);
      }
      const revokeMatch = path.match(/^\/api\/keys\/revoke\/([a-f0-9-]{36})$/);
      if(revokeMatch && req.method==="POST"){
        if(!validAdmin(req,env)) return json({error:"Admin key required"},401,origin);
        const result = await env.DB.prepare("UPDATE _fx_datasets SET api_key_hash=NULL WHERE id=?").bind(revokeMatch[1]).run();
        if(!result.meta?.changes) return json({error:"Dataset not found"},404,origin);
        return json({ok:true,dataset_id:revokeMatch[1],message:"Dataset API key revoked. All API-key access is now blocked; admin access remains."},200,origin);
      }
      if(path==="/api/datasets" && req.method==="GET"){
        if(!validAdmin(req,env)) return json({error:"Admin key required"},401,origin);
        if(!await rateCheck(env.DB,req.headers.get("CF-Connecting-IP")||"unknown","read",100,60)) return json({error:"Rate limit reached. Try again in one minute."},429,origin);
        const r=await env.DB.prepare("SELECT id,name,created_at,format FROM _fx_datasets ORDER BY created_at DESC LIMIT 100").all();
        return json(r.results,200,origin);
      }
      const match=path.match(/^\/api\/data\/([a-f0-9-]{36})(?:\/([A-Za-z_][\w]*))?$/);
      if(match && req.method==="GET"){
        if(!await validDatasetRead(req,env,match[1])) return json({error:"Valid dataset API key or admin key required"},401,origin);
        if(!await rateCheck(env.DB,req.headers.get("CF-Connecting-IP")||"unknown","read",100,60)) return json({error:"Rate limit reached. Try again in one minute."},429,origin);
        const ds=match[1], table=match[2];
        if(!table){
          const r=await env.DB.prepare("SELECT table_name,row_count,columns_json FROM _fx_tables WHERE dataset_id=?").bind(ds).all();
          return json({dataset_id:ds,tables:r.results.map(x=>({name:x.table_name,rows:x.row_count,columns:JSON.parse(x.columns_json)}))},200,origin);
        }
        const meta=await env.DB.prepare("SELECT physical_name,columns_json FROM _fx_tables WHERE dataset_id=? AND table_name=?").bind(ds,table).first();
        if(!meta) return json({error:"Table not found"},404,origin);
        const limit=Math.min(100,Math.max(1,Number(url.searchParams.get("limit")||50)||50));
        const offset=Math.max(0,Number(url.searchParams.get("offset")||0)||0);
        const rows=await env.DB.prepare("SELECT * FROM "+ident(meta.physical_name)+" LIMIT ? OFFSET ?").bind(limit,offset).all();
        return json({dataset_id:ds,table,columns:JSON.parse(meta.columns_json),limit,offset,rows:rows.results},200,origin);
      }
      return json({error:"Not found"},404,origin);
    } catch(e) { return json({error:e?.message||"Request failed"},400,origin); }
  }
};
// Named exports keep the SQL parser independently testable in Node.js.
export { splitSql, splitSqlList, sqlVal, parseValues, importSql };
