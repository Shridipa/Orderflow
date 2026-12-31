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

const CUSTOM_DNA_MARKER = "\n\n[ORDERFLOW_CUSTOM_DNA]\n";
const emptyCustomOrder = () => ({ size: "", flavour: "", filling: "", layers: "", design: "", inscription: "", dietary: "", referenceUrl: "", approval: "Not requested" });

function unpackCustomisation(value) {
  const raw = String(value || "");
  const markerIndex = raw.lastIndexOf(CUSTOM_DNA_MARKER);
  if (markerIndex < 0) return { notes: raw, customOrder: null };
  try {
    const customOrder = JSON.parse(raw.slice(markerIndex + CUSTOM_DNA_MARKER.length));
    return { notes: raw.slice(0, markerIndex), customOrder: { ...emptyCustomOrder(), ...customOrder } };
  } catch {
    return { notes: raw, customOrder: null };
  }
}

function packCustomisation(notes, customOrder) {
  const hasDetails = Object.entries(customOrder || {}).some(([key, value]) => String(value || "").trim() && (key !== "approval" || value !== "Not requested"));
  const cleanNotes = String(notes || "").trim();
  if (!hasDetails) return cleanNotes || null;
  return cleanNotes + CUSTOM_DNA_MARKER + JSON.stringify(customOrder);
}

function customOrderSummary(customOrder) {
  if (!customOrder) return "";
  return [["Size",customOrder.size],["Flavour",customOrder.flavour],["Filling",customOrder.filling],["Layers",customOrder.layers],["Design",customOrder.design],["Cake message",customOrder.inscription],["Dietary notes",customOrder.dietary],["Reference",customOrder.referenceUrl],["Approval",customOrder.approval]]
    .filter(([,value]) => String(value || "").trim())
    .map(([label,value]) => label + ": " + value)
    .join(" · ");
}

function fromApi(order) {
  const customisation = unpackCustomisation(order.customisation);
  return {
    id: order.id, orderNumber: order.order_number, customer: order.customer_name,
    delivery: order.delivery_date || "Not specified",
    items: (order.items || []).map((item, index) => ({ id: order.id + "-" + index, qty: item.quantity, name: item.product, total: Number(item.line_total) })),
    advance: Number(order.amount_paid), total: Number(order.total), balance: Number(order.outstanding),
    payments: (order.payments || []).map(payment => ({ id: payment.id, amount: Number(payment.amount), method: payment.method || "Cash", note: payment.note || "", receivedAt: payment.received_at })),
    notes: customisation.notes, customOrder: customisation.customOrder,
    status: STATUS_FROM_API[order.status] || "Pending", isDemo: Boolean(order.is_demo), createdAt: order.created_at
  };
}

async function request(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(localStorage.getItem("orderflow_token") ? { Authorization: "Bearer " + localStorage.getItem("orderflow_token") } : {}), ...options.headers }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === "string" ? body.detail : "Request failed (" + response.status + ")");
  }
  if (response.status === 204) return null;
  return response.json();
}

function Sidebar({ active, onSelect, count, connected, onLogout }) {
  return <aside className="sidebar">
    <div className="brand"><div className="brand-icon">O</div><span className="brand-name">OrderFlow</span><span className="brand-badge">Studio</span><button className="text-action" onClick={onLogout} style={{marginLeft:"auto"}}>Sign out</button></div>
    <nav className="nav">
      <button className={"nav-btn " + (active === "dashboard" ? "active" : "")} onClick={() => onSelect("dashboard")}>Business overview</button>
      <button className={"nav-btn " + (active === "new" ? "active" : "")} onClick={() => onSelect("new")}>New order</button>
      <button className={"nav-btn " + (active === "book" ? "active" : "")} onClick={() => onSelect("book")}><span>Order book</span><span className="nav-count">{count}</span></button>
      <button className={"nav-btn " + (active === "plan" ? "active" : "")} onClick={() => onSelect("plan")}>Bake-day plan</button>
    </nav>
    <div className="sidebar-footer"><strong>{connected ? "Live API connected" : "API connection unavailable"}</strong>{connected ? "Orders and balances are loaded from the OrderFlow backend." : "The order book is unavailable until the backend connection is restored."}</div>
  </aside>;
}

