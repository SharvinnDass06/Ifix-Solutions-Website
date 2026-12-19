const API_BASE = "https://ifix-solutions-backend-1.onrender.com/api";
const WHATSAPP_NUMBER = "601110093835";
const ITEMS_PER_PAGE = 8;

// The Google link, rating and number of reviews are set in the admin panel (Reviews tab > Google link and rating)
const REVIEWS_PER_PAGE = 6;

// Your social media pages. Paste each full link between the quotes (for example 'https://www.instagram.com/yourname').
// An item only shows in the footer once it has a link.
const SOCIAL_LINKS = { tiktok: 'https://www.tiktok.com/@ifixsolutionsn9', instagram: 'https://www.instagram.com/ifixsolutions_/', facebook: 'https://www.facebook.com/ifixsolutionsrasahjaya/' };
const SOCIAL_HOSTS = { tiktok: ['tiktok.com'], instagram: ['instagram.com', 'instagr.am'], facebook: ['facebook.com', 'fb.com', 'fb.me'] };
const safeSocialUrl = (kind, v) => {
  try { const u = new URL(v); const h = u.hostname.toLowerCase(); return u.protocol === 'https:' && SOCIAL_HOSTS[kind].some(d => h === d || h.endsWith('.' + d)) ? u.href : ''; }
  catch (e) { return ''; }
};

let allProducts = [], filtered = [], currentPage = 1, activeSub = '';
let allReviews = [], reviewsShown = 0;
let cart = [];
try { cart = JSON.parse(localStorage.getItem('ifix_cart')) || []; } catch (e) { cart = []; }

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => 'RM ' + (parseFloat(n) || 0).toFixed(2);

// The price a customer pays: the sale price while a sale is on (the server works it out), otherwise the normal price
const unitPrice = p => (p.sale_price !== null && p.sale_price !== undefined && p.sale_price !== '' && Number(p.sale_price) < Number(p.price)) ? Number(p.sale_price) : Number(p.price);
const onSale = p => unitPrice(p) < Number(p.price);
const saleEnds = p => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.sale_ends || ''); if (!m) return '';
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
};
const priceHtml = (p, cls = 'product-price') => onSale(p)
  ? `<div class="price-block"><div class="price-row"><span class="${cls}">${money(unitPrice(p))}</span><s class="was-price">${money(p.price)}</s></div>${saleEnds(p) ? `<div class="sale-note">Sale ends ${saleEnds(p)}</div>` : ''}</div>`
  : `<span class="${cls}">${money(p.price)}</span>`;
const saleBadge = p => onSale(p) ? `<span class="sale-badge">-${esc(p.discount_percent)}%</span>` : '';
const SKELETONS = '<div class="skeleton"></div>'.repeat(4);

document.addEventListener('DOMContentLoaded', () => {
  loadProducts();
  loadPosters();
  loadGallery();
  loadReviews();
  setupFilters();
  setupCart();
  setupOrderForm();
  setupProductModal();
  setupRepairForm();
  setupPageUI();
  setupFooter();
  updateCart();
});

