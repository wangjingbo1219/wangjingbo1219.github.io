(() => {
  // Native lazy loading can fetch covers several screens ahead on phones.
  const lecture = document.querySelector('#lecture');
  if (lecture) {
    const loadCovers = () => {
      lecture.querySelectorAll('img[data-src]').forEach(image => {
        image.src = image.dataset.src;
        image.removeAttribute('data-src');
      });
    };
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        loadCovers();
        observer.disconnect();
      }, { rootMargin: '480px 0px' });
      observer.observe(lecture);
      window.addEventListener('beforeprint', loadCovers, { once: true });
    } else loadCovers();
  }

  // Warm just the linked HTML after a deliberate hover or keyboard focus.
  const connection = navigator.connection;
  if (!connection || (!connection.saveData && !/2g|3g/.test(connection.effectiveType))) {
    const prefetched = new Set();
    document.querySelectorAll('#lecture a[href$="/"]').forEach(link => {
      let timer;
      const prefetch = () => {
        if (document.hidden || prefetched.has(link.href)) return;
        prefetched.add(link.href);
        const hint = document.createElement('link');
        hint.rel = 'prefetch';
        hint.href = link.href;
        document.head.appendChild(hint);
      };
      link.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse') timer = setTimeout(prefetch, 160);
      });
      link.addEventListener('pointerleave', () => clearTimeout(timer));
      link.addEventListener('focus', () => {
        if (link.matches(':focus-visible')) prefetch();
      });
    });
  }

})();
