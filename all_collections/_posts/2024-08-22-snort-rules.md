---
title: "Three Snort rules, tested: ping flood, plaintext login and foreign traffic"
description: Three detection scenarios in a small lab, with the rule I ran, the alert it produced and what I would change before using it in production.
date: 2024-08-22
last_modified_at: 2026-12-26
categories: [Network Security]
image: /assets/images/2024-08-22-snort-rules/thumb0.png
images: /assets/images/2024-08-22-snort-rules
---

Each scenario below follows the same pattern: generate the traffic, write a rule for it, check the alert, then look at where the rule falls short. The rules use Snort 2.9 syntax, which differs slightly from Snort 3.

## Rule 1: ping flood

A ping flood sends ICMP echo requests as fast as possible to exhaust the target. To generate one against a machine you own:

```bash
sudo ping -f <target-ip>
```

{% include figure.html src="0.jpg" alt="Terminal running sudo ping -f against 192.168.1.11" w="500" h="86" %}

A single ping is normal, so the rule has to look at the rate:

```text
alert icmp any any -> any any (msg:"Ping Flood detected"; threshold:type both, track by_src, count 100, seconds 1; sid:1000004; rev:1;)
```

`track by_src, count 100, seconds 1` means 100 packets from one source within one second. `type both` limits the output to one alert per interval, so the flood doesn't also flood the log.

{% include figure.html src="1.jpg" alt="Snort alert log showing one Ping Flood detected alert per second from 192.168.1.11 to 192.168.1.9" caption="One alert per second for as long as the flood runs." w="576" h="356" %}

### What I would change

The alerts name `192.168.1.11` as the source, which is the machine being flooded. The rule matches all ICMP, so it also counts the victim's replies. Adding `itype:8` limits it to echo requests and points the alert at the attacker:

```text
alert icmp any any -> $HOME_NET any (msg:"Ping flood detected"; itype:8; threshold:type both, track by_src, count 100, seconds 1; sid:1000004; rev:2;)
```

The in-rule `threshold` option is deprecated. New rules should use `detection_filter`, with an `event_filter` to limit the number of alerts.

## Rule 2: login sent in plaintext

A login form served over HTTP exposes the username and password to anyone who can capture the traffic. To test this, I hosted a basic form on the Apache server from [my earlier post]({{ site.baseurl }}{% post_url 2024-08-10-setup-apache-server %}).

{% include figure.html src="2.png" alt="HTML source of a login form that posts username and password fields" caption="The form posts its fields without encryption." w="575" h="164" %}

{% include figure.html src="3.png" alt="The login form in a browser with a username and password filled in" w="359" h="275" %}

The rule looks for the password field name in traffic to port 80:

```text
alert tcp any any -> any 80 (msg:"Unencrypted Login Detected - Test"; content:"password="; classtype:policy-violation; sid:1000016;)
```

{% include figure.html src="4.png" alt="Snort console showing an Unencrypted Login Detected alert for traffic to port 80" caption="Submitting the form triggers the alert." w="575" h="120" %}

### What I would change

The rule matches `password=` anywhere in the packet, including in a URL or a page about passwords. Restricting it to the body of a POST request removes most of that noise:

```text
alert tcp any any -> $HOME_NET 80 (msg:"Login submitted over plaintext HTTP"; flow:to_server,established; content:"POST"; http_method; content:"password="; http_client_body; nocase; classtype:policy-violation; sid:1000016; rev:2;)
```

It still depends on the field being named `password`. The lasting fix is to serve the form over HTTPS.

## Rule 3: traffic from outside the country

If a service is only meant for local users, requests from abroad may deserve attention. This rule alerts on HTTP requests from any address outside a list of ranges that cover Egypt:

```text
alert tcp ![41.0.0.0/8,156.0.0.0/12,197.0.0.0/8] any -> $HOME_NET 80 (msg:"Alert: HTTP Request from Outside Egypt"; flow:to_server,established; content:"GET"; http_method; classtype:policy-violation; sid:1000025;)
```

I connected the Windows machine to a VPN with an exit address in the United States, then opened the page on the Apache server.

{% include figure.html src="6.png" alt="An IP lookup page showing a public address located in Cheyenne, Wyoming, US" caption="The public address while the VPN was connected." w="576" h="191" %}

{% include figure.html src="7.png" alt="Snort console with two Traffic from outside Egypt alerts, one from 192.168.228.1 and one going to 172.64.149.23" caption="Alerts from an earlier version of the rule, SID 1000022, which matched traffic in both directions." w="576" h="74" %}

### What this test really shows

The rule fired, but not because of the VPN. The first alert's source is `192.168.228.1`, the host's private address, because traffic between a host and its own VM never passes through the VPN. The rule matched because a private address is not in the Egyptian list either. A valid test needs a server that is reachable from the internet.

Two more limits to know about:

- **The ranges are too broad.** All of `41.0.0.0/8` and `197.0.0.0/8` is assigned to Africa, not only Egypt. Use current country data, such as a GeoIP database, in place of hand-written ranges.
- **Private networks need an exception.** Without one, every internal client triggers the alert.

Location is also a weak signal, because an attacker can use a local VPN exit as easily as I used a foreign one. I would use this to add context to other alerts, not to block traffic.

## Summary

| Rule | Detects | Main weakness |
|---|---|---|
| Ping flood | 100 or more ICMP packets a second from one source | Counts replies unless limited to `itype:8` |
| Plaintext login | `password=` sent to port 80 | Depends on the field name |
| Foreign traffic | Sources outside listed ranges | Ranges are broad, and private addresses match |

The most useful habit from this lab was reading the source and destination of every alert. A rule that fires is not always a rule that works.
