document.addEventListener('click', (e) => {
  const ask = e.target.closest('[data-logout-ask]');
  if (ask) {
    const box = document.getElementById('logoutConfirm');
    if (box) { box.hidden = false; ask.hidden = true; }
    return;
  }
  const cancel = e.target.closest('[data-logout-cancel]');
  if (cancel) {
    const box = document.getElementById('logoutConfirm');
    if (box) box.hidden = true;
    const again = document.querySelector('[data-logout-ask]');
    if (again) again.hidden = false;
  }
});

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const sel = btn.getAttribute('data-copy');
  const value = sel.startsWith('#') ? (document.querySelector(sel) || {}).value : sel;
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const el = document.createElement('textarea');
    el.value = value;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    el.remove();
  }
  const old = btn.textContent;
  btn.textContent = 'اتنسخ ✓';
  setTimeout(() => { btn.textContent = old; }, 1600);
});

document.addEventListener('input', (e) => {
  if (e.target.tagName !== 'TEXTAREA') return;
  const counter = document.getElementById('counter');
  if (!counter) return;
  const max = Number(e.target.getAttribute('maxlength') || 280);
  counter.textContent = `${Math.max(0, max - e.target.value.length)} حرف متبقي`;
});

const ta = document.querySelector('textarea[maxlength]');
if (ta) {
  const counter = document.getElementById('counter');
  if (counter) counter.textContent = `${Math.max(0, Number(ta.getAttribute('maxlength')) - ta.value.length)} حرف متبقي`;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
  });
}

function drawToBlob(source, width, height, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode'))), 'image/jpeg', quality);
  });
}

async function shrinkImage(file, maxSide, quality) {
  try {
    const bitmap = await createImageBitmap(file);
    const blob = await drawToBlob(bitmap, bitmap.width, bitmap.height, maxSide, quality);
    if (bitmap.close) bitmap.close();
    return blob;
  } catch {}
  let img;
  try {
    img = await loadImage(file);
  } catch {
    await new Promise((r) => setTimeout(r, 150));
    img = await loadImage(file);
  }
  return drawToBlob(img, img.width, img.height, maxSide, quality);
}

const photoInput = document.getElementById('photoInput');
if (photoInput) {
  const box = document.getElementById('avatarBox');
  const state = document.getElementById('photoState');
  const form = photoInput.closest('form');
  let readyBlob = null;

  // Squeeze the picture until it fits, instead of failing on big camera files.
  async function compress(file) {
    const steps = [[512, 0.82], [448, 0.72], [384, 0.62], [320, 0.55], [256, 0.5]];
    let best = null;
    for (const [side, quality] of steps) {
      const blob = await shrinkImage(file, side, quality);
      best = blob;
      if (blob.size <= 300 * 1024) break;
    }
    return best;
  }

  photoInput.addEventListener('change', async () => {
    const file = photoInput.files && photoInput.files[0];
    readyBlob = null;
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      if (state) state.textContent = 'اختار صورة من الكاميرا أو من صورك.';
      photoInput.value = '';
      return;
    }
    if (state) state.textContent = 'بنجهّز الصورة…';
    try {
      const blob = await compress(file);
      if (!blob) throw new Error('empty');
      readyBlob = blob;
      try {
        const dt = new DataTransfer();
        dt.items.add(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
        photoInput.files = dt.files;
      } catch {}
      if (box) {
        box.innerHTML = '<img class="avatar big" alt="">';
        const preview = box.querySelector('img');
        if (preview) preview.src = URL.createObjectURL(blob);
      }
      const kb = Math.max(1, Math.round(blob.size / 1024));
      if (state) state.textContent = `جاهزة (${kb} كيلوبايت) — دوس حفظ.`;
    } catch (err) {
      console.warn('photo resize failed', err && err.message);
      readyBlob = null;
      if (state) state.textContent = 'مش عرفنا نقرا الصورة دي. جرّب صورة JPG أو PNG تانية.';
      photoInput.value = '';
    }
  });

  // Send the compressed file ourselves, so it still works on browsers that
  // will not let a page replace the file input.
  if (form) {
    form.addEventListener('submit', async (e) => {
      if (!readyBlob) return;
      e.preventDefault();
      const fd = new FormData(form);
      fd.set('photo', readyBlob, 'photo.jpg');
      const submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      try {
        const res = await fetch(form.action, { method: 'POST', body: fd, credentials: 'same-origin', redirect: 'follow' });
        window.location.href = res.redirected ? res.url : '/me/settings?saved=1';
      } catch {
        if (submit) submit.disabled = false;
        if (state) state.textContent = 'الرفع ما كملش. جرّب تاني.';
      }
    });
  }
}

// Keep one anonymous voter id across cookie clearing, and fill vote forms with it.
try {
  const fromPage = document.body && document.body.getAttribute('data-voter');
  if (fromPage) localStorage.setItem('candid_v', fromPage);
} catch {}

try {
  const saved = localStorage.getItem('candid_v');
  if (saved) {
    document.querySelectorAll('input.visitor-field').forEach((el) => {
      if (!el.value) el.value = saved;
    });
  }
} catch {}
