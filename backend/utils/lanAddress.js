// Finds the LAN address other devices on the same network can reach.
//
// The password-reset link has to point at the FRONTEND host, and that host
// moves between networks (office Wi-Fi, home router, PLDT line, ...). Instead
// of hardcoding an address, the backend looks at its own network interfaces at
// the moment a link is built.
//
// Rules:
//   - IPv4 only, and only real adapters: loopback, link-local (169.254.x),
//     and virtual adapters (VMware / VirtualBox / Hyper-V / WSL / Docker /
//     VPN tunnels / TAP) are skipped.
//   - RFC1918 addresses (10/8, 172.16/12, 192.168/16) rank highest: those
//     are the ones a local network actually uses.
//   - A machine can have several adapters (Wi-Fi AND Ethernet AND a VPN), so
//     the candidates are scored rather than "the first non-internal address".
//   - Everything here is a LAN address. Nothing in this module makes a private
//     address reachable from the public internet - that is a network/router
//     concern, not an application one.

const os = require('node:os');
const dgram = require('node:dgram');

// Interface names of virtual/adapter noise that is not a real LAN link.
const VIRTUAL_INTERFACE = /virtual|vmware|vbox|hyper-?v|vethernet|loopback|tap|tun|docker|wsll|wsl|bluetooth|llwpc|teredo|isatap|npcap|zerotier|hamachi|tailscale|utun|awdl|clash|cisco|p|ppp|gnutun|mikrotik|wireguard/i;

// Names of real, physical adapters - a hint, used to break ties.
const PHYSICAL_INTERFACE = /wi-?fi|wireless|wlan|ethernet|eth|^en\d|^wl\d|lan|local area/i;

function isLoopback(address) {
  return /^127\./.test(address);
}

function isLinkLocal(address) {
  return /^169\.254\./.test(address);
}

function isPrivateIPv4(address) {
  return (
    /^10\./.test(address) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(address) ||
    /^192\.168\./.test(address)
  );
}

function isPublicIPv4(address) {
  return (
    /^\d{1,3}(\.\d{1,3}){3}$/.test(address) &&
    !isPrivateIPv4(address) &&
    !isLoopback(address) &&
    !isLinkLocal(address)
  );
}

/**
 * All plausible LAN addresses of this machine, best candidate first.
 * @param {object} [interfaces] node's os.networkInterfaces() shape (injectable for tests)
 * @returns {Array<{name: string, address: string, private: boolean, score: number}>}
 */
function listLanAddresses(interfaces = os.networkInterfaces()) {
  const candidates = [];

  for (const [name, entries] of Object.entries(interfaces || {})) {
    for (const entry of entries || []) {
      const family = entry.family;
      const isIPv4 = family === "IPv4" || family === 4;
      if (!isIPv4 || !entry.address) continue;
      if (entry.internal) continue;
      if (isLoopback(entry.address) || isLinkLocal(entry.address)) continue;

      const virtual = VIRTUAL_INTERFACE.test(name);
      const isPrivate = isPrivateIPv4(entry.address);

      let score = 0;
      if (!virtual) score += 4; // a real adapter beats a virtual one
      if (isPrivate) score += 2; // RFC1918 is what a LAN uses
      if (PHYSICAL_INTERFACE.test(name)) score += 1; // and a real adapter beats an unknown one
      if (isPublicIPv4(entry.address)) score -= 1; // a public address is rarely the LAN one

      candidates.push({ name, address: entry.address, private: isPrivate, virtual, score });
    }
  }

  // Stable sort: equally scored adapters keep the order the OS reports them
  // in, which is normally the primary adapter - "the first address" is only
  // used when the scores really tie.
  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

/**
 * The single best LAN address, or "" when the machine has none.
 * @returns {string}
 */
function detectLanAddress(interfaces) {
  const [best] = listLanAddresses(interfaces);
  return best ? best.address : "";
}

/**
 * The address the OS actually routes through - i.e. the one other devices on
 * the same network would use to reach this machine.
 *
 * A UDP socket is "connected" to a public address, which makes the kernel
 * pick the default route and report the local address of that interface.
 * No packet is ever sent (UDP connect only sets the peer), so this works
 * offline and costs nothing.
 *
 * @returns {Promise<string>} the local address, or "" when it cannot be found
 */
function detectPrimaryAddress() {
  return new Promise((resolve) => {
    let settled = false;
    const socket = dgram.createSocket("udp4");

    const finish = (value) => {
      if (settled) return;
      settled = true;
      try { socket.close(); } catch { /* already closed */ }
      resolve(value);
    };

    const timer = setTimeout(() => finish(""), 300);
    if (typeof timer.unref === "function") timer.unref();

    socket.on("error", () => finish(""));
    socket.on("connect", () => {
      clearTimeout(timer);
      const address = socket.address();
      finish(address && address.address ? address.address : "");
    });

    try {
      // Port 53 / any external address: only the route lookup matters.
      socket.connect(53, "8.8.8.8");
    } catch {
      clearTimeout(timer);
      finish("");
    }
  });
}

module.exports = {
  listLanAddresses,
  detectLanAddress,
  detectPrimaryAddress,
  isPrivateIPv4,
  isPublicIPv4,
  isLoopback,
  isLinkLocal,
};
