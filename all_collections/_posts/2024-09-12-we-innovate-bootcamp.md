---
title: What I learned at the WE INNOVATE cybersecurity bootcamp
description: Five weeks of SOC operations, SOC engineering, incident response and security testing, and the projects that came out of it.
date: 2024-09-12
last_modified_at: 2026-12-26
categories: [Training]
image: /assets/images/2024-09-12-we-innovate-bootcamp/thumb.png
images: /assets/images/2024-09-12-we-innovate-bootcamp
---

In summer 2024 I completed the WE INNOVATE Cyber Security Bootcamp, a five-week programme that mixed teaching with team projects. It covered both sides of a SOC: analysing alerts, and building the systems that produce them. This is a summary of what we covered and what I built.

{% include figure.html src="thumb.png" alt="WE Innovate Cyber Security Bootcamp, summer 2024, with the logos of WE, EG-CERT, NTRA, ITI and ZeroSploit" w="1918" h="1077" %}

## Foundations

**Linux.** We worked through system administration basics and the Bandit challenges from OverTheWire, which build command-line skills through small puzzles.

**Active Directory.** We covered the parts that matter most for defence: Windows Event Forwarding for collecting logs centrally, the SYSVOL share that distributes policies and logon scripts, and Rights Management Services for controlling access to documents.

**Networking.** I configured Snort 3 as an intrusion detection system and wrote rules for it. We also looked at unified threat management, which combines several network defences in one product.

## SOC analysis

We used IBM QRadar and Elastic Stack to monitor events and investigate alerts. In QRadar, I learned to:

- Write detection rules, for example for repeated failed logins.
- Query events and flows with the Ariel Query Language (AQL).
- Extract fields from raw logs with regular expressions.
- Enrich logs with extra context to make alerts more accurate.

We also studied how QRadar works inside: the Flow Collector gathers network traffic, the Custom Rules Engine tests events against rules, and the Magistrate creates and stores offenses.

## SOC engineering

The engineering track covered building the platform. I deployed Elasticsearch and Kibana both directly on a server and in Docker, and used Logstash and Fluent Bit to forward and transform logs.

We used a model that divides SOC engineering into three roles:

1. **Platform engineering** builds and maintains the infrastructure.
2. **Detection engineering** creates and tunes the detections.
3. **SOC operations engineering** manages alerts and incidents.

I found this helpful for understanding which problems belong to whom.

## Incident response

My team wrote two incident reports: one on a ransomware attack modelled on LockBit 3.0, and one on a stolen laptop. Working through a case from detection to resolution made one distinction very clear. Short-term containment stops the damage now, and long-term containment keeps the business running while you fix the cause.

## Offensive security

Defenders need to know what they are looking for, so we also covered attack techniques:

- **Shells.** Reverse shells are often preferred to bind shells because many firewalls block incoming connections but allow outgoing ones.
- **Web.** We exploited cross-site scripting, then used a Content Security Policy to limit its impact.
- **Networks.** We used CrackMapExec to find weaknesses in a Windows network.
- **Phishing.** We traced redirects and POST requests to see where stolen credentials were sent.

## Projects

Several projects from the bootcamp became posts on this site:

- [Three Snort rules, tested]({{ site.baseurl }}{% post_url 2024-08-22-snort-rules %})
- [Building a SIEM lab with Elastic]({{ site.baseurl }}{% post_url 2024-09-08-elastic-stack %})
- [Shipping logs with Fluent Bit]({{ site.baseurl }}{% post_url 2024-09-09-fluent-bit-pipeline %})
- [Automating IP reputation checks with Tines]({{ site.baseurl }}{% post_url 2024-09-10-a-bite-of-SOAR-with-tines %})

The final week covered freelancing, presenting and business modelling.

## What stayed with me

The most valuable part was seeing the whole chain. A detection rule depends on a well-parsed log, which depends on a working pipeline, and an alert only matters if someone can act on it. The bootcamp gave me a chance to work on every link, much of it alongside teammates who were solving the same problems.
