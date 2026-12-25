'use client';

import { useState, useEffect, useRef } from 'react';
import {
    LuSearch,
    LuCalendarDays,
    LuPackage,
    LuBell,
    LuClipboardList,
    LuStickyNote,
    LuChevronDown,
    LuChevronUp,
    LuPrinter,
    LuX,
    LuPlus,
    LuTrash2,
    LuPencil,
    LuWallet,
    LuCheck,
    LuPackageCheck,
    LuMessageCircle,
    LuSend,
    LuLayoutGrid,
    LuLayoutTemplate
} from 'react-icons/lu';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { printOrder } from '@/utils/printer';
import type { BoxType, Menu, Variant } from '@/types/menu';
import { BOX_TYPES, boxLabelID } from '@/utils/box';
import FlavorPicker from '@/components/FlavorPicker';
import { boxPrice, orderTotal, priceRangeLabel } from '@/utils/pricing';
import { buildSelection, maxFlavorsFor, resolveVariantIds, selectedVariants } from '@/utils/flavors';
import { subscribePush } from '@/utils/push';
import { newOrderKey } from '@/utils/orderKey';
import { playAlert, primeAlertSound } from '@/utils/alertSound';
import { adminFetchJson } from '@/utils/adminFetch';
import Sidebar from '@/components/Sidebar';
import PageHeader, { ChipRow, chipClass, headerIconButton } from '@/components/PageHeader';
import StoreSwitcher from '@/components/StoreSwitcher';
import { useUserRole } from '@/hooks/useUserRole';
import { ApiError, apiFetch, fetchJson } from '@/utils/fetchJson';
import { API_URL } from '@/utils/config';
import { isPickupMinuteAllowed, pickupHourOptions, withPickupHour } from '@/utils/pickupHours';

interface OrderItem {
    id?: number;
    // Historical orders may still contain the retired 'HAMPERS' type.
    box_type: BoxType | 'HAMPERS';
    name: string;
    qty: number;
    variant_ids?: number[];
    /** Box price charged (most expensive flavor), snapshotted by the backend. */
    unit_price?: number | null;
}

interface Order {
    id: number;
    customer_name: string;
    customer_phone: string;
    pickup_date: string;
    pickup_time: string;
    note: string | null;
    status: 'UNPAID' | 'PAID' | 'CONFIRMED' | 'DONE' | 'CANCELLED';
    payment_method: 'TRANSFER' | 'QRIS' | 'CASH' | 'DOKU' | null;
    transfer_img_url: string | null;
    created_at: string;
    items: OrderItem[];
    store_id: number | null;
    biteship_order_id?: string | null;
    delivery_method?: string | null;
    /** Store delivery fee quoted at order creation (Postgres numeric → arrives as string). */
    delivery_fee?: number | string | null;
    delivery_courier_company?: string | null;
    delivery_courier_type?: string | null;
    delivery_address?: string | null;
    delivery_driver_note?: string | null;
    delivery_lat?: number | string | null;
    delivery_lng?: number | string | null;
    /** Set when DOKU reported a successful payment (also when the order was not moved to PAID). */
    doku_paid_at?: string | null;
}

interface DeliveryAttempt {
    id: number;
    attempt_no: number;
    status: string;
    biteship_order_id: string | null;
    provider_status: string | null;
    tracking_link: string | null;
    waybill_id: string | null;
    driver_name: string | null;
    driver_phone: string | null;
    driver_plate_number: string | null;
    failure_message: string | null;
    updated_at: string;
}

const DELIVERY_METHOD_LABELS: Record<string, string> = {
    pickup: 'Ambil di Toko',
    customer_delivery: 'Kurir Pelanggan',
    store_delivery: 'Store Delivery',
};

const DAY_ID: Record<number, string> = {
    0: 'Minggu', 1: 'Senin', 2: 'Selasa', 3: 'Rabu', 4: 'Kamis', 5: 'Jumat', 6: 'Sabtu',
};

const STATUS_STYLES: Record<string, string> = {
    UNPAID: 'bg-orange-100 text-orange-600',
    PAID: 'bg-teal-100 text-teal-600',
    CONFIRMED: 'bg-green-100 text-green-600',
    DONE: 'bg-blue-100 text-blue-600',
    CANCELLED: 'bg-red-100 text-red-600',
};

const STATUS_LABEL: Record<string, string> = {
    UNPAID: 'Unpaid',
    PAID: 'Paid',
    CONFIRMED: 'Confirmed',
    DONE: 'Done',
    CANCELLED: 'Cancelled',
};

const PAYMENT_STYLES: Record<string, string> = {
    TRANSFER: 'bg-blue-100 text-blue-600',
    QRIS: 'bg-violet-100 text-violet-600',
    CASH: 'bg-emerald-100 text-emerald-600',
    DOKU: 'bg-amber-100 text-amber-700',
};

const PAYMENT_LABEL: Record<string, string> = {
    TRANSFER: 'Transfer',
    QRIS: 'QRIS',
    CASH: 'Cash',
    DOKU: 'DOKU',
};


function getInitials(name: string) {
    return name
        .split(' ')
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('');
}

const AVATAR_COLORS = [
    'bg-primary/10 text-primary',
    'bg-orange-100 text-orange-500',
    'bg-blue-100 text-blue-500',
    'bg-purple-100 text-purple-500',
    'bg-pink-100 text-pink-500',
];

function avatarColor(id: number) {
    return AVATAR_COLORS[id % AVATAR_COLORS.length];
}

function formatPickupDate(dateStr: string) {
    const date = new Date(`${dateStr}T00:00:00+07:00`);
    const day = date.toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'Asia/Jakarta' });
    const formatted = date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
    return `${day}, ${formatted}`;
}

function formatChipDate(dateStr: string) {
    const date = new Date(`${dateStr}T00:00:00+07:00`);
    const day = date.toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'Asia/Jakarta' });
    const dd = date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
    return `${day} / ${dd}`;
}

function getTodayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function toTitleCase(str: string) {
    return str.replace(/\b\w/g, c => c.toUpperCase());
}

