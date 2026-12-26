---
title: A size-based retention policy for Elasticsearch, with Tines and Python
description: Check an index's size, notify the team and delete old documents when it passes a limit. Built once as a Tines story and once as a script.
date: 2024-09-23
last_modified_at: 2026-12-26
categories: [SOC Engineering, Automation]
image: /assets/images/2024-09-23-custom-retention-policy/thumb.png
images: /assets/images/2024-09-23-custom-retention-policy
---

Log indices grow until something stops them. This post builds a simple retention policy: when an index passes a size limit, delete the documents older than seven days, and email the team before and after. I built it twice, first in Tines and then in Python.

> **Consider the built-in option first.** Elasticsearch has [index lifecycle management](https://www.elastic.co/guide/en/elasticsearch/reference/8.15/index-lifecycle-management.html) (ILM), which rolls over and deletes whole indices by age or size. It is more efficient and needs no extra code. A custom policy makes sense when you need something ILM doesn't do, such as removing only some documents from an index or requiring a notification.

## The policy

{% include figure.html src="2.png" alt="Flowchart: fetch the index size and check the threshold. If it is under, send a report. If it is over, send a pre-deletion email, delete old logs and send a post-deletion email" w="965" h="1572" %}

The example index is `my_fluent`, created in [my Fluent Bit post]({{ site.baseurl }}{% post_url 2024-09-09-fluent-bit-pipeline %}). At this point it held 149,120 documents and used 3.9 MB.

{% include figure.html src="1.png" alt="Index Management listing my_fluent with 149,120 documents and a size of 3.9 MB" w="1657" h="515" %}

## Option 1: Tines

### Fetch the index size

An **HTTP Request** action calls the [index stats API](https://www.elastic.co/guide/en/elasticsearch/reference/8.15/indices-stats.html):

```json
{
  "url": "https://<your-elasticsearch-host>/my_fluent/_stats/store",
  "content_type": "application_json",
  "method": "get",
  "basic_auth": ["<username>", "<<CREDENTIAL.elastic_password>>"]
}
```

The size is in the response, in bytes:

{% include figure.html src="5.png" alt="Index stats response showing size_in_bytes of 4087951 for my_fluent" w="717" h="718" %}

### Check the threshold

A **Trigger** action converts the size to megabytes and compares it with the limit. I set a low limit of 1 MB for testing.

```json
{
  "rules": [
    {
      "path": "=http_request_action.body.indices.my_fluent.total.store.size_in_bytes/(1024*1024)",
      "type": "field>value",
      "value": "1"
    }
  ]
}
```

### Send the report

A **Send Email** action reports the index name, its size and the time of the check:

```html
Index Name: my_fluent <br>
Current Size: <<ROUND(http_request_action.body.indices.my_fluent.total.store.size_in_bytes/(1024*1024), 3)>> MB <br>
Checked at: <<http_request_action.headers.date>>
```

{% include figure.html src="14.png" alt="Email reporting that my_fluent is 3.899 MB" w="456" h="171" %}

### Delete old documents

A second **HTTP Request** action calls the [delete by query API](https://www.elastic.co/guide/en/elasticsearch/reference/8.15/docs-delete-by-query.html):

```json
{
  "url": "https://<your-elasticsearch-host>/my_fluent/_delete_by_query",
  "content_type": "application_json",
  "method": "post",
  "payload": {
    "query": {
      "range": {
        "@timestamp": { "lt": "now-7d/d" }
      }
    }
  },
  "basic_auth": ["<username>", "<<CREDENTIAL.elastic_password>>"]
}
```

`now-7d/d` means seven days ago, rounded down to the start of that day.

> **Deletion can't be undone.** Send the same query to `_count` first to see how many documents match, and take a snapshot if you may need the data.
{: .warning}

The response confirms how many documents were removed:

{% include figure.html src="17.png" alt="Delete by query response with 49 documents deleted" w="390" h="590" %}

### Put it together

The final story sends one email before the deletion and another after it. If the index is under the limit, it sends only the report.

{% include figure.html src="20.png" alt="Complete Tines story with a trigger leading to a pre-deletion email, a delete request and a post-deletion email, and a separate report email for the other branch" caption="The dashed line is the trigger's no-match path." w="605" h="552" %}

## Option 2: Python

The script follows the same policy, and suits an environment without a SOAR platform. It needs the `requests` package.

```python
#!/usr/bin/env python3
"""Delete old documents from an Elasticsearch index once it passes a size limit."""

import os
import smtplib
import sys
from datetime import datetime
from email.message import EmailMessage

import requests

ES_URL = os.environ.get("ES_URL", "https://localhost:9200")
ES_USER = os.environ.get("ES_USER", "elastic")
ES_PASSWORD = os.environ["ES_PASSWORD"]
ES_CA_CERT = os.environ.get("ES_CA_CERT", "http_ca.crt")

INDEX = os.environ.get("INDEX", "my_fluent")
THRESHOLD_MB = float(os.environ.get("THRESHOLD_MB", "5"))
RETENTION_DAYS = int(os.environ.get("RETENTION_DAYS", "7"))

SMTP_SERVER = os.environ.get("SMTP_SERVER", "smtp.gmail.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ["SMTP_USER"]
SMTP_PASSWORD = os.environ["SMTP_PASSWORD"]
EMAIL_TO = os.environ["EMAIL_TO"]  # separate several addresses with commas

session = requests.Session()
session.auth = (ES_USER, ES_PASSWORD)
session.verify = ES_CA_CERT


def index_size_mb():
    response = session.get(f"{ES_URL}/{INDEX}/_stats/store", timeout=30)
    response.raise_for_status()
    size = response.json()["_all"]["total"]["store"]["size_in_bytes"]
    return size / (1024 * 1024)


def delete_old_documents():
    query = {"query": {"range": {"@timestamp": {"lt": f"now-{RETENTION_DAYS}d/d"}}}}
    response = session.post(
        f"{ES_URL}/{INDEX}/_delete_by_query",
        params={"conflicts": "proceed", "refresh": "true"},
        json=query,
        timeout=600,
    )
    response.raise_for_status()
    result = response.json()
    if result["failures"]:
        raise RuntimeError(f"{len(result['failures'])} documents could not be deleted")
    return result["deleted"]


def send_email(subject, lines):
    checked_at = datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S %Z")
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = SMTP_USER
    message["To"] = EMAIL_TO
    message.set_content("\n".join([f"Index: {INDEX}", *lines, f"Checked at: {checked_at}"]))
    with smtplib.SMTP(SMTP_SERVER, SMTP_PORT, timeout=30) as server:
        server.starttls()
        server.login(SMTP_USER, SMTP_PASSWORD)
        server.send_message(message)
    print(f"Email sent: {subject}")


def main():
    size = index_size_mb()
    if size <= THRESHOLD_MB:
        send_email("Index size report", [f"Size: {size:.2f} MB, under the {THRESHOLD_MB:g} MB limit"])
        return

    send_email(
        "Retention: deletion starting",
        [
            f"Size: {size:.2f} MB, over the {THRESHOLD_MB:g} MB limit",
            f"Action: deleting documents older than {RETENTION_DAYS} days",
        ],
    )
    deleted = delete_old_documents()
    send_email(
        "Retention: deletion finished",
        [f"Documents deleted: {deleted}", f"Size now: {index_size_mb():.2f} MB"],
    )


if __name__ == "__main__":
    try:
        main()
    except (requests.RequestException, smtplib.SMTPException, OSError, RuntimeError) as error:
        sys.exit(f"Retention check failed: {error}")
```

Some choices in it are deliberate:

- **Secrets come from environment variables**, so the script can be shared or committed safely.
- **TLS verification stays on.** The script trusts the CA that Elasticsearch generates at install time. Copy `/etc/elasticsearch/certs/http_ca.crt` to a place the script can read, and set `ES_CA_CERT` to its path.
- **A failed warning email stops the run.** Nothing is deleted unless the first notification was sent.

### Send email through Gmail

Gmail doesn't accept your normal password from a script. Turn on 2-Step Verification, then create an [app password](https://support.google.com/accounts/answer/185833) and use it as `SMTP_PASSWORD`.

{% include figure.html src="22.png" alt="Google Account search results with App passwords highlighted" w="1172" h="525" %}

### Run it

```bash
export ES_PASSWORD='...' SMTP_USER='you@gmail.com' SMTP_PASSWORD='...' EMAIL_TO='soc@example.com'
export ES_CA_CERT=/path/to/http_ca.crt
python3 retention.py
```

The screenshots below are from my original version of the script, which used slightly different wording. At 3.9 MB, `my_fluent` was under the 5 MB limit, so only a report was sent:

{% include figure.html src="25.png" alt="Terminal output saying the email was sent and the index size is within the threshold at 3.90 MB" w="807" h="217" %}

To test a deletion, I pointed it at a larger index, `.ds-metrics-system.network-default-2024.09.05-000001`:

{% include figure.html src="28.png" alt="Terminal output showing that the threshold was exceeded and that three emails were sent" w="1905" h="246" %}

{% include figure.html src="31.png" alt="Post-deletion email reporting that 19,123 documents were deleted" caption="The post-deletion report: 19,123 documents removed." w="562" h="285" %}

To run it every night at 02:00, call it from cron through a wrapper script that sets the variables.

## Why the size may not drop at once

Elasticsearch doesn't free disk space as soon as documents are deleted. It marks them as deleted, and reclaims the space later when it merges segments. The size in the second email can therefore be close to the first.

If you need the space sooner, you can force a merge:

```bash
curl --cacert http_ca.crt -u elastic -X POST "https://localhost:9200/my_fluent/_forcemerge?only_expunge_deletes=true"
```

This is a heavy operation, so run it at a quiet time. It is also the main reason to prefer ILM for large volumes: deleting a whole index frees its space immediately.

## Which one to use

| | ILM | Tines | Python |
|---|---|---|---|
| Extra infrastructure | None | Tines account | A machine with cron |
| Deletes | Whole indices | Matching documents | Matching documents |
| Notifications | Not built in | Yes | Yes |
| Best for | Most log data | Teams already using SOAR | Custom rules without SOAR |
