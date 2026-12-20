// Classifies how this PC reaches the HRIS server, so the client can show the
// path (same LAN, server hotspot, Tailscale, other route) without changing the
// connection or disabling any discovery method. Pure: the caller supplies the
// local IPv4 interfaces and the default gateway.

function ipv4ToInt(ip) {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = (value << 8) + n;
  }
  return value >>> 0;
}

function isTailscaleHost(host) {
  const h = String(host || '').trim().toLowerCase();
  if (!h) return false;
  if (/\.ts\.net$/.test(h)) return true;
  // Tailscale IPv4 addresses are in the 100.64.0.0/10 range.
  return /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(h);
}

function sameSubnet(ip, address, netmask) {
  const a = ipv4ToInt(ip);
  const b = ipv4ToInt(address);
  const m = ipv4ToInt(netmask);
  if (a == null || b == null || m == null) return false;
  return (a & m) === (b & m);
}

function classifyServerPath(host, entries, defaultGateway) {
  if (isTailscaleHost(host)) {
    return {
      kind: 'tailscale',
      label: 'Tailscale private network',
      detail: 'Traffic goes through the Tailscale tunnel.',
    };
  }
  const match = (entries || []).find((entry) => entry && entry.address && entry.netmask && sameSubnet(host, entry.address, entry.netmask));
  if (match) {
    const detail = `${match.name || 'network adapter'} (this PC ${match.address})`;
    // The server is the default gateway only when it provides the network
    // itself (Windows Mobile Hotspot); on a normal LAN the router is.
    if (defaultGateway && String(defaultGateway) === String(host)) {
      return { kind: 'hotspot', label: 'Server hotspot (server is the gateway)', detail };
    }
    return { kind: 'lan', label: 'Same network (LAN or Wi-Fi router)', detail };
  }
  return {
    kind: 'other',
    label: 'Another route (VPN or routed network)',
    detail: 'The server is outside this PC\'s local subnets.',
  };
}

module.exports = { classifyServerPath, isTailscaleHost, sameSubnet };
