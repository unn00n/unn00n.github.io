// Progressive enhancements. Every page is readable without this file.

// Theme toggle: flips the current theme and remembers the choice.
const root = document.documentElement;
const toggle = document.querySelector("#theme-toggle");
if (toggle) {
  toggle.hidden = false;
  toggle.addEventListener("click", () => {
    const current =
      root.getAttribute("data-theme") ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = current === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch (e) {
      // Storage is blocked. The theme still changes for this page.
    }
  });
}

// Contents list, built from the post's second-level headings.
const toc = document.querySelector("#toc");
const headings = document.querySelectorAll(".post > .content > h2[id]");
if (toc && headings.length > 2) {
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  const list = document.createElement("ol");
  summary.textContent = "On this page";
  headings.forEach((heading) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = `#${heading.id}`;
    link.textContent = heading.textContent;
    item.append(link);
    list.append(item);
  });
  details.append(summary, list);
  details.open = matchMedia("(min-width: 66rem)").matches;
  toc.append(details);
  toc.hidden = false;
}

// Image viewer. Without it, the link opens the image file.
const zoomLinks = document.querySelectorAll(".content a.zoom");
if (zoomLinks.length && "showModal" in HTMLDialogElement.prototype) {
  const viewer = document.createElement("dialog");
  const image = document.createElement("img");
  viewer.className = "viewer";
  viewer.append(image);
  viewer.addEventListener("click", () => viewer.close());
  document.body.append(viewer);

  zoomLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      image.src = link.href;
      image.alt = link.querySelector("img").alt;
      viewer.showModal();
    });
  });
}

// Copy buttons on code blocks.
if (navigator.clipboard) {
  document.querySelectorAll("div.highlighter-rouge").forEach((block) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy";
    button.textContent = "Copy";
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(block.querySelector("code").textContent);
        button.textContent = "Copied";
      } catch (e) {
        button.textContent = "Copy failed";
      }
      setTimeout(() => (button.textContent = "Copy"), 1500);
    });
    block.append(button);
  });
}
