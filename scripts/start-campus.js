// Embedded by build-public-site.cjs with an exact CSP hash. No extra boot request.
(() => {
  const shell = document.getElementById('campus-start');
  const title = shell.querySelector('strong');
  const details = shell.querySelector('p');
  shell.querySelector('a').onclick = event => {
    event.preventDefault();
    window.location.reload();
  };
  function failed() {
    title.textContent = 'Chưa thể mở Coder’s Den Campus';
    details.textContent = 'Không tải được tệp cần thiết. Hãy kiểm tra kết nối rồi tải lại trang.';
  }
  function start() {
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'script';
    preload.href = document.getElementById('campus-js').content;
    document.head.appendChild(preload);
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = document.getElementById('campus-css').content;
    style.onerror = failed;
    style.onload = () => {
      const script = document.createElement('script');
      script.src = preload.href;
      script.onerror = failed;
      document.head.appendChild(script);
    };
    document.head.appendChild(style);
  }
  // WebKit may suppress painting while initial stylesheet/script loads are pending.
  // Finish the HTML document first, then download both assets in parallel.
  window.addEventListener('load', () => setTimeout(start, 0), { once: true });
})();