/* ---------- Toast ---------- */
let toastTimer;
function say(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ---------- Products ---------- */
async function loadProducts() {
  const grid = $('#productGrid'); if (!grid) return;
  // Free hosting can take a while to wake up, so tell people why it is slow
  const slow = setTimeout(() => grid.insertAdjacentHTML('beforeend',
    '<p class="grid-message">Connecting to the store server. The first load can take up to a minute.</p>'), 5000);
  try {
    const res = await fetch(`${API_BASE}/products`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    const list = json.data || json;
    allProducts = Array.isArray(list) ? list : [];
    if (allProducts.length) syncCartWithProducts();
    applyFilters();
  } catch (err) {
    console.error('Error loading products:', err);
    grid.innerHTML = '<div class="grid-message">We could not load the products.<br><button class="btn btn-primary" id="retryBtn">Try again</button></div>';
    $('#retryBtn').onclick = () => { grid.innerHTML = SKELETONS; loadProducts(); };
  } finally { clearTimeout(slow); }
}

// Sub-categories (for example Accessories > Mouse, Keyboard, Headphones) come from the products themselves.
// The filter buttons only appear when the chosen category has products with a subcategory.
// Ready-made categories and their types. Add or rename them here (keep the same spelling in admin.html).
const CATEGORY_TYPES = {
  "Printers & Ink": [
    "Printers",
    "Ink Cartridges & Bottles"
  ],
  "Peripherals & Input Devices": [
    "Mice",
    "Keyboards & Combos",
    "Audio & Speakers"
  ],
  "Laptop Accessories & Cooling": [
    "Cooling Pads & Stands",
    "Laptop Protection"
  ],
  "Cables, Adapters & Power": [
    "Display & Computer Cables",
    "Networking Cables",
    "Phone & USB Cables",
    "Chargers & Power"
  ],
  "Storage & Readers": [
    "Flash Drives & Memory Cards",
    "External Hard Drives",
    "Card Readers & Hubs"
  ],
  "Accessories": [
    "Laptop Backpacks"
  ]
};
const subOf = p => String(p.subcategory || '').trim();
function renderSubChips(category) {
  const box = $('#subcategoryChips'); if (!box) return;
  const catLow = String(category || 'all').toLowerCase(), subs = new Map(); let inCat = 0;
  const preset = Object.entries(CATEGORY_TYPES).find(([k]) => k.toLowerCase() === catLow);
  if (preset) for (const t of preset[1]) subs.set(t.toLowerCase(), { label: t, n: 0 });
  if (catLow !== 'all') for (const p of allProducts) {
    if (String(p.category || '').toLowerCase() !== catLow) continue;
    inCat++;
    const s = subOf(p); if (!s) continue;
    const e = subs.get(s.toLowerCase()) || { label: s, n: 0 }; e.n++; subs.set(s.toLowerCase(), e);
  }
  if (!subs.size) { box.hidden = true; box.innerHTML = ''; activeSub = ''; return; }
  if (activeSub && !subs.has(activeSub.toLowerCase())) activeSub = '';
  const chip = (label, n, value) => `<button type="button" class="subchip${activeSub.toLowerCase() === value.toLowerCase() ? ' active' : ''}" data-sub="${esc(value)}" aria-pressed="${activeSub.toLowerCase() === value.toLowerCase()}">${esc(label)} <span>${n}</span></button>`;
  box.innerHTML = chip(`All ${category}`, inCat, '') + [...subs.values()].sort((a, b) => preset ? 0 : a.label.localeCompare(b.label)).map(e => chip(e.label, e.n, e.label)).join('');
  box.hidden = false;
}

function applyFilters(resetPage = true) {
  if (resetPage) currentPage = 1;
  const q = ($('#catalogSearch')?.value || '').toLowerCase().trim();
  const cat = ($('#categoryFilter')?.value || 'all').toLowerCase();
  const cond = ($('#conditionFilter')?.value || 'all').toLowerCase();
  const condOn = cond !== 'all';
  renderSubChips($('#categoryFilter')?.value || 'all');
  const sub = activeSub.toLowerCase();

  filtered = allProducts.filter(p => {
    const name = (p.name || '').toLowerCase(), pc = (p.category || '').toLowerCase();
    const pcond = String(p.condition || p.condition_type || '').toLowerCase();
    return (name.includes(q) || pc.includes(q) || subOf(p).toLowerCase().includes(q))
      && (cat === 'all' || pc === cat)
      && (!sub || subOf(p).toLowerCase() === sub)
      && (!condOn || pcond.includes(cond.split(/[ /-]/)[0]));
  });
  const sort = $('#sortSelect')?.value || 'default';
  if (sort === 'price-asc') filtered.sort((a, b) => unitPrice(a) - unitPrice(b));
  else if (sort === 'price-desc') filtered.sort((a, b) => unitPrice(b) - unitPrice(a));
  else if (sort === 'name') filtered.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  renderProducts();
}

// Small "Brand New" / "Refurbished" tag on each product card
const condTag = p => {
  const c = String(p.condition_type || p.condition || '').trim();
  return c ? ` <span class="cond ${/refurb|second|used/i.test(c) ? 'cond-refurb' : 'cond-new'}">${esc(c)}</span>` : '';
};

// Specs saved in the admin panel (processor, RAM, storage and so on)
const SPEC_LABELS = [['processor', 'Processor'], ['ram', 'Memory (RAM)'], ['storage', 'Storage'], ['screen', 'Screen'], ['graphics', 'Graphics'], ['os', 'Operating system'], ['included', 'Included'], ['other', 'More details']];
const getSpecs = p => { let s = p.specs; if (typeof s === 'string') { try { s = JSON.parse(s); } catch (e) { s = null; } } return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; };
const hasSpecs = p => SPEC_LABELS.some(([k]) => String(getSpecs(p)[k] ?? '').trim());

function stockInfo(p) {
  const stock = Number(p.stock_quantity);
  const known = !isNaN(stock) && p.stock_quantity !== null && p.stock_quantity !== '';
  const out = known && stock <= 0, lowClass = known && stock <= 3;
  return { out, lowClass, text: !known ? '' : out ? 'Currently unavailable' : stock <= 3 ? `Only ${stock} left` : `${stock} in stock` };
}

// Hover zoom is only for computers (laptops and desktop PCs), and only inside the "View specs" popup
const canZoom = p => ['laptop', 'laptops', 'desktop pc', 'desktop pcs', 'desktop', 'desktops'].includes(String(p.category || '').trim().toLowerCase());

// Coloured condition badge on the picture (green = brand new, blue = refurbished or second-hand)
const condBadge = p => {
  const c = String(p.condition_type || p.condition || '').trim();
  return c ? `<span class="cond-badge ${/refurb|second|used/i.test(c) ? 'refurb' : 'new'}">${esc(c)}</span>` : '';
};
// Makes a picture link safe to use inside a CSS url('...')
const cssUrl = u => String(u).replace(/["'()\s\\]/g, ch => encodeURIComponent(ch));

function productCard(p) {
  const st = stockInfo(p), specs = hasSpecs(p), has = specs || (Array.isArray(p.gallery) && p.gallery.length > 0); // the popup shows specs and/or extra photos
  const open = has ? ` data-open="${esc(p.id)}"` : '';
  const img = p.image_url
    ? `<div class="pimg" style="--bg:url('${esc(cssUrl(p.image_url))}')"><img src="${esc(p.image_url)}" alt="${esc(p.name)}" class="product-img"${open} loading="lazy">${(p.gallery || []).length ? `<span class="photo-count"><i class="fa-solid fa-images" aria-hidden="true"></i> ${1 + p.gallery.length}</span>` : ''}</div>`
    : `<div class="product-img ph"${open}><i class="fa-solid fa-laptop"></i></div>`;
  const stock = st.text ? `<div class="stock${st.out ? ' out' : st.lowClass ? ' low' : ''}">${st.text}</div>` : '';
  return `<div class="product-card">${saleBadge(p)}${condBadge(p)}${img}
    <div class="product-info">
      <p class="product-specs" title="${esc(p.category)}${subOf(p) ? ' - ' + esc(subOf(p)) : ''}">${esc(subOf(p) || p.category)}</p>
      <h3 class="product-title"${open}>${esc(p.name)}</h3>
      <div class="product-bottom">
        ${priceHtml(p)}
        ${stock}
        <div class="product-actions${has ? ' two' : ''}">
          ${has ? `<button class="btn-specs" data-open="${esc(p.id)}">${specs ? 'View specs' : 'View photos'}</button>` : ''}
          <button class="btn-add-cart" data-id="${esc(p.id)}" ${st.out ? 'disabled' : ''}>${st.out ? 'Out of stock' : 'Add to cart'}</button>
        </div>
      </div>
    </div></div>`;
}


// The product popup: photo, price, every spec and Add to cart
const SPEC_ICONS = { processor: 'fa-microchip', ram: 'fa-memory', storage: 'fa-hard-drive', screen: 'fa-display', graphics: 'fa-gamepad', os: 'fa-window-maximize', included: 'fa-gift', other: 'fa-circle-info' };
let pdShare = { title: '', text: '' };
let pdImages = [], pdIndex = 0; // the photos shown in the popup and which one is on screen
function pdShow(i) {
  if (pdImages.length < 2) return;
  pdIndex = (i + pdImages.length) % pdImages.length;
  const box = $('#productDetail'), pane = box.querySelector('.pd-img'), img = pane.querySelector('img');
  img.classList.remove('swap'); void img.offsetWidth; img.src = pdImages[pdIndex]; img.classList.add('swap');
  pane.style.setProperty('--bg', `url('${cssUrl(pdImages[pdIndex])}')`);
  box.querySelectorAll('.pd-thumb').forEach((t, k) => t.classList.toggle('on', k === pdIndex));
  const c = pane.querySelector('.pd-count'); if (c) c.textContent = (pdIndex + 1) + ' / ' + pdImages.length;
  const on = box.querySelector('.pd-thumb.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}
function openProduct(id) {
  const p = allProducts.find(x => String(x.id) === String(id)), box = $('#productDetail'); if (!p || !box) return;
  const s = getSpecs(p), st = stockInfo(p);
  const list = SPEC_LABELS.filter(([k]) => String(s[k] ?? '').trim());
  const tiles = list.map(([k, label], i) => `<div class="spec-tile${k === 'included' || k === 'other' ? ' wide' : ''}" style="--i:${i}"><span class="spec-ic"><i class="fa-solid ${SPEC_ICONS[k] || 'fa-circle-info'}" aria-hidden="true"></i></span><div class="spec-txt"><span class="spec-k">${label}</span><strong class="spec-v">${esc(s[k])}</strong></div></div>`).join('');
  const price = unitPrice(p), was = Number(p.price), saving = was > price ? was - price : 0;
  const imgs = [p.image_url, ...(Array.isArray(p.gallery) ? p.gallery : [])].filter(Boolean);
  pdImages = imgs; pdIndex = 0;
  const waText = `Hi I FIX SOLUTIONS, I'm interested in ${p.name} (RM ${price.toFixed(2)}). Is it still available?`;
  pdShare = { title: p.name, text: [p.name + ' - RM ' + price.toFixed(2), ...list.map(([k, label]) => label + ': ' + s[k])].join('\n') };
  box.innerHTML = `<div class="pd">
    <div class="pd-media">
      <div class="pd-img${canZoom(p) ? ' zoom' : ''}"${imgs[0] ? ` style="--bg:url('${esc(cssUrl(imgs[0]))}')"` : ''}>${saleBadge(p)}${imgs[0] ? `<img src="${esc(imgs[0])}" alt="${esc(p.name)}">` : '<i class="fa-solid fa-laptop" aria-hidden="true"></i>'}
        ${imgs.length > 1 ? `<button type="button" class="pd-nav prev" data-dir="prev" aria-label="Previous photo"><span aria-hidden="true">&#8249;</span></button><button type="button" class="pd-nav next" data-dir="next" aria-label="Next photo"><span aria-hidden="true">&#8250;</span></button><span class="pd-count">1 / ${imgs.length}</span>` : ''}</div>
      ${imgs.length > 1 ? `<div class="pd-thumbs">${imgs.map((u, i) => `<button type="button" class="pd-thumb${i ? '' : ' on'}" data-i="${i}" aria-label="Show photo ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>
    <div class="pd-body">
      <p class="pd-eyebrow">${esc(p.category)}${subOf(p) ? ' &middot; ' + esc(subOf(p)) : ''}</p>
      <h2 id="pdTitle">${esc(p.name)}</h2>
      <div class="pd-badges">${condBadge(p)}${st.text ? `<span class="stock${st.out ? ' out' : st.lowClass ? ' low' : ''}">${st.text}</span>` : ''}</div>
      <div class="pd-priceline">${priceHtml(p, 'pd-price')}${saving ? `<span class="save-chip">Save RM ${saving.toFixed(2)}</span>` : ''}</div>
      ${tiles ? `<h3 class="pd-h">Specifications</h3><div class="spec-grid">${tiles}</div>` : ''}
      <div class="pd-cta">
      <button class="btn-add-cart pd-add" data-id="${esc(p.id)}" ${st.out ? 'disabled' : ''}><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i> ${st.out ? 'Out of stock' : 'Add to cart'}</button>
        <div class="pd-links">
          <a class="pd-link" href="https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Ask about this item</a>
          <button type="button" class="pd-link" data-pd-share><i class="fa-solid fa-share-nodes" aria-hidden="true"></i> <span>${tiles ? 'Share specs' : 'Share this item'}</span></button>
        </div>
      </div>
    </div></div>`;
  $('#productModal').style.display = 'flex'; document.body.style.overflow = 'hidden';
}
function setupProductModal() {
  const modal = $('#productModal'); if (!modal) return;
  const close = () => { modal.style.display = 'none'; const cart = $('#cartModal'); if (!cart || cart.style.display === 'none') document.body.style.overflow = ''; };
  $('#closeProductBtn').addEventListener('click', close);
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  // Photo gallery: thumbnails, arrows, keyboard arrows and swiping
  modal.addEventListener('click', e => {
    const t = e.target.closest('.pd-thumb'); if (t) return pdShow(Number(t.dataset.i));
    const n = e.target.closest('.pd-nav'); if (n) pdShow(pdIndex + (n.dataset.dir === 'next' ? 1 : -1));
  });
  document.addEventListener('keydown', e => {
    if (modal.style.display !== 'flex' || pdImages.length < 2) return;
    if (e.key === 'ArrowRight') pdShow(pdIndex + 1); else if (e.key === 'ArrowLeft') pdShow(pdIndex - 1);
  });
  let sx = null, sy = 0;
  modal.addEventListener('touchstart', e => { if (e.target.closest('.pd-img')) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
  modal.addEventListener('touchend', e => {
    if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) pdShow(pdIndex + (dx < 0 ? 1 : -1));
  }, { passive: true });
  // Share specs: opens the phone's share sheet, or copies the specs on a computer
  modal.addEventListener('click', async e => {
    const b = e.target.closest('[data-pd-share]'); if (!b) return;
    const label = b.querySelector('span'), orig = label.textContent, say = t => { label.textContent = t; setTimeout(() => { label.textContent = orig; }, 2200); };
    try {
      if (navigator.share) await navigator.share({ title: pdShare.title, text: pdShare.text, url: location.href.split('#')[0] });
      else { await navigator.clipboard.writeText(pdShare.text + '\n' + location.href.split('#')[0]); say('Copied!'); }
    } catch (err) { if (err && err.name !== 'AbortError') say('Could not copy'); }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}

function renderProducts() {
  const grid = $('#productGrid'); if (!grid) return;
  const rc = $('#resultCount'); if (rc) rc.textContent = '';
  if (!filtered.length) {
    const condChosen = ($('#conditionFilter')?.value || 'all') !== 'all';
    const noCondYet = condChosen && !allProducts.some(p => p.condition_type || p.condition);
    grid.innerHTML = `<p class="grid-message">${noCondYet ? 'Condition details are still being added to our products. Please check back soon, or choose All Conditions.' : allProducts.length ? 'No products match your search. Try another keyword or clear the filters.' : 'No products available yet. Check back soon.'}</p>`;
    renderPagination(0); return;
  }
  const pages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  if (currentPage > pages) currentPage = 1;
  const start = (currentPage - 1) * ITEMS_PER_PAGE;
  const shown = filtered.slice(start, start + ITEMS_PER_PAGE);
  grid.innerHTML = shown.map(productCard).join('');
  if (rc) rc.textContent = filtered.length <= ITEMS_PER_PAGE ? `${filtered.length} product${filtered.length === 1 ? '' : 's'}` : `Showing ${start + 1}\u2013${start + shown.length} of ${filtered.length} product${filtered.length === 1 ? '' : 's'}`;
  renderPagination(pages);
}

function renderPagination(pages) {
  let el = $('#paginationContainer');
  if (!el) { el = document.createElement('div'); el.id = 'paginationContainer'; el.className = 'pagination'; $('#productGrid').after(el); }
  if (pages <= 1) { el.innerHTML = ''; return; }
  const btn = (label, page, cls = '', off = false) =>
    `<button data-page="${page}" class="${cls}" ${off ? 'disabled' : ''} ${cls === 'current' ? 'aria-current="page"' : ''}>${label}</button>`;
  let html = btn('Previous', currentPage - 1, '', currentPage === 1);
  for (let i = 1; i <= pages; i++) html += btn(i, i, i === currentPage ? 'current' : '');
  el.innerHTML = html + btn('Next', currentPage + 1, '', currentPage === pages);
}

function setupFilters() {
  const header = $('#headerSearch'), catalog = $('#catalogSearch');
  const goToCatalog = () => $('#products').scrollIntoView({ behavior: 'smooth' });

  header.addEventListener('input', () => { catalog.value = header.value; applyFilters(); });
  catalog.addEventListener('input', () => { header.value = catalog.value; applyFilters(); });
  header.addEventListener('keydown', e => { if (e.key === 'Enter') goToCatalog(); });
  $('.search-btn').addEventListener('click', goToCatalog);
  $('#categoryFilter').addEventListener('change', () => { activeSub = ''; applyFilters(); });
  ['#conditionFilter', '#sortSelect'].forEach(s => $(s).addEventListener('change', () => applyFilters()));
  $('#subcategoryChips').addEventListener('click', e => { const b = e.target.closest('.subchip'); if (b) { activeSub = b.dataset.sub; applyFilters(); } });

  // Category cards on the home page pre-select the filter
  $$('[data-category]').forEach(c => c.addEventListener('click', () => {
    $('#categoryFilter').value = c.dataset.category; activeSub = ''; applyFilters();
  }));

  document.addEventListener('click', e => {
    const pg = e.target.closest('#paginationContainer button');
    if (pg && !pg.disabled) { currentPage = Number(pg.dataset.page); renderProducts(); goToCatalog(); }
    const add = e.target.closest('.btn-add-cart');
    if (add) return addToCart(add.dataset.id);
    const open = e.target.closest('[data-open]');
    if (open) openProduct(open.dataset.open);
  });
}

/* ---------- Cart ---------- */
function saveCart() { try { localStorage.setItem('ifix_cart', JSON.stringify(cart)); } catch (e) { /* storage unavailable */ } }

function addToCart(id) {
  const p = allProducts.find(x => String(x.id) === String(id)); if (!p) return;
  const item = cart.find(i => String(i.id) === String(id));
  const max = Number(p.stock_quantity);
  if (item && !isNaN(max) && item.qty >= max) return say(`Only ${max} in stock`);
  item ? item.qty++ : cart.push({ ...p, qty: 1 });
  saveCart(); updateCart(); say(`${p.name} added to cart`);
}

// The cart is kept on the customer's device, so refresh its prices, names and stock from the latest product list.
// That way a sale that has started or ended is always reflected, and removed products leave the cart.
function syncCartWithProducts() {
  let gone = 0;
  cart = cart.filter(i => {
    const p = allProducts.find(x => String(x.id) === String(i.id));
    if (!p) { gone++; return false; }
    Object.assign(i, { name: p.name, price: p.price, sale_price: p.sale_price, discount_percent: p.discount_percent, sale_ends: p.sale_ends, stock_quantity: p.stock_quantity });
    const st = Number(p.stock_quantity);
    if (p.stock_quantity !== null && p.stock_quantity !== '' && !isNaN(st) && i.qty > st) i.qty = Math.max(st, 0);
    if (i.qty <= 0) { gone++; return false; }
    return true;
  });
  saveCart(); updateCart();
  if (gone) say('Some items in your cart are no longer available');
}

function changeQty(id, delta) {
  const item = cart.find(i => String(i.id) === String(id)); if (!item) return;
  const max = Number(item.stock_quantity);
  if (delta > 0 && !isNaN(max) && item.qty >= max) return say(`Only ${max} in stock`);
  item.qty += delta;
  if (item.qty <= 0) cart = cart.filter(i => i !== item);
  saveCart(); updateCart();
}

function updateCart() {
  const count = cart.reduce((s, i) => s + i.qty, 0);
  const badge = $('#cartCount');
  if (badge && badge.textContent !== String(count)) {
    badge.textContent = count;
    badge.classList.remove('bump'); void badge.offsetWidth; badge.classList.add('bump');
  }
  const list = $('#cartItemsList'), totalEl = $('#cartTotalPrice');
  if (!list || !totalEl) return;
  let total = 0;
  list.innerHTML = cart.length ? cart.map(i => {
    const price = unitPrice(i) || 0; total += price * i.qty;
    return `<div class="cart-item">
      <div><strong>${esc(i.name)}</strong><br><small>${money(price)} each${onSale(i) ? ` <s>${money(i.price)}</s>` : ''} &middot; <b>${money(price * i.qty)}</b></small></div>
      <div class="qty">
        <button data-act="dec" data-id="${esc(i.id)}" aria-label="${i.qty === 1 ? 'Remove' : 'Decrease quantity'}">&minus;</button>
        <span>${i.qty}</span>
        <button data-act="inc" data-id="${esc(i.id)}" aria-label="Increase quantity">+</button>
      </div></div>`;
  }).join('') : '<p class="empty-cart">Your cart is empty. Add something from the catalog.</p>';
  totalEl.textContent = total.toFixed(2);
  const orderForm = $('#orderForm'); if (orderForm) orderForm.hidden = cart.length === 0;
}

function setupCart() {
  const modal = $('#cartModal');
  const setOpen = open => {
    if (open) { $('#cartView').hidden = false; $('#orderDone').hidden = true; }
    modal.style.display = open ? 'flex' : 'none'; document.body.style.overflow = open ? 'hidden' : '';
  };
  $('#openCartBtn').addEventListener('click', () => setOpen(true));
  $('#closeCartBtn').addEventListener('click', () => setOpen(false));
  modal.addEventListener('click', e => { if (e.target === modal) setOpen(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });

  $('#cartItemsList').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    changeQty(b.dataset.id, b.dataset.act === 'inc' ? 1 : -1);
  });
}

/* ---------- Posters: wide promotion banners (managed in the admin panel > Posters) ---------- */
async function loadPosters() {
  const section = $('#promo'), box = $('#promoSlider'); if (!section || !box) return;
  let list = [];
  try { const res = await fetch(`${API_BASE}/posters`); if (res.ok) { const json = await res.json(); list = Array.isArray(json.data) ? json.data : []; } }
  catch (err) { return; }
  if (!list.length) return;
  box.innerHTML = list.map((p, i) => {
    const link = String(p.link_url || ''), anchor = /^#[A-Za-z][\w-]*$/.test(link), web = /^https:\/\/\S+$/.test(link);
    const img = `<img src="${API_BASE}/posters/${esc(p.id)}/image?v=${esc(p.v)}" alt="${esc(p.title || 'Promotion')}"${i ? ' loading="lazy"' : ''} decoding="async">`;
    return `<div class="promo-slide${i ? '' : ' active'}" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${list.length}">${anchor || web ? `<a href="${esc(link)}"${web ? ' target="_blank" rel="noopener"' : ''}>${img}</a>` : img}</div>`;
  }).join('') + (list.length > 1
    ? `<button class="promo-nav prev" aria-label="Previous poster">&#10094;</button><button class="promo-nav next" aria-label="Next poster">&#10095;</button><div class="promo-dots">${list.map((_, i) => `<button class="${i ? '' : 'active'}" data-dot="${i}" aria-label="Poster ${i + 1}"></button>`).join('')}</div>`
    : '');
  section.hidden = false;
  if (list.length < 2) return;
  const slides = $$('.promo-slide', box), dots = $$('[data-dot]', box); let cur = 0, timer = null;
  const show = n => { cur = (n + slides.length) % slides.length; slides.forEach((s, i) => s.classList.toggle('active', i === cur)); dots.forEach((d, i) => d.classList.toggle('active', i === cur)); };
  const stop = () => clearInterval(timer);
  const play = () => { stop(); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => show(cur + 1), 6000); };
  box.addEventListener('click', e => { const n = e.target.closest('.promo-nav'), d = e.target.closest('[data-dot]'); if (n) show(cur + (n.classList.contains('next') ? 1 : -1)); else if (d) show(Number(d.dataset.dot)); });
  box.addEventListener('mouseenter', stop); box.addEventListener('mouseleave', play); box.addEventListener('focusin', stop); box.addEventListener('focusout', play);
  play();
}

/* ---------- Customer photo strip (the photos are added in the admin panel > Gallery) ---------- */
async function loadGallery() {
  const section = $('#customer-showcase'), track = $('.customer-track'); if (!section || !track) return;
  let list = [];
  try { const res = await fetch(`${API_BASE}/gallery`); if (res.ok) { const json = await res.json(); list = Array.isArray(json.data) ? json.data : []; } }
  catch (err) { return; }
  if (!list.length) return;
  const card = p => `<div class="photo-card"><img src="${API_BASE}/gallery/${esc(p.id)}/image" alt="${esc(p.caption || 'Happy I FIX SOLUTIONS customer')}" loading="lazy" decoding="async">${p.caption ? `<span class="photo-caption">${esc(p.caption)}</span>` : ''}</div>`;
  // Repeat the photos enough times to fill a wide screen, then double the lot so the loop never jumps
  const once = Array.from({ length: Math.max(1, Math.ceil(2600 / (list.length * 270))) }, () => list.map(card).join('')).join('');
  track.innerHTML = once + once.replaceAll('<div class="photo-card">', '<div class="photo-card" aria-hidden="true">');
  section.hidden = false;
  track.style.animationDuration = Math.max(30, (track.scrollWidth / 2) / 60) + 's';
}

/* ---------- Placing an order (saved for the staff, then continues on WhatsApp) ---------- */
function setupOrderForm() {
  const form = $('#orderForm'); if (!form) return;
  const msg = $('#orderMsg'), btn = $('#orderBtn');
  // Remember the customer's name and phone on their own device, so they do not type them again
  const fillSaved = () => { try { const s = JSON.parse(localStorage.getItem('ifix_customer')); if (s) { $('#orderName').value = s.name || ''; $('#orderPhone').value = s.phone || ''; } } catch (e) { /* ignore */ } };
  fillSaved();

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!cart.length) return say('Your cart is empty');
    const name = $('#orderName').value.trim(), phone = $('#orderPhone').value.trim(), note = $('#orderNote').value.trim();
    msg.className = ''; msg.textContent = '';
    if (!name || !phone) { msg.className = 'err'; msg.textContent = 'Please enter your name and phone number.'; return; }
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Placing your order...';
    try {
      // Only product ids and quantities are sent. The server works out the names, prices and total itself.
      const res = await fetch(`${API_BASE}/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, note, items: cart.map(i => ({ id: i.id, qty: i.qty })) })
      });
      const result = await res.json().catch(() => ({}));
      if (!result.success) { msg.className = 'err'; msg.textContent = result.error || 'We could not place your order. Please try again, or message us on WhatsApp.'; return; }
      const o = result.data;
      try { localStorage.setItem('ifix_customer', JSON.stringify({ name, phone })); } catch (err) { /* ignore */ }
      const lines = o.items.map(i => `- ${i.name} x${i.qty} (${money(i.price * i.qty)})`);
      const text = `Hi I FIX SOLUTIONS, I just placed order #${o.id} on your website.\nName: ${name}\n${lines.join('\n')}\nTotal: ${money(o.total)}${note ? `\nNote: ${note}` : ''}`;
      $('#orderNumber').textContent = '#' + o.id;
      $('#orderWaBtn').href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
      cart = []; saveCart(); updateCart(); form.reset(); fillSaved();
      $('#cartView').hidden = true; $('#orderDone').hidden = false;
    } catch (err) {
      console.error(err); msg.className = 'err'; msg.textContent = 'Could not reach the server. It may be waking up, please try again in a moment.';
    } finally { btn.disabled = false; btn.textContent = label; }
  });
  $('#orderCloseBtn').addEventListener('click', () => { $('#cartModal').style.display = 'none'; document.body.style.overflow = ''; });
}

/* ---------- Repair booking ---------- */
function setupRepairForm() {
  const form = $('#repairBookingForm'); if (!form) return;
  const msg = $('#repairMsg'), btn = $('button[type="submit"]', form);

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const data = {
      full_name: $('#repairName').value.trim(),
      phone: $('#repairPhone').value.trim(),
      device_model: $('#repairDevice').value.trim(),
      requested_service: $('#repairServiceType').value,
      issue_description: $('#repairIssue').value.trim()
    };
    const label = btn.textContent;
    btn.disabled = true; btn.classList.add('loading'); btn.textContent = 'Submitting...';
    msg.className = ''; msg.textContent = '';
    try {
      const res = await fetch(`${API_BASE}/repairs`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
      });
      const result = await res.json().catch(() => ({}));
      if (result.success) {
        msg.className = 'ok'; msg.textContent = 'Booking received. We will contact you on WhatsApp soon.';
        form.reset(); say('Repair booking submitted');
      } else {
        msg.className = 'err'; msg.textContent = result.error || 'Something went wrong. Please check your details and try again.';
      }
    } catch (err) {
      console.error(err);
      msg.className = 'err'; msg.textContent = 'Could not reach the server. Check your connection and try again.';
    } finally {
      btn.disabled = false; btn.classList.remove('loading'); btn.textContent = label;
    }
  });

  // Hero chips and problem cards pre-select the requested service
  const sel = $('#repairServiceType');
  const sync = () => $$('.problem').forEach(b => b.classList.toggle('selected', b.dataset.service === sel.value));
  $$('.chip, .problem').forEach(el => el.addEventListener('click', () => {
    sel.value = el.dataset.service; sync();
    sel.classList.remove('flash'); void sel.offsetWidth; sel.classList.add('flash');
    if (el.classList.contains('chip')) $('#services').scrollIntoView({ behavior: 'smooth' });
    else if (innerWidth <= 960) $('.repair-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  sel.addEventListener('change', sync);
  form.addEventListener('reset', () => setTimeout(sync));
}

/* ---------- Page UI: header, menu, scrollspy, slider ---------- */
function setupPageUI() {
  // Footer reuses the header logo, so there is only one copy of the image in the page
  const hl = $('.logo img');
  if (hl) $$('img[data-logo]').forEach(i => { i.src = hl.src; });

  const header = $('header');
  const onScroll = () => header.classList.toggle('scrolled', scrollY > (header.classList.contains('scrolled') ? 4 : 16));
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const toggle = $('#menuToggle'), nav = $('#mainNav');
  const setMenu = open => {
    nav.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', open);
    toggle.firstElementChild.className = open ? 'fa-solid fa-xmark' : 'fa-solid fa-bars';
  };
  toggle.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  $$('#mainNav a').forEach(a => a.addEventListener('click', () => setMenu(false)));

  const links = $$('#mainNav ul a');
  const spy = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) links.forEach(l => l.classList.toggle('active', l.getAttribute('href') === '#' + e.target.id));
  }), { rootMargin: '-40% 0px -55% 0px' });
  links.forEach(l => { const t = $(l.getAttribute('href')); if (t) spy.observe(t); });

}

