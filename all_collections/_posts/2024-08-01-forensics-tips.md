---
title: Forensics tools and techniques for CTFs
description: A quick reference for common forensics challenges, covering PDFs, Office files, broken headers, audio, packet captures and password hashes.
date: 2024-08-01
last_modified_at: 2026-12-26
categories: [Digital Forensics]
image: /assets/images/2024-08-01-forensics-tips/thumb.jpeg
---

This is the reference I keep open during forensics challenges. It is grouped by the kind of file you've been given.

## Start with any file

Never trust the extension. Check what the file really is, what metadata it carries and whether anything is embedded in it.

```bash
file challenge.bin              # identify by magic number
exiftool challenge.bin          # metadata
strings -n 8 challenge.bin      # readable text
binwalk challenge.bin           # embedded files
xxd challenge.bin | head        # raw header bytes
```

## Broken file headers

If a file won't open, compare its header with a working file of the same type in a hex editor such as HxD.

Some challenges change an image's dimensions to hide part of the picture. These are the fields to check:

| Format | Width offset | Height offset | Byte order |
|---|---|---|---|
| BMP | `0x12` | `0x16` | Little-endian, 4 bytes each |
| PNG | `0x10` | `0x14` | Big-endian, 4 bytes each |

`exiftool` reports the current dimensions in decimal, and Python's `hex()` converts them to the value to search for. After editing a PNG, recalculate the CRC of its `IHDR` chunk, because strict viewers reject a mismatch.

## PDF files

PDFs can carry JavaScript, attachments and hidden streams. I start with `pdfid` to see what is worth a closer look.

| Tool | Use |
|---|---|
| `pdfid` | Count risky keywords such as `/JavaScript` and `/EmbeddedFile` |
| `pdf-parser.py` | Inspect individual objects and streams |
| `peepdf` | Explore objects interactively |
| `qpdf` | Decompress and restructure a file so it is readable |
| `pdfinfo` | Read metadata |
| `pdftotext` | Extract the text |
| `pdfimages` | Extract the images |
| `pdfdetach` | Extract attached files |
| `pdfcrack` | Recover a password |
| PDFStreamDumper | Examine streams in a Windows GUI |

## Office documents and macros

Modern Office files (`.docx`, `.xlsx`, `.pptx`) are ZIP archives, so you can unzip them and read the XML. Older formats (`.doc`, `.xls`, `.ppt`) are OLE containers and need different tools.

[oletools](https://github.com/decalage2/oletools) handles both. Its `olevba` command extracts VBA macros:

```bash
olevba document.docm       # extract macros and flag suspicious calls
olevba -c document.docm    # show the source code only
```

Cisco Packet Tracer `.pkz` files are also archives, and 7-Zip can open them.

## Audio steganography

First open the file in Audacity or Sonic Visualiser and look at the spectrogram. If nothing shows there, try least-significant-bit extraction with `stegolsb`:

```bash
stegolsb wavsteg -r -i noise.wav -o output.txt -b 200
```

`-r` recovers data, and `-b` sets how many bytes to read. If the output is garbage, change the number of bits per sample with `-n`.

## Packet captures

HTTP, FTP and Telnet send credentials in plaintext, so check them first.

```bash
# List HTTP requests
tshark -r capture.pcap -Y http.request -T fields -e ip.src -e http.host -e http.request.uri

# Save every file transferred over HTTP
tshark -r capture.pcap -q --export-objects http,./exported
```

In Wireshark, **Statistics > Protocol Hierarchy** shows what the capture contains, and **Follow > TCP Stream** rebuilds a conversation.

## Linux password hashes

Entries in `/etc/shadow` are one-way hashes. The prefix identifies the algorithm:

| Prefix | Algorithm | Hashcat mode |
|---|---|---|
| `$1$` | MD5-crypt | 500 |
| `$2a$`, `$2b$`, `$2y$` | bcrypt | 3200 |
| `$5$` | SHA-256-crypt | 7400 |
| `$6$` | SHA-512-crypt | 1800 |
| `$y$` | yescrypt | Use John the Ripper with `--format=crypt` |

Yescrypt is the default on current Debian, Ubuntu and Kali releases.