function NewOrder({ onSave, notify, saving, orders }) {
  const [message, setMessage] = useState(""), [customer, setCustomer] = useState(""), [delivery, setDelivery] = useState(""), [advance, setAdvance] = useState(0), [notes, setNotes] = useState(""), [items, setItems] = useState([emptyItem()]);
  const [customOrder, setCustomOrder] = useState(emptyCustomOrder);
  const [dailyCapacity, setDailyCapacity] = useState(30), [leadDays, setLeadDays] = useState(1), [checkedSignature, setCheckedSignature] = useState("");
  const subtotal = items.reduce((sum, item) => sum + Number(item.total || 0), 0), balance = Math.max(0, subtotal - Number(advance || 0));
  const requestedUnits = items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const signature = JSON.stringify([delivery, items.map(item => [item.qty,item.name,item.total]), dailyCapacity, leadDays, orders.map(order=>[order.id,order.delivery,order.status,order.items.map(item=>item.qty)])]);
  const dateIsExact = /^\d{4}-\d{2}-\d{2}$/.test(delivery) && (()=>{const parsed=new Date(delivery+"T12:00:00");return !Number.isNaN(parsed.getTime()) && [parsed.getFullYear(),String(parsed.getMonth()+1).padStart(2,"0"),String(parsed.getDate()).padStart(2,"0")].join("-")===delivery;})();
  const bookedUnits = dateIsExact ? orders.filter(order => order.delivery === delivery && order.status !== "Delivered").reduce((sum,order) => sum + order.items.reduce((n,item)=>n+Number(item.qty||0),0),0) : 0;
  const totalUnits = bookedUnits + requestedUnits;
  const today = new Date(); today.setHours(0,0,0,0);
  const requestedDay = dateIsExact ? new Date(delivery+"T12:00:00") : null;
  const earliestDay = new Date(today); earliestDay.setDate(earliestDay.getDate()+Number(leadDays||0));
  const capacityValid = Number.isInteger(Number(dailyCapacity)) && Number(dailyCapacity)>0 && Number.isInteger(Number(leadDays)) && Number(leadDays)>=0;
  const guardStatus = !dateIsExact || !capacityValid || requestedUnits<1 ? "incomplete" : totalUnits>Number(dailyCapacity) ? "unavailable" : requestedDay<earliestDay || totalUnits>Number(dailyCapacity)*0.8 ? "risk" : "feasible";
  const alternatives = [];
  if (dateIsExact && capacityValid && requestedUnits>0) {
    for(let offset=1;offset<=21 && alternatives.length<3;offset++){
      const candidate=new Date(requestedDay); candidate.setDate(candidate.getDate()+offset);
      const key=[candidate.getFullYear(),String(candidate.getMonth()+1).padStart(2,"0"),String(candidate.getDate()).padStart(2,"0")].join("-");
      const booked=orders.filter(order=>order.delivery===key && order.status!=="Delivered").reduce((sum,order)=>sum+order.items.reduce((n,item)=>n+Number(item.qty||0),0),0);
      if(booked+requestedUnits<=Number(dailyCapacity) && candidate>=earliestDay) alternatives.push({date:key,units:booked+requestedUnits});
    }
  }
  function checkPromise(){ if(guardStatus==="incomplete") return notify("Enter an exact delivery date, valid capacity, lead time and at least one item quantity."); setCheckedSignature(signature); notify(guardStatus==="feasible"?"Promise Guard: date appears feasible under your settings.":guardStatus==="risk"?"Promise Guard: review the workload and lead-time warning.":"Promise Guard: this date exceeds configured daily capacity."); }
  function extract(value) {
    const parsed = parseMessage(value); setCustomer(parsed.customer); setDelivery(parsed.delivery); setAdvance(parsed.advance); setItems(parsed.items.length ? parsed.items : [emptyItem()]);
    notify("Draft parsed from your message — verify every field before saving.");
  }
  function clear() { setMessage(""); setCustomer(""); setDelivery(""); setAdvance(0); setNotes(""); setItems([emptyItem()]); setCustomOrder(emptyCustomOrder()); }
  function updateItem(id, key, value) { setItems(old => old.map(item => item.id === id ? { ...item, [key]: value, dashed: false } : item)); }
  async function save() {
    if (!customer.trim()) return notify("Please enter a customer name.");
    const valid = items.filter(x => x.name.trim()).map(x => ({ qty: Number(x.qty), name: x.name.trim(), total: Number(x.total) }));
    if (!valid.length || valid.some(x => !Number.isInteger(x.qty) || x.qty < 1 || !Number.isFinite(x.total) || x.total < 0)) return notify("Enter a valid quantity, item name and line total for every item.");
    if (Number(advance) < 0 || Number(advance) > subtotal) return notify("Advance must be between ₹0 and the order total.");
    if(checkedSignature!==signature) return notify("Run Promise Guard for the current draft before saving.");
    if(guardStatus==="unavailable") return notify("This date exceeds configured capacity. Choose an alternative date or adjust the capacity settings.");
    if(guardStatus==="risk" && !window.confirm("Promise Guard flagged this date as risky. Have you checked the workload and lead time? Save this order anyway?")) return;
    const result = await onSave({ customer: customer.trim(), delivery: delivery.trim(), items: valid, advance: Number(advance || 0), notes: notes.trim(), customOrder, rawMessage: message });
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
        <div className="form-row-2"><div><label htmlFor="customer">Customer</label><input id="customer" value={customer} onChange={e => setCustomer(e.target.value)} placeholder="e.g. Priya Sharma"/></div><div><label htmlFor="delivery">Delivery date</label><input id="delivery" type="date" value={delivery} onChange={e => {setDelivery(e.target.value);setCheckedSignature("");}}/></div></div>
        <div className="form-group"><label>Quantity, item, line total (₹)</label><div className="items-header"><span>Qty</span><span>Item</span><span>Total (₹)</span><span/></div>
          {items.map(row => <div className="item-row" key={row.id}><input type="number" min="1" placeholder="Qty" value={row.qty} className={row.dashed ? "dashed" : ""} onChange={e => updateItem(row.id, "qty", e.target.value)}/><input placeholder="Item name" value={row.name} className={row.dashed ? "dashed" : ""} onChange={e => updateItem(row.id, "name", e.target.value)}/><input type="number" min="0" placeholder="₹ Total" value={row.total} className={row.dashed ? "dashed" : ""} onChange={e => updateItem(row.id, "total", e.target.value)}/><button className="icon-btn" aria-label="Remove item" onClick={() => setItems(old => { const next = old.filter(x => x.id !== row.id); return next.length ? next : [emptyItem()]; })}>×</button></div>)}
          <button className="btn btn-secondary btn-sm" onClick={() => setItems(old => [...old, emptyItem()])}>+ Add item</button>
        </div>
        <div className="form-row-2"><div><label htmlFor="advance">Advance paid (₹)</label><input id="advance" type="number" min="0" value={advance} onChange={e => setAdvance(e.target.value)}/></div><div><label htmlFor="notes">Notes</label><input id="notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Eggless, message on cake..."/></div></div>
        <div className="totals-box"><div className="total-line"><span>Order subtotal</span><span>{money(subtotal)}</span></div><div className="total-line"><span>Advance received</span><span>{money(advance)}</span></div><div className="total-line balance"><span>Balance to collect</span><span>{money(balance)}</span></div></div>
        <button className="btn btn-primary full-width" disabled={saving} onClick={save}>{saving ? "Saving..." : "Save order"}</button>
      </div>
    </div>
    <div className="card custom-dna-card">
      <div className="card-header"><div><span className="eyebrow">Custom cake specification</span><h2 className="card-title">Custom Order DNA</h2><p className="panel-subtitle">Capture the details the kitchen needs, in one structured brief.</p></div><span className="draft-tag">OPTIONAL</span></div>
      <div className="custom-dna-grid">
        <div><label htmlFor="dna-size">Size / servings</label><input id="dna-size" value={customOrder.size} onChange={event=>setCustomOrder(old=>({...old,size:event.target.value}))} placeholder="e.g. 2 kg / 20 servings"/></div>
        <div><label htmlFor="dna-flavour">Cake flavour</label><input id="dna-flavour" value={customOrder.flavour} onChange={event=>setCustomOrder(old=>({...old,flavour:event.target.value}))} placeholder="e.g. Belgian chocolate"/></div>
        <div><label htmlFor="dna-filling">Filling / frosting</label><input id="dna-filling" value={customOrder.filling} onChange={event=>setCustomOrder(old=>({...old,filling:event.target.value}))} placeholder="e.g. ganache, vanilla cream"/></div>
        <div><label htmlFor="dna-layers">Layers / structure</label><input id="dna-layers" value={customOrder.layers} onChange={event=>setCustomOrder(old=>({...old,layers:event.target.value}))} placeholder="e.g. 3 layers, 2 tiers"/></div>
        <div className="custom-dna-wide"><label htmlFor="dna-design">Design and decoration</label><textarea id="dna-design" className="dna-textarea" value={customOrder.design} onChange={event=>setCustomOrder(old=>({...old,design:event.target.value}))} placeholder="Colours, theme, finish, toppers and placement details..."/></div>
        <div className="custom-dna-wide"><label htmlFor="dna-inscription">Message on cake</label><input id="dna-inscription" value={customOrder.inscription} onChange={event=>setCustomOrder(old=>({...old,inscription:event.target.value}))} placeholder="Exact spelling, punctuation and capitalisation"/></div>
        <div className="custom-dna-wide"><label htmlFor="dna-dietary">Dietary / allergen notes</label><textarea id="dna-dietary" className="dna-textarea" value={customOrder.dietary} onChange={event=>setCustomOrder(old=>({...old,dietary:event.target.value}))} placeholder="Customer-stated requirements; verify ingredients and cross-contact separately..."/></div>
        <div className="custom-dna-wide"><label htmlFor="dna-reference">Reference image link <span className="optional-label">Optional</span></label><input id="dna-reference" type="url" value={customOrder.referenceUrl} onChange={event=>setCustomOrder(old=>({...old,referenceUrl:event.target.value}))} placeholder="https://..."/><small className="field-help">Paste a shareable image URL. File uploads are not included in this version.</small></div>
        <div><label htmlFor="dna-approval">Customer approval status</label><select id="dna-approval" value={customOrder.approval} onChange={event=>setCustomOrder(old=>({...old,approval:event.target.value}))}><option>Not requested</option><option>Awaiting approval</option><option>Approved</option><option>Changes requested</option></select></div>
      </div>
      <p className="hint-text">Record only what the customer has confirmed. “Approved” is a manual status you set after receiving approval; OrderFlow does not send an approval request.</p>
    </div>
    <div className="card promise-guard-card">
      <div className="card-header"><div><span className="eyebrow">Capacity-aware intake</span><h2 className="card-title">Promise Guard</h2><p className="panel-subtitle">Check the requested delivery date against existing bookings and your configured daily unit capacity.</p></div><span className="draft-tag">ESTIMATE</span></div>
      <div className="promise-settings">
        <div><label htmlFor="promise-capacity">Daily capacity (item units)</label><input id="promise-capacity" type="number" min="1" step="1" value={dailyCapacity} onChange={e=>{setDailyCapacity(e.target.value);setCheckedSignature("");}}/><small>Set a realistic total quantity your team can prepare per day.</small></div>
        <div><label htmlFor="promise-lead">Minimum preparation lead time (days)</label><input id="promise-lead" type="number" min="0" step="1" value={leadDays} onChange={e=>{setLeadDays(e.target.value);setCheckedSignature("");}}/><small>Orders requested sooner will be flagged as risky.</small></div>
      </div>
      <div className="promise-summary">
        <div><span>Existing booked units</span><strong>{bookedUnits}</strong></div><div><span>This order</span><strong>{requestedUnits}</strong></div><div><span>Estimated total</span><strong>{totalUnits} / {Number(dailyCapacity)||0}</strong></div>
      </div>
      {guardStatus==="feasible" ? <p className="promise-result feasible"><strong>Feasible under current settings</strong> — workload fits capacity and the minimum lead time.</p> : guardStatus==="risk" ? <p className="promise-result risk"><strong>Review before promising</strong> — the date is inside your lead-time window or uses more than 80% of configured capacity.</p> : guardStatus==="unavailable" ? <p className="promise-result unavailable"><strong>Capacity exceeded</strong> — this order plus existing bookings is above the configured daily limit.</p> : <p className="promise-result">Enter an exact delivery date and valid item quantities to assess this promise.</p>}
      {alternatives.length>0 && <div className="promise-alternatives"><strong>Potential alternative dates</strong><div>{alternatives.map(option=><button type="button" className="filter-pill" key={option.date} onClick={()=>{setDelivery(option.date);setCheckedSignature("");}}>{new Date(option.date+"T12:00:00").toLocaleDateString("en-IN",{day:"numeric",month:"short"})} · {option.units}/{dailyCapacity} units</button>)}</div></div>}
      <div className="promise-actions"><button type="button" className="btn btn-secondary" onClick={checkPromise}>Check delivery promise</button><span>{checkedSignature===signature?"Assessment checked for current draft":"Check again after changing order details"}</span></div>
      <p className="hint-text">This is a planning estimate based on total item quantities, exact-date bookings and settings you enter. It does not model product complexity, staff shifts, equipment, ingredient stock, holidays or food safety. Verify those before confirming an order.</p>
    </div>
  </section>;
}

function OrderBook({ orders, onStatus, onDelete, onNew, onLoadDemo, demoLoading, busyId, onCollectPayment, onViewDetails }) {
  const [filter, setFilter] = useState("All"), [search, setSearch] = useState("");
  const totals = useMemo(() => orders.reduce((a, o) => { a.revenue += o.total; a.collected += o.advance; a.pending += o.balance; return a; }, { revenue: 0, collected: 0, pending: 0 }), [orders]);
  const filtered = orders.filter(o => (filter === "All" || o.status === filter) && (!search.trim() || o.customer.toLowerCase().includes(search.toLowerCase()) || o.items.some(i => i.name.toLowerCase().includes(search.toLowerCase()))));
  const statusClass = s => s === "In Progress" ? "status-progress" : s === "Ready" ? "status-ready" : s === "Delivered" ? "status-delivered" : "status-pending";
  return <section><div className="page-header"><div><span className="eyebrow">Ledger</span><h1 className="page-title">Order book</h1><p className="page-subtitle">Track active deliveries, advances received, and balances remaining.</p></div><button className="btn btn-primary" onClick={onNew}>+ New order</button></div>
    {orders.some(order => order.isDemo) && <div className="demo-banner"><strong>SIMULATED DEMO WORKSPACE</strong><span>These fictional bakery orders are sample data, not real customer transactions.</span></div>}
    <div className="stats-grid"><div className="stat-card"><div className="stat-label">Total orders</div><div className="stat-value">{orders.length}</div></div><div className="stat-card"><div className="stat-label">Order value</div><div className="stat-value">{money(totals.revenue)}</div></div><div className="stat-card"><div className="stat-label">Advance collected</div><div className="stat-value emerald">{money(totals.collected)}</div></div><div className="stat-card"><div className="stat-label">Balance pending</div><div className="stat-value maroon">{money(totals.pending)}</div></div></div>
    <div className="card"><div className="toolbar"><div className="filter-pills">{["All", ...STATUSES].map(s => <button key={s} className={"filter-pill " + (filter === s ? "active" : "")} onClick={() => setFilter(s)}>{s}</button>)}</div><input className="search-input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search customer or item..."/></div>
      <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Items</th><th>Delivery</th><th>Total</th><th>Balance</th><th>Status</th><th>Payment</th><th/></tr></thead><tbody>{filtered.length === 0 ? <tr><td colSpan="8" className="empty-row">{orders.length === 0 ? <><strong>No orders in this workspace yet.</strong><p>Load a fictional bakery dataset to explore the full order workflow.</p><button className="btn btn-primary btn-sm" disabled={demoLoading} onClick={onLoadDemo}>{demoLoading ? "Loading demo data..." : "Load 24 demo orders"}</button></> : "No orders match this view."}</td></tr> : filtered.map(o => <tr key={o.id}><td className="customer-cell"><strong>{o.customer}</strong><span>{o.orderNumber}{o.isDemo ? " · DEMO" : ""}</span><button type="button" className="text-action" onClick={() => onViewDetails(o)}>View details</button></td><td className="items-cell">{o.items.map(i => i.qty + "× " + i.name).join(", ")}</td><td>{o.delivery || "Not specified"}</td><td className="bold-cell">{money(o.total)}</td><td className={"bold-cell " + (o.balance > 0 ? "maroon" : "emerald")}>{o.balance > 0 ? money(o.balance) : "Paid"}</td><td><select className={"status-select " + statusClass(o.status)} value={o.status} disabled={busyId === o.id} onChange={e => onStatus(o.id, e.target.value)}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select></td><td><div>{o.balance > 0 ? <button className="btn btn-secondary btn-sm" disabled={busyId === o.id} onClick={() => onCollectPayment(o)}>Collect</button> : <span className="emerald">Paid</span>}</div>{o.payments?.length > 0 && <details className="payment-history"><summary>History ({o.payments.length})</summary><div className="payment-history-list">{o.payments.map(payment => <div className="payment-history-item" key={payment.id}><strong>{money(payment.amount)}</strong><span>{payment.method} · {new Date(payment.receivedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>{payment.note && <small>{payment.note}</small>}</div>)}</div></details>}</td><td><button className="icon-btn" aria-label={"Delete order " + o.orderNumber} disabled={busyId === o.id} onClick={() => onDelete(o.id)}>×</button></td></tr>)}</tbody></table></div>
    </div>
  </section>;
}

function OrderDetailsModal({ order, onClose, onCollectPayment }) {
  if (!order) return null;
  const paid = order.advance || 0;
  const statusClass = order.status === "Delivered" ? "status-delivered" : order.status === "Ready" ? "status-ready" : order.status === "In Progress" ? "status-progress" : "status-pending";
  return <div className="modal-backdrop details-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="details-modal" role="dialog" aria-modal="true" aria-labelledby="order-details-title">
      <div className="modal-heading"><div><span className="eyebrow">Order record · {order.orderNumber}</span><h2 id="order-details-title">{order.customer}</h2><p>{order.isDemo ? "Fictional demo order" : "Order details"}</p></div><button type="button" className="icon-btn modal-close" aria-label="Close order details" onClick={onClose}>×</button></div>
      <div className="details-status-row"><span className={"details-status " + statusClass}>{order.status}</span><span className="details-date">Delivery: {order.delivery || "Not specified"}</span></div>
      <div className="details-section"><h3>Items ordered</h3><div className="details-items">{order.items.map((item, index) => <div className="details-item" key={item.id || index}><div><strong>{item.name}</strong><span>Quantity: {item.qty}</span></div><strong>{money(item.total)}</strong></div>)}</div></div>
      <div className="details-section"><h3>Payment summary</h3><div className="details-money"><div><span>Order total</span><strong>{money(order.total)}</strong></div><div><span>Amount received</span><strong className="emerald">{money(paid)}</strong></div><div className="details-balance"><span>Balance due</span><strong className={order.balance > 0 ? "maroon" : "emerald"}>{money(order.balance)}</strong></div></div></div>
      <div className="details-section"><div className="details-section-heading"><h3>Payment history</h3><span>{order.payments?.length || 0} entries</span></div>{order.payments?.length ? <div className="details-payments">{order.payments.map(payment => <div className="details-payment" key={payment.id}><div><strong>{money(payment.amount)}</strong><span>{payment.method || "Payment"} · {payment.receivedAt ? new Date(payment.receivedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Date unavailable"}</span>{payment.note && <small>{payment.note}</small>}</div><span className="emerald">Received</span></div>)}</div> : <p className="details-empty">No payments recorded yet.</p>}</div>
      {order.customOrder && <div className="details-section"><h3>Custom Order DNA · Kitchen brief</h3><div className="custom-dna-detail-grid">
        {[["Size / servings","size"],["Flavour","flavour"],["Filling / frosting","filling"],["Layers / structure","layers"],["Design / decoration","design"],["Message on cake","inscription"],["Dietary / allergen notes","dietary"],["Reference image link","referenceUrl"],["Customer approval","approval"]].filter(([,key])=>order.customOrder[key]).map(([label,key])=><div className="custom-dna-detail" key={key}><span>{label}</span><strong>{order.customOrder[key]}</strong></div>)}
      </div></div>}
      {order.notes && <div className="details-section"><h3>Customisation / notes</h3><p className="details-notes">{order.notes}</p></div>}
      <div className="details-footer"><span>Created {order.createdAt ? new Date(order.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "date unavailable"}</span>{order.balance > 0 && <button className="btn btn-primary" onClick={() => { onClose(); onCollectPayment(order); }}>Collect payment</button>}</div>
    </section>
  </div>;
}

function BusinessOverview({ orders, onLoadDemo, demoLoading, onOpenOrders }) {
  const total = orders.reduce((sum, order) => sum + order.total, 0);
  const collected = orders.reduce((sum, order) => sum + order.advance, 0);
  const outstanding = orders.reduce((sum, order) => sum + order.balance, 0);
  const atRisk = orders.filter(order => order.balance > 0 && order.delivery && !["Not specified", ""].includes(order.delivery) && !Number.isNaN(Date.parse(order.delivery)) && Date.parse(order.delivery) < Date.now() && order.status !== "Delivered");
  const statusCounts = STATUSES.map(status => ({ status, count: orders.filter(order => order.status === status).length }));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const alerts = orders.flatMap(order => {
    const found = [];
    const match = (order.delivery || "").match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
    const deliveryDay = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
    if (deliveryDay && order.status !== "Delivered") {
      const days = Math.round((deliveryDay - today) / 86400000);
      if (days < 0) found.push({ id: order.id + "-overdue", severity: "high", title: "Overdue delivery", order, detail: Math.abs(days) + " day(s) past due" });
      else if (days <= 1) found.push({ id: order.id + "-soon", severity: "warning", title: "Delivery due soon", order, detail: days === 0 ? "Due today" : "Due tomorrow" });
    }
    if (order.balance > 0) found.push({ id: order.id + "-payment", severity: "info", title: "Payment outstanding", order, detail: money(order.balance) + " to collect" });
    return found;
  }).sort((a, b) => ({ high: 0, warning: 1, info: 2 }[a.severity] - ({ high: 0, warning: 1, info: 2 }[b.severity])) || a.order.orderNumber.localeCompare(b.order.orderNumber));

  const lastSeven = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(); date.setHours(0,0,0,0); date.setDate(date.getDate() - (6-index));
    const key = date.toISOString().slice(0,10);
    return { label: date.toLocaleDateString("en-IN", { weekday: "short" }), count: orders.filter(order => order.createdAt && new Date(order.createdAt).toISOString().slice(0,10) === key).length };
  });
  const maxDaily = Math.max(1, ...lastSeven.map(day => day.count));
  const paidPct = total > 0 ? Math.round(collected / total * 100) : 0;
  return <section>
    <div className="page-header"><div><span className="eyebrow">Business intelligence · Bakery workspace</span><h1 className="page-title">Business overview</h1><p className="page-subtitle">A live snapshot of orders, collections and fulfilment performance.</p></div><button className="btn btn-secondary" onClick={onOpenOrders}>View order book →</button></div>
    {orders.some(order => order.isDemo) && <div className="demo-banner"><strong>SIMULATED BUSINESS DATA</strong><span>All figures below are generated for product demonstration; they are not actual sales or customer activity.</span></div>}
    {orders.length === 0 ? <div className="card overview-empty"><h2>Bring the bakery workspace to life</h2><p>Load 24 fictional orders to explore payment visibility, fulfilment stages and business insights.</p><button className="btn btn-primary" disabled={demoLoading} onClick={onLoadDemo}>{demoLoading ? "Loading demo data..." : "Load 24 demo orders"}</button></div> : <>
      <div className="stats-grid overview-stats"><div className="stat-card"><div className="stat-label">Order value</div><div className="stat-value">{money(total)}</div><div className="stat-foot">Value of {orders.length} orders</div></div><div className="stat-card"><div className="stat-label">Payments collected</div><div className="stat-value emerald">{money(collected)}</div><div className="stat-foot">{paidPct}% of order value collected</div></div><div className="stat-card"><div className="stat-label">Outstanding balance</div><div className="stat-value maroon">{money(outstanding)}</div><div className="stat-foot">Still to be collected</div></div><div className="stat-card"><div className="stat-label">Payment follow-ups</div><div className="stat-value">{orders.filter(order => order.balance > 0).length}</div><div className="stat-foot">Orders with a remaining balance</div></div></div>
      <div className="card alerts-card"><div className="card-header"><div><h2 className="card-title">Operational alerts</h2><p className="panel-subtitle">Delivery risks and balances that may need attention</p></div><span className="panel-total">{alerts.length} alerts</span></div>{alerts.length === 0 ? <p className="empty-note">No active operational alerts. Orders are up to date.</p> : <div className="alerts-list">{alerts.slice(0, 8).map(alert => <div className="alert-row" key={alert.id}><span className={"alert-marker " + alert.severity}/><div className="alert-copy"><strong>{alert.title} · {alert.order.orderNumber}</strong><span>{alert.order.customer} — {alert.detail}</span></div><strong className="alert-amount">{alert.severity === "info" ? money(alert.order.balance) : alert.order.status}</strong></div>)}</div>}{alerts.length > 8 && <p className="alerts-more">Showing 8 of {alerts.length} alerts. Open the order book to review all orders.</p>}</div>
      <div className="overview-grid">
        <div className="card"><div className="card-header"><div><h2 className="card-title">Fulfilment pipeline</h2><p className="panel-subtitle">Where every order currently stands</p></div><span className="panel-total">{orders.length} orders</span></div><div className="pipeline-list">{statusCounts.map(item => <div className="pipeline-row" key={item.status}><span>{item.status}</span><div className="pipeline-track"><div className="pipeline-fill" style={{width: (item.count / Math.max(1,orders.length) * 100) + "%"}}/></div><strong>{item.count}</strong></div>)}</div></div>
        <div className="card"><div className="card-header"><div><h2 className="card-title">Collection health</h2><p className="panel-subtitle">Paid versus still outstanding</p></div></div><div className="collection-figure">{paidPct}<span>% collected</span></div><div className="collection-track"><div style={{width: paidPct + "%"}}/></div><div className="collection-legend"><span><i className="legend-dot collected-dot"/>Collected {money(collected)}</span><span><i className="legend-dot due-dot"/>Due {money(outstanding)}</span></div></div>
        <div className="card"><div className="card-header"><div><h2 className="card-title">Order activity</h2><p className="panel-subtitle">Orders created over the last 7 days</p></div></div><div className="activity-chart">{lastSeven.map(day => <div className="activity-day" key={day.label}><div className="activity-bar-wrap"><div className="activity-bar" style={{height: Math.max(4, day.count / maxDaily * 100) + "%"}} title={day.count + " orders"}/></div><strong>{day.count}</strong><span>{day.label}</span></div>)}</div></div>
        <div className="card"><div className="card-header"><div><h2 className="card-title">Payment follow-up queue</h2><p className="panel-subtitle">Orders with money still to collect</p></div><span className="panel-total">{orders.filter(order => order.balance > 0).length} open</span></div><div className="risk-list">{orders.filter(order => order.balance > 0).sort((a,b) => b.balance-a.balance).slice(0,5).map(order => <div className="risk-row" key={order.id}><div><strong>{order.customer}</strong><span>{order.orderNumber} · {order.status}</span></div><strong className="maroon">{money(order.balance)}</strong></div>)}{orders.every(order => order.balance === 0) && <p className="empty-note">All orders are fully paid.</p>}</div></div>
      </div>
      <p className="overview-disclaimer">Insights are calculated from the orders currently loaded in this workspace. Revenue shown is order value, not verified cash revenue. No real-world business performance is implied.</p>
    </>}
  </section>;
}

function BakeDayPlan({ orders, onStatus, onViewDetails }) {
  const today = new Date();
  const localDate = [today.getFullYear(), String(today.getMonth()+1).padStart(2,"0"), String(today.getDate()).padStart(2,"0")].join("-");
  const [selectedDate, setSelectedDate] = useState(localDate);
  const dayOrders = orders.filter(order => order.delivery === selectedDate).sort((a,b) => {
    const rank = { "In Progress": 0, "Confirmed": 1, "Pending": 2, "Ready": 3, "Delivered": 4 };
    return rank[a.status] - rank[b.status] || a.orderNumber.localeCompare(b.orderNumber);
  });
  const activeOrders = dayOrders.filter(order => order.status !== "Delivered");
  const productionItems = activeOrders.reduce((map, order) => {
    order.items.forEach(item => {
      const key = item.name.trim().toLowerCase();
      if (!map[key]) map[key] = { name: item.name, quantity: 0, orders: 0 };
      map[key].quantity += Number(item.qty || 0);
      map[key].orders += 1;
    });
    return map;
  }, {});
  const groupedItems = Object.values(productionItems).sort((a,b) => b.quantity-a.quantity);
  const notStarted = dayOrders.filter(order => ["Pending","Confirmed"].includes(order.status));
  const ready = dayOrders.filter(order => order.status === "Ready");
  const outstanding = dayOrders.reduce((sum,order) => sum + order.balance,0);
  const attention = dayOrders.filter(order => order.status !== "Delivered" && (order.balance > 0 || ["Pending","Confirmed"].includes(order.status)));
  const prettyDate = selectedDate ? new Date(selectedDate+"T12:00:00").toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"}) : "Select a date";
  return <section className="bake-plan-page">
    <div className="page-header"><div><span className="eyebrow">Production desk · Daily operations</span><h1 className="page-title">Bake-day plan</h1><p className="page-subtitle">One clear production brief for the orders due on a chosen day.</p></div><div className="bake-plan-actions"><label className="bake-date-label" htmlFor="bake-date">Production date</label><input id="bake-date" type="date" value={selectedDate} onChange={event=>setSelectedDate(event.target.value)}/><button className="btn btn-secondary" onClick={()=>window.print()}>Print daily brief</button></div></div>
    {orders.some(order=>order.isDemo) && <div className="demo-banner"><strong>SIMULATED PRODUCTION DATA</strong><span>This plan is generated from fictional demo orders and is not a real bakery production instruction.</span></div>}
    <div className="bake-plan-date-heading"><div><span className="eyebrow">Daily production brief</span><h2>{prettyDate}</h2></div><span className="bake-plan-count">{dayOrders.length} scheduled orders</span></div>
    <div className="stats-grid bake-plan-stats">
      <div className="stat-card"><div className="stat-label">Orders to prepare</div><div className="stat-value">{activeOrders.length}</div><div className="stat-foot">Excludes delivered orders</div></div>
      <div className="stat-card"><div className="stat-label">Different products</div><div className="stat-value">{groupedItems.length}</div><div className="stat-foot">Consolidated production list</div></div>
      <div className="stat-card"><div className="stat-label">Ready for handoff</div><div className="stat-value emerald">{ready.length}</div><div className="stat-foot">Marked ready in the order book</div></div>
      <div className="stat-card"><div className="stat-label">Balance to collect</div><div className="stat-value maroon">{money(outstanding)}</div><div className="stat-foot">Across all orders due this day</div></div>
    </div>
    {dayOrders.length===0 ? <div className="card bake-empty"><h2>No orders scheduled for this date</h2><p>Choose another date or create an order with this delivery date. Only exact calendar dates are included in the production brief.</p></div> : <>
      <div className="overview-grid bake-plan-grid">
        <div className="card"><div className="card-header"><div><h2 className="card-title">Consolidated bake list</h2><p className="panel-subtitle">Total quantities to prepare, grouped by product</p></div><span className="panel-total">{groupedItems.reduce((sum,item)=>sum+item.quantity,0)} units</span></div>
          {groupedItems.length ? <div className="bake-product-list">{groupedItems.map(item=><div className="bake-product-row" key={item.name.toLowerCase()}><div><strong>{item.name}</strong><span>Across {item.orders} order line(s)</span></div><strong>{item.quantity}×</strong></div>)}</div> : <p className="empty-note">All scheduled orders have been delivered.</p>}
        </div>
        <div className="card"><div className="card-header"><div><h2 className="card-title">Needs attention</h2><p className="panel-subtitle">Orders that may need a check before handoff</p></div><span className="panel-total">{attention.length} flagged</span></div>
          {attention.length ? <div className="bake-attention-list">{attention.map(order=><div className="bake-attention-row" key={order.id}><div><strong>{order.orderNumber} · {order.customer}</strong><span>{["Pending","Confirmed"].includes(order.status) ? "Production not marked as started" : "Payment balance remains"}</span></div><strong className={order.balance>0?"maroon":""}>{order.balance>0?money(order.balance):order.status}</strong></div>)}</div> : <p className="empty-note">No open production or payment flags for this date.</p>}
        </div>
      </div>
      <div className="card bake-orders-card"><div className="card-header"><div><h2 className="card-title">Active production run sheet</h2><p className="panel-subtitle">Work still requiring preparation or handoff</p></div><span className="panel-total">{activeOrders.length} active</span></div>
        {activeOrders.length ? <div className="bake-run-list">{activeOrders.map(order=><article className="bake-run-row" key={order.id}>
          <div className="bake-run-main"><div><strong>{order.orderNumber} · {order.customer}</strong><span>{order.items.map(item=>item.qty+"× "+item.name).join(" · ")}</span>{order.notes && <p className="bake-run-notes">Special instructions: {order.notes}</p>}{order.customOrder && <p className="bake-custom-dna-brief"><strong>Custom cake brief:</strong> {customOrderSummary(order.customOrder)}</p>}</div><div className="bake-run-controls"><select className="status-select" value={order.status} onChange={event=>onStatus(order.id,event.target.value)} aria-label={"Update status for "+order.orderNumber}>{STATUSES.filter(status=>status!=="Delivered" || order.status==="Delivered").map(status=><option key={status}>{status}</option>)}</select><button className="text-action" onClick={()=>onViewDetails(order)}>View order</button></div></div>
        </article>)}</div> : <p className="empty-note">No active production work remains for this date.</p>}
      </div>
      {dayOrders.some(order=>order.status==="Delivered") && <div className="card bake-orders-card bake-completed-card"><div className="card-header"><div><h2 className="card-title">Completed deliveries</h2><p className="panel-subtitle">Delivered orders retained for reference — no further baking required</p></div><span className="panel-total">{dayOrders.filter(order=>order.status==="Delivered").length} delivered</span></div>
        <div className="bake-run-list">{dayOrders.filter(order=>order.status==="Delivered").map(order=><article className="bake-run-row bake-run-completed" key={order.id}>
          <div className="bake-run-main"><div><strong>{order.orderNumber} · {order.customer}</strong><span>{order.items.map(item=>item.qty+"× "+item.name).join(" · ")}</span>{order.notes && <p className="bake-run-notes">Special instructions: {order.notes}</p>}{order.customOrder && <p className="bake-custom-dna-brief"><strong>Custom cake brief:</strong> {customOrderSummary(order.customOrder)}</p>}</div><div className="bake-run-controls"><span className="details-status status-delivered">Delivered</span><button className="text-action" onClick={()=>onViewDetails(order)}>View order</button></div></div>
        </article>)}</div>
      </div>}
    </>}
    <p className="overview-disclaimer">This is an operational checklist derived from saved order dates, item quantities, statuses and notes. It does not estimate kitchen capacity, ingredient availability or food safety; verify those separately.</p>
  </section>;
}

export default function App() {
  const [session, setSession] = useState(() => localStorage.getItem("orderflow_token"));
  const [authMode, setAuthMode] = useState("login"), [authEmail, setAuthEmail] = useState(""), [authPassword, setAuthPassword] = useState(""), [authBusy, setAuthBusy] = useState(false), [authError, setAuthError] = useState("");
  const [active, setActive] = useState("dashboard"), [orders, setOrders] = useState([]), [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [demoLoading, setDemoLoading] = useState(false), [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(""), [error, setError] = useState("");
  const [paymentOrder, setPaymentOrder] = useState(null), [paymentAmount, setPaymentAmount] = useState(""), [paymentMethod, setPaymentMethod] = useState("Cash"), [paymentNote, setPaymentNote] = useState("");
  const [detailsOrder, setDetailsOrder] = useState(null);
  const timer = useRef(null);
  function notify(message) { setToast(message); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 2600); }
  async function loadOrders() {
    setLoading(true); setError("");
    try { const data = await request("/orders"); setOrders(data.map(fromApi)); setConnected(true); }
    catch (err) { setConnected(false); setError(err.message || "Could not connect to backend."); }
    finally { setLoading(false); }
  }
  useEffect(() => { if (session) loadOrders(); else setLoading(false); return () => clearTimeout(timer.current); }, [session]);
  async function submitAuth(event) {
    event.preventDefault(); setAuthBusy(true); setAuthError("");
    try {
      const result = await request("/auth/" + (authMode === "register" ? "register" : "login"), { method: "POST", body: JSON.stringify({ email: authEmail, password: authPassword }) });
      localStorage.setItem("orderflow_token", result.access_token); setSession(result.access_token); setAuthPassword("");
    } catch (err) { setAuthError(err.message || "Could not authenticate."); }
    finally { setAuthBusy(false); }
  }
  function signOut() { localStorage.removeItem("orderflow_token"); setSession(null); setOrders([]); setConnected(false); setActive("dashboard"); }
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
        customisation: packCustomisation(draft.notes, draft.customOrder),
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
  function collectPayment(order) {
    setPaymentOrder(order); setPaymentAmount(String(order.balance)); setPaymentMethod("Cash"); setPaymentNote("");
  }
  async function submitPayment(event) {
    event.preventDefault();
    if (!paymentOrder) return;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) { notify("Enter a payment amount greater than zero."); return; }
    if (amount > paymentOrder.balance) { notify("Payment cannot exceed the outstanding balance."); return; }
    setBusyId(paymentOrder.id); setError("");
    try {
      const updated = await request("/orders/" + paymentOrder.id + "/payments", { method: "POST", body: JSON.stringify({ amount, method: paymentMethod, note: paymentNote.trim() || null }) });
      setOrders(old => old.map(item => item.id === paymentOrder.id ? fromApi(updated) : item));
      notify("Payment of " + money(amount) + " recorded for " + paymentOrder.orderNumber + ".");
      setPaymentOrder(null);
    } catch (err) { setError(err.message || "Could not record payment."); }
    finally { setBusyId(null); }
  }
  async function deleteOrder(id) {
    if (!window.confirm("Delete this order from the backend? This cannot be undone.")) return;
    setBusyId(id); setError("");
    try { await request("/orders/" + id, { method: "DELETE" }); setOrders(old => old.filter(order => order.id !== id)); notify("Order deleted."); }
    catch (err) { setError(err.message || "Could not delete order."); }
    finally { setBusyId(null); }
  }
  if (!session) return <div className="auth-shell"><form className="auth-card" onSubmit={submitAuth}><div className="brand"><div className="brand-icon">O</div><span className="brand-name">OrderFlow</span><span className="brand-badge">Studio</span></div><span className="eyebrow">Private bakery workspace</span><h1>{authMode === "register" ? "Create your account" : "Welcome back"}</h1><p className="page-subtitle">Your orders and payment records are stored in a workspace isolated from other accounts.</p>{authError && <p role="alert" className="api-error">{authError}</p>}<div className="form-group"><label htmlFor="auth-email">Email</label><input id="auth-email" type="email" required autoComplete="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)}/></div><div className="form-group"><label htmlFor="auth-password">Password</label><input id="auth-password" type="password" required minLength={authMode === "register" ? 10 : 1} autoComplete={authMode === "register" ? "new-password" : "current-password"} value={authPassword} onChange={e=>setAuthPassword(e.target.value)}/>{authMode === "register" && <small className="field-help">Use at least 10 characters.</small>}</div><button className="btn btn-primary full-width" disabled={authBusy}>{authBusy ? "Please wait..." : authMode === "register" ? "Create private workspace" : "Sign in"}</button><p className="hint-text">{authMode === "register" ? "Already have an account?" : "New to OrderFlow?"} <button type="button" className="text-action" onClick={()=>{setAuthMode(authMode==="register"?"login":"register");setAuthError("");}}>{authMode === "register" ? "Sign in" : "Create account"}</button></p></form></div>;
  return <div className="app-shell"><Sidebar active={active} onSelect={setActive} count={orders.length} connected={connected} onLogout={signOut}/><main className="main">
    {error && <p role="alert" className="api-error">{error}</p>}
    {loading ? <div className="card">Loading orders from backend...</div> : active === "dashboard" ? <BusinessOverview orders={orders} onLoadDemo={loadDemo} demoLoading={demoLoading} onOpenOrders={() => setActive("book")}/> : active === "new" ? <NewOrder onSave={saveOrder} notify={notify} saving={saving} orders={orders}/> : active === "plan" ? <BakeDayPlan orders={orders} onStatus={updateStatus} onViewDetails={setDetailsOrder}/> : <OrderBook orders={orders} onStatus={updateStatus} onDelete={deleteOrder} onNew={() => setActive("new")} onLoadDemo={loadDemo} demoLoading={demoLoading} busyId={busyId} onCollectPayment={collectPayment} onViewDetails={setDetailsOrder}/>}
  </main>
    {detailsOrder && <OrderDetailsModal order={orders.find(order => order.id === detailsOrder.id) || detailsOrder} onClose={() => setDetailsOrder(null)} onCollectPayment={collectPayment}/>}
    {paymentOrder && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busyId) setPaymentOrder(null); }}>
      <section className="payment-modal" role="dialog" aria-modal="true" aria-labelledby="payment-title">
        <div className="modal-heading"><div><span className="eyebrow">Payment entry</span><h2 id="payment-title">Collect payment</h2><p>{paymentOrder.orderNumber} · {paymentOrder.customer}</p></div><button type="button" className="icon-btn modal-close" aria-label="Close payment form" disabled={Boolean(busyId)} onClick={() => setPaymentOrder(null)}>×</button></div>
        <div className="payment-due"><span>Outstanding balance</span><strong>{money(paymentOrder.balance)}</strong></div>
        <form onSubmit={submitPayment}>
          <div className="form-group"><label htmlFor="payment-amount">Amount received (₹)</label><input id="payment-amount" type="number" min="0.01" max={paymentOrder.balance} step="0.01" required autoFocus value={paymentAmount} onChange={event => setPaymentAmount(event.target.value)}/><small className="field-help">Enter an amount up to the outstanding balance.</small></div>
          <div className="form-group"><label htmlFor="payment-method">Payment method</label><select id="payment-method" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option>Cash</option><option>UPI</option><option>Bank transfer</option><option>Card</option><option>Other</option></select></div>
          <div className="form-group"><label htmlFor="payment-note">Note <span className="optional-label">Optional</span></label><input id="payment-note" maxLength="200" value={paymentNote} onChange={event => setPaymentNote(event.target.value)} placeholder="Reference or short note"/></div>
          <div className="modal-actions"><button type="button" className="btn btn-secondary" disabled={Boolean(busyId)} onClick={() => setPaymentOrder(null)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={Boolean(busyId)}>{busyId === paymentOrder.id ? "Saving..." : "Record payment"}</button></div>
        </form>
      </section>
    </div>}
    <div className={"toast " + (toast ? "show" : "")}>{toast}</div></div>;
}