/* ---------- Customer reviews (added by staff in the admin panel) ---------- */
const AVATAR_COLORS = ['#8e44ad', '#2980b9', '#27ae60', '#d35400', '#16a085', '#c0392b', '#2c3e50', '#e67e22'];
const avatarColor = n => AVATAR_COLORS[[...String(n)].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_COLORS.length];

// "2 months ago" - same style as Google, and it stays correct as time passes
function timeAgo(dateStr) {
  const d = new Date(dateStr); if (isNaN(d)) return '';
  const days = Math.floor((Date.now() - d) / 86400000);
  if (days < 1) return 'Today';
  if (days < 7) return days === 1 ? 'a day ago' : `${days} days ago`;
  if (days < 30) { const w = Math.floor(days / 7); return w === 1 ? 'a week ago' : `${w} weeks ago`; }
  if (days < 365) { const m = Math.floor(days / 30); return m === 1 ? 'a month ago' : `${m} months ago`; }
  const y = Math.floor(days / 365); return y === 1 ? 'a year ago' : `${y} years ago`;
}

const isPhoto = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v);
const GOOGLE_HOSTS = ['google.com', 'google.com.my', 'g.page', 'g.co', 'goo.gl', 'share.google'];
// Only real Google links are ever used for the button
const safeGoogleUrl = v => {
  try { const u = new URL(v); const h = u.hostname.toLowerCase(); return u.protocol === 'https:' && GOOGLE_HOSTS.some(d => h === d || h.endsWith('.' + d)) ? u.href : ''; }
  catch (e) { return ''; }
};
async function loadGoogleSettings() {
  try { const res = await fetch(`${API_BASE}/settings`); if (!res.ok) return {}; const json = await res.json(); return json.data || {}; }
  catch (err) { return {}; }
}

