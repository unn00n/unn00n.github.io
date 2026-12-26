---
title: Creating DFIR-IRIS cases from Elasticsearch alerts with Tines
description: Deploy DFIR-IRIS with Docker, then build a Tines story that reads alerts from Elasticsearch and opens a case for each one.
date: 2024-09-22
last_modified_at: 2026-12-26
categories: [SOC Engineering, Automation]
image: /assets/images/2024-09-22-elastic-alert-integration-with-tines/thumb.png
images: /assets/images/2024-09-22-elastic-alert-integration-with-tines
---

An alert that nobody tracks is easily lost. This post connects Elasticsearch to a case management system, so that every alert becomes a case an analyst can own. Tines sits in the middle and moves the data.

[DFIR-IRIS](https://github.com/dfir-iris/iris-web) is an open-source platform for managing incident investigations. It started within Airbus CyberSecurity's CSIRT. It tracks cases, evidence and tasks, and has an API that covers all of it.

## What you need

- An Elasticsearch server, such as the one from [my SIEM lab]({{ site.baseurl }}{% post_url 2024-09-08-elastic-stack %})
- A machine with [Docker Engine and the Compose plugin](https://docs.docker.com/engine/install/ubuntu/)
- A Tines account
- An [ngrok](https://ngrok.com/) account, so that Tines can reach services in a home lab

## 1. Deploy DFIR-IRIS

Clone the repository and check out a release. I used v2.4.12.

```bash
git clone https://github.com/dfir-iris/iris-web.git
cd iris-web
git checkout v2.4.12
cp .env.model .env
```

Edit `.env` and replace the default secrets with long random values. `openssl rand -base64 48` generates a suitable one.

| Variable | Purpose |
|---|---|
| `POSTGRES_PASSWORD` | Database password |
| `POSTGRES_ADMIN_PASSWORD` | Database administrator password |
| `IRIS_SECRET_KEY` | Signs user sessions |
| `IRIS_SECURITY_PASSWORD_SALT` | Salt for password handling |

Download the images and start the services:

```bash
sudo docker compose pull
sudo docker compose up
```

{% include figure.html src="6.png" alt="Docker Compose output showing the five IRIS containers running" caption="Five containers: database, message queue, application, web server and worker." w="798" h="365" %}

On first start, IRIS creates an `administrator` account and prints its password once in the log. Find it before it scrolls away:

{% include figure.html src="9.png" alt="IRIS startup log with the administrator username and password line highlighted" w="1513" h="331" %}

Log in at `https://localhost` and change that password.

{% include figure.html src="10.png" alt="The IRIS sign-in page at localhost" w="1918" h="792" %}

## 2. Make both services reachable

Tines runs in the cloud and can't reach a private network. ngrok gives each local service a public address.

> **This puts your SIEM on the internet.** Use strong passwords and test data only, and stop the tunnels when you finish. For real data, use a private connection such as a Tines Tunnel.
{: .warning}

Install ngrok, copy your authtoken from the dashboard and register it:

```bash
ngrok config add-authtoken <your-token>
```

Then define both tunnels in `~/.config/ngrok/ngrok.yml`:

```yaml
version: "3"
agent:
  authtoken: <your-token>

tunnels:
  elasticsearch:
    proto: http
    addr: https://localhost:9200
    host_header: rewrite
  iris:
    proto: http
    addr: https://localhost:443
    host_header: rewrite
```

```bash
ngrok start --all
```

{% include figure.html src="14.png" alt="ngrok status showing two forwarding addresses, one for port 9200 and one for port 443" caption="Each service now has a public address." w="1760" h="725" %}

Open both addresses to check them. Elasticsearch should ask for a login and return its version, and IRIS should show its sign-in page.

## 3. Add test alerts

I used simulated alerts so that the results were predictable. In Kibana's **Dev Tools**, send them with the Bulk API:

```text
POST /_bulk
{ "index": { "_index": "alerts" } }
{ "timestamp": "2024-09-20T12:00:00", "alert_id": "1", "alert_type": "security", "message": "Unauthorized login attempt detected", "severity": "high", "status": "active" }
{ "index": { "_index": "alerts" } }
{ "timestamp": "2024-09-20T12:15:00", "alert_id": "2", "alert_type": "performance", "message": "CPU usage exceeded 90%", "severity": "medium", "status": "active" }
{ "index": { "_index": "alerts" } }
{ "timestamp": "2024-09-20T12:30:00", "alert_id": "3", "alert_type": "security", "message": "Multiple failed login attempts detected", "severity": "critical", "status": "active" }
{ "index": { "_index": "alerts" } }
{ "timestamp": "2024-09-20T13:00:00", "alert_id": "4", "alert_type": "performance", "message": "Memory usage exceeded 80%", "severity": "medium", "status": "resolved" }
{ "index": { "_index": "alerts" } }
{ "timestamp": "2024-09-20T13:30:00", "alert_id": "5", "alert_type": "security", "message": "Potential SQL injection detected", "severity": "high", "status": "active" }
```

The `alerts` index then appears under **Stack Management > Index Management**.

{% include figure.html src="21.png" alt="Index Management in Kibana with the alerts index highlighted, holding 15 documents" caption="My index holds 15 documents because I sent the batch three times. The query below has to deal with those duplicates." w="1918" h="793" %}

## 4. Query the alerts from Tines

In a new story, add an **HTTP Request** action named *Query Elasticsearch*:

```json
{
  "url": "https://<your-elasticsearch-tunnel>/alerts/_search",
  "content_type": "application_json",
  "method": "post",
  "payload": {
    "size": 0,
    "aggs": {
      "unique_alerts": {
        "terms": { "field": "alert_id.keyword", "size": 10 },
        "aggs": {
          "top_alerts_hits": {
            "top_hits": {
              "size": 1,
              "sort": [{ "timestamp": { "order": "desc" } }],
              "_source": {
                "includes": ["alert_id", "alert_type", "message", "severity", "timestamp", "status"]
              }
            }
          }
        }
      }
    }
  },
  "basic_auth": ["elastic", "<<CREDENTIAL.elastic_password>>"]
}
```

The query returns each alert once, even if it was indexed several times:

- `"size": 0` leaves out the normal search results, because only the aggregation is needed.
- `terms` groups documents by `alert_id`. It uses the `.keyword` field because aggregations need exact values, not analysed text.
- `top_hits` with a descending sort keeps the newest document in each group. Without the sort, which document you get is not guaranteed.

The `terms` size limits the result to 10 alerts, so raise it for larger sets.

{% include figure.html src="24.png" alt="Query result showing the bucket for alert 1 with a document count of 3 and the alert's fields" caption="Alert 1 was indexed three times but appears as one bucket." w="1132" h="737" %}

## 5. Reduce the response to single alerts

The alerts are nested inside the aggregation, so two **Event Transform** actions in explode mode unpack them.

The first creates one event for each alert group:

```json
{
  "mode": "explode",
  "path": "=query_elasticsearch.body.aggregations.unique_alerts.buckets",
  "to": "alert_title",
  "limit": "500"
}
```

The second extracts the document inside each group:

```json
{
  "mode": "explode",
  "path": "=event_transform_action.alert_title.top_alerts_hits.hits.hits",
  "to": "alert_hits",
  "limit": "500"
}
```

{% include figure.html src="28.png" alt="Tines story with the query followed by two Event Transform actions" w="371" h="364" %}

## 6. Create the cases

IRIS creates a case from a POST request to `/manage/cases/add`. Four fields are required:

{% include figure.html src="31.png" alt="IRIS API documentation listing case_soc_id, case_customer, case_name and case_description as required fields" w="886" h="859" %}

Each user has an API key under **My settings**. Store it in Tines as a credential.

{% include figure.html src="34.png" alt="The IRIS My settings page with the API key field highlighted" caption="Where to find the API key. This is the sample image from the IRIS documentation." w="2808" h="1532" %}

Add a second **HTTP Request** action:

```json
{
  "url": "https://<your-iris-tunnel>/manage/cases/add",
  "content_type": "application_json",
  "method": "post",
  "payload": {
    "case_soc_id": "SOC_<<event_transform_action.alert_hits._source.alert_id>>",
    "case_customer": 1,
    "case_name": "<<event_transform_action.alert_hits._source.message>>",
    "case_description": "Automated case creation via Tines"
  },
  "headers": {
    "Authorization": "Bearer <<CREDENTIAL.iris_api_key>>"
  }
}
```

## 7. Run the story

{% include figure.html src="35.png" alt="The finished Tines story: query, two transforms and the request to IRIS" caption="The complete story." w="402" h="542" %}

The cases appear on the IRIS dashboard:

{% include figure.html src="36.png" alt="IRIS dashboard listing open cases created from alerts, including two named Unauthorized login attempt detected" caption="Each alert is now an open case." w="1918" h="607" %}

## What I would fix before real use

The dashboard shows two problems with this version:

- **Repeat runs create duplicates.** Cases 2 and 6 are the same alert, because the story doesn't remember what it already sent. Mark each alert as processed in Elasticsearch, or search IRIS for the `case_soc_id` first.
- **Resolved alerts become cases.** Case 4 comes from an alert with the status `resolved`. Add a filter to the query so that only active alerts are returned:

```json
"query": { "term": { "status.keyword": "active" } }
```

I would also put the severity and timestamp in the case description, so that analysts can prioritise without going back to Kibana. And since IRIS has its own alerts queue, sending alerts there first would let an analyst decide which ones deserve a case.

## References

- [DFIR-IRIS documentation](https://docs.dfir-iris.org/)
- [Event Transform](https://www.tines.com/docs/actions/types/event-transformation/), Tines documentation
