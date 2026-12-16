// A small card inviting visitors to The Project Wall. Only on the wall's own URL: hidden when the wall is opened inside
// The Project Wall or Grand Wall of GLAM (they frame it), and gone for good once closed (one key for every wall, same origin).
(() => {
  const KEY = 'tpw-invite-closed';
  try { if (window.top !== window.self || localStorage.getItem(KEY)) return; } catch { return; }
  const css = `
#tpw-invite { position: fixed; right: 14px; bottom: var(--tpw-b, 70px); z-index: 60; width: min(300px, calc(100vw - 28px)); box-sizing: border-box;
  padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line, rgba(127,127,127,.3));
  background: var(--bg, var(--paper, #fff)); color: var(--fg, var(--ink, #1c1c1c)); box-shadow: 0 8px 28px rgba(0,0,0,.18);
  font: 13.5px/1.4 system-ui, sans-serif; display: grid; grid-template-columns: 34px 1fr; gap: 4px 10px; align-items: center;
  opacity: 0; transform: translateY(12px); transition: opacity .35s, transform .35s; }
#tpw-invite.on { opacity: 1; transform: none; }
#tpw-invite img { width: 34px; height: 34px; grid-row: span 2; }
#tpw-invite b { font-size: 14px; padding-right: 22px; }
#tpw-invite p { margin: 0; opacity: .8; }
#tpw-invite a { grid-column: 2; justify-self: start; margin-top: 6px; padding: 6px 12px; border-radius: 999px; font-weight: 700;
  text-decoration: none; background: var(--accent, var(--ink, #0f8a94)); color: var(--bg, var(--paper, #fff)); }
#tpw-invite button { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; border: 0; border-radius: 50%;
  background: none; color: inherit; font-size: 18px; line-height: 1; cursor: pointer; opacity: .6; }
#tpw-invite button:hover { opacity: 1; }
@media (prefers-reduced-motion: reduce) { #tpw-invite { transition: none; } }`;
  setTimeout(() => {
    const st = document.createElement('style');
    st.textContent = css;
    const card = document.createElement('aside');
    card.id = 'tpw-invite';
    card.setAttribute('aria-label', 'The Project Wall');
    card.innerHTML = `<img src="../the-project-wall/assets/logo.svg" alt="" onerror="this.remove()">
<b>Part of The Project Wall</b><p>See this wall beside every other hall of knowledge, on one globe.</p>
<a href="https://servantsofknowledge.github.io/the-project-wall/">Visit The Project Wall →</a>
<button type="button" aria-label="Close">×</button>`;
    const place = () => {  // sit just above the pinned Servants of Knowledge footer
      const f = document.querySelector('footer.sok');
      const top = f && f.getBoundingClientRect().top;
      card.style.setProperty('--tpw-b', (top > 0 && top < innerHeight ? innerHeight - top : 0) + 12 + 'px');
    };
    card.querySelector('button').onclick = () => {
      try { localStorage.setItem(KEY, '1'); } catch {}
      card.remove(); removeEventListener('resize', place);
    };
    document.head.append(st);
    document.body.append(card);
    place(); addEventListener('resize', place);
    requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add('on')));
  }, 3000);  // after the wall has drawn, so it doesn't compete with the first look
})();
