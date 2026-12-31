import { useEffect, useMemo, useRef, useState } from "react";
import "./index.css";

const API = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");
const SAMPLES = [
  "Hi, this is Priya. 2 chocolate cakes at 600 each and 12 cupcakes at 40 each for Friday. Advance 500 paid",
  "Hello! I'm Rohan. Need 24 red velvet cupcakes at 55 each for Saturday. Paid 600 advance.",
  "Hey, Ananya here. 3 festive gift hampers at 850 each and 2 brownie boxes at 400 each for Sunday. Advance 1000 paid"
];
const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value || 0));
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const emptyItem = () => ({ id: makeId(), qty: "", name: "", total: "", dashed: true });
const STATUS_TO_API = { "Pending": "pending", "Confirmed": "confirmed", "In Progress": "in_progress", "Ready": "ready", "Delivered": "delivered" };
const STATUS_FROM_API = { pending: "Pending", confirmed: "Confirmed", in_progress: "In Progress", ready: "Ready", delivered: "Delivered" };
const STATUSES = Object.keys(STATUS_TO_API);

function parseMessage(text) {
  const clean = text.trim();
  const nameMatch = clean.match(/(?:this is|i'?m|name is|from)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i) || clean.match(/([A-Z][a-z]+)\s+here/i);
  const dayMatch = clean.match(/(?:for|on|by)\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}\s+[a-z]{3,9})/i);
  const advanceMatch = clean.match(/(?:advance|paid|adv)\s*(?:of\s*)?(?:rs\.?|₹)?\s*(\d+)/i) || clean.match(/(\d+)\s*(?:advance|paid)/i);
  const itemRegex = /(\d+)\s+([a-zA-Z0-9\s-]+?)\s+(?:at|@|for)\s*(?:rs\.?|₹)?\s*(\d+)(?:\s*each)?/gi;
  const items = []; let match;
  while ((match = itemRegex.exec(clean)) !== null) {
    items.push({ id: makeId(), qty: Number(match[1]), name: match[2].replace(/^and\s+/i, "").trim(), total: Number(match[1]) * Number(match[3]), dashed: false });
  }
  return { customer: nameMatch ? nameMatch[1].trim() : "", delivery: dayMatch ? dayMatch[1].replace(/^./, c => c.toUpperCase()) : "", advance: advanceMatch ? Number(advanceMatch[1]) : 0, items };
}

function fromApi(order) {
  return {
    id: order.id, orderNumber: order.order_number, customer: order.customer_name,
    delivery: order.delivery_date || "Not specified",
    items: (order.items || []).map((item, index) => ({ id: order.id + "-" + index, qty: item.quantity, name: item.product, total: Number(item.line_total) })),
    advance: Number(order.amount_paid), total: Number(order.total), balance: Number(order.outstanding),
    notes: order.customisation || "", status: STATUS_FROM_API[order.status] || "Pending", isDemo: Boolean(order.is_demo), isDemo: Boolean(order.is_demo)
  };
}

async function request(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : "Request failed (" + response.status + ")");
  }
  if (response.status === 204) return null;
  return response.json();
}

function Sidebar({ active, onSelect, count, connected }) {
  return <aside className="sidebar">
    <div className="brand"><div className="brand-icon">O</div><span className="brand-name">OrderFlow</span><span className="brand-badge">Studio</span></div>
    <nav className="nav">
      <button className={"nav-btn " + (active === "new" ? "active" : "")} onClick={() => onSelect("new")}>New order</button>
      <button className={"nav-btn " + (active === "book" ? "active" : "")} onClick={() => onSelect("book")}><span>Order book</span><span className="nav-count">{count}</span></button>
    </nav>
    <div className="sidebar-footer"><strong>{connected ? "Live API connected" : "API connection unavailable"}</strong>{connected ? "Orders and balances are loaded from the OrderFlow backend." : "The order book is unavailable until the backend connection is restored."}</div>
  </aside>;
}

