// bigbang knowledge base site. Copied unchanged into knowledgebase/html/assets/.
// Renders the markdown embedded in each page, builds the sidebar from nav.js,
// turns .md links into .html, renders Mermaid diagrams and styles citations.
(function () {
  var body = document.body;
  var root = body.getAttribute('data-root') || '.';
  var current = body.getAttribute('data-page') || '';
  var content = document.getElementById('content');
  var source = (document.getElementById('md') || {}).textContent || '';

  // Split off YAML frontmatter; only title and summary are shown.
  var meta = {};
  var markdown = source.replace(/^\s*---\r?\n([\s\S]*?)\r?\n---\r?\n?/, function (_, fm) {
    fm.split(/\r?\n/).forEach(function (line) {
      var m = line.match(/^(title|summary|updated):\s*(.*)$/);
      if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, '');
    });
    return '';
  });

  if (window.marked && typeof window.marked.parse === 'function') {
    content.innerHTML = window.marked.parse(markdown);
  } else {
    // Offline or CDN blocked: show the markdown as plain text.
    var pre = document.createElement('pre');
    pre.className = 'raw';
    pre.textContent = markdown;
    content.innerHTML = '';
    content.appendChild(pre);
  }

  // Summary and updated date under the first heading.
  var h1 = content.querySelector('h1');
  if (h1 && (meta.summary || meta.updated)) {
    var lead = document.createElement('p');
    lead.className = 'lead';
    lead.textContent = meta.summary || '';
    if (meta.updated) {
      var when = document.createElement('span');
      when.className = 'updated';
      when.textContent = 'Updated ' + meta.updated;
      lead.appendChild(when);
    }
    h1.insertAdjacentElement('afterend', lead);
  }
  if (meta.title) document.title = meta.title + ' · ' + ((window.BB_PROJECT || {}).name || 'Knowledge base');

  // Relative .md links -> .html (keep anchors).
  content.querySelectorAll('a[href]').forEach(function (a) {
    var href = a.getAttribute('href');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(href) && /\.md(#|$)/.test(href)) {
      a.setAttribute('href', href.replace(/\.md(#|$)/, '.html$1'));
    }
  });

  // Mermaid code blocks -> diagrams.
  var diagrams = content.querySelectorAll('pre > code.language-mermaid');
  diagrams.forEach(function (code) {
    var div = document.createElement('div');
    div.className = 'mermaid';
    div.textContent = code.textContent;
    code.parentElement.replaceWith(div);
  });
  if (diagrams.length && window.mermaid) {
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    window.mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'neutral', securityLevel: 'strict' });
    window.mermaid.run({ nodes: content.querySelectorAll('.mermaid') });
  }

  // Citations like [catalog-api:src/app.ts#L12] or [T0:glossary.SKU] -> styled spans.
  var cite = /\[((?:T0|[a-z0-9][a-z0-9_-]*):[^\]\s][^\]]*)\]/g;
  var hasCite = new RegExp(cite.source); // non-global: no lastIndex state between tests
  var walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
    acceptNode: function (node) {
      if (node.parentElement.closest('pre, code, a, .mermaid')) return NodeFilter.FILTER_REJECT;
      return hasCite.test(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  var nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(function (node) {
    var frag = document.createDocumentFragment();
    var text = node.nodeValue;
    var last = 0;
    text.replace(cite, function (match, ref, offset) {
      frag.appendChild(document.createTextNode(text.slice(last, offset)));
      var span = document.createElement('span');
      span.className = 'cite';
      span.title = 'Source: ' + ref;
      span.textContent = ref;
      frag.appendChild(span);
      last = offset + match.length;
      return match;
    });
    frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  });

  // Sidebar.
  var nav = document.getElementById('nav');
  (window.BB_NAV || []).forEach(function (group) {
    if (!group.pages || !group.pages.length) return;
    var h = document.createElement('h2');
    h.textContent = group.group;
    nav.appendChild(h);
    var ul = document.createElement('ul');
    group.pages.forEach(function (p) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = root + '/' + p.path;
      a.textContent = p.title;
      if (p.path === current) a.setAttribute('aria-current', 'page');
      li.appendChild(a);
      ul.appendChild(li);
    });
    nav.appendChild(ul);
  });
})();
