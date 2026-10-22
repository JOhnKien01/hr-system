const path = require('node:path');

// Load backend/.env.local relative to this file, so `node backend/server.js`
// behaves the same as starting from inside backend/.
require('dotenv').config({
  path: path.resolve(__dirname, process.env.ENV_FILE || '.env.local'),
});

const { testConnection } = require('./config/db');

// PH network ISP block workaround (opt-in): override the process-wide DNS
// resolution with public resolvers. This is a blunt instrument that affects
// every socket the process makes, so it only applies when explicitly enabled.
if (process.env.FORCE_PUBLIC_DNS === '1') {
  const dns = require('dns');
  dns.setServers((process.env.PUBLIC_DNS || '1.1.1.1,8.8.8.8').split(','));
}

testConnection();
const server = require('./app');

const PORT = process.env.PORT;

server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is Online and listening on port ${PORT}`);
});
