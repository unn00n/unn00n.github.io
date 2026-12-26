---
title: Capturing HTTP traffic to a local Apache server with Wireshark
description: Host a page on a Kali VM, request it from other devices and read the HTTP exchange, including what to do when Wireshark sees nothing.
date: 2024-08-10
last_modified_at: 2026-12-26
categories: [Network Security]
image: /assets/images/2024-08-10-setup-apache-server/thumb1.jpeg
images: /assets/images/2024-08-10-setup-apache-server
---

This lab puts a one-page website on an Apache server and captures the requests to it. The goal is to see exactly what HTTP exposes on the wire. The server is a Kali Linux VM in VirtualBox, and Wireshark runs on the Windows host.

## Set up Apache

Install Apache and start the service:

```bash
sudo apt update
sudo apt install apache2
sudo systemctl start apache2
sudo systemctl status apache2
```

{% include figure.html src="7.png" alt="Output of systemctl status apache2 showing the service as active and running" caption="Apache is running. On Kali the service is disabled at boot by default, so it has to be started by hand." w="940" h="381" %}

Replace the default page with something easy to recognise in a capture:

```bash
sudo nano /var/www/html/index.html
```

```html
<html>
<head>
    <title>Hello World</title>
</head>
<body>
    <h1>Hello World</h1>
</body>
</html>
```

Open `http://localhost/` on the VM to confirm it works.

{% include figure.html src="1.png" alt="Firefox on the Kali VM showing the Hello World page at localhost" w="1918" h="1012" %}

## Reach it from the host

I set the VM's network adapter to **Bridged Adapter** in VirtualBox. This gives the VM its own address on the local network. `ip a` showed it as `192.168.1.10`.

The page then loads from Windows at `http://192.168.1.10/`, and `curl` returns the same HTML:

{% include figure.html src="0.png" alt="Windows Command Prompt running curl against 192.168.1.10 and receiving the Hello World HTML" caption="The server is reachable from the Windows host." w="1417" h="235" %}

## When Wireshark shows no traffic

The page loaded, but Wireshark on the host captured no HTTP packets. I ruled out the usual causes first:

- Cleared the browser cache, so the page was fetched again and not served locally.
- Confirmed the address used `http://` and was not redirected to `https://`.
- Sent the request with `curl -v`, which has no cache.

None of these helped. Requests from an Android phone on the same Wi-Fi network did appear, which showed that the server and the capture filter were both fine. The problem was limited to traffic between the host and its own VM. A likely explanation is that VirtualBox's bridge driver passes that traffic along without it reaching the point where Wireshark listens.

### The fix

1. In VirtualBox, change the VM's adapter from **Bridged Adapter** to **Host-Only Adapter**.
2. Run `ip a` again. The address changed to `192.168.56.101`.
3. In Wireshark, capture on the VirtualBox host-only interface. On my machine it was listed as **Ethernet**.

{% include figure.html src="4.png" alt="Wireshark capturing on the Ethernet interface, with GET requests from 192.168.56.1 to 192.168.56.101 and 200 OK responses" caption="Host-to-VM traffic appears once Wireshark listens on the host-only interface." w="1743" h="745" %}

## Read the requests

Apply the display filter `http` to hide everything else.

{% include figure.html src="5.png" alt="Wireshark filtered to HTTP, listing requests from 192.168.1.2 to 192.168.1.10" caption="Requests from the Android phone, captured on Wi-Fi. The 404 is the browser asking for a favicon." w="1918" h="435" %}

Each request names the method, path, host and browser. Comparing the two devices shows how much the `User-Agent` header reveals.

{% include figure.html src="6.png" alt="Packet details of a GET request with an Android 8.1.0 Firefox user agent" caption="The request from the phone identifies Android 8.1.0 and Firefox 125." w="2000" h="452" %}

{% include figure.html src="8.png" alt="Packet details of a GET request with a Windows NT 10.0 Firefox user agent" caption="The request from the host identifies Windows and Firefox 110." w="2000" h="479" %}

## Read the responses

{% include figure.html src="9.png" alt="Packet details of a 200 OK response with server headers and the page's HTML" caption="The response, with the full page readable at the bottom." w="1745" h="887" %}

Two things stand out from a security point of view:

- **The content is fully readable.** Anyone on the path can see the page and anything submitted to it. This is why logins need HTTPS.
- **The server describes itself.** `Server: Apache/2.4.62 (Debian)` gives an attacker an exact version to look up. Setting `ServerTokens Prod` in Apache's configuration reduces it to `Apache`.

I use this same server in [Three Snort rules, tested]({{ site.baseurl }}{% post_url 2024-08-22-snort-rules %}) to detect a login form sent in plaintext.

## References

- [Install Apache2](https://ubuntu.com/server/docs/how-to/web-services/install-apache2/), Ubuntu Server documentation
- [Virtual networking](https://www.virtualbox.org/manual/ch06.html), VirtualBox manual
