---
title: Building a SIEM lab with Elasticsearch, Kibana and Elastic Agent
description: Install the Elastic Stack on Ubuntu, set up Fleet Server and enroll a second machine so that its logs arrive in Kibana.
date: 2024-09-08
last_modified_at: 2026-12-26
categories: [SOC Engineering]
image: /assets/images/2024-09-08-elastic-stack/thumb.png
images: /assets/images/2024-09-08-elastic-stack
---

This guide builds a small SIEM from two virtual machines. One runs Elasticsearch, Kibana and Fleet Server. The other runs Elastic Agent and sends its logs to the first.

| Component | Role |
|---|---|
| Elasticsearch | Stores and searches the data |
| Kibana | Web interface for searching, dashboards and administration |
| Fleet Server | Manages agents and their policies |
| Elastic Agent | Collects logs and metrics on each host. It replaces separate Beats in most setups |

I used Elastic 8.15.0 on Ubuntu in VirtualBox. The commands below follow the 8.x packages.

## Put both machines on one network

The agent has to reach the server, so both VMs need to share a network. In VirtualBox, open the network manager with <kbd>Ctrl</kbd>+<kbd>H</kbd> and create a **NAT Network**.

{% include figure.html src="2.png" alt="VirtualBox network manager with a NAT network named NatNetwork using the prefix 10.0.2.0/24" w="1918" h="987" %}

For each VM, open **Settings > Network**, set **Attached to** to **NAT Network** and select the network you created.

{% include figure.html src="4.png" alt="VirtualBox VM settings with the adapter attached to NAT Network" w="707" h="557" %}

Run `ip a` on the server and note its address. Mine was `10.0.2.15`, and it appears in the commands below.

## Install Elasticsearch

Add Elastic's signing key and package repository, then install:

```bash
curl -fsSL https://artifacts.elastic.co/GPG-KEY-elasticsearch | sudo gpg --dearmor -o /usr/share/keyrings/elastic.gpg

echo "deb [signed-by=/usr/share/keyrings/elastic.gpg] https://artifacts.elastic.co/packages/8.x/apt stable main" | sudo tee /etc/apt/sources.list.d/elastic-8.x.list

sudo apt update
sudo apt install elasticsearch
```

### Configure the network

The configuration file is `/etc/elasticsearch/elasticsearch.yml`. For a single-node lab, I set:

```yaml
network.host: localhost
```

{% include figure.html src="1.png" alt="The network section of elasticsearch.yml with network.host set to localhost" w="897" h="304" %}

This keeps traffic between cluster nodes on the local machine. The installer adds a separate `http.host: 0.0.0.0` setting at the end of the file, which is what lets other machines reach the API on port 9200.

### Start it

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now elasticsearch
```

Security is on by default in version 8, so the API requires HTTPS and a password. Generate one for the built-in `elastic` user and store it safely:

```bash
sudo /usr/share/elasticsearch/bin/elasticsearch-reset-password -u elastic
```

Then check that the node responds:

```bash
sudo curl --cacert /etc/elasticsearch/certs/http_ca.crt -u elastic https://localhost:9200
```

{% include figure.html src="curl-request.png" alt="JSON response from Elasticsearch showing cluster name, version 8.15.0 and the tagline You Know, for Search" caption="Elasticsearch is running." w="625" h="375" %}

## Install Kibana

Kibana comes from the same repository:

```bash
sudo apt install kibana
sudo systemctl enable --now kibana
```

Open `http://localhost:5601`. Kibana asks for an enrollment token to connect to Elasticsearch.

{% include figure.html src="elastic-token.png" alt="Kibana setup page asking for an enrollment token" w="982" h="847" %}

Generate the token and paste it in:

```bash
sudo /usr/share/elasticsearch/bin/elasticsearch-create-enrollment-token --scope kibana
```

Kibana then asks for a six-digit code. Get it with:

```bash
sudo /usr/share/kibana/bin/kibana-verification-code
```

{% include figure.html src="verification-code.png" alt="Kibana dialog asking for a six-digit verification code" w="920" h="776" %}

When setup finishes, log in as `elastic` with the password you generated.

## Add a Fleet Server

Agents don't write to Elasticsearch until a Fleet Server enrolls them and gives them a policy. In Kibana, open **Management > Fleet** and select **Add Fleet Server**.

{% include figure.html src="fleet-page.png" alt="The Fleet page in Kibana with the Add Fleet Server button highlighted" w="1917" h="318" %}

Enter a name and the URL that agents will use. The default port is 8220.

{% include figure.html src="add-fleet-filled.png" alt="Fleet Server form with a name and the URL https://localhost:8220" caption="I entered localhost here, but other machines can't reach that address. Use the server's IP, for example https://10.0.2.15:8220." w="781" h="441" %}

Kibana generates an install command. In a lab, Fleet Server can run on the same machine as Elasticsearch, so run the command there.

{% include figure.html src="install-fleet-agent.png" alt="Kibana showing the generated commands that install Fleet Server on Linux" w="777" h="437" %}

After a short wait, the server shows as healthy.

{% include figure.html src="installed-fleet.png" alt="Fleet page listing one healthy agent with the Fleet Server Policy" w="1613" h="456" %}

## Enroll an agent

On the Fleet page, select **Add agent**. Create a policy and leave **Collect system logs and metrics** checked.

{% include figure.html src="create-policy.png" alt="Add agent panel with a new policy named Agent policy 1 and system log collection enabled" w="782" h="657" %}

Choose **Enroll in Fleet**, then copy the commands for your platform and run them on the second VM.

{% include figure.html src="install-agent-2.png" alt="Kibana showing the Linux commands to download, extract and install Elastic Agent" w="757" h="510" %}

> **Match the versions.** Kibana may suggest a newer agent than your stack. It offered me 8.15.1 while my stack was on 8.15.0. The agent should not be newer than Fleet Server, so download the matching version.

The quick-start setup uses a self-signed certificate, and enrollment fails with `certificate signed by unknown authority`. In this lab, I added `--insecure` to skip the check:

```bash
sudo ./elastic-agent install --url=https://10.0.2.15:8220 --enrollment-token=<your-token> --insecure
```

> **Lab use only.** `--insecure` stops the agent from verifying which server it is talking to. In production, give Fleet Server a trusted certificate, or pass your CA with `--certificate-authorities`.
{: .warning}

Kibana confirms both the enrollment and the first incoming data.

{% include figure.html src="agent-done-confirmation.png" alt="Terminal reporting that Elastic Agent was installed, next to Kibana confirming enrollment and incoming data" w="1918" h="787" %}

## Check the data

The Fleet page should now list both machines as healthy.

{% include figure.html src="fleet-page-agents.png" alt="Fleet page listing two healthy agents, ubuntu-srv1 and ali-virtualbox" w="1691" h="602" %}

In **Discover**, add the `host.hostname` field to confirm that logs arrive from each host.

{% include figure.html src="discover-check-agent.png" alt="Kibana Discover showing log entries from ali-virtualbox and ubuntu-srv1" caption="Logs from both machines, searchable in one place." w="1919" h="756" %}

## Next steps

The stack is ready to receive data. In the next post, I [ship a custom log file with Fluent Bit]({{ site.baseurl }}{% post_url 2024-09-09-fluent-bit-pipeline %}), for sources that Elastic Agent doesn't cover.

## References

- [Install Elasticsearch with a Debian package](https://www.elastic.co/guide/en/elasticsearch/reference/8.15/deb.html)
- [Fleet and Elastic Agent overview](https://www.elastic.co/guide/en/fleet/8.15/fleet-overview.html)