function reviewCard(r) {
  const name = String(r.reviewer_name).trim();
  const n = Math.max(1, Math.min(5, Math.round(Number(r.rating)) || 5));
  const date = timeAgo(r.review_date);
  return `<article class="review-card fade-in"><i class="fa-brands fa-google g" aria-hidden="true"></i>
    <div class="avatar-letter" style="background:${avatarColor(name)}">${esc(name.charAt(0).toUpperCase())}${isPhoto(r.photo_url) ? `<img src="${esc(r.photo_url)}" alt="" onerror="this.remove()">` : ''}</div>
    <h4>${esc(name)}</h4>
    <div class="stars" aria-label="${n} out of 5 stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</div>
    ${date ? `<span class="review-date">${date}</span>` : ''}
    <p class="review-text">${esc(r.review_text)}</p>
    <button class="read-more" hidden>Read more</button></article>`;
}

function showMoreReviews() {
  const grid = $('#reviewsGrid');
  const next = allReviews.slice(reviewsShown, reviewsShown + REVIEWS_PER_PAGE);
  grid.insertAdjacentHTML('beforeend', next.map(reviewCard).join(''));
  reviewsShown += next.length;
  // Only offer "Read more" on reviews that are actually cut off
  $$('.review-card', grid).forEach(c => {
    const t = $('.review-text', c);
    if (t.scrollHeight > t.clientHeight + 1) $('.read-more', c).hidden = false;
  });
  $('#loadMoreReviews').hidden = reviewsShown >= allReviews.length;
}

