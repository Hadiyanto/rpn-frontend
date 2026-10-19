'use client';

import { useState, useEffect } from 'react';
import Sidebar from '@/components/Sidebar';
import { LuBanknote, LuSettings, LuCalendarSearch, LuWallet } from 'react-icons/lu';
import { MdClose } from 'react-icons/md';
import { useUserRole } from '@/hooks/useUserRole';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/useToast';
import Toast from '@/components/Toast';
import { fetchJson } from '@/utils/fetchJson';
import { API_URL } from '@/utils/config';
import PageHeader from '@/components/PageHeader';
import StoreSwitcher from '@/components/StoreSwitcher';

interface BoxSource { store_id: number; store_name: string; boxes: number }

export default function SalaryPage() {
    const [isSidebarOpen, setSidebarOpen] = useState(false);
    const userRoleData = useUserRole('salary');
    const router = useRouter();

    const [salaries, setSalaries] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [previewing, setPreviewing] = useState(false);
    const [previewData, setPreviewData] = useState<any>(null);
    const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);

    // Default selected date for generation is today
    const [selectedDate, setSelectedDate] = useState<Date>(new Date());
    const { toast, showToast, hideToast } = useToast();

    // Salary is per store: each store has its own tiers, history and expense entries.
    const [stores, setStores] = useState<{ id: number; name: string }[]>([]);
    const [storeId, setStoreId] = useState<number | null>(null);
    // Stores whose sold boxes count towards this store's salary (one team can serve several stores).
    // Tiers and the expense stay those of `storeId`.
    const [boxStoreIds, setBoxStoreIds] = useState<number[]>([]);
    useEffect(() => { setBoxStoreIds(storeId ? [storeId] : []); }, [storeId]);
    useEffect(() => {
        fetchJson(`${API_URL}/api/stores`)
            .then(json => { setStores(json.data); setStoreId(json.data[0]?.id ?? null); })
            .catch(() => showToast('❌ Error', 'Gagal memuat daftar store', 'error'));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const fetchSalaries = async () => {
        if (!storeId) return;
        setLoading(true);
        try {
            const json = await fetchJson(`${API_URL}/api/daily-salary?store_id=${storeId}`);
            if (json.status === 'ok') {
                setSalaries(json.data);
            }
        } catch (e) {
            console.error(e);
            showToast('❌ Error', 'Gagal memuat riwayat gaji', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchSalaries();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storeId]);

    const handlePreviewSalary = async (ids: number[] = boxStoreIds) => {
        setPreviewing(true);
        try {
            // Use Jakarta Time (GMT+7) exactly to avoid timezone overlaps at midnight
            const jakartaFormatter = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Jakarta',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            });
            const dateStr = jakartaFormatter.format(selectedDate); // Output: YYYY-MM-DD

            const json = await fetchJson(`${API_URL}/api/daily-salary/preview`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ date: dateStr, store_id: storeId, box_store_ids: ids })
            });

            if (json.status === 'ok') {
                setPreviewData(json.data);
                setIsPreviewModalOpen(true);
            } else {
                showToast('❌ Gagal', json.message || 'Gagal menghitung gaji', 'error');
            }
        } catch (e) {
            console.error(e);
            showToast('❌ Error', 'Kesalahan server', 'error');
        } finally {
            setPreviewing(false);
        }
    };

    const handleConfirmGenerate = async () => {
        setGenerating(true);
        try {
            const dateStr = previewData.date; // Use the date from preview data to be safe

            const json = await fetchJson(`${API_URL}/api/daily-salary/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    date: dateStr,
                    store_id: previewData.store_id,
                    box_store_ids: (previewData.box_sources ?? []).map((b: BoxSource) => b.store_id),
                })
            });

            if (json.status === 'ok') {
                showToast('✅ Berhasil', Number(previewData.totalSalary) > 0
                    ? `Gaji ${dateStr} disimpan dan dicatat di Pengeluaran (kategori Gaji).`
                    : `Gaji ${dateStr} disimpan (Rp 0, tidak dicatat di Pengeluaran).`, 'success');
                setIsPreviewModalOpen(false);
                setPreviewData(null);
                fetchSalaries();
            } else {
                showToast('❌ Gagal', json.message || 'Gagal menyimpan gaji', 'error');
            }
        } catch (e) {
            console.error(e);
            showToast('❌ Error', 'Kesalahan server', 'error');
        } finally {
            setGenerating(false);
        }
    };

    /** Tick/untick a store for the box total; at least one stays ticked. Re-runs an open preview. */
    const toggleBoxStore = (id: number) => {
        const next = boxStoreIds.includes(id) ? boxStoreIds.filter(x => x !== id) : [...boxStoreIds, id];
        if (next.length === 0) {
            showToast('⚠️ Peringatan', 'Pilih minimal 1 store untuk total box.', 'error');
            return;
        }
        setBoxStoreIds(next);
        if (isPreviewModalOpen) handlePreviewSalary(next);
    };

    const storeChecklist = (counts?: BoxSource[]) => (
        <div className="space-y-1.5">
            {stores.map(st => {
                const checked = boxStoreIds.includes(st.id);
                const count = counts?.find(b => b.store_id === st.id)?.boxes;
                return (
                    <label key={st.id} className={`flex items-center gap-3 px-3 py-2 rounded-xl border cursor-pointer transition-colors ${checked ? 'border-primary/30 bg-primary/5' : 'border-primary/10 bg-white'}`}>
                        <input type="checkbox" checked={checked} onChange={() => toggleBoxStore(st.id)} disabled={previewing}
                            className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary" />
                        <span className="flex-1 text-xs font-bold text-primary">
                            {st.name}{st.id === storeId && <span className="ml-1 text-[10px] font-semibold text-primary/40">(store gaji)</span>}
                        </span>
                        {counts && <span className="text-xs font-black text-primary tabular-nums">{checked && count !== undefined ? `${count} box` : '–'}</span>}
                    </label>
                );
            })}
        </div>
    );

    const formatDate = (isoStr: string) => {
        const d = new Date(isoStr);
        return d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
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

            {/* Header */}
            <PageHeader title="Gaji Karyawan" subtitle="Generate dan riwayat gaji harian per store" icon={<LuBanknote />} onMenu={() => setSidebarOpen(true)}>
                <StoreSwitcher stores={stores} value={storeId} onChange={setStoreId} />
            </PageHeader>

            {/* Content */}
            <div className="p-5 pb-24 space-y-6">

                {/* Generatator Box */}
                <div className="bg-white rounded-3xl p-5 shadow-xl border border-primary/5">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-sm font-extrabold text-primary">Generate Gaji Harian</h2>
                        <button
                            onClick={() => router.push('/config/salary')}
                            className="p-1.5 bg-brand-yellow text-primary rounded-lg hover:bg-brand-yellow/80 hover:shadow-md transition-all active:scale-95"
                            title="Konfigurasi Rumus Gaji"
                        >
                            <LuSettings size={16} />
                        </button>
                    </div>

                    <div className="flex flex-col gap-3">
                        <div className="relative w-full">
                            <label className="text-[10px] uppercase font-black tracking-wider text-primary/50 ml-1 mb-1 block">Pilih Tanggal Acuan (Penjualan)</label>
                            <div className="relative">
                                <DatePicker
                                    selected={selectedDate}
                                    onChange={(dt: Date | null) => dt && setSelectedDate(dt)}
                                    dateFormat="dd/MM/yyyy"
                                    className="w-full h-12 pl-10 pr-4 rounded-xl border-2 border-primary/10 bg-primary/5 text-primary text-sm font-bold focus:outline-none focus:border-primary/30 focus:bg-white transition-colors"
                                />
                                <LuCalendarSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-primary/40 pointer-events-none" />
                            </div>
                        </div>

                        {stores.length > 1 && (
                            <div>
                                <label className="text-[10px] uppercase font-black tracking-wider text-primary/50 ml-1 mb-1 block">Total Box dari Store</label>
                                {storeChecklist()}
                            </div>
                        )}

                        <button
                            onClick={() => handlePreviewSalary()}
                            disabled={previewing}
                            className={`w-full h-12 mt-2 font-extrabold text-sm rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 ${previewing ? 'bg-primary/50 text-brand-yellow/50 cursor-not-allowed' : 'bg-primary text-brand-yellow hover:opacity-90 active:scale-[0.98] shadow-primary/20'
                                }`}
                        >
                            <LuBanknote size={18} />
                            {previewing ? 'Menghitung Detail...' : 'Hitung & Lihat Detail'}
                        </button>
                        <p className="text-[10px] text-center font-bold text-primary/40 leading-tight">
                            Gaji dihitung dari box terjual (PAID/CONFIRMED/DONE, Box Kecil = ½) di store yang dicentang pada hari tersebut, dengan rumus gaji store ini, lalu otomatis dicatat di Pengeluaran store ini. Generate ulang memperbarui catatan yang sama.
                        </p>
                    </div>
                </div>

                {/* History List */}
                <div>
                    <h2 className="text-sm font-extrabold text-primary mb-3 pl-1">Riwayat Gaji Terecord</h2>
                    {loading ? (
                        <div className="animate-pulse space-y-3">
                            <div className="h-24 bg-white/50 rounded-2xl"></div>
                            <div className="h-24 bg-white/50 rounded-2xl"></div>
                        </div>
                    ) : salaries.length === 0 ? (
                        <div className="text-center py-10 bg-white rounded-2xl border border-primary/5 shadow-sm">
                            <LuWallet className="mx-auto text-4xl text-primary/20 mb-2" />
                            <p className="text-sm font-medium text-primary/50">Belum ada history gaji tercatat.</p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {salaries.map((s) => (
                                <div key={s.id} className="bg-white rounded-2xl p-4 shadow-sm border border-primary/5 hover:border-primary/20 transition-colors flex justify-between items-center relative overflow-hidden">
                                    <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-green-500 rounded-l-2xl"></div>
                                    <div className="pl-3">
                                        <p className="text-[10px] font-black uppercase text-primary/40 mb-0.5">{s.date}</p>
                                        <h3 className="font-exrabold text-sm text-primary mb-1">{formatDate(s.date)}</h3>
                                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-primary/5 rounded-lg border border-primary/10">
                                            <span className="text-xs font-black text-primary">{s.total_boxes}</span>
                                            <span className="text-[9px] font-bold text-primary/60 uppercase">Box Terjual</span>
                                        </div>
                                        {s.total_boxes > 0 && (
                                            <span className="ml-2 text-[11px] font-bold text-primary/50">Rp {Math.round(Number(s.total_salary) / s.total_boxes).toLocaleString('id-ID')}/box</span>
                                        )}
                                        {(s.box_sources ?? []).length > 1 && (
                                            <p className="text-[10px] font-semibold text-primary/50 mt-1">
                                                {(s.box_sources as BoxSource[]).map(b => `${b.store_name} ${b.boxes}`).join(' + ')} box
                                            </p>
                                        )}
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[10px] font-bold uppercase text-primary/50 mb-0.5">Total Gaji</p>
                                        <p className="text-lg font-black text-green-600">Rp {Number(s.total_salary).toLocaleString('id-ID')}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

            </div>

            {/* Preview Modal */}
            {isPreviewModalOpen && previewData && (
                <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-primary/40 backdrop-blur-sm animate-in fade-in duration-200"
                    onClick={() => !generating && setIsPreviewModalOpen(false)}>
                    <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-sm max-h-[90dvh] overflow-y-auto shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
                        onClick={e => e.stopPropagation()}>
                        <div className="p-5 border-b border-gray-100 flex justify-between items-center bg-brand-yellow/10">
                            <div>
                                <h3 className="font-extrabold text-lg text-primary">Preview Gaji</h3>
                                <p className="text-xs font-medium text-primary/60">{formatDate(previewData.date)}</p>
                            </div>
                            <button onClick={() => setIsPreviewModalOpen(false)} className="p-2 bg-white rounded-full text-gray-400 hover:text-gray-600 shadow-sm transition-colors">
                                <MdClose className="text-xl" />
                            </button>
                        </div>
                        <div className={`p-5 space-y-4 transition-opacity ${previewing ? 'opacity-50' : ''}`}>
                            {stores.length > 1 && (
                                <div>
                                    <p className="text-[10px] uppercase font-black tracking-wider text-primary/50 mb-1.5">Total Box dari Store</p>
                                    {storeChecklist(previewData.box_sources)}
                                </div>
                            )}

                            <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 flex justify-between items-center">
                                <div>
                                    <p className="text-[10px] uppercase font-black tracking-wider text-primary/50 mb-1">Total Box (Asli)</p>
                                    <p className="font-bold text-primary/70">{previewData.totalBoxesRaw}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-[10px] uppercase font-black tracking-wider text-primary/50 mb-1">Total Box (Dibulatkan)</p>
                                    <p className="text-2xl font-black text-primary">{previewData.totalBoxesRounded}</p>
                                </div>
                            </div>

                            {(previewData.breakdown ?? []).length > 0 && (
                                <div className="rounded-2xl border border-primary/10 divide-y divide-primary/5">
                                    {previewData.breakdown.map((l: { from: number; to: number; boxes: number; rate: number; fixed: boolean; amount: number }, i: number) => (
                                        <div key={i} className="flex items-center justify-between px-4 py-2 text-xs">
                                            <span className="font-semibold text-primary/70">
                                                {l.fixed ? `Gaji pokok (box 1–${l.to})` : `Box ${l.from}–${l.to}: ${l.boxes} × Rp ${l.rate.toLocaleString('id-ID')}`}
                                            </span>
                                            <span className="font-bold text-primary tabular-nums">Rp {l.amount.toLocaleString('id-ID')}</span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="bg-primary/5 p-4 rounded-2xl border border-primary/10 text-center">
                                <p className="text-[10px] uppercase font-black tracking-wider text-primary/50 mb-1">Total Gaji Kalkulatif</p>
                                <p className="text-3xl font-black text-green-600">Rp {Number(previewData.totalSalary).toLocaleString('id-ID')}</p>
                            </div>

                            <div className="grid grid-cols-2 gap-3 pt-2">
                                <button
                                    onClick={() => setIsPreviewModalOpen(false)}
                                    className="w-full h-12 bg-gray-100 hover:bg-gray-200 text-gray-600 font-bold text-sm rounded-xl transition-colors"
                                >
                                    Batalkan
                                </button>
                                <button
                                    onClick={handleConfirmGenerate}
                                    disabled={generating || previewing}
                                    className={`w-full h-12 flex items-center justify-center font-extrabold text-sm rounded-xl shadow-lg transition-all ${generating ? 'bg-primary/50 text-brand-yellow/50 cursor-not-allowed' : 'bg-primary text-brand-yellow hover:opacity-90 active:scale-[0.98] shadow-primary/20'
                                        }`}
                                >
                                    {generating ? 'Menyimpan...' : 'Simpan ke DB'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <Toast toast={toast} onClose={hideToast} />
        </div>
    );
}
