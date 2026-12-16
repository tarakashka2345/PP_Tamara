const $ = s => document.querySelector(s);
let products = [], currentProduct = null, user = null;

async function api(url, opts = {}) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Ошибка');
  return d;
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2300); }
function money(v) { return `${Math.round(Number(v))} ₽`; }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function initSnow() {
  const container = $('#snow-container');
  const count = 20; // меньше по количеству
  for (let i = 0; i < count; i++) {
    const snow = document.createElement('div');
    snow.className = 'snowflake';
    snow.textContent = '❄';
    snow.style.left = Math.random() * 100 + 'vw';
    snow.style.animationDuration = (Math.random() * 6 + 6) + 's';
    snow.style.animationDelay = (Math.random() * 10) + 's';
    snow.style.fontSize = (Math.random() * 12 + 24) + 'px'; // крупнее
    snow.style.opacity = (Math.random() * 0.3 + 0.6).toFixed(2); // белее и заметнее
    snow.style.color = '#51121277';
    container.appendChild(snow);
  }
}

async function boot() {
  initSnow();
  try {
    const me = await api('/api/me');
    user = me.user;
    if (user) {
      $('#authLink').style.display = 'none';
      $('#profileLink').hidden = false;
      if (user.role === 'admin') {
        $('#profileLink').textContent = '⚙️ Админ-панель';
        $('#profileLink').href = '/admin';
      } else {
        $('#profileLink').textContent = `👤 ${user.username}`;
        $('#profileLink').href = '/profile';
      }
    } else {
      $('#profileLink').hidden = true;
    }
    products = await api('/api/products');
    renderProducts();
    renderReviews();
    if (user) refreshCartCount();
  } catch (e) { toast('Ошибка загрузки'); }
  
  const intro = $('#intro');
  if (sessionStorage.getItem('introShown')) {
    if (intro) intro.style.display = 'none';
    document.body.classList.remove('intro-pending');
  } else {
    sessionStorage.setItem('introShown', 'true');
    document.body.classList.remove('intro-pending');
  }
}

function renderProducts(filter = 'all') {
  const root = $('#productSections');
  const cats = [
    ['khinkali', 'Хинкали'], 
    ['hot', 'Основные блюда'], 
    ['bakery', 'Мучное'], 
    ['snacks', 'Закуски'],
    ['sweets', 'Сладости'],
    ['drinks', 'Напитки']
  ];
  
  const chosen = filter === 'all' ? cats : cats.filter(c => c[0] === filter);
  $('#sectionTitle').textContent = filter === 'all' ? 'Новогоднее меню' : (cats.find(c => c[0] === filter) || [])[1];
  
  root.innerHTML = chosen.map(([slug, title]) => {
    const list = products.filter(p => p.category_slug === slug);
    if (!list.length) return '';
    
    const headingHtml = filter === 'all' ? `<h2 class="section-heading">${title}</h2>` : '';
    
    return `<section id="${slug}" style="margin-bottom: 40px;">
      ${headingHtml}
      <div class="product-grid">${list.map((p) => {
        const isFirstKhinkali = p.id === 1;
        let imgSrc = p.image;
        if (imgSrc && !imgSrc.startsWith('/') && !imgSrc.startsWith('http')) {
          imgSrc = `/img/${imgSrc}`;
        }

        return `
        <article class="product-card">
          ${isFirstKhinkali ? '<div class="badge-new">ХИНКАЛИ МЕСЯЦА</div>' : ''}
          <div class="product-image-wrap">
            <img class="product-image" src="${imgSrc}" alt="${esc(p.title)}" onerror="this.src='https://via.placeholder.com/200?text=Photo'">
          </div>
          <div class="product-body">
            <h3>${esc(p.title)}</h3>
            <p>${esc(p.description)}</p>
            <div class="product-footer">
              <button class="price-btn" data-product="${p.id}"><span class="plus">＋</span> ${money(p.price)}</button>
            </div>
          </div>
        </article>`;
      }).join('')}</div>
    </section>`;
  }).join('');
  
  root.querySelectorAll('[data-product]').forEach(b => b.addEventListener('click', () => openProduct(Number(b.dataset.product))));
}

