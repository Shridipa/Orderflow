import { useEffect, useMemo, useRef, useState } from "react";
import "./index.css";

const STORAGE_KEY = "orderflow_light_orders_v1";
const SAMPLES = [
  "Hi, this is Priya. 2 chocolate cakes at 600 each and 12 cupcakes at 40 each for Friday. Advance 500 paid",
  "Hello! I'm Rohan. Need 24 red velvet cupcakes at 55 each for Saturday. Paid 600 advance.",
  "Hey, Ananya here. 3 festive gift hampers at 850 each and 2 brownie boxes at 400 each for Sunday. Advance 1000 paid"
];
const DEFAULT_ORDERS = [
  {id:"ORD-104",customer:"Meera Nair",delivery:"Tomorrow",items:[{qty:1,name:"Belgian truffle cake (1kg)",total:1200}],advance:600,notes:"Eggless, Happy Birthday Mom",status:"In Progress"},
  {id:"ORD-103",customer:"Kabir Sen",delivery:"Friday",items:[{qty:12,name:"Assorted cupcakes",total:600},{qty:2,name:"Brownie boxes",total:800}],advance:1400,notes:"Office party delivery",status:"Ready"}
];
const money = (value) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(Number(value||0));
const makeId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const emptyItem = () => ({id:makeId(),qty:"",name:"",total:"",dashed:true});

function parseMessage(text) {
  const clean = text.trim();
  const nameMatch = clean.match(/(?:this is|i'?m|name is|from)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i) || clean.match(/([A-Z][a-z]+)\s+here/i);
  const dayMatch = clean.match(/(?:for|on|by)\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}\s+[a-z]{3,9})/i);
  const advanceMatch = clean.match(/(?:advance|paid|adv)\s*(?:of\s*)?(?:rs\.?|₹)?\s*(\d+)/i) || clean.match(/(\d+)\s*(?:advance|paid)/i);
  const itemRegex = /(\d+)\s+([a-zA-Z0-9\s-]+?)\s+(?:at|@|for)\s*(?:rs\.?|₹)?\s*(\d+)(?:\s*each)?/gi;
  const items = []; let match;
  while ((match = itemRegex.exec(clean)) !== null) {
    items.push({id:makeId(),qty:Number(match[1]),name:match[2].replace(/^and\s+/i,"").trim(),total:Number(match[1])*Number(match[3]),dashed:false});
  }
  return {customer:nameMatch?nameMatch[1].trim():"",delivery:dayMatch?dayMatch[1].replace(/^./,c=>c.toUpperCase()):"",advance:advanceMatch?Number(advanceMatch[1]):0,items};
}

function Sidebar({active,onSelect,count}) {
  return <aside className="sidebar">
    <div className="brand"><div className="brand-icon">O</div><span className="brand-name">OrderFlow</span><span className="brand-badge">Studio</span></div>
    <nav className="nav">
      <button className={"nav-btn "+(active==="new"?"active":"")} onClick={()=>onSelect("new")}>New order</button>
      <button className={"nav-btn "+(active==="book"?"active":"")} onClick={()=>onSelect("book")}><span>Order book</span><span className="nav-count">{count}</span></button>
    </nav>
    <div className="sidebar-footer"><strong>Prototype Mode</strong>Rule-based message parser. Orders persist locally in your browser.</div>
  </aside>;
}