function NewOrder({ onSave, notify, saving }) {
  const [message, setMessage] = useState(""), [customer, setCustomer] = useState(""), [delivery, setDelivery] = useState(""), [advance, setAdvance] = useState(0), [notes, setNotes] = useState(""), [items, setItems] = useState([emptyItem()]);
  const subtotal = items.reduce((sum, item) => sum + Number(item.total || 0), 0), balance = Math.max(0, subtotal - Number(advance || 0));
  function extract(value) {
    const parsed = parseMessage(value); setCustomer(parsed.customer); setDelivery(parsed.delivery); setAdvance(parsed.advance); setItems(parsed.items.length ? parsed.items : [emptyItem()]);
    notify("Draft parsed from your message — verify every field before saving.");
  }
  function clear() { setMessage(""); setCustomer(""); setDelivery(""); setAdvance(0); setNotes(""); setItems([emptyItem()]); }
  function updateItem(id, key, value) { setItems(old => old.map(item => item.id === id ? { ...item, [key]: value, dashed: false } : item)); }
  async function save() {
    if (!customer.trim()) return notify("Please enter a customer name.");
    const valid = items.filter(x => x.name.trim()).map(x => ({ qty: Number(x.qty), name: x.name.trim(), total: Number(x.total) }));
    if (!valid.length || valid.some(x => !Number.isInteger(x.qty) || x.qty < 1 || !Number.isFinite(x.total) || x.total < 0)) return notify("Enter a valid quantity, item name and line total for every item.");
    if (Number(advance) < 0 || Number(advance) > subtotal) return notify("Advance must be between ₹0 and the order total.");
    const result = await onSave({ customer: customer.trim(), delivery: delivery.trim(), items: valid, advance: Number(advance || 0), notes: notes.trim(), rawMessage: message });
    if (result) clear();
  }
  return <section>
    <div className="page-header"><div><span className="eyebrow">Intake Desk</span><h1 className="page-title">New order</h1><p className="page-subtitle">Turn a customer message into a verified, trackable order slip.</p></div></div>
    <div className="workspace-grid">
      <div className="card"><div className="card-header"><h2 className="card-title">Customer’s message</h2></div>
        <div className="chip-row">{["Bakery order", "Bulk cupcakes", "Custom hampers"].map((label, i) => <button key={label} className="sample-chip" onClick={() => { setMessage(SAMPLES[i]); extract(SAMPLES[i]); }}>{label}</button>)}</div>
        <textarea value={message} onChange={e => setMessage(e.target.value)} placeholder="Paste customer message here..."/>
        <div className="action-row"><button className="btn btn-primary" onClick={() => extract(message)}>Make draft order</button><button className="btn btn-secondary" onClick={clear}>Clear</button></div>
        <p className="hint-text">Rule-based draft parser. It only reads the message you provide; verify all extracted fields before saving.</p>
      </div>
      <div className="card card-slip"><div className="card-header"><h2 className="card-title">Order slip</h2><span className="draft-tag">DRAFT</span></div>
        <div className="form-row-2"><div><label htmlFor="customer">Customer</label><input id="customer" value={customer} onChange={e => setCustomer(e.target.value)} placeholder="e.g. Priya Sharma"/></div><div><label htmlFor="delivery">Delivery date</label><input id="delivery" value={delivery} onChange={e => setDelivery(e.target.value)} placeholder="e.g. Friday, 2 Jan"/></div></div>
        <div className="form-group"><label>Quantity, item, line total (₹)</label><div className="items-header"><span>Qty</span><span>Item</span><span>Total (₹)</span><span/></div>
          {items.map(row => <div className="item-row" key={row.id}><input type="number" min="1" placeholder="Qty" value={row.qty} className={row.dashed ? "dashed" : ""} onChange={e => updateItem(row.id, "qty", e.target.value)}/><input placeholder="Item name" value={row.name} className={row.dashed ? "dashed" : ""} onChange={e => updateItem(row.id, "name", e.target.value)}/><input type="number" min="0" placeholder="₹ Total" value={row.total} className={row.dashed ? "dashed" : ""} onChange={e => updateItem(row.id, "total", e.target.value)}/><button className="icon-btn" aria-label="Remove item" onClick={() => setItems(old => { const next = old.filter(x => x.id !== row.id); return next.length ? next : [emptyItem()]; })}>×</button></div>)}
          <button className="btn btn-secondary btn-sm" onClick={() => setItems(old => [...old, emptyItem()])}>+ Add item</button>
        </div>
        <div className="form-row-2"><div><label htmlFor="advance">Advance paid (₹)</label><input id="advance" type="number" min="0" value={advance} onChange={e => setAdvance(e.target.value)}/></div><div><label htmlFor="notes">Notes</label><input id="notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Eggless, message on cake..."/></div></div>
        <div className="totals-box"><div className="total-line"><span>Order subtotal</span><span>{money(subtotal)}</span></div><div className="total-line"><span>Advance received</span><span>{money(advance)}</span></div><div className="total-line balance"><span>Balance to collect</span><span>{money(balance)}</span></div></div>
        <button className="btn btn-primary full-width" disabled={saving} onClick={save}>{saving ? "Saving..." : "Save order"}</button>
      </div>
    </div>
  </section>;
}

