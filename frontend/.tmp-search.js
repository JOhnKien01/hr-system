const fs = require('fs');
const content = fs.readFileSync('src/utils/generateCOE.js', 'latin1');

// Find the sentence construction
const patterns = ['his employment', 'her employment', 'is an employee', 'Below are the details'];
for (const pat of patterns) {
    const matches = [];
    let m;
    while ((m = new RegExp(`.{0,60}${pat}.{0,60}`, 'i').exec(content)) !== null) {
        matches.push(m[0]);
        if (matches.length >= 3) break;
    }
    console.log(`Pattern "${pat}": ${matches.length} matches`);
    matches.forEach((x, i) => console.log(`  ${i+1}: ${x.substring(0, 80)}`));
}

// Also check for the name text construction
const nameMatch = content.match(/nameText.*?join\(/);
if (nameMatch) {
    console.log('\nnameText section:');
    console.log(nameMatch[0].substring(0, 200));
}

// Check for put() calls that draw the certificate text
const putMatches = content.match(/put\(.*?employment/gi);
if (putMatches) {
    console.log('\nput() with employment:');
    putMatches.forEach(m => console.log(m.substring(0, 100)));
}