function NewOrder({onSave,notify}) {
  const [message,setMessage]=useState(SAMPLES[0]),[customer,setCustomer]=useState(""),[delivery,setDelivery]=useState(""),[advance,setAdvance]=useState(0),[notes,setNotes]=useState(""),[items,setItems]=useState([emptyItem()]);
  const subtotal=items.reduce((sum,item)=>sum+Number(item.total||0),0), balance=Math.max(0,subtotal-Number(advance||0));
  function extract(value) {
    const parsed=parseMessage(value); setCustomer(parsed.customer);setDelivery(parsed.delivery);setAdvance(parsed.advance);setItems(parsed.items.length?parsed.items:[emptyItem()]);
    notify("Draft extracted — verify fields before saving.");
  }
  function clear(){setMessage("");setCustomer("");setDelivery("");setAdvance(0);setNotes("");setItems([emptyItem()]);}
  function updateItem(id,key,value){setItems(old=>old.map(item=>item.id===id?{...item,[key]:value,dashed:false}:item));}
  function save(){
    if(!customer.trim()){notify("Please enter a customer name.");return;}
    const valid=items.filter(x=>x.name.trim()).map(x=>({qty:Number(x.qty||1),name:x.name.trim(),total:Number(x.total||0)}));
    if(!valid.length){notify("Please add at least one item.");return;}
    onSave({customer:customer.trim(),delivery:delivery.trim()||"TBD",items:valid,advance:Number(advance||0),notes:notes.trim(),status:"Pending"});clear();
  }
  return <section>
    <div className="page-header"><div><span className="eyebrow">Intake Desk</span><h1 className="page-title">New order</h1><p className="page-subtitle">Turn a customer message into a verified, trackable order slip.</p></div></div>
    <div className="workspace-grid">
      <div className="card"><div className="card-header"><h2 className="card-title">Customer’s message</h2></div>
        <div className="chip-row">{["Bakery order","Bulk cupcakes","Custom hampers"].map((label,i)=><button key={label} className="sample-chip" onClick={()=>{setMessage(SAMPLES[i]);extract(SAMPLES[i]);}}>{label}</button>)}</div>
        <textarea value={message} onChange={e=>setMessage(e.target.value)} placeholder="Paste customer message here..."/>
        <div className="action-row"><button className="btn btn-primary" onClick={()=>extract(message)}>Make draft order</button><button className="btn btn-secondary" onClick={clear}>Clear</button></div>
        <p className="hint-text">Prototype: a simple pattern reader, not an AI model. Check every field before saving.</p>
      </div>
      <div className="card card-slip"><div className="card-header"><h2 className="card-title">Order slip</h2><span className="draft-tag">DRAFT</span></div>
        <div className="form-row-2"><div><label htmlFor="customer">Customer</label><input id="customer" value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="e.g. Priya Sharma"/></div><div><label htmlFor="delivery">Delivery date</label><input id="delivery" value={delivery} onChange={e=>setDelivery(e.target.value)} placeholder="e.g. Friday, 2 Jan"/></div></div>
        <div className="form-group"><label>Quantity, item, line total (₹)</label><div className="items-header"><span>Qty</span><span>Item</span><span>Total (₹)</span><span/></div>
          {items.map(row=><div className="item-row" key={row.id}><input type="number" min="1" placeholder="Qty" value={row.qty} className={row.dashed?"dashed":""} onChange={e=>updateItem(row.id,"qty",e.target.value)}/><input placeholder="Item name" value={row.name} className={row.dashed?"dashed":""} onChange={e=>updateItem(row.id,"name",e.target.value)}/><input type="number" min="0" placeholder="₹ Total" value={row.total} className={row.dashed?"dashed":""} onChange={e=>updateItem(row.id,"total",e.target.value)}/><button className="icon-btn" aria-label="Remove item" onClick={()=>setItems(old=>{const next=old.filter(x=>x.id!==row.id);return next.length?next:[emptyItem()];})}>×</button></div>)}
          <button className="btn btn-secondary btn-sm" onClick={()=>setItems(old=>[...old,emptyItem()])}>+ Add item</button>
        </div>
        <div className="form-row-2"><div><label htmlFor="advance">Advance paid (₹)</label><input id="advance" type="number" min="0" value={advance} onChange={e=>setAdvance(e.target.value)}/></div><div><label htmlFor="notes">Notes</label><input id="notes" value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Eggless, message on cake..."/></div></div>
        <div className="totals-box"><div className="total-line"><span>Order subtotal</span><span>{money(subtotal)}</span></div><div className="total-line"><span>Advance received</span><span>{money(advance)}</span></div><div className="total-line balance"><span>Balance to collect</span><span>{money(balance)}</span></div></div>
        <button className="btn btn-primary full-width" onClick={save}>Save order</button>
      </div>
    </div>
  </section>;
}

