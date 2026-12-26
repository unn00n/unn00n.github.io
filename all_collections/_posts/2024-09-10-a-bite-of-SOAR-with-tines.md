---
title: Automating IP reputation checks with Tines, QRadar and VirusTotal
description: A first SOAR workflow that pulls destination IPs from QRadar, looks each one up in VirusTotal and emails the team about the malicious ones.
date: 2024-09-10
last_modified_at: 2026-12-26
categories: [SOC Engineering, Automation]
image: /assets/images/2024-09-06-a-bite-of-SOAR-with-tines/thumb.png
images: /assets/images/2024-09-06-a-bite-of-SOAR-with-tines
---

Checking whether an address is known to be malicious is one of the most repetitive jobs in a SOC. SOAR (security orchestration, automation and response) platforms exist to take on work like this. In this post I build the check in Tines, using IBM QRadar as the data source and VirusTotal for reputation.

## The workflow

{% include figure.html src="workflow-diagram.png" alt="Flowchart: search QRadar, get the results, extract destination IPs, search each on VirusTotal, then email the security team if the IP is malicious" w="762" h="623" %}

Tines calls a workflow a *story* and each step an *action*. This story has six actions. You need:

- A Tines account
- A QRadar account with API access that Tines can reach
- A [VirusTotal](https://www.virustotal.com/gui/join-us) account for its API key

## 1. Submit the search to QRadar

Tines has ready-made templates for common products. Open **Templates**, search for "qradar" and drag the result into the story. Then choose **Submit Ariel Query in QRadar**.

{% include figure.html src="ibm-qradar-create-search.png" alt="Tines template list filtered by search, with Submit Ariel Query in QRadar highlighted" w="421" h="635" %}

Set the URL to your QRadar host, add your credentials and replace the sample query with this one:

```sql
SELECT destinationIP FROM flows GROUP BY destinationIP LIMIT 100 START '2024-09-01 12:00:00' STOP '2024-09-08 12:00:00'
```

`GROUP BY` returns each address once. The dates are fixed, so for a scheduled story replace `START` and `STOP` with `LAST 7 DAYS`.

{% include figure.html src="submit-aql-script.png" alt="The action's JSON options with the QRadar URL, the Ariel query and basic authentication" caption="The finished action. The host and credentials are hidden." w="432" h="822" %}

Some advice before you run it:

- **Test the query in QRadar first.** Errors are easier to read there.
- **Store credentials in Tines.** The template refers to `CREDENTIAL.qradar_api_password`. Create that credential, and don't type the password into the action.
- **Verify certificates.** I set `disable_ssl_verification` because my QRadar lab uses a self-signed certificate. Don't carry that setting into production.

Run a test. QRadar responds with status 201 and a `search_id`, because searches run in the background.

{% include figure.html src="test-submit-aql-searchid.png" alt="Test result showing status 201 and the search_id field highlighted" w="877" h="568" %}

## 2. Get the results

Add the **Get Ariel Query Results in QRadar** template and connect it to the first action. Its URL needs the `search_id` from the previous step. Place the cursor after `searches/`, insert a value and select:

```text
submit_ariel_query_in_qradar.body.search_id
```

{% include figure.html src="get-search-id.png" alt="The action's URL with the search_id value inserted from the previous action" caption="Tines suggests fields from earlier actions, but only after they have run at least once." w="383" h="198" %}

The test returns a list of flows:

{% include figure.html src="test-results.png" alt="Test result listing destination IP addresses under body.flows" w="862" h="508" %}

Two details can catch you out here:

- **The search may not be finished.** My query completed immediately, but a larger one won't. Add the **Get Search Status in QRadar** action and continue only when the search is complete.
- **Results come in pages.** The template sends the header `Range: items=0-49`, so only 50 of the 100 addresses are returned. Raise it to `items=0-99` to match the query.

## 3. Split the list into single addresses

The next step needs one address at a time. Add an **Event Transform** action with these options:

| Option | Value |
|---|---|
| Mode | Explode |
| Path | `get_ariel_query_results_in_qradar.body.flows` |
| To | `destinationip` |

Explode mode turns one list into many events, one for each item.

{% include figure.html src="destinationsips.png" alt="An event from the Extract Destination IPs action containing one address" caption="One event for each address." w="1062" h="572" %}

The results include internal and link-local addresses, such as `169.254.169.254`. VirusTotal knows nothing useful about those, so filter them out to save lookups.

## 4. Look up each address in VirusTotal

Add the VirusTotal template **Search for IP Address**, connect your account with the API key and set **IP Address** to:

```text
extract_destination_ips.destinationip.destinationIP
```

{% include figure.html src="virus-total-conf.png" alt="VirusTotal action with the IP address field filled from the previous action and the account connected" w="492" h="808" %}

The free VirusTotal API allows four lookups a minute, so a batch of 50 is likely to hit that limit. Slow the story down, or use a paid key.

The response contains the reputation data:

{% include figure.html src="total-votes.png" alt="VirusTotal response for an IP address with the total_votes object highlighted" w="731" h="592" %}

## 5. Decide whether it is malicious

Add a **Trigger** action. It passes an event on only if its rule matches. I used:

```text
search_for_ip_address.body.data.attributes.total_votes.malicious   is equal to   1
```

{% include figure.html src="trigger-conf.png" alt="Trigger action with a rule comparing the malicious vote count to 1" w="492" h="818" %}

This worked for the demonstration, but it is a weak rule in two ways:

- **"Equal to 1" misses the worst cases.** An address with 20 malicious votes doesn't match. Use *greater than* 0.
- **`total_votes` is community opinion.** For verdicts from security vendors, use `last_analysis_stats.malicious` in the same response, with a threshold of two or three to reduce false positives.

## 6. Send the alert

Finally, add a **Send Email** action. The subject includes the time from `DATE("now")`, and the body includes the address from `search_for_ip_address.body.data.id`.

{% include figure.html src="email-conf.png" alt="Send Email action with the current date in the subject and the malicious IP in the body" w="466" h="397" %}

## Run the story

{% include figure.html src="full.png" alt="The finished Tines story with six connected actions and event counts" caption="The complete story. The counters include earlier test runs." w="456" h="722" %}

Eight addresses matched, and each one produced an email:

{% include figure.html src="check-email.png" alt="Inbox with eight Malicious IP Alert emails, each naming a different address" w="1503" h="393" %}

One email per address is fine for a test, but it would soon be ignored in a real SOC. Collecting the results into a single report is the first improvement I would make.

## Where to take it next

- Run the story on a schedule.
- Send one summary in place of many emails.
- Open a case for each finding, as I do in [Creating DFIR-IRIS cases from Elasticsearch alerts]({{ site.baseurl }}{% post_url 2024-09-22-elastic-alert-integration-with-tines %}).

## References

- [Event Transform](https://www.tines.com/docs/actions/types/event-transformation/), Tines documentation
- [Get an IP address report](https://docs.virustotal.com/reference/ip-info), VirusTotal API documentation
