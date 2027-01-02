interface ContentExtApi {
  runtime: {
    onMessage: {
      addListener: (cb: (msg: { type?: string; translation?: string; engine?: string; error?: string }) => void) => void;
    };
  };
}

const contentApi = ((globalThis as unknown as { browser?: ContentExtApi; chrome?: ContentExtApi }).browser ||
  (globalThis as unknown as { chrome?: ContentExtApi }).chrome)!;

const OVERLAY_ID = 'lingua-ai-mv3-toast';

function showSafeToast(title: string, body: string, isError = false): void {
  document.getElementById(OVERLAY_ID)?.remove();

  const wrap = document.createElement('div');
  wrap.id = OVERLAY_ID;
  wrap.setAttribute('role', 'status');
  Object.assign(wrap.style, {
    position: 'fixed',
    right: '16px',
    bottom: '16px',
    zIndex: '2147483647',
    maxWidth: '340px',
    background: isError ? '#450a0a' : '#0f172a',
    color: '#f8fafc',
    border: isError ? '1px solid #ef4444' : '1px solid #334155',
    borderRadius: '12px',
    padding: '12px 14px',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    fontSize: '13px',
    boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
  });

  const head = document.createElement('div');
  Object.assign(head.style, {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '6px',
    fontWeight: '600',
    fontSize: '12px',
    color: isError ? '#fca5a5' : '#93c5fd',
  });
  head.textContent = title;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '×';
  Object.assign(closeBtn.style, {
    background: 'transparent',
    border: 'none',
    color: '#94a3b8',
    fontSize: '16px',
    cursor: 'pointer',
    marginLeft: '10px',
  });
  closeBtn.addEventListener('click', () => wrap.remove());
  head.appendChild(closeBtn);

  const text = document.createElement('div');
  text.textContent = body;
  text.style.lineHeight = '1.45';
  text.style.whiteSpace = 'pre-wrap';

  wrap.appendChild(head);
  wrap.appendChild(text);
  document.documentElement.appendChild(wrap);
}

contentApi.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'LINGUA_SHOW_RESULT') {
    showSafeToast(`LINGUA AI · ${msg.engine || 'Yerel'}`, msg.translation || '');
  } else if (msg?.type === 'LINGUA_SHOW_ERROR') {
    showSafeToast('LINGUA AI · Hata', msg.error || 'Çeviri yapılamadı.', true);
  }
});
