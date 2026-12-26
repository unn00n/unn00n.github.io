---
title: Shipping and parsing logs into Elasticsearch with Fluent Bit
description: Tail a log file, turn each line into structured fields with a regex parser and send the result to Elasticsearch 8 over TLS.
date: 2024-09-09
last_modified_at: 2026-12-26
categories: [SOC Engineering]
image: /assets/images/2024-09-09-fluent-bit-pipeline/data-pipeline.png
images: /assets/images/2024-09-09-fluent-bit-pipeline
---

Fluent Bit is a lightweight log processor. It reads from many sources, reshapes the records and forwards them to one or more destinations. Here I use it to read a log file, split each line into fields and index the result in the Elasticsearch server from [my SIEM lab]({{ site.baseurl }}{% post_url 2024-09-08-elastic-stack %}).

## How the pipeline works

{% include figure.html src="data-pipeline.png" alt="Diagram of the Fluent Bit pipeline: input, parser, filter, buffer, routing and three outputs" w="797" h="268" %}

| Stage | What it does |
|---|---|
| Input | Collects records from a file, syslog, systemd, the network and other sources |
| Parser | Turns unstructured text into named fields |
| Filter | Changes, enriches or drops records |
| Buffer | Holds records so they aren't lost when a destination is slow or offline |
| Routing | Matches each record's tag to one or more outputs |
| Output | Delivers records, for example to Elasticsearch, Splunk or standard output |

## Install Fluent Bit

I used Ubuntu 24.04, codename `noble`, and Fluent Bit 3.1.7.

```bash
curl https://packages.fluentbit.io/fluentbit.key | sudo gpg --dearmor -o /usr/share/keyrings/fluentbit-keyring.gpg

CODENAME=$(lsb_release -cs)
echo "deb [signed-by=/usr/share/keyrings/fluentbit-keyring.gpg] https://packages.fluentbit.io/ubuntu/${CODENAME} ${CODENAME} main" | sudo tee /etc/apt/sources.list.d/fluent-bit.list

sudo apt update
sudo apt install fluent-bit
```

The configuration lives in `/etc/fluent-bit/`, and the binary in `/opt/fluent-bit/bin/`.

## Read a log file

My sample file, `/home/ali/log.log`, holds `sudo` events copied from `/var/log/auth.log`:

{% include figure.html src="log-log.png" alt="Log file with six sudo entries, each with a timestamp, host name, user, working directory and command" w="1902" h="173" %}

The `tail` input follows it. Add this to `fluent-bit.conf`:

```ini
[INPUT]
    name              tail
    path              /home/ali/log.log
    tag               test
    refresh_interval  5
    read_from_head    true
```

- `tag` labels the records, so filters and outputs can select them.
- `refresh_interval` is how often, in seconds, Fluent Bit checks for new files that match the path.
- `read_from_head` reads existing content, not only new lines.

## Parse each line

Without a parser, the whole line is stored in one field named `log`, and you can only search it as text. I added a regex parser to `parsers.conf`:

```ini
[PARSER]
    Name    task
    Format  regex
    Regex   (?<Date>\d{4}-\d{2}-\d{2})(?<Time>T\d{2}:\d{2}:\d{2}\W\d+\W\d{2}:\d{2}\s)(?<Machine>\w+\W\w+\s)(?<Method>\w+\S+\s\w+\S+)(?<Status>\s\D+\w+)
```