function OrderBook({ orders, onStatus, onDelete, onNew, onLoadDemo, demoLoading, busyId }) {
  const [filter, setFilter] = useState("All"), [search, setSearch] = useState("");
  const totals = useMemo(() => orders.reduce((a, o) => { a.revenue += o.total; a.collected += o.advance; a.pending += o.balance; return a; }, { revenue: 0, collected: 0, pending: 0 }), [orders]);
  const filtered = orders.filter(o => (filter === "All" || o.status === filter) && (!search.trim() || o.customer.toLowerCase().includes(search.toLowerCase()) || o.items.some(i => i.name.toLowerCase().includes(search.toLowerCase()))));
  const statusClass = s => s === "In Progress" ? "status-progress" : s === "Ready" ? "status-ready" : s === "Delivered" ? "status-delivered" : "status-pending";
  return <section><div className="page-header"><div><span className="eyebrow">Ledger</span><h1 className="page-title">Order book</h1><p className="page-subtitle">Track active deliveries, advances received, and balances remaining.</p></div><button className="btn btn-primary" onClick={onNew}>+ New order</button></div>
    {orders.some(order => order.isDemo) && <div className="demo-banner"><strong>SIMULATED DEMO WORKSPACE</strong><span>These 24 fictional bakery orders are sample data, not real customer transactions.</span></div>}
    {orders.some(order => order.isDemo) && <div className="demo-banner"><strong>SIMULATED DEMO WORKSPACE</strong><span>These 24 fictional bakery orders are sample data, not real customer transactions.</span></div>}
    <div className="stats-grid"><div className="stat-card"><div className="stat-label">Total orders</div><div className="stat-value">{orders.length}</div></div><div className="stat-card"><div className="stat-label">Order value</div><div className="stat-value">{money(totals.revenue)}</div></div><div className="stat-card"><div className="stat-label">Advance collected</div><div className="stat-value emerald">{money(totals.collected)}</div></div><div className="stat-card"><div className="stat-label">Balance pending</div><div className="stat-value maroon">{money(totals.pending)}</div></div></div>
    <div className="card"><div className="toolbar"><div className="filter-pills">{["All", ...STATUSES].map(s => <button key={s} className={"filter-pill " + (filter === s ? "active" : "")} onClick={() => setFilter(s)}>{s}</button>)}</div><input className="search-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search customer or item..."/></div>
      <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Items</th><th>Delivery</th><th>Total</th><th>Balance</th><th>Status</th><th/></tr></thead><tbody>{filtered.length === 0 ? <tr><td colSpan="7" className="empty-row">{orders.length === 0 ? <><strong>No orders in this workspace yet.</strong><p>Load a fictional bakery dataset to explore the full order workflow.</p><button className="btn btn-primary btn-sm" disabled={demoLoading} onClick={onLoadDemo}>{demoLoading ? "Loading demo data..." : "Load 24 demo orders"}</button></> : "No orders match this view."}</td></tr> : filtered.map(o => <tr key={o.id}><td className="customer-cell"><strong>{o.customer}</strong><span>{o.orderNumber}{o.isDemo ? " · DEMO" : ""}{o.notes ? " · " + o.notes : ""}</span></td><td className="items-cell">{o.items.map(i => i.qty + "× " + i.name).join(", ")}</td><td>{o.delivery || "Not specified"}</td><td className="bold-cell">{money(o.total)}</td><td className={"bold-cell " + (o.balance > 0 ? "maroon" : "emerald")}>{o.balance > 0 ? money(o.balance) : "Paid"}</td><td><select className={"status-select " + statusClass(o.status)} value={o.status} disabled={busyId === o.id} onChange={e => onStatus(o.id, e.target.value)}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select></td><td><button className="icon-btn" aria-label={"Delete order " + o.orderNumber} disabled={busyId === o.id} onClick={() => onDelete(o.id)}>×</button></td></tr>)}</tbody></table></div>
    </div>
  </section>;
}

