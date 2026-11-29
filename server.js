
require("dotenv").config();
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const multer = require("multer");
const cloudinary = require("cloudinary").v2;
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const path = require("path");
const crypto = require("crypto");

const app = express();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("localhost")
    ? { rejectUnauthorized: false } : false
});
app.set("trust proxy", 1);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  store: new PgSession({ pool, tableName: "user_sessions", createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || "development-only-change-this",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 1000*60*60*24*7 }
}));
const publicFolder = path.join(__dirname, "public");

if (require("fs").existsSync(path.join(publicFolder, "index.html"))) {
  app.use(express.static(publicFolder));
} else {
  app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
  });

  const allowedFiles = [
    "style.css",
    "app.js",
    "data.js",
    "profile-art.png",
    "background-art.png"
  ];

  allowedFiles.forEach(file => {
    app.get(`/${file}`, (req, res) => {
      res.sendFile(path.join(__dirname, file));
    });
  });
}

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});
let upload;
if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
  const storage = new CloudinaryStorage({
    cloudinary,
    params: { folder: "my-angels-day", resource_type: "auto" }
  });
  upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });
} else {
  upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
}

const schema = `
CREATE TABLE IF NOT EXISTS survey_submissions (
 id BIGSERIAL PRIMARY KEY, visitor_name TEXT DEFAULT 'Visitor',
 answers JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS quiz_submissions (
 id BIGSERIAL PRIMARY KEY, visitor_name TEXT DEFAULT 'Visitor',
 answers JSONB NOT NULL, correct_count INT NOT NULL, total INT NOT NULL,
 percentage INT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS chat_messages (
 id BIGSERIAL PRIMARY KEY,
 role TEXT NOT NULL CHECK(role IN ('admin','second_admin')),
 body TEXT NOT NULL,
 created_at TIMESTAMPTZ DEFAULT NOW(),
 delivered_at TIMESTAMPTZ,
 read_at TIMESTAMPTZ
);

ALTER TABLE chat_messages
ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;

ALTER TABLE chat_messages
ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS chat_presence (
 role TEXT PRIMARY KEY CHECK(role IN ('admin','second_admin')),
 last_seen TIMESTAMPTZ DEFAULT NOW(),
 typing_until TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS private_media (
 id BIGSERIAL PRIMARY KEY, kind TEXT NOT NULL, url TEXT NOT NULL,
 original_name TEXT, created_by TEXT, created_at TIMESTAMPTZ DEFAULT NOW()
);`;
pool.query(schema).catch(e => console.error("Database initialization:", e.message));

const safeEqual = (a,b) => {
  const aa = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  return aa.length === bb.length && crypto.timingSafeEqual(aa,bb);
};
const requireEntry = (req,res,next) => req.session.entered ? next() : res.status(401).json({error:"Enter the site password first."});
const requireLogin = (req,res,next) => req.session.role ? next() : res.status(401).json({error:"Please log in."});
const requireAdmin = (req,res,next) => req.session.role === "admin" ? next() : res.status(403).json({error:"Admin access only."});

app.post("/api/entry", (req,res) => {
  if (!safeEqual(req.body.password, process.env.ENTRY_PASSWORD)) return res.status(401).json({error:"That entry password is not correct."});
  req.session.entered = true; res.json({ok:true});
});
app.post("/api/login", requireEntry, (req,res) => {
  const {username,password} = req.body;
  let role = null;
  if (safeEqual(username,process.env.ADMIN_USERNAME) && safeEqual(password,process.env.ADMIN_PASSWORD)) role="admin";
  if (safeEqual(username,process.env.SECOND_ADMIN_USERNAME) && safeEqual(password,process.env.SECOND_ADMIN_PASSWORD)) role="second_admin";
  if (!role) return res.status(401).json({error:"Username or password is incorrect."});
  req.session.role = role; req.session.username = username;
  res.json({ok:true, role, username});
});
app.post("/api/logout", (req,res) => req.session.destroy(()=>res.json({ok:true})));
app.get("/api/me", (req,res) => res.json({entered:!!req.session.entered, role:req.session.role||null, username:req.session.username||null}));