async function loadReviews() {
  const grid = $('#reviewsGrid'); if (!grid) return;
  try {
    const res = await fetch(`${API_BASE}/reviews`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json(); const list = json.data || json;
    allReviews = (Array.isArray(list) ? list : [])
      .filter(r => r.is_visible !== false && r.reviewer_name && r.review_text)
      .sort((a, b) => new Date(b.review_date || 0) - new Date(a.review_date || 0));
  } catch (err) { allReviews = []; }

  // Google link, rating and review count come from the admin panel (Reviews tab > Google link and rating)
  const g = await loadGoogleSettings();
  const rating = Number(g.google_rating), count = Number(g.google_review_count), reviewUrl = safeGoogleUrl(g.google_review_url);
  if (rating > 0 && count > 0) {
    const pct = Math.max(0, Math.min(100, rating / 5 * 100)) + '%';  // 4.4 stars fills 88% of the stars
    $('#heroRating').textContent = `${rating} on Google`;
    $('#heroStars').style.setProperty('--pct', pct);
    $('#heroBadge').hidden = false;
  }
  const gbtn = $('#googleReviewBtn');
  if (reviewUrl) { gbtn.href = reviewUrl; gbtn.hidden = false; }

  if (!allReviews.length) {
    grid.innerHTML = `<div class="reviews-empty"><i class="fa-brands fa-google"></i><p>Our customer reviews will appear here soon.${reviewUrl ? ' Used our service? We would love to hear from you.' : ''}</p></div>`;
    return;
  }
  showMoreReviews();
  $('#loadMoreReviews').addEventListener('click', showMoreReviews);
  grid.addEventListener('click', e => {
    const b = e.target.closest('.read-more'); if (!b) return;
    const open = b.closest('.review-card').classList.toggle('open');
    b.textContent = open ? 'Show less' : 'Read more';
  });
}

/* ---------- Footer: WhatsApp number in one place, and social links ---------- */
function setupFooter() {
  // Every WhatsApp link on the page uses WHATSAPP_NUMBER (set at the top of this file)
  $$('a[href*="wa.me/"]').forEach(a => { a.href = a.href.replace(/wa\.me\/\d*/, 'wa.me/' + WHATSAPP_NUMBER); });
  let any = false;
  $$('[data-social]').forEach(li => {
    const url = safeSocialUrl(li.dataset.social, SOCIAL_LINKS[li.dataset.social]);
    if (url) { $('a', li).href = url; li.hidden = false; any = true; }
  });
  const col = $('#followCol'); if (col) col.hidden = !any;
}
// "Shop by category" row: left / right arrows slide the cards
(function initCategoryCarousel() {
  const run = () => {
    const track = document.getElementById('catTrack'), prev = document.querySelector('.cat-prev'), next = document.querySelector('.cat-next');
    if (!track || !prev || !next) return;
    const step = () => { const c = track.querySelector('.cat-card'); return c ? c.getBoundingClientRect().width + 20 : 260; };
    const update = () => {
      prev.disabled = track.scrollLeft <= 4;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
    };
    prev.addEventListener('click', () => track.scrollBy({ left: -step() * 2, behavior: 'smooth' }));
    next.addEventListener('click', () => track.scrollBy({ left: step() * 2, behavior: 'smooth' }));
    track.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

// Hero photo slideshow: changes every 6 seconds, the dots let visitors pick a photo.
// The pictures can be changed in the admin page (Home photos tab). With none added there, the built-in shop photos show.
(function initHeroSlides() {
  const run = () => {
    const hero = document.querySelector('.hero'); if (!hero) return;
    const box = hero.querySelector('.hero-slides'), dotBox = hero.querySelector('.hero-dots');
    const builtIn = { slides: box.innerHTML, dots: dotBox.innerHTML };
    let slides = [], dots = [], i = 0, timer = null, custom = 'builtin|';
    const refresh = () => { slides = [...hero.querySelectorAll('.hero-slide')]; dots = [...hero.querySelectorAll('.hero-dot')]; hero.classList.toggle('hero-single', slides.length < 2); };
    const show = n => {
      if (!slides.length) return;
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => s.classList.toggle('active', k === i));
      dots.forEach((d, k) => { d.classList.toggle('active', k === i); d.setAttribute('aria-current', k === i ? 'true' : 'false'); });
    };
    const stop = () => { clearInterval(timer); timer = null; };
    const start = () => { stop(); if (slides.length < 2 || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; timer = setInterval(() => show(i + 1), 6000); };
    dotBox.addEventListener('click', e => { const d = e.target.closest('.hero-dot'); if (d) { show(dots.indexOf(d)); start(); } });
    const prev = hero.querySelector('.hero-prev'), next = hero.querySelector('.hero-next');
    if (prev) prev.addEventListener('click', () => { show(i - 1); start(); });
    if (next) next.addEventListener('click', () => { show(i + 1); start(); });
    // Phones: swipe left or right on the hero to change the photo
    let x0 = null, y0 = 0;
    hero.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    hero.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { show(dx < 0 ? i + 1 : i - 1); start(); }
    }, { passive: true });
    document.addEventListener('visibilitychange', start);

    // Swap in the photos chosen in the admin page, or go back to the built-in ones
    const apply = (list, fallback) => {
      const sig = (list.length ? '' : fallback) + '|' + list.map(s => s.url).join('|'); if (sig === custom) return; custom = sig;
      if (list.length) {
        box.innerHTML = list.map((s, k) => `<div class="hero-slide${k ? '' : ' active'}" style="background-image: url('${esc(cssUrl(s.url))}')"></div>`).join('');
        dotBox.innerHTML = list.map((s, k) => `<button type="button" class="hero-dot${k ? '' : ' active'}" aria-label="Show photo ${k + 1}"></button>`).join('');
      } else if (fallback === 'plain') { box.innerHTML = ''; dotBox.innerHTML = ''; } // no photo at all: just the dark background
      else { box.innerHTML = builtIn.slides; dotBox.innerHTML = builtIn.dots; }
      refresh(); show(0); start();
    };
    const store = { get() { try { return JSON.parse(localStorage.getItem('ifix_hero') || 'null'); } catch (_) { return null; } }, set(v) { try { localStorage.setItem('ifix_hero', JSON.stringify(v)); } catch (_) { /* private mode */ } }, del() { try { localStorage.removeItem('ifix_hero'); } catch (_) { /* private mode */ } } };
    refresh(); show(0); start();
    const saved = store.get(); // the last known photos, straight away
    if (saved) { const l = Array.isArray(saved) ? saved : (saved.list || []), f = !Array.isArray(saved) && saved.fallback === 'plain' ? 'plain' : 'builtin'; if (l.length || f === 'plain') apply(l, f); }
    fetch(`${API_BASE}/hero`).then(r => r.json()).then(j => {
      if (!j || !Array.isArray(j.data)) return;
      const list = j.data.filter(s => s && typeof s.url === 'string' && /^https?:\/\//.test(s.url)), fb = j.fallback === 'plain' ? 'plain' : 'builtin';
      if (list.length || fb === 'plain') store.set({ list, fallback: fb }); else store.del();
      apply(list, fb);
    }).catch(() => { /* offline or the server is waking up: keep what is showing */ });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

// Hover zoom: the picture under the mouse is enlarged and follows the cursor, so small details are easy to see
document.addEventListener('mousemove', e => {
  const z = e.target.closest && e.target.closest('.pz, .pd-img.zoom'); if (!z) return;
  const r = z.getBoundingClientRect(); if (!r.width || !r.height) return;
  z.style.setProperty('--zx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
  z.style.setProperty('--zy', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
}, { passive: true });

/* ===== Festive themes (Christmas, Hari Raya, Deepavali, Chinese New Year) =====
   The admin turns a theme on. Visitors then see a greeting bar and a light animation.
   Add ?theme=christmas (or hariraya, deepavali, cny) to the website address to preview one. */
const THEME_INFO = {
  christmas: { name: 'Christmas', greeting: 'Merry Christmas from I FIX SOLUTIONS!' },
  hariraya: { name: 'Hari Raya', greeting: 'Selamat Hari Raya! Maaf zahir dan batin.' },
  deepavali: { name: 'Deepavali', greeting: 'Happy Deepavali! May your life be filled with light.' },
  cny: { name: 'Chinese New Year', greeting: 'Gong Xi Fa Cai! Happy Chinese New Year!' },
  newyear: { name: 'Happy New Year', greeting: `Happy New Year ${(() => { const d = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }); return Number(d.slice(0, 4)) + (d.slice(5, 7) === '12' ? 1 : 0); })()}! Thank you for your support.` }
};
const bauble = c => `<svg viewBox="0 0 40 60" aria-hidden="true"><line x1="20" y1="0" x2="20" y2="12" stroke="#e5e7eb" stroke-width="1.5"/><rect x="15" y="10" width="10" height="7" rx="1.5" fill="#facc15"/><circle cx="20" cy="38" r="19" fill="${c}"/><path d="M8 32q12-12 24 0" stroke="#fff" stroke-width="2.2" fill="none" opacity=".45"/><circle cx="13" cy="30" r="4" fill="#fff" opacity=".35"/></svg>`;
const SVG_KETUPAT = `<svg viewBox="0 0 40 62" aria-hidden="true"><line x1="20" y1="0" x2="20" y2="9" stroke="#fde68a" stroke-width="1.5"/><polygon points="20,9 36,29 20,49 4,29" fill="#22c55e" stroke="#14532d" stroke-width="1.6"/><path d="M12 19l16 20M28 19L12 39M20 9v40M4 29h32" stroke="#dcfce7" stroke-width="1.2" fill="none" opacity=".85"/><path d="M20 49l-5 11M20 49v11M20 49l5 11" stroke="#22c55e" stroke-width="2.2" stroke-linecap="round"/></svg>`;
const SVG_MOON = `<svg viewBox="0 0 48 62" aria-hidden="true"><line x1="22" y1="0" x2="22" y2="10" stroke="#fde68a" stroke-width="1.5"/><path d="M28 10A25 25 0 1 0 28 54A20 20 0 1 1 28 10Z" fill="#fde047" stroke="#ca8a04" stroke-width="1"/><polygon points="38,24 40,30 46,30 41,34 43,40 38,36 33,40 35,34 30,30 36,30" fill="#fde047"/></svg>`;
const SVG_DIYA = `<svg viewBox="0 0 48 44" aria-hidden="true"><path d="M3 22q21 24 42 0q-21 8-42 0z" fill="#b45309" stroke="#78350f" stroke-width="1.4"/><path d="M3 22q21 8 42 0q-21-8-42 0z" fill="#f59e0b"/><g class="flame"><path d="M24 2q9 11 0 19q-9-8 0-19z" fill="#fde047"/><path d="M24 9q5 6 0 11q-5-5 0-11z" fill="#f97316"/></g></svg>`;
const SVG_LANTERN = `<svg viewBox="0 0 40 62" aria-hidden="true"><line x1="20" y1="0" x2="20" y2="8" stroke="#facc15" stroke-width="2"/><rect x="13" y="7" width="14" height="5" rx="1.5" fill="#facc15"/><ellipse cx="20" cy="30" rx="17" ry="17" fill="#ef4444" stroke="#facc15" stroke-width="1.6"/><path d="M20 13q-11 17 0 34M20 13q11 17 0 34" stroke="#facc15" stroke-width="1.1" fill="none" opacity=".75"/><rect x="13" y="46" width="14" height="4" rx="1.5" fill="#facc15"/><path d="M20 50v10M15 50v7M25 50v7" stroke="#facc15" stroke-width="2" stroke-linecap="round"/></svg>`;
const balloon = c => `<svg viewBox="0 0 40 62" aria-hidden="true"><line x1="20" y1="0" x2="20" y2="13" stroke="#e5e7eb" stroke-width="1.4"/><path d="M17 17l3-4 3 4z" fill="${c}"/><ellipse cx="20" cy="35" rx="14" ry="18" fill="${c}"/><ellipse cx="14.5" cy="28" rx="4" ry="6.5" fill="#fff" opacity=".35"/></svg>`;
const SVG_GOLDSTAR = `<svg viewBox="0 0 44 62" aria-hidden="true"><line x1="22" y1="0" x2="22" y2="14" stroke="#fde68a" stroke-width="1.5"/><polygon points="22,12 27,26 42,26 30,35 34,50 22,41 10,50 14,35 2,26 17,26" fill="#fbbf24" stroke="#f59e0b" stroke-width="1.2" stroke-linejoin="round"/><polygon points="22,19 24.5,27 33,27 26,32 28.5,40 22,35 15.5,40 18,32 11,27 19.5,27" fill="#fde68a" opacity=".75"/></svg>`;
const THEME_DECO = {
  christmas: [bauble('#dc2626'), bauble('#16a34a'), bauble('#facc15')],
  hariraya: [SVG_KETUPAT, SVG_MOON, SVG_KETUPAT],
  deepavali: [SVG_DIYA, SVG_DIYA, SVG_DIYA],
  cny: [SVG_LANTERN, SVG_LANTERN, SVG_LANTERN],
  newyear: [balloon('#f59e0b'), SVG_GOLDSTAR, balloon('#3b82f6')]
};

// One small animation per festival, drawn on a see-through canvas that never blocks clicks
const fxStar = (ctx, x, y, r) => { ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? r * .35 : r; ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } ctx.closePath(); ctx.fill(); };
function fxDragon(ctx, x, y, t, dir, s) {
  const N = 24, gap = 17 * s, amp = 22 * s, w = t * 3.2, pos = i => ({ x: -i * gap, y: Math.sin(w + i * .5) * amp });
  ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.lineJoin = 'round'; ctx.globalAlpha = .94;
  for (let i = N; i >= 1; i--) {
    const p = pos(i), r = Math.max((15 - i * .4) * s, 3 * s);
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.moveTo(p.x - 4 * s, p.y - r + 1); ctx.lineTo(p.x, p.y - r - 8 * s); ctx.lineTo(p.x + 4 * s, p.y - r + 1); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.283); ctx.fillStyle = i % 2 ? '#dc2626' : '#b91c1c'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fbbf24'; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y + r * .2, r * .55, 0, Math.PI); ctx.fillStyle = 'rgba(253,230,138,.55)'; ctx.fill();
  }
  const h = pos(0); ctx.translate(h.x, h.y); ctx.rotate(Math.atan2(h.y - pos(1).y, gap) * .8);
  ctx.fillStyle = '#f97316'; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(-4 * s, k * 7 * s); ctx.lineTo(-30 * s, k * 14 * s - 4 * s); ctx.lineTo(-4 * s, k * 7 * s + 8 * s); ctx.fill(); }
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 4 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-2 * s, -14 * s); ctx.quadraticCurveTo(-12 * s, -34 * s, -32 * s, -30 * s); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(6 * s, 0, 24 * s, 17 * s, 0, 0, 6.283); ctx.fillStyle = '#dc2626'; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#fbbf24'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(30 * s, 5 * s, 15 * s, 10 * s, 0, 0, 6.283); ctx.fillStyle = '#ef4444'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#7f1d1d'; ctx.beginPath(); ctx.arc(38 * s, 1 * s, 2 * s, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(12 * s, -6 * s, 4.5 * s, 0, 6.283); ctx.fill(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(13 * s, -6 * s, 2.2 * s, 0, 6.283); ctx.fill();
  ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.moveTo(40 * s, 9 * s); ctx.quadraticCurveTo(58 * s, 14 * s, 62 * s, 30 * s); ctx.moveTo(40 * s, 6 * s); ctx.quadraticCurveTo(60 * s, 2 * s, 66 * s, -10 * s); ctx.stroke();
  ctx.restore();
}
const THEME_FX = {
  christmas: () => { let flakes = [];
    return {
      init(W, H, small, R) { flakes = Array.from({ length: small ? 32 : 70 }, () => ({ x: R(0, W), y: R(-H, H), r: R(2.2, 5), s: R(.5, 1.4), ph: R(0, 6.28), amp: R(8, 28) })); },
      frame(ctx, dt, t, W, H) { ctx.lineWidth = 1; for (const f of flakes) { f.y += (26 + f.r * 12) * f.s * dt; if (f.y > H + 10) { f.y = -10; f.x = Math.random() * W; }
        ctx.beginPath(); ctx.arc(f.x + Math.sin(t * f.s + f.ph) * f.amp, f.y, f.r, 0, 6.283); ctx.fillStyle = 'rgba(214,234,255,.96)'; ctx.fill(); ctx.strokeStyle = 'rgba(110,150,210,.6)'; ctx.stroke(); } } }; },
  hariraya: () => { let ks = [], stars = [];
    return {
      init(W, H, small, R) { ks = Array.from({ length: small ? 6 : 12 }, () => ({ x: R(0, W), y: R(-H, H), s: R(9, 15), v: R(.5, 1), ph: R(0, 6.28), amp: R(10, 24) }));
        stars = Array.from({ length: small ? 14 : 30 }, () => ({ x: R(0, W), y: R(0, H), r: R(2, 5), ph: R(0, 6.28) })); },
      frame(ctx, dt, t, W, H) {
        ctx.fillStyle = '#facc15'; for (const s of stars) { ctx.globalAlpha = .25 + .7 * Math.abs(Math.sin(t * 1.4 + s.ph)); fxStar(ctx, s.x, s.y, s.r); } ctx.globalAlpha = 1;
        for (const k of ks) { k.y += 24 * k.v * dt; if (k.y > H + 30) { k.y = -30; k.x = Math.random() * W; }
          ctx.save(); ctx.translate(k.x + Math.sin(t * k.v + k.ph) * k.amp, k.y); ctx.rotate(Math.sin(t * k.v + k.ph) * .4); const s = k.s;
          ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * .75, 0); ctx.lineTo(0, s); ctx.lineTo(-s * .75, 0); ctx.closePath(); ctx.fillStyle = '#22c55e'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#166534'; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-s * .4, -s * .5); ctx.lineTo(s * .4, s * .5); ctx.moveTo(s * .4, -s * .5); ctx.lineTo(-s * .4, s * .5); ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.strokeStyle = 'rgba(220,252,231,.9)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore(); } } }; },
  deepavali: () => { let sp = []; const cols = ['251,191,36', '249,115,22', '250,204,21'];
    return {
      init(W, H, small, R) { sp = Array.from({ length: small ? 26 : 56 }, () => ({ x: R(0, W), y: R(0, H), r: R(1.6, 3.8), v: R(18, 55), ph: R(0, 6.28), c: cols[Math.floor(R(0, 3))] })); },
      frame(ctx, dt, t, W, H) { for (const p of sp) { p.y -= p.v * dt; if (p.y < -12) { p.y = H + 12; p.x = Math.random() * W; }
        const a = .55 + .45 * Math.sin(t * 3 + p.ph), x = p.x + Math.sin(t + p.ph) * 10;
        ctx.beginPath(); ctx.arc(x, p.y, p.r * 3.4, 0, 6.283); ctx.fillStyle = `rgba(${p.c},${.16 * a})`; ctx.fill();
        ctx.beginPath(); ctx.arc(x, p.y, p.r, 0, 6.283); ctx.fillStyle = `rgba(${p.c},${a})`; ctx.fill(); } } }; },
  cny: () => { let gold = [], dragon = null, wait = 3, dir = 1;
    return {
      init(W, H, small, R) { gold = Array.from({ length: small ? 18 : 36 }, () => ({ x: R(0, W), y: R(-H, H), r: R(2, 4.6), v: R(25, 60), ph: R(0, 6.28) })); },
      frame(ctx, dt, t, W, H) {
        for (const g of gold) { g.y += g.v * dt; if (g.y > H + 10) { g.y = -10; g.x = Math.random() * W; }
          const x = g.x + Math.sin(t + g.ph) * 12; ctx.beginPath(); ctx.arc(x, g.y, g.r, 0, 6.283); ctx.fillStyle = '#facc15'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#b45309'; ctx.stroke();
          if (g.r > 3.2) { ctx.fillStyle = '#b45309'; ctx.fillRect(x - 1, g.y - 1, 2, 2); } }
        const s = Math.max(.55, Math.min(1, W / 1200)), len = 24 * 17 * s + 120;
        if (!dragon) { wait -= dt; if (wait <= 0) { dir = -dir; dragon = { x: dir > 0 ? -len : W + len, y: H * (.14 + Math.random() * .34), t: 0 }; } }
        else { dragon.t += dt; dragon.x += dir * 135 * dt; fxDragon(ctx, dragon.x, dragon.y, dragon.t, dir, s);
          if ((dir > 0 && dragon.x > W + 140) || (dir < 0 && dragon.x < -140)) { dragon = null; wait = 14 + Math.random() * 10; } } } }; }
};
THEME_FX.newyear = () => { let bursts = [], conf = [], wait = .6, small = false, Rf = Math.random;
  const cols = ['#f59e0b', '#ef4444', '#3b82f6', '#ec4899', '#22c55e', '#a855f7', '#eab308'], pick = () => cols[Math.floor(Math.random() * cols.length)];
  return {
    init(W, H, sm, R) { small = sm; Rf = R; bursts = []; wait = .6;
      conf = Array.from({ length: sm ? 22 : 44 }, () => ({ x: R(0, W), y: R(-H, H), w: R(5, 9), h: R(3, 6), v: R(30, 70), ph: R(0, 6.28), rot: R(0, 6.28), c: pick() })); },
    frame(ctx, dt, t, W, H) {
      wait -= dt;
      if (wait <= 0) { // a new firework
        wait = small ? Rf(1.6, 2.8) : Rf(.9, 1.9);
        const cx = Rf(.1 * W, .9 * W), cy = Rf(.12 * H, .5 * H), n = small ? 18 : 32, c1 = pick(), c2 = pick();
        bursts.push({ c1, c2, ps: Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + Rf(-.1, .1), sp = Rf(95, 200) * (i % 2 ? 1 : .6); return { x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, c: i % 2 ? c1 : c2 }; }) });
      }
      for (const c of conf) { c.y += c.v * dt; c.rot += dt * 3; if (c.y > H + 10) { c.y = -10; c.x = Math.random() * W; }
        ctx.save(); ctx.translate(c.x + Math.sin(t + c.ph) * 18, c.y); ctx.rotate(c.rot); ctx.globalAlpha = .9; ctx.fillStyle = c.c; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore(); }
      for (let b = bursts.length - 1; b >= 0; b--) {
        let alive = false;
        for (const p of bursts[b].ps) {
          if (p.life <= 0) continue; alive = true;
          p.vy += 90 * dt; p.vx *= .985; p.vy *= .985; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * .55;
          ctx.globalAlpha = Math.max(p.life, 0); ctx.strokeStyle = p.c; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x - p.vx * .04, p.y - p.vy * .035); ctx.lineTo(p.x, p.y); ctx.stroke();
          ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, 1.4 + 2 * Math.max(p.life, 0), 0, 6.283); ctx.fill();
        }
        if (!alive) bursts.splice(b, 1);
      }
      ctx.globalAlpha = 1;
    } }; };
function startThemeFx(name) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d'); if (!ctx) return null;
  cv.id = 'themeCanvas'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5), R = (a, b) => a + Math.random() * (b - a), fx = THEME_FX[name]();
  let W = 0, H = 0, raf = 0, last = 0, t = 0, running = false;
  const size = full => { const w = window.innerWidth, h = window.innerHeight; H = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); if (full || w !== W) { W = w; fx.init(W, H, W < 700, R); } };
  const loop = ts => { if (!running) return; const dt = Math.min((ts - (last || ts)) / 1000, .05); last = ts; t += dt; ctx.clearRect(0, 0, W, H); fx.frame(ctx, dt, t, W, H); raf = requestAnimationFrame(loop); };
  const start = () => { if (running || document.hidden || cv.style.display === 'none') return; running = true; last = 0; raf = requestAnimationFrame(loop); };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  size(true); window.addEventListener('resize', () => size(false)); document.addEventListener('visibilitychange', () => document.hidden ? stop() : start()); start();
  return { cv, on() { cv.style.display = ''; start(); }, off() { stop(); ctx.clearRect(0, 0, W, H); cv.style.display = 'none'; } };
}