export default function App() {
  const [active, setActive] = useState("new"), [orders, setOrders] = useState([]), [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [demoLoading, setDemoLoading] = useState(false), [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(""), [error, setError] = useState("");
  const timer = useRef(null);
  function notify(message) { setToast(message); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 2600); }
  async function loadOrders() {
    setLoading(true); setError("");
    try { const data = await request("/orders"); setOrders(data.map(fromApi)); setConnected(true); }
    catch (err) { setConnected(false); setError(err.message || "Could not connect to backend."); }
    finally { setLoading(false); }
  }
  useEffect(() => { loadOrders(); return () => clearTimeout(timer.current); }, []);
  async function loadDemo() {
    setDemoLoading(true); setError("");
    try {
      const data = await request("/demo/load", { method: "POST" });
      setOrders(data.map(fromApi)); setConnected(true); notify("Loaded 24 fictional bakery orders.");
    } catch (err) { setError(err.message || "Could not load demo data."); }
    finally { setDemoLoading(false); }
  }
  async function loadDemo() {
    setDemoLoading(true); setError("");
    try {
      const data = await request("/demo/load", { method: "POST" });
      setOrders(data.map(fromApi)); setConnected(true); notify("Loaded 24 fictional bakery orders.");
    } catch (err) { setError(err.message || "Could not load demo data."); }
    finally { setDemoLoading(false); }
  }
  async function saveOrder(draft) {
    setSaving(true); setError("");
    try {
      const created = await request("/orders", { method: "POST", body: JSON.stringify({
        customer_name: draft.customer,
        delivery_date: draft.delivery || null,
        items: draft.items.map(item => ({ product: item.name, quantity: item.qty, line_total: item.total })),
        advance_payment: draft.advance,
        customisation: draft.notes || null,
        raw_message: draft.rawMessage || null
      }) });
      setOrders(old => [fromApi(created), ...old]); setConnected(true); setActive("book"); notify("Saved " + created.order_number + " to the backend.");
      return true;
    } catch (err) { setError(err.message || "Could not save order."); notify("Order was not saved. Check the error message."); return false; }
    finally { setSaving(false); }
  }
  async function updateStatus(id, status) {
    setBusyId(id); setError("");
    try { const updated = await request("/orders/" + id + "/status", { method: "PATCH", body: JSON.stringify({ status: STATUS_TO_API[status] }) }); setOrders(old => old.map(order => order.id === id ? fromApi(updated) : order)); }
    catch (err) { setError(err.message || "Could not update status."); }
    finally { setBusyId(null); }
  }
  async function deleteOrder(id) {
    if (!window.confirm("Delete this order from the backend? This cannot be undone.")) return;
    setBusyId(id); setError("");
    try { await request("/orders/" + id, { method: "DELETE" }); setOrders(old => old.filter(order => order.id !== id)); notify("Order deleted."); }
    catch (err) { setError(err.message || "Could not delete order."); }
    finally { setBusyId(null); }
  }
  return <div className="app-shell"><Sidebar active={active} onSelect={setActive} count={orders.length} connected={connected}/><main className="main">
    {error && <p role="alert" className="api-error">{error}</p>}
    {loading ? <div className="card">Loading orders from backend...</div> : active === "new" ? <NewOrder onSave={saveOrder} notify={notify} saving={saving}/> : <OrderBook orders={orders} onStatus={updateStatus} onDelete={deleteOrder} onNew={() => setActive("new")} onLoadDemo={loadDemo} demoLoading={demoLoading} busyId={busyId}/>}
  </main><div className={"toast " + (toast ? "show" : "")}>{toast}</div></div>;
}
