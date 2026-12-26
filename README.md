# unn00n.github.io

Source for [unn00n.github.io](https://unn00n.github.io), a blog about SOC engineering, detection and digital forensics. It is built with Jekyll and hosted on GitHub Pages.

## Run it locally

```bash
bundle install
bundle exec jekyll serve
```

Then open `http://localhost:4000`.

## Write a post

Create `all_collections/_posts/YYYY-MM-DD-short-name.md`. The file name sets the address, so don't rename a post after it is published.

```yaml
---
title: A specific, descriptive title
description: One sentence, shown in the post list and in search results.
date: 2026-01-31
categories: [SOC Engineering]
image: /assets/images/2026-01-31-short-name/preview.png  # shown when the link is shared
images: /assets/images/2026-01-31-short-name             # folder used by figure.html
---
```

- **Categories** must match an entry in `_data/topics.yml`, or the post won't appear on the Topics page.
- **Updates:** set `last_modified_at` when you revise a post.
- **Headings:** start at `##`. The contents list is built from these when there are more than two.

Add screenshots with a figure. `w` and `h` are the image's pixel size and are optional, but they stop the page from jumping as images load.

```liquid
{% include figure.html src="1.png" alt="What the image shows" caption="Optional caption." w="1200" h="600" %}
```

Turn a quote into a warning by adding a class on the line after it:

```markdown
> **Lab use only.** Explain the risk here.
{: .warning}
```

Before publishing, check screenshots and configuration samples for passwords, tokens and email addresses.

## Layout

| Path | Contents |
|---|---|
| `_layouts/`, `_includes/` | Page templates |
| `_data/author.yml` | Name, avatar and contact links |
| `_data/topics.yml` | Topic names and descriptions |
| `assets/css/main.css` | All styles, with light and dark colours defined at the top |
| `assets/js/site.js` | Theme switch, contents list, image viewer and copy buttons |
