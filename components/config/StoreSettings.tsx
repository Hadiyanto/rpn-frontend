'use client';

import { useEffect, useRef, useState } from 'react';
import { LuImagePlus } from 'react-icons/lu';
import type { Store } from '@/types/menu';
import { fetchJson } from '@/utils/fetchJson';
import { API_URL } from '@/utils/config';
import { uploadImage } from '@/utils/upload';
import { adminFetchJson } from '@/utils/adminFetch';
import { Card, Field, SectionHeader, StickyActions, buttonPrimary, inputClass } from './ui';

interface OpenOrder { id: number; customer_name: string; pickup_date: string; pickup_time?: string | null; status: string }
const orderIds = (orders: OpenOrder[]) => orders.map(o => `#${o.id}`).join(', ');
const orderLines = (orders: OpenOrder[]) =>
    orders.map(o => `#${o.id} · ${o.customer_name} · ${o.pickup_date}${o.pickup_time ? ` ${o.pickup_time}` : ''} · ${o.status}`).join('\n');

type Notify = (title: string, message: string, type: 'success' | 'error') => void;

type Form = Record<'name' | 'address' | 'phone' | 'latitude' | 'longitude' | 'area_id' | 'open_time' | 'last_pickup_time' | 'bank_name' | 'bank_account_number' | 'bank_account_name' | 'qris_image_url' | 'maps_url' | 'labor_target_boxes' | 'labor_reference_store_id', string>;

const toForm = (s: Store): Form => ({
    name: s.name ?? '',
    address: s.address ?? '',
    phone: s.phone ?? '',
    latitude: s.latitude == null ? '' : String(s.latitude),
    longitude: s.longitude == null ? '' : String(s.longitude),
    area_id: s.area_id ?? '',
    open_time: s.open_time ?? '',
    last_pickup_time: s.last_pickup_time ?? '17:00',
    bank_name: s.bank_name ?? '',
    bank_account_number: s.bank_account_number ?? '',
    bank_account_name: s.bank_account_name ?? '',
    qris_image_url: s.qris_image_url ?? '',
    maps_url: s.maps_url ?? '',
    labor_target_boxes: String(s.labor_target_boxes ?? 30),
    labor_reference_store_id: s.labor_reference_store_id ? String(s.labor_reference_store_id) : '',
});