async function renderReviews() {
  try {
    const reviews = await api('/api/reviews');
    if (!reviews.length) {
      $('#publicReviews').innerHTML = '<p style="color:#777;">Отзывов пока нет. Станьте первым!</p>';
      return;
    }
    $('#publicReviews').innerHTML = reviews.map(r => `
      <div class="review-card">
        <div class="review-header">
          <b>${esc(r.username)}</b>
          <span class="review-stars">${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span>
        </div>
        <p>${esc(r.body)}</p>
      </div>
    `).join('');
  } catch (e) {
    $('#publicReviews').innerHTML = 'Ошибка загрузки отзывов';
  }
}

function openProduct(id) {
  currentProduct = products.find(p => p.id === id);
  if (!currentProduct) return;
  
  let imgSrc = currentProduct.image;
  if (imgSrc && !imgSrc.startsWith('/') && !imgSrc.startsWith('http')) {
    imgSrc = `/img/${imgSrc}`;
  }
  
  $('#modalImage').src = imgSrc;
  $('#modalTitle').textContent = currentProduct.title;
  $('#modalDescription').textContent = currentProduct.description;
  $('#modalWeight').textContent = (currentProduct.weight || '100') + ' г';
  
  $('#modalBadge').style.display = (currentProduct.id === 1) ? 'block' : 'none';
  
  $('#modalCalories').textContent = currentProduct.calories || '250';
  $('#modalProtein').textContent = currentProduct.protein || '12';
  $('#modalFat').textContent = currentProduct.fat || '10';
  $('#modalCarbs').textContent = currentProduct.carbs || '30';
  $('#modalIngredients').textContent = currentProduct.ingredients || 'Говядина, лук, специи, мука, вода.';
  
  $('#modalPrice').textContent = money(currentProduct.price);
  $('#productModal').classList.add('open');
}

$('#modalClose').onclick = () => $('#productModal').classList.remove('open');
$('#productModal').onclick = e => { if (e.target.id === 'productModal') $('#productModal').classList.remove('open'); };

$('#modalAdd').onclick = async () => {
  if (!user) { location.href = '/auth'; return; }
  try {
    await api('/api/cart', { method: 'POST', body: JSON.stringify({ productId: currentProduct.id }) });
    toast('Добавлено в корзину');
    refreshCartCount();
  } catch (e) { toast(e.message); }
};

async function refreshCartCount() {
  try { const c = await api('/api/cart'); $('#cartCount').textContent = c.reduce((s, x) => s + x.quantity, 0); } catch {}
}

async function showCart() {
  if (!user) { location.href = '/auth'; return; }
  const c = await api('/api/cart');
  $('#cartItems').innerHTML = c.length ? c.map(x => {
    let imgSrc = x.image;
    if (imgSrc && !imgSrc.startsWith('/') && !imgSrc.startsWith('http')) imgSrc = `/img/${imgSrc}`;
    
    return `
    <div class="cart-row">
      <img src="${imgSrc}" onerror="this.style.display='none'">
      <div><b>${esc(x.title)}</b><br><small>${money(x.price)}</small></div>
      <div class="qty-controls"><button data-minus="${x.id}">−</button><b>${x.quantity}</b><button data-plus="${x.id}">+</button></div>
    </div>`;
  }).join('') : '<p class="muted">Корзина пуста</p>';
  
  $('#cartTotal').textContent = money(c.reduce((s, x) => s + Number(x.price) * x.quantity, 0));
  $('#cartModal').classList.add('open');
  
  $('#cartItems').querySelectorAll('[data-minus],[data-plus]').forEach(b => b.onclick = async () => {
    const x = c.find(z => z.id === Number(b.dataset.minus || b.dataset.plus));
    const q = x.quantity + (b.dataset.plus ? 1 : -1);
    if (q < 1) await api(`/api/cart/${x.id}`, { method: 'DELETE' });
    else await api(`/api/cart/${x.id}`, { method: 'PATCH', body: JSON.stringify({ quantity: q }) });
    showCart(); refreshCartCount();
  });
}

$('#cartLink').onclick = e => { e.preventDefault(); showCart().catch(e => toast(e.message)); };
$('#cartClose').onclick = () => $('#cartModal').classList.remove('open');
$('#cartModal').onclick = e => { if (e.target.id === 'cartModal') $('#cartModal').classList.remove('open'); };

document.querySelectorAll('.category-link').forEach(a => a.onclick = e => {
  e.preventDefault();
  document.querySelectorAll('.category-link').forEach(x => x.classList.remove('active'));
  a.classList.add('active');
  renderProducts(a.dataset.filter);
});

boot();