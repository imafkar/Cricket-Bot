const db = require("./db");
if (!db.open()) process.exit(1);
try { console.log("Saved", db.backup()); }
finally { db.close(); }
