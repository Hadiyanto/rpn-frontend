'use client';

import { useState, useEffect } from 'react';
import Sidebar from '@/components/Sidebar';
import { LuPlus, LuHistory, LuPackage, LuPencil, LuTrash2, LuPackagePlus, LuClipboardCheck, LuChevronRight, LuEllipsisVertical } from 'react-icons/lu';
import PageHeader from '@/components/PageHeader';
import StoreSwitcher from '@/components/StoreSwitcher';
import { MdClose } from 'react-icons/md';
import { useUserRole } from '@/hooks/useUserRole';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/useToast';
import Toast from '@/components/Toast';
import { fetchJson } from '@/utils/fetchJson';
import { dateTimeLocalToISO, toDateTimeLocal } from '@/utils/datetime';
import { API_URL } from '@/utils/config';

// Weight/volume units are bought in bulk ("Rp 700.000 for 5000 g"); anything else (pcs, …) is
// counted and priced per unit directly.
const MEASURED_UNITS = ['gram', 'g', 'gr', 'kg', 'ml', 'liter', 'l'];
const isCountUnit = (unit: string | null | undefined) => !!unit && !MEASURED_UNITS.includes(unit.trim().toLowerCase());

export default function StockPage() {
    const [isSidebarOpen, setSidebarOpen] = useState(false);
    const userRoleData = useUserRole('stock');
    const router = useRouter();

    const [stocks, setStocks] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    // Stock is per store: every store keeps its own physical inventory.
    const [stores, setStores] = useState<{ id: number; name: string }[]>([]);
    const [activeStoreId, setActiveStoreId] = useState<number | null>(null);

    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [newItemName, setNewItemName] = useState('');
    const [newItemUnit, setNewItemUnit] = useState('gram');
    const [newItemQty, setNewItemQty] = useState('');
    // Purchase price: "Rp {priceTotal} for {priceAmount} {unit}" → price per unit (HPP).
    const [priceTotal, setPriceTotal] = useState('');
    const [priceAmount, setPriceAmount] = useState('');
    const [currentPricePerUnit, setCurrentPricePerUnit] = useState<number | null>(null);
    // null = creating a new item; otherwise the id of the item being edited.
    const [editingStockId, setEditingStockId] = useState<number | null>(null);
    // Ingredient names known in any store, offered as a dropdown when adding an item.
    const [knownItems, setKnownItems] = useState<{ item_name: string; unit: string | null }[]>([]);
    // true = typing a name that isn't in the dropdown yet.
    const [customName, setCustomName] = useState(false);

    // Action sheet of one item: stock-in, physical count, history, edit.
    const [actionStock, setActionStock] = useState<(typeof stocks)[number] | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedStock, setSelectedStock] = useState<any>(null);
    const [qtyChange, setQtyChange] = useState('');
    const [isIncrement, setIsIncrement] = useState(true); // Default: stock-in
    const [totalPrice, setTotalPrice] = useState('');
    // When the movement (or the initial stock) happened; empty = now. An earlier date re-runs the
    // item's history on the server, so later balances and order costs follow.
    const [movementDate, setMovementDate] = useState('');

    // A save is running: its button stays off, a double click would book the movement twice.
    const [saving, setSaving] = useState(false);

    const { toast, showToast, hideToast } = useToast();

    const fetchStocks = async (storeId: number | null = activeStoreId) => {
        if (!storeId) return;
        setLoading(true);
        try {
            const json = await fetchJson(`${API_URL}/api/stocks?store_id=${storeId}`);
            if (json.status === 'ok') {
                setStocks(json.data);
            }
        } catch (e) {
            console.error(e);
            showToast('❌ Error', 'Gagal memuat data stok', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchJson(`${API_URL}/api/stores`)
            .then(json => {
                if (json.status === 'ok') {
                    setStores(json.data);
                    if (json.data.length > 0) setActiveStoreId(json.data[0].id);
                    else setLoading(false);
                }
            })
            .catch(err => {
                console.error(err);
                setLoading(false);
                showToast('❌ Error', 'Gagal memuat daftar store', 'error');
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (activeStoreId) fetchStocks(activeStoreId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeStoreId]);

    const closeItemModal = () => {
        setIsCreateOpen(false);
        setEditingStockId(null);
        setNewItemName('');
        setNewItemUnit('gram');
        setNewItemQty('');
        setPriceTotal('');
        setPriceAmount('');
        setCurrentPricePerUnit(null);
        setCustomName(false);
        setMovementDate('');
    };

    // Counted items (pcs) are priced per unit directly; weights/volumes as "Rp total for N units".
    const perUnitPricing = isCountUnit(newItemUnit);
    // Amount defaults to the initial stock when creating ("bought 5000 g for Rp 700.000").
    const effectivePriceAmount = priceAmount.trim() || (!editingStockId ? newItemQty.trim() : '');
    const computedPricePerUnit = (() => {
        const total = parseFloat(priceTotal);
        if (perUnitPricing) return total >= 0 ? total : null;
        const amount = parseFloat(effectivePriceAmount);
        return total >= 0 && amount > 0 ? total / amount : null;
    })();
    const formatPerUnit = (n: number) => `Rp ${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;

    const openCreateItem = () => {
        closeItemModal();
        setIsCreateOpen(true);
        fetchJson(`${API_URL}/api/stocks`)
            .then(json => setKnownItems(json.data ?? []))
            .catch(() => setKnownItems([]));
    };

    // Names from every store, minus the ones this store already has.
    const nameOptions = (() => {
        const taken = new Set(stocks.map(s => String(s.item_name).trim().toLowerCase()));
        const seen = new Map<string, { item_name: string; unit: string | null }>();
        for (const item of knownItems) {
            const key = item.item_name.trim().toLowerCase();
            if (!taken.has(key) && !seen.has(key)) seen.set(key, item);
        }
        return [...seen.values()].sort((a, b) => a.item_name.localeCompare(b.item_name, 'id'));
    })();
    const NEW_NAME = '__new__';

    const pickName = (value: string) => {
        if (value === NEW_NAME) {
            setCustomName(true);
            setNewItemName('');
            return;
        }
        const item = nameOptions.find(o => o.item_name === value);
        setNewItemName(value);
        if (item?.unit) setNewItemUnit(item.unit);
    };

    const openEditItem = (stock: { id: number; item_name?: string; unit?: string | null; price_per_unit?: number | null }) => {
        setEditingStockId(stock.id);
        setNewItemName(stock.item_name ?? '');
        setNewItemUnit(stock.unit ?? 'gram');
        setNewItemQty('');
        setPriceTotal('');
        setPriceAmount('');
        setCurrentPricePerUnit(stock.price_per_unit ?? null);
        setIsCreateOpen(true);
    };

    const handleCreateStock = async () => {
        if (!activeStoreId || !newItemName.trim() || !newItemUnit.trim()) {
            showToast('⚠️ Peringatan', 'Nama bahan dan satuan wajib diisi.', 'error');
            return;
        }
        if (priceTotal.trim() && computedPricePerUnit === null) {
            showToast('⚠️ Peringatan', `Isi juga jumlah (${newItemUnit}) yang didapat dari harga tersebut.`, 'error');
            return;
        }
        setSaving(true);
        try {
            const json = editingStockId
                ? await fetchJson(`${API_URL}/api/stocks/${editingStockId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        item_name: newItemName.trim(),
                        unit: newItemUnit.trim(),
                        // Only sent when a new purchase price was entered; otherwise the stored one stays.
                        ...(computedPricePerUnit !== null ? { price_per_unit: computedPricePerUnit } : {}),
                    }),
                })
                : await fetchJson(`${API_URL}/api/stocks`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        item_name: newItemName.trim(),
                        unit: newItemUnit.trim(),
                        store_id: activeStoreId,
                        qty: newItemQty ? parseFloat(newItemQty) : 0,
                        price_per_unit: computedPricePerUnit,
                        created_at: dateTimeLocalToISO(movementDate),
                    }),
                });
            if (json.status === 'ok') {
                showToast('✅ Berhasil', editingStockId ? 'Bahan diperbarui' : 'Bahan ditambahkan', 'success');
                closeItemModal();
                fetchStocks();
            }
        } catch (e) {
            showToast('❌ Gagal', e instanceof Error ? e.message : 'Gagal menyimpan bahan', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteStock = async () => {
        if (!editingStockId) return;
        if (!confirm(`Hapus bahan "${newItemName}" beserta riwayat stoknya?`)) return;
        setSaving(true);
        try {
            await fetchJson(`${API_URL}/api/stocks/${editingStockId}`, { method: 'DELETE' });
            showToast('✅ Berhasil', 'Bahan dihapus', 'success');
            closeItemModal();
            fetchStocks();
        } catch (e) {
            showToast('❌ Gagal', e instanceof Error ? e.message : 'Gagal menghapus bahan', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleAdjustStock = async () => {
        if (!selectedStock || !qtyChange) {
            showToast('⚠️ Peringatan', 'Harap isi jumlah perubahan stok.', 'error');
            return;
        }

        const inputQty = parseFloat(qtyChange);
        if (isNaN(inputQty) || inputQty < 0) {
            showToast('⚠️ Peringatan', 'Harap masukkan jumlah yang valid.', 'error');
            return;
        }

        // Jika Unchecked (isIncrement = false): Mode Sisa Stok (Target)
        // Jika Checked (isIncrement = true): Mode Tambah Stok (Delta)
        const type = isIncrement ? 'IN' : (inputQty < Number(selectedStock.qty) ? 'OUT' : 'IN');

        await executeAdjustment(
            selectedStock.id,
            inputQty,
            type,
            isIncrement ? 'Stok masuk' : 'Penyesuaian stok fisik',
            !isIncrement, // is_target = true jika mode Sisa Stok (unchecked)
            // Purchase price only applies to stock-in (averaged into the HPP price per unit).
            // Counted items are entered per unit, so send price × qty as the total.
            isIncrement && totalPrice.trim()
                ? (isCountUnit(selectedStock.unit) ? parseFloat(totalPrice) * inputQty : parseFloat(totalPrice))
                : null
        );
    };

    const executeAdjustment = async (stock_id: number, qty_change: number, type: string, n: string, is_target: boolean = false, total_price: number | null = null) => {
        setSaving(true);
        try {
            const json = await fetchJson(`${API_URL}/api/stocks/adjust`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    stock_id,
                    qty_change,
                    type,
                    is_target,
                    notes: n,
                    total_price,
                    created_at: dateTimeLocalToISO(movementDate),
                }),
            });
            if (json.status === 'ok') {
                showToast('✅ Berhasil', 'Stok berhasil diperbarui', 'success');
                setIsModalOpen(false);
                setQtyChange('');
                setTotalPrice('');
                setMovementDate('');
                fetchStocks();
            } else {
                showToast('❌ Gagal', json.message || 'Gagal update stok', 'error');
            }
        } catch (e) {
            console.error(e);
            showToast('❌ Error', e instanceof Error ? e.message : 'Terjadi kesalahan sistem', 'error');
        } finally {
            setSaving(false);
        }
    };

    // increment = stock-in (add qty + purchase price); false = physical count (enter what's left).
    const openAdjustModal = (stock: any, increment: boolean) => {
        setActionStock(null);
        setSelectedStock(stock);
        setQtyChange('');
        setIsIncrement(increment);
        setTotalPrice('');
        setMovementDate('');
        setIsModalOpen(true);
    };

    return (
        <div className="bg-brand-white font-display text-primary min-h-screen">
            <Sidebar
                open={isSidebarOpen}
                onClose={() => setSidebarOpen(false)}
                allowedPages={userRoleData.allowedPages}
                userEmail={userRoleData.email}
                userRole={userRoleData.role}
            />

            <PageHeader
                title="Stok Barang"
                subtitle="Kelola inventaris dan stok harian per store"
                icon={<LuPackage />}
                onMenu={() => setSidebarOpen(true)}
                action={
                    <button
                        onClick={openCreateItem}
                        disabled={!activeStoreId}
                        className="h-10 px-3.5 inline-flex items-center gap-1.5 bg-primary text-brand-yellow font-bold text-sm rounded-xl hover:opacity-90 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                        <LuPlus size={16} /> Bahan
                    </button>
                }
            >
                {/* Stock is per store */}
                <StoreSwitcher stores={stores} value={activeStoreId} onChange={setActiveStoreId} />
            </PageHeader>

            {/* Create Stock Item Modal */}
            {isCreateOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-primary/40 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl w-full max-w-sm p-5 shadow-2xl space-y-4">
                        <div className="flex items-center justify-between">
                            <h2 className="text-lg font-extrabold text-primary">{editingStockId ? 'Edit Bahan' : 'Tambah Bahan'}</h2>
                            <button onClick={closeItemModal} className="p-2 rounded-xl hover:bg-black/5">
                                <MdClose className="text-xl text-primary" />
                            </button>
                        </div>
                        <p className="text-xs font-bold text-primary/50">Store: {stores.find(s => s.id === activeStoreId)?.name}</p>
                        <div className="space-y-1.5">
                            <label className="text-[10px] font-black uppercase text-primary/60">Nama Bahan</label>
                            {editingStockId || customName || nameOptions.length === 0 ? (
                                <>
                                    <input
                                        value={newItemName}
                                        onChange={e => setNewItemName(e.target.value)}
                                        placeholder="mis. Tepung Terigu"
                                        autoFocus={customName}
                                        className="w-full h-10 px-3 rounded-xl border border-primary/10 bg-primary/5 text-sm font-bold text-primary focus:outline-none"
                                    />
                                    {!editingStockId && customName && nameOptions.length > 0 && (
                                        <button type="button" onClick={() => { setCustomName(false); setNewItemName(''); }} className="text-[11px] font-bold text-primary/60 hover:text-primary underline">
                                            Pilih dari daftar bahan
                                        </button>
                                    )}
                                </>
                            ) : (
                                <select
                                    value={newItemName}
                                    onChange={e => pickName(e.target.value)}
                                    className="w-full h-10 px-3 rounded-xl border border-primary/10 bg-primary/5 text-sm font-bold text-primary focus:outline-none"
                                >
                                    <option value="" disabled>Pilih bahan…</option>
                                    {nameOptions.map(o => (
                                        <option key={o.item_name} value={o.item_name}>{o.item_name}</option>
                                    ))}
                                    <option value={NEW_NAME}>+ Bahan lain (belum ada di daftar)</option>
                                </select>
                            )}
                        </div>
                        <div className="flex gap-3">
                            <div className="flex-1 space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-primary/60">Satuan</label>
                                <select
                                    value={newItemUnit}
                                    onChange={e => setNewItemUnit(e.target.value)}
                                    className="w-full h-10 px-3 rounded-xl border border-primary/10 bg-primary/5 text-sm font-bold text-primary focus:outline-none"
                                >
                                    <option value="gram">gram</option>
                                    <option value="ml">ml</option>
                                    <option value="pcs">pcs</option>
                                    <option value="kg">kg</option>
                                    <option value="liter">liter</option>
                                </select>
                            </div>
                            {!editingStockId && (
                            <div className="flex-1 space-y-1.5">
                                <label className="text-[10px] font-black uppercase text-primary/60">Input Stok</label>
                                <input
                                    type="number"
                                    value={newItemQty}
                                    onChange={e => setNewItemQty(e.target.value)}
                                    placeholder="0"
                                    className="w-full h-10 px-3 rounded-xl border border-primary/10 bg-primary/5 text-sm font-bold text-primary focus:outline-none"
                                />
                            </div>
                            )}
                        </div>
                        {!editingStockId && newItemQty && (
                            <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase text-primary/60 ml-1">Tanggal Stok Awal (Opsional)</label>
                                    <input
                                        type="datetime-local"
                                        value={movementDate}
                                        max={toDateTimeLocal(new Date())}
                                        onChange={e => setMovementDate(e.target.value)}
                                        className="w-full h-12 px-4 rounded-xl border border-gray-200 text-sm font-bold text-primary focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-all"
                                    />
                                    <p className="text-[10px] font-medium text-gray-400 ml-1">Kosongkan = sekarang.</p>
                                </div>
                        )}
                        {/* Purchase price → price per unit, used for HPP */}
                        <div className="space-y-2 rounded-2xl bg-primary/5 p-3">
                            <div className="flex items-baseline justify-between gap-2">
                                <label htmlFor="stock-price-total" className="text-[10px] font-black uppercase text-primary/60">Harga modal {editingStockId ? '' : '(opsional)'}</label>
                                {editingStockId && (
                                    <span className="text-[11px] font-bold text-primary/60">
                                        Sekarang: {currentPricePerUnit != null ? `${formatPerUnit(currentPricePerUnit)}/${newItemUnit}` : 'belum ada'}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-primary/60">Rp</span>
                                <input
                                    id="stock-price-total"
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    value={priceTotal}
                                    onChange={e => setPriceTotal(e.target.value)}
                                    placeholder={perUnitPricing ? '1500' : '700000'}
                                    className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-primary/10 bg-white text-base sm:text-sm font-bold text-primary focus:outline-none"
                                />
                                {perUnitPricing ? (
                                    <span className="text-sm font-bold text-primary/60">/ {newItemUnit}</span>
                                ) : (<>
                                <span className="text-sm font-bold text-primary/60">untuk</span>
                                <input
                                    id="stock-price-amount"
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    value={priceAmount}
                                    onChange={e => setPriceAmount(e.target.value)}
                                    placeholder={!editingStockId && newItemQty ? newItemQty : '5000'}
                                    className="w-24 h-11 px-3 rounded-xl border border-primary/10 bg-white text-base sm:text-sm font-bold text-primary focus:outline-none"
                                />
                                <span className="text-sm font-bold text-primary/60 w-10 truncate">{newItemUnit}</span>
                                </>)}
                            </div>
                            {editingStockId && (
                                <p className="text-[11px] text-primary/50">Mengisi di sini langsung <b>mengganti</b> harga modal (untuk koreksi). Pembelian baru sebaiknya lewat Penyesuaian → Stok Masuk, supaya harga dirata-rata dengan sisa stok.</p>
                            )}
                            <p className="text-[11px] font-semibold text-primary/60">
                                {perUnitPricing
                                    ? `Harga beli per ${newItemUnit}, dipakai untuk menghitung HPP.`
                                    : computedPricePerUnit !== null
                                    ? <>≈ <b className="text-primary">{formatPerUnit(computedPricePerUnit)}</b> / {newItemUnit}. Dipakai untuk menghitung HPP.</>
                                    : !editingStockId && newItemQty
                                        ? `Kosongkan "untuk" kalau harganya untuk jumlah stok yang diinput (${newItemQty} ${newItemUnit}).`
                                        : 'Contoh: Rp 700.000 untuk 5000 gram = Rp 140/gram.'}
                            </p>
                        </div>
                        <p className="text-[10px] font-bold text-primary/50">Hanya bahan bersatuan <b>gram</b> yang bisa dipakai di resep (auto-potong stok & HPP).</p>
                        <button
                            onClick={handleCreateStock}
                            disabled={saving}
                            className="w-full h-11 bg-primary text-brand-yellow font-bold text-sm rounded-xl hover:opacity-90 disabled:opacity-50"
                        >
                            {saving ? 'Menyimpan…' : 'Simpan'}
                        </button>
                        {editingStockId && (
                            <button
                                onClick={handleDeleteStock}
                                disabled={saving}
                                className="w-full h-10 flex items-center justify-center gap-1.5 text-red-600 font-bold text-xs rounded-xl hover:bg-red-50 disabled:opacity-50"
                            >
                                <LuTrash2 /> Hapus Bahan
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Content */}
            <div className="p-3 pb-24 space-y-2">
                {loading ? (
                    <div className="animate-pulse space-y-2">
                        {[1, 2, 3, 4, 5].map((i) => (
                            <div key={i} className="h-16 bg-white/50 rounded-xl"></div>
                        ))}
                    </div>
                ) : stocks.length === 0 ? (
                    <div className="text-center py-10 bg-white rounded-2xl shadow-sm mx-2">
                        <LuPackage className="mx-auto text-4xl text-primary/20 mb-2" />
                        <p className="text-sm font-medium text-primary/50">Belum ada barang di sistem.</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {stocks.map((stock) => (
                            <div
                                key={stock.id}
                                className="bg-white rounded-xl p-3 shadow-sm flex items-center justify-between hover:shadow-md transition-shadow"
                            >
                                <div
                                    className="flex-1 min-w-0 cursor-pointer pr-2"
                                    onClick={() => setActionStock(stock)}
                                >
                                    <h3 className="font-bold text-sm text-primary truncate leading-tight">
                                        {stock.item_name}
                                    </h3>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                        <span className="text-sm font-black text-primary">{stock.qty}</span>
                                        <span className="text-[10px] font-bold text-primary/50 uppercase">
                                            {stock.unit}
                                        </span>
                                        {stock.price_per_unit != null ? (
                                            <span className="text-[10px] font-bold text-primary/40 ml-1">
                                                · Rp {Number(stock.price_per_unit).toLocaleString('id-ID', { maximumFractionDigits: 2 })}/{stock.unit}
                                            </span>
                                        ) : (
                                            <button type="button" onClick={e => { e.stopPropagation(); openEditItem(stock); }}
                                                className="ml-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                                                Belum ada harga
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <button
                                    onClick={() => setActionStock(stock)}
                                    className="px-3 py-2 bg-brand-yellow/30 hover:bg-brand-yellow/50 text-primary font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5"
                                >
                                    Atur <LuEllipsisVertical size={14} />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Item action sheet */}
            {actionStock && (
                <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-primary/40 backdrop-blur-sm animate-in fade-in duration-200"
                    onClick={() => setActionStock(null)}>
                    <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-sm shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200 pb-[env(safe-area-inset-bottom)]"
                        onClick={e => e.stopPropagation()}>
                        <div className="w-10 h-1 bg-primary/15 rounded-full mx-auto mt-3 sm:hidden" />
                        <div className="px-5 pt-4 pb-3 flex justify-between items-start">
                            <div className="min-w-0">
                                <h3 className="font-extrabold text-lg text-primary truncate">{actionStock.item_name}</h3>
                                <p className="text-xs font-medium text-primary/60">Stok saat ini: <b className="text-primary">{actionStock.qty}</b> {actionStock.unit}</p>
                            </div>
                            <button onClick={() => setActionStock(null)} className="p-2 bg-gray-50 rounded-full text-gray-400 hover:text-gray-600 transition-colors">
                                <MdClose className="text-xl" />
                            </button>
                        </div>
                        <div className="px-3 pb-4 space-y-1">
                            {[
                                { icon: LuPackagePlus, title: 'Stok Masuk', text: 'Tambah stok dari pembelian + harga beli', onClick: () => openAdjustModal(actionStock, true) },
                                { icon: LuClipboardCheck, title: 'Hitung Fisik', text: 'Isi sisa stok sebenarnya (stok opname)', onClick: () => openAdjustModal(actionStock, false) },
                                { icon: LuHistory, title: 'Riwayat Stok', text: 'Lihat stok masuk & keluar', onClick: () => router.push(`/stock/${actionStock.id}/history`) },
                                { icon: LuPencil, title: 'Edit / Hapus Bahan', text: 'Nama, satuan, harga modal', onClick: () => { const st = actionStock; setActionStock(null); openEditItem(st); } },
                            ].map(({ icon: Icon, title, text, onClick }) => (
                                <button key={title} onClick={onClick}
                                    className="w-full flex items-center gap-3 p-3 rounded-2xl text-left hover:bg-primary/5 active:bg-primary/10 transition-colors">
                                    <span className="w-10 h-10 rounded-xl bg-brand-yellow/30 text-primary flex items-center justify-center shrink-0"><Icon size={18} /></span>
                                    <span className="flex-1 min-w-0">
                                        <span className="block text-sm font-extrabold text-primary">{title}</span>
                                        <span className="block text-[11px] font-medium text-primary/50">{text}</span>
                                    </span>
                                    <LuChevronRight className="text-primary/30 shrink-0" />
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Adjust Stock Modal */}
            {isModalOpen && selectedStock && (
                <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-primary/40 backdrop-blur-sm animate-in fade-in duration-200"
                    onClick={() => setIsModalOpen(false)}>
                    <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-sm max-h-[90dvh] overflow-y-auto shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
                        onClick={e => e.stopPropagation()}>
                        <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-brand-yellow/10">
                            <div>
                                <h3 className="font-extrabold text-lg text-primary">{isIncrement ? 'Stok Masuk' : 'Hitung Fisik'}</h3>
                                <p className="text-xs font-medium text-primary/60">{selectedStock.item_name}</p>
                            </div>
                            <button onClick={() => setIsModalOpen(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-gray-600 shadow-sm transition-colors">
                                <MdClose className="text-xl" />
                            </button>
                        </div>
                        <div className="p-5 space-y-4">
                            <div className="flex justify-between items-center p-3 bg-gray-50 rounded-xl border border-gray-100">
                                <span className="text-xs font-bold text-gray-500 uppercase">Stok Saat Ini</span>
                                <span className="text-lg font-black text-primary">{selectedStock.qty} <span className="text-xs font-bold uppercase ml-1 opacity-60">{selectedStock.unit}</span></span>
                            </div>

                            <div className="space-y-4">
                                <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
                                    {[{ inc: true, label: 'Stok Masuk' }, { inc: false, label: 'Hitung Fisik' }].map(o => (
                                        <button key={o.label} type="button" onClick={() => setIsIncrement(o.inc)}
                                            className={`h-9 rounded-lg text-xs font-extrabold transition-colors ${isIncrement === o.inc ? 'bg-white text-primary shadow-sm' : 'text-primary/50'}`}>
                                            {o.label}
                                        </button>
                                    ))}
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase text-primary/60 ml-1">
                                        {isIncrement ? 'Jumlah Tambahan' : 'Stok Tersedia (Sisa)'}
                                    </label>
                                    <input
                                        type="number"
                                        inputMode="decimal"
                                        value={qtyChange}
                                        onChange={e => setQtyChange(e.target.value)}
                                        placeholder={isIncrement ? "0" : selectedStock.qty.toString()}
                                        className="w-full h-12 px-4 rounded-xl border border-gray-200 text-sm font-bold text-primary focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-all placeholder:text-gray-300 placeholder:font-medium"
                                    />
                                    {qtyChange && !isNaN(parseFloat(qtyChange)) && (
                                        <p className="text-xs font-medium text-gray-500 ml-1 mt-1">
                                            Hasil Akhir: <span className={`font-bold ${isIncrement ? 'text-green-600' : (parseFloat(qtyChange) > Number(selectedStock.qty) ? 'text-green-600' : (parseFloat(qtyChange) < Number(selectedStock.qty) ? 'text-red-500' : 'text-primary'))}`}>
                                                {isIncrement ? (Number(selectedStock.qty) + parseFloat(qtyChange)) : parseFloat(qtyChange)}
                                            </span> {selectedStock.unit}
                                            {!isIncrement && parseFloat(qtyChange) !== Number(selectedStock.qty) && (
                                                <span className="text-[10px] ml-2 opacity-60">
                                                    ({parseFloat(qtyChange) - Number(selectedStock.qty) > 0 ? '+' : ''}{parseFloat(qtyChange) - Number(selectedStock.qty)})
                                                </span>
                                            )}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {isIncrement && (
                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase text-primary/60 ml-1">
                                        {isCountUnit(selectedStock.unit) ? `Harga Beli per ${selectedStock.unit} (Opsional)` : 'Total Harga Beli (Opsional)'}
                                    </label>
                                    <input
                                        type="number"
                                        inputMode="decimal"
                                        value={totalPrice}
                                        onChange={e => setTotalPrice(e.target.value)}
                                        placeholder={isCountUnit(selectedStock.unit) ? 'mis. 1500' : 'mis. 700000'}
                                        className="w-full h-12 px-4 rounded-xl border border-gray-200 text-sm font-bold text-primary focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-all placeholder:text-gray-300 placeholder:font-medium"
                                    />
                                    {totalPrice && parseFloat(qtyChange) > 0 && !isNaN(parseFloat(totalPrice)) && (() => {
                                        // Same rule as the backend: average what's on hand with this purchase.
                                        const inQty = parseFloat(qtyChange);
                                        const inCost = isCountUnit(selectedStock.unit) ? parseFloat(totalPrice) : parseFloat(totalPrice) / inQty;
                                        const onHand = Number(selectedStock.qty);
                                        const current = selectedStock.price_per_unit == null ? null : Number(selectedStock.price_per_unit);
                                        const next = current === null || !(onHand > 0) ? inCost : (onHand * current + inQty * inCost) / (onHand + inQty);
                                        const rp = (n: number) => `Rp ${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
                                        return (
                                            <p className="text-xs font-medium text-gray-500 ml-1 space-y-0.5">
                                                {isCountUnit(selectedStock.unit)
                                                    ? <span className="block">Total beli ≈ <b className="text-primary">{rp(inCost * inQty)}</b> untuk {inQty} {selectedStock.unit}</span>
                                                    : <span className="block">Harga beli ini ≈ <b className="text-primary">{rp(inCost)}</b> / {selectedStock.unit}</span>}
                                                <span className="block">
                                                    Harga modal baru (rata-rata): <b className="text-primary">{rp(next)}</b> / {selectedStock.unit}
                                                    {current !== null && onHand > 0 && <> — dari sisa {onHand} {selectedStock.unit} @ {rp(current)}</>}
                                                </span>
                                            </p>
                                        );
                                    })()}
                                </div>
                            )}

                                <div className="space-y-1.5">
                                    <label className="text-[10px] font-black uppercase text-primary/60 ml-1">Tanggal (Opsional)</label>
                                    <input
                                        type="datetime-local"
                                        value={movementDate}
                                        max={toDateTimeLocal(new Date())}
                                        onChange={e => setMovementDate(e.target.value)}
                                        className="w-full h-12 px-4 rounded-xl border border-gray-200 text-sm font-bold text-primary focus:ring-2 focus:ring-primary/10 focus:border-primary outline-none transition-all"
                                    />
                                    <p className="text-[10px] font-medium text-gray-400 ml-1">Kosongkan = sekarang. Tanggal mundur akan menghitung ulang saldo &amp; HPP sesudahnya.</p>
                                </div>

                            <button
                                onClick={handleAdjustStock}
                                disabled={saving}
                                className="w-full h-12 mt-2 bg-primary text-brand-yellow font-extrabold text-sm rounded-xl shadow-lg shadow-primary/20 active:scale-[0.98] transition-all disabled:opacity-50"
                            >
                                {saving ? 'Menyimpan…' : 'Simpan Perubahan'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <Toast toast={toast} onClose={hideToast} />
        </div>
    );
}
