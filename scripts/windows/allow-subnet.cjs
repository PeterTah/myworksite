/*
 * Preloaded into the server (node --require) when start-logbook.ps1 gets -AllowSubnet.
 * Only this computer and the IPv4 subnet in LOGBOOK_ALLOW_SUBNET (e.g. 192.168.1.0/24) may connect.
 * It also drops any x-forwarded-for header sent by the client: Next.js then records the real address,
 * so another device can't pretend to be this computer (see lib/folder-mapping/guard.ts).
 */
const http = require('node:http');
const net = require('node:net');

const [address, prefix] = (process.env.LOGBOOK_ALLOW_SUBNET || '').split('/');
const allowed = new net.BlockList();
allowed.addSubnet(address, Number(prefix), 'ipv4'); // throws on a bad value, so the server won't start unprotected
allowed.addSubnet('127.0.0.0', 8, 'ipv4');
allowed.addAddress('::1', 'ipv6');

function isAllowed(remote) {
  const ip = (remote || '').replace(/^::ffff:/i, '');
  const family = net.isIP(ip);
  return family !== 0 && allowed.check(ip, family === 6 ? 'ipv6' : 'ipv4');
}

const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (event, ...args) {
  if (event === 'connection' && !isAllowed(args[0].remoteAddress)) {
    args[0].destroy();
    return true;
  }
  if (event === 'request' || event === 'upgrade') delete args[0].headers['x-forwarded-for'];
  return emit.call(this, event, ...args);
};
