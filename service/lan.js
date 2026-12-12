'use strict';

const { BlockList, isIP } = require('node:net');
const { networkInterfaces } = require('node:os');

// BlockList also matches IPv4 subnets against IPv4-mapped IPv6 peers.
const local = new BlockList();
local.addSubnet('127.0.0.0', 8);
local.addSubnet('10.0.0.0', 8);
local.addSubnet('172.16.0.0', 12);
local.addSubnet('192.168.0.0', 16);
local.addSubnet('169.254.0.0', 16);
local.addAddress('::1', 'ipv6');
local.addSubnet('fe80::', 10, 'ipv6');
local.addSubnet('fc00::', 7, 'ipv6');

function isPrivateLanIp(address) {
  if (typeof address !== 'string') return false;
  const ip = address
    .trim()
    .replace(/^\[(.*)\]$/, '$1')
    .split('%')[0];
  const family = isIP(ip);
  return family !== 0 && local.check(ip, family === 6 ? 'ipv6' : 'ipv4');
}

function getLanIpv4() {
  let fallback = '127.0.0.1';
  for (const entry of Object.values(networkInterfaces()).flat()) {
    if (!entry || entry.internal || isIP(entry.address) !== 4 || !isPrivateLanIp(entry.address))
      continue;
    if (!entry.address.startsWith('169.254.')) return entry.address;
    if (fallback === '127.0.0.1') fallback = entry.address;
  }
  return fallback;
}

module.exports = { isPrivateLanIp, getLanIpv4 };
