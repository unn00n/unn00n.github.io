---
title: "IEEE Victoris 4.0 finals: all four forensics challenges"
description: Writeups for B0x, Illusion, SilentBite and FindEvil, covering Windows activity history, resident MFT data, timelines and web logs.
date: 2025-09-25
last_modified_at: 2026-12-26
categories: [CTF Writeups, Digital Forensics]
image: /assets/images/2025-09-25-B0x/2025-09-257.15.27.jpeg
images: /assets/images/2025-09-25-B0x
---

My team took third place in the finals of the IEEE Victoris 4.0 CTF. These are my solutions to all four forensics challenges. I solved B0x with first blood, and finished Illusion after the competition ended.

| Challenge | Points | Key technique |
|---|---|---|
| B0x | 500 | Reading small files directly from the `$MFT` |
| Illusion | 500 | Building a timeline around a suspicious executable |
| SilentBite | 370 | Finding an out-of-place folder and checking strings |
| FindEvil | 370 | Filtering POST requests in web server logs |

## B0x

{% include figure.html src="2025-09-25-B0x.png" alt="Challenge card for B0x: an attacker breached a company server and stole sensitive data, find the exfiltrated data" w="479" h="427" %}

The archive contains a partial copy of a Windows `C:` drive and the logs of the tool that collected it.

{% include figure.html src="20250925141612.png" alt="Three collection log files and a folder named C" w="618" h="186" %}

### Start with what changed last

In a triage collection, the most recently changed files are often the most relevant. This lists every file, newest first:

```bash
find . -type f -printf '%T@ %p\n' | sort -nr | cut -d' ' -f2- > mod.txt
```

{% include figure.html src="20250925123525.png" alt="File list sorted by modification time, starting with ActivitiesCache.db and $MFT" caption="The top two results turned out to be the two files that mattered." w="816" h="612" %}

### Read the user's activity

