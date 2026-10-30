const fs = require("fs");
const s = fs.readFileSync("src/pages/ContractServiceProfile.jsx", "utf8");
const lines = s.split(/\r?\n/);
for (let i = 140; i < 150; i++) console.log(i + 1 + ": " + lines[i]);