export default function OrdersPage() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [activeDate, setActiveDate] = useState<string>(getTodayStr());
    const [activeTab, setActiveTab] = useState<'ALL' | 'UNPAID' | 'PAID' | 'CONFIRMED' | 'DONE' | 'CANCELLED'>('ALL');
    const [expandedId, setExpandedId] = useState<number | null>(null);
    const [printingId, setPrintingId] = useState<number | null>(null);
    const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);
    const [showSidebar, setShowSidebar] = useState(false);
    const [stores, setStores] = useState<{ id: number; name: string; open_time?: string | null; last_pickup_time?: string | null }[]>([]);
    const [storeFilter, setStoreFilter] = useState<number | null>(null);
    const [selectedImage, setSelectedImage] = useState<string | null>(null);
    const [deliveryAttempts, setDeliveryAttempts] = useState<DeliveryAttempt[]>([]);
    const [deliveryBusyId, setDeliveryBusyId] = useState<number | null>(null);
    // DOKU_PAYMENT=true on the backend: DOKU (online checkout) takes QRIS's place as a payment method.
    const [dokuEnabled, setDokuEnabled] = useState(false);
    useEffect(() => {
        fetchJson(`${API_URL}/api/payment/config`)
            .then(json => { if (json.status === 'ok') setDokuEnabled(!!json.data.doku_enabled); })
            .catch(err => console.error('Gagal memuat konfigurasi pembayaran', err));
    }, []);
    const userRoleData = useUserRole('orders');
    // Anyone on this page handles deliveries (the API checks the same "orders" access).
    const canManageDelivery = userRoleData.allowedPages.includes('orders');

    const loadDeliveryAttempts = async (orderId: number, refresh = false) => {
        setDeliveryBusyId(orderId);
        try {
            const response = await adminFetchJson(`${API_URL}/api/biteship/admin/orders/${orderId}/${refresh ? 'refresh' : 'deliveries'}`, refresh ? { method: 'POST' } : undefined);
            const json = await response.json();
            if (!response.ok) throw new Error(json.message || 'Gagal memuat status Biteship');
            setDeliveryAttempts(json.data ?? []);
        } catch (err) {
            console.error('Gagal memuat percobaan Biteship', err);
        } finally {
            setDeliveryBusyId(null);
        }
    };

    const retryDelivery = async (orderId: number, confirmUncertain = false) => {
        const question = confirmUncertain
            ? `Hasil booking sebelumnya belum pasti. Pastikan dulu tidak ada shipment aktif di dashboard Biteship. Jika sudah diperiksa, coba buat ulang untuk order #${orderId}?`
            : `Buat atau coba ulang pengiriman Biteship untuk order #${orderId}?`;
        if (!confirm(question)) return;
        setDeliveryBusyId(orderId);
        try {
            const response = await adminFetchJson(`${API_URL}/api/biteship/admin/orders/${orderId}/retry`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ confirm_uncertain: confirmUncertain }),
            });
            const json = await response.json();
            if (!response.ok) throw new Error(json.message || 'Gagal mencoba ulang pengiriman');
            setDeliveryAttempts(json.deliveries ?? []);
        } catch (err) {
            alert(err instanceof Error ? err.message : 'Gagal mencoba ulang pengiriman');
        } finally {
            setDeliveryBusyId(null);
        }
    };

    // Depends on "is the opened order a store delivery", not on the whole list: the 30 s order poll
    // must not reset and reload the attempts every time.
    const expandedIsStoreDelivery = orders.find(o => o.id === expandedId)?.delivery_method === 'store_delivery';
    useEffect(() => {
        setDeliveryAttempts([]); // don't show the previously opened order's attempts
        if (!expandedId || !expandedIsStoreDelivery || !canManageDelivery) return;
        void loadDeliveryAttempts(expandedId);
        const timer = setInterval(() => { void loadDeliveryAttempts(expandedId); }, 30_000);
        return () => clearInterval(timer);
    }, [expandedId, expandedIsStoreDelivery, canManageDelivery]);
    // Orders already seen in the bell panel, per day (a plain count kept hiding new orders the next day).
    const [seenOrders, setSeenOrders] = useState<{ date: string; ids: number[] }>(() => {
        const none = { date: '', ids: [] };
        if (typeof window === 'undefined') return none;
        try {
            const saved = JSON.parse(localStorage.getItem('rpn_seen_orders') ?? 'null');
            return typeof saved?.date === 'string' && Array.isArray(saved.ids) ? saved : none;
        } catch {
            return none;
        }
    });
    const [showNotifPanel, setShowNotifPanel] = useState(false);

    const today = getTodayStr();
    const paidOrders = orders.filter(o => o.status === 'PAID' && o.pickup_date === today);
    const unreadCount = paidOrders.filter(o => seenOrders.date !== today || !seenOrders.ids.includes(o.id)).length;

    const toggleBell = () => {
        const next = !showNotifPanel;
        setShowNotifPanel(next);
        if (next) {
            // mark as read
            const seen = { date: today, ids: paidOrders.map(o => o.id) };
            setSeenOrders(seen);
            localStorage.setItem('rpn_seen_orders', JSON.stringify(seen));
        }
    };

    const handleStatusChange = async (orderId: number, newStatus: string) => {
        const current = orders.find(o => o.id === orderId);
        if (newStatus === 'CANCELLED' && !window.confirm(`Batalkan order #${orderId}${current ? ` (${current.customer_name})` : ''}?\n\nKuota dan stoknya dikembalikan, dan kurir yang sudah dipesan ikut dibatalkan.`)) return;
        if (newStatus === 'PAID' && current?.payment_method === 'DOKU' && !current.doku_paid_at
            && !window.confirm(`Order #${orderId} dibayar lewat DOKU: status PAID terisi otomatis setelah callback DOKU masuk, dan sekarang belum ada.\n\nTetap tandai PAID manual? Pastikan pembayarannya sudah terlihat di DOKU Back Office.`)) return;
        setUpdatingStatusId(orderId);
        try {
            const json = await fetchJson(`${API_URL}/api/order/${orderId}/status`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: newStatus }),
            });
            if (json.status === 'ok') {
                setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status: newStatus as Order['status'] } : o));
            } else {
                alert(json.message || 'Gagal update status');
            }
        } catch (err) {
            alert(err instanceof Error ? err.message : 'Gagal update status');
        } finally {
            setUpdatingStatusId(null);
        }
    };

    const [updatingPaymentId, setUpdatingPaymentId] = useState<number | null>(null);

    // WhatsApp Modal State
    const [waModalOpen, setWaModalOpen] = useState(false);
    const [waOrder, setWaOrder] = useState<Order | null>(null);
    const [waMessage, setWaMessage] = useState('');
    const [sendingWa, setSendingWa] = useState(false);

    const openWAModal = (order: Order) => {
        setWaOrder(order);

        let itemsStr = '';
        if (order.items && order.items.length > 0) {
            itemsStr = order.items.map(item => `- ${item.qty} ${item.box_type === 'HALF' ? 'Half Box' : 'Full Box'} ${item.name}`).join('\n');
        }

        const timeStr = order.pickup_time ? ` jam ${order.pickup_time}` : '';
        const msg = `Halo Kak ${order.customer_name},\n\nTerkait pesanan RPN untuk tanggal ${formatPickupDate(order.pickup_date)}${timeStr}:\n\n${itemsStr}\n\n`;

        setWaMessage(msg);
        setWaModalOpen(true);
    };

    const sendWAMessage = async () => {
        if (!waOrder) return;
        setSendingWa(true);
        try {
            const res = await apiFetch(`${API_URL}/api/whatsapp/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    recipient: 'individual',
                    phone: waOrder.customer_phone,
                    message: waMessage
                })
            });
            const data = await res.json();
            if (res.ok) {
                setWaModalOpen(false);
            } else {
                alert(data.message || 'Gagal mengirim pesan WA');
            }
        } catch (err) {
            console.error(err);
            alert('Terjadi kesalahan saat mengirim WA');
        } finally {
            setSendingWa(false);
        }
    };

    // Dynamic Options Data
    const [menus, setMenus] = useState<Menu[]>([]);
    const [variants, setVariants] = useState<Variant[]>([]);
    const [quotas, setQuotas] = useState<{ date: string; remaining_qty: number }[]>([]);
    const [availableHours, setAvailableHours] = useState<{ time_str: string; is_active: boolean; remaining_qty: number }[]>([]);

    useEffect(() => {
        let cancelled = false;
        const fetchOptions = async () => {
            try {
                const [r1, r2] = await Promise.all([
                    fetchJson(`${API_URL}/api/menu`),
                    fetchJson(`${API_URL}/api/variants`),
                ]);
                if (cancelled) return;
                if (r1.status === 'ok') setMenus(r1.data);
                if (r2.status === 'ok') setVariants(r2.data);
            } catch (err) {
                console.error('Failed to fetch metadata', err);
            }
        };
        fetchOptions();
        return () => { cancelled = true; };
    }, []);

    const filterPassedDates = (time: Date) => {
        const y = time.getFullYear();
        const m = String(time.getMonth() + 1).padStart(2, '0');
        const d = String(time.getDate()).padStart(2, '0');
        const dateString = `${y}-${m}-${d}`;

        const q = quotas.find(q => q.date === dateString);
        return q ? q.remaining_qty > 0 : false;
    };

    // The list (polled every 30 s) holds the last 60 days and everything ahead, not every order ever
    // (review 2026-10-19, I1). Sales/analytics/finance still load the full history.
    function ordersUrl() {
        const from = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
        return `${API_URL}/api/orders?from=${from}`;
    }

    // "HH:mm" or nothing: an unfinished pick (":" / "10:") means no time, not an invalid one.
    function completePickupTime(time: string) {
        const t = time.trim();
        return /^\d{2}:\d{2}$/.test(t) ? t : null;
    }

    function normalizeVariant(name: string) {
        if (!name) return name;
        let n = name.replace(/Dengan/g, "Dan").trim();
        if (n.includes(" Dan ") && !n.startsWith("Mix ")) n = "Mix " + n;
        if (n.startsWith("Mix ")) {
            const parts = n.replace("Mix ", "").split(" Dan ").map(p => p.trim()).sort();
            return "Mix " + parts.join(" Dan ");
        }
        return n;
    }

    const handlePaymentMethodChange = async (orderId: number, newMethod: string) => {
        setUpdatingPaymentId(orderId);
        try {
            const json = await fetchJson(`${API_URL}/api/order/${orderId}/payment-method`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ payment_method: newMethod || null }),
            });
            if (json.status === 'ok') {
                setOrders(prev => prev.map(o => o.id === orderId ? { ...o, payment_method: newMethod as Order['payment_method'] } : o));
            } else {
                alert(json.message || 'Gagal update payment method');
            }
        } catch {
            alert('Gagal update payment method');
        } finally {
            setUpdatingPaymentId(null);
        }
    };

    // Bottom sheet state
    const [showSheet, setShowSheet] = useState(false);
    const [showTimePicker, setShowTimePicker] = useState(false);
    const [editingOrder, setEditingOrder] = useState<Order | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const emptyItem = () => ({ box_type: 'FULL' as BoxType, name: '', qty: 1, variant_ids: [] as number[] | undefined });
    const [form, setForm] = useState({
        customer_name: '',
        customer_phone: '',
        pickup_date: getTodayStr(),
        pickup_time: ':',
        note: '',
        payment_method: '' as '' | 'TRANSFER' | 'QRIS' | 'CASH' | 'DOKU',
        // Quota, opening hours and the order itself are per store.
        store_id: null as number | null,
        pesanan: [emptyItem()]
    });

    // Default the form's store to the first store once the list is loaded.
    useEffect(() => {
        if (form.store_id === null && stores.length > 0) {
            setForm(f => (f.store_id === null ? { ...f, store_id: stores[0].id } : f));
        }
    }, [stores, form.store_id]);

    // Daily quota of the store selected in the form.
    useEffect(() => {
        if (!form.store_id) {
            setQuotas([]);
            return;
        }
        let cancelled = false;
        fetchJson(`${API_URL}/api/daily-quota?store_id=${form.store_id}`)
            .then(json => { if (!cancelled && json.status === 'ok') setQuotas(json.data); })
            .catch(console.error);
        return () => { cancelled = true; };
    }, [form.store_id]);

    useEffect(() => {
        if (!form.pickup_date || !form.store_id) {
            setAvailableHours([]);
            return;
        }
        let cancelled = false;
        fetchJson(`${API_URL}/api/hourly-quota/availability?date=${form.pickup_date}&store_id=${form.store_id}`)
            .then(json => {
                if (!cancelled && json.status === 'ok') {
                    setAvailableHours(json.data);
                }
            })
            .catch(console.error);
        return () => { cancelled = true; };
    }, [form.pickup_date, form.store_id]);

    // Store of the order being added/edited: its opening and last pickup times bound the hours.
    const formStore = stores.find(s => s.id === Number(form.store_id));

    const getIsHourAvailable = (hStr: string) => {
        if (!form.pickup_date) return false;
        // No hourly slots configured for the store = no hourly cap (the server only checks the daily quota).
        if (availableHours.length === 0) return true;
        const hq = availableHours.find(h => h.time_str === hStr && h.is_active);

        // With slots configured, an hour without an active slot is CLOSED
        if (!hq) return false;

        let requestedBox = 0;
        form.pesanan.forEach((item) => {
            if (!item.name) return;
            requestedBox += item.box_type === 'HALF' ? item.qty * 0.5 : item.qty;
        });
        return requestedBox <= hq.remaining_qty;
    };

    // Re-derive this order's raw-material deduction from its current items and recipes.
    const recalculateStock = async (orderId: number) => {
        try {
            const json = await fetchJson(`${API_URL}/api/order/${orderId}/recalculate-stock`, { method: 'POST' });
            const moved = [...(json.data?.reversed?.movements ?? []), ...(json.data?.applied?.movements ?? [])].length;
            alert(moved > 0 ? `Stok order #${orderId} dihitung ulang.` : `Tidak ada perubahan stok untuk order #${orderId} (belum ada resep / sudah sesuai).`);
        } catch (err) {
            alert(err instanceof Error ? err.message : 'Gagal menghitung ulang stok');
        }
    };

    // One Idempotency-Key per new order in the form; a fresh form gets a fresh key.
    const orderKey = useRef<string | null>(null);

    const resetForm = () => {
        orderKey.current = null;
        setForm({
            customer_name: '',
            customer_phone: '',
            pickup_date: '',
            pickup_time: ':',
            note: '',
            payment_method: '',
            store_id: storeFilter ?? stores[0]?.id ?? null,
            pesanan: [emptyItem()],
        });
    };

    /** Reloads the list after a save. The order is saved by then, so a failure here is not a failed save. */
    const refreshOrders = async () => {
        try {
            const json = await fetchJson(ordersUrl());
            if (json.status === 'ok') setOrders(json.data);
        } catch (err) {
            console.error('Order tersimpan, tapi daftar belum bisa dimuat ulang (dicoba lagi otomatis):', err);
        }
    };

    const submitOrder = async () => {
        if (!form.store_id) { alert('Store wajib dipilih'); return; }
        if (!form.customer_name.trim()) { alert('Nama Pelanggan wajib diisi'); return; }
        if (!editingOrder && !form.customer_phone.trim()) { alert('Nomor WhatsApp wajib diisi'); return; }
        if (!form.pickup_date) { alert('Tanggal Pengambilan wajib diisi'); return; }
        if (form.pesanan.some(p => !p.name.trim())) { alert('Nama pesanan tidak boleh kosong'); return; }
        setSubmitting(true);
        try {
            if (editingOrder) {
                // EDIT mode
                const json = await fetchJson(`${API_URL}/api/order/${editingOrder.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        customer_name: form.customer_name.trim(),
                        pickup_date: form.pickup_date,
                        pickup_time: completePickupTime(form.pickup_time),
                        note: form.note.trim() || null,
                        payment_method: form.payment_method || null,
                        pesanan: form.pesanan
                            .filter(p => p.name.trim().length > 0 && p.qty > 0)
                            .map(p => ({ box_type: p.box_type, name: normalizeVariant(p.name.trim()), qty: p.qty, variant_ids: resolveVariantIds(p, variants) })),
                    }),
                });
                if (json.status === 'ok') {
                    setShowSheet(false);
                    setEditingOrder(null);
                    resetForm();
                    await refreshOrders();
                } else {
                    alert(json.message || 'Gagal update order');
                }
            } else {
                // CREATE mode
                orderKey.current ??= newOrderKey();
                const json = await fetchJson(`${API_URL}/api/order`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': orderKey.current },
                    body: JSON.stringify({
                        customer_name: form.customer_name.trim(),
                        customer_phone: form.customer_phone.trim(),
                        pickup_date: form.pickup_date,
                        pickup_time: completePickupTime(form.pickup_time),
                        note: form.note.trim() || null,
                        payment_method: form.payment_method || null,
                        store_id: form.store_id,
                        pesanan: form.pesanan
                            .filter(p => p.name.trim().length > 0 && p.qty > 0)
                            .map(p => ({ box_type: p.box_type, name: normalizeVariant(p.name.trim()), qty: p.qty, variant_ids: resolveVariantIds(p, variants) })),
                    }),
                });
                if (json.status === 'ok') {
                    if (json.data.payment_url) {
                        alert(`Link pembayaran DOKU (juga dikirim ke WhatsApp customer):\n${json.data.payment_url}`);
                    }
                    setShowSheet(false);
                    resetForm();
                    await refreshOrders();
                } else {
                    alert(json.message || 'Gagal submit order');
                }
            }
        } catch (err) {
            console.error(err);
            if (err instanceof ApiError && err.code === 'ORDER_KEY_REUSED') {
                // An earlier try did go through (its answer got lost) and the form was changed since.
                void refreshOrders();
                if (window.confirm(`${err.message}\n\nOK: Simpan berikutnya membuat order BARU dengan isi form ini.\nBatal: cek dulu order yang sudah tersimpan.`)) orderKey.current = null;
                return;
            }
            // fetchJson throws with the backend's message (validation, quota full, …) — show it.
            alert(err instanceof Error ? err.message : (editingOrder ? 'Gagal update order' : 'Gagal submit order'));
        } finally {
            setSubmitting(false);
        }
    };

    // ── Polling & suara ────────────────────────────────────────────────
    const prevPaidCountRef = useRef<number | null>(null);

    const knownOrderIdsRef = useRef<Set<number> | null>(null);
    useEffect(() => { primeAlertSound(); }, []);

    useEffect(() => {
        let cancelled = false;

        const fetchOrders = async (isFirst = false) => {
            try {
                const json = await fetchJson(ordersUrl());
                if (cancelled) return;
                if (json.status === 'ok') {
                    const data = json.data as Order[];

                    // Hitung PAID hari ini
                    const todayStr = getTodayStr();
                    const newPaidCount = data.filter(o => o.status === 'PAID' && o.pickup_date === todayStr).length;
                    // Loud alert: a new order (any date), else a new PAID order for today.
                    const known = knownOrderIdsRef.current;
                    const hasNewOrder = !isFirst && known !== null && data.some(o => !known.has(o.id));
                    if (hasNewOrder) {
                        playAlert('order');
                    } else if (!isFirst && prevPaidCountRef.current !== null && newPaidCount > prevPaidCountRef.current) {
                        playAlert('paid');
                    }
                    knownOrderIdsRef.current = new Set(data.map(o => o.id));
                    prevPaidCountRef.current = newPaidCount;

                    setOrders(data);
                    if (isFirst) {
                        const today = getTodayStr();
                        const dates = Array.from(new Set(data.map(o => o.pickup_date)));
                        if (dates.includes(today)) setActiveDate(today);
                        // /orders?order=123 (from a push notification): open that order.
                        const linked = Number(new URLSearchParams(window.location.search).get('order'));
                        const target = linked ? data.find(o => o.id === linked) : undefined;
                        if (target) {
                            setActiveDate(target.pickup_date);
                            setActiveTab('ALL');
                            setStoreFilter(null);
                            setExpandedId(target.id);
                            setTimeout(() => document.getElementById(`order-${target.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
                        }
                    }
                }
            } catch (err) {
                console.error('Failed to fetch orders:', err);
            } finally {
                if (isFirst && !cancelled) setLoading(false);
            }
        };

        fetchOrders(true);
        const timer = setInterval(() => fetchOrders(false), 30_000);
        return () => { cancelled = true; clearInterval(timer); };
    }, []);

    // Auto-subscribe push notifications
    useEffect(() => {
        subscribePush().catch(console.error);
    }, []);

    useEffect(() => {
        fetchJson(`${API_URL}/api/stores`)
            .then(json => { if (json.status === 'ok') setStores(json.data); })
            .catch(console.error);
    }, []);

    // Unique pickup dates from orders, newest first
    const uniqueDates = Array.from(new Set(orders.map(o => o.pickup_date))).sort().reverse();

    const filtered = orders.filter((order) => {
        const matchSearch =
            order.customer_name.toLowerCase().includes(search.toLowerCase()) ||
            order.customer_phone?.toLowerCase().includes(search.toLowerCase()) ||
            order.note?.toLowerCase().includes(search.toLowerCase()) ||
            order.items.some((i) => i.name.toLowerCase().includes(search.toLowerCase()));

        const matchDate = activeDate === 'All' ? true : order.pickup_date === activeDate;

        const matchStatus = activeTab === 'ALL' ? true : order.status === activeTab;

        const matchStore = storeFilter === null ? true : order.store_id === storeFilter;

        return matchSearch && matchDate && matchStatus && matchStore;
    }).sort((a, b) => {
        const dateCompare = a.pickup_date.localeCompare(b.pickup_date);
        if (dateCompare !== 0) return dateCompare;
        return (a.pickup_time ?? '').localeCompare(b.pickup_time ?? '');
    });

    return (
        <div className="bg-brand-white font-display text-primary min-h-screen flex flex-col items-center">
            <div className="relative flex min-h-screen w-full max-w-[480px] flex-col bg-brand-white shadow-2xl">

                {/* Sidebar */}
                <Sidebar open={showSidebar} onClose={() => setShowSidebar(false)} allowedPages={userRoleData.allowedPages} userEmail={userRoleData.email} userRole={userRoleData.role} />

                {/* Header */}
                <PageHeader
                    title="Orders"
                    icon={<LuClipboardList />}
                    onMenu={() => setShowSidebar(true)}
                    action={
                        <div className="relative">
                            <button
                                onClick={toggleBell}
                                className={headerIconButton}
                                aria-label="Order sudah dibayar"
                            >
                                <LuBell className={`text-lg transition-transform ${showNotifPanel ? 'text-primary scale-110' : 'text-primary'}`} />
                                {unreadCount > 0 && (
                                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-black rounded-full flex items-center justify-center leading-none">
                                        {unreadCount > 99 ? '99+' : unreadCount}
                                    </span>
                                )}
                            </button>

                            {/* Notif Panel */}
                            {showNotifPanel && (
                                <>
                                    {/* Overlay to close */}
                                    <div className="fixed inset-0 z-40" onClick={() => setShowNotifPanel(false)} />
                                    <div className="absolute right-0 top-12 z-50 w-72 bg-white rounded-2xl shadow-2xl border border-primary/10 overflow-hidden">
                                        <div className="px-4 py-3 border-b border-primary/10 flex items-center justify-between">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-primary/50">Order Sudah Dibayar</p>
                                            <span className="text-[10px] font-bold text-primary/40">{paidOrders.length} order</span>
                                        </div>
                                        <div className="max-h-72 overflow-y-auto divide-y divide-primary/5">
                                            {paidOrders.length === 0 ? (
                                                <div className="py-8 text-center">
                                                    <p className="text-xs text-primary/40 font-semibold">Belum ada order PAID 🔔</p>
                                                </div>
                                            ) : (
                                                paidOrders
                                                    .sort((a, b) => a.pickup_date.localeCompare(b.pickup_date))
                                                    .map(o => (
                                                        <button
                                                            key={o.id}
                                                            onClick={() => {
                                                                setShowNotifPanel(false);
                                                                setActiveDate(o.pickup_date);
                                                            }}
                                                            className="w-full px-4 py-3 text-left hover:bg-primary/5 transition-colors"
                                                        >
                                                            <div className="flex items-center justify-between gap-2">
                                                                <p className="text-sm font-bold text-primary truncate">{o.customer_name}</p>
                                                                <span className="text-[10px] font-black text-teal-600 bg-teal-50 px-2 py-0.5 rounded-full shrink-0">PAID</span>
                                                            </div>
                                                            <p className="text-[11px] text-primary/50 mt-0.5">
                                                                {formatPickupDate(o.pickup_date)}{o.pickup_time ? ` · ${o.pickup_time}` : ''}
                                                            </p>
                                                            <p className="text-[10px] text-primary/40 mt-0.5">
                                                                {o.items.map(i => i.name).join(', ')}
                                                            </p>
                                                        </button>
                                                    ))
                                            )}
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    }
                >
                    <StoreSwitcher stores={stores} value={storeFilter} onChange={setStoreFilter} allowAll />

                    {/* Search */}
                    <div className="relative">
                        <LuSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-primary/40 text-lg" />
                        <input
                            className="w-full h-11 bg-white/80 border border-primary/10 rounded-xl pl-11 pr-4 focus:outline-none focus:ring-2 focus:ring-primary/30 text-base sm:text-sm placeholder:text-primary/40 text-primary font-medium"
                            placeholder="Cari nama atau pesanan..."
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                    </div>

                    {/* Date filter chips */}
                    <ChipRow label="Tanggal">
                        {uniqueDates.map((date) => (
                            <button key={date} onClick={() => setActiveDate(date)} className={chipClass(activeDate === date)}>
                                {formatChipDate(date)}
                            </button>
                        ))}
                    </ChipRow>

                    {/* Status filter tabs */}
                    <ChipRow label="Status">
                        {(['ALL', 'UNPAID', 'PAID', 'CONFIRMED', 'DONE', 'CANCELLED'] as const).map(s => (
                            <button key={s} onClick={() => setActiveTab(s)} className={chipClass(activeTab === s)}>
                                {s === 'ALL' ? 'Semua' : STATUS_LABEL[s]}
                            </button>
                        ))}
                    </ChipRow>
                </PageHeader>

                {/* Content */}
                <main className="flex-1 px-5 pb-32 pt-4 space-y-4 overflow-y-auto">
                    {loading && (
                        <div className="flex justify-center pt-16">
                            <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                        </div>
                    )}

                    {!loading && filtered.length === 0 && (
                        <div className="flex flex-col items-center justify-center pt-20 gap-3 text-primary/40">
                            <LuClipboardList className="text-5xl" />
                            <p className="text-sm font-semibold">Belum ada order</p>
                        </div>
                    )}

                    {!loading && filtered.map((order) => {
                        const isExpanded = expandedId === order.id;
                        return (
                            <div
                                key={order.id}
                                id={`order-${order.id}`}
                                className="bg-white/70 backdrop-blur-sm rounded-3xl shadow-sm border border-primary/10 overflow-hidden"
                            >
                                {/* Card Header */}
                                <div className="p-5 flex flex-col gap-4">
                                    <div className="flex justify-between items-start">
                                        <div className="flex items-center gap-3">
                                            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-base ${avatarColor(order.id)}`}>
                                                {getInitials(order.customer_name)}
                                            </div>
                                            <div>
                                                <h3 className="font-bold text-primary text-base">{order.customer_name}</h3>
                                                <div className="flex items-center gap-2 mt-0.5">
                                                    <a href={`https://wa.me/${order.customer_phone?.replace(/^0/, '62')}`} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand-yellow/80 hover:text-brand-yellow hover:underline flex flex-row items-center gap-1">
                                                        {order.customer_phone}
                                                    </a>
                                                    <button onClick={() => openWAModal(order)} className="p-1 bg-green-100 text-green-600 rounded-full hover:bg-green-200 transition-colors" title="Kirim WA melalui Server" aria-label="Send WA">
                                                        <LuMessageCircle size={14} />
                                                    </button>
                                                </div>
                                                <p className="text-xs text-primary/50 flex items-center gap-1 mt-0.5">
                                                    <LuCalendarDays className="text-[13px]" />
                                                    {formatPickupDate(order.pickup_date)}
                                                    {order.pickup_time && ` · ${order.pickup_time}`}
                                                </p>
                                                {/* Paid on DOKU, but the order was cancelled (or not marked paid): needs a refund or reopening. */}
                                                {order.payment_method === 'DOKU' && order.doku_paid_at && (order.status === 'CANCELLED' || order.status === 'UNPAID') && (
                                                    <p className="mt-1 inline-block rounded-lg bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                                                        Dibayar via DOKU · {order.status === 'CANCELLED' ? 'perlu refund / aktifkan ulang' : 'cek nominal pembayaran'}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-end gap-1.5">
                                            {/* Status */}
                                            <div className="relative border-2 border-current rounded-full" style={{ borderColor: 'currentColor', opacity: 0.8 }}>
                                                <select
                                                    value={order.status}
                                                    disabled={updatingStatusId === order.id}
                                                    onChange={e => handleStatusChange(order.id, e.target.value)}
                                                    className={`appearance-none cursor-pointer pl-3 pr-6 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border-0 focus:outline-none transition-opacity disabled:opacity-50 ${STATUS_STYLES[order.status] ?? 'bg-gray-100 text-gray-500'}`}
                                                >
                                                    {['UNPAID', 'PAID', 'CONFIRMED', 'DONE', 'CANCELLED'].map(s => (
                                                        <option key={s} value={s}>{STATUS_LABEL[s] ?? s}</option>
                                                    ))}
                                                </select>
                                                <LuChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px]" />
                                            </div>
                                            {/* Payment Method */}
                                            <div className="relative rounded-full border-2 border-current" style={{ borderColor: 'currentColor', opacity: 0.8 }}>
                                                <select
                                                    value={order.payment_method ?? ''}
                                                    disabled={updatingPaymentId === order.id}
                                                    onChange={e => handlePaymentMethodChange(order.id, e.target.value)}
                                                    className={`appearance-none cursor-pointer pl-3 pr-6 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border-0 focus:outline-none transition-opacity disabled:opacity-50 ${order.payment_method ? (PAYMENT_STYLES[order.payment_method] ?? 'bg-gray-100 text-gray-500') : 'bg-gray-100 text-gray-400'
                                                        }`}
                                                >
                                                    <option value="">--</option>
                                                    <option value="TRANSFER">Transfer</option>
                                                    {/* DOKU replaces QRIS while DOKU_PAYMENT is on; an order's current method always stays listed. */}
                                                    {(!dokuEnabled || order.payment_method === 'QRIS') && <option value="QRIS">QRIS</option>}
                                                    {(dokuEnabled || order.payment_method === 'DOKU') && <option value="DOKU">DOKU</option>}
                                                    {/* Store Delivery can't be paid in cash; an order's current method always stays listed. */}
                                                    {(order.delivery_method !== 'store_delivery' || order.payment_method === 'CASH') && <option value="CASH">Cash</option>}
                                                </select>
                                                <LuChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px]" />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Items summary */}
                                    <div className="bg-brand-yellow/30 rounded-2xl p-4 space-y-2">
                                        {order.items.map((item, idx) => (
                                            <div key={idx} className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <LuPackage className="text-primary/50 text-sm shrink-0" />
                                                    <span className="text-sm font-semibold text-primary">
                                                        {item.qty}x {boxLabelID(item.box_type)}
                                                        <span className="text-primary/50 font-medium"> {item.name}</span>
                                                    </span>
                                                </div>
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${item.box_type === 'FULL'
                                                    ? 'bg-primary/10 text-primary'
                                                    : 'bg-primary/5 text-primary/60'
                                                    }`}>
                                                    {item.box_type}
                                                </span>
                                            </div>
                                        ))}

                                        {/* Note */}
                                        {order.note && (
                                            <div className="pt-2 border-t border-primary/10 flex items-start gap-2">
                                                <LuStickyNote className="text-primary/40 text-sm mt-0.5 shrink-0" />
                                                <p className="text-xs text-primary/60 italic">{order.note}</p>
                                            </div>
                                        )}
                                    </div>

                                    {/* Expand toggle */}
                                    <button
                                        onClick={() => setExpandedId(isExpanded ? null : order.id)}
                                        className="flex items-center justify-center gap-1 text-xs font-bold text-primary/50 hover:text-primary transition-colors"
                                    >
                                        {isExpanded ? (
                                            <><LuChevronUp className="text-sm" /> Tutup</>
                                        ) : (
                                            <><LuChevronDown className="text-sm" /> Detail</>
                                        )}
                                    </button>
                                </div>

                                {/* Expanded detail */}
                                {isExpanded && (
                                    <div className="border-t border-primary/10 px-5 py-4 bg-primary/5 space-y-2">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-primary/40 mb-2">Detail Pesanan</p>
                                        <div className="flex justify-between text-xs">
                                            <span className="text-primary/50">Order ID</span>
                                            <span className="font-bold text-primary">#{order.id}</span>
                                        </div>
                                        <div className="flex justify-between text-xs">
                                            <span className="text-primary/50">Total Item</span>
                                            <span className="font-bold text-primary">{order.items.reduce((s, i) => s + i.qty, 0)} pcs</span>
                                        </div>
                                        <div className="flex justify-between text-xs">
                                            <span className="text-primary/50">Total Harga</span>
                                            <span className="font-bold text-primary">Rp {orderTotal(order).toLocaleString('id-ID')}</span>
                                        </div>
                                        <div className="flex justify-between text-xs">
                                            <span className="text-primary/50">Metode Pengiriman</span>
                                            <span className="font-bold text-primary text-right">
                                                {DELIVERY_METHOD_LABELS[order.delivery_method ?? 'pickup'] ?? order.delivery_method}
                                                {order.delivery_courier_company && (
                                                    <span className="text-primary/50 font-medium uppercase">
                                                        {' '}· {order.delivery_courier_company}{order.delivery_courier_type ? ` ${order.delivery_courier_type}` : ''}
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                        {order.delivery_fee !== null && order.delivery_fee !== undefined && (
                                            <div className="flex justify-between text-xs">
                                                <span className="text-primary/50">Ongkos Kirim</span>
                                                <span className="font-bold text-primary">Rp {Number(order.delivery_fee).toLocaleString('id-ID')}</span>
                                            </div>
                                        )}
                                        {order.delivery_method === 'store_delivery' && order.delivery_address && (
                                            <div className="flex justify-between gap-4 text-xs">
                                                <span className="text-primary/50 shrink-0">Alamat</span>
                                                <span className="font-bold text-primary text-right">
                                                    {order.delivery_address}
                                                    {order.delivery_lat && order.delivery_lng && (
                                                        <a
                                                            href={`https://www.google.com/maps?q=${order.delivery_lat},${order.delivery_lng}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="block text-primary/50 font-medium underline hover:text-primary"
                                                        >
                                                            Buka di Maps
                                                        </a>
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                        {order.delivery_method === 'store_delivery' && order.delivery_driver_note && (
                                            <div className="flex justify-between gap-4 text-xs">
                                                <span className="text-primary/50 shrink-0">Catatan Driver</span>
                                                <span className="font-medium italic text-primary/70 text-right">{order.delivery_driver_note}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between text-xs">
                                            <span className="text-primary/50">Dibuat</span>
                                            <span className="font-bold text-primary">
                                                {new Date(order.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })}
                                            </span>
                                        </div>
                                        {order.biteship_order_id && (
                                            <div className="flex justify-between text-xs">
                                                <span className="text-primary/50">Pengiriman Biteship</span>
                                                <span className="font-bold text-primary">{order.biteship_order_id}</span>
                                            </div>
                                        )}
                                        {order.delivery_method === 'store_delivery' && canManageDelivery && (
                                            <div className="space-y-2 rounded-xl border border-primary/10 bg-white p-3">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-extrabold text-primary">Status Biteship</span>
                                                    <button type="button" disabled={deliveryBusyId === order.id} onClick={() => loadDeliveryAttempts(order.id, true)} className="text-[11px] font-bold underline disabled:opacity-50">
                                                        {deliveryBusyId === order.id ? 'Memuat…' : 'Perbarui'}
                                                    </button>
                                                </div>
                                                {deliveryAttempts.length === 0 ? <>
                                                    <p className="text-xs text-primary/50">Belum ada percobaan pengiriman tersimpan.</p>
                                                    {order.status === 'DONE' && <button type="button" disabled={deliveryBusyId === order.id} onClick={() => retryDelivery(order.id)} className="rounded-lg bg-primary px-3 py-1.5 font-extrabold text-white disabled:opacity-50">Buat pengiriman Biteship</button>}
                                                </> : deliveryAttempts.map((attempt, attemptIndex) => (
                                                    <div key={attempt.id} className="border-t border-primary/5 pt-2 text-xs space-y-1">
                                                        <div className="flex justify-between gap-2"><b>Percobaan {attempt.attempt_no}</b><span className="font-bold">{attempt.provider_status || attempt.status}</span></div>
                                                        {attempt.failure_message && <p className="text-red-600">Gagal: {attempt.failure_message}</p>}
                                                        {attempt.driver_name && <p>Driver: <b>{attempt.driver_name}</b>{attempt.driver_phone ? ` · ${attempt.driver_phone}` : ''}</p>}
                                                        {attempt.driver_plate_number && <p>Plat: {attempt.driver_plate_number}</p>}
                                                        {attempt.waybill_id && <p>Resi: {attempt.waybill_id}</p>}
                                                        {attempt.tracking_link && <a className="font-bold underline" href={attempt.tracking_link} target="_blank" rel="noopener noreferrer">Buka pelacakan</a>}
                                                        <p className="text-primary/40">Diperbarui {new Date(attempt.updated_at).toLocaleString('id-ID')}</p>
                                                        {attemptIndex === 0 && ['FAILED', 'CANCELLED'].includes(attempt.status) && <button type="button" disabled={deliveryBusyId === order.id} onClick={() => retryDelivery(order.id)} className="rounded-lg bg-amber-100 px-3 py-1 font-extrabold text-amber-800 disabled:opacity-50">Coba ulang pengiriman</button>}
                                                        {attemptIndex === 0 && attempt.status === 'PENDING' && attempt.failure_message?.startsWith('HASIL BELUM PASTI:') && <button type="button" disabled={deliveryBusyId === order.id} onClick={() => retryDelivery(order.id, true)} className="rounded-lg bg-amber-100 px-3 py-1 font-extrabold text-amber-800 disabled:opacity-50">Konfirmasi & coba ulang</button>}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        <div className="flex justify-between items-center text-xs">
                                            <span className="text-primary/50">Stok bahan baku</span>
                                            <button
                                                onClick={() => recalculateStock(order.id)}
                                                className="font-bold text-primary/70 bg-white border border-primary/10 hover:bg-primary/10 px-2 py-1 rounded-lg"
                                                title="Hitung ulang potongan stok dari item & resep saat ini"
                                            >
                                                Hitung ulang
                                            </button>
                                        </div>
                                        {order.transfer_img_url && (
                                            <div className="pt-2 flex justify-between items-start text-xs border-t border-primary/5 mt-2">
                                                <span className="text-primary/50 mt-1">Bukti Transfer</span>
                                                <button
                                                    onClick={() => setSelectedImage(order.transfer_img_url!)}
                                                    className="block w-16 h-16 rounded-lg overflow-hidden border border-primary/10 hover:opacity-80 transition-opacity"
                                                >
                                                    <img src={order.transfer_img_url} alt="Bukti Transfer" className="w-full h-full object-cover" />
                                                </button>
                                            </div>
                                        )}
                                        <div className="pt-3 border-t border-primary/5 flex items-center justify-between">
                                            <div className="flex gap-2">
                                                {order.status === 'UNPAID' && (
                                                    <button
                                                        onClick={() => handleStatusChange(order.id, 'PAID')}
                                                        className="flex flex-col items-center justify-center bg-teal-50 hover:bg-teal-100 text-teal-600 px-4 py-2 rounded-xl transition-colors active:scale-95"
                                                    >
                                                        <LuCheck className="text-xl mb-1" />
                                                        <span className="text-[10px] font-black uppercase">Paid</span>
                                                    </button>
                                                )}
                                                {order.status === 'PAID' && (
                                                    <button
                                                        onClick={() => handleStatusChange(order.id, 'CONFIRMED')}
                                                        className="flex flex-col items-center justify-center bg-green-50 hover:bg-green-100 text-green-600 px-4 py-2 rounded-xl transition-colors active:scale-95"
                                                    >
                                                        <LuCheck className="text-xl mb-1" />
                                                        <span className="text-[10px] font-black uppercase">Confirm</span>
                                                    </button>
                                                )}
                                                {order.status === 'CONFIRMED' && (
                                                    <button
                                                        onClick={() => handleStatusChange(order.id, 'DONE')}
                                                        className="flex flex-col items-center justify-center bg-blue-50 hover:bg-blue-100 text-blue-600 px-4 py-2 rounded-xl transition-colors active:scale-95"
                                                    >
                                                        <LuPackageCheck className="text-xl mb-1" />
                                                        <span className="text-[10px] font-black uppercase">Done</span>
                                                    </button>
                                                )}
                                                {['UNPAID', 'PAID', 'CONFIRMED'].includes(order.status) && (
                                                    <button
                                                        onClick={() => {
                                                            if (confirm('Yakin ingin membatalkan order ini?')) {
                                                                handleStatusChange(order.id, 'CANCELLED');
                                                            }
                                                        }}
                                                        className="flex flex-col items-center justify-center bg-red-50 hover:bg-red-100 text-red-500 px-4 py-2 rounded-xl transition-colors active:scale-95"
                                                    >
                                                        <LuTrash2 className="text-xl mb-1" />
                                                        <span className="text-[10px] font-black uppercase">Cancel</span>
                                                    </button>
                                                )}
                                            </div>

                                            <div className="flex gap-2">
                                                <button
                                                    onClick={() => {
                                                        setEditingOrder(order);
                                                        setForm({
                                                            customer_name: order.customer_name,
                                                            customer_phone: order.customer_phone,
                                                            pickup_date: order.pickup_date,
                                                            pickup_time: order.pickup_time?.slice(0, 5) || ':',
                                                            note: order.note || '',
                                                            payment_method: (order.payment_method ?? '') as '' | 'TRANSFER' | 'QRIS' | 'CASH' | 'DOKU',
                                                            store_id: order.store_id,
                                                            pesanan: order.items.map(i => ({ box_type: i.box_type as BoxType, name: i.name, qty: i.qty, variant_ids: i.variant_ids })),
                                                        });
                                                        setShowSheet(true);
                                                    }}
                                                    className="flex-1 flex flex-col items-center justify-center bg-primary/10 hover:bg-primary/20 text-primary px-4 py-2 rounded-xl transition-colors active:scale-95"
                                                >
                                                    <LuPencil className="text-xl mb-1" />
                                                    <span className="text-[10px] font-black uppercase text-center leading-tight">Edit Order</span>
                                                </button>
                                                <button
                                                    onClick={async () => {
                                                        setPrintingId(order.id);
                                                        try {
                                                            await printOrder({
                                                                customerName: order.customer_name,
                                                                pickupDate: formatPickupDate(order.pickup_date),
                                                                pickupTime: order.pickup_time,
                                                                note: order.note,
                                                                orderId: order.id,
                                                                items: order.items,
                                                            });
                                                        } catch {
                                                            alert('Gagal print. Pastikan Bluetooth aktif dan pilih printer yang benar.');
                                                        } finally {
                                                            setPrintingId(null);
                                                        }
                                                    }}
                                                    disabled={printingId === order.id}
                                                    className="flex-1 flex flex-col items-center justify-center bg-primary hover:bg-primary/90 text-brand-yellow px-4 py-2 rounded-xl transition-colors active:scale-95 disabled:opacity-50"
                                                >
                                                    <LuPrinter className="text-xl mb-1" />
                                                    <span className="text-[10px] font-black uppercase text-center leading-tight">
                                                        {printingId === order.id ? 'Printing...' : 'Cetak Order'}
                                                    </span>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </main>

                {/* FAB */}
                <button
                    onClick={() => { setEditingOrder(null); resetForm(); setShowSheet(true); }}
                    className="fixed bottom-8 right-6 w-14 h-14 bg-primary text-brand-yellow rounded-2xl shadow-xl flex items-center justify-center active:scale-90 transition-transform z-40"
                >
                    <LuPlus className="text-2xl font-black" />
                </button>

                {/* Bottom Sheet */}
                {showSheet && (
                    <div className="fixed inset-0 z-50 flex flex-col justify-end">
                        {/* Backdrop */}
                        <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => { setShowSheet(false); setEditingOrder(null); resetForm(); }} />

                        {/* Sheet */}
                        <div className="relative bg-white rounded-t-3xl max-h-[90vh] flex flex-col w-full max-w-[480px] mx-auto shadow-2xl">
                            {/* Handle */}
                            <div className="flex justify-center pt-3 pb-1">
                                <div className="w-10 h-1 bg-primary/20 rounded-full" />
                            </div>

                            {/* Header */}
                            <div className="flex items-center justify-between px-5 py-3 border-b border-primary/10">
                                <h2 className="text-base font-extrabold text-primary">
                                    {editingOrder ? `Edit Order #${editingOrder.id}` : 'Order Baru'}
                                </h2>
                                <button onClick={() => { setShowSheet(false); setEditingOrder(null); resetForm(); }} className="w-8 h-8 flex items-center justify-center rounded-full bg-primary/10">
                                    <LuX className="text-primary text-sm" />
                                </button>
                            </div>

                            {/* Form */}
                            <div className="overflow-y-auto flex-1 px-5 py-4 space-y-4">

                                {/* Store — quota & opening hours depend on it. Not changeable on edit. */}
                                {stores.length > 1 && (
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Store *</label>
                                        <select
                                            value={form.store_id ?? ''}
                                            disabled={!!editingOrder}
                                            onChange={e => setForm(f => ({ ...f, store_id: Number(e.target.value), pickup_time: ':' }))}
                                            className="w-full h-11 px-4 rounded-xl border-2 border-primary/10 bg-primary/5 text-primary text-sm font-bold focus:outline-none focus:border-primary/30 disabled:opacity-60"
                                        >
                                            {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                        </select>
                                    </div>
                                )}

                                {/* Customer Name */}
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Nama Pelanggan *</label>
                                    <input
                                        className="w-full h-11 px-4 rounded-xl border-2 border-primary/10 bg-primary/5 text-primary text-sm font-medium focus:outline-none focus:border-primary/30"
                                        placeholder="Nama pemesan"
                                        autoCapitalize="words"
                                        list="customer-names"
                                        value={form.customer_name}
                                        onChange={e => setForm(f => ({ ...f, customer_name: toTitleCase(e.target.value) }))}
                                    />
                                    <datalist id="customer-names">
                                        {Array.from(new Set(orders.map(o => o.customer_name ? toTitleCase(o.customer_name.trim()) : ''))).filter(Boolean).sort().map(name => (
                                            <option key={name} value={name} />
                                        ))}
                                    </datalist>
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase text-primary/60 tracking-wider">Nomor WhatsApp *</label>
                                    <input
                                        type="tel"
                                        className="w-full h-11 px-4 rounded-xl border-2 border-primary/10 bg-primary/5 text-primary text-sm font-medium focus:outline-none focus:border-primary/30 disabled:opacity-60"
                                        placeholder="0812xxxx"
                                        disabled={!!editingOrder}
                                        value={form.customer_phone}
                                        onChange={e => setForm(f => ({ ...f, customer_phone: e.target.value.replace(/[^0-9]/g, '') }))}
                                    />
                                    {editingOrder && <p className="text-[11px] text-primary/50">Nomor tidak bisa diubah setelah order dibuat.</p>}
                                </div>

                                {/* Pickup Date & Time */}
                                <div className="flex gap-3">
                                    <div className="flex-1 space-y-1.5 flex flex-col">
                                        <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Tanggal Pengambilan *</label>
                                        <div className="flex-1 min-h-[44px]">
                                            <DatePicker
                                                selected={form.pickup_date ? new Date(`${form.pickup_date}T00:00:00`) : null}
                                                onChange={(date: Date | null) => {
                                                    if (date) {
                                                        const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
                                                        setForm(f => ({ ...f, pickup_date: local.toISOString().split('T')[0] }));
                                                    }
                                                }}
                                                filterDate={filterPassedDates}
                                                dateFormat="dd/MM/yyyy"
                                                className="w-full h-11 px-4 rounded-xl border-2 border-primary/10 bg-primary/5 text-primary text-sm font-medium focus:outline-none focus:border-primary/30"
                                                placeholderText="Pilih Tanggal"
                                            />
                                        </div>
                                    </div>
                                    <div className="w-36 space-y-1.5 flex flex-col relative">
                                        <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Waktu Pengambilan *</label>

                                        {/* Custom Time Selector Button */}
                                        <button
                                            type="button"
                                            onClick={() => setShowTimePicker(!showTimePicker)}
                                            className="w-full h-11 px-4 flex items-center justify-center gap-1 rounded-xl border-2 border-primary/10 bg-primary/5 hover:bg-primary/10 transition-colors text-primary text-sm font-extrabold focus:outline-none focus:border-primary/30"
                                        >
                                            <span>{form.pickup_time.split(':')[0] || '--'}</span>
                                            <span className="opacity-50">:</span>
                                            <span>{form.pickup_time.split(':')[1] || '--'}</span>
                                            <LuChevronDown className={`ml-auto transition-transform ${showTimePicker ? 'rotate-180' : ''}`} />
                                        </button>

                                        {/* Custom Floating Dropdown */}
                                        {showTimePicker && (
                                            <>
                                                <div className="fixed inset-0 z-10" onClick={() => setShowTimePicker(false)}></div>
                                                <div className="absolute top-[calc(100%+8px)] right-0 w-48 bg-white rounded-2xl shadow-2xl border-2 border-primary/5 z-20 flex overflow-hidden animate-in zoom-in-95 duration-200">

                                                    {/* Hours Column */}
                                                    <div className="flex-1 border-r border-primary/5 max-h-56 overflow-y-auto no-scrollbar">
                                                        <div className="sticky top-0 bg-white/90 backdrop-blur pb-2 pt-3 px-3">
                                                            <div className="text-[10px] font-black uppercase tracking-widest text-primary/40 text-center">Jam</div>
                                                        </div>
                                                        <div className="p-1.5 space-y-0.5">
                                                            {/* Hours = the store's active hourly slots, or every opening hour when none are configured. */}
                                                            {pickupHourOptions(availableHours, formStore).map(hDisplay => {
                                                                const hStr = `${hDisplay}:00`;
                                                                const isSelected = form.pickup_time.split(':')[0] === hDisplay;
                                                                const isAvail = getIsHourAvailable(hStr);

                                                                return (
                                                                    <button
                                                                        key={hDisplay}
                                                                        type="button"
                                                                        disabled={!isAvail}
                                                                        onClick={() => {
                                                                            setForm(f => ({ ...f, pickup_time: withPickupHour(hDisplay, f.pickup_time, formStore) }));
                                                                        }}
                                                                        className={`w-full py-2.5 rounded-xl text-sm font-bold transition-all ${!isAvail
                                                                            ? 'opacity-30 cursor-not-allowed bg-black/5 text-primary/40'
                                                                            : isSelected
                                                                                ? 'bg-primary text-brand-yellow scale-[1.02] shadow-md'
                                                                                : 'text-primary/70 hover:bg-primary/5 hover:text-primary'
                                                                            }`}
                                                                    >
                                                                        {hDisplay}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>

                                                    {/* Minutes Column */}
                                                    <div className="flex-1 max-h-56 overflow-y-auto no-scrollbar">
                                                        <div className="sticky top-0 bg-white/90 backdrop-blur pb-2 pt-3 px-3">
                                                            <div className="text-[10px] font-black uppercase tracking-widest text-primary/40 text-center">Menit</div>
                                                        </div>
                                                        <div className="p-1.5 space-y-0.5">
                                                            {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'].map(m => {
                                                                const isSelected = form.pickup_time.split(':')[1] === m;
                                                                const hh = form.pickup_time.split(':')[0];
                                                                const isAvail = !hh || isPickupMinuteAllowed(hh, m, formStore);
                                                                return (
                                                                    <button
                                                                        key={m}
                                                                        type="button"
                                                                        disabled={!isAvail}
                                                                        onClick={() => {
                                                                            if (!hh) return; // pick an hour first
                                                                            setForm(f => ({ ...f, pickup_time: `${hh}:${m}` }));
                                                                        }}
                                                                        className={`w-full py-2.5 rounded-xl text-sm font-bold transition-all ${!isAvail
                                                                            ? 'opacity-30 cursor-not-allowed bg-black/5 text-primary/40'
                                                                            : isSelected
                                                                            ? 'bg-primary text-brand-yellow scale-[1.02] shadow-md'
                                                                            : 'text-primary/70 hover:bg-primary/5 hover:text-primary'
                                                                            }`}
                                                                    >
                                                                        {m}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                </div>

                                {/* Pesanan */}
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Pesanan *</label>
                                        <button
                                            onClick={() => setForm(f => ({ ...f, pesanan: [...f.pesanan, emptyItem()] }))}
                                            className="flex items-center gap-1 text-[10px] font-black text-primary bg-primary/10 px-3 py-1.5 rounded-full hover:bg-primary/20 transition-colors"
                                        >
                                            <LuPlus className="text-xs" /> Tambah Item
                                        </button>
                                    </div>
                                    {form.pesanan.map((item, idx) => (
                                        <div key={idx} className="bg-primary/5 rounded-2xl p-4 space-y-3">
                                            <div className="flex flex-col gap-4">
                                                <div className="flex justify-between items-center pb-2 border-b border-primary/5">
                                                    <span className="text-[11px] font-black uppercase text-primary/60 tracking-widest">Item {idx + 1}</span>
                                                    {form.pesanan.length > 1 && (
                                                        <button
                                                            onClick={() => setForm(f => ({ ...f, pesanan: f.pesanan.filter((_, i) => i !== idx) }))}
                                                            className="text-[10px] font-bold text-red-500 bg-red-50 px-2.5 py-1 rounded-lg hover:bg-red-100 transition-colors flex items-center gap-1"
                                                        >
                                                            <LuTrash2 /> Hapus Item
                                                        </button>
                                                    )}
                                                </div>

                                                {/* Box Type Cards and Qty */}
                                                <div className="flex items-center gap-3">
                                                    <div className="flex gap-2 overflow-x-auto no-scrollbar flex-1">
                                                        {BOX_TYPES.filter(bt => menus.some(m => m.name === bt && m.is_active !== false && (m.store_ids ?? []).includes(form.store_id ?? -1))).map(bt => {
                                                            const isSelected = item.box_type === bt;
                                                            const priceStr = priceRangeLabel(variants.filter((v: { is_active: boolean }) => v.is_active), form.store_id, bt) ?? 'Belum ada harga';

                                                            let Icon = LuLayoutGrid;
                                                            if (bt === 'HALF') Icon = LuLayoutTemplate;

                                                            return (
                                                                <button
                                                                    key={bt}
                                                                    onClick={() => {
                                                                        setForm(f => ({
                                                                            ...f,
                                                                            pesanan: f.pesanan.map((p, i) => {
                                                                                if (i !== idx) return p;
                                                                                const newP = { ...p, box_type: bt };
                                                                                // Switching to HALF keeps only the first of several mixed flavors.
                                                                                const chosen = selectedVariants(p, variants);
                                                                                if (bt === 'HALF' && chosen.length > 1) {
                                                                                    return { ...newP, ...buildSelection(chosen.slice(0, 1)) };
                                                                                }
                                                                                return newP;
                                                                            })
                                                                        }));
                                                                    }}
                                                                    className={`flex-1 min-w-[65px] rounded-xl p-2.5 flex flex-col items-center relative transition-all shadow-sm border-2 ${isSelected
                                                                        ? 'bg-white border-blue-600'
                                                                        : 'bg-white/50 border-primary/10 opacity-70 hover:opacity-100'
                                                                        }`}
                                                                >
                                                                    {isSelected && (
                                                                        <div className="absolute -top-1.5 -right-1.5 bg-blue-600 rounded-full h-4 w-4 flex items-center justify-center shadow-sm">
                                                                            <LuCheck className="text-[10px] text-white stroke-[3]" />
                                                                        </div>
                                                                    )}
                                                                    <Icon className={`text-[22px] mb-1.5 ${isSelected ? 'text-primary' : 'text-primary/40'}`} />
                                                                    <span className={`text-[10px] font-black uppercase tracking-tight leading-none ${isSelected ? 'text-primary' : 'text-primary/60'}`}>
                                                                        {bt}
                                                                    </span>
                                                                    <span className={`text-[9px] font-medium leading-none mt-1 ${isSelected ? 'text-primary/70' : 'text-primary/40'}`}>
                                                                        {priceStr}
                                                                    </span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>

                                                    {/* Qty Controls */}
                                                    <div className="flex items-center gap-1.5 bg-white rounded-xl border-2 border-primary/10 px-1 py-1 shadow-sm shrink-0">
                                                        <button onClick={() => setForm(f => ({ ...f, pesanan: f.pesanan.map((p, i) => i === idx ? { ...p, qty: Math.max(1, p.qty - 1) } : p) }))} className="text-primary font-black text-sm w-7 h-9 flex items-center justify-center hover:bg-black/5 rounded-lg transition-colors">−</button>
                                                        <span className="text-[13px] font-black text-primary min-w-[16px] text-center">{item.qty}</span>
                                                        <button onClick={() => setForm(f => ({ ...f, pesanan: f.pesanan.map((p, i) => i === idx ? { ...p, qty: p.qty + 1 } : p) }))} className="text-primary font-black text-sm w-7 h-9 flex items-center justify-center hover:bg-black/5 rounded-lg transition-colors">+</button>
                                                    </div>
                                                </div>
                                            </div>
                                            {/* Item name as Checkboxes (Max 2 for FULL) */}
                                            <div className="pt-2">
                                                <label className="text-[10px] font-black uppercase tracking-wider text-primary/60 block mb-2">
                                                    Pilih Rasa (Max {maxFlavorsFor(menus, item.box_type)} Varian)
                                                </label>
                                                <div className="grid grid-cols-2 lg:grid-cols-2 gap-2">
                                                    <FlavorPicker
                                                            name={item.name}
                                                            variantIds={item.variant_ids}
                                                            variants={variants}
                                                            maxFlavors={maxFlavorsFor(menus, item.box_type)}
                                                            storeId={form.store_id}
                                                            boxType={item.box_type}
                                                            onChange={sel => setForm(f => ({ ...f, pesanan: f.pesanan.map((p, i) => i === idx ? { ...p, ...sel } : p) }))}
                                                            showImages={false}
                                                            radiusClass="rounded-lg"
                                                        />
                                                </div>
                                                {!item.name && (
                                                    <p className="text-[10px] text-red-500 font-bold mt-2">* Silahkan pilih minimal 1 rasa</p>
                                                )}
                                                {item.name && (() => {
                                                    const price = boxPrice(variants, item.variant_ids ?? [], form.store_id, item.box_type);
                                                    return (
                                                        <p className="text-[11px] font-bold text-primary/60 mt-2">
                                                            {price === null ? 'Ada rasa tanpa harga di store ini' : `${item.qty} × Rp ${price.toLocaleString('id-ID')} = Rp ${(price * item.qty).toLocaleString('id-ID')}`}
                                                        </p>
                                                    );
                                                })()}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {/* Payment Method */}
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Metode Pembayaran</label>
                                    <div className="relative">
                                        <select
                                            value={form.payment_method}
                                            onChange={e => setForm(f => ({ ...f, payment_method: e.target.value as typeof form.payment_method }))}
                                            className="w-full h-11 px-4 pr-10 rounded-xl border-2 border-primary/10 bg-primary/5 text-primary text-sm font-medium focus:outline-none focus:border-primary/30 appearance-none"
                                        >
                                            <option value="">Pilih metode pembayaran...</option>
                                            <option value="TRANSFER">Transfer</option>
                                            {(!dokuEnabled || form.payment_method === 'QRIS') && <option value="QRIS">QRIS</option>}
                                            {(dokuEnabled || form.payment_method === 'DOKU') && <option value="DOKU">QRIS (DOKU)</option>}
                                            {(editingOrder?.delivery_method !== 'store_delivery' || form.payment_method === 'CASH') && <option value="CASH">Cash</option>}
                                        </select>
                                        <LuChevronDown className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-primary/40" />
                                    </div>
                                </div>

                                {/* Note */}
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Catatan (opsional)</label>
                                    <textarea
                                        rows={2}
                                        className="w-full px-4 py-3 rounded-xl border-2 border-primary/10 bg-primary/5 text-primary text-sm font-medium focus:outline-none focus:border-primary/30 resize-none"
                                        placeholder="Tambahan info..."
                                        value={form.note}
                                        onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
                                    />
                                </div>
                            </div>

                            {/* Submit */}
                            <div className="px-5 py-4 border-t border-primary/10">
                                <button
                                    onClick={submitOrder}
                                    disabled={submitting}
                                    className="w-full h-13 bg-primary text-brand-yellow font-extrabold text-sm rounded-2xl shadow-lg active:scale-[0.98] transition-transform disabled:opacity-50 py-3"
                                >
                                    {submitting ? (editingOrder ? 'Menyimpan...' : 'Menyimpan...') : (editingOrder ? 'Simpan Perubahan' : 'Simpan Order')}
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Image Preview Modal */}
            {selectedImage && (
                <div
                    className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200"
                    onClick={() => setSelectedImage(null)}
                >
                    <div className="relative max-w-full max-h-full">
                        <button
                            onClick={() => setSelectedImage(null)}
                            className="absolute -top-12 right-0 sm:-right-12 w-10 h-10 bg-white/20 hover:bg-white/40 backdrop-blur-md rounded-full flex items-center justify-center text-white transition-colors"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                        </button>
                        <img
                            src={selectedImage}
                            alt="Preview Bukti Transfer"
                            className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl"
                            onClick={e => e.stopPropagation()}
                        />
                    </div>
                </div>
            )}

            {/* WhatsApp Modal */}
            {waModalOpen && waOrder && (
                <div className="fixed inset-0 z-[100] flex flex-col justify-end sm:justify-center items-center bg-black/40 backdrop-blur-sm sm:p-4 animate-in fade-in duration-200" onClick={() => setWaModalOpen(false)}>
                    <div className="bg-[#fcfaf2] w-full sm:max-w-md rounded-t-[32px] sm:rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in slide-in-from-bottom-full sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-300" onClick={e => e.stopPropagation()}>
                        {/* Header */}
                        <div className="flex justify-between items-center px-6 py-5 border-b border-primary/10">
                            <h2 className="font-extrabold text-primary text-xl tracking-tight">Kirim WhatsApp</h2>
                            <button onClick={() => setWaModalOpen(false)} className="w-8 h-8 rounded-full bg-primary/5 hover:bg-primary/10 flex items-center justify-center text-primary/60 outline-none transition-colors">
                                <LuX className="text-lg" />
                            </button>
                        </div>
                        {/* Body */}
                        <div className="p-6 flex flex-col gap-4 overflow-y-auto">
                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Penerima</label>
                                <div className="px-4 py-3 rounded-xl border border-primary/10 bg-primary/5 text-primary text-sm font-bold flex items-center justify-between">
                                    <span>{waOrder.customer_name}</span>
                                    <span className="text-brand-yellow/80">{waOrder.customer_phone}</span>
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-[10px] font-black uppercase tracking-wider text-primary/60">Pesan</label>
                                <textarea
                                    className="w-full px-4 py-3 rounded-xl border-2 border-primary/10 bg-white text-primary text-sm font-medium focus:outline-none focus:border-green-500 transition-colors resize-none"
                                    rows={8}
                                    value={waMessage}
                                    onChange={e => setWaMessage(e.target.value)}
                                />
                            </div>
                        </div>
                        {/* Footer */}
                        <div className="px-6 py-5 border-t border-primary/10 bg-white">
                            <button
                                onClick={sendWAMessage}
                                disabled={sendingWa || !waMessage.trim()}
                                className="w-full flex items-center justify-center gap-2 h-14 bg-green-500 text-white font-extrabold text-sm rounded-2xl shadow-lg shadow-green-500/30 active:scale-[0.98] transition-transform disabled:opacity-50"
                            >
                                <LuSend className="text-lg" />
                                {sendingWa ? 'Mengirim...' : 'Kirim Pesan WA'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
