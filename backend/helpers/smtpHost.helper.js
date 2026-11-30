import dns from "node:dns/promises";
import net from "node:net";

// Checks on the SMTP server a company enters in Settings -> Email.
// The backend connects to whatever host is saved there, so without these
// a company admin could point it at our own network (localhost, the
// database, cloud metadata at 169.254.169.254, ...). Only public mail
// servers on the usual SMTP ports are allowed.

// 25 plain, 465 SSL/TLS, 587 STARTTLS, 2525 common alternative.
export const ALLOWED_SMTP_PORTS = [25, 465, 587, 2525];

// Addresses that are not on the public internet.
const blocked = new net.BlockList();
blocked.addSubnet("0.0.0.0", 8, "ipv4");       // "this" network
blocked.addSubnet("10.0.0.0", 8, "ipv4");      // private
blocked.addSubnet("100.64.0.0", 10, "ipv4");   // carrier-grade NAT
blocked.addSubnet("127.0.0.0", 8, "ipv4");     // loopback
blocked.addSubnet("169.254.0.0", 16, "ipv4");  // link-local / cloud metadata
blocked.addSubnet("172.16.0.0", 12, "ipv4");   // private
blocked.addSubnet("192.0.0.0", 24, "ipv4");    // IETF protocol assignments
blocked.addSubnet("192.168.0.0", 16, "ipv4");  // private
blocked.addSubnet("198.18.0.0", 15, "ipv4");   // benchmarking
blocked.addSubnet("224.0.0.0", 4, "ipv4");     // multicast
blocked.addSubnet("240.0.0.0", 4, "ipv4");     // reserved + broadcast
blocked.addAddress("::", "ipv6");              // unspecified
blocked.addAddress("::1", "ipv6");             // loopback
blocked.addSubnet("fc00::", 7, "ipv6");        // unique local (private)
blocked.addSubnet("fe80::", 10, "ipv6");       // link-local
blocked.addSubnet("ff00::", 8, "ipv6");        // multicast

const isBlockedAddress = (address, family) => {
    // IPv4 written as IPv6 (::ffff:127.0.0.1) is checked as IPv4.
    const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) return blocked.check(mapped[1], "ipv4");
    return blocked.check(address, family === 6 ? "ipv6" : "ipv4");
};

// Throws (with a message an admin can read) unless every address the host
// resolves to is public. Returns the address to connect to: callers must
// connect to exactly this IP, not the name, or the DNS answer could change
// to an internal address between this check and the connection.
export const assertPublicSmtpHost = async (host) => {
    const name = String(host ?? "").trim().toLowerCase();
    if (!name || name === "localhost" || name.endsWith(".localhost")) {
        throw new Error("This SMTP host isn't allowed. Use your mail provider's public server, e.g. smtp.zoho.in");
    }

    let addresses;
    try {
        addresses = await dns.lookup(name, { all: true });
    } catch {
        throw new Error(`The host "${name}" couldn't be found. Check the SMTP host name.`);
    }

    if (!addresses.length || addresses.some(({ address, family }) => isBlockedAddress(address, family))) {
        throw new Error("This SMTP host points to a private or internal address. Use your mail provider's public server.");
    }

    return addresses[0].address;
};
