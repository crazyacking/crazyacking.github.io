(() => {
  const theme = document.querySelector('.masthead [data-toggle-theme]');
  const root = document.documentElement;
  theme.hidden = false;
  theme.setAttribute('aria-pressed', root.dataset.theme === 'dark');
  theme.onclick = () => {
    const dark = root.dataset.theme !== 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    theme.setAttribute('aria-pressed', dark);
    try { localStorage.setItem('zhihan-theme', root.dataset.theme); } catch {}
  };

  const print = document.querySelector('.profile [data-print]');
  if (print) {
    print.hidden = false;
    print.onclick = () => window.print();
  }

  const launcher = document.querySelector('.masthead [data-open-search]');
  const dialog = document.querySelector('body > dialog[data-index]');
  if (!dialog?.showModal) return;

  const input = dialog.querySelector('input');
  const results = dialog.querySelector('.search-results');
  let posts;
  let pending;

  function showStatus(message) {
    const line = document.createElement('p');
    line.textContent = message;
    results.replaceChildren(line);
  }

  function parsePost(entry) {
    const field = name => entry.querySelector(name).textContent.trim();
    const title = field('title');
    const content = field('content').replace(/\s+/g, ' ');
    const url = field('url');
    const metadata = [title, field('description'), field('tags'), url].join(' ').toLowerCase();
    return { title, url, metadata, content, searchable: content.toLowerCase() };
  }

  function filter() {
    if (!posts) return;
    const query = input.value.trim().toLowerCase().replace(/\s+/g, ' ');
    const matches = document.createDocumentFragment();
    for (const post of posts) {
      const match = post.searchable.indexOf(query);
      if (match < 0 && !post.metadata.includes(query)) continue;
      const link = document.createElement('a');
      link.href = post.url;
      link.textContent = post.title;
      if (query && match >= 0) {
        const snippet = document.createElement('small');
        const start = Math.max(0, match - 22);
        const end = match + query.length + 40;
        snippet.textContent = (start > 0 ? '…' : '') + post.content.slice(start, end)
          + (end < post.content.length ? '…' : '');
        link.append(snippet);
      }
      matches.append(link);
    }
    if (matches.childElementCount) results.replaceChildren(matches);
    else showStatus('没有匹配的文章，试试其他关键词。');
    results.scrollTop = 0;
  }

  async function fetchPosts(signal) {
    const response = await fetch(dialog.dataset.index, { signal });
    if (!response.ok) throw new Error(`Search index: ${response.status}`);
    const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('Invalid search index');
    return Array.from(xml.querySelectorAll('entry'), parsePost);
  }

  async function loadIndex() {
    pending?.abort();
    const request = new AbortController();
    pending = request;
    const timeout = setTimeout(() => request.abort(), 10_000);
    showStatus('正在加载文章…');
    try {
      const items = await fetchPosts(request.signal);
      if (pending !== request || !dialog.open) return;
      posts = items;
    } catch {
      if (pending !== request || !dialog.open) return;
      showStatus(request.signal.aborted
        ? '搜索索引加载超时，请关闭搜索后重试。'
        : '搜索索引暂时不可用，请从归档浏览文章。');
      return;
    } finally {
      clearTimeout(timeout);
      if (pending === request) pending = null;
    }
    filter();
  }

  function search() {
    if (dialog.open) return;
    dialog.showModal();
    input.select();
    if (posts) filter();
    else loadIndex();
  }

  dialog.onclose = () => {
    // The close event may arrive after a quick reopen. Never cancel the new request.
    if (!dialog.open) pending?.abort();
  };
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close();
  };
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    if (input.value.trim()) results.querySelector('a')?.click();
  };
  launcher.onclick = search;
  launcher.hidden = false;
  input.oninput = filter;
  document.addEventListener('keydown', event => {
    if (event.key !== '/' || dialog.open || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target.closest('input, textarea, [contenteditable]')) return;
    event.preventDefault();
    search();
  });
})();