/** Everything customers see about the selected store: address, opening hour, payment details, delivery origin. */
export default function StoreSettings({ store, stores = [], onSaved, notify }: { store: Store; stores?: Store[]; onSaved: () => void; notify: Notify }) {
    const [form, setForm] = useState<Form>(toForm(store));
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [changingOpenState, setChangingOpenState] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => { setForm(toForm(store)); }, [store]);

    const set = (key: keyof Form) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [key]: e.target.value }));
    const orNull = (v: string) => v.trim() || null;

    const pickQris = async (file: File | undefined) => {
        if (!file) return;
        setUploading(true);
        try {
            const url = await uploadImage(file);
            setForm(f => ({ ...f, qris_image_url: url }));
        } catch (e) {
            notify('❌ Gagal', e instanceof Error ? e.message : 'Gagal mengunggah QRIS', 'error');
        } finally {
            setUploading(false);
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    const save = async () => {
        setSaving(true);
        try {
            await fetchJson(`${API_URL}/api/stores/${store.id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: form.name.trim(),
                    address: orNull(form.address),
                    phone: orNull(form.phone),
                    area_id: orNull(form.area_id),
                    latitude: form.latitude ? Number(form.latitude) : null,
                    longitude: form.longitude ? Number(form.longitude) : null,
                    open_time: orNull(form.open_time),
                    last_pickup_time: form.last_pickup_time || '17:00',
                    bank_name: orNull(form.bank_name),
                    bank_account_number: orNull(form.bank_account_number),
                    bank_account_name: orNull(form.bank_account_name),
                    qris_image_url: orNull(form.qris_image_url),
                    maps_url: orNull(form.maps_url),
                    labor_target_boxes: Number(form.labor_target_boxes) || 30,
                    labor_reference_store_id: form.labor_reference_store_id ? Number(form.labor_reference_store_id) : null,
                }),
            });
            notify('✅ Tersimpan', `Data ${form.name} disimpan`, 'success');
            onSaved();
        } catch (e) {
            notify('❌ Gagal', e instanceof Error ? e.message : 'Gagal menyimpan store', 'error');
        } finally {
            setSaving(false);
        }
    };

    const changeOpenState = async (open: boolean) => {
        if (changingOpenState) return;
        if (!confirm(open
            ? `Buka kembali ${store.name} untuk menerima order baru?`
            : `Tutup ${store.name} untuk order baru? Order PAID/CONFIRMED yang belum selesai akan memblokir penutupan; order UNPAID akan dibatalkan setelah Anda konfirmasi.`)) return;
        setChangingOpenState(true);
        try {
            if (open) {
                const response = await adminFetchJson(`${API_URL}/api/stores/${store.id}/reopen-orders`, { method: 'POST' });
                const json = await response.json();
                if (!response.ok) throw new Error(json?.message || 'Gagal membuka toko');
                notify('✅ Tersimpan', `${store.name} kembali menerima order`, 'success');
                onSaved();
                return;
            }

            // The backend answers 409 STORE_HAS_UNPAID_ORDERS with the UNPAID orders it would cancel;
            // after the admin agrees we send exactly those ids back (a new UNPAID order → asked again).
            let cancelUnpaidIds: number[] | undefined;
            for (let round = 0; round < 3; round++) {
                const response = await adminFetchJson(`${API_URL}/api/stores/${store.id}/close-orders`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(cancelUnpaidIds ? { cancel_unpaid_ids: cancelUnpaidIds } : {}),
                });
                const json = await response.json();
                if (response.ok) {
                    const cancelled = (json.data?.cancelled ?? []) as OpenOrder[];
                    const notCancelled = (json.data?.not_cancelled ?? []) as (OpenOrder & { reason: string })[];
                    const details = [
                        cancelled.length ? `Order ${orderIds(cancelled)} dibatalkan.` : '',
                        notCancelled.length ? `Cek: ${notCancelled.map(o => `#${o.id} ${o.reason}`).join(', ')}.` : '',
                    ].filter(Boolean).join(' ');
                    notify(notCancelled.length ? '⚠️ Toko ditutup' : '✅ Tersimpan', `${store.name} ditutup untuk order baru.${details ? ` ${details}` : ''}`, notCancelled.length ? 'error' : 'success');
                    onSaved();
                    return;
                }
                if (json?.code === 'STORE_HAS_OPEN_ORDERS') {
                    const blockers = (json.data?.blockers ?? []) as OpenOrder[];
                    window.alert(`${json.message}\n\n${orderLines(blockers)}`);
                    return;
                }
                if (json?.code === 'STORE_HAS_UNPAID_ORDERS') {
                    const unpaid = (json.data?.unpaid ?? []) as OpenOrder[];
                    if (!confirm(`${json.message}\n\n${orderLines(unpaid)}\n\nLanjut tutup toko?`)) return;
                    cancelUnpaidIds = unpaid.map(o => o.id);
                    continue;
                }
                throw new Error(json?.message || 'Gagal menutup toko');
            }
            throw new Error('Daftar order UNPAID terus berubah. Coba tutup toko lagi.');
        } catch (e) {
            notify('❌ Gagal', e instanceof Error ? e.message : 'Gagal mengubah status toko', 'error');
        } finally {
            setChangingOpenState(false);
        }
    };

    return (
        <div className="space-y-4">
            <SectionHeader title="Data store" description="Dipakai di halaman order, instruksi pembayaran, dan titik asal pengiriman." />
            <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-sm font-extrabold text-primary">Penerimaan order</p>
                    <p className="text-xs text-primary/60">Status: {store.is_open_for_orders === false ? 'Tutup' : 'Buka'} · Order PAID/CONFIRMED harus DONE atau CANCELLED dulu; order UNPAID dibatalkan saat toko ditutup (dengan konfirmasi).</p>
                </div>
                <button type="button" disabled={changingOpenState} onClick={() => changeOpenState(store.is_open_for_orders === false)}
                    className={`${store.is_open_for_orders === false ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-red-600 hover:bg-red-700 text-white'} px-4 py-2 rounded-xl text-sm font-extrabold disabled:opacity-50`}>
                    {changingOpenState ? 'Memproses…' : store.is_open_for_orders === false ? 'Buka toko kembali' : 'Tutup toko'}
                </button>
            </Card>
            <div className="grid gap-4 lg:grid-cols-2 items-start">
                <Card className="space-y-4">
                    <h3 className="text-sm font-extrabold text-primary">Profil & lokasi</h3>
                    <Field label="Nama store"><input id="store-name" className={inputClass} value={form.name} onChange={set('name')} /></Field>
                    <Field label="Alamat">
                        <textarea id="store-address" rows={3} className={`${inputClass} h-auto py-2 resize-none`} value={form.address} onChange={set('address')} />
                    </Field>
                    <Field label="Telepon"><input id="store-phone" className={inputClass} value={form.phone} onChange={set('phone')} /></Field>
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
                        <Field label="Jam buka" hint="Jam paling awal yang bisa dipilih"><input id="store-open" type="time" className={inputClass} value={form.open_time} onChange={set('open_time')} /></Field>
                        <Field label="Jam terakhir pickup" hint="Jam paling akhir yang bisa dipilih, juga saat kuota per jam belum diatur"><input id="store-last-pickup" type="time" className={inputClass} value={form.last_pickup_time} onChange={set('last_pickup_time')} /></Field>
                        <Field label="Latitude"><input id="store-lat" className={inputClass} value={form.latitude} onChange={set('latitude')} placeholder="-6.26" /></Field>
                        <Field label="Longitude"><input id="store-lng" className={inputClass} value={form.longitude} onChange={set('longitude')} placeholder="106.84" /></Field>
                    </div>
                    <Field label="Link Google Maps" hint="Link halaman toko di Google Maps (Bagikan → Salin link). Dipakai di WhatsApp & beranda; kosong = dari latitude/longitude">
                        <input id="store-maps-url" className={inputClass} value={form.maps_url} onChange={set('maps_url')} placeholder="https://maps.app.goo.gl/…" inputMode="url" />
                    </Field>
                    <Field label="Biteship area ID" hint="Wajib untuk pengiriman oleh toko"><input id="store-area" className={inputClass} value={form.area_id} onChange={set('area_id')} /></Field>
                </Card>

                <Card className="space-y-4">
                    <h3 className="text-sm font-extrabold text-primary">Pembayaran</h3>
                    <div className="grid grid-cols-[96px_1fr] sm:grid-cols-[110px_1fr] gap-3">
                        <Field label="Bank"><input id="store-bank" className={inputClass} value={form.bank_name} onChange={set('bank_name')} placeholder="BCA" /></Field>
                        <Field label="No. rekening"><input id="store-account" className={inputClass} value={form.bank_account_number} onChange={set('bank_account_number')} inputMode="numeric" /></Field>
                    </div>
                    <Field label="Atas nama"><input id="store-account-name" className={inputClass} value={form.bank_account_name} onChange={set('bank_account_name')} /></Field>
                    <div className="space-y-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-primary/60">QRIS</span>
                        <div className="flex items-center gap-4">
                            {form.qris_image_url
                                ? <img src={form.qris_image_url} alt="QRIS" className="w-28 h-28 rounded-xl object-contain border border-primary/10 bg-white" />
                                : <div className="w-28 h-28 rounded-xl bg-primary/5 border border-dashed border-primary/20 flex items-center justify-center text-primary/30"><LuImagePlus size={28} /></div>}
                            <div className="flex flex-col gap-2 text-sm">
                                <input ref={fileRef} id="store-qris" type="file" accept="image/*" className="hidden" onChange={e => pickQris(e.target.files?.[0])} />
                                <button type="button" className="font-bold text-primary hover:underline text-left disabled:opacity-50" disabled={uploading} onClick={() => fileRef.current?.click()}>
                                    {uploading ? 'Mengunggah…' : form.qris_image_url ? 'Ganti gambar QRIS' : 'Unggah gambar QRIS'}
                                </button>
                                {form.qris_image_url && <button type="button" className="font-bold text-red-600 hover:underline text-left" onClick={() => setForm(f => ({ ...f, qris_image_url: '' }))}>Hapus</button>}
                                <span className="text-xs text-primary/50">Tanpa gambar, opsi QRIS tidak menampilkan kode.</span>
                            </div>
                        </div>
                    </div>
                </Card>
                <Card className="space-y-4">
                    <h3 className="text-sm font-extrabold text-primary">Tenaga kerja di HPP</h3>
                    <p className="text-xs text-primary/60">
                        HPP per box memperkirakan gaji ÷ box per hari. Gaji harian yang sebenarnya tetap dihitung di halaman Gaji.
                    </p>
                    <Field label="Acuan gaji untuk HPP">
                        <select className={inputClass} value={form.labor_reference_store_id} onChange={set('labor_reference_store_id')}>
                            <option value="">Gaji store ini sendiri</option>
                            {stores.filter(s => s.id !== store.id && !s.labor_reference_store_id).map(s => (
                                <option key={s.id} value={s.id}>Gaji {s.name}</option>
                            ))}
                        </select>
                    </Field>
                    {!form.labor_reference_store_id && (
                        <Field label="Target box per hari" hint="Contoh: gaji 30 box Rp 240.000 → Rp 8.000 per Box Besar, Rp 4.000 per Box Kecil">
                            <input className={inputClass} type="number" inputMode="numeric" min="1" value={form.labor_target_boxes} onChange={set('labor_target_boxes')} />
                        </Field>
                    )}
                    {form.labor_reference_store_id && (
                        <p className="text-xs text-primary/60">Target box per hari mengikuti store acuan.</p>
                    )}
                </Card>
            </div>
            <StickyActions>
                <span />
                <button type="button" className={`${buttonPrimary} flex-1 sm:flex-none`} disabled={saving || !form.name.trim()} onClick={save}>{saving ? 'Menyimpan…' : 'Simpan data store'}</button>
            </StickyActions>
        </div>
    );
}
