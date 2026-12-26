---
title: "Reveal.me: decrypting a stored password from Android source code"
description: A 300-point cryptography challenge from C{A}TF v2.0. A hardcoded AES key and an all-zero IV are enough to recover the password.
date: 2024-02-04
last_modified_at: 2026-12-26
categories: [CTF Writeups]
image: /assets/images/reveal-me.png
images: /assets/images
---

Reveal.me was a 300-point cryptography challenge in C{A}TF v2.0. It provides one encrypted password and some Java source from an Android app. The goal is to use the source to decrypt the password.

{% include figure.html src="reveal-me.png" alt="Challenge card for Reveal.me, worth 300 points, giving one encrypted password in Base64 and a download named Reveal.zip" caption="The challenge description, including the encrypted password." w="484" h="580" %}

## What the archive contains

`Reveal.zip` holds three Java files: `CryptoClass.java`, `DoLogin.java` and `LoginActivity.java`.

{% include figure.html src="threejavafiles.png" alt="Three Java files: CryptoClass.java, DoLogin.java and LoginActivity.java" w="382" h="112" %}

You don't need Android development experience for this. The question to answer is narrow: where does the app read the stored password, and what does it do to it?

## Follow the password

`LoginActivity.java` has a `fillData()` method that loads saved credentials and fills in the login form. These are the lines that matter:

```java
SharedPreferences settings = getSharedPreferences("mySharedPreferences", 0);
String username = settings.getString("EncryptedUsername", null);
String password = settings.getString("superSecurePassword", null);

// ...

CryptoClass crypt = new CryptoClass();
String decryptedPassword = crypt.aesDeccryptedString(password);
this.Password_Text.setText(decryptedPassword);
```

The username is only Base64-encoded. The password goes through `aesDeccryptedString()`, so the cipher is AES and the implementation is in `CryptoClass`.

{% include figure.html src="loginactivity.png" alt="The fillData method in LoginActivity.java with the call to aesDeccryptedString highlighted" caption="The call that leads to the decryption routine." w="1790" h="429" %}

## Find the key

`CryptoClass.java` declares both secrets as constants:

{% include figure.html src="cryptoclass.png" alt="CryptoClass.java declaring a String key and a 16-byte ivBytes array of zeros" caption="The key and the initialisation vector are hardcoded." w="613" h="153" %}

That gives every parameter needed:

| Parameter | Value |
|---|---|
| Key | `This is the super secret key 123` |
| Key length | 32 bytes, so AES-256 |
| IV | 16 zero bytes |
| Mode | CBC |
| Ciphertext | `YahuxeTUdYJYP/Q82H5did/10r3EYPe+8yP/Yoti6Ek=` |

## Decrypt it

During the competition I used the online tool [AnyCript](https://anycript.com/).

{% include figure.html src="anycrypt.png" alt="AnyCript showing the ciphertext, the key and the decrypted flag" caption="Decrypting the password in AnyCript." w="1222" h="890" %}

The same result takes a few lines of Python with the `cryptography` package, and keeps the data on your machine:

```python
from base64 import b64decode
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

key = b"This is the super secret key 123"
data = b64decode("YahuxeTUdYJYP/Q82H5did/10r3EYPe+8yP/Yoti6Ek=")

decryptor = Cipher(algorithms.AES(key), modes.CBC(bytes(16))).decryptor()
plain = decryptor.update(data) + decryptor.finalize()
print(plain[:-plain[-1]].decode())  # strip the PKCS#7 padding
```

```text
CATF{Your_leader_cong_you}
```

The mode matters. With ECB, the first 16 bytes still decrypt correctly because the IV is all zeros, but the second block comes out as garbage. If you get half a flag, check the mode.

## Why the app is vulnerable

- **The key ships with the app.** Anyone who decompiles the APK can read it, so the encryption adds no real protection.
- **The IV never changes.** With a fixed key and IV, equal passwords always produce equal ciphertext.

On Android, the key should be generated and held in the Android Keystore, with a fresh random IV for each encryption.