`ActivitiesCache.db` is the SQLite database behind Windows Timeline. It records which applications and files a user opened. I browsed it in [DB Browser for SQLite](https://sqlitebrowser.org/), then parsed it with WxTCmd from [Eric Zimmerman's tools](https://ericzimmerman.github.io/), which translates the numeric activity types.

{% include figure.html src="2025-09-25151306.png" alt="WxTCmd parsing ActivitiesCache.db and finding 108 activity entries" w="1471" h="552" %}

{% include figure.html src="2025-09-25151133.png" alt="Parsed activity in Timeline Explorer showing Notepad opening several text files" caption="The user opened a series of text files in Notepad." w="1918" h="987" %}

The user, Akaza, opened `credi.txt` on the desktop and several files in a `Notepad_Content_` folder in Downloads. Neither folder was in the collected files.

### Recover the files from the MFT

The files were missing, but the `$MFT` was not. NTFS keeps very small files, up to roughly 700 bytes, inside their own MFT record. These are called *resident* files, and their content can be read from the `$MFT` alone.

I opened it in MFT Explorer, where the folder and its files were listed:

{% include figure.html src="2025-09-25181028.png" alt="MFT Explorer showing text files inside the Notepad_Content_ folder" w="1918" h="1017" %}

Going through them in the hex viewer, I found a flag in `11-Collector_Log.txt`:

{% include figure.html src="2025-09-25181437.png" alt="Hex view of 11-Collector_Log.txt with FLAG{COOKIE_BITE_2025} highlighted" caption="A convincing decoy." w="1918" h="1017" %}

`FLAG{COOKIE_BITE_2025}` doesn't match the required format, `EGCERT{...}`, and it was rejected. The challenge asks for the stolen data, which pointed me to a file named `ceo info.txt`. It holds a 32-character hex value in curly brackets:

{% include figure.html src="2025-09-25181551.png" alt="Hex view of ceo info.txt with a hexadecimal value in curly brackets highlighted" w="1918" h="1017" %}

```text
EGCERT{797bfc8fea7c038511e015260338e934}
```

**Takeaway:** if a file is missing from a collection but you have the `$MFT`, check whether it was small enough to be resident.

## Illusion

{% include figure.html src="2025-09-2500-49-07.png" alt="Challenge card for Illusion: a suspicious executable keeps reverting when it is replaced, find the mechanism and the flag" w="503" h="361" %}

This challenge provides an `.ad1` image, which I opened in FTK Imager.

{% include figure.html src="2025-09-27154220.png" alt="Illusion.ad1 in FTK Imager showing Program Files, ProgramData, Users, Windows and $MFT" w="1078" h="462" %}

### Find the suspicious executable

I parsed `ActivitiesCache.db` again. The user installed WinRAR, and about two and a half minutes later ran `dllhost.exe` from `C:\Users\Public\Documents`.

{% include figure.html src="2025-09-27192353.png" alt="Activity timeline showing the WinRAR installer, dllhost.exe in the Public Documents folder, then winrar_64.exe" w="1918" h="902" %}

`dllhost.exe` is a real Windows program, but it belongs in `System32`. On VirusTotal, 17 of 72 vendors flagged this copy, and most identified it as MeshAgent, a remote management tool.

{% include figure.html src="2025-09-27214014.png" alt="VirusTotal result with 17 of 72 detections and the family label meshagent" w="1901" h="910" %}

During the competition I assumed MeshAgent was left over from building the challenge, and I stopped there. That was a mistake. I came back to it later.

### Build the timeline

I parsed the `$MFT` and sorted by creation time to see what happened around that execution.

{% include figure.html src="2025-09-280010536.png" alt="MFT entries sorted by creation time, highlighting dllhost.exe, MeshAgent.exe and winrar.dll" w="1591" h="825" %}

| Time on 16 September 2025 | Event |
|---|---|
| 20:09:22 | WinRAR files are installed |
| 20:11:48 | `dllhost.exe` is created |
| 20:12:04 | `MeshAgent.exe` is created |
| 20:12:24 | A PowerShell prefetch file is created |
| 20:13:02 | `winrar.dll` is created |

Two details stand out. `dllhost.exe` and `MeshAgent.exe` are both exactly 3,482,176 bytes, which suggests they are the same program under two names. And `winrar.dll` was created almost four minutes after WinRAR was installed, so the installer didn't put it there.

### Get the flag

I extracted `winrar.dll` and checked its strings. One had the shape of a flag, but with the wrong letters:

```text
RTPREG{7ur-Vy1hfv0avfg-U@f-Pe34grq-N-Qe34z}
```

`RTPREG` is `EGCERT` with each letter shifted by 13 places, which is ROT13. [CyberChef](https://gchq.github.io/CyberChef/) decodes it:

{% include figure.html src="2025-09-26004139.png" alt="CyberChef applying ROT13 to reveal the flag" w="1152" h="462" %}

```text
EGCERT{7he-Il1usi0nist-H@s-Cr34ted-A-Dr34m}
```

**Takeaway:** follow a suspicious file through the timeline before dismissing it. What was created just after it is often the real lead.

## SilentBite

{% include figure.html src="2025-09-2800-37-39.png" alt="Challenge card for SilentBite: a user reports that some apps have a problem with patching" w="499" h="323" %}

The description mentions applications that won't patch properly. I loaded the files into FTK Imager and looked at what was installed.

{% include figure.html src="2025-09-28004726.png" alt="FTK Imager showing the challenge files, with Notepad++ in Program Files and sysbackup in ProgramData" w="1323" h="512" %}

Notepad++ was the only third-party application, and `ProgramData` held a folder called `sysbackup`, which is not part of Windows:

{% include figure.html src="2025-09-28004821.png" alt="The sysbackup folder containing plugins, notepad_real.exe, system_patch.exe and watchdog.ps1" w="1365" h="498" %}

The names suggest how it works. `notepad_real.exe` looks like the original program, moved aside, and `watchdog.ps1` like the script that restores the replacement. The flag was in plaintext at the end of `system_patch.exe`:

{% include figure.html src="2025-09-28004929.png" alt="Hex view of the end of system_patch.exe with the flag highlighted" w="1607" h="972" %}

```text
EGCERT{65b79f7a189e06cecc9f40ffec939ac9}
```

**Takeaway:** check `ProgramData` early. Any user can create folders there, and few people look.

## FindEvil

{% include figure.html src="2025-09-2800-58-43.png" alt="Challenge card for FindEvil: find the name of the last web shell the attacker used" w="500" h="368" %}

The archive contains web server logs for three consecutive days. The question is which web shell the attacker used last.

Attackers usually send commands to a web shell in POST requests, so those are the lines to keep. During the competition I had ChatGPT extract them into a CSV file. The same job takes one command:

```bash
grep -h ' POST ' *.log | sort > post_requests.txt
```

Sorted by time, the end of the list shows one address, `176.18.119.78`, sending repeated requests to a single `.aspx` file in an image upload folder:

{% include figure.html src="2025-09-28010308.png" alt="Spreadsheet of POST requests with repeated requests to an aspx file in /UploadFiles/Gallery/" caption="An executable page in an image gallery, requested every few seconds." w="1487" h="557" %}

The last request to it was at 09:13:47 on 25 February 2022. The file is `48339184-4185-4891-8369-0e1bfba1c12c1337.aspx`, and its name is the answer.

**Takeaway:** a script file in an upload folder is suspicious on its own. Repeated POST requests to it are close to proof.

## The result

{% include figure.html src="2025-09-257.15.27.jpeg" alt="The team on stage holding a third-place cheque and trophy at the Victoris CTF" caption="Third place at IEEE Victoris 4.0. Thank you to my teammates and the organisers." w="1600" h="1600" %}
