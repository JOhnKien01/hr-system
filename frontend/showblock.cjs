const fs = require("fs");
const s = fs.readFileSync("C:/Users/John Kien/AppData/Local/Temp/opencode/f99_csp.jsx", "utf8");
const lines = s.split(/\r?\n/);
// print lines 116..230
for (let i = 115; i < 230; i++) console.log(i + 1 + ": " + lines[i]);