const STATUSES=["Pending","In Progress","Ready","Delivered"];
function OrderBook({orders,onStatus,onDelete,onNew}) {
  const [filter,setFilter]=useState("All"),[search,setSearch]=useState("");
  const totals=useMemo(()=>orders.reduce((a,o)=>{const sum=o.items.reduce((n,i)=>n+Number(i.total||0),0);a.revenue+=sum;a.collected+=Number(o.advance||0);a.pending+=Math.max(0,sum-Number(o.advance||0));return a;},{revenue:0,collected:0,pending:0}),[orders]);
  const filtered=orders.filter(o=>(filter==="All"||o.status===filter)&&(!search.trim()||o.customer.toLowerCase().includes(search.toLowerCase())||o.items.some(i=>i.name.toLowerCase().includes(search.toLowerCase()))));
  const statusClass=s=>s==="In Progress"?"status-progress":s==="Ready"?"status-ready":s==="Delivered"?"status-delivered":"status-pending";
  return <section><div className="page-header"><div><span className="eyebrow">Ledger</span><h1 className="page-title">Order book</h1><p className="page-subtitle">Track active deliveries, advances received, and balances remaining.</p></div><button className="btn btn-primary" onClick={onNew}>+ New order</button></div>
    <div className="stats-grid"><div className="stat-card"><div className="stat-label">Total orders</div><div className="stat-value">{orders.length}</div></div><div className="stat-card"><div className="stat-label">Order value</div><div className="stat-value">{money(totals.revenue)}</div></div><div className="stat-card"><div className="stat-label">Advance collected</div><div className="stat-value emerald">{money(totals.collected)}</div></div><div className="stat-card"><div className="stat-label">Balance pending</div><div className="stat-value maroon">{money(totals.pending)}</div></div></div>
    <div className="card"><div className="toolbar"><div className="filter-pills">{["All",...STATUSES].map(s=><button key={s} className={"filter-pill "+(filter===s?"active":"")} onClick={()=>setFilter(s)}>{s}</button>)}</div><input className="search-input" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search customer or item..."/></div>
      <div className="table-wrap"><table><thead><tr><th>Customer</th><th>Items</th><th>Delivery</th><th>Total</th><th>Balance</th><th>Status</th><th/></tr></thead><tbody>{filtered.length===0?<tr><td colSpan="7" className="empty-row">No orders match this view.</td></tr>:filtered.map(o=>{const total=o.items.reduce((n,i)=>n+Number(i.total||0),0),bal=Math.max(0,total-Number(o.advance||0));return <tr key={o.id}><td className="customer-cell"><strong>{o.customer}</strong><span>{o.id}{o.notes?" · "+o.notes:""}</span></td><td className="items-cell">{o.items.map(i=>i.qty+"× "+i.name).join(", ")}</td><td>{o.delivery}</td><td className="bold-cell">{money(total)}</td><td className={"bold-cell "+(bal>0?"maroon":"emerald")}>{bal>0?money(bal):"Paid"}</td><td><select className={"status-select "+statusClass(o.status)} value={o.status} onChange={e=>onStatus(o.id,e.target.value)}>{STATUSES.map(s=><option key={s}>{s}</option>)}</select></td><td><button className="icon-btn" aria-label="Delete order" onClick={()=>onDelete(o.id)}>×</button></td></tr>;})}</tbody></table></div>
    </div>
  </section>;
}

export default function App(){
  const [active,setActive]=useState("new"),[orders,setOrders]=useState(()=>{try{const saved=localStorage.getItem(STORAGE_KEY);return saved?JSON.parse(saved):DEFAULT_ORDERS;}catch{return DEFAULT_ORDERS;}});
  const [toast,setToast]=useState(""),timer=useRef(null);
  useEffect(()=>{try{localStorage.setItem(STORAGE_KEY,JSON.stringify(orders));}catch{}},[orders]);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  function notify(message){setToast(message);clearTimeout(timer.current);timer.current=setTimeout(()=>setToast(""),2600);}
  function save(draft){const order={...draft,id:"ORD-"+(105+orders.length)};setOrders(old=>[order,...old]);notify("Saved "+order.id+" for "+order.customer+".");}
  return <div className="app-shell"><Sidebar active={active} onSelect={setActive} count={orders.length}/><main className="main">{active==="new"?<NewOrder onSave={save} notify={notify}/>:<OrderBook orders={orders} onStatus={(id,status)=>setOrders(old=>old.map(o=>o.id===id?{...o,status}:o))} onDelete={id=>{setOrders(old=>old.filter(o=>o.id!==id));notify("Order removed.");}} onNew={()=>setActive("new")}/>}</main><div className={"toast "+(toast?"show":"")}>{toast}</div></div>;
}
