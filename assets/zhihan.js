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

  function filter() {
    if (!posts) return;
    const query = input.value.toLowerCase().trim();
    results.replaceChildren();
    for (const post of posts) {
      if (!post.text.includes(query)) continue;
      const link = document.createElement('a');
      link.href = post.url;
      link.textContent = post.title;
      results.append(link);
    }
    if (!results.childElementCount) results.textContent = '没有匹配的文章，试试其他关键词。';
  }

  async function search() {
    dialog.showModal();
    input.select();
    if (!posts) {
      results.textContent = '正在加载文章…';
      try {
        const response = await fetch(dialog.dataset.index);
        if (!response.ok) throw new Error();
        const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
        if (xml.querySelector('parsererror')) throw new Error();
        posts = Array.from(xml.querySelectorAll('entry'), entry => ({
          title: entry.querySelector('title').textContent,
          url: entry.querySelector('url').textContent,
          text: entry.textContent.toLowerCase()
        }));
      } catch {
        results.textContent = '搜索索引暂时不可用，请从归档浏览文章。';
        return;
      }
    }
    filter();
  }

  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault();
    if (input.value.trim()) results.querySelector('a')?.click();
  };
  input.onkeydown = event => {
    // A search input otherwise consumes the first Escape to clear its value.
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    dialog.close();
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
