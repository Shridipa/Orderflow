"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1";

type OrderStatus = "pending" | "confirmed" | "in_progress" | "ready" | "delivered";

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  product: string;
  quantity: number;
  total: number;
  status: OrderStatus;
};

const STATUSES: { value: OrderStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "in_progress", label: "In progress" },
  { value: "ready", label: "Ready" },
  { value: "delivered", label: "Delivered" },
];

export default function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState<string | null>(null);

  useEffect(() => {
    fetch(API + "/orders")
      .then((response) => {
        if (!response.ok) throw new Error("Could not load orders.");
        return response.json();
      })
      .then(setOrders)
      .catch(() => setError("Could not connect to backend."));
  }, []);

  async function updateStatus(orderId: string, status: OrderStatus) {
    setUpdating(orderId);
    setError("");
    try {
      const response = await fetch(API + "/orders/" + orderId + "/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(typeof result.detail === "string" ? result.detail : "Status update failed.");
      }
      const updated: Order = await response.json();
      setOrders((current) => current.map((order) => order.id === orderId ? updated : order));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    } finally {
      setUpdating(null);
    }
  }

  const filteredOrders = orders.filter((order) =>
    (order.customer_name + " " + order.product + " " + order.order_number)
      .toLowerCase()
      .includes(query.toLowerCase())
  );

  return (
    <main className="max-w-6xl mx-auto px-6 py-8">
      <Link href="/" className="text-violet-300">← Overview</Link>
      <header className="flex justify-between items-end my-8">
        <div>
          <h1 className="text-3xl font-bold">Orders</h1>
          <p className="muted mt-2">Track customer requests and fulfilment.</p>
        </div>
        <Link className="btn" href="/orders/new">＋ New order</Link>
      </header>

      <input
        className="field max-w-md mb-5"
        placeholder="Search orders…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      {error && <p role="alert" className="text-amber-300 mb-4">{error}</p>}

      <section className="panel overflow-hidden">
        {filteredOrders.length === 0 ? (
          <p className="muted p-10 text-center">No matching orders.</p>
        ) : (
          filteredOrders.map((order) => (
            <div key={order.id} className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <p className="font-semibold">
                  {order.customer_name} <span className="muted text-xs">{order.order_number}</span>
                </p>
                <p className="muted text-sm">{order.product} · Qty {order.quantity}</p>
                <p className="mt-2 font-medium">₹{Number(order.total).toLocaleString("en-IN")}</p>
              </div>
              <div className="sm:text-right">
                <label className="block text-xs muted mb-1" htmlFor={"status-" + order.id}>Order status</label>
                <select
                  id={"status-" + order.id}
                  className="field min-w-40"
                  value={order.status}
                  disabled={updating === order.id}
                  onChange={(event) => updateStatus(order.id, event.target.value as OrderStatus)}
                >
                  {STATUSES.map((status) => (
                    <option key={status.value} value={status.value}>{status.label}</option>
                  ))}
                </select>
                {updating === order.id && <p className="muted text-xs mt-1">Saving…</p>}
              </div>
            </div>
          ))
        )}
      </section>
    </main>
  );
}