Each named group becomes a field. [Rubular](https://rubular.com/) is useful for testing, because Fluent Bit uses Ruby-style regular expressions.

Then apply the parser to the `log` field in `fluent-bit.conf`:

```ini
[FILTER]
    name      parser
    match     test
    key_name  log
    parser    task
```

### Test before sending anything

Add a `stdout` output and run Fluent Bit in the foreground:

```ini
[OUTPUT]
    name   stdout
    match  *
```

```bash
/opt/fluent-bit/bin/fluent-bit -c /etc/fluent-bit/fluent-bit.conf
```

{% include figure.html src="run-fluent-bit.png" alt="Fluent Bit output where the first record has parsed fields and the other five still contain a raw log field" caption="Only the first of six records was parsed." w="1906" h="787" %}

The output shows a flaw in my regex. The first record has separate fields, but the other five still hold the raw line. In those lines, several spaces follow `sudo:`, and my pattern allows exactly one.

This version accepts any amount of whitespace and also captures the user, path and command:

```ini
[PARSER]
    Name    sudo_event
    Format  regex
    Regex   ^(?<Date>\d{4}-\d{2}-\d{2})T(?<Time>\S+)\s+(?<Machine>\S+)\s+(?<Process>[^:\s]+):\s+(?<User>\S+)\s+:\s+TTY=(?<TTY>\S+)\s+;\s+PWD=(?<Path>\S+)\s+;\s+USER=(?<RunAs>\S+)\s+;\s+COMMAND=(?<Command>.*)$
```

To use it, set `parser sudo_event` in the filter. Records that fail to parse are passed on unchanged with no error, so check for a leftover `log` field whenever you change a pattern.

## Send the logs to Elasticsearch

Replace the `stdout` output, or keep both while testing:

```ini
[OUTPUT]
    Name                es
    Match               *
    Host                127.0.0.1
    Port                9200
    Index               my_fluent
    HTTP_User           elastic
    HTTP_Passwd         ${ES_PASSWORD}
    tls                 On
    tls.verify          Off
    Suppress_Type_Name  On
```

`${ES_PASSWORD}` is read from the environment, which keeps the password out of the file:

```bash
read -rs ES_PASSWORD && export ES_PASSWORD
/opt/fluent-bit/bin/fluent-bit -c /etc/fluent-bit/fluent-bit.conf
```

> **Use a limited account.** `elastic` is a superuser and is only suitable for a lab. For a lasting setup, create a user that can write to this index and nothing else.
{: .warning}

## Two errors I ran into

### The TLS connection fails

Elasticsearch 8 enables HTTPS with a certificate signed by its own CA, which Fluent Bit doesn't trust. In the lab I set `tls.verify Off`. That keeps the traffic encrypted, but Fluent Bit no longer checks who it is talking to.

The better fix is to trust the CA. Copy it somewhere Fluent Bit can read:

```bash
sudo install -m 644 /etc/elasticsearch/certs/http_ca.crt /etc/fluent-bit/es_ca.crt
```

Then change the output:

```ini
    tls.verify          On
    tls.ca_file         /etc/fluent-bit/es_ca.crt
```

### Elasticsearch returns 400 Bad Request

```text
Action/metadata line [1] contains an unknown parameter [_type]
```

Elasticsearch 8 removed mapping types, but Fluent Bit still sends a `_type` value by default. `Suppress_Type_Name On` removes it.

## Check the result in Kibana

Open **Stack Management > Index Management**. The new `my_fluent` index should be listed.

{% include figure.html src="stack-management.png" alt="Index Management in Kibana listing the my_fluent index with 12 documents" w="1918" h="753" %}

To search it, open **Discover** and create a data view with an index pattern such as `my*`.

{% include figure.html src="dataview1.png" alt="Create data view form with the index pattern my* matching the my_fluent index" w="1436" h="711" %}

{% include figure.html src="dataview2.png" alt="Discover showing documents from my_fluent with fields for date, machine, method, path, status and time" caption="Parsed fields can now be filtered and used in charts." w="1918" h="707" %}

You can also query the index directly:

```bash
curl -k -u elastic "https://10.0.2.15:9200/my_fluent/_search?pretty"
```

{% include figure.html src="curl-option.png" alt="JSON search results from the my_fluent index showing a document with parsed fields" w="1407" h="727" %}

## Run it as a service

When the configuration works, let systemd manage it. The service doesn't see variables from your shell, so put the password in a file only root can read, `/etc/fluent-bit/fluent-bit.env`:

```text
ES_PASSWORD=<your-password>
```

Run `sudo systemctl edit fluent-bit` and point the service at the file:

```ini
[Service]
EnvironmentFile=/etc/fluent-bit/fluent-bit.env
```

```bash
sudo chmod 600 /etc/fluent-bit/fluent-bit.env
sudo systemctl enable --now fluent-bit
```

This index grows without limit. I cover how to control its size in [A size-based retention policy for Elasticsearch]({{ site.baseurl }}{% post_url 2024-09-23-custom-retention-policy %}).

## References

- [Tail input](https://docs.fluentbit.io/manual/pipeline/inputs/tail), [parser filter](https://docs.fluentbit.io/manual/pipeline/filters/parser) and [Elasticsearch output](https://docs.fluentbit.io/manual/pipeline/outputs/elasticsearch), Fluent Bit documentation
