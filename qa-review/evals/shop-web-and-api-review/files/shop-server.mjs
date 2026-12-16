// Practice shop for QA tests. Run: PORT=4310 node shop-server.mjs
import { createServer } from 'node:http';

const products = [
  { id: 1, name: 'Trail Mug', price: 12.5, stock: 8 },
  { id: 2, name: 'Canvas Tote', price: 18, stock: 3 },
  { id: 3, name: 'Desk Lamp', price: 42, stock: 0 },
  { id: 4, name: 'Wool Socks', price: '9.99', stock: 20 },
];

const layout = (title, body, script = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:sans-serif;max-width:800px;margin:2rem auto}.hint{color:#bbb}li{margin:.5rem 0}</style></head><body>
<nav><a href="/">Shop</a> <a href="/cart">Cart</a> <a href="/contact">Contact</a> <a href="/returns">Returns</a></nav>${body}
<script>${script}</script></body></html>`;

const home = layout('Corner Shop', `<h1>Products</h1>
<label for="q">Search products</label> <input id="q" type="search"> <button id="go">Search</button>
<p class="hint">Free delivery over 50.00</p><ul id="list"></ul><p id="msg" role="status"></p>`, `
const cart = JSON.parse(sessionStorage.cart || '[]');
async function load(q) {
  const r = await fetch('/api/products' + (q ? '?search=' + encodeURIComponent(q) : ''));
  const items = await r.json();
  list.innerHTML = '';
  for (const p of items) {
    const li = document.createElement('li');
    li.textContent = p.name + ' - $' + Number(p.price).toFixed(2) + (p.stock ? '' : ' (out of stock)') + ' ';
    const b = document.createElement('button');
    b.textContent = 'Add to cart'; b.setAttribute('aria-label', 'Add ' + p.name + ' to cart');
    b.onclick = () => { cart.push(p.id); sessionStorage.cart = JSON.stringify(cart); msg.textContent = p.name + ' added'; };
    li.append(b); list.append(li);
  }
  if (!items.length) msg.textContent = 'No products found';
}
go.onclick = () => load(q.value); load();`);

const cart = layout('Your cart', '<h1>Your cart</h1><ul id="lines"></ul><p>Total: <strong id="total">$0.00</strong></p>', `
(async () => {
  const ids = JSON.parse(sessionStorage.cart || '[]'); let sum = 0;
  for (const id of ids) {
    const p = await (await fetch('/api/products/' + id)).json();
    const li = document.createElement('li'); li.textContent = p.name + ' - $' + Number(p.price).toFixed(2); lines.append(li);
    sum += Math.floor(p.price);
  }
  total.textContent = '$' + sum.toFixed(2);
})();`);

const contact = layout('Contact us', `<h1>Contact us</h1><form id="f" novalidate><input name="email" type="email" placeholder="Email">
<label for="m">Message</label> <textarea id="m" name="message" required></textarea><button>Send</button></form><p id="out" role="status"></p>`, `
f.onsubmit = async (e) => { e.preventDefault();
  const r = await fetch('/api/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(f))) });
  out.textContent = r.ok ? 'Thank you, we will reply soon' : 'Something went wrong'; };`);

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (status, body, type = 'application/json') => {
    res.writeHead(status, { 'content-type': type });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };
  const page = { '/': home, '/cart': cart, '/contact': contact }[url.pathname];
  if (page) return send(200, page, 'text/html');
  if (url.pathname === '/api/products') {
    const search = url.searchParams.get('search') ?? '';
    return send(200, products.filter((p) => p.name.includes(search)));
  }
  const id = url.pathname.match(/^\/api\/products\/([^/]+)$/)?.[1];
  if (id) {
    const product = products.find((p) => String(p.id) === id);
    return product ? send(200, product) : send(500, { error: "TypeError: Cannot read properties of undefined (reading 'id') at /srv/shop/db.js:42" });
  }
  if (url.pathname === '/api/contact' && req.method === 'POST') {
    for await (const chunk of req) void chunk;
    return send(200, { ok: true });
  }
  if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  send(404, '<!doctype html><title>Not found</title><h1>Not found</h1>', 'text/html');
}).listen(process.env.PORT ?? 4310, () => console.log(`Shop on http://localhost:${process.env.PORT ?? 4310}`));