app.post("/api/survey", requireEntry, async (req,res) => {
  const answers = req.body.answers;
  if (!Array.isArray(answers) || answers.length !== 29 || answers.some(a=>!["Yes","No","Maybe"].includes(a))) return res.status(400).json({error:"Please complete all 29 survey stages."});
  await pool.query("INSERT INTO survey_submissions(answers) VALUES($1)",[JSON.stringify(answers)]);
  res.json({ok:true});
});
app.post("/api/quiz", requireEntry, async (req,res) => {
  const answers = req.body.answers;
  if (!Array.isArray(answers) || answers.length !== 29) return res.status(400).json({error:"Please answer all 29 questions."});
  const count = Number(req.body.correctCount);
  if (!Number.isInteger(count) || count < 0 || count > 29) return res.status(400).json({error:"Invalid score."});
  const pct = Math.round(count/29*100);
  const result = await pool.query("INSERT INTO quiz_submissions(answers,correct_count,total,percentage) VALUES($1,$2,29,$3) RETURNING id,correct_count,total,percentage,created_at",
    [JSON.stringify(answers),count,pct]);
  res.json({ok:true,result:result.rows[0]});
});
app.get("/api/results", requireEntry, requireAdmin, async (req,res) => {
  const [s,q] = await Promise.all([
    pool.query("SELECT id,answers,created_at FROM survey_submissions ORDER BY created_at DESC"),
    pool.query("SELECT id,answers,correct_count,total,percentage,created_at FROM quiz_submissions ORDER BY created_at DESC")
  ]);
  res.json({surveys:s.rows, quizzes:q.rows});
});
// GET CHAT MESSAGES
app.get("/api/chat", requireEntry, requireLogin, async (req, res) => {
  const otherRole = req.session.role === "admin"
    ? "second_admin"
    : "admin";

  await pool.query(
    `UPDATE chat_messages
     SET delivered_at = NOW()
     WHERE role = $1 AND delivered_at IS NULL`,
    [otherRole]
  );

  const r = await pool.query(
    `SELECT id, role, body, created_at, delivered_at, read_at
     FROM chat_messages
     ORDER BY id ASC
     LIMIT 300`
  );

  res.json(r.rows);
});

// SEND MESSAGE
app.post("/api/chat", requireEntry, requireLogin, async (req, res) => {
  const body = String(req.body.body || "").trim().slice(0, 2000);

  if (!body) {
    return res.status(400).json({ error: "Write a message first." });
  }

  const r = await pool.query(
    `INSERT INTO chat_messages(role, body)
     VALUES($1, $2)
     RETURNING *`,
    [req.session.role, body]
  );

  res.json(r.rows[0]);
});

// UPDATE ONLINE STATUS AND TYPING
app.post("/api/chat/presence", requireEntry, requireLogin, async (req, res) => {
  const role = req.session.role;
  const typing = req.body.typing === true;

  await pool.query(
    `INSERT INTO chat_presence(role, last_seen, typing_until)
     VALUES($1, NOW(), CASE WHEN $2 THEN NOW() + INTERVAL '5 seconds' ELSE NULL END)
     ON CONFLICT(role)
     DO UPDATE SET
       last_seen = NOW(),
       typing_until = CASE WHEN $2
         THEN NOW() + INTERVAL '5 seconds'
         ELSE NULL
       END`,
    [role, typing]
  );

  res.json({ ok: true });
});

// GET ONLINE STATUS
app.get("/api/chat/status", requireEntry, requireLogin, async (req, res) => {
  const r = await pool.query(
    `SELECT role, last_seen, typing_until
     FROM chat_presence`
  );

  const now = Date.now();

  const result = r.rows.map(u => ({
    role: u.role,
    online: now - new Date(u.last_seen).getTime() < 45000,
    last_seen: u.last_seen,
    typing: u.typing_until && new Date(u.typing_until).getTime() > now
  }));

  res.json(result);
});

// MARK MESSAGES AS READ
app.post("/api/chat/read", requireEntry, requireLogin, async (req, res) => {
  const otherRole = req.session.role === "admin"
    ? "second_admin"
    : "admin";

  await pool.query(
    `UPDATE chat_messages
     SET read_at = NOW()
     WHERE role = $1 AND read_at IS NULL`,
    [otherRole]
  );

  res.json({ ok: true });
});
app.post("/api/chat", requireEntry, requireLogin, async (req,res) => {
  const body = String(req.body.body||"").trim().slice(0,2000);
  if (!body) return res.status(400).json({error:"Write a message first."});
  const r = await pool.query("INSERT INTO chat_messages(role,body) VALUES($1,$2) RETURNING *",[req.session.role,body]);
  res.json(r.rows[0]);
});
app.get("/api/media", requireEntry, requireLogin, async (req,res) => {
  const r = await pool.query("SELECT id,kind,url,original_name,created_by,created_at FROM private_media ORDER BY created_at DESC");
  res.json(r.rows);
});
app.post("/api/media", requireEntry, requireLogin, (req,res,next) => {
  if (!process.env.CLOUDINARY_CLOUD_NAME) return res.status(503).json({error:"Private media upload needs Cloudinary storage configured in the hosting environment."});
  upload.single("file")(req,res,async err=>{
    if(err) return res.status(400).json({error:err.message});
    if(!req.file) return res.status(400).json({error:"Choose an image or video."});
    try {
      const kind = req.file.mimetype.startsWith("video/") ? "video" : "image";
      const r = await pool.query("INSERT INTO private_media(kind,url,original_name,created_by) VALUES($1,$2,$3,$4) RETURNING *",
        [kind,req.file.path,req.file.originalname,req.session.username]);
      res.json(r.rows[0]);
    } catch(e){ next(e); }
  });
});
app.delete("/api/media/:id", requireEntry, requireAdmin, async (req,res) => {
  await pool.query("DELETE FROM private_media WHERE id=$1",[req.params.id]); res.json({ok:true});
});
app.get("/health", (req,res)=>res.send("ok"));
app.use((err,req,res,next)=>{ console.error(err); res.status(500).json({error:"Something went wrong. Please try again."}); });
const port = process.env.PORT || 3000;
app.listen(port,()=>console.log(`My Angel's day running on ${port}`));
