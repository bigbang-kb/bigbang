# HTML site (optional)

Only when `knowledgebase.html: true`. Builds `<root>/knowledgebase/html/`, a static site people can open in a browser, straight from disk or from any static host.

**The markdown stays the source of truth.** Each HTML page embeds its markdown page unchanged, and `site.js` renders it in the browser. So you never hand-convert markdown to HTML, and the site can't drift from the KB.

Rendering uses marked and Mermaid from a CDN, so pages need internet access to render. Without it, they show the raw markdown.

People can open the pages straight from disk. Browser automation tools often can't open `file://` pages, so to check the site with one, serve the `html/` folder over HTTP on `127.0.0.1` (e.g. `python -m http.server --bind 127.0.0.1`) and stop the server afterwards.

## Output

```
knowledgebase/html/
  index.html                 one .html per .md page, same relative path
  overview.html
  components/<id>.html
  apis/<name>.html
  data/<name>.html
  ...
  assets/site.js             copied unchanged from <skill>/templates/html/site.js
  assets/style.css           copied unchanged from <skill>/templates/html/style.css
  assets/nav.js              generated (below)
```

## Steps

1. Copy `site.js` and `style.css` into `html/assets/`.
2. **Write `html/assets/nav.js`** from `manifest.json`, grouped like the Map in `index.md`. Paths are relative to `html/`, with `.html` extensions.

   ```js
   window.BB_PROJECT = { name: "Sample", generated: "2026-12-13" };
   window.BB_NAV = [
     { group: "Understand", pages: [
       { path: "index.html", title: "Home" },
       { path: "overview.html", title: "Overview" },
       { path: "architecture.html", title: "Architecture" } ] },
     { group: "Components", pages: [ { path: "components/catalog-api.html", title: "Catalog API" } ] },
     { group: "APIs", pages: [] },
     { group: "Data", pages: [] },
     { group: "Build and run", pages: [] },
     { group: "Reference", pages: [] }
   ];
   ```

   **Groups:**

   | Group | Pages |
   |---|---|
   | Understand | index, overview, architecture |
   | Components | components/* |
   | APIs | apis/* |
   | Data | data/* |
   | Build and run | build-and-deploy, infrastructure, security, operations, development, platforms |
   | Reference | changelog, decisions, glossary, sources, open-questions |

   With many components, sort the Components group by inferred role (APIs, batch jobs, front ends, services, libraries, other); the role is in `manifest.json`.

3. **Write one HTML page per markdown page.** Fill `<skill>/templates/html/page.html`:

   | Placeholder | Value |
   |---|---|
   | `{{title}}` | The page title from frontmatter. |
   | `{{project}}` | `project.name`. |
   | `{{root}}` | The path from this page to `html/`: `.` for top-level pages, `..` for `components/x.html`, `../..` for `components/x/module.html`. |
   | `{{page}}` | This page's path relative to `html/`, e.g. `components/catalog-api.html`. |
   | `{{markdown}}` | The full markdown file, frontmatter included, with every `</script` replaced by `<\/script` so it can't end the script tag early. Nothing else is changed or escaped. |

4. **Check the result.**
   - No `{{` remains in any HTML file.
   - Every `.md` page has a matching `.html` page.

`site.js` takes care of the rest:
- it strips the frontmatter and shows the `summary` under the title;
- it turns `.md` links into `.html`;
- it renders Mermaid blocks;
- it styles `[source:path]` citations;
- it builds the sidebar from `nav.js`.