(function initTheme() {
  let shown = '', shownGreeting = null, fx = null;
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
  const store = { get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } }, del(k) { try { localStorage.removeItem(k); } catch (_) { /* private mode */ } } };
  const clear = () => { ['themeBanner', 'themeCanvas', 'themeToggle'].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); }); document.documentElement.removeAttribute('data-theme'); shown = ''; shownGreeting = null; fx = null; };
  const apply = (name, greeting) => {
    if (!THEME_INFO[name]) return;
    if (shown === name && shownGreeting === greeting) return;
    clear(); shown = name; shownGreeting = greeting; document.documentElement.setAttribute('data-theme', name);
    {
      const deco = THEME_DECO[name].map((svg, i) => `<span class="td" style="--d:${i}">${svg}</span>`).join('');
      const bar = document.createElement('div'); bar.id = 'themeBanner'; bar.className = 'theme-banner t-' + name; bar.setAttribute('role', 'note');
      bar.innerHTML = `<div class="tb-side left">${deco}</div><p class="tb-text"></p><div class="tb-side right">${deco}</div>`;
      bar.querySelector('.tb-text').textContent = greeting || THEME_INFO[name].greeting;
      document.body.insertBefore(bar, document.body.firstChild);
    }
    fx = startThemeFx(name);
    if (fx) {
      const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'themeToggle'; btn.className = 'theme-toggle'; btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i>';
      const set = on => { btn.setAttribute('aria-pressed', String(on)); btn.setAttribute('aria-label', on ? 'Turn the festive effects off' : 'Turn the festive effects on'); btn.title = btn.getAttribute('aria-label'); btn.classList.toggle('off', !on); on ? fx.on() : fx.off(); };
      btn.addEventListener('click', () => { const on = btn.getAttribute('aria-pressed') !== 'true'; set(on); store.set('ifix_fx_off', on ? '0' : '1'); });
      document.body.appendChild(btn); set(store.get('ifix_fx_off') !== '1');
    }
  };
  const forced = new URLSearchParams(location.search).get('theme');
  if (forced && THEME_INFO[forced]) { apply(forced, ''); return; }
  // Show the last known theme straight away, then check with the server
  try { const c = JSON.parse(store.get('ifix_theme') || 'null'); if (c && THEME_INFO[c.name] && (!c.end || today() <= c.end)) apply(c.name, c.greeting || ''); } catch (_) { /* ignore a damaged saved value */ }
  fetch(`${API_BASE}/theme`).then(r => r.json()).then(j => {
    const d = j && j.data;
    if (d && d.active && THEME_INFO[d.theme]) { apply(d.theme, d.greeting || ''); store.set('ifix_theme', JSON.stringify({ name: d.theme, greeting: d.greeting || '', end: d.end || '' })); }
    else { clear(); store.del('ifix_theme'); }
  }).catch(() => { /* offline or the server is waking up: keep what is showing */ });
})();